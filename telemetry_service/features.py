from __future__ import annotations

import json
from collections import Counter
from pathlib import Path

from .aoi import AOIManager
from .baseline import BaselineCalibrator
from .models import FeatureSnapshot


class FeatureExtractor:
    def __init__(
        self,
        aoi_manager: AOIManager,
        baseline_path: Path | None = None,
        baseline_calibrator: BaselineCalibrator | None = None,
    ):
        self.aoi_manager = aoi_manager
        self.baseline_path = baseline_path
        self.baseline_calibrator = baseline_calibrator
        self.baselines = {
            "heart_rate_mean": 70.0,
            "heart_rate_std": 5.0,
            "pupil_mean": 3.0,
            "pupil_std": 0.3,
        }
        self._load_baseline()

    def set_baselines(self, heart_rate_mean: float, heart_rate_std: float, pupil_mean: float, pupil_std: float) -> dict:
        self.baselines = {
            "heart_rate_mean": heart_rate_mean,
            "heart_rate_std": max(heart_rate_std, 1e-6),
            "pupil_mean": pupil_mean,
            "pupil_std": max(pupil_std, 1e-6),
        }
        if self.baseline_calibrator is not None:
            self.baseline_calibrator.set_manual(
                heart_rate_mean=heart_rate_mean,
                heart_rate_std=heart_rate_std,
                pupil_mean=pupil_mean,
                pupil_std=pupil_std,
            )
        elif self.baseline_path is not None:
            self.baseline_path.parent.mkdir(parents=True, exist_ok=True)
            self.baseline_path.write_text(json.dumps(self.baselines, indent=2), encoding="utf-8")
        return dict(self.baselines)

    def _load_baseline(self) -> None:
        if self.baseline_calibrator is not None:
            self.baselines = self.baseline_calibrator.get_baseline()
            return
        if self.baseline_path is None or not self.baseline_path.exists():
            return
        try:
            data = json.loads(self.baseline_path.read_text(encoding="utf-8"))
            self.baselines = {
                "heart_rate_mean": float(data.get("heart_rate_mean", self.baselines["heart_rate_mean"])),
                "heart_rate_std": max(float(data.get("heart_rate_std", self.baselines["heart_rate_std"])), 1e-6),
                "pupil_mean": float(data.get("pupil_mean", self.baselines["pupil_mean"])),
                "pupil_std": max(float(data.get("pupil_std", self.baselines["pupil_std"])), 1e-6),
            }
        except (OSError, ValueError, TypeError, json.JSONDecodeError):
            pass

    def compute(self, raw_window: dict[str, list[dict]], aligned_window: list[dict]) -> FeatureSnapshot:
        if self.baseline_calibrator is not None:
            self.baselines = self.baseline_calibrator.get_baseline()

        gp3 = raw_window["gp3"]
        watch = raw_window["watch"]
        mouse = raw_window["mouse"]

        window_started_at = aligned_window[0]["timestamp"] if aligned_window else 0.0
        window_ended_at = aligned_window[-1]["timestamp"] if aligned_window else 0.0

        gaze_aoi_series = [
            self.aoi_manager.active_aoi(sample.get("gaze_x"), sample.get("gaze_y"))
            for sample in gp3
        ]
        mouse_aoi_series = [
            sample.get("hovered_element") or self.aoi_manager.active_aoi(sample.get("x"), sample.get("y"))
            for sample in mouse
        ]

        hr_values = [sample["heart_rate"] for sample in watch]
        pupil_values = [sample["pupil_diameter"] for sample in gp3 if sample.get("pupil_diameter") is not None]
        latest_gaze = gp3[-1] if gp3 else None
        last_click_age_s = self._last_click_age(mouse, window_ended_at)

        hr_slope = self._linear_slope(
            [sample["timestamp"] for sample in watch],
            hr_values,
        )
        p_z = self._pupil_z(pupil_values)
        s_rate = self._saccade_rate(gp3)
        m_hesitation = self._mouse_hesitation(mouse)
        aoi_transitions = self._transition_count(gaze_aoi_series)
        pair_counts = self._pair_transition_counts(gaze_aoi_series)

        return FeatureSnapshot(
            window_started_at=window_started_at,
            window_ended_at=window_ended_at,
            hr_slope=hr_slope,
            p_z=p_z,
            s_rate=s_rate,
            m_hesitation=m_hesitation,
            gaze_aoi=self._last_non_null(gaze_aoi_series),
            gaze_x=latest_gaze.get("gaze_x") if latest_gaze else None,
            gaze_y=latest_gaze.get("gaze_y") if latest_gaze else None,
            aoi_transitions=aoi_transitions,
            aoi_pair_transitions=pair_counts,
            active_mouse_aoi=self._last_non_null(mouse_aoi_series),
            hr_mean=(sum(hr_values) / len(hr_values)) if hr_values else 0.0,
            pupil_mean=(sum(pupil_values) / len(pupil_values)) if pupil_values else 0.0,
            last_click_age_s=last_click_age_s,
            recent_click_within_2s=last_click_age_s is not None and last_click_age_s <= 2.0,
            raw_counts={
                "gp3": len(gp3),
                "watch": len(watch),
                "mouse": len(mouse),
                "aligned": len(aligned_window),
            },
        )

    def _pupil_z(self, pupil_values: list[float]) -> float:
        if not pupil_values:
            return 0.0
        current_mean = sum(pupil_values) / len(pupil_values)
        baseline_std = max(self.baselines["pupil_std"], 1e-6)
        return (current_mean - self.baselines["pupil_mean"]) / baseline_std

    @staticmethod
    def _last_click_age(mouse_samples: list[dict], now: float) -> float | None:
        for sample in reversed(mouse_samples):
            if sample.get("event_type") == "click":
                return max(now - sample["timestamp"], 0.0)
        return None

    def _saccade_rate(self, gp3_samples: list[dict]) -> float:
        if len(gp3_samples) < 2:
            return 0.0

        saccades = 0
        total_duration = max(gp3_samples[-1]["timestamp"] - gp3_samples[0]["timestamp"], 1e-6)
        for prev, curr in zip(gp3_samples, gp3_samples[1:]):
            dt = curr["timestamp"] - prev["timestamp"]
            if dt <= 0:
                continue
            dx = curr["gaze_x"] - prev["gaze_x"]
            dy = curr["gaze_y"] - prev["gaze_y"]
            velocity = ((dx * dx + dy * dy) ** 0.5) / dt
            if velocity >= 1.5:
                saccades += 1

        return saccades / total_duration

    def _mouse_hesitation(self, mouse_samples: list[dict]) -> float:
        if len(mouse_samples) < 2:
            return 0.0

        reversals = 0
        hover_dwell = 0.0
        total_duration = max(mouse_samples[-1]["timestamp"] - mouse_samples[0]["timestamp"], 1e-6)
        last_dx_sign = None
        last_hover_key = None

        for prev, curr in zip(mouse_samples, mouse_samples[1:]):
            dt = max(curr["timestamp"] - prev["timestamp"], 0.0)
            dx = curr["x"] - prev["x"]
            current_sign = 1 if dx > 0 else -1 if dx < 0 else 0
            if last_dx_sign is not None and current_sign != 0 and current_sign != last_dx_sign:
                reversals += 1
            if current_sign != 0:
                last_dx_sign = current_sign

            hover_key = curr.get("hovered_element") or self.aoi_manager.active_aoi(curr.get("x"), curr.get("y"))
            if hover_key and hover_key == last_hover_key:
                hover_dwell += dt
            last_hover_key = hover_key

        reversal_rate = reversals / max(len(mouse_samples) - 1, 1)
        hover_ratio = hover_dwell / total_duration
        return min(1.0, (0.55 * reversal_rate) + (0.45 * hover_ratio))

    @staticmethod
    def _linear_slope(xs: list[float], ys: list[float]) -> float:
        if len(xs) < 2 or len(ys) < 2:
            return 0.0

        x0 = xs[0]
        normalized_xs = [x - x0 for x in xs]
        n = len(normalized_xs)
        mean_x = sum(normalized_xs) / n
        mean_y = sum(ys) / n
        numerator = sum((x - mean_x) * (y - mean_y) for x, y in zip(normalized_xs, ys))
        denominator = sum((x - mean_x) ** 2 for x in normalized_xs)
        if denominator == 0:
            return 0.0
        return numerator / denominator

    @staticmethod
    def _transition_count(series: list[str | None]) -> int:
        transitions = 0
        prev = None
        for current in series:
            if current is None:
                continue
            if prev is not None and current != prev:
                transitions += 1
            prev = current
        return transitions

    @staticmethod
    def _pair_transition_counts(series: list[str | None]) -> dict[str, int]:
        pair_counter: Counter[str] = Counter()
        prev = None
        for current in series:
            if current is None:
                continue
            if prev is not None and current != prev:
                pair_name = "|".join(sorted((prev, current)))
                pair_counter[pair_name] += 1
            prev = current
        return dict(pair_counter)

    @staticmethod
    def _last_non_null(series: list[str | None]) -> str | None:
        for value in reversed(series):
            if value is not None:
                return value
        return None
