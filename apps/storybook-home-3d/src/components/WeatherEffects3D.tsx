import React, { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { Edges } from '@react-three/drei';
import * as THREE from 'three';
import type { PrecipLevel, ResolvedWeatherMood } from '../utils/weatherMood';
import { useHomeStore } from '../store/useHomeStore';

const NOOP_RAYCAST: THREE.Object3D['raycast'] = () => null;

const MAX_RAIN_DROPS = 680;
const MAX_RIPPLES = 44;
const WIND_RIBBON_COUNT = 5;
const WIND_LEAF_COUNT = 10;

interface RainTierConfig {
  drops: number;
  ripples: number;
  speedMult: number;
  lenMult: number;
  thickMult: number;
  opacity: number;
  rippleSpeed: number;
  rippleOpacity: number;
  rippleScale: number;
}

const RAIN_TIERS: Record<Exclude<PrecipLevel, 'none'>, RainTierConfig> = {
  drizzle: {
    drops: 95,
    ripples: 9,
    speedMult: 0.78,
    lenMult: 0.74,
    thickMult: 0.68,
    opacity: 0.34,
    rippleSpeed: 0.72,
    rippleOpacity: 0.3,
    rippleScale: 0.78,
  },
  light: {
    drops: 215,
    ripples: 17,
    speedMult: 1.0,
    lenMult: 1.0,
    thickMult: 0.96,
    opacity: 0.5,
    rippleSpeed: 1.0,
    rippleOpacity: 0.44,
    rippleScale: 0.95,
  },
  moderate: {
    drops: 420,
    ripples: 30,
    speedMult: 1.24,
    lenMult: 1.32,
    thickMult: 1.24,
    opacity: 0.66,
    rippleSpeed: 1.3,
    rippleOpacity: 0.58,
    rippleScale: 1.12,
  },
  heavy: {
    drops: 680,
    ripples: 44,
    speedMult: 1.46,
    lenMult: 1.64,
    thickMult: 1.5,
    opacity: 0.8,
    rippleSpeed: 1.58,
    rippleOpacity: 0.72,
    rippleScale: 1.28,
  },
};

interface RainParticle {
  x: number;
  y: number;
  z: number;
  speed: number;
  len: number;
}

interface PuddleRipple {
  x: number;
  y: number;
  z: number;
  phase: number;
  speed: number;
  maxScale: number;
}

interface DriftingLeaf {
  originX: number;
  originY: number;
  originZ: number;
  phase: number;
  speedFactor: number;
  swirlAmp: number;
  spinSpeed: number;
}

/** Returns minimum Y floor for a raindrop so it never rains INSIDE cutaway rooms! */
function minDropY(x: number, z: number, l3TopY: number, l2FrontRoofY: number): number {
  if (x > -12.5 && x < 12.5 && z > -23.0 && z < 23.4) {
    return z < 0.2 ? l3TopY + 8.1 : l2FrontRoofY + 8.8;
  }
  if (x > -12.0 && x < 12.0 && z >= -29.4 && z <= -22.8) {
    return l3TopY + 0.4;
  }
  if (z <= -22.5) return 7.7;
  if (x < -12.2 && z > -22.5 && z < 23.0) return 7.0;
  return 0.35;
}

/**
 * 4-tier wind-slanted 3D diorama rain streaks + expanding wet-pavement ripples.
 * Clearly distinguishes Light Drizzle -> Light Rain -> Steady Rain -> Heavy Downpour.
 */
const DioramaRainAndRipples: React.FC<{
  precipLevel: Exclude<PrecipLevel, 'none'>;
  windSpeedMph: number;
  windBearingDeg: number;
  isNight: boolean;
  floorOffsetsRef: React.MutableRefObject<{ y1: number; y2: number; y3: number }>;
}> = ({ precipLevel, windSpeedMph, windBearingDeg, isNight, floorOffsetsRef }) => {
  const rainMeshRef = useRef<THREE.InstancedMesh>(null);
  const rippleMeshRef = useRef<THREE.InstancedMesh>(null);
  const focusPreset = useHomeStore((s) => s.focusPreset);
  const exploded = useHomeStore((s) => s.exploded);

  const tier = RAIN_TIERS[precipLevel];

  const { particles, ripples, dummy, dropQuat, upVec, dirVec } = useMemo(() => {
    const pts: RainParticle[] = [];
    for (let i = 0; i < MAX_RAIN_DROPS; i++) {
      const x = -16.5 + Math.random() * 33.0;
      const z = -49.0 + Math.random() * 107.0;
      pts.push({
        x,
        y: 2 + Math.random() * 34,
        z,
        speed: 30 + Math.random() * 12,
        len: 1.3 + Math.random() * 0.78,
      });
    }

    const rps: PuddleRipple[] = [];
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const inFront = i < 29;
      let rx = 0;
      let ry = 0.31;
      let rz = 38;
      if (inFront) {
        const onRoad = i < 12;
        rx = -13.0 + Math.random() * 26.0;
        const zCurb = 52.4 - 0.44 * rx;
        if (onRoad) {
          rz = zCurb + 0.8 + Math.random() * 5.6;
          ry = 0.21;
        } else {
          rx = -8.5 + Math.random() * 18.2;
          rz = 25.0 + Math.random() * (51.0 - 0.44 * rx - 25.5);
          ry = 0.31;
        }
      } else {
        rx = -13.2 + Math.random() * 23.0;
        rz = -34.0 + Math.random() * 9.5;
        ry = 7.64;
      }
      rps.push({
        x: rx,
        y: ry,
        z: rz,
        phase: Math.random(),
        speed: 0.52 + Math.random() * 0.42,
        maxScale: 0.42 + Math.random() * 0.38,
      });
    }

    return {
      particles: pts,
      ripples: rps,
      dummy: new THREE.Object3D(),
      dropQuat: new THREE.Quaternion(),
      upVec: new THREE.Vector3(0, 1, 0),
      dirVec: new THREE.Vector3(),
    };
  }, []);

  useFrame((_, delta) => {
    const dt = Math.min(0.05, delta);
    const mesh = rainMeshRef.current;
    const rMesh = rippleMeshRef.current;
    if (!mesh || !rMesh) return;

    const toRad = (((windBearingDeg + 180) % 360) * Math.PI) / 180;
    const gustBoost = precipLevel === 'heavy' ? 1.25 : precipLevel === 'moderate' ? 1.12 : 1.0;
    const lateralSpeed = Math.min(windSpeedMph, 38) * 0.34 * gustBoost;
    const vx = -Math.sin(toRad) * lateralSpeed;
    const vz = Math.cos(toRad) * lateralSpeed;

    const l2Y = floorOffsetsRef.current.y2;
    const l3Y = floorOffsetsRef.current.y3;

    for (let i = 0; i < MAX_RAIN_DROPS; i++) {
      if (i >= tier.drops) {
        dummy.position.set(0, -999, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
        continue;
      }

      const p = particles[i];
      const vy = -p.speed * tier.speedMult;
      p.x += vx * dt;
      p.y += vy * dt;
      p.z += vz * dt;

      const floorY = minDropY(p.x, p.z, l3Y, l2Y);
      if (
        p.y < floorY ||
        p.x < -18.0 ||
        p.x > 18.0 ||
        p.z < -51.0 ||
        p.z > 61.5
      ) {
        p.x = -16.5 + Math.random() * 33.0;
        p.z = -49.0 + Math.random() * 107.0;
        p.y = Math.max(l3Y + 14, 30) + Math.random() * 10;
      }

      dirVec.set(-vx, -vy, -vz).normalize();
      dropQuat.setFromUnitVectors(upVec, dirVec);

      dummy.position.set(p.x, p.y, p.z);
      dummy.quaternion.copy(dropQuat);
      dummy.scale.set(tier.thickMult, p.len * tier.lenMult, tier.thickMult);
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;

    const hideL2Yard = !exploded && focusPreset === 'floor1';
    for (let i = 0; i < MAX_RIPPLES; i++) {
      const rp = ripples[i];
      if (i >= tier.ripples || (hideL2Yard && rp.y > 4)) {
        dummy.position.set(0, -999, 0);
        dummy.scale.set(0, 0, 0);
        dummy.updateMatrix();
        rMesh.setMatrixAt(i, dummy.matrix);
        continue;
      }
      rp.phase = (rp.phase + dt * rp.speed * tier.rippleSpeed) % 1;
      const s = (0.12 + rp.phase * rp.maxScale) * tier.rippleScale;
      const fade = Math.sin(rp.phase * Math.PI);
      dummy.position.set(rp.x, rp.y, rp.z);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.scale.set(s, s, Math.max(0.01, fade));
      dummy.updateMatrix();
      rMesh.setMatrixAt(i, dummy.matrix);
    }
    rMesh.instanceMatrix.needsUpdate = true;
  });

  const rainColor = isNight
    ? precipLevel === 'heavy'
      ? '#cbe3fa'
      : '#b4d2ee'
    : precipLevel === 'heavy'
    ? '#2b4a69'
    : precipLevel === 'moderate'
    ? '#3a5b7c'
    : '#537391';

  return (
    <group>
      <instancedMesh
        ref={rainMeshRef}
        args={[undefined, undefined, MAX_RAIN_DROPS]}
        raycast={NOOP_RAYCAST}
        frustumCulled={false}
      >
        <cylinderGeometry args={[0.032, 0.032, 1.0, 4]} />
        <meshBasicMaterial
          color={rainColor}
          transparent
          opacity={tier.opacity}
          depthWrite={false}
        />
      </instancedMesh>

      <instancedMesh
        ref={rippleMeshRef}
        args={[undefined, undefined, MAX_RIPPLES]}
        raycast={NOOP_RAYCAST}
        frustumCulled={false}
      >
        <ringGeometry args={[0.7, 1.0, 16]} />
        <meshBasicMaterial
          color={isNight ? '#b4d0ec' : '#4a6b8a'}
          transparent
          opacity={tier.rippleOpacity}
          side={THREE.DoubleSide}
          depthWrite={false}
        />
      </instancedMesh>
    </group>
  );
};

/**
 * Soft Ghibli-style translucent breeze ribbons + tiny drifting hillside leaves
 * that glide smoothly downwind around the exterior lot when wind >= 11 mph.
 */
const BreezeRibbonsAndLeaves: React.FC<{
  windSpeedMph: number;
  windBearingDeg: number;
  isNight: boolean;
}> = ({ windSpeedMph, windBearingDeg, isNight }) => {
  const ribbonRefs = useRef<(THREE.Mesh | null)[]>([]);
  const ribbonMatRefs = useRef<(THREE.MeshBasicMaterial | null)[]>([]);
  const leafMeshRef = useRef<THREE.InstancedMesh>(null);

  const { ribbonGeo, ribbonMeta, leaves, dummy } = useMemo(() => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const z = (t - 0.5) * 9.5;
      const x = Math.sin(t * Math.PI * 2) * 0.65;
      const y = Math.cos(t * Math.PI * 1.5) * 0.28;
      pts.push(new THREE.Vector3(x, y, z));
    }
    const rGeo = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 28, 0.038, 6, false);

    const lanes: { x: number; y: number; z: number; phase: number; travel: number }[] = [
      { x: -16.5, y: 12.5, z: 22.0, phase: 0.0, travel: 26 },
      { x: 1.5, y: 9.0, z: 38.0, phase: 0.37, travel: 24 },
      { x: 16.0, y: 14.0, z: -8.0, phase: 0.61, travel: 26 },
      { x: -2.0, y: 16.5, z: -38.0, phase: 0.83, travel: 25 },
      { x: -15.5, y: 19.0, z: -24.0, phase: 0.19, travel: 25 },
    ];

    const treeOrigins: [number, number, number][] = [
      [13.2, 5.2, 34.2],
      [-15.2, 8.5, 34.5],
      [-15.5, 11.2, 14.0],
      [14.5, 10.4, -10.5],
      [-10.5, 12.5, -48.5],
    ];
    const lvs: DriftingLeaf[] = Array.from({ length: WIND_LEAF_COUNT }).map((_, i) => {
      const o = treeOrigins[i % treeOrigins.length];
      return {
        originX: o[0] + (Math.random() - 0.5) * 2.2,
        originY: o[1] + (Math.random() - 0.5) * 1.4,
        originZ: o[2] + (Math.random() - 0.5) * 2.2,
        phase: i / WIND_LEAF_COUNT + Math.random() * 0.12,
        speedFactor: 0.85 + Math.random() * 0.35,
        swirlAmp: 0.7 + Math.random() * 0.8,
        spinSpeed: 2.2 + Math.random() * 2.0,
      };
    });

    return {
      ribbonGeo: rGeo,
      ribbonMeta: lanes,
      leaves: lvs,
      dummy: new THREE.Object3D(),
    };
  }, []);

  useFrame(({ clock }) => {
    const t = clock.getElapsedTime();
    const toRad = (((windBearingDeg + 180) % 360) * Math.PI) / 180;
    const dirX = -Math.sin(toRad);
    const dirZ = Math.cos(toRad);
    const yaw = Math.atan2(dirX, dirZ);

    const cycleRate = 0.08 + Math.min(windSpeedMph, 34) * 0.0075;
    const strength = THREE.MathUtils.clamp((windSpeedMph - 10) / 18, 0, 1);

    ribbonMeta.forEach((lane, idx) => {
      const mesh = ribbonRefs.current[idx];
      const mat = ribbonMatRefs.current[idx];
      if (!mesh || !mat) return;
      if (strength <= 0.02 || (idx >= 3 && windSpeedMph < 19)) {
        mat.opacity = 0;
        return;
      }
      const u = (t * cycleRate + lane.phase) % 1;
      if (u > 0.68) {
        mat.opacity = 0;
        return;
      }
      const p = u / 0.68;
      const dist = (p - 0.5) * lane.travel;
      mesh.position.set(
        lane.x + dirX * dist,
        lane.y + Math.sin(p * Math.PI * 2) * 0.45,
        lane.z + dirZ * dist
      );
      mesh.rotation.set(0, yaw, Math.sin(t * 1.4 + idx) * 0.14);
      const envelope = Math.sin(p * Math.PI);
      mat.opacity = envelope * (0.16 + strength * 0.22);
    });

    const lMesh = leafMeshRef.current;
    if (lMesh) {
      const activeLeaves = windSpeedMph >= 14 ? (windSpeedMph >= 22 ? WIND_LEAF_COUNT : 5) : 0;
      for (let i = 0; i < WIND_LEAF_COUNT; i++) {
        if (i >= activeLeaves) {
          dummy.position.set(0, -999, 0);
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
          lMesh.setMatrixAt(i, dummy.matrix);
          continue;
        }
        const lf = leaves[i];
        const u = (t * cycleRate * 0.9 * lf.speedFactor + lf.phase) % 1;
        const dist = u * (11 + Math.min(windSpeedMph, 30) * 0.45);
        const perpX = dirZ;
        const perpZ = -dirX;
        const swirl = Math.sin(u * Math.PI * 3 + i) * lf.swirlAmp;
        const lx = lf.originX + dirX * dist + perpX * swirl;
        const lz = lf.originZ + dirZ * dist + perpZ * swirl;
        const ly = Math.max(0.5, lf.originY - u * 4.6 + Math.cos(u * Math.PI * 4) * 0.25);
        const fadeScale = Math.sin(u * Math.PI);

        dummy.position.set(lx, ly, lz);
        dummy.rotation.set(
          t * lf.spinSpeed + i,
          yaw + u * 3.0,
          Math.sin(t * 2.5 + i) * 0.8
        );
        const s = 0.22 * Math.min(1, fadeScale * 1.5);
        dummy.scale.set(s * 1.45, s, s * 0.85);
        dummy.updateMatrix();
        lMesh.setMatrixAt(i, dummy.matrix);
      }
      lMesh.instanceMatrix.needsUpdate = true;
    }
  });

  return (
    <group>
      {ribbonMeta.map((_, idx) => (
        <mesh
          key={idx}
          ref={(el) => {
            ribbonRefs.current[idx] = el;
          }}
          geometry={ribbonGeo}
          raycast={NOOP_RAYCAST}
        >
          <meshBasicMaterial
            ref={(el) => {
              ribbonMatRefs.current[idx] = el;
            }}
            color={isNight ? '#b9cee6' : '#ffffff'}
            transparent
            opacity={0}
            depthWrite={false}
          />
        </mesh>
      ))}

      <instancedMesh
        ref={leafMeshRef}
        args={[undefined, undefined, WIND_LEAF_COUNT]}
        raycast={NOOP_RAYCAST}
        frustumCulled={false}
      >
        <circleGeometry args={[1, 5]} />
        <meshStandardMaterial
          color="#7ea864"
          roughness={0.85}
          side={THREE.DoubleSide}
        />
      </instancedMesh>
    </group>
  );
};

/** Soft drifting perimeter mist ribbons during fog conditions */
const StorybookFogMist: React.FC<{ isNight: boolean }> = ({ isNight }) => {
  const ref = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const t = clock.getElapsedTime();
    ref.current.position.x = Math.sin(t * 0.16) * 2.6;
  });

  const color = isNight ? '#7c8ea6' : '#eef2f5';
  const puffs: { pos: [number, number, number]; scale: [number, number, number] }[] = [
    { pos: [-22, 6.2, 34], scale: [12, 1.4, 5.5] },
    { pos: [18, 4.5, 42], scale: [10, 1.2, 5.0] },
    { pos: [-21, 10.5, -34], scale: [13, 1.6, 6.0] },
    { pos: [20, 11.2, -38], scale: [11, 1.5, 5.5] },
  ];

  return (
    <group ref={ref}>
      {puffs.map((p, idx) => (
        <mesh key={idx} position={p.pos} scale={p.scale} raycast={NOOP_RAYCAST}>
          <icosahedronGeometry args={[1, 1]} />
          <meshBasicMaterial color={color} transparent opacity={0.24} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
};

/** Occasional subtle distant lightning sky flash during thunderstorms */
const DistantStormFlash: React.FC = () => {
  const lightRef = useRef<THREE.DirectionalLight>(null);

  useFrame(({ clock }) => {
    if (!lightRef.current) return;
    const cycle = clock.getElapsedTime() % 9.5;
    const flash =
      (cycle > 0.0 && cycle < 0.09) || (cycle > 0.18 && cycle < 0.25) ? 2.4 : 0;
    lightRef.current.intensity = flash;
  });

  return <directionalLight ref={lightRef} position={[-35, 55, 20]} color="#d8ecff" intensity={0} />;
};

/**
 * Low-poly Storybook cloud puffs parked wide around the OUTER perimeter
 * so they frame cloudy/stormy days without projecting over cutaway rooms.
 */
const StorybookCloudCluster: React.FC<{
  basePos: [number, number, number];
  scale: number;
  tint: string;
  driftPhase: number;
  windSpeedMph: number;
}> = ({ basePos, scale, tint, driftPhase, windSpeedMph }) => {
  const ref = useRef<THREE.Group>(null);

  useFrame(({ clock }) => {
    if (!ref.current) return;
    const rate = 0.14 + Math.min(windSpeedMph, 30) * 0.015;
    const t = clock.getElapsedTime() * rate + driftPhase;
    ref.current.position.x = basePos[0] + Math.sin(t) * 2.2;
    ref.current.position.y = basePos[1] + Math.cos(t * 0.7) * 0.35;
  });

  const puffs: { pos: [number, number, number]; r: number }[] = [
    { pos: [0, 0, 0], r: 2.1 },
    { pos: [-1.85, -0.3, 0.2], r: 1.55 },
    { pos: [1.9, -0.25, -0.15], r: 1.65 },
    { pos: [0.65, 0.45, 0.35], r: 1.35 },
  ];

  return (
    <group ref={ref} position={basePos} scale={scale}>
      {puffs.map((pf, idx) => (
        <mesh key={idx} position={pf.pos} raycast={NOOP_RAYCAST}>
          <icosahedronGeometry args={[pf.r, 1]} />
          <meshStandardMaterial
            color={tint}
            roughness={0.94}
            metalness={0.0}
            flatShading
          />
          <Edges threshold={12} color="#3a424c" />
        </mesh>
      ))}
    </group>
  );
};

export const WeatherEffects3D: React.FC<{
  mood: ResolvedWeatherMood;
  editMode: boolean;
  floorOffsetsRef: React.MutableRefObject<{ y1: number; y2: number; y3: number }>;
}> = ({ mood, editMode, floorOffsetsRef }) => {
  const showClouds = !editMode && (mood.isDreary || mood.cloudCoverPct >= 30);
  const heavyClouds =
    mood.precipLevel === 'heavy' || mood.precipLevel === 'moderate' || mood.cloudCoverPct >= 82;

  const cloudTint =
    mood.timePhase === 'night'
      ? mood.precipLevel === 'heavy' || mood.precipLevel === 'moderate'
        ? '#39465c'
        : '#55637a'
      : mood.precipLevel === 'heavy'
      ? '#7c8b9b'
      : mood.precipLevel === 'moderate'
      ? '#9eacb9'
      : mood.isRaining
      ? '#c6d0d9'
      : mood.isDreary
      ? '#d8dfe6'
      : '#f7f3ea';

  const hasLightning =
    !editMode && (mood.rawState === 'lightning' || mood.rawState === 'lightning-rainy');

  return (
    <group>
      {/* Perimeter Storybook Clouds scaled by cloud cover & storm intensity */}
      {showClouds && (
        <group>
          <StorybookCloudCluster
            basePos={[-30.0, 33.5, -24.0]}
            scale={heavyClouds ? 1.18 : 1.02}
            tint={cloudTint}
            driftPhase={0.4}
            windSpeedMph={mood.windSpeedMph}
          />
          {(mood.cloudCoverPct >= 45 || mood.isDreary) && (
            <StorybookCloudCluster
              basePos={[26.0, 34.5, -48.0]}
              scale={heavyClouds ? 1.24 : 1.1}
              tint={cloudTint}
              driftPhase={2.1}
              windSpeedMph={mood.windSpeedMph}
            />
          )}
          {mood.isDreary && (
            <StorybookCloudCluster
              basePos={[-31.0, 30.5, 20.0]}
              scale={heavyClouds ? 1.05 : 0.9}
              tint={cloudTint}
              driftPhase={4.0}
              windSpeedMph={mood.windSpeedMph}
            />
          )}
          {heavyClouds && (
            <StorybookCloudCluster
              basePos={[28.5, 31.5, 16.0]}
              scale={1.08}
              tint={cloudTint}
              driftPhase={5.3}
              windSpeedMph={mood.windSpeedMph}
            />
          )}
        </group>
      )}

      {/* Drifting fog mist bands */}
      {!editMode && mood.isFoggy && <StorybookFogMist isNight={mood.timePhase === 'night'} />}

      {/* Distant storm flash during thunderstorms */}
      {hasLightning && <DistantStormFlash />}

      {/* Ghibli-style breeze ribbons & drifting leaves when breezy/windy */}
      {!editMode && mood.windSpeedMph >= 11 && (
        <BreezeRibbonsAndLeaves
          windSpeedMph={mood.windSpeedMph}
          windBearingDeg={mood.windBearingDeg}
          isNight={mood.timePhase === 'night'}
        />
      )}

      {/* 4-tier Wind-Slanted Diorama Rain & Wet Pavement Ripples */}
      {!editMode && mood.precipLevel !== 'none' && (
        <DioramaRainAndRipples
          precipLevel={mood.precipLevel}
          windSpeedMph={mood.windSpeedMph}
          windBearingDeg={mood.windBearingDeg}
          isNight={mood.timePhase === 'night'}
          floorOffsetsRef={floorOffsetsRef}
        />
      )}
    </group>
  );
};
