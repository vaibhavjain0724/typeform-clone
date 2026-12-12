"use client";

import { useEffect, useState } from "react";

export function ThemeToggle() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setDark(document.documentElement.dataset.theme === "dark"));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.dataset.theme = next ? "dark" : "light";
    try { localStorage.setItem("typeformclone-theme", next ? "dark" : "light"); } catch { /* Theme still applies for this session. */ }
  }

  return <button type="button" className="themeToggle" onClick={toggle} aria-label={`Switch to ${dark ? "light" : "dark"} mode`} aria-pressed={dark}>
    <span aria-hidden="true">{dark ? "☼" : "◐"}</span><span className="themeToggleLabel">{dark ? "Light" : "Dark"}</span>
  </button>;
}
