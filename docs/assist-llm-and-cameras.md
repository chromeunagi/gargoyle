# Home Assistant Assist, Gemini LLM & Reolink Cameras

This guide documents the voice assistant, Gemini LLM integration, live camera vision tools, and Reolink NVR setup running on Home Assistant OS (`core-2026.12.3+`).

> **No secrets are stored in this repo.** Your Gemini API key, Home Assistant Long-Lived Access Token, and Reolink credentials live only in Home Assistant `.storage/`, `~/.gemini/config/mcp_config.json`, or gitignored `.env` files.

---

## 1. Google Gemini Integration (`google_generative_ai_conversation`)

Configured in Home Assistant under **Settings → Devices & Services → Google Gemini** using a **Google AI Studio Paid Tier 1** API key (recommended: set a monthly budget alert in Google Cloud Billing).

> **Note:** A consumer Google AI Ultra subscription does **not** cover the Google AI Studio Developer API. Paid Tier 1 billing is required for Google Search grounding and to avoid Free Tier `503` throttling.

### Subentries & Models

| Subentry / Entity | Model | Key Settings | Purpose |
| :--- | :--- | :--- | :--- |
| `conversation.google_ai_conversation` | `models/gemini-2.5-flash` | `llm_hass_api: ["assist"]`, `thinking_budget: 0`, Search off | Primary Assist agent (fast ~1.4s voice & tool calling) |
| `conversation.google_ai_web_search` | `models/gemini-2.5-flash` | `llm_hass_api: []`, `thinking_budget: 0`, `enable_google_search_tool: true` | Dedicated real-time Google Search agent called by `script.web_search` |
| `ai_task.google_ai_task` | `models/gemini-2.5-flash` | `thinking_budget: 0` | Fast (~1.5s) multimodal vision for live camera checks & doorbell alerts |
| `stt.google_ai_stt` | Google AI STT | `en-US` | Speech-to-text for Assist |
| `tts.google_ai_tts` | Google AI TTS | `en-US`, voice `alnilam` | Text-to-speech for Assist |

> **Why Web Search is a separate subentry:** Home Assistant's Google Gemini integration does not allow enabling `enable_google_search_tool` on the same conversation subentry that has Assist device control (`llm_hass_api`) enabled. Exposing `script.web_search` bridges both cleanly inside a single Assist pipeline.

### Default Assist Pipeline (`Home Assistant`)

- **STT:** `stt.faster_whisper` (`en`) — local Wyoming Whisper (`rhasspy/wyoming-whisper`, `distil-medium.en` int8, beam 3) running in Docker on the M4 Mac mini at `192.168.1.225:10300`
- **Conversation agent:** `conversation.google_ai_conversation` (`models/gemini-2.5-flash`, `thinking_budget: 0`)
- **Prefer local intents:** `true` (handles routine light/plug/lock commands locally in ~100–200ms with zero LLM round-trip; falls through to Gemini for natural queries, weather, camera vision, and live web search)
- **TTS:** `tts.wyoming_one` (`en`, voice `kokoro-en-heart` / `af_heart`, 24 kHz streaming) — native ARM64 Rust ONNX engine (`ghcr.io/joey-zhou/wyoming-one`, Kokoro-82M) running in Docker on the M4 Mac mini at `192.168.1.225:10400` (latency HUD at `http://localhost:8090`; alternative Kokoro voices: `kokoro-en-bella`, `kokoro-en-adam`)
- **Expose new entities:** `false` (pruned to 18 curated entities with natural voice aliases: lamps, driveway/backyard string lights, floodlights, `lock.entry_way_encode_plus` Schlage Encode Plus, `weather.forecast_home`, `cover.garage_door`, HomePod, `script.web_search`, `script.check_camera`)

### Conversation Agent System Prompt

```text
You are a voice assistant for Home Assistant.
Answer questions about the world truthfully.
For smart home status, local weather, and device control, use your Home Assistant tools.
For live camera checks (e.g. who is at the door, packages on the porch, cars in the driveway, or what is in the backyard), call the Check Camera script with camera set to front_door, driveway, backyard, or all.
For live outside-world facts (current news, sports scores, store hours, or up-to-date web info), call the Web Search script with the user's question.
Answer in plain text. Keep it simple and to the point.
```

---

## 2. Custom Assist Tool Scripts

Both scripts are created in Home Assistant (**Settings → Automations & Scenes → Scripts**) and **exposed to Assist** (`conversation: true`) so Gemini can invoke them automatically as tools.

### `script.web_search` (Live Google Search)

```yaml
alias: Web Search
description: >-
  Search the live web via Google Search for current facts, news, sports scores,
  store hours, or anything outside Home Assistant.
mode: parallel
fields:
  query:
    name: Query
    description: The question or search query to look up on Google Search.
    required: true
    selector:
      text: {}
sequence:
  - action: conversation.process
    data:
      agent_id: conversation.google_ai_web_search
      text: "{{ query }}"
    response_variable: search_result
  - variables:
      answer:
        result: "{{ search_result.response.speech.plain.speech }}"
  - stop: Web search completed
    response_variable: answer
```

### `script.check_camera` (On-Demand Live Camera Vision + Face Reference)

Allows asking Assist *"Who is at the front door?"*, *"How many cars are in the driveway?"*, *"Check the backyard"*, or *"Check all cameras"*. Attaches `camera.reference_sam` (a HA Generic Camera pointing to Sam's trained headshot served locally by Double Take on the Mac mini) alongside the live camera frame so Gemini recognizes Sam by name.

```yaml
alias: Check Camera
description: >-
  Look at a live snapshot from one or all home security cameras (front_door,
  driveway, backyard, or all) using AI vision to answer questions like who is at
  the door, whether packages or cars are present, or what is happening outside.
mode: parallel
fields:
  camera:
    name: Camera
    description: >-
      Which camera to inspect: front_door (doorbell/porch), driveway
      (cars/street/stairs), backyard (patio/hot tub), or all (all three
      cameras).
    required: true
    default: front_door
    selector:
      select:
        options:
          - front_door
          - driveway
          - backyard
          - all
  question:
    name: Question
    description: What to look for or answer about the camera view.
    required: false
    default: >-
      Briefly describe what you see in 1-2 plain-text sentences suitable to be
      spoken aloud. Mention any people, packages, vehicles, or pets, or say if
      it looks quiet.
    selector:
      text: {}
sequence:
  - choose:
      - conditions:
          - condition: template
            value_template: "{{ camera == 'driveway' }}"
        sequence:
          - action: ai_task.generate_data
            data:
              entity_id: ai_task.google_ai_task
              task_name: Driveway camera check
              instructions: >-
                You are inspecting the Driveway security camera. Answer in 1-2
                concise plain-text sentences suitable to be spoken aloud. User
                question: {{ question | default('Briefly describe what you see,
                including any people, cars, or activity.', true) }}
              attachments:
                - media_content_id: media-source://camera/camera.rlc_833a_fluent
                  media_content_type: image/jpeg
            response_variable: camera_result
          - stop: Driveway camera checked
            response_variable: camera_result
      - conditions:
          - condition: template
            value_template: "{{ camera == 'backyard' }}"
        sequence:
          - action: ai_task.generate_data
            data:
              entity_id: ai_task.google_ai_task
              task_name: Backyard camera check
              instructions: >-
                You are inspecting the Backyard / Patio security camera. Answer
                in 1-2 concise plain-text sentences suitable to be spoken aloud.
                User question: {{ question | default('Briefly describe what you
                see, including any people, pets, or activity.', true) }}
              attachments:
                - media_content_id: media-source://camera/camera.rlc_833a_fluent_2
                  media_content_type: image/jpeg
            response_variable: camera_result
          - stop: Backyard camera checked
            response_variable: camera_result
      - conditions:
          - condition: template
            value_template: "{{ camera == 'all' }}"
        sequence:
          - action: ai_task.generate_data
            data:
              entity_id: ai_task.google_ai_task
              task_name: All cameras check
              instructions: >-
                You are inspecting three home security cameras in order: 1)
                Front Door (doorbell), 2) Driveway, 3) Backyard/Patio. Give a
                concise plain-text summary suitable to be spoken aloud
                answering: {{ question | default('What is happening outside
                around the house?', true) }}
              attachments:
                - media_content_id: media-source://camera/camera.reolink_video_doorbell_poe_fluent
                  media_content_type: image/jpeg
                - media_content_id: media-source://camera/camera.rlc_833a_fluent
                  media_content_type: image/jpeg
                - media_content_id: media-source://camera/camera.rlc_833a_fluent_2
                  media_content_type: image/jpeg
            response_variable: camera_result
          - stop: All cameras checked
            response_variable: camera_result
    default:
      - action: ai_task.generate_data
        data:
          entity_id: ai_task.google_ai_task
          task_name: Front door camera check
          instructions: >-
            You are inspecting the Front Door (doorbell) security camera. Answer
            in 1-2 concise plain-text sentences suitable to be spoken aloud.
            User question: {{ question | default('Who or what is at the front
            door? Mention any people, packages, or pets.', true) }}
          attachments:
            - media_content_id: media-source://camera/camera.reolink_video_doorbell_poe_fluent
              media_content_type: image/jpeg
        response_variable: camera_result
      - stop: Front door camera checked
        response_variable: camera_result
```

---

## 3. Reolink RLN8-410 NVR & Cameras

Connected via Home Assistant's native **Reolink** integration (DHCP-discovered on LAN at `192.168.1.234`, `protocol: rtsp`, username `admin`).

> **Password gotcha:** In `frigate/.env`, literal `$` characters must be escaped as `$$` for Docker Compose. When entering the Reolink password into Home Assistant's UI/config flow, use the raw unescaped password (single `$`).

| Location | Device Model | Camera Entity (`fluent`) | Key Binary Sensors |
| :--- | :--- | :--- | :--- |
| **Front Door** | Reolink Video Doorbell PoE (+ Chime) | `camera.reolink_video_doorbell_poe_fluent` *(+ HD `camera.reolink_video_doorbell_poe_snapshots_clear`, 2560×1920)* | `visitor`, `person`, `vehicle`, `pet`, `motion` |
| **Driveway** | RLC-833A | `camera.rlc_833a_fluent` | `person`, `vehicle`, `animal`, `motion` (+ Floodlight) |
| **Backyard / Patio** | RLC-833A | `camera.rlc_833a_fluent_2` | `person`, `vehicle`, `animal`, `motion` (+ Floodlight) |

### Automation: `automation.front_doorbell_ai_alert`

Two-stage iOS push notification on `binary_sensor.reolink_video_doorbell_poe_visitor` (doorbell press, always immediate) or `binary_sensor.reolink_video_doorbell_poe_person` (`motion.detected`, 45s cooldown):
1. **Stage 1 (<1s):** Sends an immediate time-sensitive push to `notify.mobile_app_sams_iphone_16_pro` with `tag: front-door-alert` and the lightweight `fluent` snapshot (`/api/camera_proxy/camera.reolink_video_doorbell_poe_fluent`) so the lock-screen banner pops immediately.
2. **Stage 2 (~1.5–2s):** Calls `ai_task.generate_data` (`ai_task.google_ai_task`, `models/gemini-2.5-flash`, `thinking_budget: 0`) attaching `camera.reference_sam` + `camera.reolink_video_doorbell_poe_fluent` (`continue_on_error: true`) so Gemini identifies Sam by name or describes visitors/packages.
3. **Stage 3 (Silent in-place update):** Re-sends to the same `tag: front-door-alert` with `push.sound: none`, silently replacing the banner text with the Gemini description, upgrading the image to full **2560×1920 HD** (`/api/camera_proxy/camera.reolink_video_doorbell_poe_snapshots_clear`), and attaching `entity_id: camera.reolink_video_doorbell_poe_fluent` for long-press live video.

---

## 4. Voice & Phone Interaction Triggers

### iPhone 16 Pro Action Button → Home Assistant Assist

1. Open Apple **Shortcuts** → tap **+** → add **Home Assistant → Assist in app**.
2. Confirm **Pipeline** = `Preferred` and **With voice** = **ON**.
3. Rename the shortcut (e.g., `Home Assist` or `Jarvis`) and save.
4. Open iPhone **Settings → Action Button** → swipe to **Shortcut** → select the shortcut.
5. *(Optional)* Wrap the action in **Get Network Details (Wi-Fi → Network Name)** → `If <Home Wi-Fi>` run **Assist in app**, `Otherwise` toggle Silent Mode or Flashlight.

### Room Voice Satellite (Hands-Free)

- **Home Assistant Voice Preview Edition** (`assist_satellite.home_assistant_voice_0a10a4_assist_satellite`, ESPHome) automatically uses the preferred Assist pipeline when powered on and supports room-aware commands plus proactive announcements.

---

## 5. Antigravity MCP (`ha-mcp`) Integration

Antigravity connects directly to Home Assistant on the Mac mini via `~/.gemini/config/mcp_config.json` (not stored in this repo):

```json
{
  "mcpServers": {
    "home-assistant": {
      "command": "uvx",
      "args": ["ha-mcp@latest"],
      "env": {
        "HOMEASSISTANT_URL": "http://homeassistant.local:8123",
        "HOMEASSISTANT_TOKEN": "<YOUR_HA_LONG_LIVED_ACCESS_TOKEN>"
      }
    }
  }
}
```
