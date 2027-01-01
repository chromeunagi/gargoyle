import { create } from 'zustand';
import type { FloorLevel, RoomZone } from '../data/devices';
import {
  DEFAULT_BACKYARD_ITEMS,
  DEFAULT_BALCONY_PILLARS,
  DEFAULT_EXTERIOR_WINDOWS,
  DEFAULT_HANGING_STRANDS,
  DEFAULT_RETAINING_WALLS,
  DEFAULT_SPIRAL_STAIRCASE,
  INITIAL_LAYOUT_ITEMS,
  INITIAL_ROOMS,
  type CatalogTemplate,
  type HangingLightStrand,
  type LayoutItem,
} from '../data/defaultLayout';
import {
  INSPO_PRESET_TOGGLES,
  buildFutureLayout,
  hasAnyInspoToggle,
  type InspoPresetId,
  type InspoToggles,
} from '../data/futureLayout';

interface LayoutSnapshot {
  rooms: RoomZone[];
  items: LayoutItem[];
  hangingStrands: HangingLightStrand[];
  devicePositions: Record<string, [number, number, number]>;
}

interface PersistedLayoutPayload extends LayoutSnapshot {
  version: number;
  updatedAt: string;
}

interface LayoutStore {
  loaded: boolean;
  editMode: boolean;
  activeFloor: FloorLevel;
  fullWallsInEdit: boolean;
  topDownPlan: boolean;
  snapStep: number;
  isDragging3D: boolean;
  selectedItemId: string | null;
  selectedStrandId: string | null;
  saveStatus: 'saved' | 'saving';

  rooms: RoomZone[];
  items: LayoutItem[];
  hangingStrands: HangingLightStrand[];
  devicePositions: Record<string, [number, number, number]>;
  undoStack: LayoutSnapshot[];

  // Secret Inspo / Future Architectural Preview State (never persisted over real layout!)
  inspoPreset: InspoPresetId;
  inspoToggles: InspoToggles;
  realSnapshot: LayoutSnapshot | null;
  setInspoPreset: (preset: Exclude<InspoPresetId, 'custom'>) => void;
  toggleInspoModule: (key: keyof InspoToggles) => void;

  // Lifecycle & Floor Mode
  loadLayout: () => Promise<void>;
  setEditMode: (on: boolean) => void;
  setActiveFloor: (floor: FloorLevel) => void;
  setFullWallsInEdit: (full: boolean) => void;
  setTopDownPlan: (on: boolean) => void;
  setSnapStep: (step: number) => void;
  setIsDragging3D: (dragging: boolean) => void;
  selectItem: (id: string | null) => void;
  selectStrand: (id: string | null) => void;

  // Editing & Undo
  pushUndoSnapshot: () => void;
  undo: () => void;
  addItem: (tpl: CatalogTemplate) => void;
  updateItem: (id: string, patch: Partial<LayoutItem>, recordUndo?: boolean) => void;
  nudgeSelectedItem: (dx: number, dz: number) => void;
  rotateSelectedItem: (degDelta: number) => void;
  duplicateItem: (id: string) => void;
  deleteItem: (id: string) => void;
  addHangingStrand: (entityId?: string) => void;
  updateHangingStrand: (
    id: string,
    patch: Partial<HangingLightStrand>,
    recordUndo?: boolean
  ) => void;
  duplicateHangingStrand: (id: string) => void;
  deleteHangingStrand: (id: string) => void;
  updateRoomBounds: (
    roomId: string,
    bounds: [number, number, number, number],
    name?: string
  ) => void;
  updateDevicePosition: (
    entityId: string,
    pos: [number, number, number],
    recordUndo?: boolean
  ) => void;
  resetActiveFloor: () => void;
}

const LS_LAYOUT_KEY = 'storybook_house_layout_v1';

/**
 * Drops stale per-device position overrides that no longer match real hardware.
 * (The RLC-833A driveway cam was physically moved to the top-right of the garage,
 * so the old saved override at [8.5, 7.2, 24] must not pin it to the old spot.)
 */
function sanitizeDevicePositions(
  dp: Record<string, [number, number, number]> | undefined | null
): Record<string, [number, number, number]> {
  const out = { ...(dp || {}) };
  const legacyDriveway = out['camera.rlc_833a_fluent'];
  if (legacyDriveway && legacyDriveway[0] === 8.5 && legacyDriveway[2] === 24) {
    delete out['camera.rlc_833a_fluent'];
  }
  return out;
}
const SS_EDIT_MODE_KEY = 'storybook_edit_mode';
const SS_ACTIVE_FLOOR_KEY = 'storybook_active_floor';
let saveTimeout: ReturnType<typeof setTimeout> | null = null;

/** Seamlessly migrates existing saved layouts so new exterior windows, backyard furniture & sectional fields exist without losing user interior edits */
function migrateItems(rawItems: LayoutItem[]): LayoutItem[] {
  const hasAnyWindow = rawItems.some((it) => it.kind.startsWith('window_'));
  const hasBackyardSet = rawItems.some(
    (it) => it.id === 'yard-hottub' || it.kind === 'hot_tub' || it.kind === 'snowpeak_table'
  );
  const hasGuestRearWin = rawItems.some((it) => it.id === 'win-l2-guest-rear');

  let migrated = rawItems.map((it) => {
    let next = it;
    if (it.kind === 'sofa_l') {
      next = {
        seatDepth: it.seatDepth ?? 2.8,
        chaiseWidth: it.chaiseWidth ?? 2.6,
        rightChaiseLength: it.rightChaiseLength ?? 0,
        ...next,
      };
    }
    // Ensure exterior front windows sit flush in the front facade walls
    if (it.id === 'win-l2-living-front' && Math.abs(it.pos[2] - 22) < 0.25) {
      next = { ...next, pos: [it.pos[0], it.pos[1], 22.8], accentColor: '#8fa0ad' };
    }
    if (
      (it.id === 'win-l3-bedroom-north' || it.id === 'win-l3-office-north') &&
      Math.abs(it.pos[2] + 0.2) < 0.5
    ) {
      next = { ...next, pos: [it.pos[0], it.pos[1], -0.2], accentColor: '#8fa0ad' };
    }
    return next;
  });

  if (!hasAnyWindow) {
    migrated = [...structuredClone(DEFAULT_EXTERIOR_WINDOWS), ...migrated];
  } else if (!hasGuestRearWin) {
    const guestWin = DEFAULT_EXTERIOR_WINDOWS.find((w) => w.id === 'win-l2-guest-rear');
    if (guestWin) migrated = [...migrated, structuredClone(guestWin)];
  }

  if (!hasBackyardSet) {
    migrated = [...migrated, ...structuredClone(DEFAULT_BACKYARD_ITEMS)];
  }
  const hasRetainingWalls = migrated.some((it) => it.kind === 'retaining_wall');
  if (!hasRetainingWalls) {
    migrated = [...migrated, ...structuredClone(DEFAULT_RETAINING_WALLS)];
  }
  const hasBalconyPillars = migrated.some(
    (it) => it.kind === 'balcony_pillar' || it.kind === 'patio_bench'
  );
  if (!hasBalconyPillars) {
    migrated = [...migrated, ...structuredClone(DEFAULT_BALCONY_PILLARS)];
  }
  const hasSpiralStaircase = migrated.some((it) => it.kind === 'spiral_staircase');
  if (!hasSpiralStaircase) {
    migrated = [...migrated, structuredClone(DEFAULT_SPIRAL_STAIRCASE)];
  }
  return migrated;
}

/** Strips legacy seeded front pergola strands while keeping all backyard & user-created strands */
function migrateHangingStrands(raw?: HangingLightStrand[]): HangingLightStrand[] {
  if (!Array.isArray(raw) || raw.length === 0) {
    return structuredClone(DEFAULT_HANGING_STRANDS);
  }
  return raw.filter((st) => st.id !== 'strand-front-1' && st.id !== 'strand-front-2');
}

function migrateRooms(rawRooms: RoomZone[]): RoomZone[] {
  return rawRooms.map((r) => {
    if (r.id === 'backyard') {
      return {
        ...r,
        name: "Backyard & Patio (30' × 25')",
        center: [0, 2, -35.5],
        bounds: [-15, 15, -48, -23],
        description:
          'Under-balcony flagstone firepit lounge, hot tub, turf lawn, gravel corner & Snow Peak teak table',
      };
    }
    if (r.id === 'driveway') {
      return {
        ...r,
        center: [2.0, 0.5, 34.5],
        bounds: [-10.0, 15.0, 23.0, 49.0],
        description: 'Full 2-car concrete driveway, angled Sierra Point Rd sidewalk & street tree',
      };
    }
    return r;
  });
}

const isStaticHaHost = () =>
  typeof window !== 'undefined' && window.location.pathname.startsWith('/local/');

function scheduleSave(get: () => LayoutStore, set: (partial: Partial<LayoutStore>) => void) {
  // Hard safety guard: NEVER persist secret Inspo/Future concept preview over live house-layout.json or localStorage!
  if (hasAnyInspoToggle(get().inspoToggles)) {
    return;
  }
  set({ saveStatus: 'saving' });
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(async () => {
    const { rooms, items, hangingStrands, devicePositions } = get();
    const payload: PersistedLayoutPayload = {
      version: 3,
      updatedAt: new Date().toISOString(),
      rooms,
      items,
      hangingStrands,
      devicePositions,
    };
    try {
      localStorage.setItem(LS_LAYOUT_KEY, JSON.stringify(payload));
    } catch {
      // Ignore quota errors
    }
    if (!isStaticHaHost()) {
      try {
        await fetch('/api/layout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
      } catch {
        // Fallback to localStorage already succeeded
      }
    }
    set({ saveStatus: 'saved' });
  }, 220);
}

export function snapVal(v: number, step: number): number {
  if (!step || step <= 0) return Math.round(v * 100) / 100;
  return Math.round(v / step) * step;
}

const initialFloor = (): FloorLevel => {
  if (typeof window !== 'undefined') {
    const v = Number(sessionStorage.getItem(SS_ACTIVE_FLOOR_KEY));
    if (v === 1 || v === 2 || v === 3) return v;
  }
  return 2;
};

const createLayoutStore = () =>
  create<LayoutStore>((set, get) => ({
  loaded: false,
  editMode: typeof window !== 'undefined' && sessionStorage.getItem(SS_EDIT_MODE_KEY) === '1',
  activeFloor: initialFloor(),
  fullWallsInEdit: false,
  topDownPlan: false,
  snapStep: 0.5,
  isDragging3D: false,
  selectedItemId: null,
  selectedStrandId: null,
  saveStatus: 'saved',

  rooms: structuredClone(INITIAL_ROOMS),
  items: structuredClone(INITIAL_LAYOUT_ITEMS),
  hangingStrands: structuredClone(DEFAULT_HANGING_STRANDS),
  devicePositions: {},
  undoStack: [],

  inspoPreset: 'off',
  inspoToggles: { ...INSPO_PRESET_TOGGLES.off },
  realSnapshot: null,

  setInspoPreset: (preset) => {
    const cur = get();
    const wasInspo = hasAnyInspoToggle(cur.inspoToggles);
    const baseSnap: LayoutSnapshot =
      wasInspo && cur.realSnapshot
        ? cur.realSnapshot
        : {
            rooms: structuredClone(cur.rooms),
            items: structuredClone(cur.items),
            hangingStrands: structuredClone(cur.hangingStrands),
            devicePositions: structuredClone(cur.devicePositions),
          };
    const nextToggles = { ...INSPO_PRESET_TOGGLES[preset] };
    const nextActive = hasAnyInspoToggle(nextToggles);
    if (nextActive && typeof window !== 'undefined') {
      sessionStorage.setItem(SS_EDIT_MODE_KEY, '0');
    }
    const derived = nextActive
      ? buildFutureLayout(baseSnap, nextToggles)
      : {
          rooms: structuredClone(baseSnap.rooms),
          items: structuredClone(baseSnap.items),
          hangingStrands: structuredClone(baseSnap.hangingStrands),
          devicePositions: structuredClone(baseSnap.devicePositions),
        };
    set({
      inspoPreset: preset,
      inspoToggles: nextToggles,
      realSnapshot: nextActive ? baseSnap : null,
      ...(nextActive
        ? {
            editMode: false,
            selectedItemId: null,
            selectedStrandId: null,
            topDownPlan: false,
            isDragging3D: false,
          }
        : {}),
      ...derived,
    });
  },

  toggleInspoModule: (key) => {
    const cur = get();
    const wasInspo = hasAnyInspoToggle(cur.inspoToggles);
    const baseSnap: LayoutSnapshot =
      wasInspo && cur.realSnapshot
        ? cur.realSnapshot
        : {
            rooms: structuredClone(cur.rooms),
            items: structuredClone(cur.items),
            hangingStrands: structuredClone(cur.hangingStrands),
            devicePositions: structuredClone(cur.devicePositions),
          };
    const nextToggles: InspoToggles = {
      ...INSPO_PRESET_TOGGLES.off,
      ...cur.inspoToggles,
      [key]: !cur.inspoToggles?.[key],
    };
    const nextActive = hasAnyInspoToggle(nextToggles);
    const matchesPreset = (p: Exclude<InspoPresetId, 'custom'>) => {
      const ref = INSPO_PRESET_TOGGLES[p];
      return (
        ref.steppedL3AndRoofDeck === nextToggles.steppedL3AndRoofDeck &&
        ref.skyDeckOnL3 === nextToggles.skyDeckOnL3 &&
        ref.openPeninsulaKitchen === nextToggles.openPeninsulaKitchen &&
        ref.garageInteriorStair === nextToggles.garageInteriorStair &&
        ref.gardenPlayroomAndWfh === nextToggles.gardenPlayroomAndWfh
      );
    };
    const nextPreset: InspoPresetId = !nextActive
      ? 'off'
      : matchesPreset('forever')
      ? 'forever'
      : matchesPreset('phase2')
      ? 'phase2'
      : matchesPreset('phase1')
      ? 'phase1'
      : 'custom';

    if (nextActive && typeof window !== 'undefined') {
      sessionStorage.setItem(SS_EDIT_MODE_KEY, '0');
    }
    const derived = nextActive
      ? buildFutureLayout(baseSnap, nextToggles)
      : {
          rooms: structuredClone(baseSnap.rooms),
          items: structuredClone(baseSnap.items),
          hangingStrands: structuredClone(baseSnap.hangingStrands),
          devicePositions: structuredClone(baseSnap.devicePositions),
        };
    set({
      inspoPreset: nextPreset,
      inspoToggles: nextToggles,
      realSnapshot: nextActive ? baseSnap : null,
      ...(nextActive
        ? {
            editMode: false,
            selectedItemId: null,
            selectedStrandId: null,
            topDownPlan: false,
            isDragging3D: false,
          }
        : {}),
      ...derived,
    });
  },

  loadLayout: async () => {
    let remotePayload: PersistedLayoutPayload | null = null;
    let localPayload: PersistedLayoutPayload | null = null;

    try {
      const raw = localStorage.getItem(LS_LAYOUT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.items) && Array.isArray(parsed.rooms)) {
          localPayload = parsed as PersistedLayoutPayload;
        }
      }
    } catch {
      // Ignore corrupt localStorage
    }

    const layoutEndpoint = isStaticHaHost()
      ? `./house-layout.json?t=${Date.now()}`
      : '/api/layout';
    try {
      const res = await fetch(layoutEndpoint);
      if (res.ok) {
        const data = await res.json();
        if (data && Array.isArray(data.items) && Array.isArray(data.rooms)) {
          remotePayload = data as PersistedLayoutPayload;
        }
      }
    } catch {
      // Try static fallback if /api/layout wasn't available
      if (!isStaticHaHost()) {
        try {
          const res2 = await fetch('./house-layout.json');
          if (res2.ok) {
            const data2 = await res2.json();
            if (data2 && Array.isArray(data2.items) && Array.isArray(data2.rooms)) {
              remotePayload = data2 as PersistedLayoutPayload;
            }
          }
        } catch {
          // Use localPayload or defaults
        }
      }
    }

    // On Vite dev server (/api/layout), remote file is authoritative; on static HA (/local/),
    // pick whichever has the newer updatedAt timestamp so phone edits persist until a newer layout is deployed!
    let chosen: PersistedLayoutPayload | null = remotePayload || localPayload;
    if (isStaticHaHost() && remotePayload && localPayload) {
      const rTime = Date.parse(remotePayload.updatedAt || '') || 0;
      const lTime = Date.parse(localPayload.updatedAt || '') || 0;
      chosen = lTime > rTime ? localPayload : remotePayload;
    }

    if (chosen) {
      if (chosen === remotePayload) {
        try {
          localStorage.setItem(LS_LAYOUT_KEY, JSON.stringify(remotePayload));
        } catch {
          // ignore
        }
      }
      const cleanBase: LayoutSnapshot = {
        rooms: migrateRooms(chosen.rooms),
        items: migrateItems(chosen.items),
        hangingStrands: migrateHangingStrands(chosen.hangingStrands),
        devicePositions: sanitizeDevicePositions(chosen.devicePositions),
      };
      const curToggles = get().inspoToggles;
      if (hasAnyInspoToggle(curToggles)) {
        const derived = buildFutureLayout(cleanBase, curToggles);
        set({
          realSnapshot: cleanBase,
          ...derived,
          loaded: true,
        });
      } else {
        set({
          ...cleanBase,
          realSnapshot: null,
          loaded: true,
        });
      }
      return;
    }

    set({ loaded: true });
  },

  setEditMode: (on) => {
    // Entering Edit Rooms automatically restores the real physical layout first so Inspo items are never saved!
    if (on && hasAnyInspoToggle(get().inspoToggles)) {
      get().setInspoPreset('off');
    }
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(SS_EDIT_MODE_KEY, on ? '1' : '0');
    }
    set((s) => ({
      editMode: on,
      selectedItemId: on ? s.selectedItemId : null,
      selectedStrandId: on ? s.selectedStrandId : null,
      topDownPlan: on ? s.topDownPlan : false,
      isDragging3D: false,
    }));
  },

  setActiveFloor: (floor) => {
    if (typeof window !== 'undefined') {
      sessionStorage.setItem(SS_ACTIVE_FLOOR_KEY, String(floor));
    }
    set({
      activeFloor: floor,
      selectedItemId: null,
      selectedStrandId: null,
    });
  },

  setFullWallsInEdit: (full) => set({ fullWallsInEdit: full }),
  setTopDownPlan: (on) => set({ topDownPlan: on }),
  setSnapStep: (step) => set({ snapStep: step }),
  setIsDragging3D: (dragging) => set({ isDragging3D: dragging }),

  selectItem: (id) => {
    if (!id) {
      set({ selectedItemId: null, selectedStrandId: null });
      return;
    }
    const found = get().items.find((it) => it.id === id);
    if (found && typeof window !== 'undefined') {
      sessionStorage.setItem(SS_ACTIVE_FLOOR_KEY, String(found.floor));
    }
    set((s) => ({
      selectedItemId: id,
      selectedStrandId: null,
      activeFloor: found ? found.floor : s.activeFloor,
    }));
  },

  selectStrand: (id) => {
    if (!id) {
      set({ selectedStrandId: null });
      return;
    }
    const found = get().hangingStrands.find((st) => st.id === id);
    if (found && typeof window !== 'undefined') {
      sessionStorage.setItem(SS_ACTIVE_FLOOR_KEY, String(found.floor));
    }
    set((s) => ({
      selectedStrandId: id,
      selectedItemId: null,
      activeFloor: found ? found.floor : s.activeFloor,
    }));
  },

  pushUndoSnapshot: () => {
    const { rooms, items, hangingStrands, devicePositions, undoStack } = get();
    const snap: LayoutSnapshot = {
      rooms: structuredClone(rooms),
      items: structuredClone(items),
      hangingStrands: structuredClone(hangingStrands),
      devicePositions: structuredClone(devicePositions),
    };
    set({ undoStack: [snap, ...undoStack.slice(0, 34)] });
  },

  undo: () => {
    const { undoStack } = get();
    if (undoStack.length === 0) return;
    const [latest, ...rest] = undoStack;
    set({
      rooms: latest.rooms,
      items: latest.items,
      hangingStrands: latest.hangingStrands,
      devicePositions: latest.devicePositions,
      undoStack: rest,
    });
    scheduleSave(get, set);
  },

  addItem: (tpl) => {
    get().pushUndoSnapshot();
    const { activeFloor, items, selectedItemId, snapStep, rooms } = get();
    const selectedOnFloor = items.find(
      (it) => it.id === selectedItemId && it.floor === activeFloor
    );

    // Spawn near currently selected item on that floor, or at a clear central spot on the floor
    let spawnX = activeFloor === 1 ? 1.8 : 0;
    let spawnZ = activeFloor === 3 ? -11.0 : activeFloor === 1 ? 11.0 : 4.0;
    if (selectedOnFloor) {
      spawnX = snapVal(selectedOnFloor.pos[0] + 1.5, snapStep);
      spawnZ = snapVal(selectedOnFloor.pos[2] + 1.5, snapStep);
    }
    // For windows without a selected reference, spawn right near the front wall of the active floor so it's obvious!
    if (tpl.kind.startsWith('window_') && !selectedOnFloor) {
      spawnZ = activeFloor === 3 ? -0.2 : activeFloor === 2 ? 22.8 : 22.7;
    }

    const defaultRoom =
      rooms.find((r) => r.floor === activeFloor)?.id ||
      (activeFloor === 3 ? 'bedroom' : activeFloor === 1 ? 'garage' : 'living_room');

    const newItem: LayoutItem = {
      id: `${tpl.kind}-${Date.now().toString(36)}`,
      kind: tpl.kind,
      label: tpl.label,
      roomId: defaultRoom,
      floor: activeFloor,
      pos: [spawnX, tpl.defaultY ?? 0, spawnZ],
      size: [...tpl.defaultSize],
      rotY: 0,
      color: tpl.color,
      accentColor: tpl.accentColor,
      ...(tpl.kind === 'sofa_l'
        ? {
            seatDepth: tpl.seatDepth ?? 2.8,
            chaiseWidth: tpl.chaiseWidth ?? 2.6,
            rightChaiseLength: 0,
          }
        : {}),
      ...(tpl.kind === 'retaining_wall'
        ? {
            endHeight: tpl.endHeight ?? tpl.defaultSize[1],
          }
        : {}),
    };
    set({
      items: [...items, newItem],
      selectedItemId: newItem.id,
      selectedStrandId: null,
      // Auto-turn on full wall preview when adding a window so the wall cutout is immediately visible
      ...(tpl.kind.startsWith('window_') ? { fullWallsInEdit: true } : {}),
    });
    scheduleSave(get, set);
  },

  updateItem: (id, patch, recordUndo = false) => {
    if (recordUndo) get().pushUndoSnapshot();
    set((s) => ({
      items: s.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    }));
    scheduleSave(get, set);
  },

  nudgeSelectedItem: (dx, dz) => {
    const { selectedItemId, items } = get();
    if (!selectedItemId) return;
    const cur = items.find((it) => it.id === selectedItemId);
    if (!cur) return;
    get().pushUndoSnapshot();
    const nextPos: [number, number, number] = [
      Math.round((cur.pos[0] + dx) * 100) / 100,
      cur.pos[1],
      Math.round((cur.pos[2] + dz) * 100) / 100,
    ];
    set({
      items: items.map((it) => (it.id === selectedItemId ? { ...it, pos: nextPos } : it)),
    });
    scheduleSave(get, set);
  },

  rotateSelectedItem: (degDelta) => {
    const { selectedItemId, items } = get();
    if (!selectedItemId) return;
    const cur = items.find((it) => it.id === selectedItemId);
    if (!cur) return;
    get().pushUndoSnapshot();
    const nextRot = ((cur.rotY + degDelta) % 360 + 360) % 360;
    set({
      items: items.map((it) => (it.id === selectedItemId ? { ...it, rotY: nextRot } : it)),
    });
    scheduleSave(get, set);
  },

  duplicateItem: (id) => {
    const cur = get().items.find((it) => it.id === id);
    if (!cur) return;
    get().pushUndoSnapshot();
    const copy: LayoutItem = {
      ...structuredClone(cur),
      id: `${cur.kind}-${Date.now().toString(36)}`,
      label: `${cur.label} Copy`,
      pos: [cur.pos[0] + 1.5, cur.pos[1], cur.pos[2] + 1.0],
    };
    set((s) => ({
      items: [...s.items, copy],
      selectedItemId: copy.id,
    }));
    scheduleSave(get, set);
  },

  deleteItem: (id) => {
    get().pushUndoSnapshot();
    set((s) => ({
      items: s.items.filter((it) => it.id !== id),
      selectedItemId: s.selectedItemId === id ? null : s.selectedItemId,
    }));
    scheduleSave(get, set);
  },

  addHangingStrand: (entityId) => {
    get().pushUndoSnapshot();
    const { activeFloor, hangingStrands } = get();
    const defaultEntity =
      entityId ||
      (activeFloor === 1
        ? 'switch.tp_link_smart_plug_0d7a_driveway_string_lights'
        : 'switch.tp_link_smart_plug_2089_backyard_hanging_lights');
    const baseZ = activeFloor === 1 ? 30 : activeFloor === 3 ? -26 : -34;
    const newStrand: HangingLightStrand = {
      id: `strand-${Date.now().toString(36)}`,
      label: `Hanging Light Strand ${hangingStrands.length + 1}`,
      entityId: defaultEntity,
      floor: activeFloor,
      start: [-6.0, 7.5, baseZ],
      end: [6.0, 7.5, baseZ - 8.0],
      sag: 1.25,
      bulbs: 9,
    };
    set({
      hangingStrands: [...hangingStrands, newStrand],
      selectedStrandId: newStrand.id,
      selectedItemId: null,
    });
    scheduleSave(get, set);
  },

  updateHangingStrand: (id, patch, recordUndo = false) => {
    if (recordUndo) get().pushUndoSnapshot();
    set((s) => ({
      hangingStrands: s.hangingStrands.map((st) => (st.id === id ? { ...st, ...patch } : st)),
    }));
    scheduleSave(get, set);
  },

  duplicateHangingStrand: (id) => {
    const cur = get().hangingStrands.find((st) => st.id === id);
    if (!cur) return;
    get().pushUndoSnapshot();
    const copy: HangingLightStrand = {
      ...structuredClone(cur),
      id: `strand-${Date.now().toString(36)}`,
      label: `${cur.label} Copy`,
      start: [cur.start[0] + 2.0, cur.start[1], cur.start[2]],
      end: [cur.end[0] + 2.0, cur.end[1], cur.end[2]],
    };
    set((s) => ({
      hangingStrands: [...s.hangingStrands, copy],
      selectedStrandId: copy.id,
      selectedItemId: null,
    }));
    scheduleSave(get, set);
  },

  deleteHangingStrand: (id) => {
    get().pushUndoSnapshot();
    set((s) => ({
      hangingStrands: s.hangingStrands.filter((st) => st.id !== id),
      selectedStrandId: s.selectedStrandId === id ? null : s.selectedStrandId,
    }));
    scheduleSave(get, set);
  },

  updateRoomBounds: (roomId, bounds, name) => {
    get().pushUndoSnapshot();
    const [x0, x1, z0, z1] = bounds;
    const minX = Math.min(x0, x1 - 2);
    const maxX = Math.max(x1, minX + 2);
    const minZ = Math.min(z0, z1 - 2);
    const maxZ = Math.max(z1, minZ + 2);
    const cleanBounds: [number, number, number, number] = [minX, maxX, minZ, maxZ];
    set((s) => ({
      rooms: s.rooms.map((r) =>
        r.id === roomId
          ? {
              ...r,
              name: name ?? r.name,
              bounds: cleanBounds,
              center: [(minX + maxX) / 2, r.center[1], (minZ + maxZ) / 2],
            }
          : r
      ),
    }));
    scheduleSave(get, set);
  },

  updateDevicePosition: (entityId, pos, recordUndo = false) => {
    if (recordUndo) get().pushUndoSnapshot();
    set((s) => ({
      devicePositions: {
        ...s.devicePositions,
        [entityId]: pos,
      },
    }));
    scheduleSave(get, set);
  },

  resetActiveFloor: () => {
    const { activeFloor } = get();
    get().pushUndoSnapshot();
    const defaultRooms = INITIAL_ROOMS.filter((r) => r.floor === activeFloor);
    const defaultItems = INITIAL_LAYOUT_ITEMS.filter((it) => it.floor === activeFloor);
    const defaultStrands = DEFAULT_HANGING_STRANDS.filter((st) => st.floor === activeFloor);
    set((s) => ({
      rooms: [
        ...s.rooms.filter((r) => r.floor !== activeFloor),
        ...structuredClone(defaultRooms),
      ],
      items: [
        ...s.items.filter((it) => it.floor !== activeFloor),
        ...structuredClone(defaultItems),
      ],
      hangingStrands: [
        ...s.hangingStrands.filter((st) => st.floor !== activeFloor),
        ...structuredClone(defaultStrands),
      ],
      selectedItemId: null,
      selectedStrandId: null,
    }));
    scheduleSave(get, set);
  },
}));

type LayoutStoreHook = ReturnType<typeof createLayoutStore>;
const LAYOUT_STORE_GLOBAL_KEY = '__storybook_layout_store_v7__';
const PREV_V6_STORE_KEY = '__storybook_layout_store_v6__';
const PREV_V5_STORE_KEY = '__storybook_layout_store_v5__';
const PREV_V4_STORE_KEY = '__storybook_layout_store_v4__';
const PREV_V3_STORE_KEY = '__storybook_layout_store_v3__';
const PREV_V2_STORE_KEY = '__storybook_layout_store_v2__';
const LEGACY_LAYOUT_STORE_KEY = '__storybook_layout_store__';
const globalLayoutScope = globalThis as typeof globalThis & {
  [LAYOUT_STORE_GLOBAL_KEY]?: LayoutStoreHook;
  [PREV_V6_STORE_KEY]?: LayoutStoreHook;
  [PREV_V5_STORE_KEY]?: LayoutStoreHook;
  [PREV_V4_STORE_KEY]?: LayoutStoreHook;
  [PREV_V3_STORE_KEY]?: LayoutStoreHook;
  [PREV_V2_STORE_KEY]?: LayoutStoreHook;
  [LEGACY_LAYOUT_STORE_KEY]?: LayoutStoreHook;
};

function resolveOrUpgradeLayoutStore(): LayoutStoreHook {
  const existing = globalLayoutScope[LAYOUT_STORE_GLOBAL_KEY];
  if (
    existing &&
    typeof existing.getState().setInspoPreset === 'function' &&
    typeof existing.getState().inspoToggles?.skyDeckOnL3 === 'boolean'
  ) {
    return existing;
  }
  const fresh = createLayoutStore();
  const legacy =
    existing ||
    globalLayoutScope[PREV_V6_STORE_KEY] ||
    globalLayoutScope[PREV_V5_STORE_KEY] ||
    globalLayoutScope[PREV_V4_STORE_KEY] ||
    globalLayoutScope[PREV_V3_STORE_KEY] ||
    globalLayoutScope[PREV_V2_STORE_KEY] ||
    globalLayoutScope[LEGACY_LAYOUT_STORE_KEY];
  if (legacy) {
    const prev = legacy.getState();
    if (prev?.loaded) {
      const prevPreset = prev.inspoPreset ?? 'off';
      const migratedToggles: InspoToggles = {
        ...INSPO_PRESET_TOGGLES.off,
        ...(prev.inspoToggles || {}),
        ...(prevPreset === 'forever' ? { skyDeckOnL3: true } : {}),
      };
      const baseSnap = prev.realSnapshot || {
        rooms: prev.rooms,
        items: prev.items,
        hangingStrands: prev.hangingStrands,
        devicePositions: prev.devicePositions,
      };
      const derived = hasAnyInspoToggle(migratedToggles)
        ? buildFutureLayout(baseSnap, migratedToggles)
        : baseSnap;
      fresh.setState({
        loaded: prev.loaded,
        editMode: prev.editMode,
        activeFloor: prev.activeFloor,
        fullWallsInEdit: prev.fullWallsInEdit,
        topDownPlan: prev.topDownPlan,
        snapStep: prev.snapStep,
        inspoPreset: prevPreset,
        inspoToggles: migratedToggles,
        realSnapshot: hasAnyInspoToggle(migratedToggles) ? baseSnap : null,
        ...derived,
      });
    }
  }
  globalLayoutScope[LAYOUT_STORE_GLOBAL_KEY] = fresh;
  return fresh;
}

export const useLayoutStore: LayoutStoreHook = resolveOrUpgradeLayoutStore();

if (typeof window !== 'undefined') {
  queueMicrotask(() => {
    if (!useLayoutStore.getState().loaded) {
      void useLayoutStore.getState().loadLayout();
    }
  });
}
