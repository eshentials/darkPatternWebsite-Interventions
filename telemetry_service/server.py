from __future__ import annotations

import time
from pathlib import Path

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .aoi import AOIManager
from .buffer import TelemetryBuffer
from .features import FeatureExtractor
from .models import AOISetPayload, BaselinePayload, GP3Sample, MouseSample, WatchSample
from .state_engine import StateEngine


SERVICE_DIR = Path(__file__).resolve().parent
BASELINE_PATH = SERVICE_DIR / "pupil_baseline.json"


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
telemetry_buffer = TelemetryBuffer(window_seconds=5.0)
feature_extractor = FeatureExtractor(aoi_manager=aoi_manager, baseline_path=BASELINE_PATH)
state_engine = StateEngine()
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
    }


@app.post("/baseline/pupil")
async def update_pupil_baseline(payload: BaselinePayload) -> dict:
    feature_extractor.set_pupil_baseline(mean=payload.pupil_mean, std=payload.pupil_std)
    return {"success": True, "baseline": feature_extractor.pupil_baseline}


@app.post("/aois")
async def replace_aois(payload: AOISetPayload) -> dict:
    aoi_manager.replace_all([box.model_dump() for box in payload.aois])
    return {"success": True, "count": len(payload.aois), "aoi_definitions": aoi_manager.as_dict()}


@app.post("/ingest/gp3")
async def ingest_gp3(sample: GP3Sample) -> dict:
    stored = telemetry_buffer.add_gp3(sample.model_dump())
    result = await process_and_maybe_emit()
    return {"accepted": True, "sample": stored, **result}


@app.post("/ingest/watch")
async def ingest_watch(sample: WatchSample) -> dict:
    stored = telemetry_buffer.add_watch(sample.model_dump())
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
