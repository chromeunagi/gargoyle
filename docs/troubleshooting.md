# Troubleshooting & Health Checks

## Quick Status Check

Run this on the Mac mini to verify every component at once:

```bash
# 1. Home Assistant VM & web UI
VBoxManage list runningvms
curl -sS -m 5 -o /dev/null -w "HA :8123 -> HTTP %{http_code}\n" http://homeassistant.local:8123

# 2. Docker containers (frigate, mqtt, double-take, codeproject-ai)
docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"

# 3. LaunchAgents & Apple Silicon detector port 5555
launchctl list | grep -iE 'gargoyle|homeassistant'
lsof -iTCP:5555 -sTCP:LISTEN -n -P
```

---

## Common Issues & Fixes

### Home Assistant unreachable after a Mac mini reboot
- **Cause:** VirtualBox VMs don't auto-start unless `com.homeassistant.vm.plist` is loaded.
- **Fix:**
  ```bash
  VBoxManage startvm "oraclelinux" --type headless
  ```
  Verify the LaunchAgent is loaded:
  ```bash
  launchctl list | grep com.homeassistant.vm
  ```
  Check `/tmp/homeassistant-vm.err` if it failed to launch at login.

### `mqtt` container is `Exited` (Frigate / Double Take can't connect)
- **Cause:** Missing `restart: unless-stopped` (fixed in `frigate/docker-compose.yml`) or OrbStack not running.
- **Fix:**
  ```bash
  cd ~/gargoyle/frigate && docker compose up -d
  docker logs --tail 20 mqtt
  ```

### `com.gargoyle.frigatedetector` keeps restarting (`exit code 1`)
- **Symptom:** `launchctl list | grep gargoyle` shows status `1`, and `/tmp/frigatedetector.log` shows:
  `ERROR - Server error: Address already in use (addr='tcp://*:5555')`
- **Cause:** Another copy of `FrigateDetector.app` (e.g., from a restored Terminal window or macOS Login Items) is already holding port `5555`.
- **Fix:**
  ```bash
  lsof -iTCP:5555 -n -P   # find the stray PID holding :5555
  kill <stray_pid>
  launchctl kickstart -k gui/$(id -u)/com.gargoyle.frigatedetector
  ```

### Checking Logs
- **FrigateDetector LaunchAgent:** `/tmp/frigatedetector.log`, `/tmp/frigatedetector.err`, and `~/Library/Logs/FrigateDetector/FrigateDetector.log`
- **HAOS autostart LaunchAgent:** `/tmp/homeassistant-vm.log`, `/tmp/homeassistant-vm.err`
- **VirtualBox VM logs:** `~/VirtualBox VMs/oraclelinux/Logs/VBox.log`
- **Docker services:** `docker logs --tail 50 <frigate|mqtt|double-take|codeproject-ai>`
