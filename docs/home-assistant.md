# Home Assistant OS (VirtualBox on Apple Silicon)

Home Assistant OS (HAOS) runs as a headless ARM64 VirtualBox VM on the Mac mini so it gets full Supervisor + App support and its own LAN IP via bridged Ethernet.

## VM Specification

| Setting | Value |
| :--- | :--- |
| VM Name | `oraclelinux` (matched by `daemons/com.homeassistant.vm.plist`) |
| OS Type | `Oracle_arm64` |
| Firmware | EFI (`UEFI Secure Boot` disabled) |
| CPU / RAM | 2 vCPUs / 2048 MB |
| Storage Controller | `VirtioSCSI` (bootable, Port 0) |
| Disk Image | `~/VirtualBox VMs/oraclelinux/haos_generic-aarch64-*.vmdk` |
| Network | Bridged Adapter on `en0: Ethernet` (`82540EM`) |

> **Keep the `.vmdk` inside `~/VirtualBox VMs/oraclelinux/`** — never leave it attached in `~/Downloads` where it could be deleted by a cleanup.

## Provisioning from Scratch

1. Install **VirtualBox 7.2+ for Apple Silicon** (macOS ARM64 host build).
2. Download `haos_generic-aarch64-*.vmdk.zip` from [home-assistant/operating-system Releases](https://github.com/home-assistant/operating-system/releases) and unzip it.
3. Run the provisioning script:

```bash
~/gargoyle/scripts/create-haos-vm.sh ~/Downloads/haos_generic-aarch64-*.vmdk
```

To use a different Ethernet interface name (check with `VBoxManage list bridgedifs`), pass it as the third argument:

```bash
~/gargoyle/scripts/create-haos-vm.sh ~/Downloads/haos_generic-aarch64-*.vmdk oraclelinux "en0: Ethernet"
```

## Auto-Start on Reboot (LaunchAgent)

VirtualBox does not automatically restart VMs when macOS reboots. Install [`daemons/com.homeassistant.vm.plist`](../daemons/com.homeassistant.vm.plist):

```bash
cp ~/gargoyle/daemons/com.homeassistant.vm.plist ~/Library/LaunchAgents/
chmod 644 ~/Library/LaunchAgents/com.homeassistant.vm.plist
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.homeassistant.vm.plist
```

Manual VM controls:

```bash
# Start headless
VBoxManage startvm "oraclelinux" --type headless

# Graceful ACPI shutdown
VBoxManage controlvm "oraclelinux" acpipowerbutton

# Check running VMs
VBoxManage list runningvms
```

## Remote HTTPS Access (Tailscale Serve)

Remote access (including the iPhone Home Screen 3D app from cellular/away) runs through the official **Tailscale** HA App (`a0d7b954_tailscale`) with Let's Encrypt HTTPS via Tailscale Serve:

1. Install the **Tailscale** App in Home Assistant and authenticate it to your tailnet (`boot: auto`, `watchdog: true`, `share_homeassistant: "serve"`).
2. Enable **HTTPS Certificates** and **MagicDNS** in the Tailscale Admin Console.
3. Configure Home Assistant's HTTP trusted proxies for local Tailscale reverse-proxying:
   - **HA 2026.12+:** HTTP settings live in `.storage/http` (UI: **Settings → System → Network → Reverse Proxy**, or WS commands `http/config/configure` + `http/config/promote`) with `use_x_forwarded_for: true` and `trusted_proxies: ["127.0.0.1/32", "::1/128"]`.
   - Do **not** duplicate an `http:` block in `configuration.yaml` on 2026.12+ once migrated.
4. Access HA and the 3D app remotely at:
   - Home Assistant: `https://homeassistant.tail8f2224.ts.net`
   - Storybook 3D Home: `https://homeassistant.tail8f2224.ts.net/local/storybook/index.html`

## Installed Apps, Integrations & Key Devices

| Area | Integration / App | Key Entities / Notes |
| :--- | :--- | :--- |
| **Remote Access** | Tailscale App (`a0d7b954_tailscale`) | `share_homeassistant: serve` |
| **File Deploy** | File editor App (`core_configurator`) | Used by `apps/storybook-home-3d/scripts/deploy-ha.mjs` |
| **Zigbee** | Zigbee2MQTT (`45df7312_zigbee2mqtt`) + Mosquitto | Lamps including Innr AE 262 (`light.lamp_round_bedroom`, "Bedroom Lamp"), ThirdReality plugs, switches |
| **Rivian R2 ("Slider")** | Rivian Unofficial (`bretterer/home-assistant-rivian`, HACS) | `sensor.driveway_slider_battery_state_of_charge`, `device_tracker.driveway_slider`, 141 entities. *(Cabin preheat requires pairing a future ESP32 Bluetooth Proxy as a phone key.)* |
| **Bedroom Blinds** | Official Tuya integration via **Smart Life** app | Yoolax `BLE Gateway Pro` + `BLE Roller V2` → `cover.ble_roller_v2_curtain` ("Bedroom Blinds"). Note: Tuya blocks OEM QR login from the Yoolax Home app — keep paired in Smart Life. |
| **Weather** | Met.no (`weather.forecast_home`) | Provides current state + live `hourly` (exact `in/hr` precip & cloud cover) and `daily` forecasts via `weather/subscribe_forecast`. |
| **Driveway Fleet AI** | Google Generative AI (`ai_task.google_ai_driveway_lite`) | `script.scan_driveway_fleet` + `automation.driveway_fleet_detector` (Rivian arrival/departure trigger, 10m person cooldown, true 30m daytime / 2h overnight periodic cadence, 100/day circuit breaker). |
| **Mac Mini Stack** | MQTT (`<mac-mini-ip>:1883`), Frigate (`:5000`), Cropper (`:8765`) | See [`docs/assist-llm-and-cameras.md`](assist-llm-and-cameras.md) and [`docs/frigate-and-faces.md`](frigate-and-faces.md). |

## Custom Automations, Scripts & Helpers (Tracked in Git)

Secret-free YAML exports of all custom HA logic live in [`home-assistant/`](../home-assistant/):
- [`home-assistant/automations.yaml`](../home-assistant/automations.yaml) — 8 automations (Driveway Fleet Detector, Driveway Scans Midnight Reset, Bedroom Blinds Schedule, Front Doorbell AI Alert, Front Door Notification Actions, Sunset Lights, All Lights On/Off).
- [`home-assistant/scripts.yaml`](../home-assistant/scripts.yaml) — 3 scripts (`scan_driveway_fleet`, `check_camera`, `web_search`).
- [`home-assistant/helpers.yaml`](../home-assistant/helpers.yaml) — 12 custom helpers (driveway counter/cooldown/state, front door crop/cooldown, bedroom blinds stop limits & schedule toggles/times, garage switch).

## Backups & Restore (Not Stored in Git)

The HAOS `.vmdk` (~13 GB) and Home Assistant `.storage/` credentials are excluded from Git.

- **Automatic Backups:** Daily automatic full backups (including database & all Apps) are configured in Home Assistant (**Settings → System → Backups**), retaining recent copies locally.
- **Off-VM Safety Copy:** Because local HA backups live inside the `.vmdk` virtual disk, periodically download a `.tar` snapshot + save your **Backup Emergency Kit** (encryption key) off-VM (e.g., to iCloud Drive or an external drive) — or add a Google Drive / NAS backup location in HA Backup settings.
- **Restoring:** On first boot of a fresh HAOS image (`http://homeassistant.local:8123`), choose **Restore from Backup** on the onboarding screen and upload your latest `.tar` archive.

## Resetting a Forgotten Home Assistant Password

1. Open the VM console in **VirtualBox.app** (select `oraclelinux` → **Show**), or SSH into HAOS.
2. At the `ha >` prompt, run:

```text
auth reset --username <your_username> --password <new_password>
```

If you're unsure of the username, drop to the host shell (`login`) and inspect `/mnt/data/supervisor/homeassistant/.storage/auth` for the `"username"` field.
