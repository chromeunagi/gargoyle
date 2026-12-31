#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const LAYOUT = path.join(ROOT, 'data', 'house-layout.json');
const ENV_FILE = path.join(ROOT, '.env.local');

const HA_BASE = process.env.HA_URL || 'http://homeassistant.local:8123';

function readToken() {
  if (process.env.HA_TOKEN) return process.env.HA_TOKEN.trim();
  if (fs.existsSync(ENV_FILE)) {
    const line = fs
      .readFileSync(ENV_FILE, 'utf-8')
      .split('\n')
      .find((l) => l.startsWith('VITE_HA_TOKEN='));
    if (line) return line.slice('VITE_HA_TOKEN='.length).trim();
  }
  throw new Error('Missing VITE_HA_TOKEN in .env.local or HA_TOKEN env var');
}

function haWsSupervisorCalls(haBase, token) {
  const wsUrl = haBase.replace(/^http/, 'ws') + '/api/websocket';
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let step = 'auth';
    const out = {};
    ws.onerror = (err) => reject(err);
    ws.onmessage = (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.type === 'auth_required') {
        ws.send(JSON.stringify({ type: 'auth', access_token: token }));
      } else if (msg.type === 'auth_invalid') {
        ws.close();
        reject(new Error(`HA WebSocket auth_invalid: ${msg.message}`));
      } else if (msg.type === 'auth_ok') {
        step = 'info';
        ws.send(
          JSON.stringify({
            id: 1,
            type: 'supervisor/api',
            endpoint: '/addons/core_configurator/info',
            method: 'get',
          })
        );
      } else if (msg.id === 1) {
        if (!msg.success) {
          ws.close();
          reject(new Error(`Supervisor addon info error: ${JSON.stringify(msg.error)}`));
          return;
        }
        out.ingressEntry = msg.result?.ingress_entry;
        step = 'session';
        ws.send(
          JSON.stringify({
            id: 2,
            type: 'supervisor/api',
            endpoint: '/ingress/session',
            method: 'post',
          })
        );
      } else if (msg.id === 2) {
        if (!msg.success) {
          ws.close();
          reject(new Error(`Ingress session error: ${JSON.stringify(msg.error)}`));
          return;
        }
        out.session = msg.result?.session;
        // Also bust HA's 31-day /local/ cache on the storybook-3d dashboard iframe URL
        ws.send(
          JSON.stringify({
            id: 3,
            type: 'lovelace/config',
            url_path: 'storybook-3d',
          })
        );
      } else if (msg.id === 3) {
        if (msg.success && msg.result?.views?.[0]?.cards?.[0]?.type === 'iframe') {
          const cfg = msg.result;
          cfg.views[0].cards[0].url = `/local/storybook/index.html?v=${Date.now()}`;
          ws.send(
            JSON.stringify({
              id: 4,
              type: 'lovelace/config/save',
              url_path: 'storybook-3d',
              config: cfg,
            })
          );
        } else {
          ws.close();
          resolve(out);
        }
      } else if (msg.id === 4) {
        ws.close();
        resolve(out);
      }
    };
  });
}

async function main() {
  const token = readToken();
  if (fs.existsSync(LAYOUT)) {
    fs.copyFileSync(LAYOUT, path.join(DIST, 'house-layout.json'));
  }

  // 1. Obtain File Editor (core_configurator) ingress entry & session via official HA WebSocket API
  const { ingressEntry, session } = await haWsSupervisorCalls(HA_BASE, token);
  if (!ingressEntry || !session) {
    throw new Error('Failed to obtain ingressEntry or ingress session');
  }

  const cookieHeader = `ingress_session=${session}`;
  const postForm = async (endpoint, params) => {
    const body = new URLSearchParams(params).toString();
    const res = await fetch(`${HA_BASE}${ingressEntry}/${endpoint}`, {
      method: 'POST',
      headers: {
        Cookie: cookieHeader,
        'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      },
      body,
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${endpoint} HTTP ${res.status}: ${text.slice(0, 200)}`);
    return text;
  };

  // 2. Ensure /homeassistant/www/storybook and /homeassistant/www/storybook/assets exist
  await postForm('api/newfolder', { path: '/homeassistant/www', name: 'storybook' }).catch(() => {});
  await postForm('api/newfolder', { path: '/homeassistant/www/storybook', name: 'assets' }).catch(
    () => {}
  );

  // 3. Upload every built asset into /homeassistant/www/storybook/
  const walk = (dir, rel = '') => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      const r = rel ? `${rel}/${entry.name}` : entry.name;
      if (entry.isDirectory()) out.push(...walk(full, r));
      else out.push({ full, rel: r });
    }
    return out;
  };

  const files = walk(DIST);
  for (const f of files) {
    const content = fs.readFileSync(f.full, 'utf-8');
    const dest = `/homeassistant/www/storybook/${f.rel}`;
    const resp = await postForm('api/save', { filename: dest, text: content });
    console.log(`Uploaded ${f.rel} (${(content.length / 1024).toFixed(1)} KB) -> ${resp.trim()}`);
  }

  // 4. Verify Home Assistant serves /local/storybook/index.html & assets over HTTP 200!
  for (const f of files) {
    const check = await fetch(`${HA_BASE}/local/storybook/${f.rel}`);
    console.log(`Verify /local/storybook/${f.rel} -> HTTP ${check.status}`);
    if (!check.ok) throw new Error(`Static verification failed for ${f.rel}: HTTP ${check.status}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
