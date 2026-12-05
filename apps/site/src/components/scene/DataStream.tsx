"use client";

/**
 * DataStream — thousands of tiny points that represent conversations.
 *
 *  - Blue points flow INTO the core  = incoming calls and messages.
 *  - Coral points flow OUT of the core = outgoing calls and replies.
 *
 * Each point has a fixed direction and a changing distance from the centre.
 * Every frame we move the distance a little, add a gentle swirl, and write the
 * new positions into a BufferGeometry. When a point reaches the end of its
 * trip it loops back to the start.
 */
import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { scrollState } from "@/lib/scrollState";
import { useTheme } from "@/lib/theme";

const INNER = 1.15; // just outside the core surface
const OUTER = 7.5; // where points appear / disappear

type StreamProps = { count: number; inbound: boolean; color: string; glow: boolean };

function Stream({ count, inbound, color, glow }: StreamProps) {
  const geometry = useRef<THREE.BufferGeometry>(null!);

  // Generate starting data once. useMemo keeps it stable between renders.
  const { positions, dirs, radii, speeds } = useMemo(() => {
    const positions = new Float32Array(count * 3);
    const dirs = new Float32Array(count * 3);
    const radii = new Float32Array(count);
    const speeds = new Float32Array(count);
    const v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      v.randomDirection();
      dirs.set([v.x, v.y, v.z], i * 3);
      radii[i] = INNER + Math.random() * (OUTER - INNER);
      speeds[i] = 0.35 + Math.random() * 0.9;
    }
    return { positions, dirs, radii, speeds };
  }, [count]);

  useFrame((_, delta) => {
    const step = scrollState.reducedMotion ? 0 : Math.min(delta, 0.05);
    for (let i = 0; i < count; i++) {
      let r = radii[i] + (inbound ? -1 : 1) * speeds[i] * step;
      if (inbound && r < INNER) r = OUTER;
      if (!inbound && r > OUTER) r = INNER;
      radii[i] = r;

      // Swirl: rotate around the Y axis more the closer the point is.
      const swirl = (inbound ? 1 : -1) * (1.6 / r);
      const dx = dirs[i * 3], dy = dirs[i * 3 + 1], dz = dirs[i * 3 + 2];
      const c = Math.cos(swirl), s = Math.sin(swirl);
      positions[i * 3] = (dx * c - dz * s) * r;
      positions[i * 3 + 1] = dy * r;
      positions[i * 3 + 2] = (dx * s + dz * c) * r;
    }
    geometry.current.attributes.position.needsUpdate = true;
  });

  return (
    <points>
      <bufferGeometry ref={geometry}>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial
        color={color}
        size={0.035}
        sizeAttenuation
        transparent
        opacity={0.85}
        depthWrite={false}
        blending={glow ? THREE.AdditiveBlending : THREE.NormalBlending}
        toneMapped={false}
      />
    </points>
  );
}

export function DataStream({ density = 1 }: { density?: number }) {
  // Dark sky: glowing (additive) light points. Light sky: solid points, since
  // added light is invisible on a light background.
  const dark = useTheme() === "dark";
  return (
    <group>
      <Stream count={Math.round(700 * density)} inbound color={dark ? "#6fa3ff" : "#2f6fed"} glow={dark} />
      <Stream count={Math.round(450 * density)} inbound={false} color={dark ? "#ff8a5c" : "#e8461b"} glow={dark} />
    </group>
  );
}
