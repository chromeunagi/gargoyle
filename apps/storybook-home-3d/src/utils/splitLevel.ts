import type { LayoutItem } from '../data/defaultLayout';

/**
 * Split-level rear section of the main floor (Level 2).
 * Everything behind the dining/kitchen hall partition (hall, laundry, downstairs bath,
 * guest room with the backyard window, and the dog room with the sliding door)
 * sits ~3 steps (7" risers) UP from the dining room.
 */
export const SPLIT_RISE = 1.75;
/** Front edge (Z) of the raised section, just behind the hall partition wall at z = -3.1 */
export const SPLIT_FRONT_Z = -3.29;
/** Rear edge (Z) — the rear exterior wall line */
export const SPLIT_REAR_Z = -22.8;
/**
 * The 3 steps sit inside the DINING ROOM, directly in front of the "Dining to Hall Entrance" opening,
 * and END at the dining-side face of the hall partition (z = -3.1 wall, 0.38 thick).
 * The top riser lands on a raised threshold running through the opening onto the hall floor.
 */
export const SPLIT_STEPS_END_Z = -2.91;
export const SPLIT_STEP_TREAD = 0.95;
export const SPLIT_STEP_COUNT = 3;
/** Fallback opening used for the steps if the user deletes the opening item */
export const SPLIT_DEFAULT_OPENING = { x: 1.8, width: 4.2 };
/** Walls and doors in the raised section are capped so they never poke up into Level 3 */
const SPLIT_MAX_TOP = 7.9;

/** How far (ft) a point on a given floor is raised by the split level */
export function splitRiseAt(floor: number, x: number, z: number): number {
  return floor === 2 && x >= -11.95 && x <= 11.95 && z <= SPLIT_FRONT_Z - 0.01 && z >= SPLIT_REAR_Z - 0.15
    ? SPLIT_RISE
    : 0;
}

export function splitRiseForItem(item: LayoutItem): number {
  return splitRiseAt(item.floor, item.pos[0], item.pos[2]);
}

const CAPPED_KINDS = new Set([
  'wall_interior',
  'door_single',
  'door_double',
  'door_sliding',
  'door_glass',
  'opening_arch',
  'wardrobe_tall',
  'bookshelf_tall',
  'pantry_tall',
  'cabinet_upper',
]);

/** Display copy of an item with its height capped if it sits in the raised section */
export function displayItemForSplit(item: LayoutItem): LayoutItem {
  const rise = splitRiseForItem(item);
  if (!rise || !CAPPED_KINDS.has(item.kind)) return item;
  const maxH = SPLIT_MAX_TOP - rise - item.pos[1];
  if (item.size[1] <= maxH) return item;
  return { ...item, size: [item.size[0], Math.max(0.5, maxH), item.size[2]] };
}

/**
 * Items as they sit in the world (raised section lifted by SPLIT_RISE).
 * Used ONLY for carving openings in the exterior walls, which stay at the base level.
 * Never save these back to the layout.
 */
export function itemsWithSplitElevation(items: LayoutItem[]): LayoutItem[] {
  return items.map((it) => {
    const rise = splitRiseForItem(it);
    if (!rise) return it;
    const shown = displayItemForSplit(it);
    return { ...shown, pos: [it.pos[0], it.pos[1] + rise, it.pos[2]] };
  });
}

/** Locates the dining-to-hall opening the steps hang off */
export function resolveSplitStepOpening(items: LayoutItem[]): { x: number; width: number } {
  const op =
    items.find((it) => it.id === 'open-l2-hall-steps') ||
    items.find(
      (it) =>
        it.floor === 2 &&
        (it.kind === 'opening_arch' || it.kind.startsWith('door_')) &&
        Math.abs(it.pos[2] - -3.1) < 0.6 &&
        !((Math.round(it.rotY / 90) % 2) !== 0)
    );
  return op ? { x: op.pos[0], width: op.size[0] } : SPLIT_DEFAULT_OPENING;
}
