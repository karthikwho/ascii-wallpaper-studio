import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  Panel,
  Segmented,
  Slider,
  TermButton,
  Toggle,
} from "./components/Controls";
import {
  DEFAULT_SETTINGS,
  PRESETS,
  computeGeometry,
  downloadBlob,
  extractPalette,
  makeRandomPatch,
  renderAscii,
  styleMeta,
  STYLES,
  gridToHtml,
  pickRecorderMime,
  rampFor,
  type AsciiSettings,
  type Geometry,
  type RenderResult,
} from "./lib/ascii";


const FONT_OPTIONS = [
  { value: "'JetBrains Mono', monospace", label: "JetBrains Mono" },
  { value: "'Fira Code', monospace", label: "Fira Code" },
  { value: "'Space Mono', monospace", label: "Space Mono" },
  { value: "'IBM Plex Mono', monospace", label: "IBM Plex Mono" },
  { value: "monospace", label: "System Mono" },
];

const RESOLUTIONS = [
  { value: "1920x1080", label: "1920×1080 Desktop" },
  { value: "1280x720", label: "1280×720" },
  { value: "1080x1920", label: "1080×1920 Phone" },
  { value: "720x1280", label: "720×1280 Story" },
  { value: "source", label: "Source aspect" },
];

type Source =
  | { kind: "video"; name: string; url: string; w: number; h: number; duration: number; live?: boolean }
  | { kind: "image"; name: string; url: string; w: number; h: number; duration: 0 };

function settingsFromHash(): AsciiSettings {
  try {
    const m = location.hash.match(/#s=([A-Za-z0-9_-]+)/);
    if (!m) return DEFAULT_SETTINGS;
    const json = atob(m[1].replace(/-/g, "+").replace(/_/g, "/"));
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(json) as Partial<AsciiSettings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function fmtTime(t: number) {
  if (!isFinite(t)) return "0:00";
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function App() {
  const [settings, setSettings] = useState<AsciiSettings>(settingsFromHash);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const [source, setSource] = useState<Source | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loop, setLoop] = useState(true);
  const [rate, setRate] = useState(1);
  const [time, setTime] = useState(0);
  const [compare, setCompare] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportPct, setExportPct] = useState(0);
  const [notice, setNotice] = useState<string>("");
  const [fontTick, setFontTick] = useState(0);
  const [copied, setCopied] = useState(false);
  const [palette, setPalette] = useState<string[]>([]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgElRef = useRef<HTMLImageElement | null>(null);
  const lastGridRef = useRef<RenderResult | null>(null);
  const webcamStreamRef = useRef<MediaStream | null>(null);
  const frameCountRef = useRef(0);
  const exportCancelRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);

  const patch = useCallback((p: Partial<AsciiSettings>) => {
    setSettings((prev) => ({ ...prev, ...p }));
  }, []);


  // wait for webfonts so glyph measurement matches rendering
  useEffect(() => {
    let alive = true;
    document.fonts
      .load('700 16px "JetBrains Mono"')
      .then(() => document.fonts.ready)
      .then(() => {
        if (alive) setFontTick((t) => t + 1);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [settings.fontFamily]);

  const previewGeo: Geometry | null = useMemo(() => {
    void fontTick;
    if (!source) return null;
    return computeGeometry(source.w, source.h, settings, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, settings, fontTick]);

  const exportGeo: Geometry | null = useMemo(() => {
    if (!source) return null;
    return computeGeometry(source.w, source.h, settings, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source, settings, fontTick]);

  const drawFromSource = useCallback(
    (
      ctx: CanvasRenderingContext2D,
      geo: Geometry,
      s: AsciiSettings,
  ): RenderResult | null => {
      const el = source?.kind === "video" ? videoRef.current : imgElRef.current;
      if (!el) return null;
      return renderAscii(ctx, el, geo, s);
    },
    [source],
  );

  // preview render loop
  useEffect(() => {
    if (!source || !previewGeo) return;
    let raf = 0;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx) return;
      if (source.kind === "image" && !imgElRef.current) return;
      const result = drawFromSource(ctx, previewGeo, settingsRef.current);
      if (result) {
        lastGridRef.current = result;
        if (++frameCountRef.current % 24 === 0) {
          setPalette(extractPalette(result.paletteColors));
        }
      }
      if (source.kind === "video" && videoRef.current) {
        setTime(videoRef.current.currentTime);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [source, previewGeo, drawFromSource]);

  // ---- source loading -----------------------------------------------------
  const stopWebcam = useCallback(() => {
    webcamStreamRef.current?.getTracks().forEach((tr) => tr.stop());
    webcamStreamRef.current = null;
  }, []);

  const startWebcam = useCallback(async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      webcamStreamRef.current?.getTracks().forEach((tr) => tr.stop());
      webcamStreamRef.current = stream;
      setSource({ kind: "video", name: "webcam (live)", url: "", w: 1280, h: 720, duration: 0, live: true });
      setNotice("");
    } catch {
      setNotice("!! webcam blocked or unavailable in this browser");
    }
  }, []);

  const setSourceUrl = useCallback(
    (kind: "video" | "image", name: string, url: string, revokeUrl: string | null) => {
      stopWebcam();
      if (objectUrlRef.current === url) return;
      if (objectUrlRef.current && objectUrlRef.current !== revokeUrl) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      objectUrlRef.current = revokeUrl ?? url;
      // placeholder dims replaced on load events below
      if (kind === "video") {
        setSource({ kind, name, url, w: 1280, h: 720, duration: 0 });
      } else {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = () => {
          imgElRef.current = img;
          setSource({ kind, name, url, w: img.naturalWidth, h: img.naturalHeight, duration: 0 });
        };
        img.onerror = () => setNotice(`!! could not load image: ${name}`);
        img.src = url;
        imgElRef.current = img;
      }
      setNotice("");
    },
    [stopWebcam],
  );

  const onFile = useCallback(
    (file: File | undefined) => {
      if (!file) return;
      const url = URL.createObjectURL(file);
      if (file.type.startsWith("video/")) {
        setSourceUrl("video", file.name, url, url);
      } else if (file.type.startsWith("image/")) {
        setSourceUrl("image", file.name, url, url);
      } else {
        setNotice(`!! unsupported file type: ${file.type || "unknown"} (need video or image)`);
        URL.revokeObjectURL(url);
      }
    },
    [setSourceUrl],
  );

  // auto-load the sample on first visit so the studio opens alive
  const autoLoadedRef = useRef(false);
  useEffect(() => {
    if (autoLoadedRef.current) return;
    autoLoadedRef.current = true;
    if (!location.hash.includes("empty")) {
      setSourceUrl("video", "naruto-sunset (sample)", "/samples/naruto-sunset.mp4", null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // video element wiring
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !source || source.kind !== "video") return;
    if (source.live) {
      v.srcObject = webcamStreamRef.current;
    } else {
      v.src = source.url;
    }
    v.loop = loop;
    v.playbackRate = rate;
    v.load();
    const onMeta = () => {
      setSource((prev) =>
        prev && prev.kind === "video"
          ? { ...prev, w: v.videoWidth || 1280, h: v.videoHeight || 720, duration: v.duration || 0 }
          : prev,
      );
      // muted autoplay: studio opens with living ASCII, not a black void
      void v.play().catch(() => undefined);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    v.addEventListener("loadedmetadata", onMeta);
    v.addEventListener("play", onPlay);
    v.addEventListener("pause", onPause);
    return () => {
      v.removeEventListener("loadedmetadata", onMeta);
      v.removeEventListener("play", onPlay);
      v.removeEventListener("pause", onPause);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source?.kind, source?.url]);

  useEffect(() => {
    const v = videoRef.current;
    if (v) v.loop = loop;
  }, [loop]);
  useEffect(() => {
    const v = videoRef.current;
    if (v) v.playbackRate = rate;
  }, [rate]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => undefined);
    else v.pause();
  }, []);

  // spacebar = play/pause (when not typing in a field)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT") return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePlay();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [togglePlay]);

  // ---- exports --------------------------------------------------------------
  const renderExportCanvas = useCallback((): HTMLCanvasElement | null => {
    if (!source || !exportGeo) return null;
    const canvas = document.createElement("canvas");
    canvas.width = exportGeo.canvasW;
    canvas.height = exportGeo.canvasH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    drawFromSource(ctx, exportGeo, settingsRef.current);
    return canvas;
  }, [source, exportGeo, drawFromSource]);

  const stemOf = () =>
    (source?.name ?? "ascii").replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9-_]+/g, "_");

  const exportPng = () => {
    const canvas = renderExportCanvas();
    canvas?.toBlob((b) => b && downloadBlob(b, `${stemOf()}_ascii.png`), "image/png");
  };

  const exportText = (kind: "txt" | "html") => {
    if (!source || !exportGeo) return;
    const el = source.kind === "video" ? videoRef.current : imgElRef.current;
    if (!el) return;
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const result = renderAscii(ctx, el, exportGeo, settingsRef.current);
    if (kind === "txt") {
      if (!result.text) {
        setNotice("!! TXT export works with the Glyphs, Braille and Edge Sketch styles");
        return;
      }
      downloadBlob(new Blob([result.text], { type: "text/plain" }), `${stemOf()}_ascii.txt`);
      return;
    }
    // html
    if (result.grid) {
      downloadBlob(
        new Blob([gridToHtml(result.grid, exportGeo.cols, exportGeo.rows, stemOf())], { type: "text/html" }),
        `${stemOf()}_ascii.html`,
      );
      return;
    }
    if (settingsRef.current.styleId === "braille") {
      const esc = (c: string) => (c === "&" ? "&amp;" : c === "<" ? "&lt;" : c);
      const lines = result.text.trimEnd().split("\n").map((line, y) =>
        [...line]
          .map((ch, x) => {
            const i = (y * exportGeo.cols + x) * 3;
            const col = `rgb(${result.paletteColors[i]},${result.paletteColors[i + 1]},${result.paletteColors[i + 2]})`;
            return `<span style="color:${col}">${esc(ch)}</span>`;
          })
          .join(""),
      );
      const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(stemOf())} (braille)</title><style>body{background:#000;margin:0;display:flex;justify-content:center;align-items:center;min-height:100vh}pre{font-family:monospace;font-size:11px;line-height:1.25}</style></head><body><pre>${lines.join("\n")}</pre></body></html>\n`;
      downloadBlob(new Blob([doc], { type: "text/html" }), `${stemOf()}_ascii.html`);
      return;
    }
    setNotice("!! HTML export works with the Glyphs, Braille and Edge Sketch styles");
  };

  const exportVideo = async () => {
    const v = videoRef.current;
    if (!v || !source || source.kind !== "video" || !exportGeo || exporting) return;
    const geo = exportGeo;
    if (source.live) {
      setNotice("!! live webcam can't be exported as video — grab a PNG still instead");
      return;
    }
    const mime = pickRecorderMime();
    if (!mime) {
      setNotice("!! this browser cannot record video (MediaRecorder missing)");
      return;
    }
    const canvas = document.createElement("canvas");
    canvas.width = geo.canvasW;
    canvas.height = geo.canvasH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const s = settingsRef.current;
    const stream = canvas.captureStream(s.exportFps);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 10_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    const stopped = new Promise<void>((res) => {
      rec.onstop = () => res();
    });

    exportCancelRef.current = false;
    setExporting(true);
    setExportPct(0);
    setNotice("");

    const prevLoop = v.loop;
    v.loop = false;
    v.playbackRate = 1;
    v.pause();
    v.currentTime = 0;
    await new Promise((res) => v.addEventListener("seeked", res, { once: true }));
    renderAscii(ctx, v, geo, s);
    rec.start(200);
    await v.play().catch(() => undefined);

    await new Promise<void>((resolve) => {
      const step = () => {
        if (exportCancelRef.current || v.ended || v.currentTime >= (v.duration || 0) - 0.03) {
          resolve();
          return;
        }
        renderAscii(ctx, v, geo, s);
        setExportPct(Math.min(100, Math.round((100 * v.currentTime) / (v.duration || 1))));
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });

    v.pause();
    rec.stop();
    await stopped;
    v.loop = prevLoop;
    v.playbackRate = rate;
    setExporting(false);
    setExportPct(0);

    if (!chunks.length) {
      setNotice("!! export produced no data");
      return;
    }
    const blob = new Blob(chunks, { type: mime });
    const ext = mime.includes("mp4") ? "mp4" : "webm";
    downloadBlob(blob, `${stemOf()}_ascii.${ext}`);
    setNotice(
      exportCancelRef.current
        ? `export cancelled — saved partial ${ext.toUpperCase()} (${(blob.size / 1e6).toFixed(1)} MB)`
        : `exported ${ext.toUpperCase()} · ${(blob.size / 1e6).toFixed(1)} MB · ${geo.cols}×${geo.rows} @ ${s.exportFps}fps`,
    );
  };

  const copySettingsLink = async () => {
    const json = JSON.stringify(settingsRef.current);
    const b64 = btoa(unescape(encodeURIComponent(json)))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    const url = `${location.origin}${location.pathname}#s=${b64}`;
    history.replaceState(null, "", `#s=${b64}`);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setNotice("!! clipboard blocked — link is in the address bar");
    }
  };

  const recorderMime = useMemo(() => pickRecorderMime(), []);
  const outExt = recorderMime?.includes("mp4") ? "MP4" : "WEBM";


  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <div className="mx-auto max-w-[1440px] px-3 pb-24 sm:px-5 lg:pb-16">
        {/* ---------------- top bar ---------------- */}
        <header className="flex items-center justify-between py-5">
          <div className="flex items-center gap-3">
            <div
              aria-hidden
              className="grid h-10 w-10 place-items-center rounded-2xl bg-white font-mono text-sm font-extrabold text-black shadow-[0_6px_24px_rgba(255,255,255,0.18)]"
            >
              $%
            </div>
            <div>
              <p className="font-display text-base leading-tight font-semibold tracking-tight text-white">
                ASCII Studio
              </p>
              <p className="font-mono text-[10px] tracking-[0.25em] text-neutral-500 uppercase">
                wallpaper generator
              </p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-2 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 font-mono text-[10px] tracking-[0.2em] text-neutral-400 uppercase sm:flex">
              <span className="live-dot h-1.5 w-1.5 rounded-full bg-white" />
              {exporting ? "Exporting" : source ? "Live preview" : "Ready"}
            </span>
            <a
              href="https://github.com/karthikwho/ascii-wallpaper-studio"
              target="_blank"
              rel="noreferrer"
              className="rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-neutral-200 transition-colors hover:border-white/40 hover:text-white"
            >
              GitHub
            </a>
          </div>
        </header>

        {/* ---------------- slim title row (tool-first) ---------------- */}
        <div className="anim-rise flex flex-wrap items-end justify-between gap-3 pb-5">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-white sm:text-[28px]">
              Who needs 4K?{" "}
              <span className="text-neutral-500">When you can have ASCII.</span>
            </h1>
            <p className="mt-1 text-sm text-neutral-400">
              Drop a video or image, tune it live, export a wallpaper. 100% in-browser.
            </p>
          </div>
          <div className="hidden flex-wrap gap-2 md:flex">
            {["6 art styles", "320 cols · pure detail", "MP4 · PNG · TXT · HTML"].map(
              (chip) => (
                <span
                  key={chip}
                  className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 font-mono text-[10px] tracking-[0.15em] text-neutral-300 uppercase"
                >
                  {chip}
                </span>
              ),
            )}
          </div>
        </div>

        <main className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_370px] xl:gap-5">
          {/* ---------------- left: preview + transport + export ---------------- */}
          <div className="anim-rise min-w-0 space-y-4" style={{ animationDelay: "0.05s" }}>
            <Panel title="PREVIEW">
              <div
                className={`relative overflow-hidden rounded-[20px] border bg-black shadow-[0_20px_60px_rgba(0,0,0,0.6)] ${
                  dragOver ? "border-white" : "border-white/10"
                }`}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  onFile(e.dataTransfer.files?.[0]);
                }}
              >
                {!source && (
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex aspect-video w-full flex-col items-center justify-center gap-3 rounded-[20px] border border-dashed border-white/15 text-center text-neutral-400 transition-colors hover:border-white/40 hover:text-white"
                  >
                    <span
                      aria-hidden
                      className="grid h-14 w-14 place-items-center rounded-full border border-white/15 bg-white/5 text-xl text-white"
                    >
                      ↓
                    </span>
                    <span className="font-display text-base font-medium text-neutral-200">
                      Drop a video or image here
                    </span>
                    <span className="text-xs text-neutral-500">
                      MP4 · WebM · MOV · GIF · PNG · JPG — or load a sample below
                    </span>
                  </button>
                )}

                {source && (
                  <div className="relative">
                    <canvas ref={canvasRef} className="block h-auto w-full" width={previewGeo?.canvasW} height={previewGeo?.canvasH} />
                    {source.kind === "video" && (
                      <video
                        ref={videoRef}
                        className={`pointer-events-none absolute inset-0 h-full w-full object-cover transition-opacity duration-150 ${compare ? "opacity-100" : "opacity-0"}`}
                        muted
                        playsInline
                        preload="auto"
                      />
                    )}
                    {dragOver && (
                      <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/70 text-lg tracking-[0.3em] text-[#ffffff]">
                        Release to load
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* source row */}
              <div className="flex flex-wrap items-center gap-2">
                <TermButton onClick={() => setSourceUrl("video", "naruto-sunset (sample)", "/samples/naruto-sunset.mp4", null)}>
                  Sample: Sunset video
                </TermButton>
                <TermButton onClick={() => setSourceUrl("image", "naruto-sunset (sample)", "/samples/naruto-sunset.jpg", null)}>
                  Sample: Image
                </TermButton>
                <TermButton onClick={() => fileInputRef.current?.click()}>
                  Open file…
                </TermButton>
                <TermButton onClick={() => void startWebcam()}>
                  Use webcam
                </TermButton>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="video/*,image/*"
                  className="hidden"
                  onChange={(e) => {
                    onFile(e.target.files?.[0]);
                    e.target.value = "";
                  }}
                />
                <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-neutral-500">
                  {source
                    ? `${source.name} · ${source.w}×${source.h}${source.kind === "video" ? ` · ${fmtTime(source.duration)}` : ""}`
                    : "No source loaded"}
                </span>
              </div>

              {/* transport */}
              {source?.kind === "video" && (
                <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
                  <button
                    type="button"
                    onClick={togglePlay}
                    disabled={exporting}
                    className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-sm text-black shadow transition-transform hover:scale-105 disabled:opacity-40"
                    aria-label={playing ? "Pause" : "Play"}
                  >
                    {exporting ? "●" : playing ? "❚❚" : "▶"}
                  </button>
                  <input
                    type="range"
                    className="term-range min-w-[120px] flex-1"
                    style={{ "--p": `${source.duration ? (100 * time) / source.duration : 0}%` } as CSSProperties}
                    min={0}
                    max={source.duration || 0}
                    step={0.01}
                    value={time}
                    disabled={exporting}
                    onChange={(e) => {
                      const v = videoRef.current;
                      if (v) v.currentTime = parseFloat(e.target.value);
                    }}
                    aria-label="Seek"
                  />
                  <span className="text-[11px] tabular-nums text-neutral-300">
                    {fmtTime(time)} / {fmtTime(source.duration)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLoop(!loop)}
                    className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${loop ? "bg-white text-black" : "border border-white/15 text-neutral-400 hover:text-white"}`}
                  >
                    Loop {loop ? "on" : "off"}
                  </button>
                  <Segmented
                    label=""
                    options={[
                      { value: "0.5", label: "0.5×" },
                      { value: "1", label: "1×" },
                      { value: "2", label: "2×" },
                    ]}
                    value={String(rate)}
                    onChange={(v) => setRate(parseFloat(v))}
                  />
                  <button
                    type="button"
                    className="rounded-full border border-white/15 px-3 py-1.5 text-xs text-neutral-300 transition-colors select-none hover:border-white/40 hover:text-white"
                    onPointerDown={() => setCompare(true)}
                    onPointerUp={() => setCompare(false)}
                    onPointerLeave={() => setCompare(false)}
                    title="Hold to see the original"
                  >
                    Hold to compare
                  </button>
                </div>
              )}
              <p className="text-xs leading-relaxed text-neutral-500">
                Tip: hold <span className="text-neutral-300">Hold to compare</span> to see the
                original, press <span className="text-neutral-300">space</span> to play / pause.
              </p>
            </Panel>

            {/* export */}
            <Panel title="EXPORT">
              <div className="flex flex-wrap gap-2">
                <TermButton primary disabled={!source || exporting || source.kind === "video" && !!source.live} onClick={exportVideo}>
                  {exporting ? "Cancel export" : `Export video .${outExt}`}
                </TermButton>
                <TermButton disabled={!source || exporting} onClick={exportPng}>
                  PNG still
                </TermButton>
                <TermButton disabled={!source || exporting || !styleMeta(settings.styleId).textExport} onClick={() => exportText("txt")}>
                  TXT
                </TermButton>
                <TermButton disabled={!source || exporting || !styleMeta(settings.styleId).textExport} onClick={() => exportText("html")}>
                  HTML
                </TermButton>
                <TermButton disabled={exporting} onClick={copySettingsLink}>
                  {copied ? "Link copied ✓" : "Copy settings link"}
                </TermButton>
                {exporting && (
                  <TermButton
                    onClick={() => {
                      exportCancelRef.current = true;
                    }}
                  >
                    Stop export
                  </TermButton>
                )}
              </div>
              {exporting && (
                <div>
                  <div className="flex justify-between text-xs text-neutral-300">
                    <span>
                      Rendering at {settings.exportFps} fps — keep this tab focused
                    </span>
                    <span className="font-mono text-white tabular-nums">{exportPct}%</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
                    <div
                      className="h-full rounded-full bg-white transition-[width] duration-150"
                      style={{ width: `${exportPct}%` }}
                    />
                  </div>
                </div>
              )}
              <p className="text-[11px] leading-relaxed text-neutral-400">
                {source?.kind === "image"
                  ? "Image source: video export needs a video — PNG works great. TXT/HTML work with Glyphs, Braille and Edge Sketch styles."
                  : source?.kind === "video" && source.live ? "Live webcam: video export is disabled (streams can't be seeked) — PNG stills work." : `video export records in real time at ${settings.exportFps} fps (${exportGeo ? `${exportGeo.canvasW}x${exportGeo.canvasH}` : "—"}). Format detected for this browser: ${outExt} (Chrome/Safari can do MP4, Firefox writes WebM).`}
              </p>
              {notice && (
                <p className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs text-neutral-100">
                  {notice}
                </p>
              )}
            </Panel>

            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 text-sm leading-relaxed text-neutral-400">
              <p className="mb-1.5 text-xs font-semibold tracking-[0.22em] text-white uppercase">
                How it works
              </p>
              Every frame is shrunk to a {settings.cols}-wide grid — each cell's
              average colour picks a glyph and colours it. Raise{" "}
              <span className="text-neutral-200">columns</span> for detail,{" "}
              <span className="text-neutral-200">gamma</span> for brightness,{" "}
              <span className="text-neutral-200">saturation / hue</span> for colour.
              Same engine as the Python CLI in the repo, running entirely on your
              device — nothing is uploaded.
            </div>
          </div>

          {/* ---------------- right: controls ---------------- */}
          <div
            className="term-scroll anim-rise min-w-0 space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:pr-1"
            style={{ animationDelay: "0.12s" }}
          >
            <Panel title="Art style">
              <div className="grid grid-cols-2 gap-1.5">
                {STYLES.map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    title={st.desc}
                    onClick={() => patch({ styleId: st.id })}
                    className={`rounded-2xl border px-3 py-2.5 text-left transition-all ${
                      settings.styleId === st.id
                        ? "border-white bg-white text-black shadow-[0_6px_24px_rgba(255,255,255,0.15)]"
                        : "border-white/10 bg-white/[0.02] text-neutral-200 hover:border-white/40"
                    }`}
                  >
                    <span className="font-mono text-base leading-none">{st.icon}</span>
                    <span className="mt-1.5 block text-xs font-semibold">{st.name}</span>
                    <span
                      className={`mt-0.5 block text-[10px] leading-snug ${
                        settings.styleId === st.id ? "text-neutral-600" : "text-neutral-500"
                      }`}
                    >
                      {st.desc}
                    </span>
                  </button>
                ))}
              </div>
              {styleMeta(settings.styleId).amountLabel && (
                <Slider
                  label={styleMeta(settings.styleId).amountLabel as string}
                  value={settings.styleAmount}
                  min={0}
                  max={1}
                  step={0.01}
                  format={(v) => v.toFixed(2)}
                  onChange={(v) => patch({ styleAmount: v })}
                />
              )}
            </Panel>

            <Panel title="PRESETS">
              <div className="grid grid-cols-2 gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    title={p.hint}
                    onClick={() => patch(p.patch)}
                    className="rounded-2xl border border-white/10 bg-white/[0.02] px-3 py-2.5 text-left text-xs font-medium text-neutral-200 transition-all hover:border-white/40 hover:bg-white/[0.06]"
                  >
                    {p.name}
                    <span className="mt-0.5 block text-[10px] font-normal text-neutral-500">
                      {p.hint}
                    </span>
                  </button>
                ))}
              </div>
              <TermButton className="w-full" onClick={() => patch(makeRandomPatch())}>
                Surprise me — random art
              </TermButton>
            </Panel>

            <Panel title="DENSITY + GLYPHS">
              <Slider
                label="Columns (detail)"
                value={settings.cols}
                min={40}
                max={480}
                step={1}
                format={(v) => `${Math.round(v)} cols`}
                onChange={(v) => patch({ cols: Math.round(v) })}
                hint="320 = pure detail"
              />
              {settings.styleId === "glyphs" ? (
                <Segmented
                  label="Charset — density ramp"
                  options={[
                    { value: "long", label: "Long ramp" },
                    { value: "classic", label: "Classic" },
                    { value: "letters", label: "Letters" },
                    { value: "blocks", label: "Blocks" },
                    { value: "katakana", label: "Katakana" },
                    { value: "custom", label: "Custom" },
                  ]}
                  value={settings.charsetId}
                  onChange={(v) => patch({ charsetId: v })}
                />
              ) : (
                <p className="text-xs text-neutral-500">
                  The charset applies to the Glyphs style — other styles draw their own marks.
                </p>
              )}
              {settings.styleId === "glyphs" && settings.charsetId === "custom" && (
                <input
                  type="text"
                  value={settings.customChars}
                  onChange={(e) => patch({ customChars: e.target.value })}
                  spellCheck={false}
                  className="w-full rounded-xl border border-white/15 bg-black/60 px-3 py-2 font-mono text-xs text-white outline-none focus:border-white/50"
                  aria-label="Custom character ramp, densest first"
                  placeholder="densest → sparsest — paste your ramp here"
                />
              )}
              <Segmented
                label="Font"
                options={FONT_OPTIONS.map((f) => ({ value: f.value, label: f.label }))}
                value={settings.fontFamily}
                onChange={(v) => patch({ fontFamily: v })}
              />
              <Segmented
                label="Glyph size"
                options={[
                  { value: "auto", label: "Auto" },
                  { value: "manual", label: "Manual" },
                ]}
                value={settings.fontSizeMode}
                onChange={(v) => patch({ fontSizeMode: v })}
              />
              {settings.fontSizeMode === "manual" && (
                <Slider
                  label="Font size"
                  value={settings.fontSize}
                  min={8}
                  max={40}
                  step={1}
                  format={(v) => `${Math.round(v)}px`}
                  onChange={(v) => patch({ fontSize: Math.round(v) })}
                />
              )}
              <p className="text-xs text-neutral-500">
                Grid:{" "}
                <span className="text-[#ffffff]">
                  {previewGeo ? `${previewGeo.cols}×${previewGeo.rows}` : "—"}
                </span>{" "}
                · glyph {previewGeo ? `${previewGeo.cellW}×${previewGeo.cellH}px` : "—"}
              </p>
            </Panel>

            <Panel title="COLOUR">
              <Segmented
                label="Colour mode"
                options={[
                  { value: "truecolor", label: "Truecolour" },
                  { value: "mono", label: "Monochrome" },
                ]}
                value={settings.colorMode}
                onChange={(v) => patch({ colorMode: v })}
              />
              {settings.colorMode === "mono" && (
                <label className="flex items-center justify-between text-[11px] tracking-[0.15em] text-neutral-300">
                  <span>Mono colour</span>
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums text-[#ffffff]">{settings.monoColor}</span>
                    <input
                      type="color"
                      className="term-color"
                      value={settings.monoColor}
                      onChange={(e) => patch({ monoColor: e.target.value })}
                      aria-label="Monochrome colour"
                    />
                  </span>
                </label>
              )}
              {palette.length > 0 && (
                <div>
                  <div className="mb-2 text-xs font-medium text-neutral-300">
                    Palette from your source{" "}
                    <span className="font-normal text-neutral-500">— tap to use as mono colour</span>
                  </div>
                  <div className="flex gap-1.5">
                    {palette.map((hex) => (
                      <button
                        key={hex}
                        type="button"
                        title={hex}
                        onClick={() => patch({ colorMode: "mono", monoColor: hex })}
                        className="h-9 flex-1 rounded-xl border border-white/20 transition-transform hover:scale-105"
                        style={{ background: hex }}
                        aria-label={`Use ${hex} as monochrome colour`}
                      />
                    ))}
                  </div>
                </div>
              )}
              <Slider label="Gamma" value={settings.gamma} min={0.3} max={1.5} step={0.01} format={(v) => v.toFixed(2)} onChange={(v) => patch({ gamma: v })} hint="1.0 = exact colour" />
              <Slider label="Saturation" value={settings.saturation} min={0} max={2.5} step={0.01} format={(v) => v.toFixed(2)} onChange={(v) => patch({ saturation: v })} hint="0 = grey · 1 = true" />
              <Slider label="Brightness" value={settings.brightness} min={0.4} max={1.8} step={0.01} format={(v) => v.toFixed(2)} onChange={(v) => patch({ brightness: v })} />
              <Slider label="Contrast" value={settings.contrast} min={0.5} max={1.8} step={0.01} format={(v) => v.toFixed(2)} onChange={(v) => patch({ contrast: v })} />
              <Slider label="Hue rotate" value={settings.hueRotate} min={-180} max={180} step={1} format={(v) => `${Math.round(v)}°`} onChange={(v) => patch({ hueRotate: Math.round(v) })} />
              <Slider label="Posterize" value={settings.posterize} min={0} max={8} step={1} format={(v) => (v === 0 ? "off" : `${Math.round(v)} levels`)} onChange={(v) => patch({ posterize: Math.round(v) })} hint="fewer levels = more graphic" />
              <Slider label="Glitch" value={settings.glitch} min={0} max={1} step={0.01} format={(v) => v.toFixed(2)} onChange={(v) => patch({ glitch: v })} hint="slice displacement" />
              <Segmented
                label="Background"
                options={[
                  { value: "dim", label: "Dimmed source" },
                  { value: "black", label: "Black" },
                  { value: "custom", label: "Custom" },
                ]}
                value={settings.bgMode}
                onChange={(v) => patch({ bgMode: v })}
              />
              {settings.bgMode === "dim" && (
                <Slider label="Background dim" value={settings.bgDim} min={0} max={0.6} step={0.01} format={(v) => v.toFixed(2)} onChange={(v) => patch({ bgDim: v })} hint="0 = pure black bg" />
              )}
              {settings.bgMode === "custom" && (
                <label className="flex items-center justify-between text-xs text-neutral-300">
                  <span className="font-medium">Background colour</span>
                  <span className="flex items-center gap-2">
                    <span className="font-mono text-[11px] text-neutral-400 tabular-nums">{settings.bgColor}</span>
                    <input
                      type="color"
                      className="term-color"
                      value={settings.bgColor}
                      onChange={(e) => patch({ bgColor: e.target.value })}
                      aria-label="Background colour"
                    />
                  </span>
                </label>
              )}
              <Toggle label="Invert glyphs" checked={settings.invert} onChange={(v) => patch({ invert: v })} />
            </Panel>

            <Panel title="OUTPUT">
              <Segmented
                label="Resolution / aspect"
                options={RESOLUTIONS.map((r) => ({ value: r.value, label: r.label }))}
                value={settings.resolution}
                onChange={(v) => patch({ resolution: v })}
              />
              <Segmented
                label="Export FPS"
                options={[
                  { value: "12", label: "12 fps" },
                  { value: "24", label: "24 fps" },
                  { value: "30", label: "30 fps" },
                ]}
                value={String(settings.exportFps)}
                onChange={(v) => patch({ exportFps: parseInt(v, 10) })}
              />
              <p className="text-[10px] leading-relaxed text-neutral-400">
                Export canvas:{" "}
                <span className="text-[#ffffff]">
                  {exportGeo ? `${exportGeo.canvasW}×${exportGeo.canvasH}` : "—"}
                </span>{" "}
                · ramp: <span className="text-neutral-300">{rampFor(settings).slice(0, 18)}…</span>
                <br />
                Resolution centre-crops the source (cover), like a wallpaper.
              </p>
            </Panel>
          </div>
        </main>

        <footer className="mt-12 border-t border-white/10 pt-6 text-center text-xs leading-relaxed text-neutral-500">
          <p>
            <span className="font-medium text-neutral-300">ASCII Studio</span> — runs entirely on
            your device. Files never leave this tab.
          </p>
          <p className="mt-1 font-mono text-[11px] tracking-wide">
            who needs 4k when you can have ascii
          </p>
        </footer>
      </div>

      {/* sticky quick-export bar on small screens */}
      {source && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-black/85 backdrop-blur-md lg:hidden">
          <div className="flex items-center gap-2 px-4 py-3">
            <TermButton
              primary
              className="flex-1"
              disabled={exporting || (source.kind === "video" && !!source.live)}
              onClick={exportVideo}
            >
              {exporting ? `Exporting ${exportPct}%` : `Export video .${outExt}`}
            </TermButton>
            <TermButton disabled={exporting} onClick={exportPng}>
              PNG
            </TermButton>
          </div>
        </div>
      )}
    </div>
  );
}
