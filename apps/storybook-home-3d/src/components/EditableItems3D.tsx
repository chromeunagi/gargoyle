import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Edges, Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import type { LayoutItem } from '../data/defaultLayout';
import { snapVal, useLayoutStore } from '../store/useLayoutStore';
import { useHomeStore } from '../store/useHomeStore';
import { carveWallOpenings, isWallAlongZ } from '../utils/wallCarver';
import {
  ROBOT_RADIUS,
  ROBOT_VAC_LABELS,
  robotRestOffsetZ,
  slotForDock,
} from '../utils/robotDocks';
import { displayItemForSplit, splitRiseForItem } from '../utils/splitLevel';
import { L3_DEFAULT_FRONT_Z, L3_EXPANDED_FRONT_Z } from '../data/futureLayout';

const INK = '#2b221c';
const SELECT_COLOR = '#d9653b';

function getItemAABB(it: LayoutItem): [number, number, number, number] {
  const [w, , dep] = it.size;
  const rad = ((it.rotY || 0) * Math.PI) / 180;
  const c = Math.abs(Math.cos(rad));
  const s = Math.abs(Math.sin(rad));
  const hx = (w * c + dep * s) / 2;
  const hz = (w * s + dep * c) / 2;
  return [it.pos[0] - hx, it.pos[0] + hx, it.pos[2] - hz, it.pos[2] + hz];
}

/**
 * Checks whether a tall cabinet / wardrobe / pantry / bookcase / fridge is backed
 * against an exterior house wall or an interior partition wall on the same floor,
 * so Dollhouse Cutaway drops it neatly alongside the wall instead of blocking room views.
 */
function resolveWallBackedCutawayHeight(
  item: LayoutItem,
  allItems: LayoutItem[],
  dollhouse: boolean,
  editMode: boolean,
  fullWallsInEdit: boolean,
  selected: boolean,
  l3FrontZ: number
): number {
  const h = item.size[1];
  if (h < 4.2 || selected || fullWallsInEdit || (!dollhouse && !editMode)) {
    return h;
  }

  const [x0, x1, z0, z1] = getItemAABB(item);
  const fl = item.floor;

  const nearExteriorWall =
    Math.abs(x0 - -11.8) <= 1.35 ||
    Math.abs(x1 - 11.8) <= 1.35 ||
    (fl === 2 && Math.abs(z1 - 22.8) <= 1.35) ||
    (fl === 3 && Math.abs(z1 - l3FrontZ) <= 1.35) ||
    Math.abs(z0 - -22.8) <= 1.35;

  let nearInteriorWall = false;
  if (!nearExteriorWall) {
    for (const w of allItems) {
      if (w.id === item.id || w.floor !== fl || w.kind !== 'wall_interior') continue;
      const [wx0, wx1, wz0, wz1] = getItemAABB(w);
      const alongZ = wz1 - wz0 > wx1 - wx0;
      const overlap = alongZ
        ? Math.min(z1, wz1) - Math.max(z0, wz0)
        : Math.min(x1, wx1) - Math.max(x0, wx0);
      const dist = alongZ
        ? Math.max(0, x0 - wx1, wx0 - x1)
        : Math.max(0, z0 - wz1, wz0 - z1);
      if (overlap >= 0.8 && dist <= 1.25) {
        nearInteriorWall = true;
        break;
      }
    }
  }

  if (!nearExteriorWall && !nearInteriorWall) {
    return h;
  }

  return dollhouse && !editMode ? Math.min(h, 3.45) : Math.min(h, 4.65);
}

const PartBox: React.FC<{
  pos: [number, number, number];
  size: [number, number, number];
  color: string;
  opacity?: number;
  selected?: boolean;
  emissive?: string;
  emissiveIntensity?: number;
  rotation?: [number, number, number];
}> = ({
  pos,
  size,
  color,
  opacity = 1,
  selected = false,
  emissive,
  emissiveIntensity = 0,
  rotation,
}) => (
  <mesh position={pos} rotation={rotation} castShadow receiveShadow>
    <boxGeometry args={size} />
    <meshStandardMaterial
      color={color}
      roughness={0.91}
      metalness={0.03}
      transparent={opacity < 1}
      opacity={opacity}
      emissive={emissive || '#000000'}
      emissiveIntensity={emissiveIntensity}
    />
    <Edges threshold={15} color={selected ? SELECT_COLOR : INK} />
  </mesh>
);

const SlopedRetainingWallMesh: React.FC<{
  w: number;
  hStart: number;
  hEnd: number;
  d: number;
  color: string;
  selected: boolean;
}> = ({ w, hStart, hEnd, d, color, selected }) => {
  const wallGeo = useMemo(() => {
    const shape = new THREE.Shape();
    shape.moveTo(-w / 2, 0);
    shape.lineTo(w / 2, 0);
    shape.lineTo(w / 2, hEnd);
    shape.lineTo(-w / 2, hStart);
    shape.closePath();
    return new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false });
  }, [w, hStart, hEnd, d]);

  return (
    <mesh position={[0, 0, -d / 2]} geometry={wallGeo} castShadow receiveShadow>
      <meshStandardMaterial color={color} roughness={0.91} metalness={0.03} />
      <Edges threshold={15} color={selected ? SELECT_COLOR : INK} />
    </mesh>
  );
};

/** Editable & rotatable Metal Spiral Staircase with continuous helical top handrail & mid-rail */
const SpiralStaircaseMesh: React.FC<{
  w: number;
  h: number;
  d: number;
  treadColor: string;
  railColor: string;
  flipped: boolean;
  editMode: boolean;
  selected: boolean;
}> = ({ w, h, d, treadColor, railColor, flipped, editMode, selected }) => {
  const exploded = useHomeStore((s) => s.exploded);
  const focusPreset = useHomeStore((s) => s.focusPreset);

  const outerR = Math.max(1.3, Math.min(w, d) * 0.49);
  const dir = flipped ? -1 : 1;

  // Stretch smoothly when Explode Floors mode lifts all 3 floors apart; keep natural 8' height in single-floor slice views
  const liftSpan = !editMode && exploded ? 21 / 8 : 1;

  const railsGeo = useMemo(() => {
    const buildHelixTube = (localYOffset: number, tubeRadius: number) => {
      const pts: THREE.Vector3[] = [];
      const lx = outerR - 0.06;
      const lz = 0.28 * dir;
      const samples = 56;
      for (let s = 0; s <= samples; s++) {
        const idx = -0.25 + (s / samples) * 13.6;
        const angle = dir * ((idx / 14) * Math.PI * 1.95 + 0.4);
        const stepY = ((idx + 1) / 14) * h;
        const wx = lx * Math.cos(angle) + lz * Math.sin(angle);
        const wz = -lx * Math.sin(angle) + lz * Math.cos(angle);
        pts.push(new THREE.Vector3(wx, stepY + localYOffset, wz));
      }
      const curve = new THREE.CatmullRomCurve3(pts);
      return new THREE.TubeGeometry(curve, 96, tubeRadius, 10, false);
    };

    return {
      topRail: buildHelixTube(2.7, 0.068),
      midRail: buildHelixTube(1.48, 0.032),
    };
  }, [outerR, h, dir]);

  return (
    <group scale={[1, liftSpan, 1]}>
      {/* Central Galvanized Support Column */}
      <mesh position={[0, h * 0.525, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.22, h + 0.8, 12]} />
        <meshStandardMaterial color="#dce2e8" roughness={0.5} metalness={0.35} />
        <Edges threshold={20} color={selected ? SELECT_COLOR : INK} />
      </mesh>

      {/* 14 Helical Treads & Baluster Posts */}
      {Array.from({ length: 14 }).map((_, i) => {
        const angle = dir * ((i / 14) * Math.PI * 1.95 + 0.4);
        const y = ((i + 1) / 14) * h;
        const treadLen = Math.max(1.0, outerR - 0.02);
        return (
          <group key={i} position={[0, y, 0]} rotation={[0, angle, 0]}>
            <PartBox
              pos={[treadLen * 0.54, 0, 0]}
              size={[treadLen, 0.14, 0.82]}
              color={treadColor}
              selected={selected}
            />
            <PartBox
              pos={[outerR - 0.06, 1.35, 0.28 * dir]}
              size={[0.09, 2.7, 0.09]}
              color="#cfd7de"
              selected={selected}
            />
          </group>
        );
      })}

      {/* Continuous Helical Top Handrail & Mid Guardrail */}
      <mesh geometry={railsGeo.topRail} castShadow>
        <meshStandardMaterial color={railColor} roughness={0.52} metalness={0.3} />
        <Edges threshold={28} color={selected ? SELECT_COLOR : INK} />
      </mesh>
      <mesh geometry={railsGeo.midRail}>
        <meshStandardMaterial color="#aeb8c2" roughness={0.55} metalness={0.35} />
      </mesh>
    </group>
  );
};

/** Animated flickering cinema screen + room bounce light when the Living Room TV is playing */
const AnimatedTvCinemaScreen: React.FC<{
  w: number;
  h: number;
  d: number;
  active: boolean;
  baseColor: string;
}> = ({ w, h, d, active, baseColor }) => {
  const matRef = useRef<THREE.MeshStandardMaterial>(null);
  const lightRef = useRef<THREE.PointLight>(null);
  const colorTmp = useMemo(() => new THREE.Color(), []);

  useFrame(({ clock }) => {
    if (!active) return;
    const t = clock.elapsedTime;
    // Smooth cinema palette shifts + subtle film scene cuts
    const hue = (0.07 + Math.sin(t * 0.42) * 0.08 + Math.sin(t * 1.35) * 0.04 + 1) % 1;
    const lum = 0.56 + Math.sin(t * 5.7) * 0.05 + Math.cos(t * 3.1) * 0.04;
    colorTmp.setHSL(hue, 0.72, lum);
    if (matRef.current) {
      matRef.current.color.copy(colorTmp);
      matRef.current.emissive.copy(colorTmp);
      matRef.current.emissiveIntensity = 0.95 + Math.sin(t * 7.2) * 0.18;
    }
    if (lightRef.current) {
      lightRef.current.color.copy(colorTmp);
      lightRef.current.intensity = 1.6 + Math.sin(t * 6.4) * 0.35;
    }
  });

  return (
    <>
      <mesh position={[0, h * 0.68, -d * 0.15]} castShadow>
        <boxGeometry args={[w * 0.82, h * 0.56, 0.2]} />
        <meshStandardMaterial
          ref={matRef}
          color={active ? '#f5b86e' : baseColor}
          emissive={active ? '#e88b38' : '#000000'}
          emissiveIntensity={active ? 0.9 : 0}
          roughness={0.35}
        />
        <Edges threshold={18} color={INK} />
      </mesh>
      {active && (
        <pointLight
          ref={lightRef}
          position={[0, h * 0.75, -1.8]}
          color="#ffba6b"
          intensity={1.6}
          distance={14}
          decay={1.4}
        />
      )}
    </>
  );
};

/** Lazy translucent steam puffs rising from the warm Cedar Hot Tub */
const AnimatedHotTubSteam: React.FC<{ w: number; d: number; tubH: number }> = ({ w, d, tubH }) => {
  const puffRefs = useRef<(THREE.Mesh | null)[]>([]);
  const seeds = useMemo(
    () => [
      { x: -w * 0.22, z: -0.1, speed: 0.34, phase: 0.0 },
      { x: 0.1, z: 0.12, speed: 0.29, phase: 0.19 },
      { x: w * 0.24, z: -0.05, speed: 0.32, phase: 0.38 },
      { x: -w * 0.12, z: d * 0.16, speed: 0.27, phase: 0.57 },
      { x: w * 0.15, z: -d * 0.18, speed: 0.31, phase: 0.76 },
    ],
    [w, d]
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    seeds.forEach((s, idx) => {
      const m = puffRefs.current[idx];
      if (!m) return;
      const life = (t * s.speed + s.phase) % 1;
      m.position.set(
        s.x + Math.sin(t * 1.1 + idx) * 0.22 * life,
        tubH + 0.38 + life * 2.35,
        s.z + Math.cos(t * 0.9 + idx) * 0.18 * life
      );
      const sc = 0.42 + life * 0.85;
      m.scale.setScalar(sc);
      const alpha = Math.sin(life * Math.PI) * 0.24;
      (m.material as THREE.MeshStandardMaterial).opacity = alpha;
    });
  });

  return (
    <group>
      {seeds.map((_, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            puffRefs.current[idx] = el;
          }}
        >
          <dodecahedronGeometry args={[0.42, 1]} />
          <meshStandardMaterial color="#eef5f8" roughness={0.95} transparent opacity={0.2} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
};

/** Dancing faceted flames, rising ember sparks & warm patio campfire light for the Solo Stove */
const AnimatedSoloFirepitFlames: React.FC<{
  rad: number;
  h: number;
  accentColor: string;
}> = ({ rad, h, accentColor }) => {
  const flameMainRef = useRef<THREE.Mesh>(null);
  const flameSideARef = useRef<THREE.Mesh>(null);
  const flameSideBRef = useRef<THREE.Mesh>(null);
  const sparkRefs = useRef<(THREE.Mesh | null)[]>([]);
  const fireLightRef = useRef<THREE.PointLight>(null);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (flameMainRef.current) {
      const sy = 1 + Math.sin(t * 8.3) * 0.18 + Math.cos(t * 5.1) * 0.1;
      flameMainRef.current.scale.set(1 - (sy - 1) * 0.3, sy, 1 - (sy - 1) * 0.3);
      flameMainRef.current.rotation.z = Math.sin(t * 4.7) * 0.11;
      flameMainRef.current.rotation.x = Math.cos(t * 3.9) * 0.09;
    }
    if (flameSideARef.current) {
      const sy = 1 + Math.cos(t * 9.4 + 1.1) * 0.22;
      flameSideARef.current.scale.set(1, sy, 1);
      flameSideARef.current.rotation.z = -0.14 + Math.sin(t * 6.2) * 0.12;
    }
    if (flameSideBRef.current) {
      const sy = 1 + Math.sin(t * 10.1 + 2.3) * 0.22;
      flameSideBRef.current.scale.set(1, sy, 1);
      flameSideBRef.current.rotation.x = 0.12 + Math.cos(t * 6.8) * 0.12;
    }
    for (let i = 0; i < 5; i++) {
      const sp = sparkRefs.current[i];
      if (!sp) continue;
      const life = (t * (0.52 + i * 0.07) + i * 0.21) % 1;
      const angle = t * 1.8 + i * 1.3;
      const r = rad * 0.32 * (1 - life * 0.35);
      sp.position.set(Math.cos(angle) * r, h * 1.0 + life * 2.3, Math.sin(angle) * r);
      sp.scale.setScalar(Math.max(0.01, (1 - life) * 1.0));
    }
    if (fireLightRef.current) {
      fireLightRef.current.intensity = 1.65 + Math.sin(t * 9.2) * 0.28 + Math.cos(t * 5.7) * 0.18;
    }
  });

  return (
    <group>
      <mesh ref={flameMainRef} position={[0, h * 1.16, 0]}>
        <coneGeometry args={[rad * 0.38, 0.82, 7]} />
        <meshStandardMaterial
          color="#ffb733"
          emissive={accentColor}
          emissiveIntensity={1.75}
          transparent
          opacity={0.93}
        />
      </mesh>
      <mesh ref={flameSideARef} position={[-0.22, h * 1.06, 0.14]}>
        <coneGeometry args={[rad * 0.24, 0.54, 6]} />
        <meshStandardMaterial color="#ffd966" emissive="#ff9900" emissiveIntensity={1.6} />
      </mesh>
      <mesh ref={flameSideBRef} position={[0.2, h * 1.04, -0.13]}>
        <coneGeometry args={[rad * 0.2, 0.46, 6]} />
        <meshStandardMaterial color="#ffe680" emissive="#ff7b00" emissiveIntensity={1.6} />
      </mesh>
      {[0, 1, 2, 3, 4].map((i) => (
        <mesh
          key={i}
          ref={(el) => {
            sparkRefs.current[i] = el;
          }}
        >
          <dodecahedronGeometry args={[0.055, 0]} />
          <meshBasicMaterial color="#ffd166" />
        </mesh>
      ))}
      <pointLight
        ref={fireLightRef}
        position={[0, h * 1.45, 0]}
        color="#ff8c2b"
        intensity={1.65}
        distance={14}
        decay={1.45}
      />
    </group>
  );
};

function isExteriorDoorItem(item: LayoutItem, l3FrontZ: number): boolean {
  const [x, , z] = item.pos;
  if (Math.abs(x) >= 11.3 || Math.abs(z) >= 22.2) return true;
  if (item.floor === 3 && Math.abs(z - l3FrontZ) <= 0.65) return true;
  if (item.floor === 1 && z <= -1.5) return true;
  return false;
}

const ItemGeometry: React.FC<{
  item: LayoutItem;
  allItems: LayoutItem[];
  dollhouse: boolean;
  editMode: boolean;
  fullWallsInEdit: boolean;
  selected: boolean;
  tvPlaying: boolean;
  l3FrontZ: number;
}> = ({ item, allItems, dollhouse, editMode, fullWallsInEdit, selected, tvPlaying, l3FrontZ }) => {
  const [w, h, d] = item.size;
  const c = item.color;
  const ac = item.accentColor || '#c98e5b';

  switch (item.kind) {
    // ---- WINDOWS & SKYLIGHTS ----
    case 'window_picture':
    case 'window_double':
    case 'window_tall':
    case 'window_small':
    case 'window_transom': {
      const panes =
        item.kind === 'window_picture'
          ? 3
          : item.kind === 'window_double' || item.kind === 'window_tall'
          ? 2
          : 1;
      const frameColor = item.accentColor || '#fff7ea';
      // In low dollhouse cutaway when not showing full walls, cap height gently unless selected or editing windows
      const showFullWin = !dollhouse || fullWallsInEdit || selected || editMode;
      const winH = showFullWin ? h : Math.min(h, 2.2);

      return (
        <group>
          {/* Wooden Sill Ledge + Top & Side Casings */}
          <PartBox pos={[0, 0.08, 0]} size={[w + 0.22, 0.16, d + 0.18]} color="#d29562" selected={selected} />
          <PartBox pos={[0, winH - 0.07, 0]} size={[w + 0.1, 0.14, d + 0.06]} color={frameColor} selected={selected} />
          <PartBox pos={[-w / 2 + 0.07, winH / 2, 0]} size={[0.14, winH, d + 0.04]} color={frameColor} selected={selected} />
          <PartBox pos={[w / 2 - 0.07, winH / 2, 0]} size={[0.14, winH, d + 0.04]} color={frameColor} selected={selected} />
          {/* Translucent Sky-Tinted Glass Pane */}
          <PartBox
            pos={[0, winH / 2, 0]}
            size={[Math.max(0.2, w - 0.24), Math.max(0.2, winH - 0.24), Math.min(0.16, d * 0.35)]}
            color={c}
            opacity={0.58}
            selected={selected}
          />
          {/* Vertical Mullion Dividers */}
          {panes > 1 &&
            Array.from({ length: panes - 1 }).map((_, idx) => {
              const mx = -w / 2 + ((idx + 1) / panes) * w;
              return (
                <PartBox
                  key={idx}
                  pos={[mx, winH / 2, 0]}
                  size={[0.1, Math.max(0.2, winH - 0.14), d * 0.65]}
                  color={frameColor}
                />
              );
            })}
          {/* Horizontal transom bar on tall windows */}
          {item.kind === 'window_tall' && winH > 3.5 && (
            <PartBox pos={[0, winH * 0.62, 0]} size={[w - 0.14, 0.1, d * 0.65]} color={frameColor} />
          )}
        </group>
      );
    }

    // ---- DOORS & ENTRANCES ----
    case 'door_single': {
      // Interior doorways simply carve a clean walkable opening in the wall (no swinging slab or floor arc)
      if (!isExteriorDoorItem(item, l3FrontZ)) {
        if (!editMode) return null;
        return (
          <group>
            <mesh position={[0, 0.25, 0]}>
              <boxGeometry args={[w, 0.5, Math.max(0.45, d)]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            <Line
              points={[
                [-w / 2, 0.08, 0],
                [w / 2, 0.08, 0],
              ]}
              color={selected ? SELECT_COLOR : '#9a8675'}
              lineWidth={selected ? 2.2 : 1.3}
              dashed
              dashSize={0.28}
              gapSize={0.2}
            />
          </group>
        );
      }
      const flip = item.flipped ? -1 : 1;
      const leafW = Math.max(1.2, w - 0.28);
      const doorH = dollhouse && !editMode ? Math.min(h, 3.8) : fullWallsInEdit ? h : Math.min(h, 5.2);
      const handleX = (leafW / 2 - 0.2) * flip;
      return (
        <group>
          <PartBox pos={[-w / 2 + 0.08, doorH / 2, 0]} size={[0.16, doorH, d]} color="#f6efe0" selected={selected} />
          <PartBox pos={[w / 2 - 0.08, doorH / 2, 0]} size={[0.16, doorH, d]} color="#f6efe0" selected={selected} />
          <PartBox pos={[0, 0.05, 0]} size={[w, 0.1, d]} color="#58696e" />
          {/* Closed flush door leaf + handle */}
          <PartBox pos={[0, doorH / 2, 0]} size={[leafW, doorH - 0.1, 0.18]} color={c} selected={selected} />
          <PartBox pos={[handleX, Math.min(doorH - 0.35, 2.95), 0]} size={[0.14, 0.08, 0.32]} color="#3a302a" />
        </group>
      );
    }

    case 'door_double': {
      if (!isExteriorDoorItem(item, l3FrontZ)) {
        if (!editMode) return null;
        return (
          <group>
            <mesh position={[0, 0.25, 0]}>
              <boxGeometry args={[w, 0.5, Math.max(0.45, d)]} />
              <meshBasicMaterial transparent opacity={0} depthWrite={false} />
            </mesh>
            <Line
              points={[
                [-w / 2, 0.08, 0],
                [w / 2, 0.08, 0],
              ]}
              color={selected ? SELECT_COLOR : '#9a8675'}
              lineWidth={selected ? 2.2 : 1.3}
              dashed
              dashSize={0.28}
              gapSize={0.2}
            />
          </group>
        );
      }
      const doorH = dollhouse && !editMode ? Math.min(h, 3.8) : fullWallsInEdit ? h : Math.min(h, 5.2);
      const halfLeaf = Math.max(1.0, (w - 0.32) / 2);
      return (
        <group>
          <PartBox pos={[-w / 2 + 0.08, doorH / 2, 0]} size={[0.16, doorH, d]} color="#f6efe0" selected={selected} />
          <PartBox pos={[w / 2 - 0.08, doorH / 2, 0]} size={[0.16, doorH, d]} color="#f6efe0" selected={selected} />
          <PartBox pos={[0, 0.05, 0]} size={[w, 0.1, d]} color="#58696e" />
          {/* Closed flush double door leaves + center handles */}
          <PartBox pos={[-halfLeaf / 2 - 0.01, doorH / 2, 0]} size={[halfLeaf, doorH - 0.1, 0.18]} color={c} selected={selected} />
          <PartBox pos={[halfLeaf / 2 + 0.01, doorH / 2, 0]} size={[halfLeaf, doorH - 0.1, 0.18]} color={c} selected={selected} />
          <PartBox pos={[-0.14, Math.min(doorH - 0.35, 2.95), 0]} size={[0.08, 0.12, 0.3]} color="#3a302a" />
          <PartBox pos={[0.14, Math.min(doorH - 0.35, 2.95), 0]} size={[0.08, 0.12, 0.3]} color="#3a302a" />
        </group>
      );
    }

    case 'door_sliding': {
      const doorH = dollhouse && !editMode ? Math.min(h, 3.8) : fullWallsInEdit ? h : Math.min(h, 5.2);
      return (
        <group>
          <PartBox pos={[0, 0.05, 0]} size={[w, 0.1, d]} color="#58696e" />
          <PartBox pos={[-w * 0.22, doorH / 2, -0.07]} size={[w * 0.52, doorH - 0.1, 0.12]} color={c} opacity={0.68} selected={selected} />
          <PartBox pos={[w * 0.16, doorH / 2, 0.07]} size={[w * 0.52, doorH - 0.1, 0.12]} color={c} opacity={0.68} selected={selected} />
        </group>
      );
    }

    case 'door_glass': {
      const doorH = dollhouse && !editMode ? Math.min(h, 3.8) : fullWallsInEdit ? h : Math.min(h, 5.2);
      const frameColor = item.accentColor || '#faf6ee';
      const stileW = 0.18;
      const railH = 0.2;
      const glassW = Math.max(0.6, w - stileW * 2 - 0.16);
      const glassH = Math.max(0.8, doorH - railH * 2 - 0.1);
      const handleX = (w / 2 - 0.2) * (item.flipped ? 1 : -1);
      return (
        <group>
          {/* Outer casing jambs & threshold */}
          <PartBox pos={[-w / 2 + 0.07, doorH / 2, 0]} size={[0.14, doorH, d]} color={frameColor} selected={selected} />
          <PartBox pos={[w / 2 - 0.07, doorH / 2, 0]} size={[0.14, doorH, d]} color={frameColor} selected={selected} />
          <PartBox pos={[0, 0.05, 0]} size={[w, 0.1, d]} color="#58696e" />
          {/* Closed white door stiles & rails */}
          <PartBox pos={[-w / 2 + 0.14 + stileW / 2, doorH / 2, 0]} size={[stileW, doorH - 0.1, 0.16]} color={frameColor} selected={selected} />
          <PartBox pos={[w / 2 - 0.14 - stileW / 2, doorH / 2, 0]} size={[stileW, doorH - 0.1, 0.16]} color={frameColor} selected={selected} />
          <PartBox pos={[0, 0.1 + railH / 2, 0]} size={[glassW, railH, 0.16]} color={frameColor} selected={selected} />
          <PartBox pos={[0, doorH - railH / 2, 0]} size={[glassW, railH, 0.16]} color={frameColor} selected={selected} />
          {/* Closed full-height translucent glass pane */}
          <PartBox pos={[0, doorH / 2, 0]} size={[glassW, glassH, 0.08]} color={c} opacity={0.58} selected={selected} />
          {/* Door lever handle */}
          <PartBox pos={[handleX, Math.min(doorH - 0.35, 2.95), 0]} size={[0.14, 0.08, 0.32]} color="#4a525a" />
        </group>
      );
    }

    case 'opening_arch': {
      const openH = dollhouse && !editMode ? Math.min(h, 3.8) : fullWallsInEdit ? h : Math.min(h, 5.2);
      return (
        <group>
          <PartBox pos={[-w / 2 + 0.1, openH / 2, 0]} size={[0.2, openH, d]} color={c} selected={selected} />
          <PartBox pos={[w / 2 - 0.1, openH / 2, 0]} size={[0.2, openH, d]} color={c} selected={selected} />
          <PartBox pos={[0, openH - 0.12, 0]} size={[w, 0.24, d]} color={c} opacity={0.85} selected={selected} />
          {editMode && (
            <Line
              points={[
                [-w / 2, 0.08, 0],
                [w / 2, 0.08, 0],
              ]}
              color={SELECT_COLOR}
              lineWidth={1.5}
              dashed
              dashSize={0.3}
              gapSize={0.2}
            />
          )}
        </group>
      );
    }

    case 'wall_interior': {
      const effH =
        dollhouse && !editMode ? Math.min(h, 3.7) : editMode && !fullWallsInEdit ? Math.min(h, 4.8) : h;
      const alongZ = isWallAlongZ(item.rotY);
      const spans = carveWallOpenings(
        item.floor,
        item.pos[0],
        item.pos[2],
        w,
        effH,
        alongZ,
        allItems,
        item.id
      );
      return (
        <group>
          {spans.map((sp, idx) => (
            <PartBox
              key={idx}
              pos={[sp.offset, sp.bottomY + sp.height / 2, 0]}
              size={[sp.length, sp.height, d]}
              color={c}
              selected={selected}
            />
          ))}
        </group>
      );
    }

    case 'retaining_wall': {
      const hStart = Math.max(0.3, h);
      const hEnd = Math.max(0.3, item.endHeight ?? h);
      return (
        <SlopedRetainingWallMesh
          w={w}
          hStart={hStart}
          hEnd={hEnd}
          d={d}
          color={c}
          selected={selected}
        />
      );
    }

    case 'balcony_pillar': {
      const plinthH = Math.min(1.45, h * 0.3);
      const shaftW = w * 0.46;
      const shaftD = d * 0.46;
      return (
        <group>
          {/* Chunky cedar box plinth base */}
          <PartBox pos={[0, plinthH / 2, 0]} size={[w, plinthH, d]} color={c} selected={selected} />
          <PartBox
            pos={[0, plinthH + 0.05, 0]}
            size={[w + 0.12, 0.1, d + 0.12]}
            color={ac}
            selected={selected}
          />
          {/* Vertical redwood structural column shaft */}
          {h > plinthH + 0.15 && (
            <PartBox
              pos={[0, plinthH + (h - plinthH) / 2, 0]}
              size={[shaftW, h - plinthH, shaftD]}
              color={ac}
              selected={selected}
            />
          )}
        </group>
      );
    }

    case 'patio_bench': {
      const plankT = Math.min(0.26, h * 0.25);
      return (
        <group>
          {/* Thick redwood bench top plank */}
          <PartBox
            pos={[0, h - plankT / 2, 0]}
            size={[w, plankT, d]}
            color={c}
            selected={selected}
          />
          {/* Under-seat support rail & end supports */}
          <PartBox
            pos={[0, h - plankT - 0.14, 0]}
            size={[Math.max(0.4, w - 0.2), 0.26, Math.max(0.3, d * 0.72)]}
            color={ac}
          />
          <PartBox
            pos={[-w * 0.42, (h - plankT) / 2, 0]}
            size={[0.24, h - plankT, d * 0.8]}
            color={ac}
          />
          <PartBox
            pos={[w * 0.42, (h - plankT) / 2, 0]}
            size={[0.24, h - plankT, d * 0.8]}
            color={ac}
          />
        </group>
      );
    }

    case 'string_light_post':
      return (
        <group>
          <PartBox pos={[0, h / 2, 0]} size={[w, h, d]} color={c} selected={selected} />
          <PartBox pos={[0, 0.15, 0]} size={[w * 1.6, 0.3, d * 1.6]} color="#5c422d" />
        </group>
      );

    // ---- INDEPENDENT MULTI-PART L / U SECTIONAL COUCH ----
    case 'sofa_l': {
      // Backrest sits along z = +d/2 (back edge); chaise projects toward -Z (front)
      // Wait: keep same visual orientation as original sofa_l:
      // Backrest along +Z edge (z = +backZ), main seat depth = seatD, chaise extends toward -Z to full depth `d`!
      const mainW = w;
      const totalChaiseD = d;
      const seatD = Math.min(totalChaiseD, Math.max(1.8, item.seatDepth ?? 2.8));
      const chaiseW = Math.min(mainW - 0.6, Math.max(1.6, item.chaiseWidth ?? 2.6));
      const wing2D = Math.max(0, item.rightChaiseLength ?? 0);
      const flip = item.flipped ? -1 : 1;

      const backZ = totalChaiseD / 2;
      const seatH = h * 0.52;
      const backH = h * 0.96;
      const backT = 0.68;

      // Primary chaise X center (left = -mainW/2 + chaiseW/2 when flip=1, right when flip=-1)
      const chaiseX = (-mainW / 2 + chaiseW / 2) * flip;
      const extraChaiseD = Math.max(0, totalChaiseD - seatD);

      // Optional 2nd wing on opposite end (turns L-couch into custom U-sectional!)
      const wing2W = Math.min(mainW - chaiseW - 0.4, chaiseW);
      const wing2X = (mainW / 2 - wing2W / 2) * flip;
      const extraWing2D = Math.max(0, wing2D - seatD);

      return (
        <group>
          {/* Full Main Sofa Seat Base (anchored to backZ) */}
          <PartBox
            pos={[0, seatH / 2, backZ - seatD / 2]}
            size={[mainW, seatH, seatD]}
            color={c}
            selected={selected}
          />
          {/* Full Main Backrest */}
          <PartBox
            pos={[0, backH / 2, backZ - backT / 2]}
            size={[mainW, backH, backT]}
            color={c}
            selected={selected}
          />
          {/* Primary L-Chaise Extension Wing (grows independently in length & width!) */}
          {extraChaiseD > 0.05 && (
            <PartBox
              pos={[chaiseX, seatH / 2, backZ - seatD - extraChaiseD / 2]}
              size={[chaiseW, seatH, extraChaiseD]}
              color={c}
              selected={selected}
            />
          )}
          {/* Optional Opposite Chaise Wing (U-Sectional mode!) */}
          {extraWing2D > 0.05 && wing2W > 1.0 && (
            <PartBox
              pos={[wing2X, seatH / 2, backZ - seatD - extraWing2D / 2]}
              size={[wing2W, seatH, extraWing2D]}
              color={c}
              selected={selected}
            />
          )}
          {/* Left & Right Armrests */}
          <PartBox
            pos={[-mainW / 2 + 0.22, h * 0.68, backZ - seatD / 2]}
            size={[0.44, h * 0.68, seatD]}
            color={c}
          />
          <PartBox
            pos={[mainW / 2 - 0.22, h * 0.68, backZ - seatD / 2]}
            size={[0.44, h * 0.68, seatD]}
            color={c}
          />
        </group>
      );
    }

    // ---- COUNTERS & KITCHEN / BATH ----
    case 'counter_straight':
    case 'counter_island': {
      const topOverhang = item.kind === 'counter_island' ? 0.35 : 0.12;
      return (
        <group>
          <PartBox pos={[0, (h - 0.18) / 2, 0]} size={[w - 0.1, h - 0.18, d - topOverhang]} color={c} selected={selected} />
          <PartBox pos={[0, h - 0.09, topOverhang * 0.3]} size={[w + 0.08, 0.18, d + 0.08]} color={ac} selected={selected} />
        </group>
      );
    }

    case 'counter_sink':
      return (
        <group>
          <PartBox pos={[0, (h - 0.18) / 2, 0]} size={[w - 0.1, h - 0.18, d - 0.1]} color={c} selected={selected} />
          <PartBox pos={[0, h - 0.09, 0]} size={[w + 0.08, 0.18, d + 0.08]} color={ac} selected={selected} />
          <PartBox pos={[0, h + 0.01, 0.05]} size={[Math.min(2.1, w * 0.55), 0.08, d * 0.6]} color="#e2e8f0" />
          <PartBox pos={[0, h + 0.35, -d * 0.28]} size={[0.14, 0.7, 0.14]} color="#64748b" />
        </group>
      );

    case 'counter_stove':
      return (
        <group>
          <PartBox pos={[0, (h - 0.18) / 2, 0]} size={[w - 0.1, h - 0.18, d - 0.1]} color={c} selected={selected} />
          <PartBox pos={[0, h - 0.09, 0]} size={[w + 0.08, 0.18, d + 0.08]} color="#d29562" selected={selected} />
          <PartBox pos={[0, h + 0.02, 0]} size={[Math.min(2.5, w * 0.75), 0.08, d * 0.68]} color={ac} />
        </group>
      );

    case 'fridge': {
      const effH = resolveWallBackedCutawayHeight(
        item,
        allItems,
        dollhouse,
        editMode,
        fullWallsInEdit,
        selected,
        l3FrontZ
      );
      return (
        <group>
          <PartBox pos={[0, effH * 0.32, 0]} size={[w, effH * 0.62, d]} color={c} selected={selected} />
          <PartBox pos={[0, effH * 0.82, 0]} size={[w, effH * 0.34, d]} color={c} selected={selected} />
        </group>
      );
    }

    case 'bathtub': {
      if (item.id.includes('soaking')) {
        // Sculpted Freestanding Oval Spa Soaking Tub (with warm teak bath caddy & floor-mounted brushed-brass filler!)
        const rx = w * 0.48;
        const rz = d * 0.47;
        return (
          <group>
            {/* Outer sculpted porcelain oval vessel */}
            <mesh position={[0, h * 0.48, 0]} scale={[rx, 1, rz]} castShadow receiveShadow>
              <cylinderGeometry args={[1.0, 0.82, h * 0.94, 28]} />
              <meshStandardMaterial color={c} roughness={0.35} metalness={0.04} />
              <Edges threshold={26} color={selected ? SELECT_COLOR : INK} />
            </mesh>
            {/* Tranquil warm spa water surface */}
            <mesh position={[0, h * 0.86, 0]} scale={[rx * 0.88, 1, rz * 0.84]}>
              <cylinderGeometry args={[1.0, 0.95, 0.08, 26]} />
              <meshStandardMaterial color="#bce0e4" roughness={0.22} metalness={0.08} />
            </mesh>
            {/* Slatted Teak Bath Caddy Tray across center of soaking tub */}
            <PartBox
              pos={[0.18, h * 0.97, 0]}
              size={[0.68, 0.07, d * 0.94]}
              color="#b87642"
              selected={selected}
            />
            {/* Floor-mounted Brushed-Brass Gooseneck Tub Filler behind rim */}
            <PartBox pos={[-w * 0.32, h * 0.62, -d * 0.44]} size={[0.1, h * 1.24, 0.1]} color="#c99b49" />
            <PartBox pos={[-w * 0.32, h * 1.22, -d * 0.32]} size={[0.1, 0.09, 0.34]} color="#c99b49" />
          </group>
        );
      }
      return (
        <group>
          <PartBox pos={[0, h / 2, 0]} size={[w, h, d]} color={c} selected={selected} />
          <PartBox pos={[0, h + 0.01, 0]} size={[w - 0.45, 0.06, d - 0.45]} color="#cfe5e8" />
        </group>
      );
    }

    case 'vanity_sink': {
      const isDouble = w >= 3.8;
      return (
        <group>
          {/* Floating walnut spa vanity cabinet */}
          <PartBox
            pos={[0, isDouble ? h * 0.54 : h * 0.45, 0]}
            size={[w, isDouble ? h * 0.68 : h * 0.9, d]}
            color={c}
            selected={selected}
          />
          <PartBox
            pos={[0, h * 0.93, 0]}
            size={[w + 0.08, h * 0.1, d + 0.08]}
            color={ac}
            selected={selected}
          />
          {isDouble ? (
            <>
              {[-w * 0.25, w * 0.25].map((sx, idx) => (
                <group key={idx} position={[sx, h * 0.99, 0.04]}>
                  <PartBox pos={[0, 0.03, 0]} size={[w * 0.32, 0.07, d * 0.56]} color="#e3eef0" />
                  <PartBox pos={[0, 0.22, -d * 0.3]} size={[0.08, 0.36, 0.08]} color="#c99b49" />
                  <PartBox pos={[0, 0.38, -d * 0.18]} size={[0.08, 0.07, 0.28]} color="#c99b49" />
                </group>
              ))}
            </>
          ) : (
            <PartBox pos={[0, h * 0.99, 0.04]} size={[w * 0.55, 0.06, d * 0.55]} color="#e3eef0" />
          )}
        </group>
      );
    }

    case 'toilet':
      return (
        <group>
          <PartBox pos={[0, h * 0.32, 0.25]} size={[w * 0.85, h * 0.62, d * 0.68]} color={c} selected={selected} />
          <PartBox pos={[0, h * 0.65, -d * 0.28]} size={[w * 0.9, h * 0.7, d * 0.34]} color={c} selected={selected} />
        </group>
      );

    // ---- FLOOR-TO-CEILING FURNITURE & PRIVACY DIVIDERS ----
    case 'wardrobe_tall':
    case 'pantry_tall': {
      const effH = resolveWallBackedCutawayHeight(
        item,
        allItems,
        dollhouse,
        editMode,
        fullWallsInEdit,
        selected,
        l3FrontZ
      );
      const hasCenterMirror = item.kind === 'wardrobe_tall' && item.accentColor === '#cfe4ef';
      const isSlattedOak = item.kind === 'wardrobe_tall' && item.accentColor === '#b58958';
      if (isSlattedOak) {
        const slats = Math.max(10, Math.round(w * 2.4));
        return (
          <group>
            {/* Warm oak outer frame & recessed interior shadow backing */}
            <PartBox pos={[0, effH / 2, -d * 0.14]} size={[w - 0.14, effH - 0.2, d * 0.7]} color="#594637" />
            <PartBox pos={[-w / 2 + 0.1, effH / 2, 0]} size={[0.2, effH, d]} color={c} selected={selected} />
            <PartBox pos={[w / 2 - 0.1, effH / 2, 0]} size={[0.2, effH, d]} color={c} selected={selected} />
            <PartBox pos={[0, effH / 2, 0]} size={[0.16, effH, d * 0.96]} color={c} />
            <PartBox pos={[0, effH - 0.1, 0]} size={[w, 0.2, d]} color={c} selected={selected} />
            <PartBox pos={[0, 0.28, 0]} size={[w, 0.22, d]} color={c} />
            <PartBox pos={[0, effH * 0.34, d / 2 - 0.04]} size={[w - 0.24, 0.14, 0.1]} color={c} />
            {/* Signature vertical slatted oak sliding doors on +Z front */}
            {Array.from({ length: slats }).map((_, i) => {
              const sx = -w / 2 + 0.28 + (i / Math.max(1, slats - 1)) * (w - 0.56);
              return (
                <PartBox
                  key={i}
                  pos={[sx, effH / 2 + 0.1, d / 2 - 0.03]}
                  size={[0.11, effH - 0.56, 0.07]}
                  color={i % 2 === 0 ? c : ac}
                />
              );
            })}
          </group>
        );
      }
      if (hasCenterMirror) {
        const panelW = w / 3;
        return (
          <group>
            <PartBox pos={[0, effH / 2, 0]} size={[w, effH, d]} color={c} selected={selected} />
            {/* Left & Right white shaker doors + central full-length mirror door */}
            <PartBox pos={[-panelW, effH / 2, d / 2 + 0.025]} size={[panelW - 0.1, effH - 0.2, 0.05]} color={c} />
            <mesh position={[0, effH / 2, d / 2 + 0.03]}>
              <boxGeometry args={[panelW - 0.08, effH - 0.22, 0.05]} />
              <meshStandardMaterial color="#cfe4ef" roughness={0.14} metalness={0.58} />
              <Edges threshold={20} color={selected ? SELECT_COLOR : INK} />
            </mesh>
            <PartBox pos={[panelW, effH / 2, d / 2 + 0.025]} size={[panelW - 0.1, effH - 0.2, 0.05]} color={c} />
          </group>
        );
      }
      const handleLen = Math.min(1.85, effH * 0.34);
      return (
        <group>
          <PartBox pos={[0, effH / 2, 0]} size={[w, effH, d]} color={c} selected={selected} />
          <PartBox pos={[-0.18, effH * 0.5, d / 2 + 0.04]} size={[0.08, handleLen, 0.08]} color={ac} />
          <PartBox pos={[0.18, effH * 0.5, d / 2 + 0.04]} size={[0.08, handleLen, 0.08]} color={ac} />
        </group>
      );
    }

    case 'bookshelf_tall': {
      const effH = resolveWallBackedCutawayHeight(
        item,
        allItems,
        dollhouse,
        editMode,
        fullWallsInEdit,
        selected,
        l3FrontZ
      );
      const shelves = Math.max(2, Math.round(effH / 1.45));
      const bookH = Math.min(0.78, (effH / shelves) * 0.58);
      return (
        <group>
          <PartBox pos={[-w / 2 + 0.1, effH / 2, 0]} size={[0.2, effH, d]} color={c} selected={selected} />
          <PartBox pos={[w / 2 - 0.1, effH / 2, 0]} size={[0.2, effH, d]} color={c} selected={selected} />
          <PartBox pos={[0, effH / 2, -d / 2 + 0.06]} size={[w, effH, 0.12]} color={c} />
          {Array.from({ length: shelves + 1 }).map((_, idx) => {
            const sy = (idx / shelves) * (effH - 0.2) + 0.1;
            return (
              <group key={idx}>
                <PartBox pos={[0, sy, 0]} size={[w - 0.15, 0.14, d]} color={c} />
                {idx < shelves && idx % 2 === 0 && (
                  <PartBox
                    pos={[-w * 0.18, sy + 0.07 + bookH / 2, 0.05]}
                    size={[w * 0.35, bookH, d * 0.65]}
                    color={ac}
                  />
                )}
              </group>
            );
          })}
        </group>
      );
    }

    case 'divider_slat': {
      const count = Math.max(3, Math.floor(w / 0.45));
      return (
        <group>
          <PartBox pos={[0, 0.1, 0]} size={[w, 0.2, d]} color={c} selected={selected} />
          <PartBox pos={[0, h - 0.1, 0]} size={[w, 0.2, d]} color={c} selected={selected} />
          {Array.from({ length: count }).map((_, i) => {
            const sx = -w / 2 + 0.15 + (i / Math.max(1, count - 1)) * (w - 0.3);
            return (
              <PartBox
                key={i}
                pos={[sx, h / 2, 0]}
                size={[0.14, h - 0.2, d]}
                color={c}
                selected={selected}
              />
            );
          })}
        </group>
      );
    }

    case 'divider_cubby': {
      const cols = Math.max(2, Math.round(w / 1.5));
      const rows = Math.max(2, Math.round(h / 1.5));
      return (
        <group>
          {Array.from({ length: cols + 1 }).map((_, i) => (
            <PartBox
              key={`c-${i}`}
              pos={[-w / 2 + (i / cols) * w, h / 2, 0]}
              size={[0.14, h, d]}
              color={c}
              selected={selected}
            />
          ))}
          {Array.from({ length: rows + 1 }).map((_, j) => (
            <PartBox
              key={`r-${j}`}
              pos={[0, (j / rows) * h, 0]}
              size={[w, 0.14, d]}
              color={c}
              selected={selected}
            />
          ))}
        </group>
      );
    }

    case 'divider_screen':
      return (
        <group>
          <PartBox pos={[0, h / 2, 0]} size={[w, h - 0.15, d]} color={c} selected={selected} />
          <PartBox pos={[0, h - 0.08, 0]} size={[w + 0.08, 0.16, d + 0.12]} color={ac} />
        </group>
      );

    case 'divider_curtain': {
      const pleats = Math.max(4, Math.floor(w / 0.55));
      return (
        <group>
          <PartBox pos={[0, h - 0.06, 0]} size={[w, 0.12, 0.14]} color="#3a302a" />
          {Array.from({ length: pleats }).map((_, i) => {
            const px = -w / 2 + 0.2 + (i / Math.max(1, pleats - 1)) * (w - 0.4);
            return (
              <PartBox
                key={i}
                pos={[px, (h - 0.15) / 2, (i % 2 === 0 ? 1 : -1) * 0.05]}
                size={[(w / pleats) * 0.92, h - 0.15, d]}
                color={c}
                opacity={0.92}
                selected={selected}
              />
            );
          })}
        </group>
      );
    }

    case 'sofa_straight':
    case 'armchair':
      return (
        <group>
          <PartBox pos={[0, h * 0.28, 0]} size={[w, h * 0.5, d]} color={c} selected={selected} />
          <PartBox pos={[0, h * 0.68, -d * 0.36]} size={[w, h * 0.64, d * 0.26]} color={c} selected={selected} />
          <PartBox pos={[-w * 0.43, h * 0.48, 0]} size={[w * 0.14, h * 0.5, d]} color={c} />
          <PartBox pos={[w * 0.43, h * 0.48, 0]} size={[w * 0.14, h * 0.5, d]} color={c} />
        </group>
      );

    case 'tv_console': {
      if (item.roomId === 'bedroom') {
        const shelfH = 2.55;
        const bays = 3;
        return (
          <group>
            {/* White metal open 3-bay shelving frame + light-oak shelves */}
            {Array.from({ length: bays + 1 }).map((_, i) => {
              const px = -w / 2 + (i / bays) * w;
              return (
                <group key={i}>
                  <PartBox pos={[px, shelfH / 2, -d / 2 + 0.06]} size={[0.1, shelfH, 0.1]} color="#f6f4ef" selected={selected} />
                  <PartBox pos={[px, shelfH / 2, d / 2 - 0.06]} size={[0.1, shelfH, 0.1]} color="#f6f4ef" selected={selected} />
                </group>
              );
            })}
            {[0.24, 1.38, shelfH - 0.06].map((sy, idx) => (
              <PartBox key={idx} pos={[0, sy, 0]} size={[w - 0.06, 0.12, d - 0.06]} color={c} selected={selected} />
            ))}
            {/* Sleek wall-mounted flat-screen TV centered above the oak shelves */}
            <PartBox
              pos={[0, shelfH + 1.45, -d / 2 + 0.16]}
              size={[Math.min(4.6, w * 0.54), 2.5, 0.16]}
              color={ac}
              selected={selected}
            />
          </group>
        );
      }
      return (
        <group>
          <PartBox pos={[0, h * 0.2, 0]} size={[w, h * 0.38, d]} color={c} selected={selected} />
          <AnimatedTvCinemaScreen w={w} h={h} d={d} active={tvPlaying} baseColor={ac} />
        </group>
      );
    }

    case 'dining_table':
    case 'coffee_table':
      return (
        <group>
          <PartBox pos={[0, h - 0.12, 0]} size={[w, 0.22, d]} color={c} selected={selected} />
          <PartBox pos={[0, (h - 0.22) / 2, 0]} size={[w * 0.45, h - 0.22, d * 0.55]} color={c} />
        </group>
      );

    case 'bed_queen':
      if (item.id === 'bed-queen-main') {
        return (
          <group>
            {/* Warm walnut platform base */}
            <PartBox pos={[0, h * 0.24, 0]} size={[w, h * 0.44, d]} color={ac} selected={selected} />
            {/* Crisp white mattress & sheet */}
            <PartBox pos={[0, h * 0.52, 0.12]} size={[w * 0.92, h * 0.22, d * 0.88]} color="#f8f5ee" selected={selected} />
            {/* Decluttered folded sage & forest-green throws across foot of bed */}
            <PartBox pos={[0, h * 0.64, d * 0.16]} size={[w * 0.93, 0.14, d * 0.52]} color={c} />
            <PartBox pos={[w * 0.18, h * 0.67, d * 0.32]} size={[w * 0.54, 0.14, d * 0.22]} color="#253f32" />
            {/* Light oatmeal upholstered headboard */}
            <PartBox pos={[0, h * 0.66, -d * 0.46]} size={[w * 0.98, h * 0.92, 0.34]} color="#e4dccd" />
            {/* White pillows + terracotta accent pillow */}
            <PartBox pos={[-w * 0.24, h * 0.72, -d * 0.28]} size={[w * 0.36, 0.3, 1.05]} color="#d46b3e" />
            <PartBox pos={[w * 0.22, h * 0.72, -d * 0.28]} size={[w * 0.38, 0.3, 1.05]} color="#fff9ee" />
          </group>
        );
      }
      return (
        <group>
          <PartBox pos={[0, h * 0.28, 0]} size={[w, h * 0.48, d]} color={ac} selected={selected} />
          <PartBox pos={[0, h * 0.55, 0.25]} size={[w * 0.92, h * 0.18, d * 0.84]} color={c} selected={selected} />
          <PartBox pos={[0, h * 0.65, -d * 0.46]} size={[w, h * 0.95, 0.35]} color={ac} />
          <PartBox pos={[-w * 0.24, h * 0.68, -d * 0.28]} size={[w * 0.34, 0.28, 1.1]} color="#fff9ee" />
          <PartBox pos={[w * 0.24, h * 0.68, -d * 0.28]} size={[w * 0.34, 0.28, 1.1]} color="#fff9ee" />
        </group>
      );

    case 'desk': {
      const isLaptopDesk = item.accentColor === '#c9d1d9';
      return (
        <group>
          {/* Warm wood desktop on white Alex-style drawer pedestals */}
          <PartBox pos={[0, 1.38, 0]} size={[w, 0.18, d]} color={c} selected={selected} />
          <PartBox pos={[-w * 0.36, 0.65, 0]} size={[Math.min(1.15, w * 0.24), 1.3, d * 0.88]} color="#f4f2ec" />
          <PartBox pos={[w * 0.36, 0.65, 0]} size={[Math.min(1.15, w * 0.24), 1.3, d * 0.88]} color="#f4f2ec" />
          {isLaptopDesk ? (
            <group position={[0.15, 1.48, 0.08]}>
              <PartBox pos={[0, 0.03, 0.12]} size={[1.15, 0.05, 0.82]} color="#cfd5dc" />
              <group position={[0, 0.05, -0.26]} rotation={[-0.28, 0, 0]}>
                <PartBox pos={[0, 0.38, 0]} size={[1.15, 0.76, 0.05]} color="#dce2e8" />
              </group>
            </group>
          ) : (
            <>
              <PartBox pos={[0, 1.56, -d * 0.24]} size={[Math.min(3.4, w * 0.68), 0.18, 0.52]} color="#4a3728" />
              <PartBox
                pos={[0, 2.32, -d * 0.24]}
                size={[Math.min(3.5, w * 0.72), 1.25, 0.16]}
                color={ac}
                emissive="#8ecae6"
                emissiveIntensity={0.22}
              />
            </>
          )}
        </group>
      );
    }

    case 'office_chair':
    case 'chair':
      return (
        <group>
          <PartBox pos={[0, h * 0.38, 0]} size={[w * 0.85, 0.24, d * 0.85]} color={c} selected={selected} />
          <PartBox pos={[0, h * 0.72, -d * 0.34]} size={[w * 0.82, h * 0.52, 0.24]} color={c} />
          <PartBox pos={[0, h * 0.18, 0]} size={[w * 0.3, h * 0.36, d * 0.3]} color="#3a302a" />
        </group>
      );

    case 'dog_bed':
      return (
        <group>
          <mesh position={[0, 0.4, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[w * 0.42, 0.42, 12, 22]} />
            <meshStandardMaterial color={c} roughness={0.95} />
            <Edges threshold={26} color={INK} />
          </mesh>
          <mesh position={[0, 0.22, 0]}>
            <cylinderGeometry args={[w * 0.4, w * 0.4, 0.3, 18]} />
            <meshStandardMaterial color="#f5dfb8" roughness={0.95} />
          </mesh>
        </group>
      );

    case 'planter_tall':
      return (
        <group>
          <PartBox pos={[0, 0.7, 0]} size={[w * 0.7, 1.4, d * 0.7]} color={ac} selected={selected} />
          <mesh position={[0, h * 0.68, 0]} castShadow>
            <dodecahedronGeometry args={[w * 0.62, 1]} />
            <meshStandardMaterial color={c} roughness={0.9} />
            <Edges threshold={28} color={INK} />
          </mesh>
        </group>
      );

    // ---- BACKYARD & OUTDOOR PATIO FURNITURE ----
    case 'hot_tub': {
      const tubH = Math.max(1.8, h - 0.34);
      return (
        <group>
          {/* Cedar wood cabinet body + vertical slat battens */}
          <PartBox pos={[0, tubH / 2, 0]} size={[w, tubH, d]} color={c} selected={selected} />
          <PartBox pos={[0, 0.22, 0]} size={[w + 0.14, 0.44, d + 0.14]} color="#6f482b" />
          <PartBox pos={[0, tubH - 0.15, 0]} size={[w + 0.12, 0.26, d + 0.12]} color="#7d5233" />
          {/* Two-piece folded terracotta-brown insulated spa cover */}
          <PartBox
            pos={[0, tubH + 0.16, -d * 0.25]}
            size={[w + 0.22, 0.3, d * 0.49]}
            color={ac}
            selected={selected}
          />
          <PartBox
            pos={[0, tubH + 0.16, d * 0.25]}
            size={[w + 0.22, 0.3, d * 0.49]}
            color={ac}
            selected={selected}
          />
          <PartBox pos={[0, tubH + 0.33, 0]} size={[w + 0.24, 0.1, 0.22]} color="#9e4d2c" />
          {/* Two-step cedar access stairs on patio-facing (+Z) side */}
          <PartBox pos={[0, 0.38, d / 2 + 0.55]} size={[w * 0.46, 0.76, 1.0]} color={c} />
          <PartBox pos={[0, 0.19, d / 2 + 1.35]} size={[w * 0.46, 0.38, 0.85]} color={c} />
          {!editMode && <AnimatedHotTubSteam w={w} d={d} tubH={tubH} />}
        </group>
      );
    }

    case 'firepit_solo': {
      const rad = Math.min(w, d) * 0.48;
      return (
        <group>
          {/* Base stand ring */}
          <mesh position={[0, 0.1, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[rad * 0.88, rad * 0.94, 0.2, 24]} />
            <meshStandardMaterial color="#3c4248" roughness={0.6} metalness={0.4} />
            <Edges threshold={20} color={selected ? SELECT_COLOR : INK} />
          </mesh>
          {/* Brushed stainless Solo Stove cylinder */}
          <mesh position={[0, h * 0.52, 0]} castShadow receiveShadow>
            <cylinderGeometry args={[rad, rad * 0.96, h * 0.82, 26]} />
            <meshStandardMaterial color={c} roughness={0.42} metalness={0.55} />
            <Edges threshold={22} color={selected ? SELECT_COLOR : INK} />
          </mesh>
          {/* Top inward vent ring */}
          <mesh position={[0, h * 0.94, 0]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[rad * 0.86, rad * 0.14, 10, 24]} />
            <meshStandardMaterial color="#e2e8ee" roughness={0.35} metalness={0.6} />
          </mesh>
          {/* Glowing ember bed + split logs + Storybook flame */}
          <mesh position={[0, h * 0.78, 0]}>
            <cylinderGeometry args={[rad * 0.76, rad * 0.76, 0.16, 20]} />
            <meshStandardMaterial color="#3b1d12" emissive="#d94e14" emissiveIntensity={0.9} />
          </mesh>
          <PartBox
            pos={[-0.12, h * 0.94, 0.05]}
            size={[rad * 1.15, 0.24, 0.28]}
            color="#7d4e2d"
            rotation={[0.12, 0.5, 0.18]}
          />
          <PartBox
            pos={[0.14, h * 0.98, -0.06]}
            size={[rad * 1.05, 0.22, 0.26]}
            color="#94603b"
            rotation={[-0.1, -0.65, -0.15]}
          />
          <AnimatedSoloFirepitFlames rad={rad} h={h} accentColor={ac} />
        </group>
      );
    }

    case 'outdoor_sofa': {
      // Low modern teak platform frame with slatted backrest (-Z local) & thick cream cushions
      return (
        <group>
          {/* Low teak platform & angled ski legs */}
          <PartBox pos={[0, 0.52, 0.05]} size={[w, 0.24, d * 0.92]} color={c} selected={selected} />
          <PartBox
            pos={[-w * 0.44, 0.28, 0.05]}
            size={[0.26, 0.54, d * 0.86]}
            color={c}
            selected={selected}
          />
          <PartBox
            pos={[w * 0.44, 0.28, 0.05]}
            size={[0.26, 0.54, d * 0.86]}
            color={c}
            selected={selected}
          />
          <PartBox pos={[0, 0.26, 0.05]} size={[0.24, 0.48, d * 0.78]} color={c} />
          {/* Slatted teak wood backrest */}
          <PartBox pos={[-w * 0.45, h * 0.56, -d * 0.41]} size={[0.24, h * 0.82, 0.22]} color={c} />
          <PartBox pos={[w * 0.45, h * 0.56, -d * 0.41]} size={[0.24, h * 0.82, 0.22]} color={c} />
          {[0.95, 1.32, 1.68, 2.04].map((sy, idx) => (
            <PartBox key={idx} pos={[0, sy, -d * 0.42]} size={[w - 0.12, 0.2, 0.16]} color={c} />
          ))}
          {/* Thick plush cream bench seat cushion */}
          <PartBox
            pos={[0, 0.9, 0.14]}
            size={[w - 0.18, 0.54, d * 0.78]}
            color={ac}
            selected={selected}
          />
          {/* Twin plush cream back cushions */}
          <PartBox
            pos={[-w * 0.24, 1.68, -d * 0.22]}
            size={[w * 0.46, 1.12, 0.56]}
            color={ac}
            rotation={[-0.14, 0, 0]}
            selected={selected}
          />
          <PartBox
            pos={[w * 0.24, 1.68, -d * 0.22]}
            size={[w * 0.46, 1.12, 0.56]}
            color={ac}
            rotation={[-0.14, 0, 0]}
            selected={selected}
          />
        </group>
      );
    }

    case 'outdoor_loveseat': {
      // Armless low-slung angled A-frame teak lounge loveseat / chair from Images 1, 3 & 4
      return (
        <group>
          {/* Wedge-angled teak side sleds + platform */}
          <PartBox pos={[0, 0.5, 0.06]} size={[w, 0.24, d * 0.9]} color={c} selected={selected} />
          <PartBox
            pos={[-w * 0.43, 0.28, 0.05]}
            size={[0.3, 0.52, d * 0.86]}
            color={c}
            rotation={[0.08, 0, 0]}
          />
          <PartBox
            pos={[w * 0.43, 0.28, 0.05]}
            size={[0.3, 0.52, d * 0.86]}
            color={c}
            rotation={[0.08, 0, 0]}
          />
          {/* Reclined teak back support */}
          <PartBox
            pos={[0, 1.38, -d * 0.36]}
            size={[w - 0.1, 1.45, 0.2]}
            color={c}
            rotation={[-0.22, 0, 0]}
          />
          {/* Thick cream seat & back cushions */}
          <PartBox
            pos={[0, 0.88, 0.15]}
            size={[w - 0.1, 0.54, d * 0.78]}
            color={ac}
            selected={selected}
          />
          <PartBox
            pos={[0, 1.66, -d * 0.2]}
            size={[w - 0.12, 1.15, 0.56]}
            color={ac}
            rotation={[-0.2, 0, 0]}
            selected={selected}
          />
        </group>
      );
    }

    case 'snowpeak_table': {
      // Snow Peak teak slat table + matching wood bench + potted rosemary/lavender in gravel corner
      const tableD = d * 0.62;
      const tableZ = -d * 0.16;
      const benchZ = d * 0.34;
      return (
        <group>
          {/* Teak slatted tabletop */}
          <PartBox
            pos={[0, h - 0.1, tableZ]}
            size={[w, 0.18, tableD]}
            color={c}
            selected={selected}
          />
          {/* Slender Snow Peak dark metal frame & 4 legs */}
          {[
            [-w * 0.44, tableZ - tableD * 0.4],
            [w * 0.44, tableZ - tableD * 0.4],
            [-w * 0.44, tableZ + tableD * 0.4],
            [w * 0.44, tableZ + tableD * 0.4],
          ].map(([lx, lz], idx) => (
            <PartBox key={idx} pos={[lx, (h - 0.18) / 2, lz]} size={[0.14, h - 0.18, 0.14]} color={ac} />
          ))}
          {/* Matching low wood bench along front (+Z) side */}
          <PartBox
            pos={[0, 1.42, benchZ]}
            size={[w * 0.78, 0.16, d * 0.28]}
            color="#c98e5b"
            selected={selected}
          />
          <PartBox pos={[-w * 0.34, 0.7, benchZ]} size={[0.16, 1.36, d * 0.24]} color="#b87d4e" />
          <PartBox pos={[w * 0.34, 0.7, benchZ]} size={[0.16, 1.36, d * 0.24]} color="#b87d4e" />
          {/* Two little herb planters on top (Image 1!) */}
          <PartBox pos={[-w * 0.18, h + 0.22, tableZ - 0.1]} size={[0.62, 0.44, 0.62]} color="#c96b43" />
          <mesh position={[-w * 0.18, h + 0.72, tableZ - 0.1]} castShadow>
            <dodecahedronGeometry args={[0.52, 1]} />
            <meshStandardMaterial color="#7da288" roughness={0.9} />
            <Edges threshold={28} color={INK} />
          </mesh>
          <PartBox pos={[w * 0.2, h + 0.2, tableZ + 0.12]} size={[0.55, 0.4, 0.55]} color="#4d6863" />
          <mesh position={[w * 0.2, h + 0.66, tableZ + 0.12]} castShadow>
            <dodecahedronGeometry args={[0.48, 1]} />
            <meshStandardMaterial color="#87ae73" roughness={0.9} />
            <Edges threshold={28} color={INK} />
          </mesh>
        </group>
      );
    }

    case 'egg_chair': {
      // Woven rattan papasan / bowl chair with tufted cream cushions (Image 2!)
      const rad = Math.min(w, d) * 0.48;
      return (
        <group>
          {/* Splayed dark metal legs */}
          {[
            [-rad * 0.52, -rad * 0.45],
            [rad * 0.52, -rad * 0.45],
            [-rad * 0.52, rad * 0.45],
            [rad * 0.52, rad * 0.45],
          ].map(([lx, lz], idx) => (
            <PartBox key={idx} pos={[lx, 0.45, lz]} size={[0.14, 0.9, 0.14]} color="#3a302a" />
          ))}
          {/* Outer woven rattan bowl shell tilted toward +Z */}
          <group position={[0, h * 0.56, 0]} rotation={[0.78, 0, 0]}>
            <mesh castShadow receiveShadow>
              <sphereGeometry args={[rad, 16, 12, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55]} />
              <meshStandardMaterial color={c} roughness={0.92} side={THREE.DoubleSide} />
              <Edges threshold={24} color={selected ? SELECT_COLOR : INK} />
            </mesh>
            <mesh position={[0, -0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[rad * 0.99, 0.11, 10, 24]} />
              <meshStandardMaterial color="#6e5742" roughness={0.9} />
            </mesh>
          </group>
          {/* Plush cream cushions nested inside bowl */}
          <mesh position={[0, h * 0.44, 0.18]} scale={[1.0, 0.42, 0.95]} castShadow>
            <sphereGeometry args={[rad * 0.76, 14, 12]} />
            <meshStandardMaterial color={ac} roughness={0.92} />
            <Edges threshold={30} color={INK} />
          </mesh>
          <PartBox
            pos={[0, h * 0.62, -0.22]}
            size={[rad * 1.05, rad * 0.85, 0.45]}
            color={ac}
            rotation={[-0.25, 0, 0]}
          />
        </group>
      );
    }

    case 'bbq_grill':
      return (
        <group>
          {/* Lower stainless/charcoal cabinet cart */}
          <PartBox pos={[0, h * 0.34, 0]} size={[w * 0.58, h * 0.64, d * 0.88]} color="#4a5058" selected={selected} />
          {/* Left & right stainless side prep shelves */}
          <PartBox pos={[-w * 0.39, h * 0.62, 0]} size={[w * 0.22, 0.16, d * 0.84]} color={ac} />
          <PartBox pos={[w * 0.39, h * 0.62, 0]} size={[w * 0.22, 0.16, d * 0.84]} color={ac} />
          {/* Stainless control fascia */}
          <PartBox pos={[0, h * 0.63, d * 0.44]} size={[w * 0.58, 0.34, 0.12]} color={ac} />
          {/* Black Weber roasting hood */}
          <PartBox pos={[0, h * 0.83, -0.04]} size={[w * 0.56, h * 0.32, d * 0.82]} color={c} selected={selected} />
          <PartBox pos={[0, h * 0.84, d * 0.46]} size={[w * 0.42, 0.08, 0.14]} color={ac} />
        </group>
      );

    case 'rug': {
      // Float the rug just above the room floor pad (top at y=0.08) so the two surfaces
      // are never coplanar — coplanar faces z-fight and make the rug flicker.
      const rugT = Math.min(0.04, Math.max(0.02, h * 0.5));
      return (
        <PartBox pos={[0, 0.095 + rugT / 2, 0]} size={[w, rugT, d]} color={c} selected={selected} />
      );
    }

    case 'robot_dock': {
      // Roborock auto-empty dock: tall tower at the back (local -Z, against the wall), ramp toward +Z.
      const towerD = d * 0.42;
      const towerZ = -d / 2 + towerD / 2;
      const rampD = d - towerD;
      const restZ = robotRestOffsetZ(d);
      const slot = slotForDock(allItems, item.id);
      const ghostRing: [number, number, number][] = [];
      for (let i = 0; i <= 28; i++) {
        const a = (i / 28) * Math.PI * 2;
        ghostRing.push([Math.cos(a) * ROBOT_RADIUS, 0.06, restZ + Math.sin(a) * ROBOT_RADIUS]);
      }
      return (
        <group>
          <PartBox pos={[0, h / 2, towerZ]} size={[w, h, towerD]} color={c} selected={selected} />
          <PartBox pos={[0, h + 0.03, towerZ]} size={[w * 0.86, 0.06, towerD * 0.8]} color="#3d434b" />
          <PartBox pos={[0, h * 0.62, towerZ + towerD / 2 + 0.01]} size={[w * 0.5, 0.06, 0.02]} color="#9ad7ff" emissive="#5ab8f5" emissiveIntensity={0.7} />
          <PartBox pos={[0, 0.03, -d / 2 + towerD + rampD / 2]} size={[w * 0.92, 0.06, rampD]} color="#3a3f46" selected={selected} />
          {editMode && (
            <>
              <Line points={ghostRing} color={selected ? SELECT_COLOR : '#6e5d4f'} lineWidth={1.4} dashed dashSize={0.18} gapSize={0.12} />
              <Html position={[0, h + 0.55, towerZ]} center zIndexRange={[6, 0]} style={{ pointerEvents: 'none' }}>
                <div className="px-1.5 py-0.5 rounded-md bg-[#2b221c] text-[#fffdf7] text-[10px] font-mono-tech whitespace-nowrap">
                  {slot ? ROBOT_VAC_LABELS[slot] : 'Spare dock'}
                </div>
              </Html>
            </>
          )}
        </group>
      );
    }

    case 'spiral_staircase':
      return (
        <SpiralStaircaseMesh
          w={w}
          h={h}
          d={d}
          treadColor={c}
          railColor={item.accentColor || '#353b42'}
          flipped={Boolean(item.flipped)}
          editMode={editMode}
          selected={selected}
        />
      );

    case 'side_table': {
      if (item.id === 'bed-lamp-table') {
        const rad = Math.min(w, d) * 0.48;
        return (
          <group>
            <mesh position={[0, h - 0.08, 0]} castShadow receiveShadow>
              <cylinderGeometry args={[rad, rad, 0.14, 22]} />
              <meshStandardMaterial color={c} roughness={0.78} />
              <Edges threshold={20} color={selected ? SELECT_COLOR : INK} />
            </mesh>
            {[0, 120, 240].map((deg) => {
              const a = (deg * Math.PI) / 180;
              return (
                <PartBox
                  key={deg}
                  pos={[Math.cos(a) * rad * 0.55, (h - 0.14) / 2, Math.sin(a) * rad * 0.55]}
                  size={[0.12, h - 0.14, 0.12]}
                  color="#2f241d"
                />
              );
            })}
          </group>
        );
      }
      if (item.id === 'bed-dresser' || item.id.includes('dresser')) {
        return (
          <group>
            <PartBox pos={[0, h / 2, 0]} size={[w, h, d]} color={c} selected={selected} />
            {/* 2x3 mid-century walnut drawer fronts on +Z side */}
            {[-w * 0.24, w * 0.24].map((dx, ci) =>
              [0.24, 0.52, 0.79].map((ry, ri) => (
                <PartBox
                  key={`${ci}-${ri}`}
                  pos={[dx, h * ry, d / 2 + 0.03]}
                  size={[w * 0.44, h * 0.22, 0.06]}
                  color="#ad6636"
                />
              ))
            )}
          </group>
        );
      }
      return <PartBox pos={[0, h / 2, 0]} size={[w, h, d]} color={c} selected={selected} />;
    }

    case 'daybed': {
      return (
        <group>
          {/* Warm oak twin platform & corner posts */}
          <PartBox pos={[0, h * 0.24, 0]} size={[w, h * 0.42, d]} color={ac} selected={selected} />
          {/* Headboard (-Z) & back rail (-X) */}
          <PartBox pos={[0, h * 0.62, -d * 0.46]} size={[w, h * 0.88, 0.22]} color={ac} />
          {/* Crisp cream mattress + colored throw & plump pillows */}
          <PartBox pos={[0, h * 0.52, 0.08]} size={[w * 0.92, h * 0.22, d * 0.88]} color="#f8f5ee" selected={selected} />
          <PartBox pos={[0, h * 0.64, d * 0.16]} size={[w * 0.93, 0.13, d * 0.5]} color={c} />
          <PartBox pos={[0, h * 0.72, -d * 0.3]} size={[w * 0.68, 0.28, 0.95]} color="#fff9ee" />
        </group>
      );
    }

    case 'barstool': {
      const seatH = h * 0.14;
      const legH = h - seatH;
      return (
        <group>
          {/* Upholstered cream/oak saddle seat */}
          <PartBox
            pos={[0, h - seatH / 2, 0]}
            size={[w * 0.88, seatH, d * 0.82]}
            color={item.accentColor || '#f6efe0'}
            selected={selected}
          />
          <PartBox
            pos={[0, h - seatH - 0.06, 0]}
            size={[w * 0.84, 0.12, d * 0.78]}
            color={c}
            selected={selected}
          />
          {/* 4 tapered oak legs + matte-black footrest stretcher */}
          {[
            [-w * 0.34, -d * 0.3],
            [w * 0.34, -d * 0.3],
            [-w * 0.34, d * 0.3],
            [w * 0.34, d * 0.3],
          ].map(([lx, lz], idx) => (
            <PartBox key={idx} pos={[lx, (legH - 0.06) / 2, lz]} size={[0.11, legH - 0.06, 0.11]} color={c} />
          ))}
          <PartBox pos={[0, h * 0.32, d * 0.3]} size={[w * 0.68, 0.07, 0.07]} color="#3a302a" />
          <PartBox pos={[0, h * 0.32, -d * 0.3]} size={[w * 0.68, 0.07, 0.07]} color="#3a302a" />
        </group>
      );
    }

    case 'washer_dryer': {
      const isStackedTower = h > 3.8;
      const drumR = Math.min(w, isStackedTower ? h * 0.45 : h) * 0.32;
      const drumCenters = isStackedTower ? [h * 0.24, h * 0.74] : [h * 0.46];
      return (
        <group>
          <PartBox pos={[0, h / 2, 0]} size={[w, h, d]} color={c} selected={selected} />
          {/* Control bar fascia */}
          <PartBox
            pos={[0, isStackedTower ? h * 0.5 : h * 0.88, d / 2 + 0.025]}
            size={[w * 0.88, 0.22, 0.05]}
            color={item.accentColor || '#3a3f46'}
          />
          {/* Front-load circular glass porthole drum(s) */}
          {drumCenters.map((cy, idx) => (
            <group key={idx} position={[0, cy, d / 2 + 0.03]}>
              <mesh rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[drumR, drumR, 0.06, 20]} />
                <meshStandardMaterial color="#353b42" roughness={0.4} metalness={0.45} />
                <Edges threshold={22} color={selected ? SELECT_COLOR : INK} />
              </mesh>
              <mesh position={[0, 0, 0.035]} rotation={[Math.PI / 2, 0, 0]}>
                <cylinderGeometry args={[drumR * 0.76, drumR * 0.76, 0.02, 18]} />
                <meshStandardMaterial color="#9ab8c7" roughness={0.2} metalness={0.5} />
              </mesh>
            </group>
          ))}
        </group>
      );
    }

    case 'cabinet_upper': {
      const halfW = (w - 0.16) / 2;
      return (
        <group>
          <PartBox pos={[0, h / 2, 0]} size={[w, h, d]} color={c} selected={selected} />
          <PartBox pos={[-halfW / 2 - 0.02, h / 2, d / 2 + 0.025]} size={[halfW, h - 0.14, 0.05]} color={c} />
          <PartBox pos={[halfW / 2 + 0.02, h / 2, d / 2 + 0.025]} size={[halfW, h - 0.14, 0.05]} color={c} />
          <PartBox pos={[-0.14, h * 0.25, d / 2 + 0.06]} size={[0.06, 0.42, 0.06]} color={ac} />
          <PartBox pos={[0.14, h * 0.25, d / 2 + 0.06]} size={[0.06, 0.42, 0.06]} color={ac} />
        </group>
      );
    }

    default:
      return <PartBox pos={[0, h / 2, 0]} size={[w, h, d]} color={c} selected={selected} />;
  }
};

/** Architectural 1-foot measurement grid spanning the entire active floor in Edit Mode */
const ActiveFloorGrid: React.FC<{ floor: 1 | 2 | 3 }> = ({ floor }) => {
  const editMode = useLayoutStore((s) => s.editMode);
  const activeFloor = useLayoutStore((s) => s.activeFloor);
  const steppedL3 = useLayoutStore((s) => Boolean(s.inspoToggles?.steppedL3AndRoofDeck));

  const bounds: [number, number, number, number] =
    floor === 3
      ? [-12, 12, -29, steppedL3 ? 23.5 : 0]
      : floor === 2
      ? [-15, 15, -48, 23]
      : [-14, 15, -2, 48];

  const gridLines = useMemo(() => {
    const [x0, x1, z0, z1] = bounds;
    const lines: [[number, number, number], [number, number, number]][] = [];
    for (let x = Math.ceil(x0); x <= Math.floor(x1); x += 1) {
      lines.push([
        [x, 0.12, z0],
        [x, 0.12, z1],
      ]);
    }
    for (let z = Math.ceil(z0); z <= Math.floor(z1); z += 1) {
      lines.push([
        [x0, 0.12, z],
        [x1, 0.12, z],
      ]);
    }
    return lines;
  }, [floor]);

  if (!editMode || activeFloor !== floor) return null;
  const [x0, x1, z0, z1] = bounds;
  const label =
    floor === 3
      ? "Level 3 • Upstairs & Balcony (24' × 29')"
      : floor === 2
      ? "Level 2 • Main Floor & 30'×25' Backyard"
      : "Level 1 • Garage, Stairs & Full Driveway";

  return (
    <group>
      <Line
        points={[
          [x0, 0.15, z0],
          [x1, 0.15, z0],
          [x1, 0.15, z1],
          [x0, 0.15, z1],
          [x0, 0.15, z0],
        ]}
        color={SELECT_COLOR}
        lineWidth={2.0}
      />
      {gridLines.map((pts, idx) => (
        <Line key={idx} points={pts} color="#d9653b" lineWidth={0.6} transparent opacity={0.22} />
      ))}
      <Html position={[x0 + 0.6, 0.3, z1 + 1.0]} zIndexRange={[6, 0]} style={{ pointerEvents: 'none' }}>
        <div className="px-2 py-0.5 rounded-md bg-[#2b221c] text-[#fffdf7] text-[10px] font-mono-tech whitespace-nowrap shadow">
          {label}
        </div>
      </Html>
    </group>
  );
};

export const FloorEditableItems: React.FC<{
  floor: 1 | 2 | 3;
  floorWorldYRef: React.MutableRefObject<number>;
}> = ({ floor, floorWorldYRef }) => {
  const items = useLayoutStore((s) => s.items);
  const editMode = useLayoutStore((s) => s.editMode);
  const fullWallsInEdit = useLayoutStore((s) => s.fullWallsInEdit);
  const steppedL3 = useLayoutStore((s) => Boolean(s.inspoToggles?.steppedL3AndRoofDeck));
  const l3FrontZ = steppedL3 ? L3_EXPANDED_FRONT_Z : L3_DEFAULT_FRONT_Z;
  const selectedItemId = useLayoutStore((s) => s.selectedItemId);
  const selectItem = useLayoutStore((s) => s.selectItem);
  const updateItem = useLayoutStore((s) => s.updateItem);
  const pushUndoSnapshot = useLayoutStore((s) => s.pushUndoSnapshot);
  const setIsDragging3D = useLayoutStore((s) => s.setIsDragging3D);

  const dollhouse = useHomeStore((s) => s.dollhouse);
  const entities = useHomeStore((s) => s.entities);
  const tvPlaying =
    entities['media_player.living_room_living_room_tv']?.state === 'playing';

  const { camera, gl } = useThree();
  const dragSession = useRef<{
    id: string;
    plane: THREE.Plane;
    offsetX: number;
    offsetZ: number;
    itemY: number;
  } | null>(null);

  useEffect(() => {
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();

    const handleMove = (ev: PointerEvent) => {
      const sess = dragSession.current;
      if (!sess) return;
      const rect = gl.domElement.getBoundingClientRect();
      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      if (raycaster.ray.intersectPlane(sess.plane, hit)) {
        const step = ev.shiftKey ? 0.25 : useLayoutStore.getState().snapStep;
        const nx = snapVal(hit.x - sess.offsetX, step);
        const nz = snapVal(hit.z - sess.offsetZ, step);
        updateItem(sess.id, { pos: [nx, sess.itemY, nz] }, false);
      }
    };

    const handleUp = () => {
      if (dragSession.current) {
        dragSession.current = null;
        setIsDragging3D(false);
      }
    };

    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [camera, gl, setIsDragging3D, updateItem]);

  const floorItems = items.filter((it) => it.floor === floor);

  return (
    <group>
      <ActiveFloorGrid floor={floor} />
      {floorItems.map((item) => {
        const isSelected = editMode && selectedItemId === item.id;
        const rotRad = (item.rotY * Math.PI) / 180;
        // Rear split-level section of Level 2 sits ~3 steps up; lift display only (saved pos is untouched)
        const rise = splitRiseForItem(item);
        const shownItem = displayItemForSplit(item);

        return (
          <group
            key={item.id}
            position={[item.pos[0], item.pos[1] + rise, item.pos[2]]}
            rotation={[0, rotRad, 0]}
            onPointerDown={(e) => {
              if (!editMode) return;
              e.stopPropagation();
              selectItem(item.id);
              pushUndoSnapshot();
              const planeY = floorWorldYRef.current + item.pos[1] + rise;
              const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
              const hitPt = new THREE.Vector3();
              e.ray.intersectPlane(plane, hitPt);
              dragSession.current = {
                id: item.id,
                plane,
                offsetX: hitPt.x - item.pos[0],
                offsetZ: hitPt.z - item.pos[2],
                itemY: item.pos[1],
              };
              setIsDragging3D(true);
            }}
          >
            <ItemGeometry
              item={shownItem}
              allItems={items}
              dollhouse={dollhouse}
              editMode={editMode}
              fullWallsInEdit={fullWallsInEdit}
              selected={isSelected}
              tvPlaying={tvPlaying}
              l3FrontZ={l3FrontZ}
            />

            {isSelected && (
              <Line
                points={[
                  [-item.size[0] / 2 - 0.15, 0.08, -item.size[2] / 2 - 0.15],
                  [item.size[0] / 2 + 0.15, 0.08, -item.size[2] / 2 - 0.15],
                  [item.size[0] / 2 + 0.15, 0.08, item.size[2] / 2 + 0.15],
                  [-item.size[0] / 2 - 0.15, 0.08, item.size[2] / 2 + 0.15],
                  [-item.size[0] / 2 - 0.15, 0.08, -item.size[2] / 2 - 0.15],
                ]}
                color={SELECT_COLOR}
                lineWidth={2.6}
              />
            )}
          </group>
        );
      })}
    </group>
  );
};
