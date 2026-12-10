import type { CSSProperties, ReactNode } from "react";

/** Clean rounded card with a small caps section title. */
export function Panel({
  title,
  children,
  className = "",
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.045] to-white/[0.015] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_18px_50px_rgba(0,0,0,0.35)] transition-colors hover:border-white/20 ${className}`}
    >
      <h3 className="mb-4 flex items-center gap-2.5 text-[11px] font-semibold tracking-[0.22em] text-neutral-400 uppercase">
        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.8)]" />
        {title}
      </h3>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function Slider({
  label,
  value,
  min,
  max,
  step = 0.01,
  format,
  onChange,
  hint,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  hint?: string;
}) {
  const shown = format ? format(value) : String(value);
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className="block select-none">
      <span className="flex items-baseline justify-between gap-3 text-xs">
        <span className="font-medium text-neutral-300">
          {label}
          {hint && <span className="ml-2 font-normal text-neutral-500">{hint}</span>}
        </span>
        <span className="font-mono text-xs text-white tabular-nums">{shown}</span>
      </span>
      <input
        type="range"
        className="term-range mt-1.5"
        style={{ "--p": `${pct}%` } as CSSProperties}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(parseFloat(e.target.value))}
        aria-label={label}
      />
    </label>
  );
}

export function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between text-xs"
    >
      <span className="font-medium text-neutral-300">{label}</span>
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
          checked ? "bg-white" : "bg-white/15"
        }`}
      >
        <span
          className={`absolute top-0.5 h-5 w-5 rounded-full transition-all ${
            checked ? "left-[22px] bg-black" : "left-0.5 bg-neutral-400"
          }`}
        />
      </span>
    </button>
  );
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label?: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div>
      {label && (
        <div className="mb-2 text-xs font-medium text-neutral-300">{label}</div>
      )}
      <div className="flex flex-wrap gap-1 rounded-2xl bg-white/5 p-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={`rounded-full px-3 py-1.5 text-xs transition-all ${
              value === o.value
                ? "bg-white font-semibold text-black shadow"
                : "text-neutral-400 hover:text-white"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function TermButton({
  children,
  onClick,
  disabled,
  primary,
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  primary?: boolean;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`rounded-full px-4 py-2 text-xs font-semibold tracking-wide transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
        primary
          ? "bg-white text-black shadow-[0_4px_20px_rgba(255,255,255,0.15)] hover:bg-neutral-200"
          : "border border-white/15 bg-white/[0.03] text-neutral-200 hover:border-white/40 hover:text-white"
      } ${className}`}
    >
      {children}
    </button>
  );
}
