"use client";

/**
 * Light / dark theme.
 *
 * The theme lives in `data-theme` on <html>, set before first paint by
 * THEME_INIT (lib/themeInit.ts). The toggle saves the choice in localStorage.
 * useTheme() lets React (including the 3D scene) follow changes live.
 */
import { useSyncExternalStore } from "react";
import { THEME_KEY as KEY } from "./themeInit";

export type Theme = "light" | "dark";

export const getTheme = (): Theme =>
  typeof document !== "undefined" && document.documentElement.dataset.theme === "dark" ? "dark" : "light";

export function setTheme(t: Theme, remember = true) {
  document.documentElement.dataset.theme = t;
  if (!remember) return;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    /* storage blocked: the theme still applies for this visit */
  }
}

/** True when the visitor picked a theme themselves (vs. following the device). */
export function hasSavedTheme() {
  try {
    const t = localStorage.getItem(KEY);
    return t === "light" || t === "dark";
  } catch {
    return false;
  }
}

function subscribe(onChange: () => void) {
  const obs = new MutationObserver(onChange);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}

export function useTheme(): Theme {
  return useSyncExternalStore(subscribe, getTheme, () => "light");
}
