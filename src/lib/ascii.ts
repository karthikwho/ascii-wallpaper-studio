// Core ASCII engine — browser port of the Python converter (ascii_video.py).
// Sampling: source frame is drawn into a cols×rows canvas (browser does the
// area averaging), then each cell's colour + luminance drive glyph + colour.

export const CHARSETS: Record<string, string> = {
  long:
    "$B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,\"^`'. ",
  classic: "@%#*+=-:. ",
  letters: "MN#H$QOXZXYUJCLftruvcjxzvi' ",
  blocks: "█▓▒░·: ",
};

export type ColorMode = "truecolor" | "mono";

export interface AsciiSettings {
  /** character columns across the frame (density) */
  cols: number;
  charsetId: "long" | "classic" | "letters" | "blocks" | "custom";
  customChars: string;
  /** 1.0 = colour-exact; <1 lifts shadows, >1 crushes them */
  gamma: number;
  saturation: number;
  brightness: number;
  contrast: number;
  /** degrees, -180..180 */
  hueRotate: number;
  /** background cell fill = display colour × bgDim (0 = pure black) */
  bgDim: number;
  invert: boolean;
  colorMode: ColorMode;
  monoColor: string; // #rrggbb
  fontFamily: string;
  fontSizeMode: "auto" | "manual";
  fontSize: number; // manual px
  /** target output size "WxH" or "source" */
  resolution: string;
  exportFps: number;
}

export const DEFAULT_SETTINGS: AsciiSettings = {
  cols: 320,
  charsetId: "long",
  customChars: "$B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,\"^`'. ",
  gamma: 0.75,
  saturation: 1.0,
  brightness: 1.0,
  contrast: 1.0,
  hueRotate: 0,
  bgDim: 0.12,
  invert: false,
  colorMode: "truecolor",
  monoColor: "#ffffff",
  fontFamily: "'JetBrains Mono', monospace",
  fontSizeMode: "auto",
  fontSize: 16,
  resolution: "1920x1080",
  exportFps: 24,
};

export type Preset = { name: string; hint: string; patch: Partial<AsciiSettings> };

export const PRESETS: Preset[] = [
  {
    name: "REFERENCE",
    hint: "matches the clip: 320 cols, mild gamma",
    patch: {
      cols: 320, charsetId: "long", gamma: 0.75, saturation: 1.0,
      brightness: 1.0, contrast: 1.0, hueRotate: 0, bgDim: 0.12,
      invert: false, colorMode: "truecolor",
    },
  },
  {
    name: "COLOUR-EXACT",
    hint: "gamma 1.0 — colours untouched",
    patch: {
      gamma: 1.0, saturation: 1.0, brightness: 1.0, contrast: 1.0,
      hueRotate: 0, bgDim: 0.05, invert: false, colorMode: "truecolor",
    },
  },
  {
    name: "VIVID LIFT",
    hint: "old boosted look: bright shadows",
    patch: { gamma: 0.5, saturation: 1.12, brightness: 1.05, hueRotate: 0, bgDim: 0.18, colorMode: "truecolor" },
  },
  {
    name: "NEON POP",
    hint: "over-saturated cyberpunk",
    patch: { gamma: 0.65, saturation: 1.7, brightness: 1.02, contrast: 1.18, hueRotate: -18, bgDim: 0.08, colorMode: "truecolor" },
  },
  {
    name: "AMBER TERM",
    hint: "single-colour amber terminal",
    patch: { gamma: 0.85, saturation: 1.0, brightness: 1.0, contrast: 1.05, hueRotate: 0, bgDim: 0.04, colorMode: "mono", monoColor: "#ffb000" },
  },
  {
    name: "CYBER CYAN",
    hint: "single-colour cyan",
    patch: { gamma: 0.85, saturation: 1.0, brightness: 1.0, contrast: 1.05, hueRotate: 0, bgDim: 0.04, colorMode: "mono", monoColor: "#22d3ee" },
  },
  {
    name: "NOIR",
    hint: "grey, high contrast",
    patch: { gamma: 0.9, saturation: 0.0, brightness: 1.0, contrast: 1.3, hueRotate: 0, bgDim: 0.0, colorMode: "truecolor" },
  },
];

export function rampFor(s: AsciiSettings): string {
  const r = s.charsetId === "custom" ? s.customChars : CHARSETS[s.charsetId];
  return r && r.length >= 2 ? r : CHARSETS.long;
}

export interface Geometry {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  fontSize: number;
  canvasW: number;
  canvasH: number;
  /** source crop rect implementing cover-fit to the resolution aspect */
  crop: { sx: number; sy: number; sw: number; sh: number };
  aspect: number; // cropped aspect w/h
}

export function parseResolution(res: string): { w: number; h: number } | null {
  if (res === "source") return null;
  const m = res.match(/^(\d+)x(\d+)$/);
  return m ? { w: +m[1], h: +m[2] } : null;
}

const measureCtx = typeof document !== "undefined" ? document.createElement("canvas").getContext("2d") : null;

export function computeGeometry(
  srcW: number,
  srcH: number,
  s: AsciiSettings,
  forExport = false,
): Geometry {
  const res = parseResolution(s.resolution);
  const aspect = res ? res.w / res.h : srcW / srcH;

  // cover crop
  let sw = srcW, sh = srcH;
  if (srcW / srcH > aspect) sw = Math.round(srcH * aspect);
  else sh = Math.round(srcW / aspect);
  const crop = {
    sx: Math.round((srcW - sw) / 2),
    sy: Math.round((srcH - sh) / 2),
    sw,
    sh,
  };

  // font size: manual wins; auto fits canvas width to resolution width
  // (preview renders capped at 1600px wide for performance unless exporting)
  let fontSize = s.fontSize;
  if (s.fontSizeMode === "auto") {
    const targetW = res ? (forExport ? res.w : Math.min(res.w, 1600)) : s.cols * 6;
    fontSize = Math.max(8, Math.round(targetW / s.cols / 0.6));
  }

  let cellW = Math.max(1, Math.ceil(fontSize * 0.6));
  if (measureCtx) {
    measureCtx.font = `${fontSize}px ${s.fontFamily}`;
    cellW = Math.max(1, Math.ceil(measureCtx.measureText("MMMM").width / 4));
  }
  const cellH = Math.round(fontSize * 1.4);
  // aspect is w/h; rows need h/w (chars are taller than wide)
  const rows = Math.max(1, Math.round(s.cols * (1 / aspect) * (cellW / cellH)));
  return {
    cols: s.cols,
    rows,
    cellW,
    cellH,
    fontSize,
    canvasW: s.cols * cellW,
    canvasH: rows * cellH,
    crop,
    aspect,
  };
}

// ---------------------------------------------------------------------------
// Per-cell computation (pure — mirrors cells_to_grid in ascii_video.py)
// ---------------------------------------------------------------------------
export interface GridData {
  idx: Uint16Array;
  rgb: Uint8ClampedArray; // display colours, rows*cols*3
  ramp: string;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function hexToRgb(hex: string): [number, number, number] {
  const m = hex.replace("#", "");
  const n = parseInt(m.length === 3 ? m.split("").map((c) => c + c).join("") : m, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hueRotateRgb(r: number, g: number, b: number, deg: number): [number, number, number] {
  if (!deg) return [r, g, b];
  const a = (deg * Math.PI) / 180;
  const cosA = Math.cos(a);
  const sinA = Math.sin(a);
  // luminance-preserving hue rotation (YIQ-based, commonly used matrix)
  const m = [
    0.213 + cosA * 0.787 - sinA * 0.213, 0.715 - cosA * 0.715 - sinA * 0.715, 0.072 - cosA * 0.072 + sinA * 0.928,
    0.213 - cosA * 0.213 + sinA * 0.143, 0.715 + cosA * 0.285 + sinA * 0.140, 0.072 - cosA * 0.072 - sinA * 0.283,
    0.213 - cosA * 0.213 - sinA * 0.787, 0.715 - cosA * 0.715 + sinA * 0.715, 0.072 + cosA * 0.928 - sinA * 0.072,
  ];
  return [
    clamp01(r * m[0] + g * m[1] + b * m[2]),
    clamp01(r * m[3] + g * m[4] + b * m[5]),
    clamp01(r * m[6] + g * m[7] + b * m[8]),
  ];
}

export function computeGrid(
  pixels: Uint8ClampedArray,
  cols: number,
  rows: number,
  s: AsciiSettings,
): GridData {
  const ramp = rampFor(s);
  const n = ramp.length;
  const idx = new Uint16Array(cols * rows);
  const rgb = new Uint8ClampedArray(cols * rows * 3);
  const [mr, mg, mb] = hexToRgb(s.monoColor).map((v) => v / 255);
  const monoLum = Math.max(0.05, mr * 0.2126 + mg * 0.7152 + mb * 0.0722);

  for (let i = 0; i < cols * rows; i++) {
    let r = pixels[i * 4] / 255;
    let g = pixels[i * 4 + 1] / 255;
    let b = pixels[i * 4 + 2] / 255;

    let lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
    if (s.saturation !== 1) {
      r = clamp01(lum + (r - lum) * s.saturation);
      g = clamp01(lum + (g - lum) * s.saturation);
      b = clamp01(lum + (b - lum) * s.saturation);
      lum = r * 0.2126 + g * 0.7152 + b * 0.0722;
    }
    if (s.hueRotate) [r, g, b] = hueRotateRgb(r, g, b, s.hueRotate);

    let l = clamp01(lum * s.brightness);
    if (s.contrast !== 1) l = clamp01((l - 0.5) * s.contrast + 0.5);
    let dispLum = s.gamma === 1 ? l : Math.pow(l, s.gamma);
    if (s.invert) dispLum = 1 - dispLum;

    idx[i] = Math.min(n - 1, Math.max(0, Math.round((1 - dispLum) * (n - 1))));

    if (s.colorMode === "mono") {
      const k = (dispLum * 1.6) / monoLum;
      rgb[i * 3] = clamp01(mr * k) * 255;
      rgb[i * 3 + 1] = clamp01(mg * k) * 255;
      rgb[i * 3 + 2] = clamp01(mb * k) * 255;
    } else {
      const scale = lum > 1e-4 ? dispLum / Math.max(lum, 1e-4) : 0;
      rgb[i * 3] = clamp01(r * scale) * 255;
      rgb[i * 3 + 1] = clamp01(g * scale) * 255;
      rgb[i * 3 + 2] = clamp01(b * scale) * 255;
    }
  }
  return { idx, rgb, ramp };
}

// ---------------------------------------------------------------------------
// Drawing
// ---------------------------------------------------------------------------
const sampleCanvas = document.createElement("canvas");
const bgCanvas = document.createElement("canvas");
const bgCtx = bgCanvas.getContext("2d")!;

/** Sample any drawable (video/img/canvas) into a GridData at geometry size. */
export function sampleGrid(
  source: CanvasImageSource,
  geo: Geometry,
  s: AsciiSettings,
): GridData {
  sampleCanvas.width = geo.cols;
  sampleCanvas.height = geo.rows;
  const ctx = sampleCanvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, geo.cols, geo.rows);
  ctx.drawImage(
    source,
    geo.crop.sx, geo.crop.sy, geo.crop.sw, geo.crop.sh,
    0, 0, geo.cols, geo.rows,
  );
  const data = ctx.getImageData(0, 0, geo.cols, geo.rows).data;
  return computeGrid(data, geo.cols, geo.rows, s);
}

export function drawGrid(
  ctx: CanvasRenderingContext2D,
  grid: GridData,
  geo: Geometry,
  s: AsciiSettings,
) {
  const { cols, rows, cellW, cellH, fontSize, canvasW, canvasH } = geo;
  ctx.canvas.width = canvasW;
  ctx.canvas.height = canvasH;

  // background: 1px-per-cell image scaled up (one draw call)
  bgCanvas.width = cols;
  bgCanvas.height = rows;
  const bgImg = bgCtx.createImageData(cols, rows);
  const d = bgImg.data;
  const dim = s.bgDim;
  for (let i = 0; i < cols * rows; i++) {
    d[i * 4] = grid.rgb[i * 3] * dim;
    d[i * 4 + 1] = grid.rgb[i * 3 + 1] * dim;
    d[i * 4 + 2] = grid.rgb[i * 3 + 2] * dim;
    d[i * 4 + 3] = 255;
  }
  bgCtx.putImageData(bgImg, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bgCanvas, 0, 0, canvasW, canvasH);

  // glyphs
  ctx.font = `${fontSize}px ${s.fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const ramp = grid.ramp;
  const spaceIdx = ramp.indexOf(" ");
  let curStyle = "";
  for (let y = 0; y < rows; y++) {
    const cy = y * cellH + cellH / 2;
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const gi = grid.idx[i];
      if (gi === spaceIdx) continue;
      const ch = ramp[gi];
      if (!ch || ch === " ") continue;
      const style = `rgb(${grid.rgb[i * 3]},${grid.rgb[i * 3 + 1]},${grid.rgb[i * 3 + 2]})`;
      if (style !== curStyle) {
        ctx.fillStyle = style;
        curStyle = style;
      }
      ctx.fillText(ch, x * cellW + cellW / 2, cy);
    }
  }
}

export function gridToText(grid: GridData, cols: number, rows: number): string {
  const lines: string[] = [];
  for (let y = 0; y < rows; y++) {
    let line = "";
    for (let x = 0; x < cols; x++) line += grid.ramp[grid.idx[y * cols + x]];
    lines.push(line);
  }
  return lines.join("\n") + "\n";
}

export function gridToHtml(grid: GridData, cols: number, rows: number, title: string): string {
  const esc = (c: string) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c;
  const lines: string[] = [];
  for (let y = 0; y < rows; y++) {
    let html = "";
    let cur = "";
    let buf = "";
    for (let x = 0; x < cols; x++) {
      const i = y * cols + x;
      const col = `rgb(${grid.rgb[i * 3]},${grid.rgb[i * 3 + 1]},${grid.rgb[i * 3 + 2]})`;
      if (col !== cur) {
        if (buf) html += `<span style="color:${cur}">${buf}</span>`;
        cur = col;
        buf = "";
      }
      buf += esc(grid.ramp[grid.idx[i]]);
    }
    if (buf) html += `<span style="color:${cur}">${buf}</span>`;
    lines.push(html);
  }
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)} (ascii)</title>
<style>body{background:#000;margin:0;display:flex;justify-content:center;align-items:center;min-height:100vh}pre{font-family:monospace;font-size:11px;line-height:1.25}</style></head>
<body><pre>${lines.join("\n")}</pre></body></html>\n`;
}

// ---------------------------------------------------------------------------
// Export mime detection (MediaRecorder support varies by browser)
// ---------------------------------------------------------------------------
export function pickRecorderMime(): string | null {
  if (typeof MediaRecorder === "undefined") return null;
  const candidates = [
    "video/mp4;codecs=avc1.64001f",
    "video/mp4",
    "video/webm;codecs=vp9",
    "video/webm;codecs=vp8",
    "video/webm",
  ];
  return candidates.find((t) => MediaRecorder.isTypeSupported(t)) ?? null;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
