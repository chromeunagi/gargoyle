import React, { useEffect, useMemo, useRef } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, OrthographicCamera } from '@react-three/drei';
import * as THREE from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { StorybookHouse } from './StorybookHouse';
import { SmartSignals3D } from './SmartSignals3D';
import { WeatherEffects3D } from './WeatherEffects3D';
import { HouseLife3D } from './HouseLife3D';
import { useHomeStore, type CameraFocusPreset } from '../store/useHomeStore';
import { useLayoutStore } from '../store/useLayoutStore';
import { resolveWeatherMood } from '../utils/weatherMood';

const PRESET_VIEWS: Record<
  CameraFocusPreset,
  { pos: [number, number, number]; target: [number, number, number]; zoom: number }
> = {
  all: { pos: [52, 42, 66], target: [0, 6.5, 7], zoom: 10.2 },
  front: { pos: [26, 22, 82], target: [-0.8, 6.2, 33], zoom: 14.8 },
  floor3: { pos: [36, 36, 34], target: [0, 17, -12], zoom: 20 },
  floor2: { pos: [42, 36, 46], target: [0, 9, -8], zoom: 13.2 },
  floor1: { pos: [36, 26, 60], target: [1, 3.5, 27], zoom: 15.2 },
  decks: { pos: [-42, 34, -68], target: [0.5, 9.5, -35], zoom: 16.5 },
  roofdeck: { pos: [30, 31, 56], target: [0.5, 17.5, 16.5], zoom: 20.5 },
  skydeck: { pos: [-38, 43, 44], target: [-0.5, 25.5, -6.5], zoom: 15.6 },
};

const CameraRig: React.FC<{ controlsRef: React.RefObject<OrbitControlsImpl | null> }> = ({
  controlsRef,
}) => {
  const focusPreset = useHomeStore((s) => s.focusPreset);
  const preserveOrbitOnSlice = useHomeStore((s) => s.preserveOrbitOnSlice);
  const cameraSnapTick = useHomeStore((s) => s.cameraSnapTick);
  const exploded = useHomeStore((s) => s.exploded);

  const editMode = useLayoutStore((s) => s.editMode);
  const activeFloor = useLayoutStore((s) => s.activeFloor);
  const topDownPlan = useLayoutStore((s) => s.topDownPlan);
  const steppedL3 = useLayoutStore((s) => Boolean(s.inspoToggles?.steppedL3AndRoofDeck));
  const skyDeck = useLayoutStore((s) => Boolean(s.inspoToggles?.skyDeckOnL3));
  const garageStair = useLayoutStore((s) => Boolean(s.inspoToggles?.garageInteriorStair));

  const { camera, size } = useThree();
  const animTimer = useRef(0);
  const desiredPos = useRef(new THREE.Vector3(...PRESET_VIEWS.all.pos));
  const desiredTarget = useRef(new THREE.Vector3(...PRESET_VIEWS.all.target));
  const desiredZoom = useRef(PRESET_VIEWS.all.zoom);

  // Scale orthographic zoom proportionally on narrow portrait phone screens so the whole house fits cleanly
  const viewportZoomScale = Math.min(1, Math.max(0.56, size.width / 740));

  useEffect(() => {
    if (editMode) {
      const floorY = activeFloor === 1 ? 0 : activeFloor === 2 ? 8 : 16;
      const cz = activeFloor === 3 ? -11.5 : activeFloor === 1 ? 20.0 : -10.0;
      const cx = activeFloor === 1 ? 1.0 : 0;
      desiredTarget.current.set(cx, floorY + 1.5, cz);
      if (topDownPlan) {
        desiredPos.current.set(cx, floorY + 75, cz + 0.05);
        desiredZoom.current =
          (activeFloor === 2 ? 10.8 : activeFloor === 1 ? 14.5 : 20) * viewportZoomScale;
      } else {
        desiredPos.current.set(cx + 42, floorY + 36, cz + 46);
        desiredZoom.current =
          (activeFloor === 2 ? 11.8 : activeFloor === 1 ? 15.0 : 20) * viewportZoomScale;
      }
      animTimer.current = 0.7;
      return;
    }

    const p =
      focusPreset === 'all' && skyDeck
        ? { pos: [54, 46, 70] as [number, number, number], target: [0, 8.2, 5] as [number, number, number], zoom: 9.5 }
        : focusPreset === 'skydeck' && !steppedL3
        ? { pos: [-36, 42, 34] as [number, number, number], target: [-0.5, 25.5, -11.5] as [number, number, number], zoom: 17.2 }
        : focusPreset === 'floor3' && steppedL3
        ? { pos: [40, 38, 46] as [number, number, number], target: [0, 17, -1] as [number, number, number], zoom: 14.2 }
        : focusPreset === 'floor1' && garageStair
        ? { pos: [-30, 34, 52] as [number, number, number], target: [2.5, 4.0, 14.0] as [number, number, number], zoom: 15.0 }
        : PRESET_VIEWS[focusPreset];
    const targetY = p.target[1] + (exploded && focusPreset === 'all' ? 12 : 0);
    desiredTarget.current.set(p.target[0], targetY, p.target[2]);

    const isSlicePreset =
      focusPreset === 'all' ||
      focusPreset === 'skydeck' ||
      focusPreset === 'floor3' ||
      focusPreset === 'floor2' ||
      focusPreset === 'floor1';

    if (preserveOrbitOnSlice && isSlicePreset && controlsRef.current) {
      const curTarget = controlsRef.current.target;
      const curDx = camera.position.x - curTarget.x;
      const curDz = camera.position.z - curTarget.z;
      const curLen = Math.hypot(curDx, curDz);
      const pDx = p.pos[0] - p.target[0];
      const pDy = p.pos[1] - p.target[1];
      const pDz = p.pos[2] - p.target[2];
      const pHorizRadius = Math.hypot(pDx, pDz);
      const azimuth = curLen > 0.5 ? Math.atan2(curDx, curDz) : Math.atan2(pDx, pDz);
      desiredPos.current.set(
        p.target[0] + Math.sin(azimuth) * pHorizRadius,
        targetY + pDy,
        p.target[2] + Math.cos(azimuth) * pHorizRadius
      );
    } else {
      desiredPos.current.set(...p.pos);
    }

    const baseZoom = exploded && focusPreset === 'all' ? (skyDeck ? 7.4 : 8.8) : p.zoom;
    desiredZoom.current = baseZoom * viewportZoomScale;
    animTimer.current = 0.85;
  }, [
    focusPreset,
    preserveOrbitOnSlice,
    cameraSnapTick,
    camera,
    controlsRef,
    exploded,
    editMode,
    activeFloor,
    topDownPlan,
    steppedL3,
    skyDeck,
    garageStair,
    viewportZoomScale,
  ]);

  useFrame((_, delta) => {
    if (animTimer.current <= 0) return;
    animTimer.current -= delta;
    const t = Math.min(1, delta * 7.0);
    camera.position.lerp(desiredPos.current, t);
    if (camera instanceof THREE.OrthographicCamera) {
      camera.zoom = THREE.MathUtils.lerp(camera.zoom, desiredZoom.current, t);
      camera.updateProjectionMatrix();
    }
    if (controlsRef.current) {
      controlsRef.current.target.lerp(desiredTarget.current, t);
      controlsRef.current.update();
    }
  });

  return null;
};

/**
 * Keyboard camera navigation:
 *   W / S = pan forward / back along the ground (relative to current view)
 *   A / D = pan left / right
 *   Q / E = orbit left / right around the focus point
 *   Shift = move faster
 * Ignored while typing in inputs or holding Cmd/Ctrl/Alt.
 */
const NAV_KEYS = new Set(['w', 'a', 's', 'd', 'q', 'e']);

const KeyboardNav: React.FC<{ controlsRef: React.RefObject<OrbitControlsImpl | null> }> = ({
  controlsRef,
}) => {
  const { camera } = useThree();
  const keys = useRef<Set<string>>(new Set());
  const fwd = useRef(new THREE.Vector3());
  const right = useRef(new THREE.Vector3());
  const move = useRef(new THREE.Vector3());
  const offset = useRef(new THREE.Vector3());

  useEffect(() => {
    const isTyping = (t: EventTarget | null) =>
      t instanceof HTMLElement &&
      (t.tagName === 'INPUT' ||
        t.tagName === 'TEXTAREA' ||
        t.tagName === 'SELECT' ||
        t.isContentEditable);

    const onDown = (e: KeyboardEvent) => {
      if (e.key === 'Shift') {
        keys.current.add('shift');
        return;
      }
      if (isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (NAV_KEYS.has(k)) {
        keys.current.add(k);
        e.preventDefault();
      }
    };
    const onUp = (e: KeyboardEvent) => {
      keys.current.delete(e.key === 'Shift' ? 'shift' : e.key.toLowerCase());
    };
    const clear = () => keys.current.clear();

    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
      window.removeEventListener('blur', clear);
    };
  }, []);

  useFrame((_, delta) => {
    const k = keys.current;
    const controls = controlsRef.current;
    if (!controls || k.size === 0 || (k.size === 1 && k.has('shift'))) return;

    const dt = Math.min(delta, 0.05);
    const zoom = camera instanceof THREE.OrthographicCamera ? camera.zoom : 12;
    // Scale pan speed with zoom so it feels consistent zoomed in or out (~26 ft/s at default zoom)
    const speed = ((k.has('shift') ? 2.6 : 1) * 260) / Math.max(4, zoom);

    // Ground-plane forward = direction from camera to focus target, flattened
    fwd.current.subVectors(controls.target, camera.position).setY(0);
    if (fwd.current.lengthSq() < 1e-6) fwd.current.set(0, 0, -1);
    fwd.current.normalize();
    right.current.set(-fwd.current.z, 0, fwd.current.x);

    const f = (k.has('w') ? 1 : 0) - (k.has('s') ? 1 : 0);
    const r = (k.has('d') ? 1 : 0) - (k.has('a') ? 1 : 0);
    move.current
      .set(0, 0, 0)
      .addScaledVector(fwd.current, f)
      .addScaledVector(right.current, r);

    if (move.current.lengthSq() > 0) {
      move.current.normalize().multiplyScalar(speed * dt);
      // Keep the focus point within the property so you can't drift into the void
      const nx = THREE.MathUtils.clamp(controls.target.x + move.current.x, -45, 45);
      const nz = THREE.MathUtils.clamp(controls.target.z + move.current.z, -75, 75);
      move.current.set(nx - controls.target.x, 0, nz - controls.target.z);
      camera.position.add(move.current);
      controls.target.add(move.current);
    }

    const yaw = ((k.has('q') ? 1 : 0) - (k.has('e') ? 1 : 0)) * (k.has('shift') ? 2.2 : 1.2) * dt;
    if (yaw !== 0) {
      offset.current.subVectors(camera.position, controls.target);
      offset.current.applyAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
      camera.position.copy(controls.target).add(offset.current);
    }

    controls.update();
  });

  return null;
};

export const SceneCanvas: React.FC = () => {
  const floorOffsetsRef = useRef({ y1: 0, y2: 8, y3: 16 });
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const entities = useHomeStore((s) => s.entities);
  const hourlyForecast = useHomeStore((s) => s.hourlyForecast);
  const selectDevice = useHomeStore((s) => s.selectDevice);

  const editMode = useLayoutStore((s) => s.editMode);
  const isDragging3D = useLayoutStore((s) => s.isDragging3D);
  const topDownPlan = useLayoutStore((s) => s.topDownPlan);
  const selectItem = useLayoutStore((s) => s.selectItem);

  const mood = useMemo(
    () => resolveWeatherMood(entities, editMode, hourlyForecast),
    [entities, editMode, hourlyForecast]
  );

  const isMobileScreen = typeof window !== 'undefined' && window.innerWidth < 768;

  return (
    <div
      className="w-full h-[100dvh] touch-none transition-colors duration-700"
      style={{
        background: mood.skyBackground,
      }}
    >
      <Canvas
        shadows
        dpr={isMobileScreen ? [1, 1.65] : [1, 2]}
        onPointerMissed={() => {
          if (editMode) selectItem(null);
          else {
            selectDevice(null);
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new CustomEvent('storybook-canvas-missed'));
            }
          }
        }}
      >
        <OrthographicCamera
          makeDefault
          position={[52, 42, 66]}
          zoom={10.2}
          near={-300}
          far={600}
        />
        <OrbitControls
          ref={controlsRef}
          enabled={!isDragging3D}
          enableRotate={!topDownPlan}
          enableDamping
          dampingFactor={0.08}
          minPolarAngle={topDownPlan ? 0 : 0.15}
          maxPolarAngle={Math.PI * 0.47}
          minZoom={3.5}
          maxZoom={44}
          touches={{
            ONE: THREE.TOUCH.ROTATE,
            TWO: THREE.TOUCH.DOLLY_PAN,
          }}
          target={[0, 6.5, 7]}
        />
        <CameraRig controlsRef={controlsRef} />
        <KeyboardNav controlsRef={controlsRef} />

        <hemisphereLight
          color={mood.hemiSkyColor}
          groundColor={mood.hemiGroundColor}
          intensity={mood.hemiIntensity}
        />
        <directionalLight
          position={mood.sunLightPos}
          intensity={mood.sunLightIntensity}
          color={mood.sunLightColor}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
          shadow-camera-left={-68}
          shadow-camera-right={68}
          shadow-camera-top={68}
          shadow-camera-bottom={-68}
          shadow-bias={-0.0005}
        />
        <directionalLight
          position={[-30, 25, -25]}
          intensity={mood.fillLightIntensity}
          color={mood.fillLightColor}
        />
        {mood.interiorBounceIntensity > 0 && (
          <pointLight
            position={[0, 13, -5]}
            intensity={mood.interiorBounceIntensity}
            distance={52}
            decay={1.15}
            color="#fff2dd"
          />
        )}

        <StorybookHouse floorOffsetsRef={floorOffsetsRef} />
        <WeatherEffects3D mood={mood} editMode={editMode} floorOffsetsRef={floorOffsetsRef} />
        <HouseLife3D editMode={editMode} floorOffsetsRef={floorOffsetsRef} />
        <SmartSignals3D floorOffsetsRef={floorOffsetsRef} />
      </Canvas>
    </div>
  );
};
