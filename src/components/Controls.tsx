import type { ReactNode } from "react";

/** ASCII-framed panel:  .-[ TITLE ]--------.  with box-drawing corners. */
export function AsciiPanel({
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
      className={`border border-[#2e2e2e] bg-[#101010]/90 backdrop-blur-sm ${className}`}
    >
      <header className="flex items-center gap-2 border-b border-[#2e2e2e] px-3 py-2 text-[11px] tracking-[0.2em] text-[#ffffff]">
        <span aria-hidden className="text-[#a3a3a3]">
          .-
        </span>
        <span>[ {title} ]</span>
        <span aria-hidden className="flex-1 overflow-hidden whitespace-nowrap text-[#2e2e2e]">
          --------------------------------------------------
        </span>
        <span aria-hidden className="text-[#a3a3a3]">
          -.
        </span>
      </header>
      <div className="space-y-4 px-3 py-3">{children}</div>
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
  return (
    <label className="block select-none">
      <span className="flex items-baseline justify-between text-[11px] tracking-[0.15em]">
        <span className="text-[#d4d4d4]">
          &gt; {label}
          {hint && <span className="ml-2 normal-case tracking-normal text-[#a3a3a3]">{hint}</span>}
        </span>
        <span className="text-[#ffffff] tabular-nums">{shown}</span>
      </span>
      <input
        type="range"
        className="term-range mt-1"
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
      className="flex w-full items-center justify-between text-[11px] tracking-[0.15em]"
    >
      <span className="text-[#d4d4d4]">&gt; {label}</span>
      <span
        className={`border px-2 py-0.5 tabular-nums ${
          checked
            ? "border-[#ffffff] bg-[#ffffff]/15 text-[#ffffff]"
            : "border-[#2e2e2e] text-[#a3a3a3]"
        }`}
      >
        {checked ? "[ON ]" : "[OFF]"}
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
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div>
      <div className="mb-1.5 text-[11px] tracking-[0.15em] text-[#d4d4d4]">&gt; {label}</div>
      <div className="flex flex-wrap gap-1">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            onClick={() => onChange(o.value)}
            className={`border px-2 py-1 text-[11px] tracking-wider transition-colors ${
              value === o.value
                ? "border-[#ffffff] bg-[#ffffff] text-black shadow-[0_0_12px_rgba(255,255,255,0.45)]"
                : "border-[#2e2e2e] text-[#d4d4d4] hover:border-[#ffffff]/60 hover:text-[#ffffff]"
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
      className={`border px-3 py-2 text-[11px] font-semibold tracking-[0.18em] transition-all disabled:cursor-not-allowed disabled:opacity-40 ${
        primary
          ? "border-[#ffffff] bg-[#ffffff] text-black hover:bg-[#e5e5e5] hover:shadow-[0_0_18px_rgba(255,255,255,0.5)]"
          : "border-[#2e2e2e] bg-transparent text-[#f5f5f5] hover:border-[#ffffff] hover:text-[#ffffff]"
      } ${className}`}
    >
      {children}
    </button>
  );
}
