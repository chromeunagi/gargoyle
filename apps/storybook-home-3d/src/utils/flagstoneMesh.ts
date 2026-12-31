import * as THREE from 'three';

export type Pt2 = [number, number];

/** Deterministic hash in [0, 1) so Voronoi flagstones never flicker across renders */
function hash2(ix: number, iz: number, salt: number): number {
  const n = Math.sin(ix * 127.1 + iz * 311.7 + salt * 74.7) * 43758.5453123;
  return n - Math.floor(n);
}

/** Signed polygon area in (x, z); positive if CCW in (x, z) */
function signedArea(poly: Pt2[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x1, z1] = poly[i];
    const [x2, z2] = poly[(i + 1) % poly.length];
    a += x1 * z2 - x2 * z1;
  }
  return a * 0.5;
}

/** Clips a 2D polygon against half-plane (P - M) · N <= 0 using Sutherland-Hodgman */
function clipHalfPlane(poly: Pt2[], mx: number, mz: number, nx: number, nz: number): Pt2[] {
  if (poly.length < 3) return [];
  const out: Pt2[] = [];
  const evalDist = (p: Pt2) => (p[0] - mx) * nx + (p[1] - mz) * nz;

  for (let i = 0; i < poly.length; i++) {
    const cur = poly[i];
    const prev = poly[(i + poly.length - 1) % poly.length];
    const dCur = evalDist(cur);
    const dPrev = evalDist(prev);
    const curIn = dCur <= 1e-6;
    const prevIn = dPrev <= 1e-6;

    if (curIn !== prevIn) {
      const denom = dPrev - dCur;
      const t = Math.abs(denom) > 1e-9 ? dPrev / denom : 0.5;
      out.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
    }
    if (curIn) {
      out.push(cur);
    }
  }
  return out;
}

/** Extrudes an arbitrary 2D (x, z) polygon upward along +Y from y=0 to y=height */
export function extrudePolygonXZ(ptsXZ: Pt2[], height: number): THREE.ExtrudeGeometry {
  // Ensure CCW winding in (x, y_s = -z) -> signedArea in (x, -z) > 0 <-> signedArea in (x, z) < 0
  const ordered = signedArea(ptsXZ) > 0 ? [...ptsXZ].reverse() : ptsXZ;
  const shape = new THREE.Shape();
  ordered.forEach(([x, z], idx) => {
    if (idx === 0) shape.moveTo(x, -z);
    else shape.lineTo(x, -z);
  });
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false });
}

const FLAGSTONE_PALETTE = [
  '#849193',
  '#96a19f',
  '#a89f90',
  '#7b888b',
  '#9ea6a0',
  '#b2a592',
  '#8c9693',
];

export interface VoronoiStoneCell {
  geometry: THREE.ExtrudeGeometry;
  color: string;
}

/**
 * Generates irregular multi-sided polygonal crazy-paving flagstones (Voronoi cells on a jittered
 * hexagonal lattice) clipped cleanly to a convex 2D boundary polygon with mortar gaps.
 */
export function buildVoronoiFlagstones(
  convexBoundary: Pt2[],
  spacing = 2.05,
  mortarHalfGap = 0.085,
  thickness = 0.075,
  seedSalt = 1
): VoronoiStoneCell[] {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const [x, z] of convexBoundary) {
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }

  const rowStep = spacing * 0.87;
  const seeds: { x: number; z: number; colorIdx: number }[] = [];

  let row = 0;
  for (let bz = minZ - spacing; bz <= maxZ + spacing; bz += rowStep, row++) {
    const xShift = (row % 2) * (spacing * 0.5);
    let col = 0;
    for (let bx = minX - spacing; bx <= maxX + spacing; bx += spacing, col++) {
      const jx = (hash2(col, row, seedSalt) - 0.5) * spacing * 0.64;
      const jz = (hash2(col, row, seedSalt + 19) - 0.5) * rowStep * 0.64;
      const colorIdx = Math.floor(hash2(col + 7, row + 13, seedSalt + 37) * FLAGSTONE_PALETTE.length);
      seeds.push({ x: bx + xShift + jx, z: bz + jz, colorIdx });
    }
  }

  const neighborCutoff = spacing * 3.1;
  const cells: VoronoiStoneCell[] = [];

  for (let i = 0; i < seeds.length; i++) {
    const si = seeds[i];
    let poly: Pt2[] = [...convexBoundary];

    for (let j = 0; j < seeds.length; j++) {
      if (i === j) continue;
      const sj = seeds[j];
      const dx = sj.x - si.x;
      const dz = sj.z - si.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.05 || dist > neighborCutoff) continue;

      const nx = dx / dist;
      const nz = dz / dist;
      const halfDist = Math.max(0.15, dist * 0.5 - mortarHalfGap);
      const mx = si.x + nx * halfDist;
      const mz = si.z + nz * halfDist;

      poly = clipHalfPlane(poly, mx, mz, nx, nz);
      if (poly.length < 3) break;
    }

    if (poly.length >= 3 && Math.abs(signedArea(poly)) >= 0.28) {
      cells.push({
        geometry: extrudePolygonXZ(poly, thickness),
        color: FLAGSTONE_PALETTE[si.colorIdx % FLAGSTONE_PALETTE.length],
      });
    }
  }

  return cells;
}
