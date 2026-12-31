import type { LayoutItem } from '../data/defaultLayout';

/** Robot vacuum slots shown in 3D. Each is wired to a real Roborock entity below (with an alphabetical fallback). */
export const ROBOT_VAC_SLOTS = ['vacuum.roborock_1', 'vacuum.roborock_2'] as const;

/**
 * Which real Home Assistant vacuum lives in each slot.
 * Slot 1 = first placed dock (Living Room), slot 2 = second placed dock (Dog Room).
 * Use the dock's "Swap" button in Edit Rooms if they ever end up on the wrong docks.
 */
export const ROBOT_VAC_SOURCES: Record<string, string> = {
  'vacuum.roborock_1': 'vacuum.living_room_cherie',
  'vacuum.roborock_2': 'vacuum.dog_room_riley',
};

export const ROBOT_VAC_LABELS: Record<string, string> = {
  'vacuum.roborock_1': 'Cherie',
  'vacuum.roborock_2': 'Riley',
};

/** Robot body radius in feet (~35 cm Roborock) */
export const ROBOT_RADIUS = 0.57;

/** Roborock map coordinates are millimetres */
export const MM_PER_FT = 304.8;

/** Local +Z offset (in the dock's own frame) where the robot rests when docked */
export const robotRestOffsetZ = (dockDepth: number) => -dockDepth / 2 + dockDepth * 0.42 + 0.6;

/** Floor-local [x, z] (feet) where the robot sits when it's on this dock */
export function dockRestXZ(dock: LayoutItem): [number, number] {
  const rot = ((dock.rotY || 0) * Math.PI) / 180;
  const restZ = robotRestOffsetZ(dock.size[2]);
  return [dock.pos[0] + Math.sin(rot) * restZ, dock.pos[2] + Math.cos(rot) * restZ];
}

/**
 * Converts a Roborock map position (mm) to floor-local [x, z] feet in the 3D house.
 * The dock's saved `vacMapAnchor` is the robot's map position at the dock, so the dock is the
 * shared reference point. Scale is fixed (mm → ft); only rotation (and possibly a mirror) needs calibrating.
 * Returns null until an anchor exists.
 */
export function mapPosToFloorXZ(dock: LayoutItem, p: { x: number; y: number }): [number, number] | null {
  const anchor = dock.vacMapAnchor;
  if (!anchor) return null;
  const dxFt = (p.x - anchor[0]) / MM_PER_FT;
  const dyFt = (p.y - anchor[1]) / MM_PER_FT;
  // Map Y points "up" on the Roborock map; in the 3D plan, up-on-screen is -Z.
  const lx = dxFt * (dock.vacMapMirror ? -1 : 1);
  const lz = -dyFt;
  const th = ((dock.vacMapRotDeg ?? 0) * Math.PI) / 180;
  const rx = lx * Math.cos(th) - lz * Math.sin(th);
  const rz = lx * Math.sin(th) + lz * Math.cos(th);
  const [restX, restZ] = dockRestXZ(dock);
  return [restX + rx, restZ + rz];
}

/**
 * Maps each robot slot to its placed dock item.
 * Docks with an explicit `vacuumSlot` win; remaining docks fill remaining slots in placement order.
 */
export function resolveDockAssignments(items: LayoutItem[]): Record<string, LayoutItem> {
  const docks = items.filter((it) => it.kind === 'robot_dock');
  const out: Record<string, LayoutItem> = {};
  for (const d of docks) {
    if (d.vacuumSlot && !out[d.vacuumSlot]) out[d.vacuumSlot] = d;
  }
  const used = new Set(Object.values(out).map((d) => d.id));
  for (const d of docks) {
    if (used.has(d.id)) continue;
    const free = ROBOT_VAC_SLOTS.find((s) => !out[s]);
    if (!free) break;
    out[free] = d;
    used.add(d.id);
  }
  return out;
}

/** Reverse lookup: which robot slot a dock item is linked to (if any) */
export function slotForDock(items: LayoutItem[], dockId: string): string | undefined {
  const map = resolveDockAssignments(items);
  return Object.keys(map).find((slot) => map[slot].id === dockId);
}
