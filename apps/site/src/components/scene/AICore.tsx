"use client";

/**
 * AICore — the glowing "brain" at the centre of the scene.
 *
 * Made of two meshes:
 *  1. A sphere with drei's MeshDistortMaterial, which wobbles the surface with
 *     noise so it feels alive (like a voice waveform in 3D).
 *  2. A faint wireframe icosahedron shell that slowly rotates around it.
 *
 * It "breathes" all the time, and pulses harder whenever the demo chat
 * sends a reply (scrollState.pulse changes).
 */
import { useRef, type ComponentRef } from "react";
import { useFrame } from "@react-three/fiber";
import { Icosahedron, MeshDistortMaterial, Sphere } from "@react-three/drei";
import * as THREE from "three";
import { scrollState } from "@/lib/scrollState";
import { useTheme } from "@/lib/theme";

export function AICore() {
  const dark = useTheme() === "dark";
  const group = useRef<THREE.Group>(null!);
  const shell = useRef<THREE.Mesh>(null!);
  // MeshDistortMaterial exposes a `distort` property we animate each frame.
  const material = useRef<ComponentRef<typeof MeshDistortMaterial>>(null!);

  const energy = useRef(0); // 0..1, spikes on pulse and fades out
  const lastPulse = useRef(scrollState.pulse);

  useFrame((state, delta) => {
    const t = state.clock.elapsedTime;
    const calm = scrollState.reducedMotion;

    if (scrollState.pulse !== lastPulse.current) {
      lastPulse.current = scrollState.pulse;
      energy.current = 1;
    }
    // damp() eases a value toward a target in a frame-rate independent way.
    energy.current = THREE.MathUtils.damp(energy.current, 0, 2.5, delta);

    const breathe = calm ? 1 : 1 + Math.sin(t * 1.6) * 0.03;
    group.current.scale.setScalar(breathe + energy.current * 0.12);

    if (!calm) {
      shell.current.rotation.y += delta * 0.15;
      shell.current.rotation.x += delta * 0.05;
    }
    if (material.current) {
      material.current.distort = 0.32 + energy.current * 0.25;
      material.current.emissiveIntensity = 0.55 + energy.current * 0.9;
    }
  });

  return (
    <group ref={group}>
      <Sphere args={[1, 128, 128]}>
        <MeshDistortMaterial
          ref={material}
          color="#ff6a3d"
          emissive="#ff3d1c"
          emissiveIntensity={0.55}
          roughness={0.25}
          metalness={0.15}
          distort={0.32}
          speed={scrollState.reducedMotion ? 0 : 1.8}
        />
      </Sphere>

      <Icosahedron ref={shell} args={[1.55, 1]}>
        <meshBasicMaterial color={dark ? "#ffb08f" : "#e8461b"} wireframe transparent opacity={dark ? 0.16 : 0.22} />
      </Icosahedron>
    </group>
  );
}
