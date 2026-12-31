import React, { useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BellRing } from 'lucide-react';
import { Html } from '@react-three/drei';
import { useHomeStore } from '../store/useHomeStore';

/**
 * Lightweight Front Doorbell Chime Indicator (zero 3D people or pet figures).
 * Displays a golden chime ripple & bubble over the front entry door when the Reolink Video Doorbell rings.
 */
export const HouseLife3D: React.FC<{
  editMode: boolean;
  floorOffsetsRef: React.MutableRefObject<{ y1: number; y2: number; y3: number }>;
}> = ({ editMode, floorOffsetsRef }) => {
  const focusPreset = useHomeStore((s) => s.focusPreset);
  const exploded = useHomeStore((s) => s.exploded);
  const liveBell = useHomeStore(
    (s) => s.entities['binary_sensor.reolink_video_doorbell_poe_visitor']?.state === 'on'
  );
  const bellRingRef = useRef<THREE.Mesh>(null);

  useFrame(() => {
    if (bellRingRef.current && liveBell) {
      const pulse = (performance.now() * 0.0016) % 1;
      const sc = 0.7 + pulse * 2.6;
      bellRingRef.current.scale.set(sc, sc, 1);
      (bellRingRef.current.material as THREE.MeshBasicMaterial).opacity = (1 - pulse) * 0.65;
    }
  });

  if (editMode || !liveBell) return null;

  const maxVisibleFloor = !exploded
    ? focusPreset === 'floor1'
      ? 1
      : focusPreset === 'floor2'
      ? 2
      : 3
    : 3;

  if (maxVisibleFloor < 2) return null;

  const y2 = floorOffsetsRef.current.y2;

  return (
    <group position={[-9.6, y2 + 5.6, 23.2]}>
      <mesh ref={bellRingRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, -5.45, 0.4]}>
        <ringGeometry args={[0.75, 0.98, 28]} />
        <meshBasicMaterial color="#f4b63f" transparent opacity={0.5} side={THREE.DoubleSide} />
      </mesh>
      <Html center zIndexRange={[18, 0]} style={{ pointerEvents: 'none' }}>
        <div className="px-2.5 py-1 rounded-full bg-[#fff5d6] border-2 border-[#2b221c] shadow-[2px_2px_0px_#2b221c] flex items-center gap-1.5 text-[11px] font-bold text-[#2b221c] whitespace-nowrap animate-bounce">
          <BellRing className="w-3.5 h-3.5 text-[#d9653b]" />
          <span>Ding-dong! Front Door</span>
        </div>
      </Html>
    </group>
  );
};
