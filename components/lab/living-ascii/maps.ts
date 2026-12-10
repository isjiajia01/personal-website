// Everything the motion needs is read from the image itself:
//   R  ridge height   — heavily blurred luminance (the big hills)
//   G  clump height   — lightly blurred luminance (tufts that sway more)
//   BA strand direction, as a doubled-angle vector whose length is how
//      clearly the texture runs one way (structure tensor)
// The analysis runs on a copy MAP_WIDTH wide, so blur sizes mean the same
// thing for any input size and large photos don't stall the page.
import * as THREE from "three";

const MAP_WIDTH = 640;

export type Picture = HTMLImageElement | HTMLCanvasElement;

export type Maps = {
  tex: THREE.DataTexture;
  dominant: number;
  tint: number[];
};

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`could not load image: ${url}`));
    img.src = url;
  });
}

const sizeOf = (img: Picture) =>
  img instanceof HTMLImageElement ? { w: img.naturalWidth, h: img.naturalHeight } : { w: img.width, h: img.height };

// Cut the largest window of the given aspect out of the image, placed by focus (0–1 each way).
// Large photos are scaled down on the way: the frame never needs more than maxW pixels across.
export function cropTo(img: Picture, aspect: number, [fx, fy]: [number, number], maxW: number): HTMLCanvasElement {
  const { w: iw, h: ih } = sizeOf(img);
  let w = iw;
  let h = ih;
  if (w / h > aspect) w = Math.round(h * aspect);
  else h = Math.round(w / aspect);
  const scale = Math.min(1, maxW / w);
  const cv = document.createElement("canvas");
  cv.width = Math.max(2, Math.round(w * scale));
  cv.height = Math.max(2, Math.round(h * scale));
  const g = cv.getContext("2d");
  if (!g) throw new Error("2D canvas unavailable");
  g.imageSmoothingQuality = "high";
  g.drawImage(img, (iw - w) * fx, (ih - h) * fy, w, h, 0, 0, cv.width, cv.height);
  return cv;
}

function blur(src: Float32Array, w: number, h: number, sigma: number) {
  const r = Math.ceil(sigma * 3);
  const k = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp(-(i * i) / (2 * sigma * sigma));
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += src[y * w + Math.min(w - 1, Math.max(0, x + i))] * k[i + r];
      tmp[y * w + x] = s;
    }
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = -r; i <= r; i++) s += tmp[Math.min(h - 1, Math.max(0, y + i)) * w + x] * k[i + r];
      out[y * w + x] = s;
    }
  return out;
}

function normalise(a: Float32Array) {
  const sorted = Float32Array.from(a).sort();
  const lo = sorted[Math.floor(a.length * 0.01)];
  const hi = sorted[Math.floor(a.length * 0.99)];
  return a.map((v) => Math.min(1, Math.max(0, (v - lo) / Math.max(hi - lo, 1e-6))));
}

// Returns the map texture, the image's dominant strand direction (radians,
// y up, pointing rightward) which becomes the default wind, and its average
// linear colour scaled to a max channel of 1, which tints the gust sheen.
export function deriveMaps(img: HTMLCanvasElement): Maps {
  const w = MAP_WIDTH;
  const h = Math.max(2, Math.round((MAP_WIDTH * img.height) / img.width));
  const cv = document.createElement("canvas");
  cv.width = w;
  cv.height = h;
  const g = cv.getContext("2d", { willReadFrequently: true });
  if (!g) throw new Error("2D canvas unavailable");
  g.drawImage(img, 0, 0, w, h);
  const px = g.getImageData(0, 0, w, h).data;
  const L = new Float32Array(w * h);
  const tint = [0, 0, 0];
  // rows stored bottom-up to match GL texture coordinates
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      L[(h - 1 - y) * w + x] = (0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) / 255;
      for (let k = 0; k < 3; k++) tint[k] += (px[i + k] / 255) ** 2.2;
    }
  const tmax = Math.max(...tint, 1e-6);
  const ridge = normalise(blur(L, w, h, 14));
  const clump = normalise(blur(L, w, h, 3.5));
  const fine = blur(L, w, h, 1.0);
  const gxx = new Float32Array(w * h);
  const gyy = new Float32Array(w * h);
  const gxy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = (fine[i + 1] - fine[i - 1]) * 0.5;
      const gy = (fine[i + w] - fine[i - w]) * 0.5;
      gxx[i] = gx * gx;
      gyy[i] = gy * gy;
      gxy[i] = gx * gy;
    }
  const Jxx = blur(gxx, w, h, 4);
  const Jyy = blur(gyy, w, h, 4);
  const Jxy = blur(gxy, w, h, 4);
  const data = new Uint8Array(w * h * 4);
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < w * h; i++) {
    const tr = Jxx[i] + Jyy[i] + 1e-9;
    // strands run perpendicular to the luminance gradient: negate its doubled angle
    const vx = -(Jxx[i] - Jyy[i]) / tr;
    const vy = -(2 * Jxy[i]) / tr;
    sx += vx;
    sy += vy;
    data[i * 4] = ridge[i] * 255;
    data[i * 4 + 1] = clump[i] * 255;
    data[i * 4 + 2] = (0.5 + 0.5 * vx) * 255;
    data[i * 4 + 3] = (0.5 + 0.5 * vy) * 255;
  }
  const tex = new THREE.DataTexture(data, w, h, THREE.RGBAFormat);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  let dominant = 0.5 * Math.atan2(sy, sx); // in (-π/2, π/2]: already points rightward
  if (Math.abs(Math.cos(dominant)) < 0.2) dominant = Math.PI / 2; // near vertical: blow upward
  return { tex, dominant, tint: tint.map((v) => v / tmax) };
}
