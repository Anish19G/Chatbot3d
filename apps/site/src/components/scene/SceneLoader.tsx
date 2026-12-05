"use client";

/**
 * Loads the 3D scene only in the browser.
 *
 * WebGL does not exist on the server, so `ssr: false` tells Next.js to skip
 * the scene during server rendering. Until it loads (or if the device has no
 * WebGL), the CSS glow on `.scene` acts as a fallback background.
 */
import dynamic from "next/dynamic";
import { useState } from "react";

// Start downloading the 3D bundle as soon as this module runs in the browser,
// rather than waiting for React to hydrate and render <Scene>.
const loadScene = () => import("./Scene");
if (typeof window !== "undefined") void loadScene();

const Scene = dynamic(loadScene, {
  ssr: false,
  loading: () => null,
});

export function SceneLoader() {
  const [ready, setReady] = useState(false);

  return (
    <div className={`scene ${ready ? "is-ready" : "is-loading"}`} aria-hidden="true">
      <div className="scene-fallback">
        <span className="scene-fallback-core" />
      </div>
      <Scene onReady={() => setReady(true)} />
    </div>
  );
}
