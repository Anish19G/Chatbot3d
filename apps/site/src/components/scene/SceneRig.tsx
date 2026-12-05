"use client";

/**
 * SceneRig — moves the camera and the whole 3D group as the visitor scrolls.
 *
 * We define one "keyframe" per page section (hero, features, how it works,
 * demo, contact). Each keyframe says where the core should sit on screen and
 * how far away the camera is. Scroll progress (0..1) picks the two nearest
 * keyframes and blends between them; damp() then smooths the motion.
 *
 * On narrow / portrait screens the core stays centred and sits a little
 * higher, so it never fights the text for space.
 */
import { useRef, type ReactNode } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { scrollState } from "@/lib/scrollState";

type Key = { at: number; x: number; y: number; z: number; spin: number };

const KEYS: Key[] = [
  { at: 0.0, x: 1.9, y: 0.1, z: 7.5, spin: 0 }, // hero: core on the right
  { at: 0.25, x: 0, y: 0, z: 12, spin: 0.6 }, // features: pulled back, behind cards
  { at: 0.5, x: -2.2, y: 0, z: 7, spin: 1.3 }, // how it works: core on the left
  { at: 0.75, x: 2.3, y: 0, z: 7.5, spin: 2.0 }, // demo: core beside the chat
  { at: 1.0, x: 0, y: 0.6, z: 9.5, spin: 2.6 }, // contact: centred, high
];

function sample(p: number): Key {
  for (let i = 0; i < KEYS.length - 1; i++) {
    const a = KEYS[i], b = KEYS[i + 1];
    if (p <= b.at) {
      const t = THREE.MathUtils.smootherstep(p, a.at, b.at);
      const mix = (k: keyof Key) => THREE.MathUtils.lerp(a[k], b[k], t);
      return { at: p, x: mix("x"), y: mix("y"), z: mix("z"), spin: mix("spin") };
    }
  }
  return KEYS[KEYS.length - 1];
}

export function SceneRig({ children }: { children: ReactNode }) {
  const group = useRef<THREE.Group>(null!);
  const { camera, size } = useThree();

  useFrame((_, delta) => {
    const k = sample(scrollState.progress);
    const narrow = size.width / size.height < 1 || size.width < 820;

    const targetX = narrow ? 0 : k.x;
    const targetY = narrow ? k.y + 1.4 : k.y;
    // On phones the core shrinks into the distance after the hero.
    const targetZ = narrow ? k.z + 5 + THREE.MathUtils.smoothstep(scrollState.progress, 0, 0.2) * 7 : k.z;

    const g = group.current;
    g.position.x = THREE.MathUtils.damp(g.position.x, targetX, 3, delta);
    g.position.y = THREE.MathUtils.damp(g.position.y, targetY, 3, delta);
    camera.position.z = THREE.MathUtils.damp(camera.position.z, targetZ, 3, delta);

    // Spin with scroll + lean toward the mouse (parallax).
    const mx = scrollState.reducedMotion ? 0 : scrollState.mouseX;
    const my = scrollState.reducedMotion ? 0 : scrollState.mouseY;
    g.rotation.y = THREE.MathUtils.damp(g.rotation.y, k.spin + mx * 0.3, 2.5, delta);
    g.rotation.x = THREE.MathUtils.damp(g.rotation.x, -my * 0.18, 2.5, delta);
  });

  return <group ref={group}>{children}</group>;
}
