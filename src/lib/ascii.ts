// Core ASCII/art engine — browser port + expansion of the Python converter.
// Sampling: source frame is drawn into a small canvas (browser does the area
// averaging), then each cell drives a glyph/dot/block in the chosen style.

export const CHARSETS: Record<string, string> = {
  long:
    "$B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,\"^`'. ",
  classic: "@%#*+=-:. ",
  letters: "MN#H$QOXZXYUJCLftruvcjxzvi' ",
  blocks: "█▓▒░·: ",
  katakana: "ﾊﾐﾋｰｳｼﾅﾓﾆｻﾜﾂｵﾘｱﾎﾃﾏｹﾒｴｶｷﾑﾕﾗｾﾈｽﾀﾇﾇﾇﾇﾇﾇﾇﾇﾇﾇﾇﾇﾇ ",
};

export type ColorMode = "truecolor" | "mono";
export type StyleId = "glyphs" | "braille" | "blocks" | "halftone" | "mosaic" | "edge";
export type BgMode = "dim" | "black" | "custom";

export interface StyleMeta {
  id: StyleId;
  name: string;
  desc: string;
  icon: string;
  /** slider label for styleAmount (null = slider hidden) */
  amountLabel: string | null;
  textExport: boolean;
}

export const STYLES: StyleMeta[] = [
  { id: "glyphs", name: "ASCII Glyphs", desc: "the classic coloured-characters look", icon: "$%#", amountLabel: null, textExport: true },
  { id: "braille", name: "Braille Dots", desc: "8 sub-pixels per character — insane detail", icon: "⠿⡿", amountLabel: "Dot threshold", textExport: true },
  { id: "blocks", name: "Half-Blocks", desc: "truecolour ▀▄ blocks, photo-like", icon: "▀▄", amountLabel: null, textExport: false },
  { id: "halftone", name: "Halftone Dots", desc: "print-style dots sized by brightness", icon: "●●●", amountLabel: "Dot size", textExport: false },
  { id: "mosaic", name: "Pixel Mosaic", desc: "chunky colour cells, pure pixel art", icon: "▦", amountLabel: null, textExport: false },
  { id: "edge", name: "Edge Sketch", desc: "line-art from detected edges", icon: "╱│─", amountLabel: "Edge sensitivity", textExport: true },
];

export interface AsciiSettings {
  cols: number;
  styleId: StyleId;
  /** generic per-style amount: braille threshold / halftone size / edge sensitivity */
  styleAmount: number;
  /** 0 = off, else colour levels 2..8 */
  posterize: number;
  /** 0..1 glitch slice intensity */
  glitch: number;
  bgMode: BgMode;
  bgColor: string;
  charsetId: "long" | "classic" | "letters" | "blocks" | "katakana" | "custom";
  customChars: string;
  gamma: number;
  saturation: number;
  brightness: number;
  contrast: number;
  hueRotate: number;
  bgDim: number;
  invert: boolean;
  colorMode: ColorMode;
  monoColor: string;
  fontFamily: string;
  fontSizeMode: "auto" | "manual";
  fontSize: number;
  resolution: string;
  exportFps: number;
}

export const DEFAULT_SETTINGS: AsciiSettings = {
  cols: 320,
  styleId: "glyphs",
  styleAmount: 0.5,
  posterize: 0,
  glitch: 0,
  bgMode: "dim",
  bgColor: "#000000",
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

const base = {
  saturation: 1.0, brightness: 1.0, contrast: 1.0, hueRotate: 0,
  invert: false, colorMode: "truecolor" as const, posterize: 0, glitch: 0,
  bgMode: "dim" as const, styleAmount: 0.5,
};

export const PRESETS: Preset[] = [
  {
    name: "Reference ASCII",
    hint: "the clip look: glyphs, 320 cols",
    patch: { ...base, styleId: "glyphs", cols: 320, charsetId: "long", gamma: 0.75, bgDim: 0.12 },
  },
  {
    name: "Braille Detail",
    hint: "8 dots per char — maximum detail",
    patch: { ...base, styleId: "braille", cols: 200, gamma: 0.8, bgDim: 0.1, styleAmount: 0.5 },
  },
  {
    name: "Half-Block Colour",
    hint: "photo-true ▀▄ colour blocks",
    patch: { ...base, styleId: "blocks", cols: 180, gamma: 0.9, bgDim: 0 },
  },
  {
    name: "Halftone Poster",
    hint: "B/W print dots, posterized",
    patch: { ...base, styleId: "halftone", cols: 200, gamma: 0.85, saturation: 0, contrast: 1.2, posterize: 3, bgMode: "custom", bgColor: "#050505", styleAmount: 0.65 },
  },
  {
    name: "Pixel Mosaic",
    hint: "chunky retro pixel art",
    patch: { ...base, styleId: "mosaic", cols: 110, gamma: 0.9, posterize: 6, saturation: 1.15 },
  },
  {
    name: "Blueprint Sketch",
    hint: "white line-art on black",
    patch: { ...base, styleId: "edge", cols: 240, gamma: 0.8, colorMode: "mono", monoColor: "#ffffff", bgMode: "custom", bgColor: "#050505", styleAmount: 0.55 },
  },
  {
    name: "Neon Glitch",
    hint: "over-saturated + sliced glitch",
    patch: { ...base, styleId: "glyphs", cols: 260, charsetId: "long", gamma: 0.65, saturation: 1.7, contrast: 1.18, hueRotate: -18, bgDim: 0.08, glitch: 0.7 },
  },
  {
    name: "Katakana Rain",
    hint: "matrix-style kana glyphs",
    patch: { ...base, styleId: "glyphs", cols: 220, charsetId: "katakana", gamma: 0.7, saturation: 1.3, bgDim: 0.1 },
  },
  {
    name: "Colour-exact",
    hint: "gamma 1.0 — colours untouched",
    patch: { ...base, styleId: "glyphs", gamma: 1.0, bgDim: 0.05 },
  },
  {
    name: "Vivid Lift",
    hint: "boosted bright shadows",
    patch: { ...base, styleId: "glyphs", gamma: 0.5, saturation: 1.12, brightness: 1.05, bgDim: 0.18 },
  },
  {
    name: "Mono White",
    hint: "single-colour white glyphs",
    patch: { ...base, styleId: "glyphs", gamma: 0.85, contrast: 1.05, bgDim: 0.04, colorMode: "mono", monoColor: "#ffffff" },
  },
  {
    name: "Noir Poster",
    hint: "grey halftone, 2-tone",
    patch: { ...base, styleId: "halftone", cols: 180, gamma: 0.9, saturation: 0, contrast: 1.35, posterize: 2, bgMode: "black", styleAmount: 0.8 },
  },
];

export function rampFor(s: AsciiSettings): string {
  const r = s.charsetId === "custom" ? s.customChars : CHARSETS[s.charsetId];
  return r && r.length >= 2 ? r : CHARSETS.long;
}

export function styleMeta(id: StyleId): StyleMeta {
  return STYLES.find((s) => s.id === id) ?? STYLES[0];
}

export function makeRandomPatch(): Partial<AsciiSettings> {
  const pick = <T,>(arr: readonly T[]): T => arr[Math.floor(Math.random() * arr.length)];
  const styleId = pick(STYLES.map((s) => s.id) as StyleId[]);
  const mono = Math.random() < 0.3;
  return {
    styleId,
    cols: pick([110, 160, 200, 240, 320, 400] as const),
    charsetId: pick(["long", "classic", "letters", "katakana"] as const),
    gamma: 0.45 + Math.random() * 0.7,
    saturation: Math.random() < 0.15 ? 0 : 0.7 + Math.random() * 1.3,
    brightness: 0.9 + Math.random() * 0.25,
    contrast: 0.9 + Math.random() * 0.45,
    hueRotate: Math.random() < 0.4 ? Math.round(Math.random() * 360 - 180) : 0,
    invert: Math.random() < 0.12,
    colorMode: mono ? "mono" : "truecolor",
    monoColor: pick(["#ffffff", "#ffb000", "#22d3ee", "#f472b6", "#a3e635", "#818cf8"] as const),
    posterize: Math.random() < 0.35 ? pick([2, 3, 4, 6, 8] as const) : 0,
    glitch: Math.random() < 0.3 ? Math.random() * 0.9 : 0,
    styleAmount: 0.25 + Math.random() * 0.65,
    bgMode: pick(["dim", "black", "custom"] as const),
    bgColor: pick(["#000000", "#050505", "#0a0a12", "#ffffff"] as const),
    bgDim: Math.random() * 0.25,
  };
}

export interface Geometry {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  fontSize: number;
  canvasW: number;
  canvasH: number;
  sampleCols: number;
  sampleRows: number;
  crop: { sx: number; sy: number; sw: number; sh: number };
  aspect: number;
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

  let sw = srcW, sh = srcH;
  if (srcW / srcH > aspect) sw = Math.round(srcH * aspect);
  else sh = Math.round(srcW / aspect);
  const crop = {
    sx: Math.round((srcW - sw) / 2),
    sy: Math.round((srcH - sh) / 2),
    sw,
    sh,
  };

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
  const rows = Math.max(1, Math.round(s.cols * (1 / aspect) * (cellW / cellH)));

  let sampleCols = s.cols;
  let sampleRows = rows;
  if (s.styleId === "braille") {
    sampleCols = s.cols * 2;
    sampleRows = rows * 4;
  } else if (s.styleId === "blocks") {
    sampleRows = rows * 2;
  }

  return {
    cols: s.cols,
    rows,
    cellW,
    cellH,
    fontSize,
    canvasW: s.cols * cellW,
    canvasH: rows * cellH,
    sampleCols,
    sampleRows,
    crop,
    aspect,
  };
}

// ---------------------------------------------------------------------------
// Per-cell colour computation
// ---------------------------------------------------------------------------
export interface GridData {
  idx: Uint16Array;
  rgb: Uint8ClampedArray;
  ramp: string;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function hexToRgb255(hex: string): [number, number, number] {
  const m = hex.replace("#", "");
  const n = parseInt(m.length === 3 ? m.split("").map((c) => c + c).join("") : m, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function hueRotateRgb(r: number, g: number, b: number, deg: number): [number, number, number] {
  if (!deg) return [r, g, b];
  const a = (deg * Math.PI) / 180;
  const cosA = Math.cos(a);
  const sinA = Math.sin(a);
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

interface MonoInfo { mr: number; mg: number; mb: number; monoLum: number }
function monoInfo(s: AsciiSettings): MonoInfo {
  const [mr, mg, mb] = hexToRgb255(s.monoColor).map((v) => v / 255);
  return { mr, mg, mb, monoLum: Math.max(0.05, mr * 0.2126 + mg * 0.7152 + mb * 0.0722) };
}

/** One source pixel (0..255) -> [displayLum, R, G, B] (0..255). */
function dispCell(
  pr: number, pg: number, pb: number,
  s: AsciiSettings, mono: MonoInfo,
): [number, number, number, number] {
  let r = pr / 255, g = pg / 255, b = pb / 255;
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

  let R: number, G: number, B: number;
  if (s.colorMode === "mono") {
    const k = (dispLum * 1.6) / mono.monoLum;
    R = clamp01(mono.mr * k); G = clamp01(mono.mg * k); B = clamp01(mono.mb * k);
  } else {
    const scale = lum > 1e-4 ? dispLum / Math.max(lum, 1e-4) : 0;
    R = clamp01(r * scale); G = clamp01(g * scale); B = clamp01(b * scale);
  }
  if (s.posterize >= 2) {
    const lv = s.posterize - 1;
    R = Math.round(R * lv) / lv;
    G = Math.round(G * lv) / lv;
    B = Math.round(B * lv) / lv;
  }
  return [dispLum, R * 255, G * 255, B * 255];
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
  const mono = monoInfo(s);
  for (let i = 0; i < cols * rows; i++) {
    const [dispLum, R, G, B] = dispCell(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2], s, mono);
    idx[i] = Math.min(n - 1, Math.max(0, Math.round((1 - dispLum) * (n - 1))));
    rgb[i * 3] = R; rgb[i * 3 + 1] = G; rgb[i * 3 + 2] = B;
  }
  return { idx, rgb, ramp };
}

// ---------------------------------------------------------------------------
// Sampling + background fills
// ---------------------------------------------------------------------------
const sampleCanvas = document.createElement("canvas");
const bgCanvas = document.createElement("canvas");
const bgCtx = bgCanvas.getContext("2d")!;
const glitchCanvas = document.createElement("canvas");

function samplePixels(
  source: CanvasImageSource,
  geo: Geometry,
  sampleCols: number,
  sampleRows: number,
): Uint8ClampedArray {
  sampleCanvas.width = sampleCols;
  sampleCanvas.height = sampleRows;
  const ctx = sampleCanvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, sampleCols, sampleRows);
  ctx.drawImage(
    source,
    geo.crop.sx, geo.crop.sy, geo.crop.sw, geo.crop.sh,
    0, 0, sampleCols, sampleRows,
  );
  return ctx.getImageData(0, 0, sampleCols, sampleRows).data;
}

/** Sample into the glyph grid (cols×rows) — used for TXT/HTML export. */
export function sampleGrid(
  source: CanvasImageSource,
  geo: Geometry,
  s: AsciiSettings,
): GridData {
  const data = samplePixels(source, geo, geo.cols, geo.rows);
  return computeGrid(data, geo.cols, geo.rows, s);
}

function fillBackground(
  ctx: CanvasRenderingContext2D,
  geo: Geometry,
  cellRgb: Uint8ClampedArray,
  cols: number,
  rows: number,
  s: AsciiSettings,
) {
  const { canvasW, canvasH } = geo;
  if (s.bgMode === "black") {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvasW, canvasH);
    return;
  }
  if (s.bgMode === "custom") {
    ctx.fillStyle = s.bgColor;
    ctx.fillRect(0, 0, canvasW, canvasH);
    return;
  }
  // dim: 1px-per-cell image scaled up
  bgCanvas.width = cols;
  bgCanvas.height = rows;
  const bgImg = bgCtx.createImageData(cols, rows);
  const d = bgImg.data;
  const dim = s.bgDim;
  for (let i = 0; i < cols * rows; i++) {
    d[i * 4] = cellRgb[i * 3] * dim;
    d[i * 4 + 1] = cellRgb[i * 3 + 1] * dim;
    d[i * 4 + 2] = cellRgb[i * 3 + 2] * dim;
    d[i * 4 + 3] = 255;
  }
  bgCtx.putImageData(bgImg, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bgCanvas, 0, 0, canvasW, canvasH);
}

// ---------------------------------------------------------------------------
// Style: glyphs (classic)
// ---------------------------------------------------------------------------
export function drawGrid(
  ctx: CanvasRenderingContext2D,
  grid: GridData,
  geo: Geometry,
  s: AsciiSettings,
) {
  const { cols, rows, cellW, cellH, fontSize, canvasW, canvasH } = geo;
  ctx.canvas.width = canvasW;
  ctx.canvas.height = canvasH;
  fillBackground(ctx, geo, grid.rgb, cols, rows, s);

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

// ---------------------------------------------------------------------------
// Style: braille dots (2×4 sub-pixels per character)
// ---------------------------------------------------------------------------
const BRAILLE_BITS = [1, 8, 2, 16, 4, 32, 64, 128]; // indexed [dy*2+dx] for dy 0..3

function computeBraille(
  pixels: Uint8ClampedArray,
  geo: Geometry,
  s: AsciiSettings,
): { text: string; colors: Uint8ClampedArray } {
  const mono = monoInfo(s);
  // amount 0 = only brightest areas dot, 0.5 = midtones in, 1 = everything
  const threshold = clamp01((1 - s.styleAmount) * 0.7);
  const lines: string[] = [];
  const colors = new Uint8ClampedArray(geo.cols * geo.rows * 3);
  for (let y = 0; y < geo.rows; y++) {
    let line = "";
    for (let x = 0; x < geo.cols; x++) {
      let bits = 0;
      let sr = 0, sg = 0, sb = 0;
      for (let dy = 0; dy < 4; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const si = ((y * 4 + dy) * geo.sampleCols + (x * 2 + dx)) * 4;
          const [lum, R, G, B] = dispCell(pixels[si], pixels[si + 1], pixels[si + 2], s, mono);
          if (lum > threshold) bits |= BRAILLE_BITS[dy * 2 + dx];
          sr += R; sg += G; sb += B;
        }
      }
      line += String.fromCodePoint(0x2800 + bits);
      const ci = (y * geo.cols + x) * 3;
      colors[ci] = sr / 8; colors[ci + 1] = sg / 8; colors[ci + 2] = sb / 8;
    }
    lines.push(line);
  }
  return { text: lines.join("\n") + "\n", colors };
}

function drawBraille(
  ctx: CanvasRenderingContext2D,
  text: string,
  colors: Uint8ClampedArray,
  geo: Geometry,
  s: AsciiSettings,
) {
  const { cols, rows, cellW, cellH, fontSize } = geo;
  ctx.canvas.width = geo.canvasW;
  ctx.canvas.height = geo.canvasH;
  fillBackground(ctx, geo, colors, cols, rows, s);
  ctx.font = `${fontSize}px ${s.fontFamily}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const lines = text.trimEnd().split("\n");
  let curStyle = "";
  for (let y = 0; y < rows; y++) {
    const line = lines[y] ?? "";
    for (let x = 0; x < cols; x++) {
      const ch = line[x];
      if (!ch || ch === "⠀") continue;
      const i = (y * cols + x) * 3;
      const style = `rgb(${colors[i]},${colors[i + 1]},${colors[i + 2]})`;
      if (style !== curStyle) { ctx.fillStyle = style; curStyle = style; }
      ctx.fillText(ch, x * cellW + cellW / 2, y * cellH + cellH / 2);
    }
  }
}

// ---------------------------------------------------------------------------
// Style: half-blocks (sampled cols × rows*2, drawn as filled halves)
// ---------------------------------------------------------------------------
function computeBlocks(
  pixels: Uint8ClampedArray,
  geo: Geometry,
  s: AsciiSettings,
): { sub: Uint8ClampedArray; avg: Uint8ClampedArray } {
  const mono = monoInfo(s);
  const sub = new Uint8ClampedArray(geo.cols * geo.sampleRows * 3);
  const avg = new Uint8ClampedArray(geo.cols * geo.rows * 3);
  for (let i = 0; i < geo.cols * geo.sampleRows; i++) {
    const [, R, G, B] = dispCell(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2], s, mono);
    sub[i * 3] = R; sub[i * 3 + 1] = G; sub[i * 3 + 2] = B;
  }
  for (let y = 0; y < geo.rows; y++) {
    for (let x = 0; x < geo.cols; x++) {
      const a = ((y * 2) * geo.cols + x) * 3;
      const b = ((y * 2 + 1) * geo.cols + x) * 3;
      const o = (y * geo.cols + x) * 3;
      avg[o] = (sub[a] + sub[b]) / 2;
      avg[o + 1] = (sub[a + 1] + sub[b + 1]) / 2;
      avg[o + 2] = (sub[a + 2] + sub[b + 2]) / 2;
    }
  }
  return { sub, avg };
}

function drawBlocks(
  ctx: CanvasRenderingContext2D,
  sub: Uint8ClampedArray,
  geo: Geometry,
  s: AsciiSettings,
) {
  ctx.canvas.width = geo.canvasW;
  ctx.canvas.height = geo.canvasH;
  ctx.fillStyle = s.bgMode === "custom" ? s.bgColor : "#000";
  ctx.fillRect(0, 0, geo.canvasW, geo.canvasH);
  const halfH = geo.cellH / 2;
  let curStyle = "";
  for (let y = 0; y < geo.sampleRows; y++) {
    for (let x = 0; x < geo.cols; x++) {
      const i = (y * geo.cols + x) * 3;
      const style = `rgb(${sub[i]},${sub[i + 1]},${sub[i + 2]})`;
      if (style !== curStyle) { ctx.fillStyle = style; curStyle = style; }
      ctx.fillRect(x * geo.cellW, y * halfH, geo.cellW + 1, halfH + 1);
    }
  }
}

// ---------------------------------------------------------------------------
// Style: halftone dots
// ---------------------------------------------------------------------------
function drawHalftone(
  ctx: CanvasRenderingContext2D,
  grid: GridData,
  geo: Geometry,
  s: AsciiSettings,
) {
  const { cols, rows, cellW, cellH } = geo;
  ctx.canvas.width = geo.canvasW;
  ctx.canvas.height = geo.canvasH;
  fillBackground(ctx, geo, grid.rgb, cols, rows, s);
  const scale = 0.4 + s.styleAmount * 1.1;
  let curStyle = "";
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const i = (y * cols + x) * 3;
      const lum = (grid.rgb[i] * 0.2126 + grid.rgb[i + 1] * 0.7152 + grid.rgb[i + 2] * 0.0722) / 255;
      const f = lum * scale;
      if (f < 0.04) continue;
      const style = `rgb(${grid.rgb[i]},${grid.rgb[i + 1]},${grid.rgb[i + 2]})`;
      if (style !== curStyle) { ctx.fillStyle = style; curStyle = style; }
      ctx.beginPath();
      const rad = Math.max(0.4, cellW * 0.75 * f);
      ctx.arc(x * cellW + cellW / 2, y * cellH + cellH / 2, rad, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// ---------------------------------------------------------------------------
// Style: pixel mosaic (cells as solid pixels)
// ---------------------------------------------------------------------------
function drawMosaic(
  ctx: CanvasRenderingContext2D,
  grid: GridData,
  geo: Geometry,
  _s: AsciiSettings,
) {
  ctx.canvas.width = geo.canvasW;
  ctx.canvas.height = geo.canvasH;
  bgCanvas.width = geo.cols;
  bgCanvas.height = geo.rows;
  const img = bgCtx.createImageData(geo.cols, geo.rows);
  const d = img.data;
  for (let i = 0; i < geo.cols * geo.rows; i++) {
    d[i * 4] = grid.rgb[i * 3];
    d[i * 4 + 1] = grid.rgb[i * 3 + 1];
    d[i * 4 + 2] = grid.rgb[i * 3 + 2];
    d[i * 4 + 3] = 255;
  }
  bgCtx.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bgCanvas, 0, 0, geo.canvasW, geo.canvasH);
}

// ---------------------------------------------------------------------------
// Style: edge sketch
// ---------------------------------------------------------------------------
function computeEdge(
  pixels: Uint8ClampedArray,
  geo: Geometry,
  s: AsciiSettings,
): GridData {
  const { cols, rows } = geo;
  const mono = monoInfo(s);
  const lumArr = new Float32Array(cols * rows);
  const rgb = new Uint8ClampedArray(cols * rows * 3);
  for (let i = 0; i < cols * rows; i++) {
    const [lum, R, G, B] = dispCell(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2], s, mono);
    lumArr[i] = lum;
    rgb[i * 3] = R; rgb[i * 3 + 1] = G; rgb[i * 3 + 2] = B;
  }
  const ramp = "│─╱╲ ";
  const idx = new Uint16Array(cols * rows);
  const threshold = 0.22 - s.styleAmount * 0.2;
  const L = (x: number, y: number) =>
    lumArr[Math.min(rows - 1, Math.max(0, y)) * cols + Math.min(cols - 1, Math.max(0, x))];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const gx = L(x + 1, y) - L(x - 1, y);
      const gy = L(x, y + 1) - L(x, y - 1);
      const mag = Math.hypot(gx, gy);
      const i = y * cols + x;
      if (mag < threshold) {
        idx[i] = 4;
      } else if (Math.abs(gx) > Math.abs(gy) * 1.8) {
        idx[i] = 0; // vertical edge -> │
      } else if (Math.abs(gy) > Math.abs(gx) * 1.8) {
        idx[i] = 1; // horizontal edge -> ─
      } else {
        idx[i] = gx * gy > 0 ? 2 : 3; // diagonals ╱ ╲
      }
      if (idx[i] !== 4) {
        // boost edge colour so lines read on dark backgrounds
        const boost = 0.9 + mag * 6;
        rgb[i * 3] = clamp01((rgb[i * 3] / 255) * boost) * 255;
        rgb[i * 3 + 1] = clamp01((rgb[i * 3 + 1] / 255) * boost) * 255;
        rgb[i * 3 + 2] = clamp01((rgb[i * 3 + 2] / 255) * boost) * 255;
      }
    }
  }
  return { idx, rgb, ramp };
}

// ---------------------------------------------------------------------------
// Glitch post-effect
// ---------------------------------------------------------------------------
function applyGlitch(ctx: CanvasRenderingContext2D, geo: Geometry, amount: number) {
  if (amount <= 0) return;
  const { canvasW: W, canvasH: H, cellW, cellH } = geo;
  glitchCanvas.width = W;
  glitchCanvas.height = H;
  const gtx = glitchCanvas.getContext("2d")!;
  gtx.drawImage(ctx.canvas, 0, 0);
  const slices = 2 + Math.round(amount * 12);
  for (let k = 0; k < slices; k++) {
    const y = Math.floor(Math.random() * H);
    const h = Math.max(2, Math.floor(Math.random() * cellH * 2 * amount));
    const dx = Math.floor((Math.random() - 0.5) * cellW * 6 * amount);
    ctx.drawImage(glitchCanvas, 0, y, W, h, dx, y, W, h);
  }
  if (Math.random() < amount) {
    ctx.globalAlpha = 0.35;
    ctx.globalCompositeOperation = "lighter";
    const dx = Math.floor((Math.random() - 0.5) * 10 * amount);
    ctx.drawImage(glitchCanvas, dx, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = "source-over";
  }
}

// ---------------------------------------------------------------------------
// Unified render dispatch
// ---------------------------------------------------------------------------
export interface RenderResult {
  /** per-char-cell display colours (for palette extraction) */
  paletteColors: Uint8ClampedArray;
  /** text export content ("" for non-text styles) */
  text: string;
  grid: GridData | null;
}

export function renderAscii(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  geo: Geometry,
  s: AsciiSettings,
): RenderResult {
  let result: RenderResult;

  switch (s.styleId) {
    case "braille": {
      const pixels = samplePixels(source, geo, geo.sampleCols, geo.sampleRows);
      const { text, colors } = computeBraille(pixels, geo, s);
      drawBraille(ctx, text, colors, geo, s);
      result = { paletteColors: colors, text, grid: null };
      break;
    }
    case "blocks": {
      const pixels = samplePixels(source, geo, geo.sampleCols, geo.sampleRows);
      const { sub, avg } = computeBlocks(pixels, geo, s);
      drawBlocks(ctx, sub, geo, s);
      result = { paletteColors: avg, text: "", grid: null };
      break;
    }
    case "halftone": {
      const pixels = samplePixels(source, geo, geo.cols, geo.rows);
      const grid = computeGrid(pixels, geo.cols, geo.rows, s);
      drawHalftone(ctx, grid, geo, s);
      result = { paletteColors: grid.rgb, text: "", grid };
      break;
    }
    case "mosaic": {
      const pixels = samplePixels(source, geo, geo.cols, geo.rows);
      const grid = computeGrid(pixels, geo.cols, geo.rows, s);
      drawMosaic(ctx, grid, geo, s);
      result = { paletteColors: grid.rgb, text: "", grid };
      break;
    }
    case "edge": {
      const pixels = samplePixels(source, geo, geo.cols, geo.rows);
      const grid = computeEdge(pixels, geo, s);
      drawGrid(ctx, grid, geo, s);
      result = { paletteColors: grid.rgb, text: gridToText(grid, geo.cols, geo.rows), grid };
      break;
    }
    default: {
      const pixels = samplePixels(source, geo, geo.cols, geo.rows);
      const grid = computeGrid(pixels, geo.cols, geo.rows, s);
      drawGrid(ctx, grid, geo, s);
      result = { paletteColors: grid.rgb, text: gridToText(grid, geo.cols, geo.rows), grid };
    }
  }

  if (s.glitch > 0) applyGlitch(ctx, geo, s.glitch);
  return result;
}

/** Top dominant colours from per-cell display colours, as hex strings. */
export function extractPalette(colors: Uint8ClampedArray, count = 6): string[] {
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let i = 0; i < colors.length; i += 3) {
    const r = colors[i], g = colors[i + 1], b = colors[i + 2];
    if (r * 0.2126 + g * 0.7152 + b * 0.0722 < 18) continue; // skip near-black
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const cur = buckets.get(key);
    if (cur) {
      cur.n++; cur.r += r; cur.g += g; cur.b += b;
    } else {
      buckets.set(key, { n: 1, r, g, b });
    }
  }
  return [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, count)
    .map((v) => {
      const hex = (x: number) => Math.round(x / v.n).toString(16).padStart(2, "0");
      return `#${hex(v.r)}${hex(v.g)}${hex(v.b)}`;
    });
}

// ---------------------------------------------------------------------------
// Text / HTML export helpers (glyph + edge grids)
// ---------------------------------------------------------------------------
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
