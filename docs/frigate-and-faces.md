# Frigate NVR, Apple Neural Engine Detector & Facial Recognition

This stack runs inside **OrbStack** (Docker Compose) on the Mac mini, paired with a native macOS object-detection server running on Apple Silicon's Neural Engine.

## Services (`frigate/docker-compose.yml`)

| Container | Image | Purpose | Ports |
| :--- | :--- | :--- | :--- |
| `frigate` | `ghcr.io/blakeblackshear/frigate:stable-standard-arm64` | NVR, RTSP restream (`go2rtc`), recording & detection | `5000`, `8971`, `8554`, `8555` |
| `mqtt` | `eclipse-mosquitto:2` | Local MQTT broker linking Frigate, Double Take & HA | `1883` |
| `double-take` | `jakowenko/double-take:latest` | Facial recognition orchestrator subscribing to Frigate MQTT | `3000` |
| `codeproject-ai` | `codeproject/ai-server:arm64` | Face detection & recognition inference backend | `32168` |

All four services use `restart: unless-stopped` so OrbStack brings them back automatically on reboot.

## Frigate Configuration & Secrets

- Main config: [`frigate/config/config.yml`](../frigate/config/config.yml) — monitors all 3 Reolink NVR channels (`driveway` ch01, `backyard` ch02, `doorbell` ch03) with `snapshots: enabled: true` so Double Take receives person snapshots.
- Secrets live in `frigate/.env` (gitignored). Start from [`frigate/.env.example`](../frigate/.env.example):
  ```env
  FRIGATE_REOLINK_PASSWORD=your_password_here
  HA_MQTT_USER=gargoyle
  HA_MQTT_PASSWORD=your_haos_mosquitto_bridge_password_here
  ```
- Frigate auto-generates `frigate/config/.jwt_secret` and its SQLite DBs (`frigate.db*`) on first boot — do not commit them.

## YOLO ONNX Model (`model_cache/yolo.onnx`)

`frigate/config/config.yml` expects a `320x320` NCHW float YOLO ONNX model at:

```text
~/gargoyle/frigate/config/model_cache/yolo.onnx
```

Because `frigate/config/model_cache/` is gitignored, on a fresh machine either:
- Copy your backed-up `yolo.onnx` (~12 MB) into `~/gargoyle/frigate/config/model_cache/yolo.onnx`, or
- Export a fresh `320x320` YOLOv9 / ONNX model per the Frigate ONNX detector documentation.

## Apple Silicon ANE Detector (`FrigateDetector.app`)

Frigate connects to the host detector via ZMQ at `tcp://host.docker.internal:5555`.

1. Install **Python 3.11** (`brew install python@3.11`).
2. Download `FrigateDetector.app` (Apple Silicon ZMQ ONNX detector for Frigate) and place it in `/Applications/FrigateDetector.app`.
   - On first manual open, right-click → **Open** once to clear macOS Gatekeeper (it creates its internal `venv/`). Then **close** the Terminal window before enabling the LaunchAgent.
3. Install and bootstrap [`daemons/com.gargoyle.frigatedetector.plist`](../daemons/com.gargoyle.frigatedetector.plist):

```bash
cp ~/gargoyle/daemons/com.gargoyle.frigatedetector.plist ~/Library/LaunchAgents/
chmod 644 ~/Library/LaunchAgents/com.gargoyle.frigatedetector.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.gargoyle.frigatedetector.plist
```

> **Avoid duplicate instances:** Make sure `FrigateDetector.app` is **not** in macOS Login Items and not left open in Terminal. Only the `com.gargoyle.frigatedetector` LaunchAgent should bind port `5555`.

## Double Take & CodeProject.AI

- Double Take config is tracked at [`frigate/double-take/config/config.yml`](../frigate/double-take/config/config.yml) and connects to:
  - MQTT: `mqtt:1883`
  - Frigate: `http://frigate:5000`
  - CodeProject.AI (DeepStack-compatible API): `http://codeproject-ai:32168`
- **CodeProject.AI fresh setup:** Open `http://localhost:32168` and verify the **Face Processing** module is installed and running.
- **Face training photos (not stored in Git):** Training images live under `frigate/double-take/train/<person>/`. Back up that folder separately if you want to restore face recognition without re-training in the Double Take UI (`http://localhost:3000`).
- **MQTT Bridge to Home Assistant:** The Docker `mqtt` container in `frigate/docker-compose.yml` runs a one-way Mosquitto bridge (`haos-bridge`) into the HAOS `core_mosquitto` broker (`192.168.1.209:1883`) using `HA_MQTT_USER` / `HA_MQTT_PASSWORD` from `frigate/.env`. It forwards `double-take/#`, `frigate/events`, `frigate/+/{person,dog,car}`, and `homeassistant/#` (MQTT discovery) without touching Zigbee2MQTT topics inside HAOS.
