import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Edges, Html } from '@react-three/drei';
import * as THREE from 'three';
import { Flame, Zap } from 'lucide-react';
import { RIVIAN_DEVICE_ID } from '../data/devices';
import { useHomeStore } from '../store/useHomeStore';
import { useLayoutStore } from '../store/useLayoutStore';

const INK = '#2b221c';

interface CarMotionState {
  wheelAngle: number;
  steerAngle: number;
  speed: number;
  braking: number;
  reversing: boolean;
}

const CarMotionContext = createContext<React.MutableRefObject<CarMotionState> | null>(null);

export type HouseholdCarId = 'miata' | 'cx9' | 'rivian_r2' | 'guest';

export interface DrivewaySlotConfig {
  car: HouseholdCarId;
  pos: [number, number, number];
  rotY: number;
  /** If true, car faces +Z (toward street, showing front headlights); if false, nose-in toward garage (-Z) */
  backedIn?: boolean;
  /** If true, car is parallel-parked along the far curb across Sierra Point Rd */
  streetParked?: boolean;
}

/**
 * Extrudes a 2D side-elevation profile (z, y) across vehicle width X with smooth chamfered bevels.
 * Local coordinates: -Z = front bumper, +Z = rear bumper, +Y = height above pavement.
 */
function createSculptedProfileGeo(
  profileZY: [number, number][],
  totalWidth: number,
  bevelWidth = 0.22,
  bevelProfile = 0.1
): { geo: THREE.ExtrudeGeometry; xOffset: number } {
  const shape = new THREE.Shape();
  profileZY.forEach(([z, y], idx) => {
    // Rotated +90° around Y: local (x_s, y_s, z_e) -> world (z_e, y_s, -x_s), so x_s = -z
    if (idx === 0) shape.moveTo(-z, y);
    else shape.lineTo(-z, y);
  });
  shape.closePath();
  const coreDepth = Math.max(0.2, totalWidth - bevelWidth * 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: coreDepth,
    bevelEnabled: bevelWidth > 0.005,
    bevelThickness: bevelWidth,
    bevelSize: bevelProfile,
    bevelSegments: 2,
  });
  geo.computeVertexNormals();
  return { geo, xOffset: -coreDepth / 2 };
}

const CarPartBox: React.FC<{
  pos: [number, number, number];
  size: [number, number, number];
  color: string;
  rotation?: [number, number, number];
  emissive?: string;
  emissiveIntensity?: number;
  edgeThreshold?: number;
}> = ({
  pos,
  size,
  color,
  rotation,
  emissive,
  emissiveIntensity = 0,
  edgeThreshold = 18,
}) => (
  <mesh position={pos} rotation={rotation} castShadow receiveShadow>
    <boxGeometry args={size} />
    <meshStandardMaterial
      color={color}
      roughness={0.72}
      metalness={0.14}
      emissive={emissive || '#000000'}
      emissiveIntensity={emissiveIntensity}
    />
    <Edges threshold={edgeThreshold} color={INK} />
  </mesh>
);

/**
 * Places a flush sloped glass windshield or rear window directly along the cabin pillar face
 * from (zBottom, yBottom) up to (zTop, yTop).
 * Right-handed Rx(alpha) maps local +Y (0, 1, 0) -> (0, cos(alpha), sin(alpha)),
 * so alpha = Math.atan2(dz, dy) aligns the pane cleanly along (dy, dz)!
 */
const FlushSlopedGlass: React.FC<{
  zBottom: number;
  yBottom: number;
  zTop: number;
  yTop: number;
  width: number;
  isFront: boolean;
  color: string;
  normalOffset?: number;
}> = ({
  zBottom,
  yBottom,
  zTop,
  yTop,
  width,
  isFront,
  color,
  normalOffset = 0.085,
}) => {
  const dy = yTop - yBottom;
  const dz = zTop - zBottom;
  const fullLen = Math.hypot(dy, dz);
  const paneLen = Math.max(0.3, fullLen - 0.28);
  const alpha = Math.atan2(dz, dy);

  // Unit outward normal perpendicular to the cabin slope
  const ny = isFront ? dz / fullLen : -dz / fullLen;
  const nz = isFront ? -dy / fullLen : dy / fullLen;

  const cy = (yBottom + yTop) / 2 + ny * normalOffset;
  const cz = (zBottom + zTop) / 2 + nz * normalOffset;

  return (
    <CarPartBox
      pos={[0, cy, cz]}
      size={[width, paneLen, 0.06]}
      color={color}
      rotation={[alpha, 0, 0]}
      edgeThreshold={15}
    />
  );
};

const SportWheel: React.FC<{
  pos: [number, number, number];
  radius: number;
  width: number;
  rimColor?: string;
}> = ({ pos, radius, width, rimColor = '#cfd6de' }) => {
  const motionRef = useContext(CarMotionContext);
  const steerRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);
  const isFront = pos[2] < 0;

  useFrame(() => {
    if (!motionRef) return;
    if (spinRef.current) {
      spinRef.current.rotation.x = -motionRef.current.wheelAngle / Math.max(0.5, radius);
    }
    if (isFront && steerRef.current) {
      steerRef.current.rotation.y = motionRef.current.steerAngle;
    }
  });

  return (
    <group ref={steerRef} position={pos}>
      <group ref={spinRef}>
        <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[radius, radius, width, 18]} />
          <meshStandardMaterial color="#24272b" roughness={0.88} />
          <Edges threshold={26} color={INK} />
        </mesh>
        <mesh rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[radius * 0.64, radius * 0.64, width + 0.04, 14]} />
          <meshStandardMaterial color={rimColor} roughness={0.45} metalness={0.45} />
          <Edges threshold={28} color={INK} />
        </mesh>
        {/* 5 alloy spokes so wheel rotation is crisp and readable in motion */}
        {[0, 1, 2, 3, 4].map((i) => {
          const a = (i * Math.PI * 2) / 5;
          return (
            <mesh
              key={i}
              position={[0, Math.cos(a) * radius * 0.3, Math.sin(a) * radius * 0.3]}
              rotation={[a, 0, 0]}
            >
              <boxGeometry args={[width + 0.08, radius * 0.56, radius * 0.13]} />
              <meshStandardMaterial color="#3c424a" roughness={0.5} metalness={0.35} />
            </mesh>
          );
        })}
      </group>
    </group>
  );
};

/** 1. 2025 Silver Mazda MX-5 Miata (ND2) — True 12.6' × 5.58' × 4.1' Roadster Proportions */
const SilverMiataND2: React.FC = () => {
  const { lowerBody, softTop, sideGlass } = useMemo(() => {
    const lower = createSculptedProfileGeo(
      [
        [-6.15, 0.58],
        [-6.25, 1.15],
        [-5.85, 1.82],
        [-4.2, 2.38],
        [-1.95, 2.66],
        [1.5, 2.62],
        [3.7, 2.86],
        [5.95, 2.74],
        [6.18, 2.35],
        [6.12, 0.75],
      ],
      5.56,
      0.24,
      0.09
    );
    const top = createSculptedProfileGeo(
      [
        [-1.95, 2.64],
        [-0.45, 4.02],
        [1.45, 4.04],
        [3.35, 2.78],
      ],
      4.52,
      0.2,
      0.08
    );
    // Tapered roadster side window matching the exact raked A-pillar & soft-top sail panel
    const dlo = createSculptedProfileGeo(
      [
        [-1.62, 2.76],
        [-0.38, 3.88],
        [0.95, 3.88],
        [1.45, 2.76],
      ],
      4.57,
      0.01,
      0.01
    );
    return { lowerBody: lower, softTop: top, sideGlass: dlo };
  }, []);

  return (
    <group>
      {/* Silver Sculpted Kodo Body */}
      <mesh
        position={[lowerBody.xOffset, 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
        geometry={lowerBody.geo}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#c8cfd7" roughness={0.6} metalness={0.28} />
        <Edges threshold={20} color={INK} />
      </mesh>

      {/* Arched Black Cloth Convertible Soft-Top */}
      <mesh
        position={[softTop.xOffset, 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
        geometry={softTop.geo}
        castShadow
      >
        <meshStandardMaterial color="#272a30" roughness={0.92} />
        <Edges threshold={20} color={INK} />
      </mesh>

      {/* Flush Raked Front Windshield & Soft-Top Rear Heated Glass Window */}
      <FlushSlopedGlass
        zBottom={-1.95}
        yBottom={2.64}
        zTop={-0.45}
        yTop={4.02}
        width={3.95}
        isFront={true}
        color="#97c2d8"
        normalOffset={0.105}
      />
      <FlushSlopedGlass
        zBottom={3.15}
        yBottom={2.92}
        zTop={1.75}
        yTop={3.86}
        width={3.1}
        isFront={false}
        color="#7ea8be"
        normalOffset={0.105}
      />

      {/* Sculpted Tapered Side Windows */}
      <mesh
        position={[sideGlass.xOffset, 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
        geometry={sideGlass.geo}
      >
        <meshStandardMaterial color="#495f6e" roughness={0.4} metalness={0.25} />
        <Edges threshold={18} color={INK} />
      </mesh>

      {/* Silver Side Mirrors */}
      <CarPartBox pos={[-2.9, 2.82, -1.35]} size={[0.38, 0.25, 0.44]} color="#c8cfd7" />
      <CarPartBox pos={[2.9, 2.82, -1.35]} size={[0.38, 0.25, 0.44]} color="#c8cfd7" />

      {/* Front Grille Mouth & Angled LED Headlights (-Z) */}
      <CarPartBox pos={[0, 1.05, -6.26]} size={[3.1, 0.56, 0.12]} color="#22252a" />
      <CarPartBox
        pos={[-1.92, 1.72, -6.06]}
        size={[0.9, 0.24, 0.24]}
        color="#f5fbff"
        emissive="#dceeff"
        emissiveIntensity={0.45}
      />
      <CarPartBox
        pos={[1.92, 1.72, -6.06]}
        size={[0.9, 0.24, 0.24]}
        color="#f5fbff"
        emissive="#dceeff"
        emissiveIntensity={0.45}
      />

      {/* Signature ND Taillights, Plate & Dual Right Exhaust (+Z) */}
      <CarPartBox
        pos={[-1.9, 2.25, 6.18]}
        size={[1.05, 0.34, 0.14]}
        color="#d92b2b"
        emissive="#b81d1d"
        emissiveIntensity={0.45}
      />
      <CarPartBox
        pos={[1.9, 2.25, 6.18]}
        size={[1.05, 0.34, 0.14]}
        color="#d92b2b"
        emissive="#b81d1d"
        emissiveIntensity={0.45}
      />
      <CarPartBox pos={[0, 1.48, 6.2]} size={[1.15, 0.55, 0.1]} color="#f5f5f0" />
      <CarPartBox pos={[0, 0.78, 6.16]} size={[4.5, 0.36, 0.16]} color="#25282d" />
      <mesh position={[1.45, 0.76, 6.26]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.11, 0.11, 0.22, 10]} />
        <meshStandardMaterial color="#dce2e8" metalness={0.6} roughness={0.3} />
      </mesh>
      <mesh position={[1.74, 0.76, 6.26]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.11, 0.11, 0.22, 10]} />
        <meshStandardMaterial color="#dce2e8" metalness={0.6} roughness={0.3} />
      </mesh>

      {/* 17" Gunmetal Multi-Spoke Roadster Wheels */}
      {[
        [-2.6, -3.85],
        [2.6, -3.85],
        [-2.6, 3.75],
        [2.6, 3.75],
      ].map(([wx, wz], idx) => (
        <SportWheel key={idx} pos={[wx, 1.02, wz]} radius={1.02} width={0.58} rimColor="#7e8791" />
      ))}
    </group>
  );
};

/** 2. 2024 Soul Red Mazda CX-9 — Full 15.8' × 6.25' × 5.75' 3-Row Crossover SUV */
const RedMazdaCX9: React.FC = () => {
  const { body, cabin, sideGlass } = useMemo(() => {
    const lower = createSculptedProfileGeo(
      [
        [-7.75, 0.92],
        [-7.88, 2.25],
        [-7.65, 3.38],
        [-3.6, 3.74],
        [6.8, 3.82],
        [7.78, 3.55],
        [7.86, 1.95],
        [7.68, 0.95],
      ],
      6.24,
      0.24,
      0.1
    );
    const upper = createSculptedProfileGeo(
      [
        [-3.65, 3.66],
        [-1.15, 5.64],
        [5.45, 5.58],
        [6.3, 5.52],
        [7.48, 3.72],
      ],
      5.4,
      0.22,
      0.09
    );
    // Swept Mazda CX-9 side window daylight opening matching front A-pillar & rear D-pillar kickup
    const dlo = createSculptedProfileGeo(
      [
        [-3.12, 3.84],
        [-1.08, 5.42],
        [5.25, 5.36],
        [6.48, 4.18],
        [5.95, 3.88],
      ],
      5.45,
      0.01,
      0.01
    );
    return { body: lower, cabin: upper, sideGlass: dlo };
  }, []);

  return (
    <group>
      {/* Matte Dark Lower SUV Rocker & Bumper Cladding */}
      <CarPartBox pos={[0, 1.06, 0]} size={[6.28, 0.52, 15.25]} color="#282c32" />

      {/* Soul Red Crystal Sculpted Body & Tall Greenhouse */}
      <mesh
        position={[body.xOffset, 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
        geometry={body.geo}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#a61c26" roughness={0.58} metalness={0.22} />
        <Edges threshold={20} color={INK} />
      </mesh>
      <mesh
        position={[cabin.xOffset, 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
        geometry={cabin.geo}
        castShadow
      >
        <meshStandardMaterial color="#981822" roughness={0.6} metalness={0.2} />
        <Edges threshold={20} color={INK} />
      </mesh>

      {/* Flush Swept Front Windshield & Angled Rear Liftgate Glass */}
      <FlushSlopedGlass
        zBottom={-3.65}
        yBottom={3.66}
        zTop={-1.15}
        yTop={5.64}
        width={4.75}
        isFront={true}
        color="#93bed4"
        normalOffset={0.115}
      />
      <FlushSlopedGlass
        zBottom={7.48}
        yBottom={3.72}
        zTop={6.3}
        yTop={5.52}
        width={4.65}
        isFront={false}
        color="#7ea7bd"
        normalOffset={0.115}
      />

      {/* Sculpted Swept Side Windows + Gloss Black B/C Pillars */}
      <mesh
        position={[sideGlass.xOffset, 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
        geometry={sideGlass.geo}
      >
        <meshStandardMaterial color="#384856" roughness={0.38} metalness={0.25} />
        <Edges threshold={18} color={INK} />
      </mesh>
      <CarPartBox pos={[0, 4.62, 0.7]} size={[5.49, 1.46, 0.24]} color="#22262b" />
      <CarPartBox pos={[0, 4.6, 3.6]} size={[5.49, 1.42, 0.24]} color="#22262b" />

      {/* Side Mirrors */}
      <CarPartBox pos={[-3.24, 3.88, -2.1]} size={[0.42, 0.32, 0.5]} color="#a61c26" />
      <CarPartBox pos={[3.24, 3.88, -2.1]} size={[0.42, 0.32, 0.5]} color="#a61c26" />

      {/* Silver Roof Rails & Crossbars */}
      <CarPartBox pos={[-2.15, 5.76, 2.2]} size={[0.14, 0.12, 6.6]} color="#dce2e8" />
      <CarPartBox pos={[2.15, 5.76, 2.2]} size={[0.14, 0.12, 6.6]} color="#dce2e8" />
      <CarPartBox pos={[0, 5.84, 0.2]} size={[4.45, 0.1, 0.22]} color="#e6ecf2" />
      <CarPartBox pos={[0, 5.84, 4.1]} size={[4.45, 0.1, 0.22]} color="#e6ecf2" />

      {/* Front Mazda Shield Grille, Chrome Wing & LED Headlights (-Z) */}
      <CarPartBox pos={[0, 2.55, -7.94]} size={[3.6, 1.25, 0.14]} color="#22262b" />
      <CarPartBox pos={[0, 2.02, -7.96]} size={[4.2, 0.12, 0.16]} color="#e2e8ee" />
      <CarPartBox
        pos={[-2.35, 3.05, -7.84]}
        size={[1.05, 0.3, 0.22]}
        color="#f5fbff"
        emissive="#dceeff"
        emissiveIntensity={0.45}
      />
      <CarPartBox
        pos={[2.35, 3.05, -7.84]}
        size={[1.05, 0.3, 0.22]}
        color="#f5fbff"
        emissive="#dceeff"
        emissiveIntensity={0.45}
      />

      {/* High-Mounted CX-9 Slim Red LED Taillights, Chrome Garnish & Plate (+Z) */}
      <CarPartBox
        pos={[-2.1, 3.62, 7.9]}
        size={[1.55, 0.34, 0.14]}
        color="#e62e25"
        emissive="#c91e16"
        emissiveIntensity={0.45}
      />
      <CarPartBox
        pos={[2.1, 3.62, 7.9]}
        size={[1.55, 0.34, 0.14]}
        color="#e62e25"
        emissive="#c91e16"
        emissiveIntensity={0.45}
      />
      <CarPartBox pos={[0, 3.62, 7.91]} size={[2.7, 0.1, 0.14]} color="#dce3ea" />
      <CarPartBox pos={[0, 2.85, 7.92]} size={[1.2, 0.58, 0.1]} color="#f5f5f0" />
      <CarPartBox pos={[0, 1.05, 7.8]} size={[5.2, 0.38, 0.18]} color="#bfc7cf" />

      {/* 20" Silver Alloy SUV Wheels */}
      {[
        [-2.95, -4.85],
        [2.95, -4.85],
        [-2.95, 4.75],
        [2.95, 4.75],
      ].map(([wx, wz], idx) => (
        <SportWheel key={idx} pos={[wx, 1.24, wz]} radius={1.24} width={0.68} rimColor="#d6dde5" />
      ))}
    </group>
  );
};

/** 3. 2027 Forest Green Rivian R2 — Upright 15.2' × 6.14' × 5.6' Adventure SUV + Stadium Headlights */
const ForestGreenRivianR2: React.FC = () => {
  const { body, cabin, sideGlass } = useMemo(() => {
    const lower = createSculptedProfileGeo(
      [
        [-7.48, 1.05],
        [-7.58, 3.35],
        [-3.35, 3.68],
        [7.2, 3.68],
        [7.52, 3.45],
        [7.5, 1.08],
      ],
      6.12,
      0.22,
      0.09
    );
    const upper = createSculptedProfileGeo(
      [
        [-3.35, 3.64],
        [-1.45, 5.52],
        [6.42, 5.52],
        [7.32, 3.66],
      ],
      5.36,
      0.18,
      0.08
    );
    // Crisp upright Rivian R2 Safari side glass trapezoid
    const dlo = createSculptedProfileGeo(
      [
        [-2.96, 3.82],
        [-1.36, 5.34],
        [6.24, 5.34],
        [6.96, 3.82],
      ],
      5.41,
      0.01,
      0.01
    );
    return { body: lower, cabin: upper, sideGlass: dlo };
  }, []);

  return (
    <group>
      {/* High-clearance Off-Road Satin Black Lower Cladding */}
      <CarPartBox pos={[0, 1.18, 0]} size={[6.16, 0.56, 14.7]} color="#25282c" />

      {/* Rivian Forest Green Lower Adventure Body */}
      <mesh
        position={[body.xOffset, 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
        geometry={body.geo}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#2d4d3a" roughness={0.62} metalness={0.18} />
        <Edges threshold={20} color={INK} />
      </mesh>

      {/* Blacked-Out "Floating Halo" Greenhouse + Full Tinted Panoramic Glass Roof */}
      <mesh
        position={[cabin.xOffset, 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
        geometry={cabin.geo}
        castShadow
      >
        <meshStandardMaterial color="#24292e" roughness={0.72} />
        <Edges threshold={20} color={INK} />
      </mesh>
      <mesh position={[0, 5.61, 2.45]} castShadow>
        <boxGeometry args={[4.52, 0.08, 7.15]} />
        <meshStandardMaterial color="#314452" roughness={0.26} metalness={0.35} />
        <Edges threshold={18} color={INK} />
      </mesh>

      {/* Flush Upright Adventure Windshield & Powered Rear Drop-Glass */}
      <FlushSlopedGlass
        zBottom={-3.35}
        yBottom={3.64}
        zTop={-1.45}
        yTop={5.52}
        width={4.78}
        isFront={true}
        color="#93bdd4"
        normalOffset={0.105}
      />
      <FlushSlopedGlass
        zBottom={7.32}
        yBottom={3.66}
        zTop={6.42}
        yTop={5.52}
        width={4.68}
        isFront={false}
        color="#82acc4"
        normalOffset={0.105}
      />

      {/* Sculpted Trapezoidal Side Glass + B/C Pillars */}
      <mesh
        position={[sideGlass.xOffset, 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
        geometry={sideGlass.geo}
      >
        <meshStandardMaterial color="#364855" roughness={0.38} metalness={0.25} />
        <Edges threshold={18} color={INK} />
      </mesh>
      <CarPartBox pos={[0, 4.58, 0.65]} size={[5.45, 1.48, 0.24]} color="#202428" />
      <CarPartBox pos={[0, 4.58, 3.85]} size={[5.45, 1.48, 0.28]} color="#202428" />

      {/* Satin Black Side Mirrors */}
      <CarPartBox pos={[-3.18, 3.84, -2.0]} size={[0.42, 0.34, 0.48]} color="#25282c" />
      <CarPartBox pos={[3.18, 3.84, -2.0]} size={[0.42, 0.34, 0.48]} color="#25282c" />

      {/* ==== ICONIC RIVIAN FRONT STADIUM LIGHTBAR + VERTICAL OVAL HEADLIGHTS (-Z) ==== */}
      <CarPartBox
        pos={[0, 2.82, -7.64]}
        size={[5.5, 0.18, 0.14]}
        color="#ffffff"
        emissive="#e8f6ff"
        emissiveIntensity={1.2}
      />
      {[-1.76, 1.76].map((hx, idx) => (
        <group key={idx} position={[hx, 2.82, -7.67]}>
          <CarPartBox
            pos={[0, 0, 0]}
            size={[0.46, 0.88, 0.14]}
            color="#ffffff"
            emissive="#e8f6ff"
            emissiveIntensity={1.35}
          />
          <CarPartBox pos={[0, 0, 0.03]} size={[0.18, 0.46, 0.12]} color="#283038" />
        </group>
      ))}
      <CarPartBox pos={[0, 1.05, -7.6]} size={[4.2, 0.42, 0.18]} color="#aeb6be" />

      {/* ==== RIVIAN FULL-WIDTH REAR RED LED LIGHTBAR & SKID DIFFUSER (+Z) ==== */}
      <CarPartBox
        pos={[0, 3.48, 7.58]}
        size={[5.45, 0.2, 0.14]}
        color="#ff3b2f"
        emissive="#e62519"
        emissiveIntensity={0.85}
      />
      <CarPartBox pos={[0, 2.55, 7.59]} size={[1.2, 0.56, 0.1]} color="#f5f5f0" />
      <CarPartBox pos={[0, 1.08, 7.54]} size={[4.4, 0.42, 0.18]} color="#9ea6ae" />

      {/* Rugged All-Terrain Adventure Wheels */}
      {[
        [-2.9, -4.72],
        [2.9, -4.72],
        [-2.9, 4.72],
        [2.9, 4.72],
      ].map(([wx, wz], idx) => (
        <SportWheel key={idx} pos={[wx, 1.24, wz]} radius={1.24} width={0.7} rimColor="#5c636a" />
      ))}
    </group>
  );
};

/** 4. Visitor / Guest Vehicle — Clean Warm-Sand Storybook Sedan/Crossover (14.8' × 5.95' × 4.9') */
const GuestVehicle3D: React.FC = () => {
  const { body, cabin, sideGlass } = useMemo(() => {
    const lower = createSculptedProfileGeo(
      [
        [-7.25, 0.85],
        [-7.38, 1.95],
        [-7.05, 2.85],
        [-3.45, 3.25],
        [4.8, 3.32],
        [7.15, 3.15],
        [7.32, 1.85],
        [7.18, 0.88],
      ],
      5.92,
      0.22,
      0.09
    );
    const upper = createSculptedProfileGeo(
      [
        [-3.45, 3.2],
        [-1.1, 4.88],
        [3.55, 4.85],
        [5.75, 3.28],
      ],
      5.05,
      0.2,
      0.08
    );
    const dlo = createSculptedProfileGeo(
      [
        [-2.95, 3.38],
        [-1.02, 4.68],
        [3.42, 4.65],
        [5.18, 3.4],
      ],
      5.1,
      0.01,
      0.01
    );
    return { body: lower, cabin: upper, sideGlass: dlo };
  }, []);

  return (
    <group>
      <mesh
        position={[body.xOffset, 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
        geometry={body.geo}
        castShadow
        receiveShadow
      >
        <meshStandardMaterial color="#dfd7c8" roughness={0.62} metalness={0.18} />
        <Edges threshold={20} color={INK} />
      </mesh>
      <mesh
        position={[cabin.xOffset, 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
        geometry={cabin.geo}
        castShadow
      >
        <meshStandardMaterial color="#d5cdbe" roughness={0.64} metalness={0.15} />
        <Edges threshold={20} color={INK} />
      </mesh>
      <FlushSlopedGlass
        zBottom={-3.45}
        yBottom={3.2}
        zTop={-1.1}
        yTop={4.88}
        width={4.42}
        isFront={true}
        color="#93bed4"
        normalOffset={0.105}
      />
      <FlushSlopedGlass
        zBottom={5.75}
        yBottom={3.28}
        zTop={3.55}
        yTop={4.85}
        width={4.32}
        isFront={false}
        color="#7ea7bd"
        normalOffset={0.105}
      />
      <mesh
        position={[sideGlass.xOffset, 0, 0]}
        rotation={[0, Math.PI / 2, 0]}
        geometry={sideGlass.geo}
      >
        <meshStandardMaterial color="#3c4c5a" roughness={0.38} metalness={0.25} />
        <Edges threshold={18} color={INK} />
      </mesh>
      <CarPartBox pos={[0, 4.02, 1.15]} size={[5.14, 1.28, 0.22]} color="#25292e" />
      <CarPartBox pos={[-2.1, 2.35, -7.36]} size={[0.95, 0.28, 0.18]} color="#f5fbff" emissive="#dceeff" emissiveIntensity={0.4} />
      <CarPartBox pos={[2.1, 2.35, -7.36]} size={[0.95, 0.28, 0.18]} color="#f5fbff" emissive="#dceeff" emissiveIntensity={0.4} />
      <CarPartBox pos={[-2.0, 2.65, 7.3]} size={[1.25, 0.32, 0.14]} color="#e02f28" emissive="#c41e18" emissiveIntensity={0.4} />
      <CarPartBox pos={[2.0, 2.65, 7.3]} size={[1.25, 0.32, 0.14]} color="#e02f28" emissive="#c41e18" emissiveIntensity={0.4} />
      {[
        [-2.75, -4.45],
        [2.75, -4.45],
        [-2.75, 4.35],
        [2.75, 4.35],
      ].map(([wx, wz], idx) => (
        <SportWheel key={idx} pos={[wx, 1.12, wz]} radius={1.12} width={0.62} rimColor="#cfd6de" />
      ))}
    </group>
  );
};

const CAR_HALF_LEN: Record<HouseholdCarId, number> = {
  miata: 6.22,
  cx9: 7.92,
  rivian_r2: 7.62,
  guest: 7.38,
};

const zStreetCenter = (x: number) => 56.8 - 0.44 * x;
const zStreetFarCurb = (x: number) => 52.4 - 0.44 * x + 14.8;

function evalQuadBezier(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  t: number
): { x: number; z: number; dx: number; dz: number } {
  const u = 1 - t;
  const x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0];
  const z = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1];
  const dx = 2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0]);
  const dz = 2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1]);
  return { x, z, dx, dz };
}

function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}

interface ActiveCarActor {
  car: HouseholdCarId;
  mode: 'parked' | 'arriving' | 'shifting' | 'departing';
  targetPos: [number, number, number];
  targetRotY: number;
  backedIn: boolean;
  streetParked: boolean;
  fromPos: [number, number, number];
  fromRotY: number;
  delay: number;
  progress: number;
}

const CarMeshByKind: React.FC<{ car: HouseholdCarId }> = ({ car }) =>
  car === 'miata' ? (
    <SilverMiataND2 />
  ) : car === 'cx9' ? (
    <RedMazdaCX9 />
  ) : car === 'guest' ? (
    <GuestVehicle3D />
  ) : (
    <ForestGreenRivianR2 />
  );

const RivianBatteryBadge: React.FC = () => {
  const editMode = useLayoutStore((s) => s.editMode);
  const haModalOpen = useHomeStore((s) => s.haModalOpen);
  const selectedDeviceId = useHomeStore((s) => s.selectedDeviceId);
  const selectDevice = useHomeStore((s) => s.selectDevice);
  const socRaw = useHomeStore((s) => s.entities[RIVIAN_DEVICE_ID]?.state);
  const charging = useHomeStore(
    (s) => s.entities['binary_sensor.driveway_slider_charging_status']?.state === 'on'
  );
  const preconditioning = useHomeStore(
    (s) => s.entities['binary_sensor.driveway_slider_cabin_climate_preconditioning']?.state === 'on'
  );

  if (editMode || haModalOpen) return null;

  const socNum = Number(socRaw);
  const hasSoc = Number.isFinite(socNum);
  const pct = hasSoc ? Math.max(0, Math.min(100, Math.round(socNum))) : null;
  const isSelected = selectedDeviceId === RIVIAN_DEVICE_ID;
  const fillColor = charging
    ? '#2f9e44'
    : pct !== null && pct <= 20
    ? '#d9482b'
    : pct !== null && pct < 50
    ? '#e68a2e'
    : '#4f8f5f';

  return (
    <group position={[0, 7.65, 1.1]}>
      <Html center zIndexRange={[16, 0]}>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            selectDevice(RIVIAN_DEVICE_ID);
          }}
          title="Slider (Rivian R2) — tap for battery & cabin status"
          className={`px-2 py-0.5 rounded-full border-2 border-[#2b221c] shadow-[2px_2px_0px_#2b221c] flex items-center gap-1.5 text-[11px] font-bold text-[#2b221c] whitespace-nowrap cursor-pointer transition hover:scale-105 active:scale-95 ${
            isSelected
              ? 'bg-[#ffe8b3] ring-2 ring-[#d9653b]'
              : charging
              ? 'bg-[#e6f7ea]'
              : preconditioning
              ? 'bg-[#ffece2]'
              : 'bg-[#fffdf7]/95'
          }`}
        >
          {/* Mini Storybook battery icon with live fill */}
          <span className="inline-flex items-center">
            <span className="w-[18px] h-[10px] rounded-[2.5px] border-[1.5px] border-[#2b221c] bg-[#efe3ca] p-[1px] flex items-center overflow-hidden">
              <span
                className="h-full rounded-[1px] transition-all"
                style={{
                  width: `${pct ?? 50}%`,
                  backgroundColor: fillColor,
                }}
              />
            </span>
            <span className="w-[2px] h-[5px] bg-[#2b221c] rounded-r-[1px]" />
          </span>
          <span className="font-mono-tech leading-none">{pct !== null ? `${pct}%` : '—'}</span>
          {charging && <Zap className="w-3 h-3 text-[#2f9e44] fill-[#2f9e44] animate-pulse" />}
          {preconditioning && <Flame className="w-3 h-3 text-[#d9653b] fill-[#f4b942] animate-pulse" />}
        </button>
      </Html>
    </group>
  );
};

const AnimatedDrivewayCar: React.FC<{
  actor: ActiveCarActor;
  onDepartComplete: (car: HouseholdCarId) => void;
  onSettleComplete: (car: HouseholdCarId) => void;
}> = ({ actor, onDepartComplete, onSettleComplete }) => {
  const selectDevice = useHomeStore((s) => s.selectDevice);
  const rootRef = useRef<THREE.Group>(null);
  const chassisRef = useRef<THREE.Group>(null);
  const headGlowRef = useRef<THREE.Group>(null);
  const brakeGlowRef = useRef<THREE.Group>(null);
  const reverseGlowRef = useRef<THREE.Group>(null);

  const motionRef = useRef<CarMotionState>({
    wheelAngle: 0,
    steerAngle: 0,
    speed: 0,
    braking: 0,
    reversing: false,
  });

  const simRef = useRef({
    mode: actor.mode,
    progress: actor.mode === 'parked' ? 1 : 0,
    delayLeft: actor.delay,
    lastX: actor.targetPos[0],
    lastZ: actor.targetPos[2],
    lastYaw: actor.targetRotY + (actor.backedIn ? Math.PI : 0),
    settledNotified: actor.mode === 'parked',
  });

  useEffect(() => {
    if (actor.mode === 'arriving') {
      const streetX = actor.streetParked ? (actor.backedIn ? 14.6 : -11.8) : 13.4;
      simRef.current.mode = 'arriving';
      simRef.current.progress = 0;
      simRef.current.delayLeft = actor.delay;
      simRef.current.lastX = streetX;
      simRef.current.lastZ = actor.streetParked ? zStreetFarCurb(streetX) : zStreetCenter(streetX);
      simRef.current.settledNotified = false;
    } else if (actor.mode === 'shifting') {
      simRef.current.mode = 'shifting';
      simRef.current.progress = 0;
      simRef.current.delayLeft = 0;
      simRef.current.settledNotified = false;
    } else if (actor.mode === 'departing') {
      simRef.current.mode = 'departing';
      simRef.current.progress = 0;
      simRef.current.delayLeft = actor.delay;
      simRef.current.settledNotified = false;
    }
  }, [actor.mode, actor.targetPos[0], actor.targetPos[2], actor.backedIn, actor.streetParked, actor.delay]);

  const halfL = CAR_HALF_LEN[actor.car];

  useFrame((_, delta) => {
    const root = rootRef.current;
    if (!root) return;
    const dt = Math.min(delta, 0.05);
    const sim = simRef.current;
    const parkedYaw = actor.targetRotY + (actor.backedIn ? Math.PI : 0);

    if (sim.delayLeft > 0) {
      sim.delayLeft = Math.max(0, sim.delayLeft - dt);
      root.visible = sim.mode !== 'arriving';
      return;
    }
    root.visible = true;

    let x = actor.targetPos[0];
    let z = actor.targetPos[2];
    let yaw = parkedYaw;
    let reversing = false;
    let braking = 0;

    if (sim.mode === 'arriving') {
      const dur = actor.streetParked ? 3.4 : actor.backedIn ? 5.0 : 3.9;
      sim.progress = Math.min(1, sim.progress + dt / dur);
      const streetStart: [number, number] = [13.4, zStreetCenter(13.4)];
      const apronCtrl: [number, number] = [actor.targetPos[0], zStreetCenter(actor.targetPos[0]) - 0.6];
      const spotEnd: [number, number] = [actor.targetPos[0], actor.targetPos[2]];

      if (actor.streetParked) {
        // Cruise parallel along Sierra Point Rd's far curb straight into the parallel parking spot!
        const startX = actor.backedIn ? 14.6 : -11.8;
        const e = easeInOutCubic(sim.progress);
        x = startX + (actor.targetPos[0] - startX) * e;
        z = zStreetFarCurb(x);
        yaw = parkedYaw;
        braking = sim.progress > 0.7 ? Math.sin(((sim.progress - 0.7) / 0.3) * Math.PI) : 0;
      } else if (!actor.backedIn) {
        const e = easeInOutCubic(sim.progress);
        const pt = evalQuadBezier(streetStart, apronCtrl, spotEnd, e);
        x = pt.x;
        z = pt.z;
        const curveYaw = Math.atan2(-pt.dx, -pt.dz);
        const alignBlend = Math.max(0, (sim.progress - 0.82) / 0.18);
        yaw = lerpAngle(curveYaw, parkedYaw, alignBlend);
        braking = sim.progress > 0.72 ? Math.sin(((sim.progress - 0.72) / 0.28) * Math.PI) : 0;
      } else {
        // Pull past driveway on Sierra Point Rd, pause in brake/reverse, then back smoothly into lane!
        const pullPastX = actor.targetPos[0] - 3.0;
        const pullPastPt: [number, number] = [pullPastX, zStreetCenter(pullPastX)];
        if (sim.progress < 0.34) {
          const u = easeInOutCubic(sim.progress / 0.34);
          x = streetStart[0] + (pullPastPt[0] - streetStart[0]) * u;
          z = streetStart[1] + (pullPastPt[1] - streetStart[1]) * u;
          yaw = Math.atan2(-(pullPastPt[0] - streetStart[0]), -(pullPastPt[1] - streetStart[1]));
          braking = sim.progress > 0.24 ? (sim.progress - 0.24) / 0.1 : 0;
        } else if (sim.progress < 0.42) {
          x = pullPastPt[0];
          z = pullPastPt[1];
          yaw = Math.atan2(-(pullPastPt[0] - streetStart[0]), -(pullPastPt[1] - streetStart[1]));
          braking = 1;
          reversing = sim.progress > 0.38;
        } else {
          reversing = true;
          const u = easeInOutCubic((sim.progress - 0.42) / 0.58);
          const pt = evalQuadBezier(pullPastPt, apronCtrl, spotEnd, u);
          x = pt.x;
          z = pt.z;
          const revYaw = Math.atan2(pt.dx, pt.dz);
          const alignBlend = Math.max(0, (u - 0.78) / 0.22);
          yaw = lerpAngle(revYaw, parkedYaw, alignBlend);
          braking = u > 0.75 ? Math.sin(((u - 0.75) / 0.25) * Math.PI) : 0;
        }
      }

      if (sim.progress >= 1 && !sim.settledNotified) {
        sim.mode = 'parked';
        sim.settledNotified = true;
        onSettleComplete(actor.car);
      }
    } else if (sim.mode === 'shifting') {
      sim.progress = Math.min(1, sim.progress + dt / 1.8);
      const e = easeInOutCubic(sim.progress);
      x = actor.fromPos[0] + (actor.targetPos[0] - actor.fromPos[0]) * e;
      z = actor.fromPos[2] + (actor.targetPos[2] - actor.fromPos[2]) * e;
      yaw = lerpAngle(actor.fromRotY, parkedYaw, e);
      const dz = actor.targetPos[2] - actor.fromPos[2];
      reversing = actor.backedIn ? dz < 0 : dz > 0;
      braking = sim.progress > 0.68 ? Math.sin(((sim.progress - 0.68) / 0.32) * Math.PI) : 0;
      if (sim.progress >= 1 && !sim.settledNotified) {
        sim.mode = 'parked';
        sim.settledNotified = true;
        onSettleComplete(actor.car);
      }
    } else if (sim.mode === 'departing') {
      sim.progress = Math.min(1, sim.progress + dt / (actor.streetParked ? 2.8 : 3.4));
      const e = easeInOutCubic(sim.progress);
      if (actor.streetParked) {
        const exitX = actor.backedIn ? -12.8 : 14.8;
        x = actor.fromPos[0] + (exitX - actor.fromPos[0]) * e;
        z = zStreetFarCurb(x);
        yaw = actor.fromRotY;
        reversing = false;
        braking = sim.progress < 0.12 ? 1 - sim.progress / 0.12 : 0;
      } else {
        const spotStart: [number, number] = [actor.fromPos[0], actor.fromPos[2]];
        const apronCtrl: [number, number] = [actor.fromPos[0], zStreetCenter(actor.fromPos[0]) - 0.5];
        const streetExit: [number, number] = [13.5, zStreetCenter(13.5)];
        const pt = evalQuadBezier(spotStart, apronCtrl, streetExit, e);
        x = pt.x;
        z = pt.z;
        reversing = !actor.backedIn;
        const curveYaw = reversing ? Math.atan2(pt.dx, pt.dz) : Math.atan2(-pt.dx, -pt.dz);
        yaw = lerpAngle(actor.fromRotY, curveYaw, Math.min(1, sim.progress * 3.2));
        braking = sim.progress < 0.14 ? 1 - sim.progress / 0.14 : 0;
      }
      if (sim.progress >= 1) {
        onDepartComplete(actor.car);
        return;
      }
    }

    const stepDx = x - sim.lastX;
    const stepDz = z - sim.lastZ;
    const stepDist = Math.hypot(stepDx, stepDz);
    const speed = dt > 0.0001 ? stepDist / dt : 0;
    const signedRoll = stepDist * (reversing ? -1 : 1);
    const yawRate = dt > 0.0001 ? Math.atan2(Math.sin(yaw - sim.lastYaw), Math.cos(yaw - sim.lastYaw)) / dt : 0;

    motionRef.current.wheelAngle += signedRoll;
    motionRef.current.speed = speed;
    motionRef.current.braking = braking;
    motionRef.current.reversing = reversing;
    const targetSteer = Math.max(-0.42, Math.min(0.42, yawRate * 0.22 * (reversing ? -1 : 1)));
    motionRef.current.steerAngle += (targetSteer - motionRef.current.steerAngle) * Math.min(1, dt * 10);

    sim.lastX = x;
    sim.lastZ = z;
    sim.lastYaw = yaw;

    root.position.set(x, actor.targetPos[1], z);
    root.rotation.set(0, yaw, 0);

    if (chassisRef.current) {
      const targetPitch = -braking * 0.026 * (reversing ? -1 : 1);
      chassisRef.current.rotation.x += (targetPitch - chassisRef.current.rotation.x) * Math.min(1, dt * 9);
    }
    const moving = sim.mode !== 'parked' && (speed > 0.08 || braking > 0.08);
    if (headGlowRef.current) headGlowRef.current.visible = moving;
    if (brakeGlowRef.current) brakeGlowRef.current.visible = moving && braking > 0.12;
    if (reverseGlowRef.current) reverseGlowRef.current.visible = moving && reversing;
  });

  return (
    <CarMotionContext.Provider value={motionRef}>
      <group
        ref={rootRef}
        position={actor.targetPos}
        rotation={[0, actor.targetRotY + (actor.backedIn ? Math.PI : 0), 0]}
      >
        <group
          ref={chassisRef}
          onClick={
            actor.car === 'rivian_r2'
              ? (e) => {
                  if (e.delta > 6) return;
                  e.stopPropagation();
                  selectDevice(RIVIAN_DEVICE_ID);
                }
              : undefined
          }
        >
          <CarMeshByKind car={actor.car} />
          {actor.car === 'rivian_r2' && <RivianBatteryBadge />}

          {/* Active Headlight Pavement Beams while driving */}
          <group ref={headGlowRef} visible={false}>
            {[-1.75, 1.75].map((hx, i) => (
              <mesh
                key={i}
                position={[hx, 0.08, -halfL - 2.3]}
                rotation={[-Math.PI / 2, 0, 0]}
              >
                <coneGeometry args={[1.15, 4.4, 12, 1, true]} />
                <meshBasicMaterial
                  color="#fff4cc"
                  transparent
                  opacity={0.22}
                  side={THREE.DoubleSide}
                  depthWrite={false}
                />
              </mesh>
            ))}
          </group>

          {/* Active Red Brake Light Flare */}
          <group ref={brakeGlowRef} visible={false}>
            {[-1.8, 1.8].map((bx, i) => (
              <mesh key={i} position={[bx, 2.55, halfL + 0.08]}>
                <boxGeometry args={[1.25, 0.36, 0.09]} />
                <meshBasicMaterial color="#ff2a1a" transparent opacity={0.85} />
              </mesh>
            ))}
          </group>

          {/* Active White Reverse Lamps when backing in or out */}
          <group ref={reverseGlowRef} visible={false}>
            {[-1.35, 1.35].map((rx, i) => (
              <mesh key={i} position={[rx, 2.35, halfL + 0.1]}>
                <boxGeometry args={[0.48, 0.24, 0.08]} />
                <meshBasicMaterial color="#ffffff" />
              </mesh>
            ))}
          </group>
        </group>
      </group>
    </CarMotionContext.Provider>
  );
};

export const DrivewayFleet3D: React.FC<{
  slots: DrivewaySlotConfig[];
}> = ({ slots }) => {
  const replayTick = useHomeStore((s) => s.drivewayReplayTick);
  const vehicleDetected = useHomeStore(
    (s) => s.entities['binary_sensor.rlc_833a_vehicle']?.state === 'on'
  );
  const mountedRef = useRef(false);
  const lastReplayRef = useRef(replayTick);
  const prevVehicleSensorRef = useRef(vehicleDetected);

  const [actors, setActors] = useState<ActiveCarActor[]>(() =>
    slots.map((sl) => ({
      car: sl.car,
      mode: 'parked',
      targetPos: sl.pos,
      targetRotY: sl.rotY,
      backedIn: Boolean(sl.backedIn),
      streetParked: Boolean(sl.streetParked),
      fromPos: sl.pos,
      fromRotY: sl.rotY + (sl.backedIn ? Math.PI : 0),
      delay: 0,
      progress: 1,
    }))
  );

  const slotSig = slots
    .map(
      (s) =>
        `${s.car}:${s.pos[0].toFixed(2)},${s.pos[2].toFixed(2)}:${s.backedIn ? 1 : 0}:${
          s.streetParked ? 1 : 0
        }`
    )
    .join('|');

  useEffect(() => {
    const forceReplay = replayTick !== lastReplayRef.current;
    lastReplayRef.current = replayTick;

    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }

    setActors((prev) => {
      const next: ActiveCarActor[] = [];
      let arriveIdx = 0;

      for (const sl of slots) {
        const existing = prev.find((a) => a.car === sl.car && a.mode !== 'departing');
        const fullYaw = sl.rotY + (sl.backedIn ? Math.PI : 0);
        if (!existing || forceReplay || existing.streetParked !== Boolean(sl.streetParked)) {
          next.push({
            car: sl.car,
            mode: 'arriving',
            targetPos: sl.pos,
            targetRotY: sl.rotY,
            backedIn: Boolean(sl.backedIn),
            streetParked: Boolean(sl.streetParked),
            fromPos: sl.pos,
            fromRotY: fullYaw,
            delay: arriveIdx * 0.65,
            progress: 0,
          });
          arriveIdx++;
        } else {
          const moved =
            Math.hypot(existing.targetPos[0] - sl.pos[0], existing.targetPos[2] - sl.pos[2]) > 0.25 ||
            existing.backedIn !== Boolean(sl.backedIn);
          if (moved) {
            next.push({
              car: sl.car,
              mode: 'shifting',
              targetPos: sl.pos,
              targetRotY: sl.rotY,
              backedIn: Boolean(sl.backedIn),
              streetParked: Boolean(sl.streetParked),
              fromPos: existing.targetPos,
              fromRotY: existing.targetRotY + (existing.backedIn ? Math.PI : 0),
              delay: 0,
              progress: 0,
            });
          } else {
            next.push({
              ...existing,
              targetPos: sl.pos,
              targetRotY: sl.rotY,
              backedIn: Boolean(sl.backedIn),
              streetParked: Boolean(sl.streetParked),
            });
          }
        }
      }

      if (!forceReplay) {
        let departIdx = 0;
        for (const old of prev) {
          if (old.mode === 'departing') {
            next.push(old);
            continue;
          }
          const stillHere = slots.some((s) => s.car === old.car);
          if (!stillHere) {
            next.push({
              ...old,
              mode: 'departing',
              fromPos: old.targetPos,
              fromRotY: old.targetRotY + (old.backedIn ? Math.PI : 0),
              delay: departIdx * 0.45,
              progress: 0,
            });
            departIdx++;
          }
        }
      }

      return next;
    });
  }, [slotSig, replayTick]);

  // If the live Reolink driveway vehicle AI sensor transitions off → on while a car isn't already animating,
  // trigger a fresh arrival on the outermost parked car!
  useEffect(() => {
    const wasOn = prevVehicleSensorRef.current;
    prevVehicleSensorRef.current = vehicleDetected;
    if (!wasOn && vehicleDetected) {
      setActors((prev) => {
        if (prev.some((a) => a.mode !== 'parked') || prev.length === 0) return prev;
        // Pick the car closest to the street (largest Z) as the newly arriving vehicle
        let outerIdx = 0;
        for (let i = 1; i < prev.length; i++) {
          if (prev[i].targetPos[2] > prev[outerIdx].targetPos[2]) outerIdx = i;
        }
        return prev.map((a, idx) =>
          idx === outerIdx ? { ...a, mode: 'arriving', delay: 0, progress: 0 } : a
        );
      });
    }
  }, [vehicleDetected]);

  const handleDepartComplete = (car: HouseholdCarId) => {
    setActors((prev) => prev.filter((a) => !(a.car === car && a.mode === 'departing')));
  };

  const handleSettleComplete = (car: HouseholdCarId) => {
    setActors((prev) =>
      prev.map((a) => (a.car === car && a.mode !== 'departing' ? { ...a, mode: 'parked', progress: 1 } : a))
    );
  };

  return (
    <group>
      {actors.map((actor) => (
        <AnimatedDrivewayCar
          key={`${actor.car}-${actor.mode === 'departing' ? 'out' : 'in'}`}
          actor={actor}
          onDepartComplete={handleDepartComplete}
          onSettleComplete={handleSettleComplete}
        />
      ))}
    </group>
  );
};
