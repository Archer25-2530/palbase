import type { Fix } from "@sim/analysis";
import { Panel, Pill, Button, EmptyState } from "../components/Hud";
import { DrawerLink } from "../components/Drawer";
import type { DrawerId } from "../reference/labels";

const KIND_LABEL: Record<Fix["kind"], string> = {
  "fixed-assignment": "Fixed assignment",
  "monitoring-stand": "Monitoring stand",
  "add-aura-carrier": "Aura carrier",
  "roster-gap": "Roster gap",
  overstaffed: "Overstaffed",
};

const KIND_TONE: Record<Fix["kind"], "accent" | "warn" | "danger" | "neutral"> = {
  "fixed-assignment": "accent",
  "monitoring-stand": "neutral",
  "add-aura-carrier": "neutral",
  "roster-gap": "danger",
  overstaffed: "warn",
};

export function FixQueue({
  fixes,
  onApply,
  onOpenDrawer,
}: {
  fixes: Fix[];
  onApply: (fix: Fix) => void;
  onOpenDrawer: (id: DrawerId) => void;
}) {
  return (
    <Panel
      title="Fix queue"
      accent
      actions={<span className="font-mono text-[11px] text-ink-faint">{fixes.length} suggestions</span>}
    >
      {fixes.length === 0 ? (
        <EmptyState>
          Nothing to fix &mdash; every station is at or near the throughput its best available worker
          could reach.
        </EmptyState>
      ) : (
        <>
          <p className="mb-3 text-[13px] text-ink-dim">
            Ranked by how much throughput each change would recover. Applying one re-runs the simulation,
            so the list re-ranks as you go. A{" "}
            <DrawerLink onClick={() => onOpenDrawer("priority")}>fixed assignment</DrawerLink> injects at
            priority 4 and short-circuits everything below it.
          </p>
          <div className="space-y-2">
            {fixes.slice(0, 12).map((fix) => (
              <div
                key={fix.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-sm border border-line2 bg-bg2 p-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Pill tone={KIND_TONE[fix.kind]}>{KIND_LABEL[fix.kind]}</Pill>
                    <p className="text-[14px] font-semibold text-ink">{fix.title}</p>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-dim">{fix.detail}</p>
                </div>
                {fix.apply ? (
                  <Button tone="accent" onClick={() => onApply(fix)}>
                    Apply
                  </Button>
                ) : (
                  <span
                    className="self-center font-mono text-[11px] text-ink-faint"
                    title="This one needs a change to your actual roster; PalBase can't apply it for you."
                  >
                    manual
                  </span>
                )}
              </div>
            ))}
          </div>
          {fixes.length > 12 ? (
            <p className="mt-3 font-mono text-[11px] text-ink-faint">
              {fixes.length - 12} more suggestions hidden &mdash; fix the top ones first, the rest will
              re-rank.
            </p>
          ) : null}
        </>
      )}
    </Panel>
  );
}
