# ASCII Wallpaper Studio

> who needs 4k when you can have ascii_

Turn any video or image into a **coloured ASCII live wallpaper** — entirely
in the browser. Drop a file, tweak density, glyphs and every colour knob
live, then export MP4/WebM, PNG, TXT or HTML.

![theme](public/samples/naruto-sunset.jpg)

## Features

- **Live preview** — the same engine as the Python CLI (`ascii_video.py`):
  per-cell average colour → glyph from a density ramp, colour-correct by
  default (gamma/saturation/brightness/contrast/hue all adjustable).
- **Density**: 40–480 columns (320 default — tiny 6×14px glyphs, pure detail).
- **Charsets**: the long ramp from the reference clip
  (`$B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\|()1{}[]?-_+~<>i!lI;:,\"^`'. `),
  classic, letters, blocks, or your own custom ramp.
- **Colour**: truecolor or monochrome (pick any colour), hue rotate,
  saturation, gamma (1.0 = exact), brightness, contrast, background dim,
  invert — plus one-click presets (Reference / Colour-Exact / Vivid Lift /
  Neon Pop / Amber Term / Cyber Cyan / Noir).
- **Fonts**: JetBrains Mono, Fira Code, Space Mono, IBM Plex Mono.
- **Transport**: play/pause (spacebar), scrub, loop, 0.5×/1×/2×, and
  hold-to-compare against the original.
- **Export**: video (MP4 where the browser supports it, WebM fallback —
  feature-detected via `MediaRecorder.isTypeSupported`), PNG still,
  `.txt`, coloured `.html`. Video export records in real time, so keep
  the tab focused while it renders.
- **Shareable settings**: `[ COPY SETTINGS LINK ]` encodes every knob
  into the URL hash.
- **Private by design**: everything runs client-side. Files never leave
  the tab. No backend, no database, no tracking.

## Quick start (local)

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # production build -> dist/
npm run preview    # serve the production build locally
```

Requires Node ≥ 20 (22/24 recommended).

## Deploy

### GitHub

```bash
git init
git add -A
git commit -m "ascii wallpaper studio"
# then either push to an existing repo:
git remote add origin https://github.com/<you>/<repo>.git
git push -u origin main
# or let the GitHub CLI create it:
gh repo create ascii-wallpaper-studio --public --source=. --push
```

### Vercel (one-click after pushing to GitHub)

1. Go to [vercel.com/new](https://vercel.com/new) → import your repo.
2. Framework Preset: **Vite** (auto-detected from `package.json`).
3. Leave build command (`npm run build`) and output directory (`dist`)
   as-is. No environment variables needed.
4. **Deploy.** Every push to `main` auto-deploys; branches/PRs get
   preview URLs.

Or with the CLI:

```bash
npm i -g vercel
vercel          # preview deploy
vercel --prod   # production deploy
```

`vercel.json` (already in the repo) enables the Vite preset and an SPA
rewrite so deep links never 404. If this repo is a subfolder of a
monorepo, set **Root Directory** to this folder in the Vercel project
settings instead.

## Notes

- **Video export format**: Chrome/Edge/Safari can record MP4
  (`MediaRecorder`), Firefox writes WebM. The site detects support and
  names the file honestly.
- **Performance**: at 320+ columns the preview draws ~25k glyphs/frame.
  Fine on a desktop; on weak hardware, drop columns or export FPS.
- **Sample media** in `public/samples/` is a short MoeWalls sunset clip
  (Naruto overlooking Konoha) compressed for the demo — it's a still
  from the same clip in `naruto-sunset.jpg`. Replace freely.

## Stack

Vite + React 19 + TypeScript + Tailwind CSS v4. Zero runtime
dependencies beyond React — the ASCII engine is plain Canvas 2D in
`src/lib/ascii.ts`, a browser port of the Python converter.
