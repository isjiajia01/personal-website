"use client";

import { useEffect } from "react";

/**
 * Development-only motion tuning panel (see components/dev/motion-panel.ts).
 * SharedRootLayout renders this only when NODE_ENV is "development", so production builds
 * never load it. Tabs: Page (content rise + departure), Tooltip (org annotation), Pill (cursor label).
 */
export function MotionPanelMount() {
  useEffect(() => {
    // Folded to `return` in production builds, so the import below (and its chunk) is dropped.
    if (process.env.NODE_ENV !== "development") return;
    let dispose: (() => void) | undefined;
    let cancelled = false;
    void import("./motion-panel").then(({ mountMotionPanel, cubicBezier, overshoot }) => {
      if (cancelled) return;
      const ease = cubicBezier(0.22, 1, 0.36, 1);
      const ms = (v: number, speed: number) => `${Math.round(v / speed)}ms`;
      const px = (v: number) => `${v}px`;

      const replayRise = () => {
        document
          .querySelectorAll<HTMLElement>(".rise, .stagger > * > *:not(.rise-own)")
          .forEach((el) => el.getAnimations().forEach((a) => { a.cancel(); a.play(); }));
      };
      const replayTip = () => {
        const a = document.querySelector(".org-tooltip")?.parentElement?.querySelector<HTMLAnchorElement>("a");
        if (!a) return;
        a.dispatchEvent(new PointerEvent("pointerout", { bubbles: true }));
        window.setTimeout(() => a.dispatchEvent(new PointerEvent("pointerover", { bubbles: true })), 260);
        window.setTimeout(() => a.dispatchEvent(new PointerEvent("pointerout", { bubbles: true })), 2200);
      };
      const replayPill = () => {
        const root = document.documentElement;
        if (!root.classList.contains("cursor-label")) return;
        root.classList.remove("cursor-label");
        void root.offsetWidth;
        window.setTimeout(() => root.classList.add("cursor-label"), 180);
      };

      dispose = mountMotionPanel({
        site: "me.isjia.page",
        tabs: [
          {
            id: "page", label: "Page",
            rows: [
              { key: "dur", label: "Duration", min: 100, max: 800, step: 10, def: 240, unit: "ms" },
              { key: "offset", label: "Offset", min: 0, max: 40, step: 1, def: 8, unit: "px" },
              { key: "stagger", label: "Stagger", min: 0, max: 120, step: 5, def: 30, unit: "ms" },
            ],
            tokens: (v, s) => ({
              "--m-page-dur": ms(v.dur, s), "--m-page-fade": ms((v.dur * 160) / 240, s), "--m-page-offset": px(v.offset),
              "--m-page-stagger": ms(v.stagger, s), "--m-page-lead": ms(20, s), "--m-page-leave": ms(120, s),
            }),
            curve: (v) => ({ ease, durMs: v.dur }),
            replay: replayRise,
          },
          {
            id: "tip", label: "Tooltip",
            rows: [
              { key: "dur", label: "Duration", min: 60, max: 600, step: 10, def: 140, unit: "ms" },
              { key: "offset", label: "Offset", min: 0, max: 24, step: 1, def: 4, unit: "px" },
              { key: "scale", label: "Start scale", min: 0.8, max: 1, step: 0.01, def: 0.97, unit: "" },
            ],
            tokens: (v, s) => ({
              "--m-tip-dur": ms(v.dur, s), "--m-tip-fade": ms((v.dur * 100) / 140, s), "--m-tip-offset": px(v.offset),
              "--m-tip-scale": String(v.scale), "--m-tip-leave": ms(140, s),
            }),
            curve: (v) => ({ ease, durMs: v.dur }),
            replay: replayTip,
          },
          {
            id: "pill", label: "Cursor pill",
            rows: [
              { key: "squash", label: "Squash", min: 0.5, max: 1, step: 0.01, def: 0.86, unit: "" },
              { key: "offset", label: "Offset", min: 0, max: 24, step: 1, def: 6, unit: "px" },
              {
                key: "y1", label: "Bounce", min: 1, max: 2.2, step: 0.01, def: 1.45, unit: "",
                show: (y1) => `+${((overshoot(cubicBezier(0.2, y1, 0.35, 1)).value - 1) * 100).toFixed(1)}%`,
              },
            ],
            tokens: (v, s) => ({
              "--m-pill-squash": String(v.squash), "--m-pill-offset": px(v.offset),
              "--m-pill-ease": `cubic-bezier(0.2, ${v.y1}, 0.35, 1)`, "--m-pill-dur": ms(360, s), "--m-pill-fade": ms(170, s),
            }),
            curve: (v) => ({ ease: cubicBezier(0.2, v.y1, 0.35, 1), durMs: 360 }),
            replay: replayPill,
          },
        ],
      });
    });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, []);
  return null;
}
