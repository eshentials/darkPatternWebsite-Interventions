# Telemetry Service

This module adds a standalone Python backend that:

- buffers GP3, watch, and mouse streams in a 5-second sliding window
- synchronizes disparate sampling rates onto a unified timeline
- maps gaze coordinates to static AOIs
- extracts real-time physiological and behavioral features
- runs an AOI-enhanced state machine with debounce and cooldown
- broadcasts UI intervention events over WebSockets

## Architecture

- `buffer.py`
  Sliding-window buffering and timestamp alignment.
- `aoi.py`
  Static AOI registry and gaze-to-AOI lookup.
- `features.py`
  HR slope, pupil z-score, saccade rate, mouse hesitation, active AOI, and AOI transitions.
- `state_engine.py`
  Debounced state-machine logic and global cooldown control.
- `server.py`
  FastAPI entrypoint with HTTP ingest endpoints and WebSocket broadcasting.

## Default AOIs

The service ships with placeholder normalized bounding boxes for:

- `scarcity_timer`
- `cart_total`
- `hidden_fee`
- `primary_cta`
- `secondary_cta`
- `product_details`

You can replace them at runtime with `POST /aois`.

## State Machine

The default state engine implements the requested logic with placeholder thresholds:

- `productive_load_pass`
  `P_z > 1.5`, gaze on `product_details`, low mouse hesitation.
- `extraneous_load_confusion`
  `P_z > 1.5`, high AOI transitions, high mouse hesitation, toggling across cost AOIs.
- `urgency_trap`
  steep positive `HR_slope`, gaze on `scarcity_timer`.
- `hesitation_confirmshaming`
  gaze toggling between `primary_cta` and `secondary_cta`, high mouse hesitation.

Execution rules:

- debounce: 3 seconds
- global cooldown after a trigger: 45 seconds

## Run

```bash
python3 -m pip install -r telemetry_service/requirements.txt
python3 -m uvicorn telemetry_service.server:app --host 0.0.0.0 --port 8765 --reload
```

You can also use the module entrypoint:

```bash
python3 -m telemetry_service.server
```

## API

### Ingest endpoints

- `POST /ingest/gp3`
- `POST /ingest/watch`
- `POST /ingest/mouse`

Each ingest request recomputes the current 5-second window and, if a debounced state is active, emits a WebSocket payload.

### Config endpoints

- `POST /baseline/pupil`
- `POST /aois`
- `GET /status`
- `GET /health`

### WebSocket

- `ws://localhost:8765/ws/interventions`

Broadcast payload shape:

```json
{
  "type": "ui_intervention",
  "state": "urgency_trap",
  "action": "grounding_popup",
  "reason": "HR is rising while the user is fixating on the scarcity timer.",
  "cooldown_seconds": 45.0,
  "features": {
    "hr_slope": 2.4,
    "p_z": 1.8,
    "s_rate": 3.1,
    "m_hesitation": 0.72,
    "gaze_aoi": "scarcity_timer",
    "aoi_transitions": 5
  }
}
```

## Frontend Integration Sketch

1. Stream normalized GP3 samples into `POST /ingest/gp3`.
2. Stream heart-rate updates into `POST /ingest/watch`.
3. Stream mouse movement and hover updates into `POST /ingest/mouse`.
4. Open a WebSocket to `/ws/interventions`.
5. When an intervention payload arrives, map `action` to your UI component:
   - `clarity_popup`
   - `grounding_popup`
   - `neutral_reframing_tooltip`

## Notes

- AOI boxes are normalized to the viewport (`0.0` to `1.0`).
- Thresholds in `state_engine.py` are placeholders for piloting and calibration.
- The service is intentionally independent from the existing Vite middleware so you can test it in isolation first.
