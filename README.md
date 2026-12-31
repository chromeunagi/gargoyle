# Gargoyle

Disaster-recovery repo and configuration for the Mac mini (Apple Silicon) home NVR + smart-home server running **Home Assistant OS (HAOS)**, the **Storybook 3D Home** web app, **Frigate NVR**, **Double Take + CodeProject.AI** facial recognition, **Mosquitto MQTT**, **Apple Neural Engine** object detection, **Gemini Assist + Driveway Fleet Vision**, **Tailscale HTTPS remote access**, and **Reolink PoE cameras**.

## Architecture & Port Map

| Component | Runtime | Port(s) / URL | Auto-Start |
| :--- | :--- | :--- | :--- |
| **Home Assistant OS** (`oraclelinux` VM) | VirtualBox 7.2+ (ARM64, bridged `en0`) | `8123` (LAN), `4357` (Observer), Tailscale HTTPS | `daemons/com.homeassistant.vm.plist` |
| **Storybook 3D Home App** | Static React/Three.js bundle hosted by HA | `/local/storybook/index.html` (LAN & Tailscale) | Served by HA (`/config/www/storybook/`) |
| **HA Snapshot Cropper** | Native macOS Python HTTP service | `8765` | `daemons/com.assistant.ha-snapshot-cropper.plist` |
| **Frigate NVR** | OrbStack / Docker Compose | `5000`, `8971`, `8554`, `8555` | OrbStack + `restart: unless-stopped` |
| **Mosquitto MQTT** | OrbStack / Docker Compose | `1883` | OrbStack + `restart: unless-stopped` |
| **Double Take** | OrbStack / Docker Compose | `3000` | OrbStack + `restart: unless-stopped` |
| **CodeProject.AI** | OrbStack / Docker Compose | `32168` | OrbStack + `restart: unless-stopped` |
| **FrigateDetector (ANE)** | Native macOS (`FrigateDetector.app`) | `5555` (ZMQ) | `daemons/com.gargoyle.frigatedetector.plist` |
| **Wyoming Whisper (STT)** | OrbStack / Docker Compose | `10300` | OrbStack + `restart: unless-stopped` |
| **Wyoming One / Kokoro-82M (TTS)** | OrbStack / Docker Compose | `10400`, `8090` (HUD) | OrbStack + `restart: unless-stopped` |
| **Wyoming Piper (Fallback TTS)** | OrbStack / Docker Compose | `10200` | OrbStack + `restart: unless-stopped` |

## Documentation

- [**`SETUP_INSTRUCTIONS.md`**](SETUP_INSTRUCTIONS.md) — End-to-end fresh install / disaster recovery checklist.
- [**`docs/home-assistant.md`**](docs/home-assistant.md) — Home Assistant OS VM setup, Tailscale HTTPS + HTTP proxies, backups, integrations (Rivian, Tuya blinds, Zigbee2MQTT, Driveway AI), and password reset.
- [**`docs/storybook-3d-app.md`**](docs/storybook-3d-app.md) — 3D Storybook Home web app architecture, local dev, HA deployment (`npm run deploy:ha`), iOS 27 Home Screen PWA setup, and `ha-snapshot-cropper`.
- [**`docs/assist-llm-and-cameras.md`**](docs/assist-llm-and-cameras.md) — Gemini Assist pipeline, live Google Search & camera vision scripts, Reolink NVR cameras, iPhone Action Button, and `ha-mcp`.
- [**`docs/frigate-and-faces.md`**](docs/frigate-and-faces.md) — Frigate NVR, Apple Silicon ANE detector, ONNX model, MQTT, Double Take, and CodeProject.AI setup.
- [**`docs/troubleshooting.md`**](docs/troubleshooting.md) — Health checks and fixes for common reboot/daemon issues.

## Repo Layout

```text
gargoyle/
├── README.md
├── SETUP_INSTRUCTIONS.md
├── apps/
│   └── storybook-home-3d/        # React + Three.js 3D smart home web app + HA deploy script
├── services/
│   └── ha-snapshot-cropper/      # Doorbell AI bounding-box face cropper HTTP daemon (:8765)
├── home-assistant/
│   ├── automations.yaml          # Secret-free DR export of all custom HA automations
│   ├── scripts.yaml              # Secret-free DR export of all custom HA scripts
│   └── helpers.yaml              # Secret-free DR export of all custom HA helpers
├── docs/
│   ├── assist-llm-and-cameras.md
│   ├── frigate-and-faces.md
│   ├── home-assistant.md
│   ├── storybook-3d-app.md
│   └── troubleshooting.md
├── daemons/
│   ├── com.assistant.ha-snapshot-cropper.plist
│   ├── com.gargoyle.frigatedetector.plist
│   └── com.homeassistant.vm.plist
├── scripts/
│   └── create-haos-vm.sh
└── frigate/
    ├── .env.example
    ├── docker-compose.yml
    ├── config/
    │   └── config.yml
    └── double-take/
        └── config/
            └── config.yml
```

> **Secrets & large/runtime files are intentionally excluded from Git:** `frigate/.env`, `apps/storybook-home-3d/.env.local`, `apps/storybook-home-3d/node_modules/`, `apps/storybook-home-3d/dist/`, `frigate/config/.jwt_secret`, `frigate/config/model_cache/yolo.onnx`, `frigate/storage/`, `frigate/double-take/train/`, `frigate/double-take/config/secrets.yml`, SQLite DBs, logs, and the HAOS `.vmdk` image.
