"use client";

import { useEffect, useState } from "react";
import { brand, nav } from "@/lib/site";
import { platform } from "@/lib/platform";
import { ThemeToggle } from "@/components/ThemeToggle";

export function Navbar() {
  const [open, setOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState("#top");

  useEffect(() => {
    const sections = ["#top", ...nav.map((item) => item.href)]
      .map((href) => ({ href, element: document.querySelector<HTMLElement>(href) }))
      .filter((section): section is { href: string; element: HTMLElement } => section.element !== null);

    const updateNavigation = () => {
      setScrolled(window.scrollY > 24);

      const marker = window.scrollY + window.innerHeight * 0.32;
      let current = "#top";
      for (const section of sections) {
        if (section.element.offsetTop <= marker) current = section.href;
      }
      setActive(current);
    };

    updateNavigation();
    window.addEventListener("scroll", updateNavigation, { passive: true });
    window.addEventListener("resize", updateNavigation);

    return () => {
      window.removeEventListener("scroll", updateNavigation);
      window.removeEventListener("resize", updateNavigation);
    };
  }, []);

  return (
    <header className={`nav${scrolled ? " is-scrolled" : ""}`}>
      <a href="#top" className="logo" aria-label={`${brand.name} home`}>
        <span className="logo-mark" aria-hidden="true" />
        {brand.name}
      </a>

      <button
        className="nav-toggle"
        aria-expanded={open}
        aria-controls="nav-links"
        onClick={() => setOpen((o) => !o)}
      >
        {open ? "Close" : "Menu"}
      </button>

      <nav id="nav-links" className={`nav-links ${open ? "is-open" : ""}`}>
        {nav.map((item) => (
          <a
            key={item.href}
            href={item.href}
            className={active === item.href ? "is-active" : undefined}
            aria-current={active === item.href ? "page" : undefined}
            onClick={() => setOpen(false)}
          >
            {item.label}
          </a>
        ))}
        <a href="/setup" onClick={() => setOpen(false)}>Setup guide</a>
        <ThemeToggle />
        <a href={`${platform.dashboardUrl}/login`}>Log in</a>
        <a href={`${platform.dashboardUrl}/login?signup=1`} className="btn btn-small" onClick={() => setOpen(false)}>
          Start free
        </a>
      </nav>
    </header>
  );
}
