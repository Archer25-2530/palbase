import { useEffect, type ReactNode } from "react";

export function Drawer({
  title,
  open,
  onClose,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-black/60"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="hud-frame relative flex h-full w-full max-w-2xl flex-col overflow-hidden border-l border-line2 bg-panel shadow-2xl"
      >
        <header className="flex items-center justify-between border-b border-line px-4 py-3">
          <h2 className="font-display text-sm font-medium tracking-[1.4px] text-ink uppercase">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-sm border border-line2 bg-bg2 px-3 py-1 font-mono text-xs text-ink-dim transition hover:border-accent-dim hover:text-ink"
          >
            Close (Esc)
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-4 py-4 text-sm text-ink-dim">
          {children}
        </div>
      </aside>
    </div>
  );
}

/** A clickable reference to a drawer, used inline in explanatory copy so
 * reference material stays one click from the loop instead of living on
 * its own routed page (§9). */
export function DrawerLink({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer border-b border-dotted border-accent-dim text-accent transition hover:text-ink"
    >
      {children}
    </button>
  );
}
