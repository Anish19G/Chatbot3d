"use client";

/**
 * ChannelOrbits — one thin ring per communication channel (calls, SMS, chat,
 * email). A small glowing node travels around each ring, with an HTML label
 * that follows it in 3D space. Labels fade out once the visitor scrolls past
 * the hero so they never cover page content.
 *
 * Labels are plain DOM nodes positioned from useFrame rather than drei's
 * <Html>: <Html> mounts a separate React root per label, which React 19
 * (StrictMode) reports as "synchronously unmount a root while rendering".
 */
import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { channels } from "@/lib/site";
import { scrollState } from "@/lib/scrollState";

type OrbitProps = {
  label: string;
  color: string;
  radius: number;
  tilt: [number, number, number];
  speed: number;
  offset: number;
};

const projected = new THREE.Vector3();

function Orbit({ label, color, radius, tilt, speed, offset }: OrbitProps) {
  const node = useRef<THREE.Group>(null!);
  const labelRef = useRef<HTMLDivElement | null>(null);
  const shown = useRef(1);
  const gl = useThree((s) => s.gl);

  // Build the label outside React and overlay it on the canvas container.
  useEffect(() => {
    const parent = gl.domElement.parentElement;
    if (!parent) return;

    const wrap = document.createElement("div");
    wrap.className = "orbit-anchor";
    Object.assign(wrap.style, {
      position: "absolute",
      top: "0",
      left: "0",
      zIndex: "1",
      pointerEvents: "none",
      opacity: "0",
      willChange: "transform, opacity",
    });

    const pill = document.createElement("div");
    pill.className = "orbit-label";
    pill.style.borderColor = color;
    const dot = document.createElement("span");
    dot.className = "orbit-dot";
    dot.style.background = color;
    pill.append(dot, document.createTextNode(label));
    wrap.append(pill);

    parent.append(wrap);
    labelRef.current = wrap;
    return () => {
      wrap.remove();
      labelRef.current = null;
    };
  }, [gl, color, label]);

  useFrame((state, delta) => {
    const t = scrollState.reducedMotion ? 0 : state.clock.elapsedTime;
    const angle = offset + t * speed;
    node.current.position.set(Math.cos(angle) * radius, 0, Math.sin(angle) * radius);

    if (labelRef.current) {
      // Visible at the top of the page, gone by ~12% scroll.
      const fade = 1 - THREE.MathUtils.smoothstep(scrollState.progress, 0.03, 0.12);

      // Hide the label while its node passes over the hero text, so labels
      // never sit on top of the headline. Screen position in -1..1 (NDC).
      node.current.getWorldPosition(projected).project(state.camera);
      const portrait = state.size.width < 820 || state.size.width / state.size.height < 1;
      const overText = portrait ? projected.y < 0.2 : projected.x < 0.08;
      shown.current = THREE.MathUtils.damp(shown.current, overText ? 0 : 1, 8, delta);

      // Centre the label on the node (NDC -> CSS pixels); hide it when the
      // node is behind the camera.
      const behind = projected.z > 1;
      const x = (projected.x * 0.5 + 0.5) * state.size.width;
      const y = (-projected.y * 0.5 + 0.5) * state.size.height;
      const el = labelRef.current;
      el.style.transform = `translate3d(${x}px, ${y}px, 0) translate(-50%, -50%)`;
      el.style.opacity = behind ? "0" : String(fade * shown.current);
    }
  });

  return (
    <group rotation={tilt}>
      {/* The ring itself: a very thin torus lying flat on the XZ plane. */}
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[radius, 0.006, 8, 200]} />
        <meshBasicMaterial color={color} transparent opacity={0.35} />
      </mesh>

      <group ref={node}>
        <mesh>
          <sphereGeometry args={[0.075, 24, 24]} />
          <meshBasicMaterial color={color} toneMapped={false} />
        </mesh>
      </group>
    </group>
  );
}

export function ChannelOrbits() {
  return (
    <group>
      {channels.map((c, i) => (
        <Orbit
          key={c.id}
          label={c.label}
          color={c.color}
          radius={2.1 + i * 0.42}
          tilt={[0.35 + i * 0.22, i * 0.9, -0.2 + i * 0.12]}
          speed={0.38 - i * 0.06}
          offset={i * 1.7}
        />
      ))}
    </group>
  );
}
