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

### Gemini Assist returns `400 INVALID_ARGUMENT` (`GetLiveContext`)
- **Cause:** Outdated Home Assistant Core / `google-genai` SDK version (seen on HA Core `2026.1.3`).
- **Fix:** Update Home Assistant Core to `2026.12.3+` (with a pre-update backup).

### Gemini returns `503 UNAVAILABLE` or `429 RESOURCE_EXHAUSTED` (Search grounding)
- **Cause:** Free Tier Google AI Studio keys have `0` quota for Google Search grounding and are aggressively throttled during demand spikes; newer models (`gemini-helium`) can also experience temporary demand spikes.
- **Fix:** Link a Google Cloud Billing account (Paid Tier 1) in Google AI Studio. For low-latency voice Assist, use `models/gemini-2.5-flash` (`thinking_budget: 0`), and keep `models/gemini-helium` on `ai_task.google_ai_task` for camera vision.

### Reolink HA integration rejects password (`invalid_auth`)
- **Cause:** `frigate/.env` escapes literal `$` characters as `$$` for Docker Compose, whereas Home Assistant's Reolink config flow expects the raw unescaped password.
- **Fix:** Enter the actual Reolink password with a single `$` in Home Assistant.

### Checking Logs
- **FrigateDetector LaunchAgent:** `/tmp/frigatedetector.log`, `/tmp/frigatedetector.err`, and `~/Library/Logs/FrigateDetector/FrigateDetector.log`
- **HAOS autostart LaunchAgent:** `/tmp/homeassistant-vm.log`, `/tmp/homeassistant-vm.err`
- **VirtualBox VM logs:** `~/VirtualBox VMs/oraclelinux/Logs/VBox.log`
- **Docker services:** `docker logs --tail 50 <frigate|mqtt|double-take|codeproject-ai>`
