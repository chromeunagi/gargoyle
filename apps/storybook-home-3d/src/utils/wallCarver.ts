import type { FloorLevel } from '../data/devices';
import type { LayoutItem } from '../data/defaultLayout';

export interface CarvedWallBox {
  /** Offset along the wall's local length axis from wall center */
  offset: number;
  length: number;
  bottomY: number;
  height: number;
}

const OPENING_KINDS = new Set([
  'door_single',
  'door_double',
  'door_sliding',
  'door_glass',
  'opening_arch',
  'window_picture',
  'window_double',
  'window_tall',
  'window_small',
  'window_transom',
]);

export function isWallAlongZ(rotYDeg: number): boolean {
  const rad = (rotYDeg * Math.PI) / 180;
  return Math.abs(Math.sin(rad)) >= 0.5;
}

/**
 * Carves both floor-to-lintel doorways AND sill-to-lintel windows out of any axis-aligned wall.
 */
export function carveWallOpenings(
  floor: FloorLevel,
  wx: number,
  wz: number,
  wallLength: number,
  wallHeight: number,
  alongZ: boolean,
  allItems: LayoutItem[],
  ignoreId?: string
): CarvedWallBox[] {
  const half = wallLength / 2;
  const wStart = (alongZ ? wz : wx) - half;
  const wEnd = (alongZ ? wz : wx) + half;

  const rawOpenings: { s: number; e: number; botY: number; topY: number }[] = [];

  for (const item of allItems) {
    if (item.id === ignoreId || item.floor !== floor || !OPENING_KINDS.has(item.kind)) continue;
    const itemAlongZ = isWallAlongZ(item.rotY);
    if (itemAlongZ !== alongZ) continue;

    const perpDist = alongZ ? Math.abs(item.pos[0] - wx) : Math.abs(item.pos[2] - wz);
    if (perpDist > 1.05) continue;

    const itemCenter = alongZ ? item.pos[2] : item.pos[0];
    const span = item.size[0];
    const os = Math.max(wStart, itemCenter - span / 2);
    const oe = Math.min(wEnd, itemCenter + span / 2);
    if (oe - os > 0.25) {
      const botY = Math.max(0, item.pos[1]);
      const topY = item.pos[1] + item.size[1];
      rawOpenings.push({ s: os, e: oe, botY, topY });
    }
  }

  if (rawOpenings.length === 0) {
    return [{ offset: 0, length: wallLength, bottomY: 0, height: wallHeight }];
  }

  rawOpenings.sort((a, b) => a.s - b.s);
  const merged: { s: number; e: number; botY: number; topY: number }[] = [];
  for (const op of rawOpenings) {
    const last = merged[merged.length - 1];
    if (last && op.s <= last.e + 0.05) {
      last.e = Math.max(last.e, op.e);
      last.botY = Math.min(last.botY, op.botY);
      last.topY = Math.max(last.topY, op.topY);
    } else {
      merged.push({ ...op });
    }
  }

  const centerCoord = alongZ ? wz : wx;
  const boxes: CarvedWallBox[] = [];
  let cursor = wStart;

  for (const op of merged) {
    // Full-height wall segment before this opening
    if (op.s - cursor > 0.12) {
      const segLen = op.s - cursor;
      const segMid = cursor + segLen / 2;
      boxes.push({
        offset: segMid - centerCoord,
        length: segLen,
        bottomY: 0,
        height: wallHeight,
      });
    }

    const opLen = op.e - op.s;
    const opMid = op.s + opLen / 2;

    // Sill segment below window when botY > 0
    const sillH = Math.min(wallHeight, op.botY);
    if (sillH > 0.12) {
      boxes.push({
        offset: opMid - centerCoord,
        length: opLen,
        bottomY: 0,
        height: sillH,
      });
    }

    // Header lintel above doorway/window when wall is taller than topY
    if (wallHeight > op.topY + 0.12) {
      boxes.push({
        offset: opMid - centerCoord,
        length: opLen,
        bottomY: op.topY,
        height: wallHeight - op.topY,
      });
    }
    cursor = op.e;
  }

  if (wEnd - cursor > 0.12) {
    const segLen = wEnd - cursor;
    const segMid = cursor + segLen / 2;
    boxes.push({
      offset: segMid - centerCoord,
      length: segLen,
      bottomY: 0,
      height: wallHeight,
    });
  }

  return boxes;
}
