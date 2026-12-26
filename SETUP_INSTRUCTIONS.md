# Gargoyle Disaster Recovery / Fresh Install

Follow this checklist to rebuild the full Mac mini stack (Home Assistant OS + Frigate NVR + Apple Neural Engine detector + Double Take / CodeProject.AI) from scratch.

See the topic guides in [`docs/`](docs/) for deeper configuration details.

---

## 1. Prerequisites (macOS on Apple Silicon)

- **Homebrew** and **Python 3.11** (`brew install python@3.11`)
- **OrbStack** (preferred over Docker Desktop; enable *Start at login* in OrbStack settings so containers come back automatically after reboots)
- **VirtualBox 7.2+ for Apple Silicon** (for Home Assistant OS)
- **`FrigateDetector.app`** installed in `/Applications/` (Apple Silicon ZMQ ONNX detector — see [`docs/frigate-and-faces.md`](docs/frigate-and-faces.md))

---

## 2. Clone the Repository & Create Secrets

```bash
git clone https://github.com/chromeunagi/gargoyle.git ~/gargoyle
cd ~/gargoyle/frigate
cp .env.example .env
```

Edit `~/gargoyle/frigate/.env` and set `FRIGATE_REOLINK_PASSWORD` to your real camera password (`.env` is gitignored).

---

## 3. Install the ONNX Model & Apple Neural Engine Daemon

1. Place your YOLO ONNX model at `~/gargoyle/frigate/config/model_cache/yolo.onnx` (see [`docs/frigate-and-faces.md`](docs/frigate-and-faces.md)).
2. Install and bootstrap the detector LaunchAgent:

```bash
cp ~/gargoyle/daemons/com.gargoyle.frigatedetector.plist ~/Library/LaunchAgents/
chmod 644 ~/Library/LaunchAgents/com.gargoyle.frigatedetector.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.gargoyle.frigatedetector.plist
```

> **Important:** Do **not** also add `FrigateDetector.app` to macOS Login Items or leave it running manually in Terminal — a second copy will clash on TCP port `5555` and cause the LaunchAgent to crash-loop.

---

## 4. Boot the Frigate / MQTT / Double Take / CodeProject.AI Stack

```bash
cd ~/gargoyle/frigate
docker compose up -d
```

- Frigate UI: `http://localhost:5000` (or `https://localhost:8971`)
- Double Take UI: `http://localhost:3000`
- CodeProject.AI UI: `http://localhost:32168` (verify the Face Processing module is enabled)
- Restore any backed-up face-training photos into `~/gargoyle/frigate/double-take/train/`

See [`docs/frigate-and-faces.md`](docs/frigate-and-faces.md) for details.

---

## 5. Provision & Auto-Start Home Assistant OS (VirtualBox)

1. Download the latest ARM64 VMDK image (`haos_generic-aarch64-*.vmdk.zip`) from the [Home Assistant OS releases](https://github.com/home-assistant/operating-system/releases) and unzip it.
2. Create the VM using the helper script (moves the `.vmdk` out of `~/Downloads` into `~/VirtualBox VMs/oraclelinux/`):

```bash
~/gargoyle/scripts/create-haos-vm.sh ~/Downloads/haos_generic-aarch64-*.vmdk
```

3. Install the HAOS autostart LaunchAgent so it boots headlessly on login/reboot:

```bash
cp ~/gargoyle/daemons/com.homeassistant.vm.plist ~/Library/LaunchAgents/
chmod 644 ~/Library/LaunchAgents/com.homeassistant.vm.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.homeassistant.vm.plist
```

4. Wait ~60 seconds, then open `http://homeassistant.local:8123` and restore your latest Home Assistant backup (`.tar`).

See [`docs/home-assistant.md`](docs/home-assistant.md) for VM specs, backup strategy, integrations, and password reset commands.

---

## 6. Post-Install Verification

Run the health check commands in [`docs/troubleshooting.md`](docs/troubleshooting.md) to verify Home Assistant (`:8123`), MQTT (`:1883`), Frigate (`:5000`), Double Take (`:3000`), CodeProject.AI (`:32168`), and `FrigateDetector` (`:5555`).
