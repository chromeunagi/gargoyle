# Storybook 3D Home App & Snapshot Cropper

[`apps/storybook-home-3d/`](../apps/storybook-home-3d/) is a custom React + Three.js (`@react-three/fiber`) isometric 3D smart-home interface for 480 Sierra Point, deployed directly as static files inside Home Assistant (`/config/www/storybook/`).

---

## Key Features

- **Full 3-Story Cutaway & Floor Slicing:** Levels 1, 2, and 3 (including the remodeled walnut Level 3 bedroom with bed, nightstands, slatted oak wardrobe, 6-drawer dresser, ceiling fan, Bedroom Lamp, and animated linen beige Yoolax roller blinds), plus driveway, backyard decks, and interactive Room Editor (`data/house-layout.json`).
- **Live Home Assistant WebSocket Control:** Auto-connects via HA OAuth (when hosted on `/local/storybook/`), HA iframe session, or Long-Lived Access Token. Shows a full-screen blurred login gate whenever not live-connected so preview mode can't be mistaken for live control.
- **Driveway Fleet AI & Rivian R2 ("Slider"):** Renders live parked vehicles from `input_text.driveway_cars_state`, floating Rivian battery % badge (`sensor.driveway_slider_battery_state_of_charge`), and a tappable vehicle detail card (auto-unlocks Cabin Preheat if a climate entity appears after future ESP32 phone-key pairing).
- **Bedroom Blinds Controls:** Level 3 only (excluded from All-Floors view). Tap the blinds badge to flip between your configured low-stop (`input_number.bedroom_blinds_low_stop`, default `3%`) and open-stop (`100%`); long-press (~420 ms) to edit stop limits and daily morning/evening schedule helpers.
- **Live Multi-Tier 3D Weather & Story Rail Forecast:** Subscribes live to `weather.forecast_home` hourly + daily forecasts (`weather/subscribe_forecast`). Renders 4 distinct rain intensities (`drizzle` / `light` / `moderate` / `heavy`) based on live `in/hr`, drifting fog mist, storm clouds, and wind-slanted rain/leaves. Tapping the weather pill springs out an Editorial Story Rail forecast modal directly from the pill, with tap-to-scrub 6-hour windows and a 5-day outlook.
- **iOS 27 Home Screen PWA & Cache-Busting:**
  - `vite.config.ts` embeds `assets/apple-touch-icon.png` (opaque 180×180 RGB PNG) directly into `index.html` as a `data:image/png;base64,...` `<link rel="apple-touch-icon">` tag (works around iOS 27's URL-icon bug).
  - Emits `version.json` on every build; `App.tsx` checks it on load/focus and reloads with `?v=<buildId>` to bypass Home Assistant's 31-day `/local/` cache.

---

## Local Development & Deploying to Home Assistant

### 1. Configure `.env.local` (gitignored)

```bash
cd ~/gargoyle/apps/storybook-home-3d
cp .env.local.example .env.local
```

Set `VITE_HA_TOKEN` to a Home Assistant Long-Lived Access Token.

### 2. Install & Run Locally

```bash
npm install
npm run dev
```

### 3. Build & Deploy to Home Assistant

```bash
npm run deploy:ha
```

`scripts/deploy-ha.mjs` runs `VITE_HA_TOKEN='' npm run build` (so your dev token is **never** bundled into production JS!) and uploads `dist/*` + `data/house-layout.json` to `/homeassistant/www/storybook/` via the HA **File editor** app (`core_configurator`), then verifies `HTTP 200` on every asset.

### 4. Adding to iPhone Home Screen

1. Open `https://homeassistant.tail8f2224.ts.net/local/storybook/index.html` in Safari (with Tailscale connected).
2. Tap **Share → Add to Home Screen** and confirm the house icon appears in the preview.
3. Launch from the Home Screen and tap **Sign in with Home Assistant** once to authorize OAuth.

---

## HA Snapshot Cropper Service (`:8765`)

[`services/ha-snapshot-cropper/server.py`](../services/ha-snapshot-cropper/server.py) is a tiny local Python HTTP daemon used by `automation.front_doorbell_ai_alert` to crop 2560×1920 Reolink doorbell snapshots into 800×800 square face/subject thumbnails using Gemini's normalized bounding box.

- **Install LaunchAgent:**
  ```bash
  cp ~/gargoyle/daemons/com.assistant.ha-snapshot-cropper.plist ~/Library/LaunchAgents/
  chmod 644 ~/Library/LaunchAgents/com.assistant.ha-snapshot-cropper.plist
  launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/com.assistant.ha-snapshot-cropper.plist
  ```
- **Verify running:** `launchctl list | grep cropper` (listens on `0.0.0.0:8765`, logs to `services/ha-snapshot-cropper/cropper.log`, gitignored).
