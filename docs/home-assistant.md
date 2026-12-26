# Home Assistant OS (VirtualBox on Apple Silicon)

Home Assistant OS (HAOS) runs as a headless ARM64 VirtualBox VM on the Mac mini so it gets full Supervisor + Add-on support and its own LAN IP via bridged Ethernet.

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

The LaunchAgent is idempotent: at login it checks `VBoxManage list runningvms` and starts `"oraclelinux"` headlessly only if it isn't already running.

Manual VM controls:

```bash
# Start headless
VBoxManage startvm "oraclelinux" --type headless

# Graceful ACPI shutdown
VBoxManage controlvm "oraclelinux" acpipowerbutton

# Check running VMs
VBoxManage list runningvms
```

## Backups & Restore (Not Stored in Git)

The HAOS `.vmdk` (~13 GB) and Home Assistant `.storage/` credentials are excluded from this repository.

- **Recommended backup strategy:** Enable Home Assistant's built-in automatic backups (Settings → System → Backups) synced to Google Drive / iCloud / NAS, or copy a periodic `.tar` backup off the Mac mini.
- **Restoring:** On first boot of a fresh HAOS image (`http://homeassistant.local:8123`), choose **Restore from Backup** on the onboarding screen and upload your latest `.tar` archive.

## Integrations with the Mac Mini Stack

When connecting Home Assistant to the Docker services running on the Mac mini, use the Mac mini's LAN IP (or hostname) rather than `localhost`:

- **MQTT Integration:** Broker `<mac-mini-lan-ip>`, Port `1883` (anonymous auth enabled in `frigate/docker-compose.yml`).
- **Frigate (HACS Integration):** URL `http://<mac-mini-lan-ip>:5000`.
- **Google Gemini Assist, Reolink NVR & `ha-mcp`:** See [`docs/assist-llm-and-cameras.md`](assist-llm-and-cameras.md) for the Assist pipeline, `script.web_search`, `script.check_camera`, Reolink RLN8-410 entity mapping, iPhone Action Button setup, and Antigravity MCP config.

## Resetting a Forgotten Home Assistant Password

Home Assistant stores user passwords as bcrypt hashes inside the VM, so plaintext passwords cannot be retrieved. To check usernames or reset a password:

1. Open the VM console in **VirtualBox.app** (select `oraclelinux` → **Show**), or SSH into HAOS if the SSH add-on is enabled.
2. At the `ha >` prompt, run:

```text
auth reset --username <your_username> --password <new_password>
```

If you're unsure of the username, drop to the host shell (`login`) and inspect `/mnt/data/supervisor/homeassistant/.storage/auth` for the `"username"` field.
