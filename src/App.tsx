import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  AsciiPanel,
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
  drawGrid,
  gridToHtml,
  gridToText,
  pickRecorderMime,
  rampFor,
  sampleGrid,
  type AsciiSettings,
  type Geometry,
  type GridData,
} from "./lib/ascii";

const BANNER = String.raw`
 █████╗ ███████╗ ██████╗ ██╗██╗
██╔══██╗██╔════╝██╔════╝ ██║██║
███████║███████╗██║      ██║██║
██╔══██║╚════██║██║      ██║██║
██║  ██║███████║╚██████╗ ██║██║
╚═╝  ╚═╝╚══════╝ ╚═════╝ ╚═╝╚═╝`.trim();

const FONT_OPTIONS = [
  { value: "'JetBrains Mono', monospace", label: "JetBrains Mono" },
  { value: "'Fira Code', monospace", label: "Fira Code" },
  { value: "'Space Mono', monospace", label: "Space Mono" },
  { value: "'IBM Plex Mono', monospace", label: "IBM Plex Mono" },
  { value: "monospace", label: "System Mono" },
];

const RESOLUTIONS = [
  { value: "1920x1080", label: "1920×1080 .desktop" },
  { value: "1280x720", label: "1280×720 ..720p" },
  { value: "1080x1920", label: "1080×1920 .phone" },
  { value: "720x1280", label: "720×1280 ..story" },
  { value: "source", label: "SOURCE ASPECT" },
];

type Source =
  | { kind: "video"; name: string; url: string; w: number; h: number; duration: number }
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

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imgElRef = useRef<HTMLImageElement | null>(null);
  const lastGridRef = useRef<{ grid: GridData; geo: Geometry } | null>(null);
  const exportCancelRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const objectUrlRef = useRef<string | null>(null);

  const patch = useCallback((p: Partial<AsciiSettings>) => {
    setSettings((prev) => ({ ...prev, ...p }));
  }, []);

  // faint ASCII-pattern page background, generated once
  const bgPattern = useMemo(() => {
    const chars = "$B%8&WM#*oahkbdpqwmZO0QLCJUYXzcvunxrjft/\\|()1{}[]?-_+~<>i!lI;:,\"^`'.xzv0";
    const lines: string[] = [];
    let seed = 42;
    const rnd = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return seed / 2147483648;
    };
    for (let y = 0; y < 46; y++) {
      let line = "";
      for (let x = 0; x < 230; x++) {
        line += rnd() < 0.42 ? " " : chars[Math.floor(rnd() * chars.length)];
      }
      lines.push(line);
    }
    return lines.join("\n");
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
    ): GridData | null => {
      const el = source?.kind === "video" ? videoRef.current : imgElRef.current;
      if (!el) return null;
      const grid = sampleGrid(el, geo, s);
      drawGrid(ctx, grid, geo, s);
      return grid;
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
      const grid = drawFromSource(ctx, previewGeo, settingsRef.current);
      if (grid) lastGridRef.current = { grid, geo: previewGeo };
      if (source.kind === "video" && videoRef.current) {
        setTime(videoRef.current.currentTime);
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [source, previewGeo, drawFromSource]);

  // ---- source loading -----------------------------------------------------
  const setSourceUrl = useCallback(
    (kind: "video" | "image", name: string, url: string, revokeUrl: string | null) => {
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
    [],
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

  // video element wiring
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !source || source.kind !== "video") return;
    v.src = source.url;
    v.loop = loop;
    v.playbackRate = rate;
    v.load();
    const onMeta = () => {
      setSource((prev) =>
        prev && prev.kind === "video"
          ? { ...prev, w: v.videoWidth || 1280, h: v.videoHeight || 720, duration: v.duration || 0 }
          : prev,
      );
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
    const grid = sampleGrid(el, exportGeo, settingsRef.current);
    if (kind === "txt") {
      downloadBlob(new Blob([gridToText(grid, exportGeo.cols, exportGeo.rows)], { type: "text/plain" }), `${stemOf()}_ascii.txt`);
    } else {
      downloadBlob(new Blob([gridToHtml(grid, exportGeo.cols, exportGeo.rows, stemOf())], { type: "text/html" }), `${stemOf()}_ascii.html`);
    }
  };

  const exportVideo = async () => {
    const v = videoRef.current;
    if (!v || !source || source.kind !== "video" || !exportGeo || exporting) return;
    const geo = exportGeo;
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
    drawGrid(ctx, sampleGrid(v, exportGeo, s), exportGeo, s);
    rec.start(200);
    await v.play().catch(() => undefined);

    await new Promise<void>((resolve) => {
      const step = () => {
        if (exportCancelRef.current || v.ended || v.currentTime >= (v.duration || 0) - 0.03) {
          resolve();
          return;
        }
        drawGrid(ctx, sampleGrid(v, exportGeo, s), exportGeo, s);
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

  const statusLine = (label: string, value: string) =>
    `| ${label.padEnd(8)}: ${value.slice(0, 19).padEnd(19)}|`;
  const statusBox = [
    "+------------------------------+",
    statusLine("engine", "canvas/ascii.js"),
    statusLine("source", source?.name ?? "---"),
    statusLine("grid", previewGeo ? `${previewGeo.cols}x${previewGeo.rows}` : "---"),
    statusLine("canvas", previewGeo ? `${previewGeo.canvasW}x${previewGeo.canvasH}` : "---"),
    statusLine("mode", exporting ? "EXPORTING..." : source ? "LIVE" : "IDLE"),
    "+------------------------------+",
  ].join("\n");

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      {/* ASCII-pattern page background */}
      <pre
        aria-hidden
        className="pointer-events-none fixed inset-0 -z-10 overflow-hidden whitespace-pre text-[11px] leading-[1.15] text-[#ffffff] opacity-[0.055] select-none"
      >
        {bgPattern}
      </pre>

      <div className="mx-auto max-w-[1500px] px-3 pb-16 sm:px-6">
        {/* ---------------- header ---------------- */}
        <header className="flex flex-wrap items-end justify-between gap-6 pt-6">
          <div>
            <pre
              aria-hidden
              className="overflow-x-auto text-[9px] leading-[1.1] text-[#ffffff] drop-shadow-[0_0_12px_rgba(255,255,255,0.35)] sm:text-[11px]"
            >
              {BANNER}
            </pre>
            <p className="mt-2 text-sm text-[#f5f5f5]">
              who needs 4k when you can have{" "}
              <span className="text-[#ffffff]">ascii</span>
              <span className="cursor-blink ml-1 inline-block h-4 w-2 translate-y-0.5 bg-[#ffffff]" />
            </p>
            <p className="mt-1 max-w-xl text-[12px] leading-relaxed text-[#a3a3a3]">
              Drop a video or image, tune density + colours until it looks
              *chef's kiss*, then export a live-wallpaper-ready ASCII video.
              100% in-browser — your files never leave this tab.
            </p>
          </div>
          <pre
            aria-hidden
            className="hidden text-[11px] leading-[1.35] text-[#a3a3a3] lg:block"
          >
            {statusBox}
          </pre>
        </header>

        <main className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1fr)_390px]">
          {/* ---------------- left: preview + transport + export ---------------- */}
          <div className="min-w-0 space-y-4">
            <AsciiPanel title="PREVIEW">
              <div
                className={`scanlines relative overflow-hidden border bg-black ${
                  dragOver ? "border-[#ffffff]" : "border-[#2e2e2e]"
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
                    className="flex aspect-video w-full flex-col items-center justify-center gap-3 text-center text-[#a3a3a3] transition-colors hover:text-[#ffffff]"
                  >
                    <span className="text-4xl" aria-hidden>
                      ▼ ▼ ▼
                    </span>
                    <span className="text-sm tracking-[0.2em]">
                      [ DROP VIDEO / IMAGE HERE ]
                    </span>
                    <span className="text-[11px]">
                      mp4 · webm · mov · gif · png · jpg — or hit a sample below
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
                        [ RELEASE TO LOAD ]
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* source row */}
              <div className="flex flex-wrap items-center gap-2">
                <TermButton onClick={() => setSourceUrl("video", "naruto-sunset (sample)", "/samples/naruto-sunset.mp4", null)}>
                  [ SAMPLE: SUNSET VIDEO ]
                </TermButton>
                <TermButton onClick={() => setSourceUrl("image", "naruto-sunset (sample)", "/samples/naruto-sunset.jpg", null)}>
                  [ SAMPLE: IMAGE ]
                </TermButton>
                <TermButton onClick={() => fileInputRef.current?.click()}>
                  [ OPEN FILE… ]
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
                <span className="min-w-0 flex-1 truncate text-[11px] text-[#a3a3a3]">
                  {source
                    ? `src: ${source.name} · ${source.w}x${source.h}${source.kind === "video" ? ` · ${fmtTime(source.duration)}` : ""}`
                    : "src: <none — load something>"}
                </span>
              </div>

              {/* transport */}
              {source?.kind === "video" && (
                <div className="flex flex-wrap items-center gap-3 border border-[#2e2e2e] bg-black/40 px-3 py-2">
                  <button
                    type="button"
                    onClick={togglePlay}
                    disabled={exporting}
                    className="w-10 border border-[#ffffff] bg-[#ffffff]/10 py-1 text-[#ffffff] hover:bg-[#ffffff] hover:text-black disabled:opacity-40"
                    aria-label={playing ? "Pause" : "Play"}
                  >
                    {exporting ? "●●" : playing ? "❚❚" : "▶"}
                  </button>
                  <input
                    type="range"
                    className="term-range min-w-[120px] flex-1"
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
                  <span className="text-[11px] tabular-nums text-[#d4d4d4]">
                    {fmtTime(time)} / {fmtTime(source.duration)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLoop(!loop)}
                    className={`border px-2 py-1 text-[11px] ${loop ? "border-[#ffffff] text-[#ffffff]" : "border-[#2e2e2e] text-[#a3a3a3]"}`}
                  >
                    LOOP {loop ? "ON" : "OFF"}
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
                    className="border border-[#2e2e2e] px-2 py-1 text-[11px] text-[#d4d4d4] select-none hover:border-[#ffffff] hover:text-[#ffffff]"
                    onPointerDown={() => setCompare(true)}
                    onPointerUp={() => setCompare(false)}
                    onPointerLeave={() => setCompare(false)}
                    title="Hold to see the original"
                  >
                    HOLD: ORIGINAL
                  </button>
                </div>
              )}
              <p className="text-[10px] leading-relaxed text-[#a3a3a3]">
                tip: hold <span className="text-[#d4d4d4]">[ HOLD: ORIGINAL ]</span> to compare,
                press <span className="text-[#d4d4d4]">[space]</span> to play/pause.
              </p>
            </AsciiPanel>

            {/* export */}
            <AsciiPanel title="EXPORT">
              <div className="flex flex-wrap gap-2">
                <TermButton primary disabled={!source || exporting} onClick={exportVideo}>
                  {exporting ? "[ CANCEL EXPORT ]" : `[ EXPORT VIDEO .${outExt} ]`}
                </TermButton>
                <TermButton disabled={!source || exporting} onClick={exportPng}>
                  [ PNG STILL ]
                </TermButton>
                <TermButton disabled={!source || exporting} onClick={() => exportText("txt")}>
                  [ .TXT ]
                </TermButton>
                <TermButton disabled={!source || exporting} onClick={() => exportText("html")}>
                  [ .HTML ]
                </TermButton>
                <TermButton disabled={exporting} onClick={copySettingsLink}>
                  {copied ? "[ LINK COPIED ✓ ]" : "[ COPY SETTINGS LINK ]"}
                </TermButton>
                {exporting && (
                  <TermButton
                    onClick={() => {
                      exportCancelRef.current = true;
                    }}
                  >
                    [ STOP ]
                  </TermButton>
                )}
              </div>
              {exporting && (
                <div>
                  <div className="flex justify-between text-[11px] text-[#d4d4d4]">
                    <span>&gt; rendering @ {settings.exportFps}fps — keep this tab focused</span>
                    <span className="text-[#ffffff]">{exportPct}%</span>
                  </div>
                  <div className="mt-1 text-[13px] leading-none text-[#ffffff]" aria-hidden>
                    {"█".repeat(Math.round(exportPct / 6))}
                    <span className="text-[#2e2e2e]">{"░".repeat(17 - Math.round(exportPct / 6))}</span>
                  </div>
                </div>
              )}
              <p className="text-[11px] leading-relaxed text-[#a3a3a3]">
                {source?.kind === "image"
                  ? "image source: video export needs a video — PNG/TXT/HTML work great."
                  : `video export records in real time at ${settings.exportFps} fps (${exportGeo ? `${exportGeo.canvasW}x${exportGeo.canvasH}` : "—"}). Format detected for this browser: ${outExt} (Chrome/Safari can do MP4, Firefox writes WebM).`}
              </p>
              {notice && (
                <p className="border border-[#2e2e2e] bg-black/50 px-3 py-2 text-[11px] text-[#ffffff]">
                  &gt; {notice}
                </p>
              )}
            </AsciiPanel>

            <div className="border border-[#2e2e2e] bg-[#101010]/90 px-3 py-3 text-[11px] leading-relaxed text-[#a3a3a3]">
              <span className="text-[#ffffff]">:: how it works :</span> every frame is
              shrunk to a {settings.cols}-wide grid, each cell's average colour
              picks a glyph from the density ramp and colours it. Crank{" "}
              <span className="text-[#d4d4d4]">cols</span> for detail,{" "}
              <span className="text-[#d4d4d4]">gamma</span> for brightness,{" "}
              <span className="text-[#d4d4d4]">saturation / hue</span> for colour —
              it's the same engine as the Python CLI tool in the repo, running
              entirely on your GPU/CPU. Nothing is uploaded.
            </div>
          </div>

          {/* ---------------- right: controls ---------------- */}
          <div className="term-scroll space-y-4 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto lg:pr-1">
            <AsciiPanel title="PRESETS">
              <div className="grid grid-cols-2 gap-1.5">
                {PRESETS.map((p) => (
                  <button
                    key={p.name}
                    type="button"
                    title={p.hint}
                    onClick={() => patch(p.patch)}
                    className="border border-[#2e2e2e] px-2 py-2 text-left text-[11px] tracking-wider text-[#d4d4d4] transition-colors hover:border-[#ffffff] hover:text-[#ffffff]"
                  >
                    {p.name}
                    <span className="mt-0.5 block text-[9px] normal-case tracking-normal text-[#a3a3a3]">
                      {p.hint}
                    </span>
                  </button>
                ))}
              </div>
            </AsciiPanel>

            <AsciiPanel title="DENSITY + GLYPHS">
              <Slider
                label="COLUMNS (detail)"
                value={settings.cols}
                min={40}
                max={480}
                step={1}
                format={(v) => `${Math.round(v)} cols`}
                onChange={(v) => patch({ cols: Math.round(v) })}
                hint="240 = clip-like · 320 = pure detail"
              />
              <Segmented
                label="CHARSET (density ramp)"
                options={[
                  { value: "long", label: "LONG $B%8…" },
                  { value: "classic", label: "CLASSIC .:-=+*#@" },
                  { value: "letters", label: "LETTERS" },
                  { value: "blocks", label: "BLOCKS" },
                  { value: "custom", label: "CUSTOM" },
                ]}
                value={settings.charsetId}
                onChange={(v) => patch({ charsetId: v })}
              />
              {settings.charsetId === "custom" && (
                <input
                  type="text"
                  value={settings.customChars}
                  onChange={(e) => patch({ customChars: e.target.value })}
                  spellCheck={false}
                  className="w-full border border-[#2e2e2e] bg-black/60 px-2 py-1.5 font-mono text-[12px] text-[#ffffff] outline-none focus:border-[#ffffff]"
                  aria-label="Custom character ramp, densest first"
                  placeholder="densest → sparsest — paste your ramp here"
                />
              )}
              <Segmented
                label="FONT"
                options={FONT_OPTIONS.map((f) => ({ value: f.value, label: f.label.toUpperCase() }))}
                value={settings.fontFamily}
                onChange={(v) => patch({ fontFamily: v })}
              />
              <Segmented
                label="GLYPH SIZE"
                options={[
                  { value: "auto", label: "AUTO (FIT)" },
                  { value: "manual", label: "MANUAL" },
                ]}
                value={settings.fontSizeMode}
                onChange={(v) => patch({ fontSizeMode: v })}
              />
              {settings.fontSizeMode === "manual" && (
                <Slider
                  label="FONT SIZE"
                  value={settings.fontSize}
                  min={8}
                  max={40}
                  step={1}
                  format={(v) => `${Math.round(v)}px`}
                  onChange={(v) => patch({ fontSize: Math.round(v) })}
                />
              )}
              <p className="text-[10px] text-[#a3a3a3]">
                &gt; grid:{" "}
                <span className="text-[#ffffff]">
                  {previewGeo ? `${previewGeo.cols}×${previewGeo.rows}` : "—"}
                </span>{" "}
                · glyph {previewGeo ? `${previewGeo.cellW}×${previewGeo.cellH}px` : "—"}
              </p>
            </AsciiPanel>

            <AsciiPanel title="COLOUR">
              <Segmented
                label="COLOUR MODE"
                options={[
                  { value: "truecolor", label: "TRUECOLOR" },
                  { value: "mono", label: "MONOCHROME" },
                ]}
                value={settings.colorMode}
                onChange={(v) => patch({ colorMode: v })}
              />
              {settings.colorMode === "mono" && (
                <label className="flex items-center justify-between text-[11px] tracking-[0.15em] text-[#d4d4d4]">
                  <span>&gt; MONO COLOUR</span>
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
              <Slider label="GAMMA" value={settings.gamma} min={0.3} max={1.5} step={0.01} format={(v) => v.toFixed(2)} onChange={(v) => patch({ gamma: v })} hint="1.0 = exact colour" />
              <Slider label="SATURATION" value={settings.saturation} min={0} max={2.5} step={0.01} format={(v) => v.toFixed(2)} onChange={(v) => patch({ saturation: v })} hint="0 = grey · 1 = true" />
              <Slider label="BRIGHTNESS" value={settings.brightness} min={0.4} max={1.8} step={0.01} format={(v) => v.toFixed(2)} onChange={(v) => patch({ brightness: v })} />
              <Slider label="CONTRAST" value={settings.contrast} min={0.5} max={1.8} step={0.01} format={(v) => v.toFixed(2)} onChange={(v) => patch({ contrast: v })} />
              <Slider label="HUE ROTATE" value={settings.hueRotate} min={-180} max={180} step={1} format={(v) => `${Math.round(v)}°`} onChange={(v) => patch({ hueRotate: Math.round(v) })} />
              <Slider label="BG DIM" value={settings.bgDim} min={0} max={0.6} step={0.01} format={(v) => v.toFixed(2)} onChange={(v) => patch({ bgDim: v })} hint="0 = pure black bg" />
              <Toggle label="INVERT GLYPHS" checked={settings.invert} onChange={(v) => patch({ invert: v })} />
            </AsciiPanel>

            <AsciiPanel title="OUTPUT">
              <Segmented
                label="RESOLUTION / ASPECT"
                options={RESOLUTIONS.map((r) => ({ value: r.value, label: r.label }))}
                value={settings.resolution}
                onChange={(v) => patch({ resolution: v })}
              />
              <Segmented
                label="EXPORT FPS"
                options={[
                  { value: "12", label: "12 FPS" },
                  { value: "24", label: "24 FPS" },
                  { value: "30", label: "30 FPS" },
                ]}
                value={String(settings.exportFps)}
                onChange={(v) => patch({ exportFps: parseInt(v, 10) })}
              />
              <p className="text-[10px] leading-relaxed text-[#a3a3a3]">
                &gt; export canvas:{" "}
                <span className="text-[#ffffff]">
                  {exportGeo ? `${exportGeo.canvasW}×${exportGeo.canvasH}` : "—"}
                </span>{" "}
                · ramp: <span className="text-[#d4d4d4]">{rampFor(settings).slice(0, 18)}…</span>
                <br />
                &gt; resolution centre-crops the source (cover), like a wallpaper.
              </p>
            </AsciiPanel>
          </div>
        </main>

        <footer className="mt-10 border-t border-[#2e2e2e] pt-4 text-center text-[11px] leading-relaxed text-[#a3a3a3]">
          <p aria-hidden className="text-[#2e2e2e]">
            +----------------------------------------------------------------------------------------------+
          </p>
          <p className="mt-2">
            <span className="text-[#ffffff]">$</span> ascii_wallpaper_studio :: built with canvas + coffee ·
            files stay on your device · python CLI lives in the repo root
          </p>
          <p>
            who needs 4k when you can have ascii
            <span className="cursor-blink ml-1 inline-block h-3 w-1.5 translate-y-0.5 bg-[#ffffff]" />
          </p>
        </footer>
      </div>
    </div>
  );
}
