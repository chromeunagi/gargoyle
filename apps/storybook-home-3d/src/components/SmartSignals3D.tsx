import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Edges, Html, Line } from '@react-three/drei';
import * as THREE from 'three';
import {
  Blinds,
  CircleDot,
  Droplets,
  Home,
  Lightbulb,
  Lock,
  Radio,
  Sparkles,
  Star,
  Tv,
  Unlock,
  Video,
} from 'lucide-react';
import {
  BEDROOM_BLINDS_ID,
  GARAGE_DEHUMIDIFIER_ID,
  RIVIAN_DEVICE_ID,
  SMART_DEVICES,
  type SmartDeviceConfig,
} from '../data/devices';
import type { HangingLightStrand, LayoutItem } from '../data/defaultLayout';
import {
  ROBOT_RADIUS,
  ROBOT_VAC_SLOTS,
  mapPosToFloorXZ,
  resolveDockAssignments,
  robotRestOffsetZ,
} from '../utils/robotDocks';
import { useHomeStore } from '../store/useHomeStore';
import { snapVal, useLayoutStore } from '../store/useLayoutStore';
import { resolveWeatherMood } from '../utils/weatherMood';
import { splitRiseAt } from '../utils/splitLevel';

/** Interactive Point-to-Point Parabolic Hanging String Lights */
const EditableHangingStrand: React.FC<{
  strand: HangingLightStrand;
  floorY: number;
  isOn: boolean;
  windSpeedMph: number;
}> = ({ strand, floorY, isOn, windSpeedMph }) => {
  const editMode = useLayoutStore((s) => s.editMode);
  const selectedStrandId = useLayoutStore((s) => s.selectedStrandId);
  const selectStrand = useLayoutStore((s) => s.selectStrand);
  const updateHangingStrand = useLayoutStore((s) => s.updateHangingStrand);
  const pushUndoSnapshot = useLayoutStore((s) => s.pushUndoSnapshot);
  const setIsDragging3D = useLayoutStore((s) => s.setIsDragging3D);
  const selectDevice = useHomeStore((s) => s.selectDevice);
  const toggleDevice = useHomeStore((s) => s.toggleDevice);

  const pendulumRef = useRef<THREE.Group>(null);

  const { camera, gl, size } = useThree();
  const dragRef = useRef<
    | { kind: 'start' | 'end'; plane: THREE.Plane; ox: number; oz: number; anchorY: number }
    | { kind: 'sag'; plane: THREE.Plane; midAnchorWorldY: number; startSag: number; startHitY: number }
    | null
  >(null);

  const isSelected = editMode && selectedStrandId === strand.id;
  const bulbHoldRef = useRef<{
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
      if (bulbHoldRef.current.timer !== null) {
        window.clearTimeout(bulbHoldRef.current.timer);
        bulbHoldRef.current.timer = null;
      }
    };
    const onWinMove = (ev: PointerEvent) => {
      if (!bulbHoldRef.current.down) return;
      if (Math.hypot(ev.clientX - bulbHoldRef.current.sx, ev.clientY - bulbHoldRef.current.sy) > 10) {
        bulbHoldRef.current.moved = true;
        clearTimer();
      }
    };
    const onWinUp = () => {
      bulbHoldRef.current.down = false;
      clearTimer();
    };
    window.addEventListener('pointermove', onWinMove);
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinUp);
    return () => {
      clearTimer();
      window.removeEventListener('pointermove', onWinMove);
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinUp);
    };
  }, []);

  const worldStart: [number, number, number] = useMemo(
    () => [strand.start[0], floorY + strand.start[1], strand.start[2]],
    [strand.start, floorY]
  );
  const worldEnd: [number, number, number] = useMemo(
    () => [strand.end[0], floorY + strand.end[1], strand.end[2]],
    [strand.end, floorY]
  );

  // True parabolic hanging curve expressed relative to worldStart so we can pendulum-sway around the chord axis!
  const localPts = useMemo(() => {
    const arr: [number, number, number][] = [];
    const steps = 24;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = THREE.MathUtils.lerp(0, worldEnd[0] - worldStart[0], t);
      const y =
        THREE.MathUtils.lerp(0, worldEnd[1] - worldStart[1], t) - 4 * strand.sag * t * (1 - t);
      const z = THREE.MathUtils.lerp(0, worldEnd[2] - worldStart[2], t);
      arr.push([x, y, z]);
    }
    return arr;
  }, [worldStart, worldEnd, strand.sag]);

  const localBulbPositions = useMemo(() => {
    const arr: [number, number, number][] = [];
    const count = Math.max(2, Math.round(strand.bulbs));
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 1);
      const x = THREE.MathUtils.lerp(0, worldEnd[0] - worldStart[0], t);
      const y =
        THREE.MathUtils.lerp(0, worldEnd[1] - worldStart[1], t) -
        4 * strand.sag * t * (1 - t) -
        0.18;
      const z = THREE.MathUtils.lerp(0, worldEnd[2] - worldStart[2], t);
      arr.push([x, y, z]);
    }
    return arr;
  }, [worldStart, worldEnd, strand.sag, strand.bulbs]);

  const chordAxis = useMemo(() => {
    const v = new THREE.Vector3(
      worldEnd[0] - worldStart[0],
      worldEnd[1] - worldStart[1],
      worldEnd[2] - worldStart[2]
    );
    return v.lengthSq() > 0.001 ? v.normalize() : new THREE.Vector3(1, 0, 0);
  }, [worldStart, worldEnd]);

  const strandPhase = worldStart[0] * 0.31 + worldStart[2] * 0.19;

  useFrame(({ clock }) => {
    if (!pendulumRef.current) return;
    if (editMode || windSpeedMph < 5 || strand.sag <= 0.05) {
      pendulumRef.current.quaternion.identity();
      return;
    }
    const t = clock.getElapsedTime();
    const strength = Math.min(windSpeedMph, 34) / 30;
    const wave =
      0.68 * Math.sin(t * 2.05 + strandPhase) +
      0.32 * Math.sin(t * 3.35 + strandPhase * 1.7);
    const angle = wave * (0.04 + strength * 0.19);
    pendulumRef.current.setRotationFromAxisAngle(chordAxis, angle);
  });

  const midCurvePt: [number, number, number] = useMemo(
    () => [
      (worldStart[0] + worldEnd[0]) / 2,
      (worldStart[1] + worldEnd[1]) / 2 - strand.sag,
      (worldStart[2] + worldEnd[2]) / 2,
    ],
    [worldStart, worldEnd, strand.sag]
  );

  useEffect(() => {
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();

    const onMove = (ev: PointerEvent) => {
      const sess = dragRef.current;
      if (!sess) return;
      const rect = gl.domElement.getBoundingClientRect();
      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      if (!raycaster.ray.intersectPlane(sess.plane, hit)) return;

      if (sess.kind === 'start' || sess.kind === 'end') {
        const step = ev.shiftKey ? 0.25 : useLayoutStore.getState().snapStep;
        const nx = snapVal(hit.x - sess.ox, step);
        const nz = snapVal(hit.z - sess.oz, step);
        if (sess.kind === 'start') {
          updateHangingStrand(strand.id, { start: [nx, sess.anchorY, nz] }, false);
        } else {
          updateHangingStrand(strand.id, { end: [nx, sess.anchorY, nz] }, false);
        }
      } else if (sess.kind === 'sag') {
        const deltaY = sess.startHitY - hit.y;
        const nextSag = Math.round(Math.max(0, Math.min(6.0, sess.startSag + deltaY)) * 20) / 20;
        updateHangingStrand(strand.id, { sag: nextSag }, false);
      }
    };

    const onUp = () => {
      if (dragRef.current) {
        dragRef.current = null;
        setIsDragging3D(false);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [camera, gl, setIsDragging3D, strand.id, updateHangingStrand]);

  return (
    <group>
      <group position={worldStart}>
        <group ref={pendulumRef}>
          <Line
            points={localPts}
            color={isSelected ? '#d9653b' : '#2b221c'}
            lineWidth={isSelected ? 2.8 : 1.65}
          />
          {localBulbPositions.map((bp, idx) => (
            <mesh
              key={idx}
              position={bp}
              onPointerOver={() => {
                if (!editMode && strand.entityId !== 'always_on') {
                  document.body.style.cursor = 'pointer';
                }
              }}
              onPointerOut={() => {
                if (!editMode) document.body.style.cursor = 'auto';
              }}
              onPointerDown={(e) => {
                if (editMode) {
                  e.stopPropagation();
                  selectStrand(strand.id);
                  return;
                }
                if (strand.entityId === 'always_on') return;
                if (bulbHoldRef.current.timer !== null) {
                  window.clearTimeout(bulbHoldRef.current.timer);
                }
                bulbHoldRef.current = {
                  timer: window.setTimeout(() => {
                    if (!bulbHoldRef.current.down || bulbHoldRef.current.moved) return;
                    bulbHoldRef.current.longPressed = true;
                    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                      navigator.vibrate?.(14);
                    }
                    selectDevice(strand.entityId);
                  }, 420),
                  down: true,
                  sx: e.nativeEvent.clientX,
                  sy: e.nativeEvent.clientY,
                  moved: false,
                  longPressed: false,
                };
              }}
              onClick={(e) => {
                if (editMode || strand.entityId === 'always_on') return;
                e.stopPropagation();
                if (bulbHoldRef.current.longPressed || bulbHoldRef.current.moved) return;
                toggleDevice(strand.entityId);
              }}
            >
              <sphereGeometry args={[isSelected ? 0.27 : 0.22, 10, 10]} />
              <meshStandardMaterial
                color={isOn ? '#ffe299' : '#dfd7c8'}
                emissive={isOn ? '#ffa933' : isSelected ? '#d9653b' : '#000000'}
                emissiveIntensity={isOn ? 1.8 : isSelected ? 0.6 : 0}
              />
            </mesh>
          ))}
        </group>
      </group>
      {isOn && !editMode && (
        <pointLight
          position={midCurvePt}
          color="#ffc46b"
          intensity={14}
          distance={18}
          decay={1.6}
        />
      )}

      {/* Point-to-Point Endpoint & Parabolic Sag Handles in Edit Mode */}
      {editMode && (
        <>
          {/* Vertical floor-projection drop lines so (X, Z) placement is unmistakable */}
          <Line
            points={[worldStart, [worldStart[0], floorY + 0.12, worldStart[2]]]}
            color="#d9653b"
            lineWidth={isSelected ? 1.5 : 0.9}
            dashed
            dashSize={0.4}
            gapSize={0.3}
          />
          <Line
            points={[worldEnd, [worldEnd[0], floorY + 0.12, worldEnd[2]]]}
            color="#4b9bb3"
            lineWidth={isSelected ? 1.5 : 0.9}
            dashed
            dashSize={0.4}
            gapSize={0.3}
          />

          {/* Point A Handle (Terracotta) */}
          <mesh
            position={worldStart}
            onPointerDown={(e) => {
              e.stopPropagation();
              selectStrand(strand.id);
              pushUndoSnapshot();
              const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -worldStart[1]);
              const pt = new THREE.Vector3();
              e.ray.intersectPlane(plane, pt);
              dragRef.current = {
                kind: 'start',
                plane,
                ox: pt.x - worldStart[0],
                oz: pt.z - worldStart[2],
                anchorY: strand.start[1],
              };
              setIsDragging3D(true);
            }}
          >
            <sphereGeometry args={[isSelected ? 0.56 : 0.4, 14, 14]} />
            <meshBasicMaterial color="#d9653b" />
          </mesh>

          {/* Point B Handle (Teal) */}
          <mesh
            position={worldEnd}
            onPointerDown={(e) => {
              e.stopPropagation();
              selectStrand(strand.id);
              pushUndoSnapshot();
              const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -worldEnd[1]);
              const pt = new THREE.Vector3();
              e.ray.intersectPlane(plane, pt);
              dragRef.current = {
                kind: 'end',
                plane,
                ox: pt.x - worldEnd[0],
                oz: pt.z - worldEnd[2],
                anchorY: strand.end[1],
              };
              setIsDragging3D(true);
            }}
          >
            <sphereGeometry args={[isSelected ? 0.56 : 0.4, 14, 14]} />
            <meshBasicMaterial color="#4b9bb3" />
          </mesh>

          {/* Center Parabolic Sag Handle (Golden Amber — pull up/down to adjust parabola!) */}
          <mesh
            position={midCurvePt}
            onPointerDown={(e) => {
              e.stopPropagation();
              selectStrand(strand.id);
              pushUndoSnapshot();
              const midVec = new THREE.Vector3(...midCurvePt);
              const camDir = new THREE.Vector3(
                camera.position.x - midVec.x,
                0,
                camera.position.z - midVec.z
              ).normalize();
              if (camDir.lengthSq() < 0.01) camDir.set(0, 0, 1);
              const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(camDir, midVec);
              const pt = new THREE.Vector3();
              e.ray.intersectPlane(plane, pt);
              dragRef.current = {
                kind: 'sag',
                plane,
                midAnchorWorldY: (worldStart[1] + worldEnd[1]) / 2,
                startSag: strand.sag,
                startHitY: pt.y,
              };
              setIsDragging3D(true);
            }}
          >
            <octahedronGeometry args={[isSelected ? 0.48 : 0.34, 0]} />
            <meshBasicMaterial color="#f4b942" />
          </mesh>
        </>
      )}
    </group>
  );
};

/** 3D Physical Security Camera / Video Doorbell Hardware mounted on the house wall */
const CameraHardware3D: React.FC<{
  device: SmartDeviceConfig;
  effPos: [number, number, number];
  floorY: number;
  alertActive: boolean;
  selected: boolean;
}> = ({ device, effPos, floorY, alertActive, selected }) => {
  const isDoorbell = device.id.includes('doorbell');

  const aimQuat = useMemo(() => {
    const q = new THREE.Quaternion();
    if (!device.fovTarget || isDoorbell) return q;
    const origin = new THREE.Vector3(effPos[0], floorY + effPos[1], effPos[2]);
    const target = new THREE.Vector3(
      device.fovTarget[0],
      floorY + device.fovTarget[1],
      device.fovTarget[2]
    );
    const dir = target.sub(origin);
    if (dir.lengthSq() < 0.001) return q;
    dir.normalize();
    // Align local +Z along aim direction
    const m = new THREE.Matrix4().lookAt(
      new THREE.Vector3(0, 0, 0),
      dir,
      new THREE.Vector3(0, 1, 0)
    );
    // Matrix4.lookAt points -Z toward target; flip 180 deg around Y so +Z points toward target
    const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    return q.setFromRotationMatrix(m).multiply(flip);
  }, [device.fovTarget, effPos, floorY, isDoorbell]);

  if (isDoorbell) {
    // Sleek vertical matte-black Reolink Video Doorbell PoE on front entry jamb (+Z outward)
    return (
      <group>
        <mesh castShadow>
          <boxGeometry args={[0.36, 0.92, 0.24]} />
          <meshStandardMaterial color="#1f2328" roughness={0.62} metalness={0.22} />
          <Edges threshold={15} color={selected ? '#d9653b' : '#2b221c'} />
        </mesh>
        {/* Upper Wide-Angle Glass Camera Lens */}
        <mesh position={[0, 0.2, 0.13]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.115, 0.115, 0.05, 14]} />
          <meshStandardMaterial color="#11161c" roughness={0.18} metalness={0.65} />
        </mesh>
        <mesh position={[0, 0.2, 0.16]}>
          <ringGeometry args={[0.08, 0.115, 14]} />
          <meshBasicMaterial color="#9fb3c8" side={THREE.DoubleSide} />
        </mesh>
        {/* Lower Illuminated Doorbell Chime Button Ring */}
        <mesh position={[0, -0.22, 0.13]}>
          <ringGeometry args={[0.065, 0.1, 14]} />
          <meshBasicMaterial
            color={alertActive ? '#ff5a36' : '#78c6ff'}
            side={THREE.DoubleSide}
          />
        </mesh>
      </group>
    );
  }

  // Reolink RLC-833A White Turret/Dome Security Camera aimed at fovTarget
  const wallSign = effPos[2] >= 0 ? -0.18 : 0.18;
  return (
    <group>
      {/* Wall Mounting Collar */}
      <mesh position={[0, 0, wallSign]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[0.38, 0.42, 0.16, 16]} />
        <meshStandardMaterial color="#eef2f5" roughness={0.68} metalness={0.12} />
        <Edges threshold={24} color={selected ? '#d9653b' : '#2b221c'} />
      </mesh>
      {/* Aimed Turret Barrel + Dark Recessed Glass Optic */}
      <group quaternion={aimQuat}>
        <mesh position={[0, 0, 0.16]} rotation={[Math.PI / 2, 0, 0]} castShadow>
          <cylinderGeometry args={[0.3, 0.34, 0.46, 16]} />
          <meshStandardMaterial color="#f5f7f9" roughness={0.62} metalness={0.15} />
          <Edges threshold={24} color={selected ? '#d9653b' : '#2b221c'} />
        </mesh>
        {/* Dark Lens Face & Glass Optic */}
        <mesh position={[0, 0, 0.4]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.24, 0.24, 0.04, 16]} />
          <meshStandardMaterial color="#1a2026" roughness={0.25} metalness={0.5} />
        </mesh>
        <mesh position={[0, 0, 0.425]}>
          <circleGeometry args={[0.11, 14]} />
          <meshStandardMaterial color="#2b455c" roughness={0.12} metalness={0.8} />
        </mesh>
        <mesh position={[0.13, 0.11, 0.426]}>
          <circleGeometry args={[0.032, 8]} />
          <meshBasicMaterial color={alertActive ? '#ff4d2e' : '#58b874'} />
        </mesh>
      </group>
    </group>
  );
};

/** Live map positions older than this fall back to the "wander the room" animation */
const VAC_LIVE_STALE_MS = 120_000;

/**
 * Roborock robot vacuum that lives on a placed dock item.
 * With a live Roborock map position it drives to the real (calibrated) spot and draws its trail;
 * otherwise it roams the dock's room while "cleaning" and drives home when "returning".
 */
const DockedRoborock3D: React.FC<{
  deviceId: string;
  dock: LayoutItem;
  roomBounds: [number, number, number, number] | null;
  floorOffsetsRef: React.MutableRefObject<{ y1: number; y2: number; y3: number }>;
  /** Floor-local [x, z] of the latest live position (null when unknown/stale) */
  liveXZ: [number, number] | null;
  /** Floor-local [x, z] breadcrumb trail for this run */
  trailXZ: [number, number][];
}> = ({ deviceId, dock, roomBounds, floorOffsetsRef, liveXZ, trailXZ }) => {
  const anchorRef = useRef<THREE.Group>(null);
  const botRef = useRef<THREE.Group>(null);
  const brushRef = useRef<THREE.Group>(null);
  const phase = useRef(Math.random() * 10);
  const placed = useRef(false);

  const state = useHomeStore((s) => s.entities[deviceId]?.state ?? 'unpaired');
  const selected = useHomeStore((s) => s.selectedDeviceId === deviceId);
  const selectDevice = useHomeStore((s) => s.selectDevice);

  const rot = ((dock.rotY || 0) * Math.PI) / 180;
  const restZ = robotRestOffsetZ(dock.size[2]);
  const restX = Math.sin(rot) * restZ;
  const restZw = Math.cos(rot) * restZ;
  const bodyColor = dock.accentColor || '#f2f4f6';

  const cleaning = state === 'cleaning';
  const holdInPlace = state === 'paused' || state === 'error' || state === 'idle';
  const ledColor =
    state === 'error'
      ? '#ff4d2e'
      : cleaning
      ? '#5fe08a'
      : state === 'returning'
      ? '#ffd36b'
      : state === 'unpaired'
      ? '#8a9199'
      : '#7cc8ff';

  useFrame((_, delta) => {
    const anchor = anchorRef.current;
    const bot = botRef.current;
    if (!anchor || !bot) return;
    const floorY =
      dock.floor === 1 ? 0 : dock.floor === 2 ? floorOffsetsRef.current.y2 : floorOffsetsRef.current.y3;
    anchor.position.set(
      dock.pos[0],
      floorY + dock.pos[1] + splitRiseAt(dock.floor, dock.pos[0], dock.pos[2]),
      dock.pos[2]
    );

    if (!placed.current) {
      bot.position.set(restX, 0, restZw);
      bot.rotation.y = rot;
      placed.current = true;
    }

    const dt = Math.min(delta, 0.05);
    let tx = bot.position.x;
    let tz = bot.position.z;
    const live = liveXZ && state !== 'docked' ? liveXZ : null;
    if (live) {
      // Real position from the Roborock map (relative to this dock's anchor group)
      tx = live[0] - dock.pos[0];
      tz = live[1] - dock.pos[2];
    } else if (cleaning) {
      phase.current += dt * 0.11;
      const [x0, x1, z0, z1] = roomBounds || [
        dock.pos[0] - 4,
        dock.pos[0] + 4,
        dock.pos[2] - 4,
        dock.pos[2] + 4,
      ];
      const m = ROBOT_RADIUS + 0.35;
      const cx = (x0 + x1) / 2;
      const cz = (z0 + z1) / 2;
      const rx = Math.max(0.2, (x1 - x0) / 2 - m);
      const rz = Math.max(0.2, (z1 - z0) / 2 - m);
      const p = phase.current;
      tx = cx + rx * Math.sin(p * 2.3 + 0.4) - dock.pos[0];
      tz = cz + rz * Math.sin(p * 3.1) - dock.pos[2];
    } else if (!holdInPlace) {
      tx = restX;
      tz = restZw;
    }

    const dx = tx - bot.position.x;
    const dz = tz - bot.position.z;
    const dist = Math.hypot(dx, dz);
    let targetHeading: number | null = null;
    if (dist > 0.02) {
      // Live fixes arrive every ~30s and can be metres apart, so glide proportionally instead of teleporting
      const speed = live ? Math.min(5, Math.max(0.6, dist * 0.5)) : cleaning ? 3.2 : 2.4;
      const step = Math.min(dist, speed * dt);
      bot.position.x += (dx / dist) * step;
      bot.position.z += (dz / dist) * step;
      targetHeading = Math.atan2(dx, dz);
    } else if (!cleaning && !holdInPlace) {
      targetHeading = rot; // settle facing out of the dock
    }
    if (targetHeading !== null) {
      let diff = targetHeading - bot.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      bot.rotation.y += diff * Math.min(1, dt * 6);
    }
    if (brushRef.current && (cleaning || dist > 0.02)) {
      brushRef.current.rotation.y += dt * 16;
    }
  });

  const edge = selected ? '#d9653b' : '#2b221c';
  const trailPoints = useMemo(
    () =>
      trailXZ.map(([x, z]) => [x - dock.pos[0], 0.07, z - dock.pos[2]] as [number, number, number]),
    [trailXZ, dock.pos]
  );

  return (
    <group ref={anchorRef}>
      {/* Breadcrumb trail of the current run (shown when the robot is selected) */}
      {selected && trailPoints.length >= 2 && (
        <Line points={trailPoints} color="#d9653b" lineWidth={2.5} dashed dashSize={0.35} gapSize={0.2} />
      )}
      <group
        ref={botRef}
        onClick={(e) => {
          e.stopPropagation();
          selectDevice(deviceId);
        }}
        onPointerOver={() => {
          document.body.style.cursor = 'pointer';
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto';
        }}
      >
        {/* Body (local +Z = forward) */}
        <mesh position={[0, 0.2, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[ROBOT_RADIUS, ROBOT_RADIUS, 0.26, 30]} />
          <meshStandardMaterial color={bodyColor} roughness={0.42} metalness={0.12} />
          <Edges threshold={20} color={edge} />
        </mesh>
        <mesh position={[0, 0.335, 0]}>
          <cylinderGeometry args={[ROBOT_RADIUS * 0.86, ROBOT_RADIUS * 0.86, 0.015, 30]} />
          <meshStandardMaterial color={bodyColor} roughness={0.3} metalness={0.2} />
        </mesh>
        {/* Front bumper arc */}
        <mesh position={[0, 0.19, 0]} rotation={[0, -Math.PI / 2, 0]}>
          <cylinderGeometry args={[ROBOT_RADIUS + 0.015, ROBOT_RADIUS + 0.015, 0.18, 30, 1, true, -Math.PI * 0.42, Math.PI * 0.84]} />
          <meshStandardMaterial color="#3a3f46" roughness={0.5} side={THREE.DoubleSide} />
        </mesh>
        {/* LiDAR turret */}
        <mesh position={[0, 0.4, 0.12]} castShadow>
          <cylinderGeometry args={[0.17, 0.18, 0.12, 20]} />
          <meshStandardMaterial color="#2b2f35" roughness={0.4} metalness={0.3} />
          <Edges threshold={20} color={edge} />
        </mesh>
        {/* Status LED + buttons at rear */}
        <mesh position={[0, 0.345, -0.3]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.22, 0.05]} />
          <meshBasicMaterial color={ledColor} side={THREE.DoubleSide} />
        </mesh>
        {/* Spinning side brush at front-right */}
        <group ref={brushRef} position={[0.36, 0.05, 0.38]}>
          {[0, 1, 2].map((i) => (
            <mesh key={i} rotation={[0, (i * Math.PI * 2) / 3, 0]}>
              <boxGeometry args={[0.38, 0.015, 0.03]} />
              <meshStandardMaterial color="#c9d1d8" />
            </mesh>
          ))}
        </group>
      </group>
    </group>
  );
};

/** Renders each Roborock on whichever dock the user has placed (Edit Rooms → Furniture → Roborock Dock). */
const RobotVacuums3D: React.FC<{
  floorOffsetsRef: React.MutableRefObject<{ y1: number; y2: number; y3: number }>;
  maxVisibleFloor: number;
}> = ({ floorOffsetsRef, maxVisibleFloor }) => {
  const items = useLayoutStore((s) => s.items);
  const rooms = useLayoutStore((s) => s.rooms);
  const editMode = useLayoutStore((s) => s.editMode);
  const updateItem = useLayoutStore((s) => s.updateItem);
  const vacPositions = useHomeStore((s) => s.vacPositions);
  const vacTrails = useHomeStore((s) => s.vacTrails);
  const slotStates = useHomeStore((s) => ROBOT_VAC_SLOTS.map((slot) => s.entities[slot]?.state ?? '').join('|'));
  const assignments = useMemo(() => resolveDockAssignments(items), [items]);
  const prevStates = useRef<Record<string, string>>({});

  // Auto-anchor each dock to the robot's map coordinates:
  //  • no anchor yet → provisionally use the first live position we see
  //  • robot just docked after "returning" → its last live position IS the dock spot (replaces provisional)
  useEffect(() => {
    const states = slotStates.split('|');
    ROBOT_VAC_SLOTS.forEach((slot, i) => {
      const dock = assignments[slot];
      const st = states[i];
      const prev = prevStates.current[slot];
      prevStates.current[slot] = st;
      const pos = vacPositions[slot];
      if (!dock || !pos) return;
      const fresh = Date.now() - pos.t < 90_000;
      if (st === 'docked' && prev === 'returning' && fresh) {
        updateItem(dock.id, { vacMapAnchor: [pos.x, pos.y], vacMapAnchorProvisional: false });
      } else if (!dock.vacMapAnchor && fresh) {
        updateItem(dock.id, { vacMapAnchor: [pos.x, pos.y], vacMapAnchorProvisional: true });
      }
    });
  }, [slotStates, vacPositions, assignments, updateItem]);

  if (editMode) return null;

  return (
    <>
      {ROBOT_VAC_SLOTS.map((slot) => {
        const dock = assignments[slot];
        if (!dock || dock.floor > maxVisibleFloor) return null;
        const room = rooms.find(
          (r) =>
            r.floor === dock.floor &&
            dock.pos[0] >= r.bounds[0] &&
            dock.pos[0] <= r.bounds[1] &&
            dock.pos[2] >= r.bounds[2] &&
            dock.pos[2] <= r.bounds[3]
        );
        const pos = vacPositions[slot];
        const liveXZ =
          pos && Date.now() - pos.t < VAC_LIVE_STALE_MS ? mapPosToFloorXZ(dock, pos) : null;
        const trailXZ = dock.vacMapAnchor
          ? (vacTrails[slot] || [])
              .map(([x, y]) => mapPosToFloorXZ(dock, { x, y }))
              .filter((p): p is [number, number] => p !== null)
          : [];
        return (
          <DockedRoborock3D
            key={`${slot}-${dock.id}`}
            deviceId={slot}
            dock={dock}
            roomBounds={room ? room.bounds : null}
            floorOffsetsRef={floorOffsetsRef}
            liveXZ={liveXZ}
            trailXZ={trailXZ}
          />
        );
      })}
    </>
  );
};

/** Concentric Storybook Ripple Rings for Active Media / Voice / Zigbee Hub */
const ActivityRipples: React.FC<{
  pos: [number, number, number];
  color: string;
}> = ({ pos, color }) => {
  const r1 = useRef<THREE.Mesh>(null);
  const r2 = useRef<THREE.Mesh>(null);

  useFrame(({ clock }) => {
    const t1 = (clock.elapsedTime * 0.75) % 1;
    const t2 = (clock.elapsedTime * 0.75 + 0.5) % 1;
    if (r1.current) {
      const s1 = 0.6 + t1 * 3.0;
      r1.current.scale.set(s1, s1, 1);
      (r1.current.material as THREE.MeshBasicMaterial).opacity = (1 - t1) * 0.55;
    }
    if (r2.current) {
      const s2 = 0.6 + t2 * 3.0;
      r2.current.scale.set(s2, s2, 1);
      (r2.current.material as THREE.MeshBasicMaterial).opacity = (1 - t2) * 0.55;
    }
  });

  return (
    <group position={[pos[0], pos[1], pos[2]]}>
      <mesh ref={r1} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.85, 1.0, 28]} />
        <meshBasicMaterial color={color} transparent opacity={0.5} depthWrite={false} />
      </mesh>
      <mesh ref={r2} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.85, 1.0, 28]} />
        <meshBasicMaterial color={color} transparent opacity={0.5} depthWrite={false} />
      </mesh>
    </group>
  );
};

/** Individual Device Node + Light Pool + Floating Clickable Storybook Pill */
const DeviceSignalNode: React.FC<{
  device: SmartDeviceConfig;
  floorOffsetsRef: React.MutableRefObject<{ y1: number; y2: number; y3: number }>;
}> = ({ device, floorOffsetsRef }) => {
  const groupRef = useRef<THREE.Group>(null);
  const entities = useHomeStore((s) => s.entities);
  const selectedDeviceId = useHomeStore((s) => s.selectedDeviceId);
  const selectDevice = useHomeStore((s) => s.selectDevice);
  const toggleDevice = useHomeStore((s) => s.toggleDevice);
  const showAllPins = useHomeStore((s) => s.showAllPins);
  const haModalOpen = useHomeStore((s) => s.haModalOpen);
  const focusPreset = useHomeStore((s) => s.focusPreset);

  const editMode = useLayoutStore((s) => s.editMode);
  const devicePositions = useLayoutStore((s) => s.devicePositions);
  const updateDevicePosition = useLayoutStore((s) => s.updateDevicePosition);
  const pushUndoSnapshot = useLayoutStore((s) => s.pushUndoSnapshot);
  const setIsDragging3D = useLayoutStore((s) => s.setIsDragging3D);
  const { camera, gl, size } = useThree();
  const draggingPin = useRef<{ plane: THREE.Plane; ox: number; oz: number } | null>(null);

  const effPos = devicePositions[device.id] || device.localPos;

  const record = entities[device.id] || { state: 'off', attributes: {} };
  const state = record.state;
  const isSelected = selectedDeviceId === device.id;
  const [hovered, setHovered] = useState(false);
  const isQuickToggleLight =
    !device.guarded &&
    (device.domain === 'light' || device.domain === 'switch' || device.domain === 'cover');

  const pinHoldRef = useRef<{
    timer: number | null;
    down: boolean;
    sx: number;
    sy: number;
    moved: boolean;
    longPressed: boolean;
    suppressClickUntil: number;
  }>({
    timer: null,
    down: false,
    sx: 0,
    sy: 0,
    moved: false,
    longPressed: false,
    suppressClickUntil: 0,
  });

  const clearPinHoldTimer = () => {
    if (pinHoldRef.current.timer !== null) {
      window.clearTimeout(pinHoldRef.current.timer);
      pinHoldRef.current.timer = null;
    }
  };

  useEffect(() => {
    return () => {
      clearPinHoldTimer();
    };
  }, []);

  const getFloorY = (f: number) =>
    f === 1 ? 0 : f === 2 ? floorOffsetsRef.current.y2 : floorOffsetsRef.current.y3;

  useEffect(() => {
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();
    const onMove = (ev: PointerEvent) => {
      if (!draggingPin.current) return;
      const rect = gl.domElement.getBoundingClientRect();
      ndc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ndc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(ndc, camera);
      if (raycaster.ray.intersectPlane(draggingPin.current.plane, hit)) {
        const step = ev.shiftKey ? 0.25 : useLayoutStore.getState().snapStep;
        updateDevicePosition(
          device.id,
          [snapVal(hit.x - draggingPin.current.ox, step), effPos[1], snapVal(hit.z - draggingPin.current.oz, step)],
          false
        );
      }
    };
    const onUp = () => {
      if (draggingPin.current) {
        draggingPin.current = null;
        setIsDragging3D(false);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [camera, gl, device.id, effPos, setIsDragging3D, updateDevicePosition]);

  useFrame(() => {
    if (groupRef.current) {
      groupRef.current.position.set(
        effPos[0],
        getFloorY(device.floor) + effPos[1] + splitRiseAt(device.floor, effPos[0], effPos[2]),
        effPos[2]
      );
    }
  });

  const isDehumidifier = device.id === GARAGE_DEHUMIDIFIER_ID;
  const dehumPowerRaw = Number(entities['sensor.dehumidifier_garage_power']?.state);
  const dehumWatts = Number.isFinite(dehumPowerRaw) ? Math.round(dehumPowerRaw) : null;
  const isDehumRunning =
    isDehumidifier &&
    state === 'on' &&
    (entities['binary_sensor.garage_dehumidifier_running']?.state === 'on' ||
      (dehumWatts !== null && dehumWatts > 150));

  const isLightOn =
    (device.domain === 'light' || (device.domain === 'switch' && device.category === 'lighting')) &&
    state === 'on';
  const isPlaying = device.domain === 'media_player' && state === 'playing';
  const isVacuumActive =
    device.domain === 'vacuum' && (state === 'cleaning' || state === 'returning');
  const isUnlockedOrOpen =
    (device.domain === 'lock' && state !== 'locked') ||
    (device.domain === 'cover' && Boolean(device.guarded) && state === 'open');

  // Check AI binary sensors for cameras
  const cameraAlert =
    device.domain === 'camera' &&
    (device.relatedEntities || []).some((rel) => entities[rel.entityId]?.state === 'on');

  const lowStopNum = Number(entities['input_number.bedroom_blinds_low_stop']?.state);
  const blindLowStop = Number.isFinite(lowStopNum) ? Math.round(lowStopNum) : 3;
  const isBlindOpen =
    device.domain === 'cover' &&
    !device.guarded &&
    state !== 'unavailable' &&
    state !== 'unknown' &&
    state !== 'closed' &&
    (typeof record.attributes.current_position !== 'number' ||
      record.attributes.current_position > blindLowStop + 4);

  const dotColor = cameraAlert || isUnlockedOrOpen || (device.domain === 'vacuum' && state === 'error')
    ? '#d9482b'
    : isDehumRunning
    ? '#2b8fa3'
    : isLightOn || isPlaying || isVacuumActive || isBlindOpen
    ? '#e68a2e'
    : state === 'locked' || state === 'closed' || state === 'on' || state === 'docked' || (device.domain === 'cover' && !device.guarded && state === 'open')
    ? '#5b9269'
    : '#9c8f80';

  const statusText = (() => {
    if (isDehumidifier) {
      if (state !== 'on') return 'OFF';
      if (isDehumRunning) return dehumWatts !== null ? `${dehumWatts}W` : 'Running';
      return 'Standby';
    }
    if (device.domain === 'light') {
      if (state !== 'on') return 'OFF';
      const b = record.attributes.brightness as number | undefined;
      return b ? `${Math.round((b / 255) * 100)}%` : 'ON';
    }
    if (device.domain === 'switch') return state === 'on' ? 'ON' : 'OFF';
    if (device.domain === 'lock') return state === 'locked' ? 'Locked' : 'Unlocked';
    if (device.domain === 'cover') {
      if (!device.guarded && typeof record.attributes.current_position === 'number') {
        const p = Math.round(record.attributes.current_position);
        if (p === 0) return 'Closed';
        if (p <= blindLowStop + 2) return `Closed (${p}%)`;
        return `${p}%`;
      }
      return state === 'closed' ? 'Closed' : 'Open';
    }
    if (device.domain === 'camera') return cameraAlert ? 'ALERT!' : 'Live';
    if (device.domain === 'media_player') return state === 'playing' ? 'Playing' : 'Idle';
    if (device.domain === 'vacuum') {
      if (state === 'unpaired') return 'Not paired';
      const batt = record.attributes.battery_level;
      const label = state.charAt(0).toUpperCase() + state.slice(1);
      return typeof batt === 'number' ? `${label} • ${batt}%` : label;
    }
    if (device.id === 'sensor.controller_cube_side') return `Side ${state}`;
    return state === 'on' ? 'Online' : state;
  })();

  // 2B: View-aware auto-scoping so each camera preset only shows badges relevant to that area
  const isFrontExteriorDevice =
    (device.floor === 1 &&
      device.id !== 'switch.tp_link_smart_plug_0d7a_driveway_string_lights' &&
      device.id !== GARAGE_DEHUMIDIFIER_ID) ||
    device.id === 'lock.entry_way_encode_plus' ||
    device.id === 'camera.reolink_video_doorbell_poe_fluent' ||
    device.id === 'switch.tp_link_smart_plug_0d7a_plug_2';
  const isBackyardExteriorDevice =
    device.id === 'switch.tp_link_smart_plug_2089_backyard_hanging_lights' ||
    device.id === 'camera.rlc_833a_fluent_2' ||
    device.id === 'light.rlc_833a_floodlight_2';

  const matchesFocusSlice = (() => {
    if (!device.showPinByDefault && !isPlaying) return false;
    switch (focusPreset) {
      case 'front':
        return isFrontExteriorDevice;
      case 'decks':
        return isBackyardExteriorDevice;
      case 'floor1':
        return device.floor === 1;
      case 'floor2':
        return (
          device.floor === 2 &&
          (!isFrontExteriorDevice || device.id === 'lock.entry_way_encode_plus')
        );
      case 'floor3':
      case 'roofdeck':
        return device.floor === 3;
      case 'skydeck':
        return false;
      case 'all':
      default:
        // On narrow phone screens, keep the Whole House overview free of 16 overlapping pins
        // (while keeping the Front Lock bubble visible on all screen sizes);
        // zooming into any floor/area (or toggling Expand Labels) reveals that zone's pins!
        // Keep Bedroom Blinds scoped to Level 3 only (never cluttering Whole House All view).
        if (device.id === 'lock.entry_way_encode_plus') return true;
        return device.id !== BEDROOM_BLINDS_ID && size.width >= 768;
    }
  })();

  const showPin =
    !haModalOpen &&
    !editMode &&
    (showAllPins ||
      isSelected ||
      cameraAlert ||
      isUnlockedOrOpen ||
      matchesFocusSlice);

  // 2A: Compact circular icon dots by default -> full text banner only on hover, selected, alert, or Show All Labels!
  const isExpanded =
    showAllPins || hovered || isSelected || cameraAlert || isUnlockedOrOpen;

  const rawOffset = device.pinOffset || [0, 1.15, 0];
  const badgeOffset: [number, number, number] = isExpanded
    ? rawOffset
    : device.compactPinOffset || [
        rawOffset[0] * 0.38,
        Math.min(1.45, Math.max(0.55, rawOffset[1] * 0.52)),
        rawOffset[2] * 0.38,
      ];

  const badgeIcon = (() => {
    const cls = 'w-3.5 h-3.5 shrink-0';
    if (isDehumidifier) return <Droplets className={cls} />;
    if (device.id === 'switch.tp_link_smart_plug_0d7a_plug_2') return <Star className={cls} />;
    if (device.id.includes('lights') && device.domain === 'switch') {
      return <Sparkles className={cls} />;
    }
    if (device.domain === 'light' || device.domain === 'switch') {
      return <Lightbulb className={cls} />;
    }
    if (device.domain === 'camera') return <Video className={cls} />;
    if (device.domain === 'lock') {
      return state === 'locked' ? <Lock className={cls} /> : <Unlock className={cls} />;
    }
    if (device.domain === 'cover') return device.guarded ? <Home className={cls} /> : <Blinds className={cls} />;
    if (device.domain === 'media_player') return <Tv className={cls} />;
    if (device.domain === 'vacuum') return <CircleDot className={cls} />;
    return <Radio className={cls} />;
  })();

  const brightnessFactor =
    device.domain === 'light' && record.attributes.brightness
      ? Number(record.attributes.brightness) / 255
      : 1;

  return (
    <>
      <group ref={groupRef}>
        {/* Warm Three.js Point Light + Storybook Golden Floor Circle when Lamp ON */}
        {isLightOn && device.domain === 'light' && (
          <>
            <pointLight
              color={device.lightColor || '#ffcc77'}
              intensity={(device.lightIntensity || 1.8) * 12 * brightnessFactor}
              distance={16}
              decay={1.65}
            />
            <mesh
              position={[0, -effPos[1] + 0.17, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
            >
              <circleGeometry args={[3.2 * (0.65 + 0.35 * brightnessFactor), 28]} />
              <meshBasicMaterial
                color={device.lightColor || '#ffd97d'}
                transparent
                opacity={0.35 * brightnessFactor}
                depthWrite={false}
              />
            </mesh>
          </>
        )}

        {/* Active Audio / Voice / Zigbee / Dehumidifier Ripples */}
        {(isPlaying || isDehumRunning || (device.id.includes('zigbee2mqtt') && isSelected)) && (
          <ActivityRipples
            pos={[0, -effPos[1] + 0.3, 0]}
            color={isDehumRunning ? '#2b8fa3' : isPlaying ? '#d9653b' : '#5b9269'}
          />
        )}

        {/* 3D Physical Camera Hardware OR Anchor Marker Bead (Draggable in Edit Mode!) */}
        <group
          onPointerOver={() => {
            document.body.style.cursor = 'pointer';
          }}
          onPointerOut={() => {
            document.body.style.cursor = 'auto';
          }}
          onPointerDown={(e) => {
            if (editMode) {
              e.stopPropagation();
              selectDevice(device.id);
              pushUndoSnapshot();
              const planeY = getFloorY(device.floor) + effPos[1];
              const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -planeY);
              const pt = new THREE.Vector3();
              e.ray.intersectPlane(plane, pt);
              draggingPin.current = { plane, ox: pt.x - effPos[0], oz: pt.z - effPos[2] };
              setIsDragging3D(true);
              return;
            }
            if (!isQuickToggleLight) return;
            clearPinHoldTimer();
            pinHoldRef.current = {
              timer: window.setTimeout(() => {
                if (!pinHoldRef.current.down || pinHoldRef.current.moved) return;
                pinHoldRef.current.longPressed = true;
                pinHoldRef.current.suppressClickUntil = performance.now() + 800;
                if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                  navigator.vibrate?.(14);
                }
                selectDevice(device.id);
              }, 420),
              down: true,
              sx: e.nativeEvent.clientX,
              sy: e.nativeEvent.clientY,
              moved: false,
              longPressed: false,
              suppressClickUntil: 0,
            };
          }}
          onPointerUp={() => {
            if (!editMode && isQuickToggleLight) {
              clearPinHoldTimer();
              pinHoldRef.current.down = false;
            }
          }}
          onClick={(e) => {
            e.stopPropagation();
            if (isQuickToggleLight) {
              clearPinHoldTimer();
              pinHoldRef.current.down = false;
              if (
                pinHoldRef.current.longPressed ||
                performance.now() < pinHoldRef.current.suppressClickUntil
              ) {
                return;
              }
              toggleDevice(device.id);
              return;
            }
            selectDevice(device.id);
          }}
        >
          {device.domain === 'camera' ? (
            <CameraHardware3D
              device={device}
              effPos={effPos}
              floorY={getFloorY(device.floor)}
              alertActive={cameraAlert}
              selected={isSelected}
            />
          ) : (
            <mesh>
              <sphereGeometry args={[editMode ? 0.42 : isSelected ? 0.32 : 0.18, 14, 14]} />
              <meshBasicMaterial color={isSelected ? '#d9653b' : dotColor} />
            </mesh>
          )}
        </group>

        {/* 2A: Compact Circular Icon Badge -> Expands to Full Pill on Hover / Selected / Alert */}
        {showPin && (
          <>
            <Line
              points={[[0, 0, 0], badgeOffset]}
              color="#2b221c"
              lineWidth={isExpanded ? 1.2 : 0.85}
            />
            <Html
              position={badgeOffset}
              center
              zIndexRange={isExpanded ? [40, 0] : [8, 0]}
              style={{ pointerEvents: 'auto' }}
            >
              <button
                onMouseEnter={() => setHovered(true)}
                onMouseLeave={() => setHovered(false)}
                onFocus={() => setHovered(true)}
                onBlur={() => setHovered(false)}
                onPointerDown={(e) => {
                  if (!isQuickToggleLight) return;
                  if (e.pointerType === 'mouse' && e.button !== 0) return;
                  if (e.clientX === 0 && e.clientY === 0) return;
                  e.stopPropagation();
                  clearPinHoldTimer();
                  pinHoldRef.current = {
                    timer: window.setTimeout(() => {
                      if (!pinHoldRef.current.down || pinHoldRef.current.moved) return;
                      pinHoldRef.current.longPressed = true;
                      pinHoldRef.current.suppressClickUntil = performance.now() + 800;
                      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                        navigator.vibrate?.(14);
                      }
                      selectDevice(device.id);
                    }, 420),
                    down: true,
                    sx: e.clientX,
                    sy: e.clientY,
                    moved: false,
                    longPressed: false,
                    suppressClickUntil: 0,
                  };
                }}
                onPointerMove={(e) => {
                  if (!isQuickToggleLight || !pinHoldRef.current.down) return;
                  if (
                    Math.hypot(
                      e.clientX - pinHoldRef.current.sx,
                      e.clientY - pinHoldRef.current.sy
                    ) > 10
                  ) {
                    pinHoldRef.current.moved = true;
                    clearPinHoldTimer();
                  }
                }}
                onPointerUp={(e) => {
                  if (!isQuickToggleLight || !pinHoldRef.current.down) return;
                  e.stopPropagation();
                  clearPinHoldTimer();
                  const sess = pinHoldRef.current;
                  sess.down = false;
                  sess.suppressClickUntil = performance.now() + 500;
                  if (!sess.longPressed && !sess.moved) {
                    toggleDevice(device.id);
                  }
                }}
                onPointerCancel={() => {
                  if (!isQuickToggleLight) return;
                  clearPinHoldTimer();
                  pinHoldRef.current.down = false;
                }}
                onContextMenu={(e) => {
                  if (!isQuickToggleLight) return;
                  e.preventDefault();
                  e.stopPropagation();
                  clearPinHoldTimer();
                  if (!pinHoldRef.current.longPressed) {
                    pinHoldRef.current.longPressed = true;
                    pinHoldRef.current.suppressClickUntil = performance.now() + 800;
                    selectDevice(device.id);
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  if (isQuickToggleLight) {
                    if (
                      pinHoldRef.current.longPressed ||
                      performance.now() < pinHoldRef.current.suppressClickUntil
                    ) {
                      return;
                    }
                    toggleDevice(device.id);
                    return;
                  }
                  selectDevice(device.id);
                  if (!device.guarded && device.domain === 'media_player') {
                    toggleDevice(device.id);
                  }
                }}
                style={
                  isQuickToggleLight
                    ? { WebkitTouchCallout: 'none', WebkitUserSelect: 'none', userSelect: 'none' }
                    : undefined
                }
                title={
                  isQuickToggleLight
                    ? `${device.name} (${statusText}) • Tap to toggle, hold for controls`
                    : `${device.name} (${statusText})`
                }
                className={
                  isExpanded
                    ? `px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap flex items-center gap-1.5 cursor-pointer transition-all ${
                        isSelected
                          ? 'bg-[#2b221c] text-[#fffdf7] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#d9653b] scale-105'
                          : cameraAlert || isUnlockedOrOpen
                          ? 'bg-[#ffe9e2] text-[#2b221c] border-[1.5px] border-[#d9482b] shadow-[2px_2px_0px_#d9482b]'
                          : 'bg-[#fffdf7] text-[#2b221c] border-[1.5px] border-[#2b221c] shadow-[2px_2px_0px_#2b221c]'
                      }`
                    : `w-6.5 h-6.5 rounded-full flex items-center justify-center cursor-pointer transition-transform hover:scale-110 border-[1.4px] border-[#2b221c] shadow-[1.5px_1.5px_0px_#2b221c] ${
                        isDehumRunning
                          ? 'bg-[#d9f3f8] text-[#1c6475]'
                          : isLightOn || isPlaying
                          ? 'bg-[#ffe49e] text-[#9e4c0e]'
                          : state === 'locked' || state === 'closed' || (isDehumidifier && state === 'on')
                          ? 'bg-[#edf5ee] text-[#3a6b48]'
                          : 'bg-[#fffdf7]/90 text-[#6e5d4f]'
                      }`
                }
              >
                {isExpanded ? (
                  <>
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${cameraAlert ? 'animate-ping' : ''}`}
                      style={{ backgroundColor: dotColor }}
                    />
                    <span>{device.shortLabel}</span>
                    <span className="opacity-75 font-mono-tech text-[10px]">• {statusText}</span>
                  </>
                ) : (
                  badgeIcon
                )}
              </button>
            </Html>
          </>
        )}
      </group>

    </>
  );
};

export const SmartSignals3D: React.FC<{
  floorOffsetsRef: React.MutableRefObject<{ y1: number; y2: number; y3: number }>;
}> = ({ floorOffsetsRef }) => {
  const activeCategories = useHomeStore((s) => s.activeCategories);
  const entities = useHomeStore((s) => s.entities);
  const exploded = useHomeStore((s) => s.exploded);
  const focusPreset = useHomeStore((s) => s.focusPreset);
  const hourlyForecast = useHomeStore((s) => s.hourlyForecast);
  const editMode = useLayoutStore((s) => s.editMode);
  const activeFloor = useLayoutStore((s) => s.activeFloor);
  const hangingStrands = useLayoutStore((s) => s.hangingStrands);

  const mood = useMemo(
    () => resolveWeatherMood(entities, editMode, hourlyForecast),
    [entities, editMode, hourlyForecast]
  );

  const maxVisibleFloor =
    !editMode && !exploded
      ? focusPreset === 'floor1'
        ? 1
        : focusPreset === 'floor2'
        ? 2
        : 3
      : 3;

  const y2 = 8 + (exploded ? 12 : 0);
  const y3 = 16 + (exploded ? 25 : 0);

  return (
    <group>
      {/* Dynamic Point-to-Point Parabolic Hanging String Lights */}
      {(activeCategories.lighting || editMode) &&
        hangingStrands
          .filter((st) => (editMode ? st.floor <= activeFloor : st.floor <= maxVisibleFloor))
          .map((st) => {
            const floorY = st.floor === 1 ? 0 : st.floor === 2 ? y2 : y3;
            const isOn =
              st.entityId === 'always_on' ? true : entities[st.entityId]?.state === 'on';
            return (
              <EditableHangingStrand
                key={st.id}
                strand={st}
                floorY={floorY}
                isOn={isOn}
                windSpeedMph={mood.windSpeedMph}
              />
            );
          })}

      {/* Render Every Mapped Smart Device (hiding devices on peeled-off upper floors) */}
      {SMART_DEVICES.filter(
        (d) =>
          activeCategories[d.category] &&
          d.domain !== 'vacuum' &&
          d.id !== RIVIAN_DEVICE_ID &&
          (editMode || d.floor <= maxVisibleFloor)
      ).map((dev) => (
        <DeviceSignalNode key={dev.id} device={dev} floorOffsetsRef={floorOffsetsRef} />
      ))}

      {/* Roborock robot vacuums riding on their user-placed docks */}
      {activeCategories.sensors && (
        <RobotVacuums3D floorOffsetsRef={floorOffsetsRef} maxVisibleFloor={maxVisibleFloor} />
      )}
    </group>
  );
};
