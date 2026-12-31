import React, { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { Edges, Line } from '@react-three/drei';
import * as THREE from 'three';
import { useHomeStore } from '../store/useHomeStore';
import { BEDROOM_BLINDS_ID, GARAGE_DEHUMIDIFIER_ID } from '../data/devices';
import { useLayoutStore } from '../store/useLayoutStore';
import type { FloorLevel } from '../data/devices';
import { carveWallOpenings } from '../utils/wallCarver';
import { buildVoronoiFlagstones, extrudePolygonXZ, type Pt2 } from '../utils/flagstoneMesh';
import { FloorEditableItems } from './EditableItems3D';
import {
  DrivewayFleet3D,
  type DrivewaySlotConfig,
  type HouseholdCarId,
} from './DrivewayCars3D';
import { resolveWeatherMood } from '../utils/weatherMood';
import {
  SPLIT_FRONT_Z,
  SPLIT_REAR_Z,
  SPLIT_RISE,
  SPLIT_STEP_COUNT,
  SPLIT_STEP_TREAD,
  SPLIT_STEPS_END_Z,
  itemsWithSplitElevation,
  resolveSplitStepOpening,
  splitRiseAt,
} from '../utils/splitLevel';
import { INSPO_PRESET_TOGGLES, L3_DEFAULT_FRONT_Z, L3_EXPANDED_FRONT_Z } from '../data/futureLayout';

const INK = '#2b221c';

const GARAGE_WOOD_PALETTE = [
  '#7c4f38',
  '#8b5a41',
  '#97654a',
  '#6e4430',
  '#83553d',
  '#9f6c4f',
  '#764a35',
  '#a77455',
  '#8f5e44',
];

const GARAGE_SAPWOOD_STREAKS = ['#b58361', '#c08e6b', '#a97757'];

/** Deterministic pseudo-random helper [0, 1) for wood plank layout & grain */
function woodHash(seed: number): number {
  const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Generates 4 crisp procedural CanvasTextures (one per articulated door section,
 * 4 horizontal courses per section = 16 flush staggered walnut/mahogany/redwood courses total)
 * matching 480 Sierra Point's real flush wood-plank garage door.
 */
function createGarageSectionMaterials(): THREE.MeshStandardMaterial[][] {
  const edgeMat = new THREE.MeshStandardMaterial({
    color: '#734833',
    roughness: 0.82,
    metalness: 0.03,
  });
  const backMat = new THREE.MeshStandardMaterial({
    color: '#dfe5ea',
    roughness: 0.85,
    metalness: 0.06,
  });

  // Pre-defined staggered vertical butt-joint positions across the 16 courses (bottom=0 .. top=15)
  const courseJoints: number[][] = [
    [0.27, 0.71],
    [0.44, 0.83],
    [0.19, 0.56, 0.88],
    [0.35, 0.69],
    [0.15, 0.51, 0.79],
    [0.31, 0.64],
    [0.22, 0.58, 0.86],
    [0.41, 0.75],
    [0.17, 0.49, 0.81],
    [0.33, 0.68],
    [0.24, 0.61, 0.89],
    [0.39, 0.74],
    [0.16, 0.53, 0.82],
    [0.29, 0.66],
    [0.21, 0.59, 0.85],
    [0.37, 0.73],
  ];

  return [0, 1, 2, 3].map((sectionIdx) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 160;
    const ctx = canvas.getContext('2d');

    if (ctx) {
      const courseH = canvas.height / 4; // 40px per course, 4 courses per section
      for (let localRow = 0; localRow < 4; localRow++) {
        // localRow 0 is top of canvas, localRow 3 is bottom of canvas
        const globalCourse = sectionIdx * 4 + (3 - localRow);
        const y0 = localRow * courseH;
        const joints = [0, ...(courseJoints[globalCourse] || [0.34, 0.68]), 1];

        for (let p = 0; p < joints.length - 1; p++) {
          const x0 = Math.round(joints[p] * canvas.width);
          const x1 = Math.round(joints[p + 1] * canvas.width);
          const pw = Math.max(1, x1 - x0);
          const seed = globalCourse * 19 + p * 7 + 3;

          const baseA =
            GARAGE_WOOD_PALETTE[Math.floor(woodHash(seed) * GARAGE_WOOD_PALETTE.length)];
          const baseB =
            GARAGE_WOOD_PALETTE[Math.floor(woodHash(seed + 5) * GARAGE_WOOD_PALETTE.length)];
          const hasWarmSapStreak = woodHash(seed + 11) > 0.66;
          const sapColor =
            GARAGE_SAPWOOD_STREAKS[
              Math.floor(woodHash(seed + 17) * GARAGE_SAPWOOD_STREAKS.length)
            ];

          const grad = ctx.createLinearGradient(x0, y0, x1, y0 + courseH * 0.35);
          grad.addColorStop(0, baseA);
          if (hasWarmSapStreak) {
            const streakPos = 0.25 + woodHash(seed + 23) * 0.5;
            grad.addColorStop(Math.max(0.08, streakPos - 0.18), baseA);
            grad.addColorStop(streakPos, sapColor);
            grad.addColorStop(Math.min(0.92, streakPos + 0.2), baseB);
          } else {
            grad.addColorStop(0.55, baseB);
          }
          grad.addColorStop(1, baseA);

          ctx.fillStyle = grad;
          ctx.fillRect(x0, y0, pw, courseH);

          // Subtle natural longitudinal wood-fiber grain lines inside each plank
          for (let g = 0; g < 7; g++) {
            const gy = y0 + 4 + ((g + 0.5) / 7) * (courseH - 8) + (woodHash(seed + g * 3) - 0.5) * 2.2;
            ctx.strokeStyle =
              g % 2 === 0 ? 'rgba(56, 31, 19, 0.15)' : 'rgba(238, 194, 156, 0.10)';
            ctx.lineWidth = 1 + woodHash(seed + g * 13) * 1.1;
            ctx.beginPath();
            ctx.moveTo(x0 + 1, gy);
            ctx.bezierCurveTo(
              x0 + pw * 0.33,
              gy + (woodHash(seed + g * 5 + 1) - 0.5) * 3.2,
              x0 + pw * 0.66,
              gy + (woodHash(seed + g * 5 + 2) - 0.5) * 3.2,
              x1 - 1,
              gy
            );
            ctx.stroke();
          }

          // Crisp staggered vertical butt-joint seam between planks
          if (p > 0) {
            ctx.fillStyle = 'rgba(54, 30, 18, 0.62)';
            ctx.fillRect(x0, y0, 1.5, courseH);
            ctx.fillStyle = 'rgba(244, 204, 170, 0.12)';
            ctx.fillRect(x0 + 1.5, y0, 1, courseH);
          }
        }

        // Flush horizontal tongue-and-groove micro-seam at bottom/top of each plank course
        ctx.fillStyle = 'rgba(255, 222, 192, 0.13)';
        ctx.fillRect(0, y0, canvas.width, 1.2);
        ctx.fillStyle = 'rgba(52, 29, 18, 0.68)';
        ctx.fillRect(0, y0 + courseH - 1.5, canvas.width, 1.5);
      }
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    tex.needsUpdate = true;

    const frontMat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.76,
      metalness: 0.04,
    });

    // BoxGeometry material order: [+X, -X, +Y, -Y, +Z (exterior wood), -Z (interior insulated panel)]
    return [edgeMat, edgeMat, edgeMat, edgeMat, frontMat, backMat];
  });
}

/** Crisp '480' white address plaque texture mounted above left garage jamb */
function createAddressPlaqueMaterials(): THREE.MeshStandardMaterial[] {
  const sideMat = new THREE.MeshStandardMaterial({ color: '#eef2f5', roughness: 0.8 });
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f8fafb';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#6e7882';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 244, 116);
    ctx.fillStyle = '#1f2429';
    ctx.font = 'bold 74px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('480', 128, 68);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const frontMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.7 });
  return [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat];
}

/**
 * Computes (y, z, rotX) along the sectional garage door overhead J-track for arc-length `s`
 * measured upward from threshold Y_base = 0.34 at closed plane Z0 = 22.86.
 */
function sampleGarageTrackPose(s: number): { y: number; z: number; rotX: number } {
  const yBase = 0.34;
  const zFront = 22.86;
  const vertLen = 5.12; // straight vertical track rise up to Y = 5.46
  const bendR = 1.16; // smooth J-track bend radius up to ceiling track Y = 6.62
  const bendArc = (Math.PI / 2) * bendR;

  if (s <= vertLen) {
    return { y: yBase + s, z: zFront, rotX: 0 };
  }
  if (s <= vertLen + bendArc) {
    const u = (s - vertLen) / bendR; // 0 .. PI/2
    return {
      y: yBase + vertLen + bendR * Math.sin(u),
      z: zFront - bendR + bendR * Math.cos(u),
      rotX: -u,
    };
  }
  const horizDist = s - (vertLen + bendArc);
  return {
    y: yBase + vertLen + bendR,
    z: zFront - bendR - horizDist,
    rotX: -Math.PI / 2,
  };
}

/** Diagonal street sidewalk & curb lines Z(x) matching real 2-car-wide driveway & deeper East stair apron */
const zSidewalkInner = (x: number) => 48.8 - 0.44 * x;
const zCurbEdge = (x: number) => zSidewalkInner(x) + 3.6;

/** Builds a sloped side-hillside earth prism along Z (x spans [x0, x1]) */
function createSideSlopeGeo(
  widthX: number,
  profileZY: [number, number][]
): THREE.ExtrudeGeometry {
  // Shape in (z_s, y_s), extruded along depth=widthX, then rotated [0, Math.PI/2, 0]:
  // After rotation +90 deg around Y: local (x_s, y_s, z_e) -> world (z_e, y_s, -x_s)
  // So set x_s = -worldZ, y_s = worldY, and position X at x0!
  const shape = new THREE.Shape();
  profileZY.forEach(([wz, wy], idx) => {
    if (idx === 0) shape.moveTo(-wz, wy);
    else shape.lineTo(-wz, wy);
  });
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: widthX, bevelEnabled: false });
}

interface InkBoxProps {
  pos: [number, number, number];
  size: [number, number, number];
  color: string;
  edgeColor?: string;
  opacity?: number;
  castShadow?: boolean;
  receiveShadow?: boolean;
  emissive?: string;
  emissiveIntensity?: number;
  rotation?: [number, number, number];
}

export const InkBox: React.FC<InkBoxProps> = ({
  pos,
  size,
  color,
  edgeColor = INK,
  opacity = 1,
  castShadow = true,
  receiveShadow = true,
  emissive,
  emissiveIntensity = 0,
  rotation,
}) => (
  <mesh
    position={pos}
    rotation={rotation}
    castShadow={castShadow}
    receiveShadow={receiveShadow}
  >
    <boxGeometry args={size} />
    <meshStandardMaterial
      color={color}
      roughness={0.92}
      metalness={0.03}
      transparent={opacity < 1}
      opacity={opacity}
      emissive={emissive || '#000000'}
      emissiveIntensity={emissiveIntensity}
    />
    <Edges threshold={15} color={edgeColor} />
  </mesh>
);

/** Dynamic outer wall that drops in dollhouse cutaway AND carves openings for all doors & windows */
const DynamicCutawayWall: React.FC<{
  floor: FloorLevel;
  x: number;
  z: number;
  width: number;
  depth: number;
  alongZ?: boolean;
  maxH?: number;
  minH?: number;
  normal: [number, number];
  color?: string;
}> = ({
  floor,
  x,
  z,
  width,
  depth,
  alongZ = false,
  maxH = 7.6,
  minH = 2.1,
  normal,
  color = '#f3f6f8',
}) => {
  const dollhouse = useHomeStore((s) => s.dollhouse);
  const focusPreset = useHomeStore((s) => s.focusPreset);
  const editMode = useLayoutStore((s) => s.editMode);
  const fullWallsInEdit = useLayoutStore((s) => s.fullWallsInEdit);
  const topDownPlan = useLayoutStore((s) => s.topDownPlan);
  const items = useLayoutStore((s) => s.items);
  const { camera } = useThree();
  const [facingCam, setFacingCam] = React.useState(true);

  const exteriorShowcase = !editMode && focusPreset === 'front';

  useFrame(() => {
    const dirX = camera.position.x - x;
    const dirZ = camera.position.z - z;
    const len = Math.hypot(dirX, dirZ) || 1;
    const dot = (dirX / len) * normal[0] + (dirZ / len) * normal[1];
    const nextFacing =
      topDownPlan || (!exteriorShowcase && dollhouse && !fullWallsInEdit && dot > 0.18);
    if (nextFacing !== facingCam) setFacingCam(nextFacing);
  });

  const wallH =
    fullWallsInEdit || exteriorShowcase
      ? maxH
      : topDownPlan
      ? 2.6
      : facingCam
      ? minH
      : editMode
      ? 5.2
      : maxH;
  const totalLen = alongZ ? depth : width;
  const thickness = alongZ ? width : depth;

  const spans = useMemo(
    () =>
      carveWallOpenings(floor, x, z, totalLen, wallH, alongZ, itemsWithSplitElevation(items)),
    [floor, x, z, totalLen, wallH, alongZ, items]
  );

  return (
    <group position={[x, 0, z]}>
      {spans.map((sp, idx) => (
        <InkBox
          key={idx}
          pos={
            alongZ
              ? [0, sp.bottomY + sp.height / 2, sp.offset]
              : [sp.offset, sp.bottomY + sp.height / 2, 0]
          }
          size={alongZ ? [thickness, sp.height, sp.length] : [sp.length, sp.height, thickness]}
          color={color}
        />
      ))}
    </group>
  );
};

/** 1A: Storybook tree whose faceted canopy leans & sways organically with live wind speed & bearing */
const StorybookTree: React.FC<{
  pos: [number, number, number];
  scale?: number;
  tint?: string;
  willow?: boolean;
}> = ({ pos, scale = 1, tint = '#8fb379', willow = false }) => {
  const canopyRef = useRef<THREE.Group>(null);
  const entities = useHomeStore((s) => s.entities);
  const hourlyForecast = useHomeStore((s) => s.hourlyForecast);
  const editMode = useLayoutStore((s) => s.editMode);

  const mood = useMemo(
    () => resolveWeatherMood(entities, editMode, hourlyForecast),
    [entities, editMode, hourlyForecast]
  );
  const phaseOffset = pos[0] * 0.39 + pos[2] * 0.27;

  useFrame(({ clock }) => {
    if (!canopyRef.current) return;
    if (editMode || mood.windSpeedMph <= 1) {
      canopyRef.current.rotation.set(0, 0, 0);
      return;
    }
    const t = clock.getElapsedTime();
    const toRad = (((mood.windBearingDeg + 180) % 360) * Math.PI) / 180;
    const dirX = -Math.sin(toRad);
    const dirZ = Math.cos(toRad);

    const normWind = Math.min(mood.windSpeedMph, 34) / 30;
    const freq = 0.9 + normWind * 0.85;
    const gustWave =
      0.65 * Math.sin(t * freq + phaseOffset) +
      0.35 * Math.sin(t * freq * 2.15 + phaseOffset * 1.6);
    const steadyLean = normWind * 0.1;
    const swayAngle = steadyLean + gustWave * (0.015 + normWind * 0.055);

    canopyRef.current.rotation.x = dirZ * swayAngle;
    canopyRef.current.rotation.z = -dirX * swayAngle;
  });

  return (
    <group position={pos} scale={scale}>
      <mesh position={[0, 1.9, 0]} castShadow>
        <cylinderGeometry args={[0.28, 0.44, 3.8, 8]} />
        <meshStandardMaterial color="#8b6548" roughness={0.95} />
        <Edges threshold={20} color={INK} />
      </mesh>
      <group ref={canopyRef} position={[0, 2.35, 0]}>
        <mesh position={[0, 2.25, 0]} castShadow>
          <dodecahedronGeometry args={[2.15, 1]} />
          <meshStandardMaterial color={tint} roughness={0.9} />
          <Edges threshold={28} color={INK} />
        </mesh>
        <mesh position={[1.15, 1.45, 0.65]} castShadow>
          <dodecahedronGeometry args={[1.4, 1]} />
          <meshStandardMaterial color="#a3c489" roughness={0.9} />
          <Edges threshold={28} color={INK} />
        </mesh>
        {willow && (
          <mesh position={[-1.0, 1.15, 0.8]} castShadow>
            <dodecahedronGeometry args={[1.55, 1]} />
            <meshStandardMaterial color="#7ea668" roughness={0.9} />
            <Edges threshold={28} color={INK} />
          </mesh>
        )}
      </group>
    </group>
  );
};

/** Camera-aware Backyard Perimeter Fence & Backdrop Trees */
const BackyardCutawayPerimeter: React.FC<{ dollhouse: boolean; editMode: boolean }> = ({
  dollhouse,
  editMode,
}) => {
  const { camera } = useThree();
  const [cutState, setCutState] = React.useState({
    cutRear: false,
    cutWest: true,
    cutEast: false,
  });

  useFrame(() => {
    const dx = camera.position.x;
    const dz = camera.position.z - -35.5;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dx / len;
    const nz = dz / len;

    const cut = dollhouse || editMode;
    const nextRear = cut && nz < -0.2;
    const nextWest = cut && nx > 0.22;
    const nextEast = cut && nx < -0.22;

    if (
      nextRear !== cutState.cutRear ||
      nextWest !== cutState.cutWest ||
      nextEast !== cutState.cutEast
    ) {
      setCutState({ cutRear: nextRear, cutWest: nextWest, cutEast: nextEast });
    }
  });

  return (
    <group>
      {/* Rear (-Z = -47.9) Cream Stucco Retaining Wall + Horizontal Cedar Fence Topper */}
      {cutState.cutRear ? (
        <InkBox pos={[0, 0.8, -47.9]} size={[30.2, 1.6, 0.45]} color="#efe4ce" />
      ) : (
        <>
          <InkBox pos={[0, 1.75, -47.9]} size={[30.2, 3.5, 0.45]} color="#efe4ce" />
          <InkBox pos={[0, 4.7, -47.9]} size={[30.2, 2.4, 0.28]} color="#8d6b4f" />
          <StorybookTree pos={[-10.5, -0.4, -49.4]} scale={1.25} tint="#7ea866" willow />
          <StorybookTree pos={[-1.8, -0.4, -49.6]} scale={1.35} tint="#8eb574" willow />
        </>
      )}

      {/* West (+X = +14.9) Weathered Vertical-Board Cedar Fence + Climbing White Star Jasmine Vines */}
      {cutState.cutWest ? (
        <InkBox pos={[14.9, 0.8, -35.4]} size={[0.32, 1.6, 25.2]} color="#84664e" />
      ) : (
        <>
          <InkBox pos={[14.9, 2.95, -35.4]} size={[0.28, 5.9, 25.2]} color="#84664e" />
          <InkBox pos={[14.75, 5.7, -35.4]} size={[0.36, 0.2, 25.2]} color="#735640" />
          {[-35.0, -38.5, -41.8, -45.4].map((vz, idx) => (
            <group key={idx} position={[14.45, 3.3 + (idx % 2) * 0.35, vz]}>
              <InkBox pos={[0, 0, 0]} size={[0.55, 3.5, 2.2]} color="#4d783c" />
              {[-0.65, 0.0, 0.65].map((bz, bIdx) => (
                <mesh key={bIdx} position={[-0.32, (bIdx - 1) * 0.85, bz]}>
                  <sphereGeometry args={[0.11, 6, 6]} />
                  <meshStandardMaterial color="#ffffff" emissive="#ffffff" emissiveIntensity={0.3} />
                </mesh>
              ))}
            </group>
          ))}
        </>
      )}

      {/* East (-X = -14.9) Stepped Stucco Retaining Wall & Cedar Fence beside Hot Tub */}
      {cutState.cutEast ? (
        <InkBox pos={[-14.9, 0.8, -35.4]} size={[0.45, 1.6, 25.2]} color="#efe4ce" />
      ) : (
        <>
          <InkBox pos={[-14.9, 1.85, -35.4]} size={[0.45, 3.7, 25.2]} color="#efe4ce" />
          <InkBox pos={[-14.9, 4.8, -35.4]} size={[0.28, 2.2, 25.2]} color="#8d6b4f" />
        </>
      )}
    </group>
  );
};

/** Large 5-Pointed 3D Wrought-Iron Front Facade Star wrapped with Warm Glowing LEDs (Image 5) */
const FrontFacadeStar3D: React.FC<{
  pos: [number, number, number];
  isOn: boolean;
  onPointerDown?: (e: ThreeEvent<PointerEvent>) => void;
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  interactive?: boolean;
}> = ({ pos, isOn, onPointerDown, onClick, interactive = false }) => {
  const { segments, bulbPts } = useMemo(() => {
    const outerR = 2.15;
    const innerR = 0.86;
    const pts: [number, number][] = [];
    for (let i = 0; i <= 10; i++) {
      const idx = i % 10;
      const angle = Math.PI / 2 + (idx * Math.PI) / 5;
      const r = idx % 2 === 0 ? outerR : innerR;
      pts.push([Math.cos(angle) * r, Math.sin(angle) * r]);
    }
    const segs: { mid: [number, number]; len: number; angle: number }[] = [];
    const bulbs: [number, number, number][] = [];
    for (let s = 0; s < 10; s++) {
      const [x1, y1] = pts[s];
      const [x2, y2] = pts[s + 1];
      const dx = x2 - x1;
      const dy = y2 - y1;
      segs.push({
        mid: [(x1 + x2) / 2, (y1 + y2) / 2],
        len: Math.hypot(dx, dy) + 0.08,
        angle: Math.atan2(dy, dx),
      });
      for (let step = 0; step < 3; step++) {
        const t = step / 3;
        bulbs.push([
          THREE.MathUtils.lerp(x1, x2, t),
          THREE.MathUtils.lerp(y1, y2, t),
          0.1,
        ]);
      }
    }
    return { segments: segs, bulbPts: bulbs };
  }, []);

  return (
    <group
      position={pos}
      onPointerDown={onPointerDown}
      onClick={onClick}
      onPointerOver={() => {
        if (interactive) document.body.style.cursor = 'pointer';
      }}
      onPointerOut={() => {
        if (interactive) document.body.style.cursor = 'auto';
      }}
    >
      {segments.map((sg, idx) => (
        <InkBox
          key={idx}
          pos={[sg.mid[0], sg.mid[1], 0.02]}
          size={[sg.len, 0.14, 0.12]}
          rotation={[0, 0, sg.angle]}
          color="#24201e"
        />
      ))}
      <Line
        points={[
          [0, 2.15, -0.02],
          [0.35, 3.3, -0.02],
        ]}
        color="#3a3532"
        lineWidth={1.2}
      />
      {bulbPts.map((bp, idx) => (
        <mesh key={idx} position={bp}>
          <sphereGeometry args={[0.105, 8, 8]} />
          <meshStandardMaterial
            color={isOn ? '#fff4c2' : '#cfc9be'}
            emissive={isOn ? '#ffa726' : '#000000'}
            emissiveIntensity={isOn ? 2.4 : 0}
          />
        </mesh>
      ))}
      {isOn && (
        <>
          <mesh position={[0, 0, -0.03]}>
            <circleGeometry args={[2.35, 24]} />
            <meshBasicMaterial color="#ffd573" transparent opacity={0.26} depthWrite={false} />
          </mesh>
          <pointLight
            position={[0, 0, 1.1]}
            color="#ffc966"
            intensity={16}
            distance={13}
            decay={1.7}
          />
        </>
      )}
    </group>
  );
};

const CAR_LENGTH_FT: Record<HouseholdCarId, number> = {
  miata: 12.5,
  rivian_r2: 15.26,
  cx9: 15.85,
  guest: 14.8,
};

/** Resolves active 2-car-wide driveway slots (Front-Left + Front-Right, plus Rear Blocker on the deep East apron!) */
function resolveDrivewaySlots(
  lineup: string,
  haJsonState?: string
): DrivewaySlotConfig[] {
  if (lineup === 'live_ha' && haJsonState && haJsonState.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(haJsonState) as Record<string, string>;
      const valid = (v?: string): v is HouseholdCarId =>
        v === 'miata' || v === 'cx9' || v === 'rivian_r2' || v === 'guest';

      const fl = parsed.fl ?? parsed.front_left ?? parsed.left;
      const fr = parsed.fr ?? parsed.front_right ?? parsed.right;
      const rb = parsed.rb ?? parsed.rear_blocker ?? parsed.center;
      const st = parsed.st ?? parsed.street ?? parsed.street_curb_car;
      const hasBlocker = valid(rb);

      const slots: DrivewaySlotConfig[] = [];
      const flLen = valid(fl) ? CAR_LENGTH_FT[fl] : 12.5;
      const flZ = hasBlocker ? 23.25 + flLen / 2 : 25.8 + flLen / 2;

      if (valid(fl)) {
        slots.push({
          car: fl,
          // Stairs/East lane (-X): pulls up tighter to garage when a 3rd car blocks in behind
          pos: [-4.6, 0.28, flZ],
          rotY: -0.025,
          backedIn: (parsed.fl_dir ?? parsed.front_left_dir) === 'out',
        });
      }
      if (valid(fr)) {
        const frLen = CAR_LENGTH_FT[fr];
        slots.push({
          car: fr,
          // Tree/West lane (+X)
          pos: [4.8, 0.28, (hasBlocker ? 23.25 : 25.4) + frLen / 2],
          rotY: -0.025,
          backedIn: (parsed.fr_dir ?? parsed.front_right_dir) === 'out',
        });
      }
      if (valid(rb)) {
        const rbLen = CAR_LENGTH_FT[rb];
        const rbZ = valid(fl) ? flZ + flLen / 2 + 1.35 + rbLen / 2 : 44.6;
        slots.push({
          car: rb,
          // Parked behind Front-Left on the deeper East concrete apron, blocking in!
          pos: [-4.6, 0.28, rbZ],
          rotY: -0.06,
          backedIn: (parsed.rb_dir ?? parsed.rear_blocker_dir) === 'out',
        });
      }
      if (valid(st)) {
        const stX = 7.4;
        slots.push({
          car: st,
          // Parallel-parked along the far curb across Sierra Point Rd (upper-left of camera view!)
          pos: [stX, 0.24, zCurbEdge(stX) + 14.8],
          rotY: Math.atan2(-1, 0.44),
          backedIn: (parsed.st_dir ?? parsed.street_dir) === 'right',
          streetParked: true,
        });
      }
      return slots;
    } catch {
      // Fall back to UI preset
    }
  }

  switch (lineup) {
    case 'street_3':
      // 2 cars side-by-side in the driveway + 3rd car parallel-parked across Sierra Point Rd!
      return [
        { car: 'miata', pos: [-4.5, 0.28, 32.2], rotY: -0.03 },
        { car: 'rivian_r2', pos: [4.8, 0.28, 33.4], rotY: -0.03 },
        {
          car: 'cx9',
          pos: [7.4, 0.24, zCurbEdge(7.4) + 14.8],
          rotY: Math.atan2(-1, 0.44),
          streetParked: true,
        },
      ];
    case 'all_3':
      // Strictly 2-cars-wide: Miata (Front-Left) + CX-9 (Front-Right) near garage, Rivian R2 parked behind Miata blocking in!
      return [
        { car: 'miata', pos: [-4.6, 0.28, 29.5], rotY: -0.025 },
        { car: 'cx9', pos: [4.8, 0.28, 31.2], rotY: -0.025 },
        { car: 'rivian_r2', pos: [-4.6, 0.28, 44.7], rotY: -0.06, backedIn: true },
      ];
    case 'r2_cx9':
      return [
        { car: 'rivian_r2', pos: [-4.5, 0.28, 33.4], rotY: -0.03, backedIn: true },
        { car: 'cx9', pos: [4.8, 0.28, 33.3], rotY: -0.025 },
      ];
    case 'miata_r2':
      // Matches live driveway: Silver Miata nose-in on stairs/left, Forest Green Rivian R2 nose-in on tree/right!
      return [
        { car: 'miata', pos: [-4.5, 0.28, 32.2], rotY: -0.03 },
        { car: 'rivian_r2', pos: [4.8, 0.28, 33.4], rotY: -0.03 },
      ];
    case 'empty':
      return [];
    case 'miata_cx9':
    default:
      return [
        { car: 'miata', pos: [-4.5, 0.28, 33.8], rotY: -0.03 },
        { car: 'cx9', pos: [4.8, 0.28, 33.3], rotY: -0.025 },
      ];
  }
}

const ROOM_FLOOR_COLORS: Record<string, string> = {
  living_room: '#e9cba0',
  kitchen: '#eadbc2',
  dining_room: '#e4c396',
  downstairs_bath: '#dce6e2',
  laundry: '#e6dfd2',
  guest_room: '#ead2ab',
  dog_room: '#e7cba2',
  bedroom: '#8a6142',
  sam_s_office: '#e3c193',
  upstairs_bath: '#d8e4e0',
};

/** Animated Linen Beige Yoolax Roller Shade mounted inside the Level 3 Bedroom front window */
const BedroomRollerShade3D: React.FC<{
  pos?: [number, number, number];
  width?: number;
  onPointerDown: (e: ThreeEvent<PointerEvent>) => void;
  onClick: (e: ThreeEvent<MouseEvent>) => void;
  pointerHandlers: { onPointerOver?: () => void; onPointerOut?: () => void };
}> = ({ pos = [-6.8, 0, -0.52], width = 6.95, onPointerDown, onClick, pointerHandlers }) => {
  const shadeEnt = useHomeStore((s) => s.entities[BEDROOM_BLINDS_ID]);
  const sheetRef = useRef<THREE.Mesh>(null);
  const barRef = useRef<THREE.Mesh>(null);
  const curDropRef = useRef(0.25);

  const rawPos = shadeEnt?.attributes?.current_position;
  const openFrac =
    typeof rawPos === 'number' && Number.isFinite(rawPos)
      ? THREE.MathUtils.clamp(rawPos / 100, 0, 1)
      : shadeEnt?.state === 'closed'
      ? 0
      : 0.75;
  const targetDrop = 1 - openFrac; // 0 = fully rolled up, 1 = fully closed covering 3.0' window
  const fullH = 2.92;
  const topY = 4.92;

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    curDropRef.current += (targetDrop - curDropRef.current) * Math.min(1, dt * 6);
    const dropH = Math.max(0.14, curDropRef.current * fullH);
    if (sheetRef.current) {
      sheetRef.current.scale.y = dropH;
      sheetRef.current.position.y = topY - dropH / 2;
    }
    if (barRef.current) {
      barRef.current.position.y = topY - dropH - 0.04;
    }
  });

  return (
    <group
      position={pos}
      onPointerDown={onPointerDown}
      onClick={onClick}
      {...pointerHandlers}
    >
      {/* Matching Linen Beige Valance Cassette */}
      <InkBox pos={[0, topY + 0.14, 0]} size={[width, 0.28, 0.34]} color="#d8c8af" />
      {/* Animated Blackout Linen Roller Sheet */}
      <mesh ref={sheetRef} position={[0, topY - 0.4, 0.04]} castShadow>
        <boxGeometry args={[width - 0.13, 1, 0.05]} />
        <meshStandardMaterial color="#e3d5be" roughness={0.92} />
        <Edges threshold={24} color={INK} />
      </mesh>
      {/* Weighted Bottom Hem Bar */}
      <mesh ref={barRef} position={[0, topY - 0.85, 0.05]} castShadow>
        <boxGeometry args={[width - 0.09, 0.09, 0.1]} />
        <meshStandardMaterial color="#cbb99c" roughness={0.75} />
        <Edges threshold={22} color={INK} />
      </mesh>
    </group>
  );
};

export const StorybookHouse: React.FC<{
  floorOffsetsRef: React.MutableRefObject<{ y1: number; y2: number; y3: number }>;
}> = ({ floorOffsetsRef }) => {
  const l1WorldYRef = useRef(0);
  const l2WorldYRef = useRef(8);
  const l3WorldYRef = useRef(16);

  const l2GroupRef = useRef<THREE.Group>(null);
  const l3GroupRef = useRef<THREE.Group>(null);
  const l4GroupRef = useRef<THREE.Group>(null);
  const garageSectionRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const garageWorkLightRef = useRef<THREE.PointLight>(null);

  const garageSectionMaterials = useMemo(() => createGarageSectionMaterials(), []);
  const addressPlaqueMaterials = useMemo(() => createAddressPlaqueMaterials(), []);

  const exploded = useHomeStore((s) => s.exploded);
  const dollhouse = useHomeStore((s) => s.dollhouse);
  const focusPreset = useHomeStore((s) => s.focusPreset);
  const drivewayLineup = useHomeStore((s) => s.drivewayLineup);
  const hourlyForecast = useHomeStore((s) => s.hourlyForecast);
  const garagePreviewMode = useHomeStore((s) => s.garagePreviewMode);
  const entities = useHomeStore((s) => s.entities);
  const selectDevice = useHomeStore((s) => s.selectDevice);
  const toggleDevice = useHomeStore((s) => s.toggleDevice);

  const editMode = useLayoutStore((s) => s.editMode);
  const activeFloor = useLayoutStore((s) => s.activeFloor);
  const fullWallsInEdit = useLayoutStore((s) => s.fullWallsInEdit);
  const rooms = useLayoutStore((s) => s.rooms);
  const layoutItems = useLayoutStore((s) => s.items);
  const devicePositions = useLayoutStore((s) => s.devicePositions);
  const rawInspoToggles = useLayoutStore((s) => s.inspoToggles);
  const inspoToggles = {
    ...INSPO_PRESET_TOGGLES.off,
    ...(rawInspoToggles || {}),
  };
  const l3FrontZ = inspoToggles.steppedL3AndRoofDeck ? L3_EXPANDED_FRONT_Z : L3_DEFAULT_FRONT_Z;

  const editFloor = editMode ? activeFloor : null;

  const garageEntity = entities['cover.garage_door'];
  const dehumPlugOn = entities[GARAGE_DEHUMIDIFIER_ID]?.state === 'on';
  const dehumRunning =
    dehumPlugOn &&
    (entities['binary_sensor.garage_dehumidifier_running']?.state === 'on' ||
      Number(entities['sensor.dehumidifier_garage_power']?.state) > 150);
  const liveGarageState = garageEntity?.state ?? 'closed';
  const garageState =
    garagePreviewMode === 'open'
      ? 'opening'
      : garagePreviewMode === 'closed'
      ? 'closing'
      : liveGarageState;
  const garagePosAttr =
    garagePreviewMode !== 'live_ha'
      ? undefined
      : typeof garageEntity?.attributes?.current_position === 'number'
      ? THREE.MathUtils.clamp(garageEntity.attributes.current_position / 100, 0, 1)
      : undefined;
  const donutLivingOn = entities['light.lamp_donut_living']?.state === 'on';
  const orbLivingOn = entities['light.lamp_orb_living']?.state === 'on';
  const starFrontOn = entities['switch.tp_link_smart_plug_0d7a_plug_2']?.state === 'on';
  const drivewayStringsOn =
    entities['switch.tp_link_smart_plug_0d7a_driveway_string_lights']?.state === 'on';
  const backyardStringsOn =
    entities['switch.tp_link_smart_plug_2089_backyard_hanging_lights']?.state === 'on';
  const roundBedOn = entities['light.lamp_round_bedroom']?.state === 'on';
  const wovenBedOn = entities['light.lamp_woven']?.state === 'on';
  const orbOfficeOn = entities['light.lamp_orb_office']?.state === 'on';
  const mushroomOfficeOn = entities['light.lamp_mushroom_office']?.state === 'on';
  const donutOfficeOn = entities['light.lamp_donut_office']?.state === 'on';

  const getLampPos = (id: string, fallback: [number, number, number]) =>
    devicePositions[id] || fallback;

  const directLightHoldRef = useRef<{
    timer: number | null;
    down: boolean;
    sx: number;
    sy: number;
    moved: boolean;
    longPressed: boolean;
  }>({
    timer: null,
    down: false,
    sx: 0,
    sy: 0,
    moved: false,
    longPressed: false,
  });

  useEffect(() => {
    const clearTimer = () => {
      if (directLightHoldRef.current.timer !== null) {
        window.clearTimeout(directLightHoldRef.current.timer);
        directLightHoldRef.current.timer = null;
      }
    };
    const onMove = (ev: PointerEvent) => {
      if (!directLightHoldRef.current.down) return;
      if (
        Math.hypot(
          ev.clientX - directLightHoldRef.current.sx,
          ev.clientY - directLightHoldRef.current.sy
        ) > 10
      ) {
        directLightHoldRef.current.moved = true;
        clearTimer();
      }
    };
    const onUp = () => {
      directLightHoldRef.current.down = false;
      clearTimer();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      clearTimer();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, []);

  const handleDirectLightPointerDown =
    (entityId: string) => (e: ThreeEvent<PointerEvent>) => {
      if (editMode) return;
      if (directLightHoldRef.current.timer !== null) {
        window.clearTimeout(directLightHoldRef.current.timer);
      }
      directLightHoldRef.current = {
        timer: window.setTimeout(() => {
          if (!directLightHoldRef.current.down || directLightHoldRef.current.moved) return;
          directLightHoldRef.current.longPressed = true;
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            navigator.vibrate?.(14);
          }
          selectDevice(entityId);
        }, 420),
        down: true,
        sx: e.nativeEvent.clientX,
        sy: e.nativeEvent.clientY,
        moved: false,
        longPressed: false,
      };
    };

  const handleDirectDeviceClick =
    (entityId: string, shouldToggle: boolean) => (e: ThreeEvent<MouseEvent>) => {
      if (editMode) return;
      e.stopPropagation();
      if (shouldToggle) {
        if (directLightHoldRef.current.longPressed || directLightHoldRef.current.moved) {
          return;
        }
        toggleDevice(entityId);
        return;
      }
      selectDevice(entityId);
    };

  const pointerHandlers = editMode
    ? {}
    : {
        onPointerOver: () => {
          document.body.style.cursor = 'pointer';
        },
        onPointerOut: () => {
          document.body.style.cursor = 'auto';
        },
      };

  const garageProgress = useRef(0);
  const peel2Ref = useRef(0);
  const peel3Ref = useRef(0);
  const peel4Ref = useRef(0);
  const y4OffsetRef = useRef(24.15);

  useFrame((_, delta) => {
    const dt = Math.min(1, delta * 7.5);
    const peelDt = Math.min(1, delta * 12.0);
    const peel2Target = !editMode && !exploded && focusPreset === 'floor1' ? 1 : 0;
    const peel3Target =
      !editMode && !exploded && (focusPreset === 'floor1' || focusPreset === 'floor2') ? 1 : 0;
    const peel4Target =
      !editMode &&
      !exploded &&
      (focusPreset === 'floor1' || focusPreset === 'floor2' || focusPreset === 'floor3')
        ? 1
        : 0;

    peel2Ref.current = THREE.MathUtils.lerp(peel2Ref.current, peel2Target, peelDt);
    peel3Ref.current = THREE.MathUtils.lerp(peel3Ref.current, peel3Target, peelDt);
    peel4Ref.current = THREE.MathUtils.lerp(peel4Ref.current, peel4Target, peelDt);

    const liftL2 = exploded ? 12 : peel2Ref.current * 4.5;
    const liftL3 = exploded ? 25 : peel3Ref.current * 4.5;
    const liftL4 = exploded ? 46 : peel4Ref.current * 5.0;

    const targetY2 = 8 + liftL2;
    const targetY3 = 16 + liftL3;
    const targetY4 = 24.15 + liftL4;

    floorOffsetsRef.current.y2 = THREE.MathUtils.lerp(floorOffsetsRef.current.y2, targetY2, dt);
    floorOffsetsRef.current.y3 = THREE.MathUtils.lerp(floorOffsetsRef.current.y3, targetY3, dt);
    y4OffsetRef.current = THREE.MathUtils.lerp(y4OffsetRef.current, targetY4, dt);
    l2WorldYRef.current = floorOffsetsRef.current.y2;
    l3WorldYRef.current = floorOffsetsRef.current.y3;

    if (l2GroupRef.current) {
      l2GroupRef.current.position.y = floorOffsetsRef.current.y2;
      l2GroupRef.current.visible = !(editMode && editFloor === 1) && peel2Ref.current < 0.92;
      const s2 = 1 - peel2Ref.current * 0.06;
      l2GroupRef.current.scale.set(s2, 1 - peel2Ref.current * 0.28, s2);
    }
    if (l3GroupRef.current) {
      l3GroupRef.current.position.y = floorOffsetsRef.current.y3;
      l3GroupRef.current.visible =
        !(editMode && editFloor !== null && editFloor < 3) && peel3Ref.current < 0.92;
      const s3 = 1 - peel3Ref.current * 0.06;
      l3GroupRef.current.scale.set(s3, 1 - peel3Ref.current * 0.28, s3);
    }
    if (l4GroupRef.current) {
      l4GroupRef.current.position.y = y4OffsetRef.current;
      l4GroupRef.current.visible = !editMode && peel4Ref.current < 0.92;
      const s4 = 1 - peel4Ref.current * 0.06;
      l4GroupRef.current.scale.set(s4, 1 - peel4Ref.current * 0.28, s4);
    }

    // Smooth sectional garage door target & realistic J-track roll-up speed
    const targetGarage =
      garageState === 'opening'
        ? Math.max(garagePosAttr ?? 0, 1)
        : garageState === 'closing'
        ? Math.min(garagePosAttr ?? 1, 0)
        : garageState === 'open'
        ? garagePosAttr !== undefined && garagePosAttr > 0
          ? garagePosAttr
          : 1
        : 0;

    if (garageState === 'opening' || garageState === 'closing') {
      const step = delta * 0.32; // ~3.1s realistic overhead sectional door travel
      if (garageProgress.current < targetGarage) {
        garageProgress.current = Math.min(targetGarage, garageProgress.current + step);
      } else if (garageProgress.current > targetGarage) {
        garageProgress.current = Math.max(targetGarage, garageProgress.current - step);
      }
    } else {
      garageProgress.current = THREE.MathUtils.lerp(
        garageProgress.current,
        targetGarage,
        Math.min(1, delta * 3.8)
      );
    }

    const p = garageProgress.current;
    const sectionH = 1.455;
    const fullTravel = 6.08;
    for (let i = 0; i < 4; i++) {
      const secGroup = garageSectionRefs.current[i];
      if (!secGroup) continue;
      const s = (i + 0.5) * sectionH + p * fullTravel;
      const pose = sampleGarageTrackPose(s);
      secGroup.position.set(1.75, pose.y, pose.z);
      secGroup.rotation.x = pose.rotX;
    }

    if (garageWorkLightRef.current) {
      garageWorkLightRef.current.intensity = p > 0.02 ? THREE.MathUtils.lerp(0, 14, Math.min(1, p * 1.8)) : 0;
    }
  });

  const frontRoofGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const eaveY = 0;
    const ridgeY = 1.65;
    const vertices = new Float32Array([
      -12.7, eaveY, 23.7, 12.7, eaveY, 23.7, 0.0, ridgeY, 12.5,
      -12.7, eaveY, 23.7, 0.0, ridgeY, 12.5, 0.0, ridgeY, 0.0,
      -12.7, eaveY, 23.7, 0.0, ridgeY, 0.0, -12.7, eaveY, 0.0,
       12.7, eaveY, 23.7, 12.7, eaveY, 0.0, 0.0, ridgeY, 0.0,
       12.7, eaveY, 23.7, 0.0, ridgeY, 0.0, 0.0, ridgeY, 12.5,
    ]);
    geo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    geo.computeVertexNormals();
    return geo;
  }, []);

  // Trapezoidal Lot Plinth, Sculpted Side Hillside Slopes, Full Driveway & Voronoi Polygonal Flagstones
  const siteGeos = useMemo(() => {
    const xL = -16.2;
    const xR = 16.2;
    const zBack = -49.5;
    const zRoadL = zSidewalkInner(xL) + 25.2;
    const zRoadR = zSidewalkInner(xR) + 25.2;

    const lotPoly: Pt2[] = [
      [xL, zRoadL],
      [xR, zRoadR],
      [xR, zBack],
      [xL, zBack],
    ];
    const deepEarth = extrudePolygonXZ(lotPoly, 2.2);
    const midEarth = extrudePolygonXZ(lotPoly, 1.8);
    const topGrass = extrudePolygonXZ(lotPoly, 0.24);

    // Strictly 2-Car-Wide Concrete Driveway + Apron continuous out to the diagonal street curb!
    const dXL = -9.55;
    const dXR = 10.85;
    const drivewayPoly: Pt2[] = [
      [dXL, zCurbEdge(dXL)],
      [dXR, zCurbEdge(dXR)],
      [dXR, 22.7],
      [dXL, 22.7],
    ];
    const drivewaySlab = extrudePolygonXZ(drivewayPoly, 0.22);

    // Sidewalk flanking driveway & Sierra Point Road beyond curb
    const sidewalkPoly: Pt2[] = [
      [xL, zCurbEdge(xL)],
      [xR, zCurbEdge(xR)],
      [xR, zSidewalkInner(xR)],
      [xL, zSidewalkInner(xL)],
    ];
    const sidewalkSlab = extrudePolygonXZ(sidewalkPoly, 0.2);

    const roadPoly: Pt2[] = [
      [xL, zSidewalkInner(xL) + 22.4],
      [xR, zSidewalkInner(xR) + 22.4],
      [xR, zCurbEdge(xR)],
      [xL, zCurbEdge(xL)],
    ];
    const roadSlab = extrudePolygonXZ(roadPoly, 0.14);

    const farCurbPoly: Pt2[] = [
      [xL, zSidewalkInner(xL) + 23.5],
      [xR, zSidewalkInner(xR) + 23.5],
      [xR, zSidewalkInner(xR) + 22.4],
      [xL, zSidewalkInner(xL) + 22.4],
    ];
    const farCurbSlab = extrudePolygonXZ(farCurbPoly, 0.22);

    // Natural Sloped Hillside Banks on East (-X) and West (+X) sides (eliminating the old rectangular green cliff!)
    const eastSlope = createSideSlopeGeo(4.1, [
      [-48.5, 0],
      [-48.5, 7.55],
      [-22.8, 7.55],
      [-2.2, 6.7],
      [4.0, 6.7],
      [25.0, 4.4],
      [46.0, 0.1],
      [46.0, 0],
    ]);
    const westSlope = createSideSlopeGeo(4.1, [
      [-48.5, 0],
      [-48.5, 7.55],
      [-2.0, 7.55],
      [22.5, 0.15],
      [22.5, 0],
    ]);

    // Backyard Curved Flagstone Patio Mortar Bed & Multi-Sided Voronoi Polygonal Flagstones
    const patioConvexPoly: Pt2[] = [
      [-14.75, -22.85],
      [11.45, -22.85],
      [11.45, -29.3],
      [7.4, -32.1],
      [3.4, -34.2],
      [-1.6, -35.35],
      [-6.9, -34.5],
      [-11.7, -32.4],
      [-14.75, -29.4],
    ];
    const patioMortarBed = extrudePolygonXZ(patioConvexPoly, 0.06);
    const patioVoronoiStones = buildVoronoiFlagstones(patioConvexPoly, 1.95, 0.08, 0.075, 11);

    // Single Seamless Green Turf Lawn Mesh (no internal seam lines!)
    const lawnPoly: Pt2[] = [
      [-14.75, -29.0],
      [6.48, -29.0],
      [6.48, -47.7],
      [-14.75, -47.7],
    ];
    const lawnSlab = extrudePolygonXZ(lawnPoly, 0.06);

    // East Side Walkway Flagstone Section (Z = -21.4 to -2.3, X = -14.72 to -12.02)
    const eastWalkPoly: Pt2[] = [
      [-14.72, -2.3],
      [-12.02, -2.3],
      [-12.02, -21.4],
      [-14.72, -21.4],
    ];
    const eastWalkMortar = extrudePolygonXZ(eastWalkPoly, 0.08);
    const eastWalkVoronoiStones = buildVoronoiFlagstones(eastWalkPoly, 1.42, 0.065, 0.07, 47);

    return {
      deepEarth,
      midEarth,
      topGrass,
      drivewaySlab,
      sidewalkSlab,
      roadSlab,
      farCurbSlab,
      eastSlope,
      westSlope,
      patioMortarBed,
      patioVoronoiStones,
      lawnSlab,
      eastWalkMortar,
      eastWalkVoronoiStones,
    };
  }, []);

  const l2FloorPads = rooms.filter((r) => r.floor === 2 && ROOM_FLOOR_COLORS[r.id]);
  const splitStepOpening = useMemo(() => resolveSplitStepOpening(layoutItems), [layoutItems]);

  const donutLivingPos = getLampPos('light.lamp_donut_living', [-5.8, 2.4, 15.8]);
  const orbLivingPos = getLampPos('light.lamp_orb_living', [8.6, 3.6, 19.2]);
  const roundBedPos = getLampPos('light.lamp_round_bedroom', [-2.95, 2.9, -1.45]);
  const wovenBedPos = getLampPos('light.lamp_woven', [-10.55, 3.1, -18.0]);
  const orbOfficePos = getLampPos('light.lamp_orb_office', [10.3, 3.9, -1.6]);
  const mushroomOfficePos = getLampPos('light.lamp_mushroom_office', [-0.85, 3.1, -9.65]);
  const donutOfficePos = getLampPos('light.lamp_donut_office', [10.9, 3.3, -5.8]);

  const showFrontFull = (!dollhouse && !editMode) || (!editMode && focusPreset === 'front');
  const weatherMood = useMemo(
    () => resolveWeatherMood(entities, editMode, hourlyForecast),
    [entities, editMode, hourlyForecast]
  );
  const wetPavement = weatherMood.isRaining && !editMode;
  const haDrivewayJson = entities['input_text.driveway_cars_state']?.state;
  const activeDrivewaySlots = useMemo(
    () => resolveDrivewaySlots(drivewayLineup, haDrivewayJson),
    [drivewayLineup, haDrivewayJson]
  );

  return (
    <group>
      {/* ================= TRAPEZOIDAL LOT PLINTH, SCULPTED HILLSIDE & FULL DRIVEWAY ================= */}
      <group>
        <mesh position={[0, -4.0, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={siteGeos.deepEarth} receiveShadow>
          <meshStandardMaterial color="#b3926f" roughness={0.95} />
          <Edges threshold={18} color={INK} />
        </mesh>
        <mesh position={[0, -1.8, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={siteGeos.midEarth} receiveShadow>
          <meshStandardMaterial color="#cbb08e" roughness={0.95} />
          <Edges threshold={18} color={INK} />
        </mesh>
        <mesh position={[0, -0.22, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={siteGeos.topGrass} receiveShadow>
          <meshStandardMaterial color="#b6ca97" roughness={0.94} />
          <Edges threshold={18} color={INK} />
        </mesh>

        {/* Rear Hillside Core directly beneath Backyard & Rear Crawlspace (no protruding side cliffs!) */}
        <InkBox pos={[0, 3.75, -25.1]} size={[24.0, 7.5, 46.8]} color="#9fb682" receiveShadow />
        {/* Smooth Tapered East (-X) & West (+X) Hillside Slopes */}
        <mesh position={[-16.1, 0, 0]} rotation={[0, Math.PI / 2, 0]} geometry={siteGeos.eastSlope} receiveShadow>
          <meshStandardMaterial color="#9fb682" roughness={0.94} />
          <Edges threshold={18} color={INK} />
        </mesh>
        <mesh position={[12.0, 0, 0]} rotation={[0, Math.PI / 2, 0]} geometry={siteGeos.westSlope} receiveShadow>
          <meshStandardMaterial color="#9fb682" roughness={0.94} />
          <Edges threshold={18} color={INK} />
        </mesh>

        {/* Diagonal Sierra Point Road, Sidewalk & Full Two-Car Concrete Driveway (subtle wet sheen in rain!) */}
        <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={siteGeos.roadSlab} receiveShadow>
          <meshStandardMaterial
            color={wetPavement ? '#726f6a' : '#8c877f'}
            roughness={wetPavement ? 0.44 : 0.92}
            metalness={wetPavement ? 0.12 : 0.02}
          />
          <Edges threshold={15} color={INK} />
        </mesh>
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={siteGeos.sidewalkSlab} receiveShadow>
          <meshStandardMaterial
            color={wetPavement ? '#d2cbba' : '#dfd8c8'}
            roughness={wetPavement ? 0.54 : 0.9}
            metalness={wetPavement ? 0.08 : 0.02}
          />
          <Edges threshold={15} color={INK} />
        </mesh>
        <mesh position={[0, 0.05, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={siteGeos.farCurbSlab} receiveShadow>
          <meshStandardMaterial
            color={wetPavement ? '#cbc4b4' : '#dad3c3'}
            roughness={wetPavement ? 0.56 : 0.91}
            metalness={wetPavement ? 0.06 : 0.02}
          />
          <Edges threshold={15} color={INK} />
        </mesh>
        <mesh position={[0, 0.06, 0]} rotation={[-Math.PI / 2, 0, 0]} geometry={siteGeos.drivewaySlab} receiveShadow>
          <meshStandardMaterial
            color={wetPavement ? '#ded7c8' : '#ece6d8'}
            roughness={wetPavement ? 0.52 : 0.88}
            metalness={wetPavement ? 0.09 : 0.02}
          />
          <Edges threshold={15} color={INK} />
        </mesh>

        {/* Concrete Driveway Expansion Score Lines & Painted White Road Shoulder Line */}
        <Line
          points={[
            [0.3, 0.3, 23.0],
            [0.3, 0.3, zCurbEdge(0.3)],
          ]}
          color="#b5ad9e"
          lineWidth={1.2}
        />
        <Line
          points={[
            [-9.4, 0.3, 35.8],
            [10.75, 0.3, 35.8],
          ]}
          color="#b5ad9e"
          lineWidth={1.1}
        />
        <Line
          points={[
            [-9.45, 0.3, zSidewalkInner(-9.45)],
            [10.75, 0.3, zSidewalkInner(10.75)],
          ]}
          color="#bdb5a6"
          lineWidth={1.1}
        />
        <Line
          points={[
            [-15.8, 0.22, zCurbEdge(-15.8) + 0.45],
            [15.8, 0.22, zCurbEdge(15.8) + 0.45],
          ]}
          color="#f3efe6"
          lineWidth={1.6}
        />
        <Line
          points={[
            [-15.5, 0.22, zCurbEdge(-15.5) + 9.4],
            [15.5, 0.22, zCurbEdge(15.5) + 9.4],
          ]}
          color="#dcd3c1"
          lineWidth={1.3}
          dashed
          dashSize={1.8}
          gapSize={1.4}
        />

        <DrivewayFleet3D slots={activeDrivewaySlots} />

        {/* Right-Front Street Tree & Planter Bed beside 2-Car Driveway */}
        <StorybookTree pos={[13.2, 0.1, 34.2]} scale={0.95} tint="#98bc76" />
        <InkBox pos={[13.2, 0.35, 34.4]} size={[3.2, 0.45, 5.2]} color="#7f9e69" />

        {/* Tucked Blue Recycle (Grey Lid) & Dark-Green Trash Wheelie Bins on Left by Garage Jamb (matching photo!) */}
        <group position={[-7.85, 0.28, 24.0]} rotation={[0, 0.08, 0]}>
          <InkBox pos={[0, 1.18, 0]} size={[1.28, 2.25, 1.38]} color="#2f4336" />
          <InkBox pos={[0, 2.36, 0]} size={[1.38, 0.14, 1.48]} color="#384e3f" />
          <InkBox pos={[0, 0.22, -0.68]} size={[1.36, 0.42, 0.16]} color="#1f2328" />
        </group>
        <group position={[-8.62, 0.28, 25.45]} rotation={[0, 0.14, 0]}>
          <InkBox pos={[0, 1.18, 0]} size={[1.28, 2.25, 1.38]} color="#1e56b3" />
          <InkBox pos={[0, 2.36, 0]} size={[1.38, 0.14, 1.48]} color="#c4cbd3" />
          <InkBox pos={[0, 0.22, -0.68]} size={[1.36, 0.42, 0.16]} color="#1f2328" />
        </group>

        {/* Lush Hillside Greenery framing East Stairway & Side Walkway */}
        <StorybookTree pos={[-15.2, 3.8, 34.5]} scale={1.1} tint="#7fa864" />
        <StorybookTree pos={[-15.5, 6.8, 14.0]} scale={0.95} tint="#85ae69" />
        <StorybookTree pos={[14.5, 6.2, -10.5]} scale={0.85} tint="#7fa36a" />
      </group>

      {/* ================= LEVEL 1: GARAGE PODIUM, TWO-STAGE STAIRS & EDITABLE RETAINING WALLS ================= */}
      <group position={[0, 0, 0]}>
        <InkBox pos={[1.75, 0.14, 10.5]} size={[20.5, 0.28, 25.0]} color="#dfd8cb" />
        <InkBox pos={[-8.25, 3.9, 10.5]} size={[0.55, 7.4, 25.0]} color="#ccd7e0" />
        <InkBox pos={[11.75, 3.9, 10.5]} size={[0.55, 7.4, 25.0]} color="#ccd7e0" />
        {inspoToggles.garageInteriorStair ? (
          <>
            <InkBox pos={[-0.025, 3.9, -1.75]} size={[16.95, 7.4, 0.55]} color="#c4cfd8" />
            <InkBox pos={[10.225, 3.85, -1.86]} size={[3.55, 7.3, 0.32]} color="#c4cfd8" />
          </>
        ) : (
          <InkBox pos={[1.75, 3.9, -1.75]} size={[20.5, 7.4, 0.55]} color="#c4cfd8" />
        )}
        {/* Soft Blue-Grey Stucco Garage Front Piers, Header Lintel & Right Corner Plinth Block */}
        <InkBox pos={[-7.2, 3.9, 22.75]} size={[2.2, 7.4, 0.55]} color="#c3d0da" />
        <InkBox pos={[10.7, 3.9, 22.75]} size={[2.2, 7.4, 0.55]} color="#c3d0da" />
        <InkBox pos={[1.75, 7.0, 22.75]} size={[16.5, 1.2, 0.55]} color="#c3d0da" />
        <InkBox pos={[10.52, 0.94, 23.12]} size={[1.38, 1.36, 0.34]} color="#c7d4de" />

        {/* Crisp White Painted Wood Perimeter Garage Door Casing, Jamb Trim & Left Wireless Keypad */}
        <InkBox pos={[-5.97, 3.32, 22.85]} size={[0.26, 6.08, 0.42]} color="#f5f7f9" />
        <InkBox pos={[-6.06, 3.37, 23.06]} size={[0.32, 6.22, 0.09]} color="#fafbfc" />
        <InkBox pos={[9.47, 3.32, 22.85]} size={[0.26, 6.08, 0.42]} color="#f5f7f9" />
        <InkBox pos={[9.56, 3.37, 23.06]} size={[0.32, 6.22, 0.09]} color="#fafbfc" />
        <InkBox pos={[1.75, 6.29, 22.85]} size={[15.7, 0.24, 0.42]} color="#f5f7f9" />
        <InkBox pos={[1.75, 6.41, 23.06]} size={[15.94, 0.3, 0.1]} color="#fafbfc" />
        {/* Small white wireless keypad mounted on left white door casing */}
        <InkBox pos={[-6.07, 2.72, 23.13]} size={[0.13, 0.42, 0.07]} color="#edf1f4" />

        {/* Internal Galvanized Overhead J-Tracks & Auto Garage Opener Ceiling Light */}
        {[-5.86, 9.36].map((tx, idx) => (
          <group key={`gtrack-${idx}`}>
            <InkBox pos={[tx, 6.64, 17.8]} size={[0.1, 0.1, 8.2]} color="#909ba6" />
            <InkBox pos={[tx, 7.05, 14.2]} size={[0.08, 0.78, 0.08]} color="#7f8a94" />
          </group>
        ))}
        <InkBox
          pos={[1.75, 7.28, 16.5]}
          size={[2.6, 0.16, 0.65]}
          color="#f7f2e4"
          emissive="#ffd694"
          emissiveIntensity={garageState !== 'closed' ? 0.85 : 0.05}
        />
        <pointLight
          ref={garageWorkLightRef}
          position={[1.75, 6.8, 16.5]}
          color="#ffd89c"
          intensity={0}
          distance={18}
          decay={1.6}
        />

        {/* 4 Articulated Flush Horizontal Walnut-Plank Garage Door Sections (Click directly to inspect!) */}
        <group
          onClick={handleDirectDeviceClick('cover.garage_door', false)}
          {...pointerHandlers}
        >
          {[0, 1, 2, 3].map((secIdx) => (
            <group
              key={`gsec-${secIdx}`}
              ref={(el) => {
                garageSectionRefs.current[secIdx] = el;
              }}
              position={[1.75, 0.34 + (secIdx + 0.5) * 1.455, 22.86]}
            >
              <mesh material={garageSectionMaterials[secIdx]} castShadow receiveShadow>
                <boxGeometry args={[15.16, 1.45, 0.2]} />
                <Edges threshold={15} color="#3d2519" />
              </mesh>
              {/* Slim matte-black EPDM rubber bottom threshold seal on lowest section */}
              {secIdx === 0 && (
                <InkBox
                  pos={[0, -0.755, 0]}
                  size={[15.16, 0.07, 0.21]}
                  color="#1e2126"
                  edgeColor="#181a1e"
                />
              )}
            </group>
          ))}
        </group>

        {/* Wood Workbench Inside Garage */}
        <group position={[1.2, 0.4, 15.8]}>
          <InkBox pos={[0, 1.45, 0]} size={[7.6, 0.22, 2.4]} color="#c98e5b" />
          <InkBox pos={[-3.5, 0.72, 0]} size={[0.28, 1.44, 2.2]} color="#a66d43" />
          <InkBox pos={[3.5, 0.72, 0]} size={[0.28, 1.44, 2.2]} color="#a66d43" />
          <InkBox pos={[0, 0.55, 0]} size={[7.2, 0.16, 2.1]} color="#b87d4e" />
          <InkBox pos={[-1.8, 1.9, -0.3]} size={[1.6, 0.7, 1.2]} color="#4b79a1" />
          <InkBox pos={[1.6, 1.85, 0.1]} size={[1.5, 0.6, 1.1]} color="#d9824c" />
        </group>

        {/* Sheet-Metal Furnace & Insignia Dehumidifier on Concrete Blocks (East Garage Wall, clickable!) */}
        <group position={[-7.15, 0.28, 4.2]}>
          {/* Matte-steel furnace cabinet + upper plenum duct + white PVC condensate drain pipe */}
          <InkBox pos={[0, 2.2, 0]} size={[1.55, 4.4, 2.6]} color="#6f7880" />
          <InkBox pos={[0, 5.5, 0]} size={[1.25, 2.2, 1.9]} color="#909aa3" />
          <InkBox pos={[0.8, 1.55, 0.75]} size={[0.1, 2.8, 0.1]} color="#edf0f2" />
          <InkBox pos={[0.8, 2.95, 0.2]} size={[0.1, 0.1, 1.2]} color="#edf0f2" />
        </group>
        <group
          position={[-5.4, 0.28, 4.2]}
          onClick={handleDirectDeviceClick(GARAGE_DEHUMIDIFIER_ID, false)}
          {...pointerHandlers}
        >
          {/* Two concrete cinder blocks elevating the dehumidifier for gravity drainage to condensate pump */}
          <InkBox pos={[0, 0.2, -0.45]} size={[1.15, 0.4, 0.58]} color="#9e9c95" />
          <InkBox pos={[0, 0.2, 0.45]} size={[1.15, 0.4, 0.58]} color="#9e9c95" />
          {/* Ribbed warm-white Insignia dehumidifier body */}
          <InkBox pos={[0, 1.32, 0]} size={[1.1, 1.85, 1.55]} color="#f4f1ea" />
          {/* Top exhaust vent grille */}
          <InkBox pos={[0.12, 2.26, 0.18]} size={[0.62, 0.05, 0.88]} color="#4a5056" />
          {/* Recessed digital control panel + dark 2-digit display */}
          <InkBox pos={[-0.24, 2.26, 0]} size={[0.38, 0.04, 1.3]} color="#e5e0d5" />
          <InkBox pos={[-0.24, 2.29, 0]} size={[0.14, 0.03, 0.26]} color="#25282c" />
          {/* Energy Star blue corner sticker */}
          <InkBox pos={[-0.26, 2.29, -0.52]} size={[0.14, 0.02, 0.14]} color="#2b95d6" />
          {/* Live status LED (teal = compressor running, sage = plug on standby, dark = off) */}
          <InkBox
            pos={[-0.24, 2.3, 0.28]}
            size={[0.08, 0.04, 0.08]}
            color={dehumRunning ? '#39c6d6' : dehumPlugOn ? '#6bbf7b' : '#555555'}
            emissive={dehumRunning ? '#2bb3c4' : dehumPlugOn ? '#4fa862' : '#000000'}
            emissiveIntensity={dehumRunning ? 1.8 : dehumPlugOn ? 0.7 : 0}
          />
        </group>

        {/* ---- INSPO / FUTURE: DRY INTERIOR LAUNDRY/MUDROOM-TO-GARAGE STAIRCASE + RIVIAN NACS CHARGER ---- */}
        {inspoToggles.garageInteriorStair && (
          <group>
            {/* 13 Closed-Riser Warm Oak Steps descending North along West Garage wall from Laundry (Z=-4.2, Y=9.75) to Garage Floor (Z=+6.55, Y=0.28) */}
            {Array.from({ length: 13 }).map((_, i) => {
              const zStart = -4.2;
              const zEnd = 6.55;
              const treadD = (zEnd - zStart) / 13;
              const topStart = 8.0 + SPLIT_RISE;
              const riserH = (topStart - 0.28) / 14;
              const topY = topStart - (i + 1) * riserH;
              const zCenter = zStart + (i + 0.5) * treadD;
              const baseBottom = i < 3 ? 7.52 : 0.28;
              const baseH = Math.max(0.12, topY - baseBottom);
              return (
                <group key={`gar-stair-${i}`}>
                  <InkBox
                    pos={[10.05, baseBottom + baseH / 2, zCenter]}
                    size={[2.96, baseH, treadD]}
                    color="#efe4cf"
                  />
                  <InkBox
                    pos={[10.05, topY - 0.04, zCenter + 0.03]}
                    size={[3.02, 0.09, treadD + 0.08]}
                    color="#b87642"
                  />
                </group>
              );
            })}
            {/* Fire-rated garage stair cheek half-wall & matte-black steel handrail along inner (+8.48) stair edge */}
            <InkBox pos={[8.48, 2.08, 1.1]} size={[0.24, 3.6, 5.1]} color="#f5f7f9" />
            <InkBox
              pos={[8.58, 5.25, 2.55]}
              size={[0.11, 0.12, 8.7]}
              rotation={[0.56, 0, 0]}
              color="#26292e"
            />
            <InkBox pos={[8.58, 2.05, 6.32]} size={[0.12, 1.85, 0.12]} color="#26292e" />
            {/* Warm glowing stairwell wall sconce on West garage wall */}
            <InkBox
              pos={[11.38, 5.5, 2.2]}
              size={[0.16, 0.52, 0.3]}
              color="#fff3d1"
              emissive="#ffad42"
              emissiveIntensity={0.85}
            />
            {/* Hardwired Rivian / NACS Wall Charger on West Garage Front Pier */}
            <group position={[11.36, 3.85, 18.4]}>
              <InkBox pos={[0, 0, 0]} size={[0.28, 1.45, 0.95]} color="#262b30" />
              <InkBox
                pos={[-0.15, 0.1, 0]}
                size={[0.04, 0.95, 0.12]}
                color="#5fe08a"
                emissive="#2f9e44"
                emissiveIntensity={1.5}
              />
              <mesh position={[-0.18, -0.35, 0]} rotation={[0, Math.PI / 2, 0]}>
                <torusGeometry args={[0.38, 0.055, 8, 18]} />
                <meshStandardMaterial color="#1e2226" roughness={0.7} />
              </mesh>
            </group>
          </group>
        )}

        {/* ---- TWO-STAGE FRONT STAIRCASE (RETAINING WALLS ARE NOW EDITABLE ITEMS ON LEVEL 1!) ---- */}
        <group>
          {/* Lower Concrete Landing, Low Cheek Planter & Bluestone Steps meeting the Sidewalk/Apron */}
          <InkBox pos={[-12.0, 0.48, 48.6]} size={[4.1, 0.86, 3.6]} color="#9ea6aa" />
          <InkBox pos={[-12.0, 0.95, 48.6]} size={[4.25, 0.12, 3.75]} color="#b7bfc2" />
          <InkBox pos={[-12.1, 0.32, 51.1]} size={[4.2, 0.52, 1.5]} color="#a7afb3" />
          <InkBox pos={[-12.1, 0.18, 52.5]} size={[4.3, 0.28, 1.4]} color="#b8c0c3" />
          <InkBox pos={[-13.85, 1.15, 48.7]} size={[0.55, 1.4, 3.7]} color="#90989c" />

          {/* Lower Flight: 9 Grey Stone/Concrete Steps */}
          {Array.from({ length: 9 }).map((_, i) => {
            const sy = 0.85 + (i + 1) * 0.39;
            const sz = 46.1 - i * 1.12;
            return (
              <group key={`low-${i}`}>
                <InkBox pos={[-11.9, sy, sz]} size={[3.7, 0.18, 1.22]} color="#bcc4c7" />
                <InkBox pos={[-11.9, sy / 2, sz]} size={[3.5, sy, 1.12]} color="#dcdfe2" />
              </group>
            );
          })}

          {/* Flared concrete transition pad at base of stair retaining wall */}
          <InkBox pos={[-9.1, 0.22, 47.9]} size={[2.2, 0.22, 4.6]} color="#e5e0d4" />

          {/* Mid-Landing at Y=4.35 */}
          <InkBox pos={[-11.6, 2.2, 35.1]} size={[3.8, 4.4, 2.9]} color="#e5e9ec" />
          <InkBox pos={[-11.6, 4.45, 35.1]} size={[3.9, 0.2, 3.0]} color="#8d5e3f" />

          {/* Lower Matte-Black Metal Horizontal-Bar Railing */}
          {[45.8, 42.4, 39.0, 35.8].map((rz, idx) => {
            const postBaseY = 1.6 + idx * 0.95;
            return (
              <InkBox
                key={`lrp-${idx}`}
                pos={[-9.85, postBaseY + 1.4, rz]}
                size={[0.14, 2.8, 0.14]}
                color="#26292e"
              />
            );
          })}
          <InkBox
            pos={[-9.85, 4.75, 40.8]}
            size={[0.18, 0.14, 11.0]}
            rotation={[0.28, 0, 0]}
            color="#26292e"
          />
          <InkBox
            pos={[-9.85, 4.05, 40.8]}
            size={[0.12, 0.08, 11.0]}
            rotation={[0.28, 0, 0]}
            color="#26292e"
          />

          {/* Upper Flight: 7 Warm Walnut Wood Steps on a clean recessed sloped stringer */}
          <InkBox
            pos={[-11.4, 6.0, 30.2]}
            size={[2.4, 0.36, 7.6]}
            rotation={[0.45, 0, 0]}
            color="#704930"
          />
          {Array.from({ length: 7 }).map((_, i) => {
            const sy = 4.5 + (i + 1) * 0.49;
            const sz = 33.4 - i * 1.05;
            return (
              <InkBox
                key={`up-${i}`}
                pos={[-11.4, sy, sz]}
                size={[3.4, 0.22, 1.12]}
                color="#87583a"
              />
            );
          })}

          {/* Double Matte-Black Metal Horizontal-Bar Railings flanking Upper Wood Flight */}
          {[-13.2, -9.6].map((rx, sideIdx) => (
            <group key={`side-${sideIdx}`}>
              {[33.4, 30.0, 26.8].map((rz, idx) => {
                const py = 5.0 + idx * 1.45;
                return (
                  <InkBox
                    key={idx}
                    pos={[rx, py + 1.45, rz]}
                    size={[0.14, 2.9, 0.14]}
                    color="#26292e"
                  />
                );
              })}
              <InkBox
                pos={[rx, 8.15, 30.1]}
                size={[0.18, 0.14, 7.6]}
                rotation={[0.42, 0, 0]}
                color="#26292e"
              />
              <InkBox
                pos={[rx, 7.35, 30.1]}
                size={[0.12, 0.08, 7.6]}
                rotation={[0.42, 0, 0]}
                color="#26292e"
              />
            </group>
          ))}

          {/* Ghost reference outline of Level 2 Top Entry Porch when editing Level 1 retaining walls */}
          {editMode && editFloor === 1 && (
            <InkBox
              pos={[-10.9, 7.82, 24.6]}
              size={[5.4, 0.36, 3.6]}
              color="#87583a"
              opacity={0.45}
            />
          )}
        </group>

        <FloorEditableItems floor={1} floorWorldYRef={l1WorldYRef} />
      </group>

      {/* ================= LEVEL 2: MAIN FLOOR, EAST SIDE WALKWAY, PERGOLA/STAR & 30'×25' BACKYARD ================= */}
      <group ref={l2GroupRef} position={[0, 8, 0]} visible={!(editMode && editFloor === 1)}>
        {inspoToggles.garageInteriorStair ? (
          /* Level 2 Subfloor Slab framed cleanly around the [+8.45..+11.65] × [-4.2..+3.65] Laundry-to-Garage Stairwell Opening! */
          <>
            <InkBox pos={[-1.825, -0.25, 0]} size={[20.55, 0.5, 46.2]} color="#efe2ca" />
            <InkBox pos={[11.875, -0.25, 0]} size={[0.45, 0.5, 46.2]} color="#efe2ca" />
            <InkBox pos={[10.05, -0.25, -13.65]} size={[3.2, 0.5, 18.9]} color="#efe2ca" />
            <InkBox pos={[10.05, -0.25, 13.375]} size={[3.2, 0.5, 19.45]} color="#efe2ca" />
          </>
        ) : (
          <InkBox pos={[0, -0.25, 0]} size={[24.2, 0.5, 46.2]} color="#efe2ca" />
        )}

        {l2FloorPads.map((r) => {
          const [x0, x1, z0, z1] = r.bounds;
          const padRise = splitRiseAt(2, (x0 + x1) / 2, (z0 + z1) / 2);
          if (r.id === 'dining_room' && inspoToggles.garageInteriorStair) {
            return (
              <group key={r.id}>
                <InkBox pos={[4.025, 0.04, 2.6]} size={[8.85, 0.08, 11.2]} color={ROOM_FLOOR_COLORS.dining_room} />
                <InkBox pos={[10.025, 0.04, 5.925]} size={[3.15, 0.08, 4.55]} color={ROOM_FLOOR_COLORS.dining_room} />
              </group>
            );
          }
          if (r.id === 'laundry' && inspoToggles.garageInteriorStair) {
            return (
              <group key={r.id}>
                <InkBox pos={[6.025, padRise + 0.04, -5.25]} size={[4.85, 0.08, 4.1]} color={ROOM_FLOOR_COLORS.laundry} />
                <InkBox pos={[10.025, padRise + 0.04, -5.75]} size={[3.15, 0.08, 3.1]} color={ROOM_FLOOR_COLORS.laundry} />
                {/* Warm oak top-step bullnose nosing & sleek mudroom guardrail inside Laundry Room */}
                <InkBox pos={[10.015, padRise + 0.06, -4.18]} size={[3.13, 0.1, 0.22]} color="#b87642" />
                <InkBox pos={[8.45, padRise + 1.55, -3.72]} size={[0.16, 3.0, 1.08]} color="#26292e" />
                <InkBox pos={[8.45, padRise + 3.05, -3.72]} size={[0.22, 0.12, 1.14]} color="#b87642" />
              </group>
            );
          }
          return (
            <InkBox
              key={r.id}
              pos={[(x0 + x1) / 2, padRise + 0.04, (z0 + z1) / 2]}
              size={[x1 - x0, 0.08, z1 - z0]}
              color={ROOM_FLOOR_COLORS[r.id]}
            />
          );
        })}

        {/* INSPO / FUTURE: Exposed Walnut Structural Header Beam & 3 Warm Brass Pendants over 6-Seat Dining Table */}
        {inspoToggles.openPeninsulaKitchen && (
          <group>
            {(showFrontFull || fullWallsInEdit) && (
              <InkBox pos={[-0.5, 7.28, 2.55]} size={[0.62, 0.56, 11.4]} color="#8d5732" />
            )}
            {[1.7, 3.5, 5.3].map((pz, idx) => (
              <group
                key={`pen-pend-${idx}`}
                position={[inspoToggles.garageInteriorStair ? 2.4 : 3.8, 5.45, pz]}
              >
                <Line
                  points={[
                    [0, 0.18, 0],
                    [0, 1.75, 0],
                  ]}
                  color="#3a302a"
                  lineWidth={1.1}
                />
                <mesh castShadow>
                  <sphereGeometry args={[0.24, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.65]} />
                  <meshStandardMaterial
                    color="#f6efe0"
                    emissive={donutLivingOn || orbLivingOn ? '#ffb84d' : '#ffd996'}
                    emissiveIntensity={donutLivingOn || orbLivingOn ? 1.15 : 0.35}
                  />
                </mesh>
              </group>
            ))}
          </group>
        )}
        {/* Split-level central hallway oak flooring leading cleanly to the base of the stairs */}
        <InkBox pos={[-0.5, SPLIT_RISE + 0.04, -6.45]} size={[8.2, 0.08, 6.3]} color="#e5c89e" />

        {/* ================= SPLIT LEVEL: REAR SECTION 3 STEPS UP FROM THE DINING ROOM ================= */}
        {(() => {
          // Steps live in the dining room and END at the partition wall's dining-side face.
          const stepEnd = SPLIT_STEPS_END_Z;
          const nx0 = Math.max(-11.8, splitStepOpening.x - splitStepOpening.width / 2);
          const nx1 = Math.min(11.8, splitStepOpening.x + splitStepOpening.width / 2);
          const slabColor = '#e9dcc4';
          const riser = SPLIT_RISE / SPLIT_STEP_COUNT;
          return (
            <group>
              {/* Raised platform: the whole rear section, notched cleanly at X=[+8.45..+11.8], Z=[-4.2..-3.29] when Laundry-to-Garage Stair is active */}
              {inspoToggles.garageInteriorStair ? (
                <>
                  <InkBox
                    pos={[-1.675, SPLIT_RISE / 2, (SPLIT_FRONT_Z + SPLIT_REAR_Z) / 2]}
                    size={[20.25, SPLIT_RISE, SPLIT_FRONT_Z - SPLIT_REAR_Z]}
                    color={slabColor}
                  />
                  <InkBox
                    pos={[10.125, SPLIT_RISE / 2, (-4.2 + SPLIT_REAR_Z) / 2]}
                    size={[3.35, SPLIT_RISE, -4.2 - SPLIT_REAR_Z]}
                    color={slabColor}
                  />
                </>
              ) : (
                <InkBox
                  pos={[0, SPLIT_RISE / 2, (SPLIT_FRONT_Z + SPLIT_REAR_Z) / 2]}
                  size={[23.6, SPLIT_RISE, SPLIT_FRONT_Z - SPLIT_REAR_Z]}
                  color={slabColor}
                />
              )}
              {/* Raised oak threshold through the opening (top of the last riser) */}
              <InkBox
                pos={[(nx0 + nx1) / 2, SPLIT_RISE / 2, (stepEnd + SPLIT_FRONT_Z) / 2]}
                size={[nx1 - nx0, SPLIT_RISE, stepEnd - SPLIT_FRONT_Z]}
                color="#d6ab7c"
              />
              {/* 3 warm oak steps in the dining room (2 treads + final riser onto the threshold) */}
              {Array.from({ length: SPLIT_STEP_COUNT - 1 }).map((_, i) => {
                const top = riser * (i + 1);
                // Front (dining-side, +Z) edge of tread i; the highest tread butts against the wall.
                const zf = stepEnd + (SPLIT_STEP_COUNT - 1 - i) * SPLIT_STEP_TREAD;
                return (
                  <group key={`split-step-${i}`}>
                    <InkBox
                      pos={[(nx0 + nx1) / 2, top / 2, zf - SPLIT_STEP_TREAD / 2]}
                      size={[nx1 - nx0, top, SPLIT_STEP_TREAD]}
                      color="#d6ab7c"
                    />
                    <InkBox
                      pos={[(nx0 + nx1) / 2, top - 0.04, zf - SPLIT_STEP_TREAD / 2 + 0.04]}
                      size={[nx1 - nx0 + 0.04, 0.08, SPLIT_STEP_TREAD + 0.08]}
                      color="#c48352"
                    />
                  </group>
                );
              })}
              {/* Oak nosing on the top step edge */}
              <InkBox
                pos={[(nx0 + nx1) / 2, SPLIT_RISE - 0.04, stepEnd - 0.04]}
                size={[nx1 - nx0 + 0.04, 0.08, 0.16]}
                color="#c48352"
              />
            </group>
          );
        })()}

        {/* ================= EAST (-X) SIDE WALKWAY: FLAGSTONES -> 3 WOOD STEPS -> REDWOOD DECKING ================= */}
        <group>
          {/* 1. Rear East Flagstone Walkway (Z = -22.9 to -2.2, stepped 0.85' below deck grade) */}
          <InkBox pos={[-13.4, -1.08, -12.5]} size={[2.9, 0.45, 20.8]} color="#cfc6b4" />
          {/* Two flagstone corner steps rising smoothly to Backyard Patio at Z = -22.9 */}
          <InkBox pos={[-13.4, -0.56, -21.9]} size={[2.75, 0.28, 0.95]} color="#96a09e" />
          <InkBox pos={[-13.4, -0.28, -22.6]} size={[2.75, 0.28, 0.85]} color="#859294" />
          {/* Mortar bed & Voronoi polygonal flagstones along East walkway */}
          <mesh
            position={[0, -0.86, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={siteGeos.eastWalkMortar}
            receiveShadow
          >
            <meshStandardMaterial color="#d8d0c0" roughness={0.93} />
          </mesh>
          {siteGeos.eastWalkVoronoiStones.map((cell, idx) => (
            <mesh
              key={`ew-${idx}`}
              position={[0, -0.82, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              geometry={cell.geometry}
              receiveShadow
            >
              <meshStandardMaterial color={cell.color} roughness={0.89} />
              <Edges threshold={15} color="#3b322a" />
            </mesh>
          ))}
          {/* Outer East Cream Stucco Parapet Wall beside Flagstone Section (real photo uploaded_media_3!) */}
          <InkBox pos={[-14.9, 0.48, -11.5]} size={[0.38, 2.8, 22.8]} color="#efe4ce" />
          {/* White Downspout Pipe on East House Wall (seen in uploaded_media_3!) */}
          <InkBox pos={[-11.98, 3.6, -7.8]} size={[0.16, 7.6, 0.16]} color="#e8edf0" />

          {/* 2. Three Warm Redwood / Mahogany Transition Steps rising from Flagstones to Wood Deck (Z = -2.1..-0.4) */}
          <InkBox pos={[-13.42, -0.66, -2.05]} size={[2.8, 0.26, 0.82]} color="#7b4f34" />
          <InkBox pos={[-13.42, -0.42, -1.3]} size={[2.8, 0.26, 0.82]} color="#87583a" />
          <InkBox pos={[-13.42, -0.18, -0.55]} size={[2.8, 0.26, 0.82]} color="#915f40" />

          {/* 3. Long Redwood Plank Side Deck Walkway (Z = -0.2 forward to Z = +22.8 Front Entry Porch!) */}
          <InkBox pos={[-13.45, -0.18, 11.3]} size={[2.95, 0.36, 23.0]} color="#87583a" />
          {/* Lateral Decking Plank Score Lines */}
          {Array.from({ length: 13 }).map((_, idx) => {
            const pz = 0.8 + idx * 1.7;
            return (
              <Line
                key={`dp-${idx}`}
                points={[
                  [-14.85, 0.02, pz],
                  [-12.02, 0.02, pz],
                ]}
                color="#5c3b26"
                lineWidth={0.9}
              />
            );
          })}
          {/* Support Posts under Raised East Side Deck */}
          {[2.0, 8.5, 15.0, 21.2].map((pz, idx) => (
            <InkBox
              key={`edp-${idx}`}
              pos={[-14.65, -1.75, pz]}
              size={[0.36, 3.2, 0.36]}
              color="#6e472f"
            />
          ))}
          {/* Matte-Black Horizontal-Bar Metal Guardrail running along East Side Deck to Front Porch */}
          {[0.2, 4.8, 9.4, 14.0, 18.6, 22.8].map((pz, idx) => (
            <InkBox
              key={`erp-${idx}`}
              pos={[-14.82, 1.5, pz]}
              size={[0.13, 2.95, 0.13]}
              color="#26292e"
            />
          ))}
          <InkBox pos={[-14.82, 2.95, 11.5]} size={[0.16, 0.12, 22.8]} color="#26292e" />
          <InkBox pos={[-14.82, 2.1, 11.5]} size={[0.1, 0.07, 22.8]} color="#26292e" />
          <InkBox pos={[-14.82, 1.25, 11.5]} size={[0.1, 0.07, 22.8]} color="#26292e" />
        </group>

        {/* ---- FRONT ENTRY PORCH, BLACK BALCONY RAILING, BLUE POT & CEDAR PERGOLA ---- */}
        <group>
          {/* Cantilevered Wood Entry Porch Landing (meets East side deck walkway seamlessly at X=-14.9..-12!) */}
          <InkBox pos={[-11.55, -0.18, 24.6]} size={[6.7, 0.36, 3.6]} color="#87583a" />
          <InkBox pos={[-8.4, -2.0, 26.1]} size={[0.55, 3.6, 0.55]} color="#9e6840" />
          {/* Matte-black horizontal-bar porch balcony railing */}
          <InkBox pos={[-8.9, 1.55, 26.3]} size={[1.3, 3.0, 0.14]} color="#26292e" />
          <InkBox pos={[-8.3, 1.55, 24.6]} size={[0.14, 3.0, 3.4]} color="#26292e" />
          <InkBox pos={[-14.82, 1.55, 24.6]} size={[0.14, 3.0, 3.6]} color="#26292e" />
          <InkBox pos={[-14.0, 1.55, 26.3]} size={[1.7, 3.0, 0.14]} color="#26292e" />
          {/* Cobalt-blue glazed planter pot on front porch corner */}
          <mesh position={[-8.85, 0.65, 25.45]} castShadow>
            <cylinderGeometry args={[0.48, 0.36, 1.25, 12]} />
            <meshStandardMaterial color="#24478f" roughness={0.55} />
            <Edges threshold={22} color={INK} />
          </mesh>
          <mesh position={[-8.85, 1.55, 25.45]} castShadow>
            <dodecahedronGeometry args={[0.55, 1]} />
            <meshStandardMaterial color="#6d9b58" roughness={0.9} />
            <Edges threshold={28} color={INK} />
          </mesh>

          {/* Warm Cedar/Redwood Entryway Pergola */}
          {!editMode || fullWallsInEdit ? (
            <group>
              <InkBox pos={[-13.4, 3.75, 26.1]} size={[0.44, 7.5, 0.44]} color="#a9683d" />
              <InkBox pos={[-8.5, 3.75, 26.1]} size={[0.44, 7.5, 0.44]} color="#a9683d" />
              <InkBox pos={[-13.4, 3.75, 23.15]} size={[0.42, 7.5, 0.42]} color="#a9683d" />
              <InkBox pos={[-13.4, 7.55, 24.8]} size={[0.38, 0.48, 4.4]} color="#b57145" />
              <InkBox pos={[-8.5, 7.55, 24.8]} size={[0.38, 0.48, 4.4]} color="#b57145" />
              {[23.1, 23.75, 24.4, 25.05, 25.7, 26.35, 26.95].map((rz, idx) => (
                <InkBox
                  key={idx}
                  pos={[-10.8, 7.92, rz]}
                  size={[6.8, 0.34, 0.22]}
                  color="#c27b4d"
                />
              ))}
              <InkBox
                pos={[-7.85, 5.4, 23.12]}
                size={[0.36, 0.62, 0.28]}
                color="#fff0c4"
                emissive={drivewayStringsOn || starFrontOn ? '#ffaa33' : '#ffd98a'}
                emissiveIntensity={0.9}
              />
            </group>
          ) : null}

          <mesh position={[-6.0, 0.72, 23.08]} material={addressPlaqueMaterials} castShadow>
            <boxGeometry args={[0.98, 0.46, 0.1]} />
            <Edges threshold={15} color={INK} />
          </mesh>
        </group>

        {/* ---- LARGE 5-POINTED FRONT FACADE STAR LIGHT (Tap to toggle, hold for menu!) ---- */}
        {(!editMode || fullWallsInEdit) && (
          <FrontFacadeStar3D
            pos={[7.6, 4.25, 23.16]}
            isOn={starFrontOn}
            interactive={!editMode}
            onPointerDown={handleDirectLightPointerDown('switch.tp_link_smart_plug_0d7a_plug_2')}
            onClick={handleDirectDeviceClick('switch.tp_link_smart_plug_0d7a_plug_2', true)}
          />
        )}

        {/* Dynamic Outer Walls with Automatic Doorway & Window Carving */}
        <DynamicCutawayWall floor={2} x={0} z={22.8} width={24.0} depth={0.45} normal={[0, 1]} />
        <DynamicCutawayWall floor={2} x={0} z={-22.8} width={24.0} depth={0.45} normal={[0, -1]} minH={2.1 + SPLIT_RISE} />
        <DynamicCutawayWall
          floor={2}
          x={-11.8}
          z={0}
          width={0.45}
          depth={46.0}
          alongZ
          normal={[-1, 0]}
        />
        <DynamicCutawayWall
          floor={2}
          x={11.8}
          z={0}
          width={0.45}
          depth={46.0}
          alongZ
          normal={[1, 0]}
        />

        {/* Central Interior Staircase (12 closed-riser oak steps climbing from split-level hall z=-9.6 up to Level 3 landing z=-19.5) */}
        {(() => {
          const stepCount = 12;
          const zStart = -9.6;
          const zEnd = -19.5;
          const treadD = (zStart - zEnd) / stepCount;
          const riserH = (8.0 - SPLIT_RISE) / (stepCount + 1);
          return (
            <group>
              {Array.from({ length: stepCount }).map((_, i) => {
                const topY = SPLIT_RISE + (i + 1) * riserH;
                const zCenter = zStart - (i + 0.5) * treadD;
                return (
                  <group key={`l2-stair-${i}`}>
                    {/* Closed riser + solid step block */}
                    <InkBox
                      pos={[0, SPLIT_RISE + ((i + 1) * riserH) / 2, zCenter]}
                      size={[3.38, (i + 1) * riserH, treadD]}
                      color="#cfa172"
                    />
                    {/* Warm stained oak tread with subtle front nosing */}
                    <InkBox
                      pos={[0, topY - 0.04, zCenter + 0.04]}
                      size={[3.42, 0.09, treadD + 0.09]}
                      color="#b87642"
                    />
                  </group>
                );
              })}
              {/* Wall-mounted oak handrail on right (+X) stairwell wall (shown when full walls are up) */}
              {(!dollhouse || fullWallsInEdit) && (
                <group position={[1.58, SPLIT_RISE + 4.95, -14.55]} rotation={[0.53, 0, 0]}>
                  <InkBox pos={[0, 0, 0]} size={[0.12, 0.14, 11.2]} color="#9e6234" />
                </group>
              )}
            </group>
          );
        })()}

        {/* 3D Smart Lamp Meshes (Tap to toggle, press & hold for brightness menu!) */}
        <mesh
          position={[donutLivingPos[0], donutLivingPos[1] - 0.4, donutLivingPos[2]]}
          rotation={[Math.PI / 5, 0.3, 0]}
          onPointerDown={handleDirectLightPointerDown('light.lamp_donut_living')}
          onClick={handleDirectDeviceClick('light.lamp_donut_living', true)}
          {...pointerHandlers}
        >
          <torusGeometry args={[0.48, 0.22, 14, 24]} />
          <meshStandardMaterial
            color={donutLivingOn ? '#ff8c2b' : '#d6a47c'}
            emissive={donutLivingOn ? '#ff7b00' : '#000000'}
            emissiveIntensity={donutLivingOn ? 1.3 : 0}
          />
        </mesh>
        <group
          position={[orbLivingPos[0], 0, orbLivingPos[2]]}
          onPointerDown={handleDirectLightPointerDown('light.lamp_orb_living')}
          onClick={handleDirectDeviceClick('light.lamp_orb_living', true)}
          {...pointerHandlers}
        >
          <InkBox pos={[0, 1.6, 0]} size={[0.2, 3.2, 0.2]} color="#5c493b" />
          <mesh position={[0, 3.5, 0]}>
            <sphereGeometry args={[0.62, 16, 16]} />
            <meshStandardMaterial
              color="#fff6e0"
              emissive={orbLivingOn ? '#ffc65c' : '#000000'}
              emissiveIntensity={orbLivingOn ? 1.2 : 0}
            />
          </mesh>
        </group>

        {/* Editable Windows, Doors, Walls, Counters, Balcony Pillars/Bench & Backyard Furniture */}
        <FloorEditableItems floor={2} floorWorldYRef={l2WorldYRef} />

        {/* ================= 30' × 25' BACKYARD: POLYGONAL VORONOI FLAGSTONES, LAWN, GRAVEL & FENCES ================= */}
        <group>
          {/* Backyard Base Garden Plate */}
          <InkBox pos={[0, -0.26, -35.5]} size={[30.4, 0.46, 25.4]} color="#d8cbb5" receiveShadow />

          {/* 1. Single Seamless Lush Green Turf Lawn Mesh (underneath curved patio apron — zero seam lines!) */}
          <mesh
            position={[0, 0.0, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={siteGeos.lawnSlab}
            receiveShadow
          >
            <meshStandardMaterial color="#6ca352" roughness={0.93} />
            <Edges threshold={18} color={INK} />
          </mesh>

          {/* 2. Dark Grey River-Rock Gravel Zone along West Fence */}
          <InkBox pos={[10.6, 0.02, -39.0]} size={[8.2, 0.08, 17.6]} color="#6d757c" receiveShadow />
          <InkBox pos={[6.48, 0.07, -41.2]} size={[0.1, 0.1, 13.0]} color="#495057" />

          {/* 3. Irregular Multi-Sided Voronoi Polygonal Flagstone Patio (curved border + jigsaw stone polygons!) */}
          <mesh
            position={[0, 0.025, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            geometry={siteGeos.patioMortarBed}
            receiveShadow
          >
            <meshStandardMaterial color="#d8d0c0" roughness={0.93} />
            <Edges threshold={18} color="#7c7366" />
          </mesh>
          {siteGeos.patioVoronoiStones.map((cell, idx) => (
            <mesh
              key={`ps-${idx}`}
              position={[0, 0.05, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
              geometry={cell.geometry}
              receiveShadow
            >
              <meshStandardMaterial color={cell.color} roughness={0.89} />
              <Edges threshold={15} color="#3b322a" />
            </mesh>
          ))}

          {/* Concrete Sliding-Door Patio Steps up to the raised split-level threshold + Doormat + Potted Bush + Hose Reel */}
          <InkBox pos={[6.8, SPLIT_RISE / 2, -23.4]} size={[5.2, SPLIT_RISE, 1.0]} color="#b4babd" />
          <InkBox pos={[6.8, (SPLIT_RISE * 2) / 6, -24.3]} size={[5.4, (SPLIT_RISE * 2) / 3, 0.85]} color="#aab0b3" />
          <InkBox pos={[6.8, SPLIT_RISE / 6, -25.1]} size={[5.6, SPLIT_RISE / 3, 0.8]} color="#a3a9ac" />
          <InkBox pos={[6.8, SPLIT_RISE + 0.03, -23.4]} size={[3.2, 0.06, 0.8]} color="#b58354" />
          <mesh position={[3.45, 0.55, -23.55]} castShadow>
            <cylinderGeometry args={[0.52, 0.38, 1.0, 12]} />
            <meshStandardMaterial color="#6b4b37" roughness={0.9} />
            <Edges threshold={22} color={INK} />
          </mesh>
          <mesh position={[3.45, 1.7, -23.55]} castShadow>
            <dodecahedronGeometry args={[0.95, 1]} />
            <meshStandardMaterial color="#588446" roughness={0.9} />
            <Edges threshold={28} color={INK} />
          </mesh>
          <mesh position={[11.1, 3.6, -23.16]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <cylinderGeometry args={[0.55, 0.55, 0.38, 14]} />
            <meshStandardMaterial color="#2a2d32" roughness={0.85} />
            <Edges threshold={24} color={INK} />
          </mesh>

          {/* 3 Dark Cylindrical Rear Wall Sconces under Balcony Overhang */}
          {(!dollhouse || fullWallsInEdit) &&
            [2.2, -1.8, -7.8].map((sx, idx) => (
              <InkBox
                key={idx}
                pos={[sx, 5.6, -23.1]}
                size={[0.32, 0.65, 0.28]}
                color="#332b26"
                emissive={backyardStringsOn ? '#ffad42' : '#000000'}
                emissiveIntensity={backyardStringsOn ? 0.5 : 0}
              />
            ))}

          {/* Cluster of Ceramic Pots on Grey Gravel Bed beside Rattan Chair */}
          {[
            { pos: [8.8, -45.8], r: 0.45, h: 0.85, pot: '#cbd2cc', leaf: '#6d945a' },
            { pos: [9.9, -46.1], r: 0.42, h: 0.8, pot: '#d5d9d2', leaf: '#7ca368' },
            { pos: [8.2, -44.9], r: 0.36, h: 0.68, pot: '#567357', leaf: '#82aa6c' },
          ].map((p, idx) => (
            <group key={idx} position={[p.pos[0], 0.05, p.pos[1]]}>
              <mesh position={[0, p.h / 2, 0]} castShadow>
                <cylinderGeometry args={[p.r, p.r * 0.75, p.h, 12]} />
                <meshStandardMaterial color={p.pot} roughness={0.85} />
                <Edges threshold={22} color={INK} />
              </mesh>
              <mesh position={[0, p.h + 0.32, 0]} castShadow>
                <dodecahedronGeometry args={[p.r * 0.95, 1]} />
                <meshStandardMaterial color={p.leaf} roughness={0.9} />
              </mesh>
            </group>
          ))}

          {/* Camera-Aware Backyard Perimeter Walls, Jasmine Fence & Backdrop Trees */}
          <BackyardCutawayPerimeter dollhouse={dollhouse} editMode={editMode} />
        </group>

        {/* Low-Pitched Coastal Slate Front Roof Eave (replaced cleanly when Stepped L3 + Front Bay Roof Deck is active!) */}
        {showFrontFull && !inspoToggles.steppedL3AndRoofDeck && (
          <group position={[0, 7.6, 0]}>
            <mesh geometry={frontRoofGeo} castShadow receiveShadow>
              <meshStandardMaterial color="#64707c" roughness={0.86} side={THREE.DoubleSide} />
              <Edges threshold={12} color={INK} />
            </mesh>
            <InkBox pos={[0, 0.05, 23.72]} size={[25.6, 0.36, 0.25]} color="#eef3f7" />
          </group>
        )}
      </group>

      {/* ================= LEVEL 3: SET-BACK UPPER FLOOR & OVERHANGING BALCONY ================= */}
      <group
        ref={l3GroupRef}
        position={[0, 16, 0]}
        visible={!(editMode && editFloor !== null && editFloor < 3)}
      >
        {/* Level 3 Subfloor Slab — framed cleanly around the [-1.72..+1.72] × [-19.5..-10.6] stairwell opening! */}
        <InkBox pos={[-6.91, -0.25, -11.5]} size={[10.38, 0.5, 23.2]} color="#efe2ca" />
        <InkBox pos={[6.91, -0.25, -11.5]} size={[10.38, 0.5, 23.2]} color="#efe2ca" />
        <InkBox pos={[0, -0.25, -5.25]} size={[3.44, 0.5, 10.7]} color="#efe2ca" />
        <InkBox pos={[0, -0.25, -21.3]} size={[3.44, 0.5, 3.6]} color="#efe2ca" />
        {inspoToggles.steppedL3AndRoofDeck && (
          /* Stepped +293 sq ft Level 3 Forward Subfloor Slab (Z = +0.1 .. +12.2, maxing Brisbane 0.72 FAR!) */
          <InkBox pos={[0, -0.25, 6.15]} size={[24.2, 0.5, 12.1]} color="#efe2ca" />
        )}

        {/* Level 3 Finished Room & Hallway Floor Pads (carved around the open stairwell shaft) */}
        {inspoToggles.steppedL3AndRoofDeck ? (
          <>
            {/* Kid Bedroom #1 (Rear-East: main floor + rear sliding closet pocket) */}
            <InkBox pos={[-6.75, 0.05, -14.15]} size={[9.7, 0.08, 10.7]} color="#d9b384" />
            <InkBox pos={[-8.2, 0.05, -21.05]} size={[6.8, 0.08, 3.1]} color="#d9b384" />
            {/* Kid Bedroom #2 / Nursery (Mid-East) */}
            <InkBox pos={[-6.9, 0.05, -3.65]} size={[9.4, 0.08, 10.3]} color="#dfbe8f" />
            {/* Sam's Top-Floor SF Bay-View Sky Office (Front-East corner overlooking Roof Terrace) */}
            <InkBox pos={[-6.9, 0.05, 6.65]} size={[9.4, 0.08, 10.3]} color="#d6a874" />
            {/* Top-of-stairs landing, stair hall & central Walk-Out Gallery Hall to Roof Terrace */}
            <InkBox pos={[0, 0.05, -21.05]} size={[9.6, 0.08, 3.1]} color="#b0845b" />
            <InkBox pos={[0, 0.06, -19.58]} size={[3.44, 0.1, 0.24]} color="#d69c63" />
            <InkBox pos={[3.35, 0.05, -15.05]} size={[2.9, 0.08, 8.9]} color="#b0845b" />
            <InkBox pos={[1.3, 0.05, -8.9]} size={[7.0, 0.08, 3.4]} color="#b0845b" />
            <InkBox pos={[-0.7, 0.05, 2.3]} size={[3.0, 0.08, 19.0]} color="#b0845b" />
            {/* Kids' Hall Bathroom (Rear-West) + Clara's Expanded 6.8'×9.4' Spa Master En-Suite (Mid-West) */}
            <InkBox pos={[8.2, 0.05, -18.1]} size={[6.8, 0.08, 9.0]} color={ROOM_FLOOR_COLORS.upstairs_bath} />
            <InkBox pos={[8.2, 0.05, -8.9]} size={[6.8, 0.08, 9.4]} color="#cfe0dc" />
            {/* Clara's Curbless Frameless Glass Walk-In Rain Shower (SW corner, wide-open North-West entry off central aisle!) */}
            <group>
              <InkBox pos={[10.15, 0.11, -11.75]} size={[2.8, 0.1, 3.4]} color="#e5dccb" />
              <InkBox pos={[8.76, 3.25, -12.55]} size={[0.08, 6.3, 1.8]} color="#a7d2db" opacity={0.44} />
              <InkBox pos={[8.76, 6.42, -12.55]} size={[0.12, 0.1, 1.84]} color="#26292e" />
              <InkBox pos={[10.95, 6.35, -11.8]} size={[1.15, 0.08, 0.08]} color="#c99b49" />
              <mesh position={[10.45, 6.26, -11.8]} castShadow>
                <cylinderGeometry args={[0.42, 0.42, 0.07, 16]} />
                <meshStandardMaterial color="#c99b49" roughness={0.4} metalness={0.5} />
                <Edges threshold={24} color={INK} />
              </mesh>
            </group>
            {/* Front-West Master Suite + Walk-In Dressing Gallery (signature rich walnut floor) */}
            <InkBox pos={[2.8, 0.05, -5.7]} size={[4.0, 0.08, 3.0]} color={ROOM_FLOOR_COLORS.bedroom} />
            <InkBox pos={[6.2, 0.05, 3.8]} size={[10.8, 0.08, 16.0]} color={ROOM_FLOOR_COLORS.bedroom} />
          </>
        ) : (
          <>
            {/* Bedroom (rectangular main floor + rear-East closet pocket) */}
            <InkBox pos={[-6.75, 0.05, -9.95]} size={[9.7, 0.08, 19.1]} color={ROOM_FLOOR_COLORS.bedroom} />
            <InkBox pos={[-8.2, 0.05, -21.05]} size={[6.8, 0.08, 3.1]} color={ROOM_FLOOR_COLORS.bedroom} />
            {/* Top-of-stairs landing (dark walnut wood + oak top-step bullnose nosing) */}
            <InkBox pos={[0, 0.05, -21.05]} size={[9.6, 0.08, 3.1]} color="#b0845b" />
            <InkBox pos={[0, 0.06, -19.58]} size={[3.44, 0.1, 0.24]} color="#d69c63" />
            {/* Upstairs Bathroom tile floor */}
            <InkBox pos={[8.2, 0.05, -18.1]} size={[6.8, 0.08, 9.0]} color={ROOM_FLOOR_COLORS.upstairs_bath} />
            {/* Sam's Office L-shaped walnut floor (narrow hall + closet bay + full-width front expansion) */}
            <InkBox pos={[3.35, 0.05, -15.05]} size={[2.9, 0.08, 8.9]} color="#c99667" />
            <InkBox pos={[8.2, 0.05, -12.1]} size={[6.8, 0.08, 3.0]} color="#c99667" />
            <InkBox pos={[4.85, 0.05, -5.5]} size={[13.5, 0.08, 10.2]} color={ROOM_FLOOR_COLORS.sam_s_office} />
          </>
        )}
        {/* Signature dark-green rear landing interior accent wall panels flanking the balcony glass door */}
        <InkBox pos={[3.2, 1.0, -22.54]} size={[3.1, 2.0, 0.06]} color="#2f4f3e" />
        <InkBox pos={[-3.05, 1.0, -22.54]} size={[3.4, 2.0, 0.06]} color="#2f4f3e" />

        <DynamicCutawayWall
          floor={3}
          x={0}
          z={l3FrontZ}
          width={24.0}
          depth={0.45}
          minH={inspoToggles.steppedL3AndRoofDeck ? 2.45 : 4.9}
          normal={[0, 1]}
        />
        <DynamicCutawayWall floor={3} x={0} z={-22.8} width={24.0} depth={0.45} normal={[0, -1]} />
        <DynamicCutawayWall
          floor={3}
          x={-11.8}
          z={inspoToggles.steppedL3AndRoofDeck ? -5.4 : -11.5}
          width={0.45}
          depth={inspoToggles.steppedL3AndRoofDeck ? 35.2 : 23.0}
          alongZ
          normal={[-1, 0]}
        />
        <DynamicCutawayWall
          floor={3}
          x={11.8}
          z={inspoToggles.steppedL3AndRoofDeck ? -5.4 : -11.5}
          width={0.45}
          depth={inspoToggles.steppedL3AndRoofDeck ? 35.2 : 23.0}
          alongZ
          normal={[1, 0]}
        />

        {/* 3D Smart Lamp Meshes on Level 3 (Tap to toggle, press & hold for brightness menu!) */}
        {/* Bedroom Lamp (Innr AE 262) — tall cream linen drum-shade table lamp */}
        <group
          position={[roundBedPos[0], inspoToggles.steppedL3AndRoofDeck ? 1.45 : 1.9, roundBedPos[2]]}
          onPointerDown={handleDirectLightPointerDown('light.lamp_round_bedroom')}
          onClick={handleDirectDeviceClick('light.lamp_round_bedroom', true)}
          {...pointerHandlers}
        >
          <mesh position={[0, 0.28, 0]} castShadow>
            <cylinderGeometry args={[0.16, 0.24, 0.56, 14]} />
            <meshStandardMaterial color="#e8dfd0" roughness={0.75} />
            <Edges threshold={20} color={INK} />
          </mesh>
          <mesh position={[0, 0.98, 0]} castShadow>
            <cylinderGeometry args={[0.52, 0.56, 1.05, 18]} />
            <meshStandardMaterial
              color={roundBedOn ? '#fff3d6' : '#f4eee2'}
              emissive={roundBedOn ? '#ffc45e' : '#000000'}
              emissiveIntensity={roundBedOn ? 1.25 : 0}
              roughness={0.85}
            />
            <Edges threshold={22} color={INK} />
          </mesh>
        </group>

        {/* Bedroom Dresser Dome Lamp (light.lamp_woven) */}
        <group
          position={[wovenBedPos[0], inspoToggles.steppedL3AndRoofDeck ? 1.45 : 2.8, wovenBedPos[2]]}
          onPointerDown={handleDirectLightPointerDown('light.lamp_woven')}
          onClick={handleDirectDeviceClick('light.lamp_woven', true)}
          {...pointerHandlers}
        >
          <mesh position={[0, 0.2, 0]} castShadow>
            <cylinderGeometry args={[0.12, 0.18, 0.4, 12]} />
            <meshStandardMaterial color="#efe8dc" roughness={0.8} />
          </mesh>
          <mesh position={[0, 0.48, 0]} castShadow>
            <sphereGeometry args={[0.38, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial
              color="#fff6e3"
              emissive={wovenBedOn ? '#ffb84d' : '#000000'}
              emissiveIntensity={wovenBedOn ? 1.15 : 0}
            />
          </mesh>
        </group>

        {/* Bedroom Architectural Details (3-Blade Walnut Ceiling Fan, Botanical Prints, Tower Fan, Leaning Mirror) */}
        {/* Sculpted 3-blade walnut ceiling fan over bed */}
        <group
          position={
            inspoToggles.steppedL3AndRoofDeck ? [6.6, 7.05, 5.0] : [-6.7, 7.05, -7.8]
          }
        >
          <mesh position={[0, 0.22, 0]}>
            <cylinderGeometry args={[0.1, 0.1, 0.45, 10]} />
            <meshStandardMaterial color="#5c3921" roughness={0.7} />
          </mesh>
          <mesh position={[0, -0.08, 0]}>
            <sphereGeometry args={[0.34, 14, 12]} />
            <meshStandardMaterial color="#f5f0e6" roughness={0.5} />
          </mesh>
          {[0, 120, 240].map((deg) => (
            <group key={deg} rotation={[0, (deg * Math.PI) / 180, 0]}>
              <InkBox pos={[1.35, 0.02, 0]} size={[2.3, 0.07, 0.36]} color="#6b4125" />
            </group>
          ))}
        </group>

        {/* Motorized Yoolax Roller Shade inside Front Bay View Window (Tap = toggle, hold = settings) */}
        <BedroomRollerShade3D
          pos={inspoToggles.steppedL3AndRoofDeck ? [-6.9, 0, 11.68] : [-6.8, 0, -0.52]}
          width={inspoToggles.steppedL3AndRoofDeck ? 6.5 : 6.95}
          onPointerDown={handleDirectLightPointerDown(BEDROOM_BLINDS_ID)}
          onClick={handleDirectDeviceClick(BEDROOM_BLINDS_ID, true)}
          pointerHandlers={pointerHandlers}
        />

        {!inspoToggles.steppedL3AndRoofDeck && (
          <>
            {/* 3 framed botanical art prints on East wall near window */}
            <InkBox pos={[-11.54, 4.3, -3.1]} size={[0.08, 1.35, 2.0]} color="#f5f0e4" />
            <InkBox pos={[-11.54, 5.45, -2.55]} size={[0.08, 0.85, 0.85]} color="#35495e" />
            <InkBox pos={[-11.54, 5.45, -3.6]} size={[0.08, 0.85, 0.72]} color="#35495e" />

            {/* Sleek charcoal tower fan beside the far-right corner lamp table */}
            <group position={[-3.85, 0, -1.25]}>
              <mesh position={[0, 0.12, 0]} castShadow>
                <cylinderGeometry args={[0.48, 0.52, 0.24, 16]} />
                <meshStandardMaterial color="#3c4047" roughness={0.65} />
              </mesh>
              <mesh position={[0, 1.65, 0]} castShadow>
                <cylinderGeometry args={[0.28, 0.32, 2.9, 14]} />
                <meshStandardMaterial color="#676d75" roughness={0.55} />
                <Edges threshold={22} color={INK} />
              </mesh>
            </group>

            {/* Rear dressing alcove: full-length leaning mirror & slatted oak hamper beside sliding closet */}
            <group position={[-5.35, 0, -21.4]} rotation={[0, -0.45, 0]}>
              <InkBox pos={[0, 2.75, 0]} size={[1.65, 5.4, 0.14]} color="#cfe4ef" />
            </group>
            <InkBox pos={[-6.85, 1.0, -20.5]} size={[1.7, 1.9, 1.25]} color="#d4aa75" />
          </>
        )}
        <group
          position={[mushroomOfficePos[0], mushroomOfficePos[1] - 1.5, mushroomOfficePos[2]]}
          onPointerDown={handleDirectLightPointerDown('light.lamp_mushroom_office')}
          onClick={handleDirectDeviceClick('light.lamp_mushroom_office', true)}
          {...pointerHandlers}
        >
          <mesh position={[0, 0.35, 0]}>
            <cylinderGeometry args={[0.16, 0.24, 0.7, 12]} />
            <meshStandardMaterial color="#fff3dc" />
          </mesh>
          <mesh position={[0, 0.75, 0]}>
            <sphereGeometry args={[0.52, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55]} />
            <meshStandardMaterial
              color={mushroomOfficeOn ? '#ffb347' : '#ebd9be'}
              emissive={mushroomOfficeOn ? '#ff9419' : '#000000'}
              emissiveIntensity={mushroomOfficeOn ? 1.3 : 0}
            />
          </mesh>
        </group>
        <mesh
          position={[orbOfficePos[0], orbOfficePos[1] - 0.8, orbOfficePos[2]]}
          onPointerDown={handleDirectLightPointerDown('light.lamp_orb_office')}
          onClick={handleDirectDeviceClick('light.lamp_orb_office', true)}
          {...pointerHandlers}
        >
          <sphereGeometry args={[0.56, 16, 16]} />
          <meshStandardMaterial
            color="#fff7e4"
            emissive={orbOfficeOn ? '#ffca63' : '#000000'}
            emissiveIntensity={orbOfficeOn ? 1.2 : 0}
          />
        </mesh>
        <mesh
          position={[donutOfficePos[0], donutOfficePos[1] - 1.0, donutOfficePos[2]]}
          rotation={[0, Math.PI / 2, 0]}
          onPointerDown={handleDirectLightPointerDown('light.lamp_donut_office')}
          onClick={handleDirectDeviceClick('light.lamp_donut_office', true)}
          {...pointerHandlers}
        >
          <torusGeometry args={[0.38, 0.16, 12, 20]} />
          <meshStandardMaterial
            color={donutOfficeOn ? '#ff8c2b' : '#d6a47c'}
            emissive={donutOfficeOn ? '#ff7b00' : '#000000'}
            emissiveIntensity={donutOfficeOn ? 1.2 : 0}
          />
        </mesh>

        <FloorEditableItems floor={3} floorWorldYRef={l3WorldYRef} />

        {/* ---- INSPO / FUTURE: 24' × 11.2' (269 SQ FT) WALK-OUT NORTH SF BAY-VIEW ROOFTOP TERRACE (Y = 16') ---- */}
        {inspoToggles.steppedL3AndRoofDeck && (
          <group>
            {/* Warm Redwood / Ipe Rooftop Plank Decking + White Soffit + Cedar Fascia Beam */}
            <InkBox pos={[0, -0.14, 17.6]} size={[24.2, 0.28, 11.2]} color="#9e6540" />
            <InkBox pos={[0, -0.34, 17.6]} size={[24.0, 0.12, 11.1]} color="#f5f7f9" />
            <InkBox pos={[0, -0.42, 23.12]} size={[24.4, 0.32, 0.46]} color="#7f5539" />
            {Array.from({ length: 8 }).map((_, idx) => {
              const pz = 12.9 + idx * 1.32;
              return (
                <Line
                  key={`rt-plank-${idx}`}
                  points={[
                    [-11.85, 0.02, pz],
                    [11.85, 0.02, pz],
                  ]}
                  color="#6b4228"
                  lineWidth={0.85}
                />
              );
            })}

            {/* Frameless Sky-Tinted Tempered Glass Wind-Screen Guardrail (3.35' tall — 10.7' under Brisbane 30' cap!) */}
            <InkBox pos={[0, 1.66, 23.12]} size={[23.7, 3.15, 0.1]} color="#a7d2db" opacity={0.44} />
            <InkBox pos={[-11.88, 1.66, 17.65]} size={[0.1, 3.15, 10.95]} color="#a7d2db" opacity={0.42} />
            <InkBox pos={[11.88, 1.66, 17.65]} size={[0.1, 3.15, 10.95]} color="#a7d2db" opacity={0.42} />

            {/* Matte-Black Architectural Steel Stanchion Posts & Continuous Warm Walnut Drink/Cap Rail */}
            {[-11.88, -7.1, -2.35, 2.35, 7.1, 11.88].map((px, idx) => (
              <InkBox
                key={`rt-post-n-${idx}`}
                pos={[px, 1.68, 23.12]}
                size={[0.15, 3.32, 0.15]}
                color="#26292e"
              />
            ))}
            {[15.6, 19.4].map((pz, idx) => (
              <React.Fragment key={`rt-post-s-${idx}`}>
                <InkBox pos={[-11.88, 1.68, pz]} size={[0.15, 3.32, 0.15]} color="#26292e" />
                <InkBox pos={[11.88, 1.68, pz]} size={[0.15, 3.32, 0.15]} color="#26292e" />
              </React.Fragment>
            ))}
            <InkBox pos={[0, 3.32, 23.12]} size={[24.05, 0.14, 0.28]} color="#8b5d3e" />
            <InkBox pos={[-11.88, 3.32, 17.65]} size={[0.26, 0.14, 11.2]} color="#8b5d3e" />
            <InkBox pos={[11.88, 3.32, 17.65]} size={[0.26, 0.14, 11.2]} color="#8b5d3e" />

            {/* Architectural Cedar Rooftop Sun-Pergola over Y=16' Terrace (moves up to Level-4 Sky Deck when skyDeckOnL3 is active!) */}
            {!inspoToggles.skyDeckOnL3 && (
              <group>
                <InkBox pos={[1.65, 3.85, 19.2]} size={[0.38, 7.7, 0.38]} color="#a9683d" />
                <InkBox pos={[11.35, 3.85, 19.2]} size={[0.38, 7.7, 0.38]} color="#a9683d" />
                <InkBox pos={[6.5, 7.62, 19.2]} size={[10.3, 0.44, 0.36]} color="#b57145" />
                <InkBox pos={[1.65, 7.62, 15.7]} size={[0.34, 0.42, 7.3]} color="#b57145" />
                <InkBox pos={[11.35, 7.62, 15.7]} size={[0.34, 0.42, 7.3]} color="#b57145" />
                {[12.6, 13.7, 14.8, 15.9, 17.0, 18.1, 19.2].map((rz, idx) => (
                  <InkBox
                    key={`rt-raf-${idx}`}
                    pos={[6.5, 7.95, rz]}
                    size={[10.5, 0.28, 0.2]}
                    color="#c27b4d"
                  />
                ))}
              </group>
            )}
            {/* Exterior Terrace Warm Sconces Flanking Walk-Out Doors */}
            {[-2.35, 1.6, 8.85].map((sx, idx) => (
              <InkBox
                key={`rt-sconce-${idx}`}
                pos={[sx, 5.5, 12.26]}
                size={[0.28, 0.58, 0.24]}
                color="#2c2520"
                emissive="#ffb347"
                emissiveIntensity={drivewayStringsOn || starFrontOn ? 1.15 : 0.45}
              />
            ))}
          </group>
        )}

        {/* Level 3 Upper Balcony / Deck with White Under-Soffit & Cedar Header Beam (+ South-Facing Culinary Garden & Sun-Trap Nook!) */}
        <group>
          <InkBox pos={[1.8, -0.15, -26.1]} size={[20.4, 0.34, 6.4]} color="#b8784e" />
          <InkBox pos={[1.8, -0.36, -26.1]} size={[20.2, 0.1, 6.3]} color="#f5f6f7" />
          <InkBox pos={[1.8, -0.58, -28.8]} size={[20.6, 0.38, 0.72]} color="#8b5d3e" />
          <InkBox pos={[1.8, 1.5, -29.2]} size={[20.4, 2.8, 0.16]} color="#2c3035" opacity={0.88} />
          <InkBox pos={[11.9, 1.5, -26.1]} size={[0.16, 2.8, 6.4]} color="#2c3035" opacity={0.88} />
          {inspoToggles.skyDeckOnL3 && (
            <>
              <InkBox pos={[-9.15, -0.15, -26.1]} size={[1.55, 0.34, 6.4]} color="#b8784e" />
              <InkBox pos={[-9.15, -0.36, -26.1]} size={[1.5, 0.1, 6.3]} color="#f5f6f7" />
              <InkBox pos={[-9.15, 1.5, -22.95]} size={[1.55, 2.8, 0.16]} color="#2c3035" opacity={0.88} />
            </>
          )}

          {/* INSPO / FUTURE: South-Facing Wind-Sheltered Elevated Kitchen Garden, Meyer Lemon & Sunny Reading Nook */}
          {(inspoToggles.steppedL3AndRoofDeck || inspoToggles.gardenPlayroomAndWfh) && (
            <group>
              {/* 2 Ergonomic Waist-High Self-Watering Cedar Vegetable & Strawberry Beds along Sunny South Rail */}
              {[4.4, 8.7].map((bx, bIdx) => (
                <group key={`balc-bed-${bIdx}`} position={[bx, 0.02, -28.05]}>
                  {/* Raised cedar box on legs + rich organic potting soil */}
                  <InkBox pos={[0, 1.55, 0]} size={[3.7, 1.35, 1.65]} color="#b87642" />
                  <InkBox pos={[-1.65, 0.45, -0.68]} size={[0.18, 0.9, 0.18]} color="#7f5539" />
                  <InkBox pos={[1.65, 0.45, -0.68]} size={[0.18, 0.9, 0.18]} color="#7f5539" />
                  <InkBox pos={[-1.65, 0.45, 0.68]} size={[0.18, 0.9, 0.18]} color="#7f5539" />
                  <InkBox pos={[1.65, 0.45, 0.68]} size={[0.18, 0.9, 0.18]} color="#7f5539" />
                  <InkBox pos={[0, 2.24, 0]} size={[3.45, 0.08, 1.42]} color="#4a3728" />
                  {/* Lush tomato/basil/strawberry foliage clusters + bamboo stakes & ripe red cherry tomatoes */}
                  {[-1.1, 0, 1.1].map((px, pIdx) => (
                    <group key={pIdx} position={[px, 2.3, 0]}>
                      <mesh position={[0, 0.38, 0]} castShadow>
                        <dodecahedronGeometry args={[0.52, 1]} />
                        <meshStandardMaterial
                          color={pIdx === 1 ? '#5e9649' : '#6ca354'}
                          roughness={0.88}
                        />
                        <Edges threshold={26} color={INK} />
                      </mesh>
                      {bIdx === 0 && (
                        <>
                          <InkBox pos={[0, 0.72, -0.1]} size={[0.06, 1.45, 0.06]} color="#9c7a4c" />
                          <mesh position={[0.24, 0.55, 0.25]}>
                            <sphereGeometry args={[0.11, 8, 8]} />
                            <meshStandardMaterial color="#e04836" roughness={0.5} />
                          </mesh>
                        </>
                      )}
                    </group>
                  ))}
                </group>
              ))}

              {/* 2 Rail-Hung Culinary Herb Troughs on East Railing (0 floor space lost along spiral stair walkway!) */}
              {[-5.6, -2.5].map((hx, hIdx) => (
                <group key={`balc-herb-${hIdx}`} position={[hx, 2.55, -28.95]}>
                  <InkBox pos={[0, 0, 0]} size={[2.3, 0.58, 0.68]} color="#c67247" />
                  {[-0.65, 0, 0.65].map((dx, fIdx) => (
                    <mesh key={fIdx} position={[dx, 0.42, 0]} castShadow>
                      <dodecahedronGeometry args={[0.34, 1]} />
                      <meshStandardMaterial color="#6e9e5b" roughness={0.9} />
                    </mesh>
                  ))}
                </group>
              ))}

              {/* Dwarf Meyer Lemon Tree in Terracotta Pot against Warm South-Facing Wall */}
              <group position={[2.6, 0.02, -23.85]}>
                <mesh position={[0, 0.68, 0]} castShadow>
                  <cylinderGeometry args={[0.66, 0.48, 1.35, 14]} />
                  <meshStandardMaterial color="#c67247" roughness={0.85} />
                  <Edges threshold={22} color={INK} />
                </mesh>
                <InkBox pos={[0, 1.75, 0]} size={[0.16, 1.1, 0.16]} color="#6e4e35" />
                <mesh position={[0, 2.65, 0]} castShadow>
                  <dodecahedronGeometry args={[0.98, 1]} />
                  <meshStandardMaterial color="#588c42" roughness={0.86} />
                  <Edges threshold={26} color={INK} />
                </mesh>
                {[
                  [-0.45, 2.55, 0.55],
                  [0.52, 2.8, 0.42],
                  [0.15, 2.35, -0.62],
                ].map(([lx, ly, lz], lIdx) => (
                  <mesh key={lIdx} position={[lx, ly, lz]}>
                    <sphereGeometry args={[0.13, 8, 8]} />
                    <meshStandardMaterial color="#f5cb38" roughness={0.45} />
                  </mesh>
                ))}
              </group>

              {/* Cedar Potting & Seedling Table against Bathroom Wall (plumbing right behind for drip irrigation!) */}
              <group position={[6.0, 0.02, -23.7]}>
                <InkBox pos={[0, 2.35, 0]} size={[3.4, 0.14, 1.35]} color="#b87642" />
                <InkBox pos={[0, 0.85, 0]} size={[3.2, 0.1, 1.2]} color="#9e6234" />
                <InkBox pos={[-1.55, 1.18, -0.55]} size={[0.16, 2.35, 0.16]} color="#7f5539" />
                <InkBox pos={[1.55, 1.18, -0.55]} size={[0.16, 2.35, 0.16]} color="#7f5539" />
                <InkBox pos={[-1.55, 1.18, 0.55]} size={[0.16, 2.35, 0.16]} color="#7f5539" />
                <InkBox pos={[1.55, 1.18, 0.55]} size={[0.16, 2.35, 0.16]} color="#7f5539" />
                <InkBox pos={[-0.7, 2.62, -0.1]} size={[0.85, 0.38, 0.72]} color="#c67247" />
              </group>

              {/* Cozy Wind-Sheltered South-West Sunny Reading Chair Nook */}
              <group position={[10.15, 0.02, -24.55]} rotation={[0, -0.65, 0]}>
                <InkBox pos={[0, 0.42, 0]} size={[2.25, 0.78, 2.15]} color="#8c735b" />
                <InkBox pos={[0, 0.9, 0.08]} size={[1.95, 0.28, 1.85]} color="#f8f4ea" />
                <InkBox pos={[0, 1.48, -0.88]} size={[2.15, 1.15, 0.38]} color="#8c735b" />
              </group>
            </group>
          )}
        </group>

        {showFrontFull && !inspoToggles.skyDeckOnL3 && (
          <InkBox
            pos={[0, 7.8, inspoToggles.steppedL3AndRoofDeck ? -5.45 : -11.5]}
            size={[24.8, 0.55, inspoToggles.steppedL3AndRoofDeck ? 35.9 : 23.8]}
            color="#eef3f7"
          />
        )}
      </group>

      {/* ================= LEVEL 4 (INSPO / FUTURE): TOP-OF-3RD-STORY SKY DECK, BIOCLIMATIC PERGOLA & SPIRAL BRIDGE ================= */}
      {inspoToggles.skyDeckOnL3 &&
        (() => {
          const expanded = inspoToggles.steppedL3AndRoofDeck;
          const roofZ0 = -23.05;
          const roofZ1 = l3FrontZ + 0.25;
          const roofDepth = roofZ1 - roofZ0;
          const roofCenterZ = (roofZ0 + roofZ1) / 2;

          // 2.7' East & West neighbor-privacy setback margins -> 18.8' wide Bison-pedestal paver deck
          const deckZ0 = -22.2;
          const deckZ1 = l3FrontZ - 0.8;
          const deckDepth = deckZ1 - deckZ0;
          const deckCenterZ = (deckZ0 + deckZ1) / 2;

          // Louvered Bioclimatic Pergola tucked over Mid/South lounge zone (keeping North SF Bay-view edge wide open!)
          const pergZ0 = expanded ? -15.6 : -16.8;
          const pergZ1 = expanded ? -0.6 : -5.4;
          const pergDepth = pergZ1 - pergZ0;
          const pergCenterZ = (pergZ0 + pergZ1) / 2;
          const louverCount = expanded ? 13 : 10;

          const skyGlowOn = drivewayStringsOn || backyardStringsOn || starFrontOn;

          return (
            <group ref={l4GroupRef} position={[0, 24.15, 0]} visible={!editMode}>
              {/* 1. Structural 60-psf Flat Roof Coping Slab + Welded Dark-Slate Membrane & 2.7' River-Rock Privacy Setbacks */}
              <InkBox pos={[0, -0.22, roofCenterZ]} size={[24.6, 0.44, roofDepth]} color="#eef3f7" />
              <InkBox pos={[0, 0.02, roofCenterZ]} size={[23.8, 0.08, roofDepth - 0.7]} color="#6f777f" />

              {/* Low Coastal Rosemary & Succulent Privacy Planter Troughs along East (-10.8) & West (+10.8) Setback Eaves */}
              {[-10.85, 10.85].map((px, sIdx) =>
                (expanded ? [-16.0, -5.5, 5.0] : [-17.0, -11.5, -6.0]).map((pz, pIdx) => (
                  <group key={`sky-eave-pl-${sIdx}-${pIdx}`} position={[px, 0.06, pz]}>
                    <InkBox pos={[0, 0.28, 0]} size={[1.55, 0.56, 5.8]} color="#4a5056" />
                    {[-1.8, 0, 1.8].map((dz, fIdx) => (
                      <mesh key={fIdx} position={[0, 0.72, dz]} castShadow>
                        <dodecahedronGeometry args={[0.58, 1]} />
                        <meshStandardMaterial color={fIdx === 1 ? '#799e67' : '#688c58'} roughness={0.9} />
                        <Edges threshold={26} color={INK} />
                      </mesh>
                    ))}
                  </group>
                ))
              )}

              {/* 2. Floating Bison-Pedestal Porcelain & Bleached-Teak Paver Deck (18.8' wide, 0 membrane penetrations!) */}
              <InkBox pos={[0, 0.14, deckCenterZ]} size={[18.8, 0.2, deckDepth]} color="#cbb08f" />
              <InkBox pos={[0, 0.25, deckCenterZ]} size={[18.84, 0.04, deckDepth + 0.04]} color="#e6d6be" />
              {[-7.05, -4.7, -2.35, 0, 2.35, 4.7, 7.05].map((gx, idx) => (
                <Line
                  key={`sky-gx-${idx}`}
                  points={[
                    [gx, 0.28, deckZ0 + 0.15],
                    [gx, 0.28, deckZ1 - 0.15],
                  ]}
                  color="#9d8972"
                  lineWidth={0.75}
                />
              ))}
              {Array.from({ length: Math.floor(deckDepth / 2.35) }).map((_, idx) => {
                const gz = deckZ0 + 2.2 + idx * 2.35;
                if (gz >= deckZ1 - 0.3) return null;
                return (
                  <Line
                    key={`sky-gz-${idx}`}
                    points={[
                      [-9.25, 0.28, gz],
                      [9.25, 0.28, gz],
                    ]}
                    color="#9d8972"
                    lineWidth={0.75}
                  />
                );
              })}

              {/* 3. Cantilevered South-East Spiral Staircase Arrival Bridge (Y = 24.15', connecting inspo-l3-sky-spiral -> SE Gate!) */}
              <group>
                <InkBox pos={[-8.25, 0.12, -26.05]} size={[3.4, 0.26, 7.75]} color="#b8784e" />
                <InkBox pos={[-8.25, -0.06, -26.05]} size={[3.25, 0.12, 7.65]} color="#f5f7f9" />
                <InkBox pos={[-9.55, -0.24, -25.8]} size={[0.24, 0.28, 7.4]} color="#26292e" />
                <InkBox pos={[-6.95, -0.24, -25.8]} size={[0.24, 0.28, 7.4]} color="#26292e" />
                {/* East bridge rail (leaves Z=-29.9..-28.1 open on -X where top spiral tread lands!) */}
                <InkBox pos={[-9.9, 1.95, -25.15]} size={[0.1, 3.3, 5.9]} color="#a7d2db" opacity={0.42} />
                <InkBox pos={[-9.9, 3.65, -25.15]} size={[0.22, 0.13, 6.0]} color="#8b5d3e" />
                {/* South & West bridge guardrails */}
                <InkBox pos={[-8.25, 1.95, -29.88]} size={[3.35, 3.3, 0.1]} color="#a7d2db" opacity={0.42} />
                <InkBox pos={[-8.25, 3.65, -29.88]} size={[3.45, 0.13, 0.22]} color="#8b5d3e" />
                <InkBox pos={[-6.6, 1.95, -26.04]} size={[0.1, 3.3, 7.68]} color="#a7d2db" opacity={0.42} />
                <InkBox pos={[-6.6, 3.65, -26.04]} size={[0.22, 0.13, 7.78]} color="#8b5d3e" />
                {[
                  [-9.9, -28.05],
                  [-9.9, -22.2],
                  [-6.6, -29.88],
                  [-6.6, -26.0],
                  [-6.6, -22.2],
                ].map(([bx, bz], idx) => (
                  <InkBox
                    key={`sky-br-post-${idx}`}
                    pos={[bx, 1.95, bz]}
                    size={[0.15, 3.45, 0.15]}
                    color="#26292e"
                  />
                ))}
              </group>

              {/* 4. 42" Frameless Laminated Glass Wind-Screen Guardrail + Matte-Black Base Shoes + Dark-Sky Under-Rail LEDs */}
              <group>
                {/* Structural base shoes */}
                <InkBox pos={[0, 0.36, deckZ1]} size={[18.9, 0.22, 0.22]} color="#22262b" />
                <InkBox pos={[-9.4, 0.36, deckCenterZ]} size={[0.22, 0.22, deckDepth]} color="#22262b" />
                <InkBox pos={[9.4, 0.36, deckCenterZ]} size={[0.22, 0.22, deckDepth]} color="#22262b" />
                <InkBox pos={[1.4, 0.36, deckZ0]} size={[16.0, 0.22, 0.22]} color="#22262b" />

                {/* Laminated sky-tinted wind-screen glass panels */}
                <InkBox pos={[0, 2.04, deckZ1]} size={[18.7, 3.16, 0.1]} color="#a7d2db" opacity={0.45} />
                <InkBox pos={[-9.4, 2.04, deckCenterZ]} size={[0.1, 3.16, deckDepth - 0.15]} color="#a7d2db" opacity={0.42} />
                <InkBox pos={[9.4, 2.04, deckCenterZ]} size={[0.1, 3.16, deckDepth - 0.15]} color="#a7d2db" opacity={0.45} />
                <InkBox pos={[1.4, 2.04, deckZ0]} size={[15.9, 3.16, 0.1]} color="#a7d2db" opacity={0.42} />

                {/* Slim matte-black steel stanchions */}
                {[-9.4, -4.7, 0, 4.7, 9.4].map((px, idx) => (
                  <InkBox key={`sky-pn-${idx}`} pos={[px, 2.0, deckZ1]} size={[0.15, 3.4, 0.15]} color="#26292e" />
                ))}
                {[-6.6, -1.2, 4.1, 9.4].map((px, idx) => (
                  <InkBox key={`sky-ps-${idx}`} pos={[px, 2.0, deckZ0]} size={[0.15, 3.4, 0.15]} color="#26292e" />
                ))}
                {(expanded ? [-15.5, -8.5, -1.5, 5.0] : [-17.0, -11.5, -6.0]).map((pz, idx) => (
                  <React.Fragment key={`sky-pside-${idx}`}>
                    <InkBox pos={[-9.4, 2.0, pz]} size={[0.15, 3.4, 0.15]} color="#26292e" />
                    <InkBox pos={[9.4, 2.0, pz]} size={[0.15, 3.4, 0.15]} color="#26292e" />
                  </React.Fragment>
                ))}

                {/* Continuous Warm Walnut Cap Rail + Downward Dark-Sky LED Glow Strip */}
                <InkBox pos={[0, 3.66, deckZ1]} size={[19.05, 0.14, 0.28]} color="#8b5d3e" />
                <InkBox pos={[-9.4, 3.66, deckCenterZ]} size={[0.28, 0.14, deckDepth + 0.1]} color="#8b5d3e" />
                <InkBox pos={[9.4, 3.66, deckCenterZ]} size={[0.28, 0.14, deckDepth + 0.1]} color="#8b5d3e" />
                <InkBox pos={[1.4, 3.66, deckZ0]} size={[16.15, 0.14, 0.28]} color="#8b5d3e" />
                <InkBox
                  pos={[0, 3.56, deckZ1 - 0.1]}
                  size={[18.5, 0.05, 0.06]}
                  color="#fff3d6"
                  emissive="#ffb347"
                  emissiveIntensity={skyGlowOn ? 1.25 : 0.35}
                />
              </group>

              {/* 5. Motorized Bioclimatic Louvered Cedar & Matte-Bronze Sun Pergola (7.55' tall -> < 30' Sloped Cap!) + West ZipScreen */}
              <group>
                {/* 4 Structural Posts with Cylindrical Flashed Waterproof Boot Collars */}
                {[
                  [-8.0, pergZ0 + 0.4],
                  [8.0, pergZ0 + 0.4],
                  [-8.0, pergZ1 - 0.4],
                  [8.0, pergZ1 - 0.4],
                ].map(([px, pz], idx) => (
                  <group key={`sky-perg-post-${idx}`} position={[px, 0.26, pz]}>
                    <mesh position={[0, 0.14, 0]} castShadow>
                      <cylinderGeometry args={[0.34, 0.38, 0.28, 14]} />
                      <meshStandardMaterial color="#4a5058" roughness={0.7} />
                      <Edges threshold={22} color={INK} />
                    </mesh>
                    <InkBox pos={[0, 3.68, 0]} size={[0.42, 7.35, 0.42]} color="#35312e" />
                  </group>
                ))}

                {/* Extruded Matte-Bronze Perimeter Frame Beams + Integrated Warm Recessed LED Strips */}
                <InkBox pos={[0, 7.45, pergZ0 + 0.4]} size={[16.5, 0.46, 0.44]} color="#35312e" />
                <InkBox pos={[0, 7.45, pergZ1 - 0.4]} size={[16.5, 0.46, 0.44]} color="#35312e" />
                <InkBox pos={[-8.0, 7.45, pergCenterZ]} size={[0.44, 0.46, pergDepth - 0.4]} color="#35312e" />
                <InkBox pos={[8.0, 7.45, pergCenterZ]} size={[0.44, 0.46, pergDepth - 0.4]} color="#35312e" />
                <InkBox
                  pos={[-7.74, 7.21, pergCenterZ]}
                  size={[0.07, 0.06, pergDepth - 1.2]}
                  color="#fff3d6"
                  emissive="#ffad42"
                  emissiveIntensity={skyGlowOn ? 1.4 : 0.45}
                />
                <InkBox
                  pos={[7.74, 7.21, pergCenterZ]}
                  size={[0.07, 0.06, pergDepth - 1.2]}
                  color="#fff3d6"
                  emissive="#ffad42"
                  emissiveIntensity={skyGlowOn ? 1.4 : 0.45}
                />

                {/* Angled Bioclimatic Cedar-Grain Louver Blades (tilted 22° to block midday UV while passing Bay wind!) */}
                {Array.from({ length: louverCount }).map((_, idx) => {
                  const span = pergDepth - 1.8;
                  const lz = pergZ0 + 0.9 + (idx / Math.max(1, louverCount - 1)) * span;
                  return (
                    <InkBox
                      key={`sky-louver-${idx}`}
                      pos={[0, 7.52, lz]}
                      size={[15.55, 0.1, 0.86]}
                      rotation={[0.38, 0, 0]}
                      color="#c07a4b"
                    />
                  );
                })}

                {/* West-Side (+X = 8.0) Motorized Solar-Mesh Wind & Sunset-Glare ZipScreen */}
                <InkBox
                  pos={[8.0, 4.95, pergCenterZ]}
                  size={[0.06, 4.5, pergDepth - 1.2]}
                  color="#383e45"
                  opacity={0.36}
                />
                <InkBox
                  pos={[8.0, 2.68, pergCenterZ]}
                  size={[0.14, 0.12, pergDepth - 1.15]}
                  color="#22262b"
                />
              </group>

              {/* 6. 36"-Tall Consolidated Cedar & Soapstone Wet-Bar / Beverage Fridge (tucked below rail over SW wet stack!) */}
              <group position={[4.8, 0.26, -20.85]}>
                <InkBox pos={[0, 1.42, 0]} size={[7.2, 2.84, 2.05]} color="#b87642" />
                <InkBox pos={[0, 2.9, 0.03]} size={[7.4, 0.14, 2.18]} color="#2f343a" />
                {/* Glowing glass-door outdoor beverage cooler */}
                <InkBox
                  pos={[-1.95, 1.38, 1.04]}
                  size={[2.2, 2.25, 0.08]}
                  color="#bce3ec"
                  emissive="#ffd28a"
                  emissiveIntensity={skyGlowOn ? 0.75 : 0.28}
                />
                {/* Bar sink basin & matte-black gooseneck faucet */}
                <InkBox pos={[1.95, 2.95, 0]} size={[1.45, 0.07, 1.15]} color="#adb6be" />
                <InkBox pos={[1.95, 3.32, -0.48]} size={[0.1, 0.72, 0.1]} color="#22262b" />
                <InkBox pos={[1.95, 3.65, -0.26]} size={[0.1, 0.1, 0.48]} color="#22262b" />
              </group>

              {/* 7. Shaded Pergola Lounge: Woven Rug, Deep L-Shaped Teak & Cream Sunbrella Sectional + Linear Smokeless Fire Table */}
              <group position={[0, 0.27, pergCenterZ]}>
                <InkBox pos={[0, 0.03, 0]} size={[12.8, 0.05, Math.min(10.8, pergDepth - 1.6)]} color="#eadac2" />

                {/* L-Shaped Teak & Cream Outdoor Sectional (East + South wings facing NW toward SF Bay & Fire Table!) */}
                <InkBox pos={[-4.5, 0.45, 0.2]} size={[2.9, 0.9, 8.2]} color="#a66d43" />
                <InkBox pos={[-4.35, 1.02, 0.2]} size={[2.55, 0.36, 7.9]} color="#f8f4ea" />
                <InkBox pos={[-5.65, 1.65, 0.2]} size={[0.55, 1.35, 8.1]} color="#a66d43" />
                <InkBox pos={[-5.25, 1.68, 0.2]} size={[0.48, 0.95, 7.7]} color="#f8f4ea" />

                <InkBox pos={[-0.4, 0.45, -3.0]} size={[5.4, 0.9, 2.85]} color="#a66d43" />
                <InkBox pos={[-0.4, 1.02, -2.85]} size={[5.2, 0.36, 2.55]} color="#f8f4ea" />
                <InkBox pos={[-0.4, 1.65, -4.15]} size={[5.4, 1.35, 0.55]} color="#a66d43" />
                <InkBox pos={[-0.4, 1.68, -3.75]} size={[5.0, 0.95, 0.48]} color="#f8f4ea" />

                {/* Matching West Teak Lounge Armchair */}
                <group position={[4.5, 0, 1.4]} rotation={[0, -0.42, 0]}>
                  <InkBox pos={[0, 0.45, 0]} size={[2.8, 0.88, 2.7]} color="#a66d43" />
                  <InkBox pos={[0, 1.0, 0.1]} size={[2.5, 0.35, 2.4]} color="#f8f4ea" />
                  <InkBox pos={[0, 1.6, -1.1]} size={[2.7, 1.25, 0.48]} color="#a66d43" />
                </group>

                {/* Linear Architectural Concrete Smokeless Fire Table with Glowing Ember Flame Strip */}
                <group position={[0.4, 0, 0.6]}>
                  <InkBox pos={[0, 0.72, 0]} size={[4.6, 1.44, 2.2]} color="#cfd6dc" />
                  <InkBox pos={[0, 1.46, 0]} size={[3.4, 0.08, 0.82]} color="#2b2f35" />
                  {[-1.1, -0.55, 0, 0.55, 1.1].map((fx, idx) => (
                    <mesh key={`sky-flame-${idx}`} position={[fx, 1.68 + (idx % 2) * 0.08, 0]}>
                      <coneGeometry args={[0.2, 0.52 + (idx % 2) * 0.14, 7]} />
                      <meshStandardMaterial
                        color="#ffb347"
                        emissive="#ff6a00"
                        emissiveIntensity={skyGlowOn ? 2.1 : 1.35}
                      />
                    </mesh>
                  ))}
                </group>
              </group>

              {/* 8. Open-Sky North SF Bay-View Zone: Glass-Rail Sunset Drink Bar + Pair of Teak Sun Chaise Loungers */}
              <group>
                {/* North Glass-Rail Walnut Drink Ledge + Sunset Barstools facing SF Bay */}
                <InkBox pos={[-4.4, 3.22, deckZ1 - 0.62]} size={[6.8, 0.14, 1.15]} color="#8b5d3e" />
                {[-6.6, -4.4, -2.2].map((bx, idx) => (
                  <group key={`sky-stool-${idx}`} position={[bx, 0.27, deckZ1 - 1.55]}>
                    <InkBox pos={[0, 1.1, 0]} size={[1.15, 2.2, 1.15]} color="#26292e" />
                    <InkBox pos={[0, 2.26, 0]} size={[1.32, 0.18, 1.25]} color="#c98e5b" />
                  </group>
                ))}

                {/* Pair of Teak Sun Chaise Loungers & Side Table on Expanded Open-Sky North Deck */}
                {expanded && (
                  <>
                    {[2.9, 6.5].map((lx, idx) => (
                      <group key={`sky-chaise-${idx}`} position={[lx, 0.27, 5.5]}>
                        <InkBox pos={[0, 0.42, 0]} size={[2.35, 0.52, 5.9]} color="#a66d43" />
                        <InkBox pos={[0, 0.78, 0.75]} size={[2.15, 0.24, 4.1]} color="#f8f4ea" />
                        <InkBox
                          pos={[0, 1.28, -1.95]}
                          size={[2.15, 0.24, 1.85]}
                          rotation={[0.52, 0, 0]}
                          color="#f8f4ea"
                        />
                      </group>
                    ))}
                    <InkBox pos={[4.7, 0.85, 4.8]} size={[1.1, 1.15, 1.1]} color="#b87642" />
                  </>
                )}

                {/* Coastal Olive Tree Planters anchoring North Bay-View Corners */}
                {[-8.15, 8.15].map((ox, idx) => (
                  <group key={`sky-olive-${idx}`} position={[ox, 0.27, deckZ1 - 1.35]}>
                    <mesh position={[0, 0.85, 0]} castShadow>
                      <cylinderGeometry args={[0.78, 0.58, 1.7, 14]} />
                      <meshStandardMaterial color="#c67247" roughness={0.85} />
                      <Edges threshold={22} color={INK} />
                    </mesh>
                    <InkBox pos={[0, 2.2, 0]} size={[0.18, 1.4, 0.18]} color="#6e4e35" />
                    <mesh position={[0, 3.25, 0]} castShadow>
                      <dodecahedronGeometry args={[1.15, 1]} />
                      <meshStandardMaterial color="#87a97c" roughness={0.88} />
                      <Edges threshold={26} color={INK} />
                    </mesh>
                  </group>
                ))}
              </group>
            </group>
          );
        })()}
    </group>
  );
};
