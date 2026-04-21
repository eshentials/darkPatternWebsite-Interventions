from __future__ import annotations

import time
from collections import deque
from copy import deepcopy


class DataBuffer:
    def __init__(self, window_seconds: float = 5.0):
        self.window_seconds = window_seconds
        self.gp3 = deque()
        self.watch = deque()
        self.mouse = deque()

    def add_gp3(self, sample: dict) -> dict:
        return self._add(self.gp3, sample)

    def add_watch(self, sample: dict) -> dict:
        return self._add(self.watch, sample)

    def add_mouse(self, sample: dict) -> dict:
        return self._add(self.mouse, sample)

    def _add(self, target: deque, sample: dict) -> dict:
        item = deepcopy(sample)
        item["timestamp"] = float(item.get("timestamp") or time.time())
        target.append(item)
        self._prune(item["timestamp"])
        return item

    def _prune(self, now: float | None = None) -> None:
        cutoff = (now or time.time()) - self.window_seconds
        for target in (self.gp3, self.watch, self.mouse):
            while target and target[0]["timestamp"] < cutoff:
                target.popleft()

    def get_window(self, now: float | None = None) -> dict[str, list[dict]]:
        now = now or time.time()
        self._prune(now)
        return {
            "gp3": list(self.gp3),
            "watch": list(self.watch),
            "mouse": list(self.mouse),
        }

    def aligned_window(self, now: float | None = None, step_s: float = 0.1, max_staleness_s: float = 1.0) -> list[dict]:
        now = now or time.time()
        self._prune(now)
        start = now - self.window_seconds
        timeline = []
        tick = start

        gp3 = list(self.gp3)
        watch = list(self.watch)
        mouse = list(self.mouse)

        while tick <= now + 1e-9:
            timeline.append(
                {
                    "timestamp": tick,
                    "gp3": self._latest_before(gp3, tick, max_staleness_s),
                    "watch": self._latest_before(watch, tick, max_staleness_s),
                    "mouse": self._latest_before(mouse, tick, max_staleness_s),
                }
            )
            tick += step_s

        return timeline

    @staticmethod
    def _latest_before(source: list[dict], timestamp: float, max_staleness_s: float) -> dict | None:
        candidate = None
        for sample in source:
            if sample["timestamp"] <= timestamp:
                candidate = sample
            else:
                break

        if candidate is None:
            return None
        if timestamp - candidate["timestamp"] > max_staleness_s:
            return None
        return candidate


TelemetryBuffer = DataBuffer
