from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any

from pydantic import BaseModel, Field


class GP3Sample(BaseModel):
    timestamp: float | None = None
    gaze_x: float = Field(..., ge=0.0, le=1.0)
    gaze_y: float = Field(..., ge=0.0, le=1.0)
    pupil_diameter: float | None = None
    fixation_id: int | None = None
    confidence: float | None = None
    extra: dict[str, Any] = Field(default_factory=dict)


class WatchSample(BaseModel):
    timestamp: float | None = None
    heart_rate: float = Field(..., gt=0.0)
    rr_interval_ms: float | None = None
    hrv_rmssd: float | None = None
    stress_score: float | None = None
    extra: dict[str, Any] = Field(default_factory=dict)


class MouseSample(BaseModel):
    timestamp: float | None = None
    x: float = Field(..., ge=0.0, le=1.0)
    y: float = Field(..., ge=0.0, le=1.0)
    event_type: str = "move"
    hovered_element: str | None = None
    button: str | None = None
    extra: dict[str, Any] = Field(default_factory=dict)


class BaselineStatsPayload(BaseModel):
    heart_rate_mean: float
    heart_rate_std: float = Field(..., gt=0.0)
    pupil_mean: float
    pupil_std: float = Field(..., gt=0.0)


class BaselineSessionPayload(BaseModel):
    duration_seconds: float = Field(default=60.0, gt=0.0)


class AOIBoxPayload(BaseModel):
    name: str
    x_min: float = Field(..., ge=0.0, le=1.0)
    x_max: float = Field(..., ge=0.0, le=1.0)
    y_min: float = Field(..., ge=0.0, le=1.0)
    y_max: float = Field(..., ge=0.0, le=1.0)
    tags: list[str] = Field(default_factory=list)


class AOISetPayload(BaseModel):
    aois: list[AOIBoxPayload]


@dataclass(slots=True)
class FeatureSnapshot:
    window_started_at: float
    window_ended_at: float
    hr_slope: float = 0.0
    p_z: float = 0.0
    s_rate: float = 0.0
    m_hesitation: float = 0.0
    gaze_aoi: str | None = None
    gaze_x: float | None = None
    gaze_y: float | None = None
    aoi_transitions: int = 0
    aoi_pair_transitions: dict[str, int] = field(default_factory=dict)
    active_mouse_aoi: str | None = None
    hr_mean: float = 0.0
    pupil_mean: float = 0.0
    last_click_age_s: float | None = None
    recent_click_within_2s: bool = False
    raw_counts: dict[str, int] = field(default_factory=dict)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


@dataclass(slots=True)
class InterventionDecision:
    state: str
    action: str
    reason: str
    cooldown_seconds: float
    triggered_at: float
    features: FeatureSnapshot

    def to_payload(self) -> dict[str, Any]:
        return {
            "type": "ui_intervention",
            "trigger": self.action,
            "state": self.state,
            "action": self.action,
            "reason": self.reason,
            "timestamp": self.triggered_at,
            "cooldown_seconds": self.cooldown_seconds,
            "features": self.features.to_dict(),
        }
