from __future__ import annotations

import time
from dataclasses import asdict, dataclass

from .models import FeatureSnapshot, InterventionDecision


@dataclass(slots=True)
class Thresholds:
    pupil_z_high: float = 1.5
    saccade_rate_high: float = 2.5
    saccade_rate_low: float = 0.8
    m_hesitation_high: float = 0.6
    m_hesitation_low: float = 0.35
    hr_slope_steep_positive: float = 2.0
    hr_slope_post_click_spike: float = 2.5
    post_click_window_seconds: float = 2.0
    debounce_seconds: float = 3.0
    global_cooldown_seconds: float = 45.0


class InterventionEngine:
    def __init__(self, thresholds: Thresholds | None = None):
        self.thresholds = thresholds or Thresholds()
        self.candidate_state: str | None = None
        self.candidate_action: str | None = None
        self.candidate_reason: str | None = None
        self.candidate_since: float | None = None
        self.cooldown_until: float = 0.0

    def evaluate(self, features: FeatureSnapshot, now: float | None = None) -> InterventionDecision | None:
        now = now or time.time()
        if now < self.cooldown_until:
            return None

        state, action, reason = self._match_state(features)
        if state == "productive_evaluation_pass":
            self._reset_candidate()
            return None
        if action is None:
            self._reset_candidate()
            return None

        if state != self.candidate_state:
            self.candidate_state = state
            self.candidate_action = action
            self.candidate_reason = reason
            self.candidate_since = now
            return None

        if self.candidate_since is None or (now - self.candidate_since) < self.thresholds.debounce_seconds:
            return None

        self.cooldown_until = now + self.thresholds.global_cooldown_seconds
        decision = InterventionDecision(
            state=state,
            action=action,
            reason=reason or "",
            cooldown_seconds=self.thresholds.global_cooldown_seconds,
            triggered_at=now,
            features=features,
        )
        self._reset_candidate()
        return decision

    def status(self, now: float | None = None) -> dict:
        now = now or time.time()
        return {
            "candidate_state": self.candidate_state,
            "candidate_action": self.candidate_action,
            "candidate_reason": self.candidate_reason,
            "candidate_since": self.candidate_since,
            "cooldown_remaining_seconds": max(0.0, self.cooldown_until - now),
            "thresholds": asdict(self.thresholds),
        }

    def _match_state(self, features: FeatureSnapshot) -> tuple[str, str | None, str | None]:
        if (
            features.p_z > self.thresholds.pupil_z_high
            and features.s_rate <= self.thresholds.saccade_rate_low
            and features.m_hesitation <= self.thresholds.m_hesitation_low
        ):
            return (
                "productive_evaluation_pass",
                None,
                "Elevated pupil load appears to reflect focused evaluation rather than confusion.",
            )

        if (
            features.p_z > self.thresholds.pupil_z_high
            and features.s_rate >= self.thresholds.saccade_rate_high
            and features.m_hesitation >= self.thresholds.m_hesitation_high
        ):
            return (
                "extraneous_load_confusion",
                "clarity_popup",
                "High pupil load, frequent saccades, and hesitant mouse movement suggest confusion.",
            )

        if (
            features.hr_slope >= self.thresholds.hr_slope_steep_positive
            and features.gaze_aoi == "scarcity_timer"
        ):
            return (
                "urgency_trap",
                "grounding_popup",
                "HR is rising while the user is fixating on the scarcity timer.",
            )

        if (
            features.recent_click_within_2s
            and features.last_click_age_s is not None
            and features.last_click_age_s <= self.thresholds.post_click_window_seconds
            and features.hr_slope >= self.thresholds.hr_slope_post_click_spike
        ):
            return (
                "post_action_realization",
                "reversal_popup",
                "Heart-rate slope spiked shortly after a click event, suggesting possible regret or realization.",
            )

        return ("idle", None, None)

    def _reset_candidate(self) -> None:
        self.candidate_state = None
        self.candidate_action = None
        self.candidate_reason = None
        self.candidate_since = None


StateEngine = InterventionEngine
