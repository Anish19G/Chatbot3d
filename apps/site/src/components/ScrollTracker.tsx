"use client";

/**
 * ScrollTracker — renders nothing. It listens to the browser and writes into
 * the shared scrollState that the 3D scene reads:
 *   - scroll progress (0..1)
 *   - mouse position (-1..1)
 *   - the visitor's reduced-motion preference
 * It also adds the `is-visible` class to `.reveal` elements as they enter the
 * screen, which triggers the CSS fade-up animation.
 */
import { useEffect } from "react";
import { scrollState } from "@/lib/scrollState";

export function ScrollTracker() {
  useEffect(() => {
    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    const setMotion = () => (scrollState.reducedMotion = motionQuery.matches);
    setMotion();
    motionQuery.addEventListener("change", setMotion);

    // Progress is measured in sections, not pixels: 0 = first section,
    // 1 = last section, 0.5 = halfway between the middle sections, etc.
    // That keeps each 3D camera keyframe lined up with its section even
    // when sections have different heights.
    const onScroll = () => {
      const sections = Array.from(document.querySelectorAll<HTMLElement>("main > section"));
      if (sections.length < 2) return;
      const tops = sections.map((s) => s.offsetTop);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      // The last section counts as "reached" once we hit the page bottom.
      tops[tops.length - 1] = Math.min(tops[tops.length - 1], max);
      const y = window.scrollY;
      let index = 0;
      for (let i = 0; i < tops.length - 1; i++) {
        if (y >= tops[i]) {
          const span = Math.max(1, tops[i + 1] - tops[i]);
          index = i + Math.min(1, (y - tops[i]) / span);
        }
      }
      scrollState.progress = index / (sections.length - 1);
    };
    const onMouse = (e: PointerEvent) => {
      scrollState.mouseX = (e.clientX / window.innerWidth) * 2 - 1;
      scrollState.mouseY = (e.clientY / window.innerHeight) * 2 - 1;
    };

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("pointermove", onMouse, { passive: true });

    const revealObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            revealObserver.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.15 }
    );
    document.querySelectorAll(".reveal").forEach((el) => revealObserver.observe(el));

    return () => {
      motionQuery.removeEventListener("change", setMotion);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("pointermove", onMouse);
      revealObserver.disconnect();
    };
  }, []);

  return null;
}
