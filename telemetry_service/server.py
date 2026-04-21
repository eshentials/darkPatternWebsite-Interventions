from __future__ import annotations

import time
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .aoi import AOIManager
from .baseline import BaselineCalibrator
from .buffer import DataBuffer
from .features import FeatureExtractor
from .models import (
    AOISetPayload,
    BaselineSessionPayload,
    BaselineStatsPayload,
    GP3Sample,
    MouseSample,
    WatchSample,
)
from .state_engine import InterventionEngine


SERVICE_DIR = Path(__file__).resolve().parent
BASELINE_PATH = SERVICE_DIR / "baseline_stats.json"


class WebSocketBroadcaster:
    def __init__(self):
        self.connections: set[WebSocket] = set()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self.connections.discard(websocket)

    async def broadcast(self, payload: dict) -> None:
        stale = []
        for connection in self.connections:
            try:
                await connection.send_json(payload)
            except Exception:
                stale.append(connection)
        for connection in stale:
            self.disconnect(connection)


aoi_manager = AOIManager()
baseline_calibrator = BaselineCalibrator(BASELINE_PATH)
telemetry_buffer = DataBuffer(window_seconds=5.0)
feature_extractor = FeatureExtractor(
    aoi_manager=aoi_manager,
    baseline_path=BASELINE_PATH,
    baseline_calibrator=baseline_calibrator,
)
state_engine = InterventionEngine()
broadcaster = WebSocketBroadcaster()

app = FastAPI(title="Telemetry Intervention Service", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


async def process_and_maybe_emit() -> dict:
    raw_window = telemetry_buffer.get_window()
    aligned_window = telemetry_buffer.aligned_window()
    features = feature_extractor.compute(raw_window=raw_window, aligned_window=aligned_window)
    decision = state_engine.evaluate(features)

    if decision is not None:
        payload = decision.to_payload()
        await broadcaster.broadcast(payload)
        return {"features": features.to_dict(), "decision": payload}

    return {"features": features.to_dict(), "decision": None}


@app.get("/health")
async def health() -> dict:
    return {"ok": True}


@app.get("/status")
async def status() -> dict:
    raw_window = telemetry_buffer.get_window()
    aligned_window = telemetry_buffer.aligned_window()
    features = feature_extractor.compute(raw_window=raw_window, aligned_window=aligned_window)
    return {
        "features": features.to_dict(),
        "engine": state_engine.status(),
        "aoi_definitions": aoi_manager.as_dict(),
        "baseline": baseline_calibrator.status(),
    }


@app.post("/baseline/start")
async def start_baseline(payload: BaselineSessionPayload) -> dict:
    baseline_calibrator.start(duration_seconds=payload.duration_seconds)
    return {"success": True, "baseline": baseline_calibrator.status()}


@app.post("/baseline/finish")
async def finish_baseline() -> dict:
    baseline = baseline_calibrator.finish()
    return {"success": True, "baseline": baseline, "status": baseline_calibrator.status()}


@app.post("/baseline/set")
async def set_baseline(payload: BaselineStatsPayload) -> dict:
    baseline = feature_extractor.set_baselines(
        heart_rate_mean=payload.heart_rate_mean,
        heart_rate_std=payload.heart_rate_std,
        pupil_mean=payload.pupil_mean,
        pupil_std=payload.pupil_std,
    )
    return {"success": True, "baseline": baseline}


@app.post("/aois")
async def replace_aois(payload: AOISetPayload) -> dict:
    aoi_manager.replace_all([box.model_dump() for box in payload.aois])
    return {"success": True, "count": len(payload.aois), "aoi_definitions": aoi_manager.as_dict()}


@app.post("/ingest/gp3")
async def ingest_gp3(sample: GP3Sample) -> dict:
    stored = telemetry_buffer.add_gp3(sample.model_dump())
    baseline_calibrator.ingest_gp3(stored)
    result = await process_and_maybe_emit()
    return {"accepted": True, "sample": stored, **result}


@app.post("/ingest/watch")
async def ingest_watch(sample: WatchSample) -> dict:
    stored = telemetry_buffer.add_watch(sample.model_dump())
    baseline_calibrator.ingest_watch(stored)
    result = await process_and_maybe_emit()
    return {"accepted": True, "sample": stored, **result}


@app.post("/ingest/mouse")
async def ingest_mouse(sample: MouseSample) -> dict:
    stored = telemetry_buffer.add_mouse(sample.model_dump())
    result = await process_and_maybe_emit()
    return {"accepted": True, "sample": stored, **result}


@app.post("/evaluate")
async def evaluate_current_window() -> dict:
    return await process_and_maybe_emit()


@app.websocket("/ws/interventions")
async def interventions_socket(websocket: WebSocket) -> None:
    await broadcaster.connect(websocket)
    await websocket.send_json(
        {
            "type": "service_ready",
            "timestamp": time.time(),
            "engine": state_engine.status(),
        }
    )
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        broadcaster.disconnect(websocket)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(
        "telemetry_service.server:app",
        host="0.0.0.0",
        port=8765,
        reload=True,
    )
