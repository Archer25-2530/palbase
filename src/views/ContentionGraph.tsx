import type { ContentionGraphEdge } from "@sim/analysis";
import { Panel, EmptyState } from "../components/Hud";

export function ContentionGraph({
  edges,
  durationSeconds,
}: {
  edges: ContentionGraphEdge[];
  durationSeconds: number;
}) {
  const maxLost = edges.reduce((max, e) => Math.max(max, e.secondsLost), 0);

  return (
    <Panel title="Contention graph">
      <p className="mb-3 text-[13px] text-ink-dim">
        Directed station-to-station poaching: which station lost a worker to which other station, and how
        much idle time that caused. This is the causal layer under every red cell in the heat map.
      </p>
      {edges.length === 0 ? (
        <EmptyState>
          No poaching detected. Every Pal that started a job kept it &mdash; either your base has no
          contention, or nobody is doing anything.
        </EmptyState>
      ) : (
        <div className="space-y-2">
          {edges.map((edge) => (
            <div
              key={`${edge.from}->${edge.to}`}
              className="rounded-sm border border-line2 bg-bg2 p-3"
            >
              <div className="flex flex-wrap items-center gap-2 text-[13px]">
                <span className="font-semibold text-danger">{edge.fromName}</span>
                <span className="font-mono text-ink-faint">
                  {edge.cause === "shared-pool"
                    ? "competes for the same workers as"
                    : edge.cause === "poached"
                      ? "loses its worker to a higher-priority job at"
                      : "was abandoned mid-run for"}
                </span>
                <span className="font-semibold text-ink">{edge.toName}</span>
              </div>
              <p className="mt-1 text-[12px] text-ink-faint">
                {edge.cause === "shared-pool"
                  ? "Same job, not enough suited Pals to staff both. Adding a station won't help; adding a Pal will."
                  : edge.cause === "poached"
                    ? "The priority order ranks the other station's job higher, so this one never gets staffed. A fixed assignment overrides it."
                    : "A worker left this station partway through the cycle when another queue refilled."}
              </p>
              <div className="mt-2 flex items-center gap-3">
                <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-panel2">
                  <div
                    className="h-full bg-danger"
                    style={{ width: `${maxLost > 0 ? (edge.secondsLost / maxLost) * 100 : 0}%` }}
                  />
                </div>
                <span className="font-mono text-[11.5px] whitespace-nowrap text-ink-faint">
                  {edge.eventCount}&times; &middot; {((edge.secondsLost / durationSeconds) * 100).toFixed(0)}% of
                  the cycle dark
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </Panel>
  );
}
