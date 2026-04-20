from __future__ import annotations

from dataclasses import dataclass, field


@dataclass(slots=True)
class AOI:
    name: str
    x_min: float
    x_max: float
    y_min: float
    y_max: float
    tags: list[str] = field(default_factory=list)

    def contains(self, x: float, y: float) -> bool:
        return self.x_min <= x <= self.x_max and self.y_min <= y <= self.y_max


DEFAULT_AOIS = {
    "scarcity_timer": AOI(
        name="scarcity_timer",
        x_min=0.72,
        x_max=0.98,
        y_min=0.05,
        y_max=0.18,
        tags=["urgency", "deceptive"],
    ),
    "cart_total": AOI(
        name="cart_total",
        x_min=0.70,
        x_max=0.98,
        y_min=0.42,
        y_max=0.62,
        tags=["summary"],
    ),
    "hidden_fee": AOI(
        name="hidden_fee",
        x_min=0.70,
        x_max=0.98,
        y_min=0.62,
        y_max=0.76,
        tags=["fee", "deceptive"],
    ),
    "primary_cta": AOI(
        name="primary_cta",
        x_min=0.60,
        x_max=0.92,
        y_min=0.78,
        y_max=0.92,
        tags=["cta", "primary"],
    ),
    "secondary_cta": AOI(
        name="secondary_cta",
        x_min=0.20,
        x_max=0.52,
        y_min=0.78,
        y_max=0.92,
        tags=["cta", "secondary"],
    ),
    "product_details": AOI(
        name="product_details",
        x_min=0.08,
        x_max=0.66,
        y_min=0.18,
        y_max=0.72,
        tags=["safe_zone", "details"],
    ),
}


class AOIManager:
    def __init__(self, initial_aois: dict[str, AOI] | None = None):
        self._aois: dict[str, AOI] = initial_aois.copy() if initial_aois else DEFAULT_AOIS.copy()

    def upsert(self, name: str, x_min: float, x_max: float, y_min: float, y_max: float, tags: list[str] | None = None) -> None:
        self._aois[name] = AOI(
            name=name,
            x_min=x_min,
            x_max=x_max,
            y_min=y_min,
            y_max=y_max,
            tags=tags or [],
        )

    def replace_all(self, boxes: list[dict]) -> None:
        self._aois = {}
        for box in boxes:
            self.upsert(
                name=box["name"],
                x_min=box["x_min"],
                x_max=box["x_max"],
                y_min=box["y_min"],
                y_max=box["y_max"],
                tags=box.get("tags", []),
            )

    def active_aoi(self, x: float | None, y: float | None) -> str | None:
        if x is None or y is None:
            return None

        for name, aoi in self._aois.items():
            if aoi.contains(x, y):
                return name
        return None

    def as_dict(self) -> dict[str, dict]:
        return {
            name: {
                "x_min": aoi.x_min,
                "x_max": aoi.x_max,
                "y_min": aoi.y_min,
                "y_max": aoi.y_max,
                "tags": aoi.tags,
            }
            for name, aoi in self._aois.items()
        }
