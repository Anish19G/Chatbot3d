/**
 * A tiny shared store that connects the normal HTML page with the 3D scene.
 *
 * Why not React state?  The 3D scene reads these values 60 times per second
 * inside `useFrame`. Putting them in React state would re-render the whole
 * page on every scroll event. A plain mutable object is read directly by the
 * animation loop instead, which is the pattern recommended by React Three Fiber.
 */
export const scrollState = {
  /** 0 at the top of the page, 1 at the very bottom. */
  progress: 0,
  /** Mouse position, -1..1 on each axis (0,0 = centre of screen). */
  mouseX: 0,
  mouseY: 0,
  /** Bumped every time the demo chat sends a message; makes the core pulse. */
  pulse: 0,
  /** True when the visitor's OS asks for reduced motion. */
  reducedMotion: false,
};
