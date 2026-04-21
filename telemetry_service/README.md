# Telemetry Service

This module adds a standalone Python backend that:

- buffers GP3, watch, and mouse streams in a 5-second sliding window
- synchronizes disparate sampling rates onto a unified timeline
- accepts a 60-second baseline calibration stream for heart rate and pupil diameter
- maps gaze coordinates to static AOIs
- extracts real-time physiological and behavioral features
- runs a debounced intervention state machine with cooldown
- broadcasts UI intervention events over WebSockets

## Architecture

- `buffer.py`
  Sliding-window buffering and timestamp alignment.
- `baseline.py`
  Baseline calibration and persistence for resting HR and pupil signals.
- `aoi.py`
  Static AOI registry and gaze-to-AOI lookup.
- `features.py`
  HR slope, pupil z-score, saccade rate, mouse hesitation, active AOI, and click recency.
- `state_engine.py`
  Debounced `InterventionEngine` logic and global cooldown control.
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

- `productive_evaluation_pass`
  `P_z > 1.5`, low `S_rate`, low `M_hesitation`, no action.
- `extraneous_load_confusion`
  `P_z > 1.5`, high `S_rate`, high `M_hesitation` -> `clarity_popup`.
- `urgency_trap`
  steep positive `HR_slope`, gaze on `scarcity_timer` -> `grounding_popup`.
- `post_action_realization`
  steep positive `HR_slope` within 2 seconds of a click -> `reversal_popup`.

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

- `POST /baseline/start`
- `POST /baseline/finish`
- `POST /baseline/set`
- `POST /aois`
- `GET /status`
- `GET /health`

### WebSocket

- `ws://localhost:8765/ws/interventions`

Broadcast payload shape:

```json
{
  "type": "ui_intervention",
  "trigger": "grounding_popup",
  "state": "urgency_trap",
  "action": "grounding_popup",
  "reason": "HR is rising while the user is fixating on the scarcity timer.",
  "timestamp": 1684930.12,
  "cooldown_seconds": 45.0,
  "features": {
    "hr_slope": 2.4,
    "p_z": 1.8,
    "s_rate": 3.1,
    "m_hesitation": 0.72,
    "gaze_aoi": "scarcity_timer",
    "recent_click_within_2s": false
  }
}
```

## Frontend Integration Sketch

1. Stream normalized GP3 samples into `POST /ingest/gp3`.
2. Stream heart-rate updates into `POST /ingest/watch`.
3. Stream mouse movement and hover updates into `POST /ingest/mouse`.
4. Before live evaluation, call `POST /baseline/start` and feed the initial 60 seconds of watch + pupil data.
5. Open a WebSocket to `/ws/interventions`.
6. When an intervention payload arrives, map `action` to your UI component:
   - `clarity_popup`
   - `grounding_popup`
   - `reversal_popup`

## Notes

- AOI boxes are normalized to the viewport (`0.0` to `1.0`).
- Thresholds in `state_engine.py` are placeholders for piloting and calibration.
- The service is intentionally independent from the existing Vite middleware so you can test it in isolation first.
