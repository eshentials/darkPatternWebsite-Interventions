from __future__ import annotations

import json
import math
from pathlib import Path


class BaselineCalibrator:
    def __init__(self, baseline_path: Path):
        self.baseline_path = baseline_path
        self.duration_seconds = 60.0
        self.active = False
        self.started_at: float | None = None
        self.completed_at: float | None = None
        self._hr_values: list[float] = []
        self._pupil_values: list[float] = []
        self._baseline = {
            "heart_rate_mean": 70.0,
            "heart_rate_std": 5.0,
            "pupil_mean": 3.0,
            "pupil_std": 0.3,
        }
        self._load()

    def start(self, duration_seconds: float = 60.0, started_at: float | None = None) -> None:
        self.duration_seconds = duration_seconds
        self.active = True
        self.started_at = started_at
        self.completed_at = None
        self._hr_values = []
        self._pupil_values = []

    def ingest_watch(self, sample: dict) -> None:
        if not self.active:
            return
        timestamp = float(sample["timestamp"])
        self.started_at = self.started_at or timestamp
        self._hr_values.append(float(sample["heart_rate"]))
        self._maybe_complete(timestamp)

    def ingest_gp3(self, sample: dict) -> None:
        if not self.active:
            return
        if sample.get("pupil_diameter") is None:
            return
        timestamp = float(sample["timestamp"])
        self.started_at = self.started_at or timestamp
        self._pupil_values.append(float(sample["pupil_diameter"]))
        self._maybe_complete(timestamp)

    def set_manual(self, heart_rate_mean: float, heart_rate_std: float, pupil_mean: float, pupil_std: float) -> dict:
        self._baseline = {
            "heart_rate_mean": heart_rate_mean,
            "heart_rate_std": max(heart_rate_std, 1e-6),
            "pupil_mean": pupil_mean,
            "pupil_std": max(pupil_std, 1e-6),
        }
        self.completed_at = None
        self.active = False
        self._persist()
        return self.get_baseline()

    def finish(self) -> dict:
        if self._hr_values:
            self._baseline["heart_rate_mean"] = self._mean(self._hr_values)
            self._baseline["heart_rate_std"] = max(self._std(self._hr_values), 1e-6)
        if self._pupil_values:
            self._baseline["pupil_mean"] = self._mean(self._pupil_values)
            self._baseline["pupil_std"] = max(self._std(self._pupil_values), 1e-6)

        self.active = False
        self.completed_at = self.completed_at or self.started_at
        self._persist()
        return self.get_baseline()

    def get_baseline(self) -> dict:
        return dict(self._baseline)

    def status(self) -> dict:
        return {
            "active": self.active,
            "started_at": self.started_at,
            "completed_at": self.completed_at,
            "duration_seconds": self.duration_seconds,
            "hr_samples": len(self._hr_values),
            "pupil_samples": len(self._pupil_values),
            "baseline": self.get_baseline(),
        }

    def _maybe_complete(self, timestamp: float) -> None:
        if self.started_at is None:
            return
        if (timestamp - self.started_at) >= self.duration_seconds:
            self.completed_at = timestamp
            self.finish()

    def _persist(self) -> None:
        self.baseline_path.parent.mkdir(parents=True, exist_ok=True)
        self.baseline_path.write_text(json.dumps(self._baseline, indent=2), encoding="utf-8")

    def _load(self) -> None:
        if not self.baseline_path.exists():
            return
        try:
            data = json.loads(self.baseline_path.read_text(encoding="utf-8"))
            self._baseline = {
                "heart_rate_mean": float(data.get("heart_rate_mean", self._baseline["heart_rate_mean"])),
                "heart_rate_std": max(float(data.get("heart_rate_std", self._baseline["heart_rate_std"])), 1e-6),
                "pupil_mean": float(data.get("pupil_mean", self._baseline["pupil_mean"])),
                "pupil_std": max(float(data.get("pupil_std", self._baseline["pupil_std"])), 1e-6),
            }
        except (OSError, ValueError, TypeError, json.JSONDecodeError):
            pass

    @staticmethod
    def _mean(values: list[float]) -> float:
        return sum(values) / max(len(values), 1)

    @staticmethod
    def _std(values: list[float]) -> float:
        if len(values) < 2:
            return 1.0
        mean = sum(values) / len(values)
        variance = sum((value - mean) ** 2 for value in values) / len(values)
        return math.sqrt(variance)
