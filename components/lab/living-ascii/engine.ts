// Runs living-ascii live on a canvas of any size: the image is cropped to the canvas's shape,
// rebuilt as strands and drawn as ASCII (or as the strands alone) in a seamless 12 s loop.
// This replaces the original's main.js, which rendered a fixed frame for video export.
//
// The frame renders at one canvas pixel per CSS pixel. The glyphs are 5×7 pixel bitmaps: at
// device resolution on a retina screen they would be too small to read as characters, so the
// canvas is scaled up with crisp pixels instead.
import * as THREE from "three";
import { buildField, type Field } from "./field";
import { cropTo, deriveMaps, type Picture } from "./maps";
import { makePost, type Mode } from "./post";

export type { Mode } from "./post";

const LOOP = 12; // seconds; every moving term repeats a whole number of times per loop
const LIGHT = (130 * Math.PI) / 180; // where the light in the sample comes from (upper left)
const MAX_PX = 1080 * 1772; // the frame the original was tuned on; larger frames are scaled down

export type LivingAscii = {
  ready: Promise<void>;
  setMode(mode: Mode): void;
  setImage(image: Picture): void;
  hold(held: boolean): void;
  stop(): void;
};

export type MountOptions = {
  image: Picture;
  mode?: Mode;
  held?: boolean;
  focus?: [number, number];
};

export function mountLivingAscii(canvas: HTMLCanvasElement, opts: MountOptions): LivingAscii {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
  // The scene and the direction pass render to half-float targets (the direction pass stores
  // signed vectors), so a GPU that cannot render to float colour cannot run the effect.
  if (!renderer.extensions.has("EXT_color_buffer_float") && !renderer.extensions.has("EXT_color_buffer_half_float")) {
    renderer.dispose();
    throw new Error("float render targets unavailable");
  }
  renderer.setPixelRatio(1);

  let image = opts.image;
  let mode: Mode = opts.mode ?? "ascii";
  let held = opts.held ?? false;
  const focus = opts.focus ?? [0.5, 0.5];
  let built: { W: number; H: number; field: Field; post: ReturnType<typeof makePost> } | null = null;
  let elapsed = 0;
  let last: number | null = null;
  let frame = 0;
  let raf = 0;
  let visible = true;
  let stopped = false;
  let resolveReady: () => void = () => undefined;
  const ready = new Promise<void>((r) => (resolveReady = r));

  const even = (v: number) => Math.max(2, Math.round(v / 2) * 2); // the grid and strands like even sizes
  function frameSize() {
    const r = canvas.getBoundingClientRect();
    const scale = Math.min(1, Math.sqrt(MAX_PX / Math.max(1, r.width * r.height)));
    return { W: even(r.width * scale), H: even(r.height * scale), empty: r.width < 8 || r.height < 8 };
  }

  function dispose() {
    built?.post.dispose();
    built?.field.dispose();
    built = null;
  }

  function build() {
    const { W, H, empty } = frameSize();
    if (empty || (built && built.W === W && built.H === H)) return;
    dispose();
    const cropped = cropTo(image, W / H, focus, W);
    const maps = deriveMaps(cropped);
    renderer.setSize(W, H, false);
    // the wind follows the texture's own direction, as in the original's wind=auto
    const field = buildField(renderer, { image: cropped, maps, width: W, height: H, wind: maps.dominant, light: LIGHT, amp: 1, density: 1 });
    built = { W, H, field, post: makePost(renderer, W, H, field) };
  }

  function draw() {
    if (!built) return;
    built.field.update((elapsed / LOOP) % 1);
    built.post.renderScene(frame++);
    built.post.output(mode);
    resolveReady();
  }

  function tick(now: number) {
    raf = 0;
    if (stopped) return;
    // a long gap (hidden tab, held tile) does not jump the loop forward
    if (!held && last !== null) elapsed += Math.min(0.1, (now - last) / 1000);
    last = now;
    draw();
    if (!held && visible) raf = requestAnimationFrame(tick);
  }

  // Draws at least one frame, and keeps going unless held or off screen.
  function schedule() {
    if (raf || stopped) return;
    last = null;
    raf = requestAnimationFrame(tick);
  }

  let resizeTimer = 0;
  const ro = new ResizeObserver(() => {
    clearTimeout(resizeTimer);
    // the first size builds at once; later ones wait for the resize to settle
    const run = () => {
      build();
      schedule();
    };
    if (built) resizeTimer = window.setTimeout(run, 180);
    else run();
  });
  ro.observe(canvas);

  const io = new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    if (visible) schedule();
  });
  io.observe(canvas);

  return {
    ready,
    setMode(m) {
      mode = m;
      schedule();
    },
    setImage(next) {
      image = next;
      dispose();
      build();
      schedule();
    },
    hold(h) {
      held = h;
      schedule();
    },
    stop() {
      stopped = true;
      cancelAnimationFrame(raf);
      clearTimeout(resizeTimer);
      ro.disconnect();
      io.disconnect();
      dispose();
      renderer.dispose();
      // free the context now: browsers cap live WebGL contexts per page
      renderer.forceContextLoss();
    },
  };
}
