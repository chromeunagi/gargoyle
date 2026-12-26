# Gargoyle

Disaster-recovery repo and configuration for the Mac mini (Apple Silicon) home NVR + smart-home server running **Frigate NVR**, **Double Take + CodeProject.AI** facial recognition, **Mosquitto MQTT**, **Apple Neural Engine** object detection, **Home Assistant OS (HAOS)**, **Gemini Assist + Live Camera Vision**, and **Reolink PoE cameras**.

## Architecture & Port Map

| Component | Runtime | Port(s) | Auto-Start |
| :--- | :--- | :--- | :--- |
| **Home Assistant OS** (`oraclelinux` VM) | VirtualBox 7.2+ (ARM64, bridged `en0`) | `8123` (UI), `4357` (Observer) | `daemons/com.homeassistant.vm.plist` |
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
- [**`docs/home-assistant.md`**](docs/home-assistant.md) — Home Assistant OS VM setup, autostart LaunchAgent, backups, integrations, and password reset.
- [**`docs/assist-llm-and-cameras.md`**](docs/assist-llm-and-cameras.md) — Gemini Assist pipeline, live Google Search & camera vision scripts, Reolink NVR cameras, iPhone Action Button, and `ha-mcp`.
- [**`docs/frigate-and-faces.md`**](docs/frigate-and-faces.md) — Frigate NVR, Apple Silicon ANE detector, ONNX model, MQTT, Double Take, and CodeProject.AI setup.
- [**`docs/troubleshooting.md`**](docs/troubleshooting.md) — Health checks and fixes for common reboot/daemon issues.

## Repo Layout

```text
gargoyle/
├── README.md
├── SETUP_INSTRUCTIONS.md
├── docs/
│   ├── assist-llm-and-cameras.md
│   ├── home-assistant.md
│   ├── frigate-and-faces.md
│   └── troubleshooting.md
├── daemons/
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

> **Secrets & large/runtime files are intentionally excluded from Git:** `frigate/.env`, `frigate/config/.jwt_secret`, `frigate/config/model_cache/yolo.onnx`, `frigate/storage/`, `frigate/double-take/train/`, `frigate/double-take/config/secrets.yml`, SQLite DBs, and the HAOS `.vmdk` image.
