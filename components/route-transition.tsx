"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

// Departure (2j): the page's words (main + footer) fade out on the paper and move 8px away from
// the direction of travel (html[data-travel], from the order of the main nav: Home < Work < About)
// while the nav, the sheet and the contour map stay put; we navigate once they are gone, then clear
// the flag ~60ms after the new pathname commits so the CSS entrance (rise + stagger) plays from the
// same side. The leave time is the --m-page-leave token (globals.css).
const SETTLE_MS = 60;
const TRAVEL_MS = 1200; // drop html[data-travel] once the entrance is over, so later rises are vertical

const leaveMs = () => {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--m-page-leave").trim();
  const n = parseFloat(v);
  return Number.isFinite(n) ? (v.endsWith("ms") ? n : v.endsWith("s") ? n * 1000 : n) : 120;
};

/** +1 when the target sits after the current page in the main nav, -1 before it, 0 when unknown. */
const travel = (target: string): number => {
  const links = Array.from(document.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Main"] a[href]'));
  const idx = (path: string) => {
    let best = -1, len = -1;
    links.forEach((a, i) => {
      const p = norm(new URL(a.href, window.location.href).pathname);
      if ((path === p || path.startsWith(p + "/")) && p.length > len) { best = i; len = p.length; }
    });
    return best;
  };
  const from = idx(norm(window.location.pathname)), to = idx(norm(target));
  return from < 0 || to < 0 || from === to ? 0 : Math.sign(to - from);
};
let travelTimer: number | undefined;
const FAILSAFE_MS = 3000; // after navigate(): never leave the page faded longer than this

const norm = (p: string) => (p.length > 1 ? p.replace(/\/+$/, "") : p);
const LOCALE_RE = /^\/(en|zh)(?=\/|$)/;

interface Run {
  href: string;
  startPath: string;
  navigated: boolean;
  navTimer?: number;
  settleTimer?: number;
  failTimer?: number;
}

export function RouteTransition({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const [leaving, setLeaving] = useState(false);
  const run = useRef<Run | null>(null);
  const routerRef = useRef(router);
  routerRef.current = router;

  const clearTimers = (r: Run) => {
    window.clearTimeout(r.navTimer);
    window.clearTimeout(r.settleTimer);
    window.clearTimeout(r.failTimer);
  };

  const finish = useCallback((focusMain: boolean) => {
    const r = run.current;
    if (!r) return;
    clearTimers(r);
    run.current = null;
    setLeaving(false);
    if (focusMain) document.getElementById("main")?.focus({ preventScroll: true });
  }, []);

  const navigate = useCallback((r: Run) => {
    if (r.navigated) return;
    r.navigated = true;
    window.clearTimeout(r.navTimer);
    r.failTimer = window.setTimeout(() => finish(true), FAILSAFE_MS);
    routerRef.current.push(r.href);
  }, [finish]);

  // Pathname committed: schedule the fade-in. Never touches the navigate timer.
  useEffect(() => {
    const r = run.current;
    if (!r || !r.navigated || norm(pathname) === norm(r.startPath)) return;
    if (r.settleTimer) return;
    r.settleTimer = window.setTimeout(() => finish(true), SETTLE_MS);
  }, [pathname, finish]);

  // Reduced motion toggled mid-flight: navigate now, drop the fade, no delay.
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => {
      const r = run.current;
      if (!mq.matches || !r) return;
      navigate(r);
      finish(false);
    };
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [navigate, finish]);

  // Unmount (e.g. cross-root navigation): drop timers without touching state.
  useEffect(
    () => () => {
      const r = run.current;
      if (r) clearTimers(r);
      run.current = null;
    },
    [],
  );

  const onClickCapture = (e: React.MouseEvent<HTMLElement>) => {
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey
    )
      return;
    const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
    if (!a || !e.currentTarget.contains(a)) return;
    if (a.hasAttribute("download") || (a.target && a.target !== "_self")) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let url: URL;
    try {
      url = new URL(a.href, window.location.href);
    } catch {
      return;
    }
    if (url.origin !== window.location.origin) return;
    // Only portfolio pages: product/legal routes keep native navigation.
    if (!LOCALE_RE.test(norm(url.pathname)) && !/^\/notes(\/|$)/.test(norm(url.pathname))) return;
    // Same page or hash-only jump: native.
    if (norm(url.pathname) === norm(window.location.pathname)) return;

    e.preventDefault();
    if (run.current) return; // pending guard: swallow rapid repeat clicks

    const r: Run = {
      href: url.pathname + url.search + url.hash,
      startPath: window.location.pathname,
      navigated: false,
    };
    run.current = r;
    const dir = travel(url.pathname);
    window.clearTimeout(travelTimer);
    if (dir) document.documentElement.dataset.travel = dir > 0 ? "next" : "prev";
    else delete document.documentElement.dataset.travel;
    travelTimer = window.setTimeout(() => { delete document.documentElement.dataset.travel; }, TRAVEL_MS);
    setLeaving(true);
    r.navTimer = window.setTimeout(() => navigate(r), leaveMs());
  };

  return (
    <div className={className} data-leaving={leaving ? "" : undefined} onClickCapture={onClickCapture}>
      {children}
    </div>
  );
}
