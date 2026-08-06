import type { ReactNode } from "react";

export function HudBar({ label, accent = false }: { label: string; accent?: boolean }) {
  return (
    <div className={`hud-bar${accent ? " accent" : ""}`}>
      <div className="tab" />
      <div className="fill">
        <p className="lbl">{label}</p>
      </div>
    </div>
  );
}

export function Panel({
  title,
  accent = false,
  actions,
  children,
}: {
  title: string;
  accent?: boolean;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="hud-frame border border-line bg-panel">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line">
        <HudBar label={title} accent={accent} />
        {actions ? <div className="flex items-center gap-2 px-3">{actions}</div> : null}
      </div>
      <div className="p-4">{children}</div>
    </section>
  );
}

export function Pill({
  children,
  tone = "neutral",
  title,
}: {
  children: ReactNode;
  tone?: "neutral" | "ok" | "warn" | "danger" | "accent";
  title?: string;
}) {
  const tones = {
    neutral: "border-line2 bg-bg2 text-ink-dim",
    ok: "border-ok/40 bg-ok-bg text-ok",
    warn: "border-warn/40 bg-warn-bg text-warn",
    danger: "border-danger/40 bg-danger-bg text-danger",
    accent: "border-accent-dim bg-accent/15 text-ink",
  };
  return (
    <span
      title={title}
      className={`inline-block rounded-sm border px-[7px] py-[2px] font-mono text-[10.5px] font-bold tracking-wide uppercase ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

/** Marks a number the tool inferred rather than extracted. Required by the
 * honesty rules (§10) anywhere an interpolated work value is shown. */
export function ApproxMark({ title }: { title: string }) {
  return (
    <abbr
      title={title}
      className="cursor-help font-mono text-[10px] text-ink-faint no-underline"
      aria-label={title}
    >
      ~
    </abbr>
  );
}

export function Button({
  children,
  onClick,
  tone = "neutral",
  disabled,
  title,
}: {
  children: ReactNode;
  onClick?: () => void;
  tone?: "neutral" | "accent" | "danger";
  disabled?: boolean;
  title?: string;
}) {
  const tones = {
    neutral: "border-line2 bg-bg2 text-ink-dim hover:border-accent-dim hover:text-ink",
    accent: "border-accent bg-accent text-accent-ink font-semibold hover:opacity-90",
    danger: "border-danger/60 bg-transparent text-danger hover:bg-danger-bg hover:text-ink",
  };
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`cursor-pointer rounded-sm border px-3 py-[7px] font-mono text-[12.5px] transition disabled:cursor-not-allowed disabled:opacity-40 ${tones[tone]}`}
    >
      {children}
    </button>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return (
    <p className="py-6 text-center font-mono text-[13px] text-ink-faint">{children}</p>
  );
}
