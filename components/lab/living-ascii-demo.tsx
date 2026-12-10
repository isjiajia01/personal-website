"use client";

import { useEffect, useRef, useState } from "react";
import type { LabDemoProps } from "./demos";
import type { LivingAscii, Mode } from "./living-ascii/engine";

// living-ascii by Yusen (MIT, see living-ascii/LICENSE): a photo rebuilt as swaying strands
// on the GPU, then drawn as stroke glyphs that turn with the strand under them.
// three.js is loaded only when the demo mounts, so it stays out of the Lab index bundle.

const SAMPLE = "/lab/living-ascii/grass.jpg";

const MODES: { id: Mode; label: string }[] = [
  { id: "ascii", label: "ASCII" },
  { id: "flow", label: "Strands" },
];

export function LivingAsciiDemo({ paused, near }: LabDemoProps) {
  const isTile = paused !== undefined;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<LivingAscii | null>(null);
  const [mode, setMode] = useState<Mode>("ascii");
  const [playing, setPlaying] = useState(true);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [poster, setPoster] = useState(SAMPLE);
  const [dragging, setDragging] = useState(false);
  // Mount once the tile first comes near, then keep it: rebuilding costs a few hundred ms.
  const [hasShown, setHasShown] = useState(!isTile || !!near);
  if (near && !hasShown) setHasShown(true);

  const held = isTile ? !!paused : !playing;
  const heldRef = useRef(held);
  const modeRef = useRef(mode);

  useEffect(() => {
    if (!hasShown) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    (async () => {
      try {
        const [{ mountLivingAscii }, { loadImage }] = await Promise.all([
          import("./living-ascii/engine"),
          import("./living-ascii/maps"),
        ]);
        const image = await loadImage(SAMPLE);
        if (cancelled) return;
        const engine = mountLivingAscii(canvas, { image, mode: modeRef.current, held: heldRef.current, focus: [0.5, 0.42] });
        engineRef.current = engine;
        engine.ready.then(() => !cancelled && setReady(true));
      } catch (e) {
        console.warn("living-ascii:", e);
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      engineRef.current?.stop();
      engineRef.current = null;
    };
  }, [hasShown]);

  useEffect(() => {
    heldRef.current = held;
    engineRef.current?.hold(held);
  }, [held]);

  useEffect(() => {
    modeRef.current = mode;
    engineRef.current?.setMode(mode);
  }, [mode]);

  // Start held for people who prefer less motion; the play button still works.
  useEffect(() => {
    if (!isTile && matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(false);
  }, [isTile]);

  // Your own image stays in the browser: it is read from the file, never uploaded.
  async function loadFile(file: File | undefined) {
    if (!file || !file.type.startsWith("image/") || !engineRef.current) return;
    const url = URL.createObjectURL(file);
    try {
      const { loadImage } = await import("./living-ascii/maps");
      const image = await loadImage(url);
      engineRef.current?.setImage(image);
      setPoster((old) => {
        if (old !== SAMPLE) URL.revokeObjectURL(old);
        return url;
      });
    } catch {
      URL.revokeObjectURL(url);
    }
  }

  const pill = "rounded-full px-2.5 py-1 transition-colors";
  return (
    <div
      className={`relative w-full overflow-hidden bg-[#1d2614] ${isTile ? "h-full" : "aspect-[16/10] max-sm:aspect-[4/5]"}`}
      onDragOver={isTile ? undefined : (e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={isTile ? undefined : () => setDragging(false)}
      onDrop={isTile ? undefined : (e) => { e.preventDefault(); setDragging(false); loadFile(e.dataTransfer.files[0]); }}
    >
      {/* The photo stands in until the first frame is drawn, and if WebGL2 is not available. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={poster}
        alt=""
        aria-hidden="true"
        className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-700 ${ready && !failed ? "opacity-0" : "opacity-100"}`}
        style={{ objectPosition: "50% 42%" }}
      />
      {hasShown && !failed && (
        <canvas
          ref={canvasRef}
          role="img"
          aria-label="A photo of grass redrawn as ASCII strokes that sway in the wind"
          className={`absolute inset-0 block h-full w-full transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}
          // Crisp pixels keep the 5×7 glyphs legible when scaled up; the bare strands look better smoothed.
          style={{ imageRendering: mode === "ascii" || isTile ? "pixelated" : "auto" }}
        />
      )}
      {!isTile && failed && (
        <p className="absolute inset-x-0 bottom-3 text-center text-xs text-white/80">
          This one needs WebGL2 with float render targets.
        </p>
      )}
      {!isTile && dragging && (
        <div className="pointer-events-none absolute inset-3 grid place-items-center rounded-md border-2 border-dashed border-white/70 bg-black/30 text-sm text-white">
          Drop an image to bring it to life
        </div>
      )}
      {!isTile && !failed && (
        <div className="pointer-events-auto absolute bottom-3 right-3 z-10 flex items-center gap-1 rounded-full bg-black/45 p-1 text-xs text-white/90 backdrop-blur-sm">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              aria-pressed={mode === m.id}
              onClick={() => setMode(m.id)}
              className={`${pill} ${mode === m.id ? "bg-white/25 font-medium text-white" : "hover:bg-white/10"}`}
            >
              {m.label}
            </button>
          ))}
          <span aria-hidden="true" className="mx-0.5 h-4 w-px bg-white/25" />
          <button type="button" onClick={() => setPlaying((p) => !p)} className={`${pill} hover:bg-white/10`}>
            {playing ? "Pause" : "Play"}
          </button>
          <label className={`${pill} cursor-pointer hover:bg-white/10 focus-within:bg-white/10`}>
            Your image
            <input
              type="file"
              accept="image/*"
              className="sr-only"
              onChange={(e) => {
                loadFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      )}
    </div>
  );
}
