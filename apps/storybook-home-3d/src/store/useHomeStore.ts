import { create } from 'zustand';
import {
  createConnection,
  createLongLivedTokenAuth,
  getAuth,
  subscribeEntities,
  callService,
  type Auth,
  type AuthData,
  type Connection,
  type HassEntities,
  type UnsubscribeFunc,
} from 'home-assistant-js-websocket';
import {
  INITIAL_HA_SNAPSHOT,
  SMART_DEVICES,
  type DeviceCategory,
} from '../data/devices';
import type { WeatherForecastPoint } from '../utils/weatherMood';
import type { SuggestedActionItem } from '../utils/suggestedActions';
import { ROBOT_VAC_SLOTS, ROBOT_VAC_SOURCES } from '../utils/robotDocks';

export type CameraFocusPreset =
  | 'all'
  | 'front'
  | 'floor1'
  | 'floor2'
  | 'floor3'
  | 'decks'
  | 'roofdeck'
  | 'skydeck';
export type DrivewayLineup =
  | 'live_ha'
  | 'street_3'
  | 'all_3'
  | 'miata_cx9'
  | 'r2_cx9'
  | 'miata_r2'
  | 'empty';

export type ActivityPreviewMode =
  | 'live_ha'
  | 'visitor_stairs'
  | 'backyard_party'
  | 'full_alive';

export interface SignalEvent {
  id: string;
  time: string;
  title: string;
  detail: string;
  tone: 'warm' | 'sage' | 'alert' | 'neutral';
}

export interface EntityRecord {
  state: string;
  attributes: Record<string, unknown>;
}

export interface AnchorRect {
  left: number;
  top: number;
  width: number;
  height: number;
}
export interface VacuumMapPosition {
  x: number;
  y: number;
  t: number;
}

/** Checks whether a Home Assistant light entity actually supports dimming (vs Smart Plug "onoff" helpers) */
export function entitySupportsBrightness(rec?: EntityRecord | null): boolean {
  if (!rec) return false;
  const modes = rec.attributes?.supported_color_modes;
  if (Array.isArray(modes)) {
    return modes.some((m) => m !== 'onoff' && m !== 'unknown');
  }
  // In preview fallback before HA metadata arrives, check if brightness attribute exists
  return typeof rec.attributes?.brightness === 'number';
}

interface OptimisticLock {
  state: string;
  brightness?: number;
  expiresAt: number;
}

interface HomeStore {
  connectionMode: 'preview' | 'connecting' | 'live' | 'error';
  autoConnectDone: boolean;
  haUrl: string;
  haToken: string;
  connectionError: string | null;
  haConnection: Connection | null;
  entities: Record<string, EntityRecord>;
  /** Live Roborock map positions per robot slot (only while it's off the dock) */
  vacPositions: Record<string, VacuumMapPosition>;
  /** Breadcrumb trail of map positions [x, y] (mm) for the current run, per robot slot */
  vacTrails: Record<string, [number, number][]>;

  focusPreset: CameraFocusPreset;
  preserveOrbitOnSlice: boolean;
  cameraSnapTick: number;
  drivewayLineup: DrivewayLineup;
  drivewayReplayTick: number;
  activityPreview: ActivityPreviewMode;
  hourlyForecast: WeatherForecastPoint[];
  dailyForecast: WeatherForecastPoint[];
  forecastUpdatedAt: number | null;
  weatherModalOpen: boolean;
  weatherAnchorRect: AnchorRect | null;
  garagePreviewMode: 'live_ha' | 'open' | 'closed';
  scanningDriveway: boolean;
  exploded: boolean;
  dollhouse: boolean;
  showAllPins: boolean;
  haModalOpen: boolean;
  selectedDeviceId: string | null;
  activeCategories: Record<DeviceCategory, boolean>;
  events: SignalEvent[];

  setFocusPreset: (preset: CameraFocusPreset, opts?: { preserveOrbit?: boolean }) => void;
  cycleDrivewayLineup: () => void;
  setDrivewayLineup: (lineup: DrivewayLineup) => void;
  replayDrivewayArrival: () => void;
  setActivityPreview: (mode: ActivityPreviewMode) => void;
  cycleActivityPreview: () => void;
  setWeatherModalOpen: (open: boolean, anchor?: AnchorRect | null) => void;
  refreshWeatherForecast: () => Promise<void>;
  toggleGaragePreview: () => void;
  scanDrivewayNow: () => Promise<void>;
  toggleExploded: () => void;
  toggleDollhouse: () => void;
  toggleShowAllPins: () => void;
  setHaModalOpen: (open: boolean) => void;
  selectDevice: (id: string | null) => void;
  toggleCategory: (cat: DeviceCategory) => void;

  toggleDevice: (entityId: string) => Promise<void>;
  setLightBrightness: (entityId: string, pct: number) => Promise<void>;
  coverCommand: (entityId: string, cmd: 'open_cover' | 'close_cover' | 'stop_cover') => Promise<void>;
  setCoverPosition: (entityId: string, position: number) => Promise<void>;
  setInputNumber: (entityId: string, value: number) => Promise<void>;
  toggleInputBoolean: (entityId: string) => Promise<void>;
  setInputTime: (entityId: string, hhmm: string) => Promise<void>;
  triggerScenario: (
    scenario: 'bistro' | 'visitor' | 'driveway_alert' | 'all_lights_on' | 'goodnight'
  ) => Promise<void>;
  runSuggestedAction: (item: SuggestedActionItem) => Promise<void>;
  vacuumCommand: (slotId: string, cmd: 'start' | 'pause' | 'return_to_base') => Promise<void>;
  toggleRivianPreheat: () => Promise<void>;

  connectAutoHA: () => Promise<void>;
  signInWithHomeAssistant: () => Promise<void>;
  connectLiveHA: (url: string, token: string) => Promise<void>;
  disconnectHA: () => void;
}

const nowTime = () =>
  new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

const LS_URL_KEY = 'storybook_ha_url';
const LS_TOKEN_KEY = 'storybook_ha_token';
const HASS_TOKENS_KEY = 'hassTokens';

const isHostedOnHomeAssistant = () =>
  typeof window !== 'undefined' && window.location.pathname.startsWith('/local/');

const defaultHaProxyUrl = () => {
  if (typeof window === 'undefined') return 'http://homeassistant.local:8123';
  return isHostedOnHomeAssistant() ? window.location.origin : `${window.location.origin}/ha-api`;
};

const initialSavedUrl = () => {
  if (isHostedOnHomeAssistant() && typeof window !== 'undefined') {
    return window.location.origin;
  }
  const saved = localStorage.getItem(LS_URL_KEY);
  if (!saved || saved.endsWith('/ha-api')) return defaultHaProxyUrl();
  return saved;
};

let activeEntityUnsub: UnsubscribeFunc | null = null;
let activeHourlyForecastUnsub: UnsubscribeFunc | null = null;
let activeDailyForecastUnsub: UnsubscribeFunc | null = null;
let forecastPollTimer: ReturnType<typeof setInterval> | null = null;
let sharedParentConnection = false;

function stopWeatherForecastSubscriptions() {
  if (activeHourlyForecastUnsub) {
    activeHourlyForecastUnsub();
    activeHourlyForecastUnsub = null;
  }
  if (activeDailyForecastUnsub) {
    activeDailyForecastUnsub();
    activeDailyForecastUnsub = null;
  }
  if (forecastPollTimer) {
    clearInterval(forecastPollTimer);
    forecastPollTimer = null;
  }
}

async function fetchWeatherForecastOnce(
  conn: Connection,
  forecastType: 'hourly' | 'daily'
): Promise<WeatherForecastPoint[] | null> {
  try {
    const res = await conn.sendMessagePromise<{
      response?: Record<string, { forecast?: WeatherForecastPoint[] }>;
    }>({
      type: 'call_service',
      domain: 'weather',
      service: 'get_forecasts',
      service_data: { type: forecastType },
      target: { entity_id: 'weather.forecast_home' },
      return_response: true,
    });
    const list = res?.response?.['weather.forecast_home']?.forecast;
    return Array.isArray(list) ? list : null;
  } catch {
    return null;
  }
}

async function startWeatherForecastSubscriptions(
  conn: Connection,
  set: (
    partial:
      | HomeStore
      | Partial<HomeStore>
      | ((state: HomeStore) => HomeStore | Partial<HomeStore>)
  ) => void
): Promise<void> {
  stopWeatherForecastSubscriptions();

  let needPollingFallback = false;

  try {
    activeHourlyForecastUnsub = await conn.subscribeMessage<{
      forecast?: WeatherForecastPoint[];
    }>(
      (msg) => {
        if (Array.isArray(msg?.forecast)) {
          set({ hourlyForecast: msg.forecast, forecastUpdatedAt: Date.now() });
        }
      },
      {
        type: 'weather/subscribe_forecast',
        forecast_type: 'hourly',
        entity_id: 'weather.forecast_home',
      }
    );
  } catch {
    needPollingFallback = true;
  }

  try {
    activeDailyForecastUnsub = await conn.subscribeMessage<{
      forecast?: WeatherForecastPoint[];
    }>(
      (msg) => {
        if (Array.isArray(msg?.forecast)) {
          set({ dailyForecast: msg.forecast, forecastUpdatedAt: Date.now() });
        }
      },
      {
        type: 'weather/subscribe_forecast',
        forecast_type: 'daily',
        entity_id: 'weather.forecast_home',
      }
    );
  } catch {
    needPollingFallback = true;
  }

  if (needPollingFallback) {
    const runFetch = async () => {
      const [h, d] = await Promise.all([
        fetchWeatherForecastOnce(conn, 'hourly'),
        fetchWeatherForecastOnce(conn, 'daily'),
      ]);
      if (h || d) {
        set((s) => ({
          hourlyForecast: h ?? s.hourlyForecast,
          dailyForecast: d ?? s.dailyForecast,
          forecastUpdatedAt: Date.now(),
        }));
      }
    };
    await runFetch();
    forecastPollTimer = setInterval(runFetch, 15 * 60 * 1000);
  }
}

interface ParentHassWindow extends Window {
  document: Document;
}

function tryReadParentHass(): { connection?: Connection; auth?: Auth } | null {
  if (typeof window === 'undefined' || !window.parent || window.parent === window) return null;
  try {
    const parentWin = window.parent as ParentHassWindow;
    const haEl = parentWin.document?.querySelector('home-assistant') as {
      hass?: { connection?: Connection; auth?: Auth };
    } | null;
    if (haEl?.hass && (haEl.hass.connection || haEl.hass.auth)) {
      return haEl.hass;
    }
  } catch {
    // Cross-origin parent frame — ignore safely
  }
  return null;
}

const loadHassOAuthTokens = async (): Promise<AuthData | null | undefined> => {
  try {
    const raw = localStorage.getItem(HASS_TOKENS_KEY);
    return raw ? (JSON.parse(raw) as AuthData) : undefined;
  } catch {
    return undefined;
  }
};

const saveHassOAuthTokens = (tokens: AuthData | null) => {
  try {
    if (tokens) localStorage.setItem(HASS_TOKENS_KEY, JSON.stringify(tokens));
    else localStorage.removeItem(HASS_TOKENS_KEY);
  } catch {
    // ignore storage errors
  }
};

const ENV_TOKEN = (import.meta.env.VITE_HA_TOKEN || '').trim();

// Holds short-lived optimistic targets so Zigbee transition fades don't rubber-band the UI
const optimisticLocks = new Map<string, OptimisticLock>();
// Per-entity brightness throttle timers so dragging sliders at 60fps never floods Zigbee2MQTT
const brightnessTimers = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Robot vacuum slots shown in 3D. Until the Roborock integration is set up in Home Assistant,
 * they report state "unpaired" and run a local 3D demo. Once real vacuum.* entities
 * appear, each slot mirrors its configured source (ROBOT_VAC_SOURCES), falling back to the
 * remaining vacuums alphabetically. Service calls are routed via attributes._source_entity_id.
 * Battery / status / progress / room come from the Roborock companion sensors.
 */
const ROOMBA_SLOTS: string[] = [...ROBOT_VAC_SLOTS];
const roombaDemoStates = new Map<string, string>();

function numOrUndef(v: string | undefined): number | undefined {
  if (v === undefined) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

function applyRoombaAliases(mapped: Record<string, EntityRecord>): void {
  const real = Object.keys(mapped)
    .filter((k) => k.startsWith('vacuum.') && !ROOMBA_SLOTS.includes(k))
    .sort();
  const claimed = new Set(
    ROOMBA_SLOTS.map((s) => ROBOT_VAC_SOURCES[s]).filter((src) => src && mapped[src])
  );
  const leftovers = real.filter((k) => !claimed.has(k));
  ROOMBA_SLOTS.forEach((slot) => {
    if (mapped[slot]) return; // HA already has an entity with exactly this id
    const preferred = ROBOT_VAC_SOURCES[slot];
    const src = preferred && mapped[preferred] ? preferred : leftovers.shift();
    const dev = SMART_DEVICES.find((d) => d.id === slot);
    if (src) {
      const base = src.slice('vacuum.'.length);
      const sensor = (suffix: string) => {
        const s = mapped[`sensor.${base}_${suffix}`]?.state;
        return s === undefined || s === 'unknown' || s === 'unavailable' ? undefined : s;
      };
      mapped[slot] = {
        state: mapped[src].state,
        attributes: {
          ...mapped[src].attributes,
          friendly_name: dev?.name ?? mapped[src].attributes.friendly_name,
          battery_level: numOrUndef(sensor('battery')),
          _status: sensor('status'),
          _progress: numOrUndef(sensor('cleaning_progress')),
          _current_room: sensor('current_room'),
          _cleaning_mode: mapped[`select.${base}_cleaning_mode`]?.state,
          _sensor_hours: numOrUndef(sensor('sensor_time_used')),
          _filter_hours: numOrUndef(sensor('filter_time_used')),
          _source_entity_id: src,
        },
      };
    } else {
      mapped[slot] = {
        state: roombaDemoStates.get(slot) ?? 'unpaired',
        attributes: { friendly_name: dev?.name ?? slot, _unpaired: true },
      };
    }
  });
}

/** Robot states where the Roborock integration can report a live map position */
const VAC_ACTIVE_STATES = new Set(['cleaning', 'returning', 'paused', 'idle', 'error']);
const VAC_POLL_MS = 4000;
const VAC_TRAIL_MAX = 600;
let vacPollTimer: ReturnType<typeof setInterval> | null = null;
const vacPollInFlight = new Set<string>();
const vacLastState = new Map<string, string>();

function stopVacuumPolling() {
  if (vacPollTimer) clearInterval(vacPollTimer);
  vacPollTimer = null;
  vacPollInFlight.clear();
}

async function attachConnectionToStore(
  conn: Connection,
  baseUrl: string,
  isSharedParent: boolean,
  sourceLabel: string,
  set: (
    partial:
      | HomeStore
      | Partial<HomeStore>
      | ((state: HomeStore) => HomeStore | Partial<HomeStore>)
  ) => void,
  get: () => HomeStore
): Promise<void> {
  if (activeEntityUnsub) {
    activeEntityUnsub();
    activeEntityUnsub = null;
  }
  sharedParentConnection = isSharedParent;

  let initialized = false;
  activeEntityUnsub = subscribeEntities(conn, (hassEntities: HassEntities) => {
    const now = Date.now();
    const prevEntities = get().entities;
    const mapped: Record<string, EntityRecord> = {};

    for (const [k, v] of Object.entries(hassEntities)) {
      const lock = optimisticLocks.get(k);
      if (lock) {
        const stateMatched = v.state === lock.state;
        const brightMatched =
          lock.brightness === undefined ||
          Math.abs((Number(v.attributes.brightness) || 0) - lock.brightness) <= 8;
        if ((stateMatched && brightMatched) || now >= lock.expiresAt) {
          optimisticLocks.delete(k);
          mapped[k] = {
            state: v.state,
            attributes: v.attributes as Record<string, unknown>,
          };
        } else {
          mapped[k] = {
            state: lock.state,
            attributes: {
              ...(v.attributes as Record<string, unknown>),
              ...(lock.brightness !== undefined ? { brightness: lock.brightness } : {}),
            },
          };
        }
      } else {
        mapped[k] = {
          state: v.state,
          attributes: v.attributes as Record<string, unknown>,
        };
      }
    }

    const liveDiffs: SignalEvent[] = [];
    if (initialized) {
      for (const [k, rec] of Object.entries(mapped)) {
        if (prevEntities[k] && prevEntities[k].state !== rec.state && !optimisticLocks.has(k)) {
          if (k === 'input_text.driveway_cars_state' && rec.state.startsWith('{')) {
            try {
              const p = JSON.parse(rec.state) as Record<string, string>;
              const names: Record<string, string> = {
                miata: 'Miata',
                rivian_r2: 'Rivian R2',
                cx9: 'CX-9',
                guest: 'Guest Car',
              };
              const active = [
                ...[p.fl, p.fr, p.rb]
                  .filter((c) => c && c !== 'none')
                  .map((c) => names[c] || c),
                ...(p.st && p.st !== 'none' ? [`${names[p.st] || p.st} (Street)`] : []),
              ];
              liveDiffs.push({
                id: `${now}-${k}`,
                time: nowTime(),
                title: `Driveway Fleet → ${active.length ? active.join(' + ') : 'Empty'}`,
                detail: `AI camera update (${p.src || 'auto'} • ${p.updated || 'now'})`,
                tone: 'sage',
              });
            } catch {
              // ignore malformed JSON
            }
          }
          const tracked = SMART_DEVICES.find(
            (d) => d.id === k || d.relatedEntities?.some((r) => r.entityId === k)
          );
          if (tracked) {
            const fname = (rec.attributes.friendly_name as string) || tracked.name;
            liveDiffs.push({
              id: `${now}-${k}`,
              time: nowTime(),
              title: `${fname} → ${rec.state.toUpperCase()}`,
              detail: `Live Home Assistant update`,
              tone:
                rec.state === 'unlocked' ||
                rec.state === 'open' ||
                (k.startsWith('binary_sensor.') && rec.state === 'on')
                  ? 'alert'
                  : rec.state === 'on' || rec.state === 'playing'
                  ? 'warm'
                  : 'sage',
            });
          }
        }
      }
    }
    initialized = true;
    applyRoombaAliases(mapped);
    const trailResets: string[] = [];
    for (const slot of ROOMBA_SLOTS) {
      const st = mapped[slot]?.state;
      const prev = vacLastState.get(slot);
      if (st && prev && prev === 'docked' && st !== 'docked') trailResets.push(slot);
      if (st) vacLastState.set(slot, st);
    }
    set((s) => ({
      entities: mapped,
      ...(trailResets.length
        ? {
            vacTrails: Object.fromEntries(
              Object.entries(s.vacTrails).filter(([k]) => !trailResets.includes(k))
            ),
          }
        : {}),
      events: liveDiffs.length > 0 ? [...liveDiffs, ...s.events].slice(0, 15) : s.events,
    }));
  });

  stopVacuumPolling();
  void startWeatherForecastSubscriptions(conn, set);
  vacPollTimer = setInterval(() => {
    const { entities, haConnection } = get();
    if (!haConnection || haConnection !== conn) return;
    for (const slot of ROOMBA_SLOTS) {
      const rec = entities[slot];
      const src = rec?.attributes._source_entity_id as string | undefined;
      if (!rec || !src || !VAC_ACTIVE_STATES.has(rec.state) || vacPollInFlight.has(slot)) continue;
      vacPollInFlight.add(slot);
      callService(conn, 'roborock', 'get_vacuum_current_position', {}, { entity_id: src }, true)
        .then((res) => {
          const resp = (res as { response?: Record<string, { x?: number; y?: number }> })?.response;
          const p = resp?.[src];
          if (!p || typeof p.x !== 'number' || typeof p.y !== 'number') return;
          const x = p.x;
          const y = p.y;
          set((s) => {
            const trail = s.vacTrails[slot] || [];
            const last = trail[trail.length - 1];
            const moved = !last || last[0] !== x || last[1] !== y;
            return {
              vacPositions: { ...s.vacPositions, [slot]: { x, y, t: Date.now() } },
              vacTrails: moved
                ? {
                    ...s.vacTrails,
                    [slot]: [...trail, [x, y] as [number, number]].slice(-VAC_TRAIL_MAX),
                  }
                : s.vacTrails,
            };
          });
        })
        .catch(() => {
          // "Robot position not found" while relocating / on the dock — just try again next tick
        })
        .finally(() => vacPollInFlight.delete(slot));
    }
  }, VAC_POLL_MS);

  set((s) => ({
    connectionMode: 'live',
    haUrl: baseUrl,
    haConnection: conn,
    connectionError: null,
    events: [
      {
        id: `${Date.now()}-ha`,
        time: nowTime(),
        title: 'Connected Live to Home Assistant',
        detail: `Streaming real-time WebSocket signals (${sourceLabel})`,
        tone: 'sage',
      },
      ...s.events.slice(0, 14),
    ],
  }));
}

const createHomeStore = () =>
  create<HomeStore>((set, get) => ({
  connectionMode: 'preview',
  autoConnectDone: false,
  haUrl: initialSavedUrl(),
  haToken: localStorage.getItem(LS_TOKEN_KEY) || ENV_TOKEN,
  connectionError: null,
  haConnection: null,
  entities: structuredClone(INITIAL_HA_SNAPSHOT),
  vacPositions: {},
  vacTrails: {},

  focusPreset: 'all',
  preserveOrbitOnSlice: false,
  cameraSnapTick: 0,
  drivewayLineup: 'live_ha',
  drivewayReplayTick: 0,
  activityPreview: 'live_ha',
  hourlyForecast: [],
  dailyForecast: [],
  forecastUpdatedAt: null,
  weatherModalOpen: false,
  weatherAnchorRect: null,
  garagePreviewMode: 'live_ha',
  scanningDriveway: false,
  exploded: false,
  dollhouse: true,
  showAllPins: false,
  haModalOpen: false,
  selectedDeviceId: null,
  activeCategories: {
    lighting: true,
    cameras: true,
    security: true,
    media: true,
    sensors: true,
  },
  events: [
    {
      id: 'init-1',
      time: nowTime(),
      title: 'House Snapshot Loaded',
      detail: 'Storybook 3D ready • Connecting live signals...',
      tone: 'sage',
    },
  ],

  setFocusPreset: (preset, opts) =>
    set((s) => ({
      focusPreset: preset,
      preserveOrbitOnSlice: Boolean(opts?.preserveOrbit),
      cameraSnapTick: s.cameraSnapTick + 1,
      ...(preset !== 'all' && opts?.preserveOrbit && s.exploded ? { exploded: false } : {}),
    })),
  setDrivewayLineup: (lineup) => set({ drivewayLineup: lineup }),
  cycleDrivewayLineup: () => {
    const order: DrivewayLineup[] = [
      'live_ha',
      'street_3',
      'all_3',
      'r2_cx9',
      'miata_r2',
      'miata_cx9',
      'empty',
    ];
    const cur = get().drivewayLineup;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    set({ drivewayLineup: next });
  },
  replayDrivewayArrival: () =>
    set((s) => ({ drivewayReplayTick: s.drivewayReplayTick + 1 })),
  setActivityPreview: (mode) =>
    set((s) => ({
      activityPreview: mode,
      ...(mode === 'full_alive' ? { drivewayReplayTick: s.drivewayReplayTick + 1 } : {}),
    })),
  cycleActivityPreview: () => {
    const order: ActivityPreviewMode[] = [
      'live_ha',
      'visitor_stairs',
      'backyard_party',
      'full_alive',
    ];
    const cur = get().activityPreview;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    set((s) => ({
      activityPreview: next,
      ...(next === 'full_alive' ? { drivewayReplayTick: s.drivewayReplayTick + 1 } : {}),
    }));
  },
  scanDrivewayNow: async () => {
    if (get().scanningDriveway) return;
    set({ scanningDriveway: true, drivewayLineup: 'live_ha' });
    const conn = get().haConnection;
    const mode = get().connectionMode;
    try {
      if (mode === 'live' && conn) {
        await callService(conn, 'script', 'scan_driveway_fleet', { source: '3d_app' });
      }
      set((s) => ({
        events: [
          {
            id: `${Date.now()}-fleet-scan`,
            time: nowTime(),
            title: 'Driveway Fleet Scanned',
            detail:
              mode === 'live'
                ? 'Gemini Flash-Lite classified RLC-833A driveway camera'
                : 'Preview mode • Connect Live HA to trigger real camera AI scan',
            tone: 'sage',
          },
          ...s.events.slice(0, 14),
        ],
      }));
    } catch (err) {
      set((s) => ({
        events: [
          {
            id: `${Date.now()}-fleet-err`,
            time: nowTime(),
            title: 'Driveway Scan Error',
            detail: err instanceof Error ? err.message : 'Failed to run script.scan_driveway_fleet',
            tone: 'alert',
          },
          ...s.events.slice(0, 14),
        ],
      }));
    } finally {
      set({ scanningDriveway: false });
    }
  },
  coverCommand: async (entityId, cmd) => {
    const conn = get().haConnection;
    const mode = get().connectionMode;
    const nextState = cmd === 'open_cover' ? 'open' : cmd === 'close_cover' ? 'closed' : undefined;
    const nextPos = cmd === 'open_cover' ? 100 : cmd === 'close_cover' ? 0 : undefined;

    if (nextState) {
      set((s) => ({
        entities: {
          ...s.entities,
          [entityId]: {
            state: nextState,
            attributes: {
              ...(s.entities[entityId]?.attributes || {}),
              ...(nextPos !== undefined ? { current_position: nextPos } : {}),
            },
          },
        },
      }));
    }

    if (mode === 'live' && conn) {
      try {
        await callService(conn, 'cover', cmd, { entity_id: entityId });
      } catch (err) {
        set((s) => ({
          events: [
            {
              id: `${Date.now()}-cover-err`,
              time: nowTime(),
              title: 'Cover Command Failed',
              detail: err instanceof Error ? err.message : `Failed to run cover.${cmd}`,
              tone: 'alert',
            },
            ...s.events.slice(0, 14),
          ],
        }));
      }
    }
  },
  setCoverPosition: async (entityId, position) => {
    const clamped = Math.max(0, Math.min(100, Math.round(position)));
    const conn = get().haConnection;
    const mode = get().connectionMode;

    set((s) => ({
      entities: {
        ...s.entities,
        [entityId]: {
          state: clamped === 0 ? 'closed' : 'open',
          attributes: {
            ...(s.entities[entityId]?.attributes || {}),
            current_position: clamped,
          },
        },
      },
    }));

    const existingTimer = brightnessTimers.get(entityId);
    if (existingTimer) clearTimeout(existingTimer);
    brightnessTimers.set(
      entityId,
      setTimeout(async () => {
        brightnessTimers.delete(entityId);
        if (mode === 'live' && conn) {
          try {
            await callService(conn, 'cover', 'set_cover_position', {
              entity_id: entityId,
              position: clamped,
            });
          } catch {
            // Keep UI responsive on transient errors
          }
        }
      }, 220)
    );
  },
  setInputNumber: async (entityId, value) => {
    const rounded = Math.round(value);
    const conn = get().haConnection;
    const mode = get().connectionMode;
    set((s) => ({
      entities: {
        ...s.entities,
        [entityId]: {
          state: String(rounded),
          attributes: s.entities[entityId]?.attributes || {},
        },
      },
    }));
    const existingTimer = brightnessTimers.get(entityId);
    if (existingTimer) clearTimeout(existingTimer);
    brightnessTimers.set(
      entityId,
      setTimeout(async () => {
        brightnessTimers.delete(entityId);
        if (mode === 'live' && conn) {
          try {
            await callService(conn, 'input_number', 'set_value', {
              entity_id: entityId,
              value: rounded,
            });
          } catch {
            // Keep UI responsive on transient errors
          }
        }
      }, 220)
    );
  },
  toggleInputBoolean: async (entityId) => {
    const conn = get().haConnection;
    const mode = get().connectionMode;
    const cur = get().entities[entityId]?.state === 'on';
    const next = cur ? 'off' : 'on';
    set((s) => ({
      entities: {
        ...s.entities,
        [entityId]: {
          state: next,
          attributes: s.entities[entityId]?.attributes || {},
        },
      },
    }));
    if (mode === 'live' && conn) {
      try {
        await callService(conn, 'input_boolean', cur ? 'turn_off' : 'turn_on', {
          entity_id: entityId,
        });
      } catch {
        // Ignore transient errors
      }
    }
  },
  setInputTime: async (entityId, hhmm) => {
    const normalized = hhmm.length === 5 ? `${hhmm}:00` : hhmm;
    const conn = get().haConnection;
    const mode = get().connectionMode;
    set((s) => ({
      entities: {
        ...s.entities,
        [entityId]: {
          state: normalized,
          attributes: s.entities[entityId]?.attributes || {},
        },
      },
    }));
    if (mode === 'live' && conn) {
      try {
        await callService(conn, 'input_datetime', 'set_datetime', {
          entity_id: entityId,
          time: normalized,
        });
      } catch {
        // Ignore transient errors
      }
    }
  },
  toggleRivianPreheat: async () => {
    const conn = get().haConnection;
    const mode = get().connectionMode;
    const climateId = 'climate.driveway_slider_cabin_climate';
    const climateEnt = get().entities[climateId];
    if (mode !== 'live' || !conn || !climateEnt) return;
    const isRunning =
      climateEnt.state !== 'off' ||
      get().entities['binary_sensor.driveway_slider_cabin_climate_preconditioning']?.state === 'on';
    try {
      await callService(conn, 'climate', 'set_hvac_mode', {
        entity_id: climateId,
        hvac_mode: isRunning ? 'off' : 'heat_cool',
      });
      set((s) => ({
        events: [
          {
            id: `${Date.now()}-rivian-preheat`,
            time: nowTime(),
            title: isRunning ? 'Slider Preheat Stopped' : 'Slider Preheat Started',
            detail: 'Sent cabin climate command to Rivian R2',
            tone: 'warm',
          },
          ...s.events.slice(0, 14),
        ],
      }));
    } catch (err) {
      set((s) => ({
        events: [
          {
            id: `${Date.now()}-rivian-preheat-err`,
            time: nowTime(),
            title: 'Slider Preheat Error',
            detail: err instanceof Error ? err.message : 'Failed to toggle cabin climate',
            tone: 'alert',
          },
          ...s.events.slice(0, 14),
        ],
      }));
    }
  },
  setWeatherModalOpen: (open, anchor) =>
    set((s) => ({
      weatherModalOpen: open,
      weatherAnchorRect: open ? (anchor ?? null) : s.weatherAnchorRect,
    })),
  refreshWeatherForecast: async () => {
    const conn = get().haConnection;
    if (!conn || get().connectionMode !== 'live') return;
    const [h, d] = await Promise.all([
      fetchWeatherForecastOnce(conn, 'hourly'),
      fetchWeatherForecastOnce(conn, 'daily'),
    ]);
    if (h || d) {
      set((s) => ({
        hourlyForecast: h ?? s.hourlyForecast,
        dailyForecast: d ?? s.dailyForecast,
        forecastUpdatedAt: Date.now(),
      }));
    }
  },
  toggleGaragePreview: () =>
    set((s) => {
      const liveOpen =
        s.entities['cover.garage_door']?.state === 'open' ||
        s.entities['cover.garage_door']?.state === 'opening';
      if (s.garagePreviewMode === 'live_ha') {
        return { garagePreviewMode: liveOpen ? 'closed' : 'open' };
      }
      return { garagePreviewMode: 'live_ha' };
    }),
  toggleExploded: () => set((s) => ({ exploded: !s.exploded })),
  toggleDollhouse: () => set((s) => ({ dollhouse: !s.dollhouse })),
  toggleShowAllPins: () => set((s) => ({ showAllPins: !s.showAllPins })),
  setHaModalOpen: (open) => set({ haModalOpen: open, connectionError: null }),
  selectDevice: (id) => set({ selectedDeviceId: id }),
  toggleCategory: (cat) =>
    set((s) => ({
      activeCategories: { ...s.activeCategories, [cat]: !s.activeCategories[cat] },
    })),

  toggleDevice: async (entityId) => {
    const { haConnection, connectionMode, entities } = get();
    const prevRecord = entities[entityId] || { state: 'off', attributes: {} };
    const domain = entityId.split('.')[0];
    const dev = SMART_DEVICES.find((d) => d.id === entityId);
    const label = dev?.name || (prevRecord.attributes.friendly_name as string) || entityId;

    // Compute target state explicitly (avoids blind toggle inversion on rapid clicks)
    let nextState = prevRecord.state;
    let coverTargetPos: number | undefined;
    if (domain === 'light' || domain === 'switch') {
      nextState = prevRecord.state === 'on' ? 'off' : 'on';
    } else if (domain === 'lock') {
      nextState = prevRecord.state === 'locked' ? 'unlocked' : 'locked';
    } else if (domain === 'cover') {
      if (!dev?.guarded) {
        const lowRaw = Number(entities['input_number.bedroom_blinds_low_stop']?.state);
        const openRaw = Number(entities['input_number.bedroom_blinds_open_stop']?.state);
        const lowStop = Number.isFinite(lowRaw) ? Math.max(0, Math.min(50, Math.round(lowRaw))) : 3;
        const openStop = Number.isFinite(openRaw) ? Math.max(50, Math.min(100, Math.round(openRaw))) : 100;
        const curPos =
          typeof prevRecord.attributes?.current_position === 'number'
            ? prevRecord.attributes.current_position
            : prevRecord.state === 'closed'
            ? 0
            : 100;
        const isCurrentlyClosed = prevRecord.state === 'closed' || curPos <= lowStop + 4;
        coverTargetPos = isCurrentlyClosed ? openStop : lowStop;
        nextState = coverTargetPos === 0 ? 'closed' : 'open';
      } else {
        nextState = prevRecord.state === 'closed' ? 'open' : 'closed';
      }
    } else if (domain === 'media_player') {
      nextState = prevRecord.state === 'playing' ? 'off' : 'playing';
    }

    // 1. INSTANT 0ms OPTIMISTIC UI UPDATE (both Live HA and Preview modes!)
    optimisticLocks.set(entityId, {
      state: nextState,
      expiresAt: Date.now() + 2600,
    });

    const optimisticEntities: Record<string, EntityRecord> = {
      ...entities,
      [entityId]: {
        ...prevRecord,
        state: nextState,
        attributes: {
          ...prevRecord.attributes,
          ...(domain === 'light' &&
          nextState === 'on' &&
          entitySupportsBrightness(prevRecord) &&
          !prevRecord.attributes.brightness
            ? { brightness: 220 }
            : {}),
          ...(coverTargetPos !== undefined ? { current_position: coverTargetPos } : {}),
        },
      },
    };

    if (entityId === 'light.lamp_donut_living' && connectionMode !== 'live') {
      optimisticEntities['sensor.lamp_donut_living_power'] = {
        state: nextState === 'on' ? '14.2' : '0.4',
        attributes: { unit_of_measurement: 'W' },
      };
    }
    if (entityId === 'switch.dehumidifier_garage' && connectionMode !== 'live') {
      optimisticEntities['binary_sensor.garage_dehumidifier_running'] = {
        state: nextState === 'on' ? 'on' : 'off',
        attributes: { device_class: 'running' },
      };
      optimisticEntities['sensor.dehumidifier_garage_power'] = {
        state: nextState === 'on' ? '439' : '0',
        attributes: { unit_of_measurement: 'W' },
      };
    }

    set((s) => ({
      entities: optimisticEntities,
      events: [
        {
          id: `${Date.now()}-${Math.random()}`,
          time: nowTime(),
          title: `${label} → ${nextState.toUpperCase()}`,
          detail:
            connectionMode === 'live'
              ? 'Sent to Home Assistant'
              : 'Storybook interactive preview',
          tone:
            nextState === 'unlocked' || nextState === 'open'
              ? 'alert'
              : nextState === 'on' || nextState === 'playing'
              ? 'warm'
              : 'sage',
        },
        ...s.events.slice(0, 14),
      ],
    }));

    // 2. ASYNC DISPATCH TO HOME ASSISTANT WEBSOCKET (roll back only if call fails)
    if (connectionMode === 'live' && haConnection) {
      try {
        if (domain === 'light') {
          const svc = nextState === 'on' ? 'turn_on' : 'turn_off';
          await callService(haConnection, 'light', svc, {
            entity_id: entityId,
          });
        } else if (domain === 'switch') {
          const svc = nextState === 'on' ? 'turn_on' : 'turn_off';
          await callService(haConnection, 'switch', svc, { entity_id: entityId });
        } else if (domain === 'lock') {
          const svc = nextState === 'locked' ? 'lock' : 'unlock';
          await callService(haConnection, 'lock', svc, { entity_id: entityId });
        } else if (domain === 'cover') {
          if (coverTargetPos !== undefined) {
            await callService(haConnection, 'cover', 'set_cover_position', {
              entity_id: entityId,
              position: coverTargetPos,
            });
          } else {
            const svc = nextState === 'open' ? 'open_cover' : 'close_cover';
            await callService(haConnection, 'cover', svc, { entity_id: entityId });
          }
        } else if (domain === 'media_player') {
          const svc = prevRecord.state === 'off' ? 'turn_on' : 'media_play_pause';
          await callService(haConnection, 'media_player', svc, { entity_id: entityId });
        }
      } catch (err) {
        console.error('HA callService error, rolling back optimistic state:', err);
        optimisticLocks.delete(entityId);
        set((s) => ({
          entities: { ...s.entities, [entityId]: prevRecord },
        }));
      }
    }
  },

  vacuumCommand: async (slotId, cmd) => {
    const { entities, haConnection, connectionMode } = get();
    const rec = entities[slotId] || { state: 'unpaired', attributes: { _unpaired: true } };
    const source =
      (rec.attributes._source_entity_id as string | undefined) ??
      (rec.attributes._unpaired ? undefined : slotId);
    const isDemo = !source || connectionMode !== 'live' || !haConnection;
    const nextState = cmd === 'start' ? 'cleaning' : cmd === 'pause' ? 'paused' : 'returning';
    const label = SMART_DEVICES.find((d) => d.id === slotId)?.name ?? slotId;

    if (isDemo) {
      roombaDemoStates.set(slotId, nextState);
      if (cmd === 'return_to_base') {
        setTimeout(() => {
          if (roombaDemoStates.get(slotId) !== 'returning') return;
          roombaDemoStates.set(slotId, 'docked');
          set((s) => ({
            entities: {
              ...s.entities,
              [slotId]: { ...(s.entities[slotId] || rec), state: 'docked' },
            },
          }));
        }, 9000);
      }
    }

    set((s) => ({
      entities: { ...s.entities, [slotId]: { ...rec, state: nextState } },
      events: [
        {
          id: `${Date.now()}-${slotId}`,
          time: nowTime(),
          title: `${label} → ${nextState.toUpperCase()}`,
          detail: isDemo
            ? '3D demo only — set up the Roborock integration in Home Assistant to control it for real'
            : 'Sent to Home Assistant',
          tone: nextState === 'cleaning' ? 'warm' : 'sage',
        },
        ...s.events.slice(0, 14),
      ],
    }));

    if (!isDemo && haConnection && source) {
      try {
        await callService(haConnection, 'vacuum', cmd, { entity_id: source });
      } catch (err) {
        console.error('Robot vacuum command failed, rolling back:', err);
        set((s) => ({ entities: { ...s.entities, [slotId]: rec } }));
      }
    }
  },

  setLightBrightness: async (entityId, pct) => {
    const { haConnection, connectionMode, entities } = get();
    const cur = entities[entityId] || { state: 'on', attributes: {} };
    if (!entitySupportsBrightness(cur)) return;

    const brightness = Math.round((Math.max(1, Math.min(100, pct)) / 100) * 255);
    const nextState = pct > 0 ? 'on' : 'off';

    // Immediate 60fps local UI + 3D point-light update
    optimisticLocks.set(entityId, {
      state: nextState,
      brightness,
      expiresAt: Date.now() + 2200,
    });
    set({
      entities: {
        ...entities,
        [entityId]: {
          state: nextState,
          attributes: { ...cur.attributes, brightness },
        },
      },
    });

    // Throttled 120ms WebSocket send so dragging never clogs Zigbee2MQTT
    if (connectionMode === 'live' && haConnection) {
      const existing = brightnessTimers.get(entityId);
      if (existing) clearTimeout(existing);
      brightnessTimers.set(
        entityId,
        setTimeout(() => {
          brightnessTimers.delete(entityId);
          callService(haConnection, 'light', 'turn_on', {
            entity_id: entityId,
            brightness,
          }).catch((err) => console.error('Brightness error:', err));
        }, 120)
      );
    }
  },

  triggerScenario: async (scenario) => {
    const { entities, connectionMode, haConnection } = get();
    const next = { ...entities };

    if (
      connectionMode === 'live' &&
      haConnection &&
      (scenario === 'bistro' || scenario === 'all_lights_on' || scenario === 'goodnight')
    ) {
      try {
        if (scenario === 'bistro') {
          await Promise.all([
            callService(haConnection, 'switch', 'turn_on', {
              entity_id: [
                'switch.tp_link_smart_plug_0d7a_driveway_string_lights',
                'switch.tp_link_smart_plug_0d7a_plug_2',
                'switch.tp_link_smart_plug_2089_backyard_hanging_lights',
              ],
            }),
            callService(haConnection, 'light', 'turn_on', {
              entity_id: [
                'light.lamp_donut_living',
                'light.lamp_orb_living',
                'light.lamp_mushroom_office',
              ],
            }),
          ]);
        } else if (scenario === 'all_lights_on') {
          const lightIds = SMART_DEVICES.filter((d) => d.domain === 'light').map((d) => d.id);
          const switchIds = SMART_DEVICES.filter(
            (d) => d.domain === 'switch' && d.category === 'lighting'
          ).map((d) => d.id);
          await Promise.all([
            callService(haConnection, 'light', 'turn_on', { entity_id: lightIds }),
            callService(haConnection, 'switch', 'turn_on', { entity_id: switchIds }),
          ]);
        } else if (scenario === 'goodnight') {
          const lightIds = SMART_DEVICES.filter((d) => d.domain === 'light').map((d) => d.id);
          const switchIds = SMART_DEVICES.filter(
            (d) => d.domain === 'switch' && d.category === 'lighting'
          ).map((d) => d.id);
          await Promise.all([
            callService(haConnection, 'light', 'turn_off', { entity_id: lightIds }),
            callService(haConnection, 'switch', 'turn_off', { entity_id: switchIds }),
            callService(haConnection, 'lock', 'lock', { entity_id: 'lock.entry_way_encode_plus' }),
            callService(haConnection, 'cover', 'close_cover', { entity_id: 'cover.garage_door' }),
          ]);
        }
        return;
      } catch (err) {
        console.error('HA scenario callService error:', err);
      }
    }

    const setEnt = (id: string, state: string, extraAttrs?: Record<string, unknown>) => {
      const prev = next[id] || { state, attributes: {} };
      next[id] = {
        state,
        attributes: { ...prev.attributes, ...(extraAttrs || {}) },
      };
    };

    let title = '';
    let detail = '';
    let tone: SignalEvent['tone'] = 'warm';

    if (scenario === 'bistro') {
      setEnt('switch.tp_link_smart_plug_0d7a_driveway_string_lights', 'on');
      setEnt('switch.tp_link_smart_plug_0d7a_plug_2', 'on');
      setEnt('switch.tp_link_smart_plug_2089_backyard_hanging_lights', 'on');
      setEnt('light.lamp_donut_living', 'on');
      setEnt('light.lamp_orb_living', 'on', { brightness: 210 });
      setEnt('light.lamp_mushroom_office', 'on');
      title = 'Golden Hour Bistro & Star Scene';
      detail = 'Front Star, Pergola & Backyard string lights ON';
      tone = 'warm';
    } else if (scenario === 'visitor') {
      setEnt('binary_sensor.reolink_video_doorbell_poe_visitor', 'on');
      setEnt('binary_sensor.reolink_video_doorbell_poe_person', 'on');
      setEnt('binary_sensor.reolink_video_doorbell_poe_motion', 'on');
      title = 'Doorbell Visitor Detected!';
      detail = 'Reolink PoE AI Person + Visitor at Front Entry Stairs';
      tone = 'alert';
      set({ selectedDeviceId: 'camera.reolink_video_doorbell_poe_fluent' });
      setTimeout(() => {
        const cur = get().entities;
        set({
          entities: {
            ...cur,
            'binary_sensor.reolink_video_doorbell_poe_visitor': { state: 'off', attributes: {} },
            'binary_sensor.reolink_video_doorbell_poe_person': { state: 'off', attributes: {} },
            'binary_sensor.reolink_video_doorbell_poe_motion': { state: 'off', attributes: {} },
          },
        });
      }, 8000);
    } else if (scenario === 'driveway_alert') {
      setEnt('binary_sensor.rlc_833a_vehicle', 'on');
      setEnt('binary_sensor.rlc_833a_motion', 'on');
      setEnt('light.rlc_833a_floodlight', 'on');
      title = 'Driveway Vehicle Detected';
      detail = 'RLC-833A Vehicle AI triggered • Driveway Floodlight ON';
      tone = 'alert';
      set({ selectedDeviceId: 'camera.rlc_833a_fluent' });
      setTimeout(() => {
        const cur = get().entities;
        set({
          entities: {
            ...cur,
            'binary_sensor.rlc_833a_vehicle': { state: 'off', attributes: {} },
            'binary_sensor.rlc_833a_motion': { state: 'off', attributes: {} },
          },
        });
      }, 8000);
    } else if (scenario === 'all_lights_on') {
      SMART_DEVICES.filter(
        (d) => d.domain === 'light' || (d.domain === 'switch' && d.category === 'lighting')
      ).forEach((d) => setEnt(d.id, 'on'));
      title = 'All House Lamps & String Lights ON';
      detail = 'Every room illuminated across Levels 1, 2 & 3';
      tone = 'warm';
    } else if (scenario === 'goodnight') {
      SMART_DEVICES.filter(
        (d) => d.domain === 'light' || (d.domain === 'switch' && d.category === 'lighting')
      ).forEach((d) => setEnt(d.id, 'off'));
      setEnt('lock.entry_way_encode_plus', 'locked');
      setEnt('cover.garage_door', 'closed');
      title = 'Goodnight Perimeter Secured';
      detail = 'All lamps OFF • Encode Plus Locked • Garage Closed';
      tone = 'sage';
    }

    set((s) => ({
      entities: next,
      events: [
        {
          id: `${Date.now()}-sc`,
          time: nowTime(),
          title,
          detail,
          tone,
        },
        ...s.events.slice(0, 14),
      ],
    }));
  },

  runSuggestedAction: async (item) => {
    const {
      entities,
      setLightBrightness,
      toggleDevice,
      triggerScenario,
      scanDrivewayNow,
    } = get();

    const logAction = (title: string, detail: string, tone: SignalEvent['tone'] = 'sage') => {
      set((s) => ({
        events: [
          { id: `${Date.now()}-sug`, time: nowTime(), title, detail, tone },
          ...s.events.slice(0, 14),
        ],
      }));
    };

    switch (item.id) {
      case 'lock_front_door': {
        if (entities['lock.entry_way_encode_plus']?.state !== 'locked') {
          await toggleDevice('lock.entry_way_encode_plus');
        }
        return;
      }
      case 'close_garage': {
        if (entities['cover.garage_door']?.state === 'open') {
          await toggleDevice('cover.garage_door');
        }
        return;
      }
      case 'inspect_alert_camera': {
        const target = item.targetEntityId || 'camera.rlc_833a_fluent';
        const preset: CameraFocusPreset = target.includes('fluent_2') ? 'decks' : 'front';
        set({ focusPreset: preset, selectedDeviceId: target });
        return;
      }
      case 'movie_dim': {
        if (entities['light.lamp_donut_living']?.state === 'on') {
          await toggleDevice('light.lamp_donut_living');
        }
        await setLightBrightness('light.lamp_orb_living', 20);
        logAction('Movie Soft Dim Applied', 'Living Donut off • Living Orb softened to 20%', 'warm');
        return;
      }
      case 'soften_indoor_lamps': {
        const dimTargets = [
          'light.lamp_orb_living',
          'light.lamp_round_bedroom',
          'light.lamp_orb_office',
          'light.lamp_donut_office',
        ];
        await Promise.all(
          dimTargets
            .filter((id) => entities[id]?.state === 'on')
            .map((id) => setLightBrightness(id, 42))
        );
        logAction('Softened Indoor Lamps', 'Active dimmable lamps set to cozy 42% glow', 'warm');
        return;
      }
      case 'cozy_dreary_glow': {
        if (entities['light.lamp_donut_living']?.state !== 'on') {
          await toggleDevice('light.lamp_donut_living');
        }
        if (entities['light.lamp_mushroom_office']?.state !== 'on') {
          await toggleDevice('light.lamp_mushroom_office');
        }
        await Promise.all([
          setLightBrightness('light.lamp_orb_living', 45),
          setLightBrightness('light.lamp_orb_office', 45),
        ]);
        logAction('Cozy Rainy-Day Glow', 'Soft 45% indoor warm lamps enabled', 'warm');
        return;
      }
      case 'sunny_exterior_off': {
        const ext = [
          'switch.tp_link_smart_plug_0d7a_driveway_string_lights',
          'switch.tp_link_smart_plug_0d7a_plug_2',
          'switch.tp_link_smart_plug_2089_backyard_hanging_lights',
        ];
        await Promise.all(
          ext.filter((id) => entities[id]?.state === 'on').map((id) => toggleDevice(id))
        );
        logAction('Daytime Exterior Strings Off', 'Turned off outdoor Star & string switches', 'sage');
        return;
      }
      case 'evening_bistro_star': {
        const ext = [
          'switch.tp_link_smart_plug_0d7a_driveway_string_lights',
          'switch.tp_link_smart_plug_0d7a_plug_2',
          'switch.tp_link_smart_plug_2089_backyard_hanging_lights',
        ];
        await Promise.all(
          ext.filter((id) => entities[id]?.state !== 'on').map((id) => toggleDevice(id))
        );
        logAction('Star & Bistro Lit', 'Front Star, Pergola & Backyard strings ON', 'warm');
        return;
      }
      case 'office_soft_focus': {
        if (entities['light.lamp_mushroom_office']?.state !== 'on') {
          await toggleDevice('light.lamp_mushroom_office');
        }
        await setLightBrightness('light.lamp_orb_office', 45);
        logAction("Warmed Sam's Office", 'Mushroom & Office Orb set to soft 45%', 'warm');
        return;
      }
      case 'goodnight': {
        await triggerScenario('goodnight');
        return;
      }
      case 'rescan_driveway': {
        await scanDrivewayNow();
        return;
      }
    }
  },

  connectAutoHA: async () => {
    if (get().connectionMode === 'live' || get().connectionMode === 'connecting') {
      set({ autoConnectDone: true });
      return;
    }

    try {
      // 1. Inside Home Assistant Web or iOS/Android Companion App (same-origin panel iframe!)
      if (typeof window !== 'undefined' && window.parent && window.parent !== window) {
        for (let attempt = 0; attempt < 10; attempt++) {
          const parentHass = tryReadParentHass();
          if (parentHass?.connection || parentHass?.auth) {
            try {
              set({ connectionMode: 'connecting', connectionError: null, haUrl: window.location.origin });
              const conn =
                parentHass.connection ?? (await createConnection({ auth: parentHass.auth! }));
              await attachConnectionToStore(
                conn,
                window.location.origin,
                Boolean(parentHass.connection),
                'Home Assistant App Session',
                set,
                get
              );
              return;
            } catch {
              // Fall through to OAuth / token fallback
              break;
            }
          }
          await new Promise((r) => setTimeout(r, 220));
        }
      }

      // 2. Standalone PWA / browser tab served directly from Home Assistant (/local/storybook/)
      if (isHostedOnHomeAssistant() && typeof window !== 'undefined') {
        const hasOAuthCallback = window.location.search.includes('auth_callback=1');
        const hasStoredHassTokens = Boolean(localStorage.getItem(HASS_TOKENS_KEY));
        if (hasOAuthCallback || hasStoredHassTokens) {
          try {
            set({ connectionMode: 'connecting', connectionError: null, haUrl: window.location.origin });
            const auth = await getAuth({
              hassUrl: window.location.origin,
              loadTokens: loadHassOAuthTokens,
              saveTokens: saveHassOAuthTokens,
            });
            if (hasOAuthCallback) {
              window.history.replaceState({}, '', window.location.pathname);
            }
            const conn = await createConnection({ auth });
            await attachConnectionToStore(
              conn,
              window.location.origin,
              false,
              'Home Assistant OAuth',
              set,
              get
            );
            return;
          } catch {
            // Fall through to manual token if present
          }
        }
      }

      // 3. Local dev proxy (.env.local) or manually saved Long-Lived Access Token
      const { haUrl, haToken } = get();
      if (haToken) {
        await get().connectLiveHA(haUrl, haToken);
      }
    } finally {
      if (get().connectionMode === 'connecting') {
        set({ connectionMode: 'preview' });
      }
      set({ autoConnectDone: true });
    }
  },

  signInWithHomeAssistant: async () => {
    if (typeof window === 'undefined') return;
    const origin = isHostedOnHomeAssistant()
      ? window.location.origin
      : get().haUrl.replace(/\/ha-api\/?$/, '') || 'http://homeassistant.local:8123';
    const redirectUrl = `${window.location.origin}${window.location.pathname}?auth_callback=1`;
    await getAuth({
      hassUrl: origin,
      redirectUrl,
      saveTokens: saveHassOAuthTokens,
    });
  },

  connectLiveHA: async (url, token) => {
    const cleanUrl = url.trim().replace(/\/+$/, '');
    const cleanToken = token.trim();
    if (!cleanUrl || !cleanToken) {
      set({
        connectionError: 'Please provide both Home Assistant URL and Long-Lived Access Token.',
      });
      return;
    }

    if (activeEntityUnsub) {
      activeEntityUnsub();
      activeEntityUnsub = null;
    }
    const prevConn = get().haConnection;
    if (prevConn && !sharedParentConnection) prevConn.close();
    sharedParentConnection = false;

    set({
      connectionMode: 'connecting',
      connectionError: null,
      haUrl: cleanUrl,
      haToken: cleanToken,
    });

    try {
      const auth = createLongLivedTokenAuth(cleanUrl, cleanToken);
      const conn = await createConnection({ auth });
      localStorage.setItem(LS_URL_KEY, cleanUrl);
      localStorage.setItem(LS_TOKEN_KEY, cleanToken);
      await attachConnectionToStore(conn, cleanUrl, false, cleanUrl, set, get);
    } catch (err) {
      let msg = 'Unable to reach Home Assistant WebSocket.';
      if (err === 2) {
        msg =
          'Home Assistant reached, but rejected the token (ERR_INVALID_AUTH). Double-check the pasted Long-Lived Access Token.';
      } else if (err === 1) {
        msg = `Could not connect to WebSocket at ${cleanUrl}. Try clicking "Use Mac mini Proxy".`;
      } else if (err === 5) {
        msg = 'Browser blocked HTTPS → HTTP connection. Click "Use Mac mini Proxy" above.';
      } else if (err instanceof Error) {
        msg = err.message;
      }
      set({
        connectionMode: 'error',
        connectionError: msg,
      });
    }
  },

  disconnectHA: () => {
    stopVacuumPolling();
    stopWeatherForecastSubscriptions();
    if (activeEntityUnsub) {
      activeEntityUnsub();
      activeEntityUnsub = null;
    }
    const prev = get().haConnection;
    if (prev && !sharedParentConnection) prev.close();
    sharedParentConnection = false;
    set({
      haConnection: null,
      connectionMode: 'preview',
      connectionError: null,
      hourlyForecast: [],
      dailyForecast: [],
      forecastUpdatedAt: null,
    });
  },
}));

type HomeStoreHook = ReturnType<typeof createHomeStore>;
const HOME_STORE_GLOBAL_KEY = '__storybook_home_store__';
const globalHomeScope = globalThis as typeof globalThis & {
  [HOME_STORE_GLOBAL_KEY]?: HomeStoreHook;
};
export const useHomeStore: HomeStoreHook =
  (globalHomeScope[HOME_STORE_GLOBAL_KEY] ??= createHomeStore());
