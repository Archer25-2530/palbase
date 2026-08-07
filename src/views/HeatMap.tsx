import type { HeatMapRow } from "@sim/analysis";
import { Panel, Pill, EmptyState } from "../components/Hud";
import { DrawerLink } from "../components/Drawer";
import type { DrawerId } from "../reference/labels";
import { requirementLabel } from "../reference/labels";

const STATE_META = {
  "at-capacity": { label: "At capacity", tone: "ok" as const, color: "var(--color-ok)" },
  partial: { label: "Partial", tone: "warn" as const, color: "var(--color-warn)" },
  "wrong-pal": { label: "Wrong Pal", tone: "warn" as const, color: "var(--color-gold)" },
  abandoned: { label: "Abandoned", tone: "danger" as const, color: "var(--color-danger)" },
};

function OccupancyStrip({ row }: { row: HeatMapRow }) {
  return (
    <div
      className="relative flex h-6 w-full overflow-hidden rounded-sm border border-line2 bg-bg2"
      role="img"
      aria-label={`Occupancy across the production cycle: ${row.bands
        .map((b) => `${b.occupantCount} of ${row.slots} workers`)
        .join(", ")}`}
    >
      {row.bands.map((band, i) => {
        const width = `${Math.max(0, (band.end - band.start) * 100)}%`;
        const fill = row.slots > 0 ? band.occupantCount / row.slots : 0;
        const background =
          band.occupantCount === 0
            ? "transparent"
            : `color-mix(in oklch, ${
                fill >= 1 ? "var(--color-ok)" : "var(--color-warn)"
              } ${Math.round(35 + fill * 55)}%, transparent)`;
        return (
          <div
            key={i}
            style={{ width, background }}
            title={`${band.occupantCount} / ${row.slots} slots filled`}
            className={band.occupantCount === 0 ? "border-r border-line/40" : ""}
          />
        );
      })}
    </div>
  );
}

export function HeatMap({
  rows,
  onOpenDrawer,
}: {
  rows: HeatMapRow[];
  onOpenDrawer: (id: DrawerId) => void;
}) {
  return (
    <Panel
      title="Station heat map"
      accent
      actions={
        <span className="font-mono text-[11px] text-ink-faint">
          worst first &middot; {rows.length} stations
        </span>
      }
    >
      {rows.length === 0 ? (
        <EmptyState>Add structures to your base to see which ones actually get worked.</EmptyState>
      ) : (
        <>
          <p className="mb-3 text-[13px] text-ink-dim">
            Each row is one station across a{" "}
            <DrawerLink onClick={() => onOpenDrawer("methodology")}>
              normalized production cycle
            </DrawerLink>
            , not a clock. Cell shade is slot occupancy; the percentage on the right is realized
            throughput divided by what the best-suited Pal in your roster could achieve &mdash; so a
            station staffed the whole time by a weak crafter still reads as{" "}
            <DrawerLink onClick={() => onOpenDrawer("scaling")}>wrong Pal</DrawerLink>.
          </p>
          <div className="space-y-2">
            {rows.map((row) => (
              <div
                key={row.stationInstanceId}
                className="grid grid-cols-[minmax(140px,1.4fr)_2.5fr_auto] items-center gap-3 border-b border-line/40 pb-2 last:border-0"
              >
                <div className="min-w-0">
                  <p className="truncate text-[14px] font-semibold text-ink">{row.name}</p>
                  <p className="mt-0.5 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-ink-faint">
                    <span>
                      {requirementLabel(row.requiredJobs, row.jobRequirementMode)} &middot; {row.slots} slot
                      {row.slots === 1 ? "" : "s"}
                    </span>
                  </p>
                </div>
                <OccupancyStrip row={row} />
                <div className="flex items-center gap-2 justify-self-end">
                  <span
                    className="w-12 text-right font-mono text-[13px] font-bold"
                    style={{ color: STATE_META[row.state].color }}
                  >
                    {(row.throughputRatio * 100).toFixed(0)}%
                  </span>
                  <Pill tone={STATE_META[row.state].tone}>{STATE_META[row.state].label}</Pill>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-3 font-mono text-[11px] text-ink-faint">
            <span>Legend:</span>
            {Object.entries(STATE_META).map(([key, meta]) => (
              <span key={key} className="flex items-center gap-1.5">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-[2px]"
                  style={{ background: meta.color }}
                />
                {meta.label}
              </span>
            ))}
          </div>
        </>
      )}
    </Panel>
  );
}
