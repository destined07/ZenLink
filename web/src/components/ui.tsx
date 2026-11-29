import type { ReactNode } from "react";
import { statusLabel } from "../lib/format";

export function Panel({
  title,
  subtitle,
  actions,
  children,
}: {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="panel p-5 sm:p-6">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold tracking-tight">{title}</h2>
          {subtitle && <p className="mt-1 max-w-2xl text-sm text-muted">{subtitle}</p>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}

export function Stat({
  label,
  value,
  hint,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-line bg-[#fbfbfc] p-4">
      <div className="label !mb-2">{label}</div>
      <div className="metric">{value}</div>
      {hint && <div className="mt-1 text-xs text-muted">{hint}</div>}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "warn";
}) {
  const classes =
    tone === "accent"
      ? "border-accent/30 bg-[#eff4ff] text-[#1e40af]"
      : tone === "warn"
        ? "border-[#e3b341] bg-[#fff8e6] text-[#6b4e00]"
        : "border-line bg-[#f5f5f7] text-ink";
  return <span className={`badge ${classes}`}>{children}</span>;
}

export function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "succeeded" || status === "completed" || status === "verified"
      ? "accent"
      : status === "failed" || status === "error"
        ? "warn"
        : "neutral";
  return <Badge tone={tone}>{statusLabel(status)}</Badge>;
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  hint,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  hint?: string;
}) {
  return (
    <Field label={label} hint={hint}>
      <input
        className="input tabular-nums"
        type="number"
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </Field>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-line bg-[#fbfbfc] p-6 text-center text-sm text-muted">
      {children}
    </div>
  );
}

export function ErrorBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div role="alert" className="mb-4 rounded-lg border border-[#d93025] bg-[#fff5f4] p-3 text-sm text-[#8c1d18]">
      {message}
    </div>
  );
}

export function Meter({ value, label }: { value: number; label: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(clamped)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={`${label}: ${Math.round(clamped)} percent`}
      className="h-2 w-full overflow-hidden rounded-full bg-[#e9e8eb]"
    >
      <div className="h-full rounded-full bg-ink" style={{ width: `${clamped}%` }} />
    </div>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <header className="mb-9">
      <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-accent/25 bg-[#eff4ff] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1e40af]">
        <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
        {eyebrow}
      </div>
      <h1 className="max-w-4xl font-display text-[2rem] font-semibold leading-[1.08] sm:text-[2.6rem]">{title}</h1>
      <p className="mt-4 max-w-3xl text-[15px] leading-relaxed text-muted">{children}</p>
      <div className="hairline mt-7" />
    </header>
  );
}
