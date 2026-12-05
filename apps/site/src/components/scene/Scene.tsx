"use client";

/**
 * Scene — the single WebGL canvas fixed behind the whole page.
 *
 * Everything 3D is composed here: lights, fog, stars (dark theme), the AI
 * core, channel orbits and the data stream, wrapped in SceneRig (scroll/mouse
 * motion) and finished with post-processing (bloom for the glow, vignette).
 *
 * It follows the site theme: at night a dark sky with stars, strong bloom and
 * a vignette; by day a cream sky, more light, a soft glow and no vignette
 * (both would grey out or wash out a light page).
 */
import { Suspense, useEffect, useRef, useState } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { AdaptiveDpr, Stars } from "@react-three/drei";
import { Bloom, EffectComposer, Vignette } from "@react-three/postprocessing";
import { useTheme } from "@/lib/theme";
import { AICore } from "./AICore";
import { ChannelOrbits } from "./ChannelOrbits";
import { DataStream } from "./DataStream";
import { SceneRig } from "./SceneRig";

const LOOK = {
  dark: { bg: "#0e0c12", fog: [9, 24], ambient: 0.35, bloom: { threshold: 0.25, smoothing: 0.3, intensity: 1.15 }, vignette: 0.75 },
  light: { bg: "#fbf6f0", fog: [12, 32], ambient: 0.9, bloom: { threshold: 0.97, smoothing: 0.05, intensity: 0.5 }, vignette: 0 },
} as const;

/**
 * Warmup — compiles every shader in the scene *before* the render loop
 * starts. Without this, the first frame compiles them synchronously, which
 * freezes the page for a second or more (especially on Windows/ANGLE).
 *
 * compileAsync uses KHR_parallel_shader_compile where available, so the main
 * thread stays free (the CSS fallback keeps pulsing meanwhile). We compile
 * against an offscreen render target because EffectComposer renders the scene
 * into one, and three.js keys shader programs on that (tone mapping/colour
 * space) — compiling against the canvas would produce the wrong programs.
 */
function Warmup({ onWarm, onReady }: { onWarm: () => void; onReady: () => void }) {
  const { gl, scene, camera } = useThree();
  const cb = useRef({ onWarm, onReady });
  cb.current = { onWarm, onReady };

  useEffect(() => {
    let cancelled = false;
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
    const prev = gl.getRenderTarget();
    gl.setRenderTarget(target);
    const compiling = gl.compileAsync(scene, camera);
    gl.setRenderTarget(prev);

    compiling
      .catch(() => {}) // fall back to compiling on first render
      .then(() => {
        target.dispose();
        if (cancelled) return;
        cb.current.onWarm(); // start the render loop
        // Reveal once two real frames (incl. post-processing) have drawn.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (!cancelled) cb.current.onReady();
          }),
        );
      });
    return () => {
      cancelled = true;
    };
  }, [gl, scene, camera]);

  return null;
}

export default function Scene({ onReady }: { onReady: () => void }) {
  // Fewer particles on small screens keeps phones smooth. This component is
  // client-only (ssr: false), so window is safe to read up front.
  const [density] = useState(() => (window.innerWidth < 700 ? 0.55 : 1));
  // Hold the render loop until shaders are compiled.
  const [warm, setWarm] = useState(false);
  const theme = useTheme();
  const look = LOOK[theme];

  return (
    <Canvas
      frameloop={warm ? "always" : "never"}
      dpr={[1, 1.75]}
      camera={{ position: [0, 0, 7.5], fov: 45, near: 0.1, far: 100 }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
    >
      {/* key: remount on theme change so three.js picks up the new colour */}
      <color key={`bg-${theme}`} attach="background" args={[look.bg]} />
      <fog key={`fog-${theme}`} attach="fog" args={[look.bg, look.fog[0], look.fog[1]]} />

      <ambientLight intensity={look.ambient} />
      <pointLight position={[4, 3, 5]} intensity={45} color="#ffd2b8" />
      <pointLight position={[-5, -2, -3]} intensity={35} color="#4d8dff" />

      <Suspense fallback={null}>
        {theme === "dark" && <Stars radius={60} depth={40} count={2200} factor={3} saturation={0} fade speed={0.4} />}
        <SceneRig>
          <AICore />
          <ChannelOrbits />
          <DataStream density={density} />
        </SceneRig>
        <Warmup onWarm={() => setWarm(true)} onReady={onReady} />
      </Suspense>

      <EffectComposer multisampling={0}>
        <Bloom
          mipmapBlur
          luminanceThreshold={look.bloom.threshold}
          luminanceSmoothing={look.bloom.smoothing}
          intensity={look.bloom.intensity}
        />
        <Vignette offset={0.25} darkness={look.vignette} />
      </EffectComposer>

      {/* Drops resolution automatically if the frame rate falls. */}
      <AdaptiveDpr pixelated={false} />
    </Canvas>
  );
}
