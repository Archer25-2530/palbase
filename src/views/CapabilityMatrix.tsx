import type { MatrixRow, JobLedgerRow, MatrixCellState } from "@sim/analysis";
import { Panel, EmptyState } from "../components/Hud";
import { DrawerLink } from "../components/Drawer";
import type { DrawerId } from "../reference/labels";
import { jobLabel } from "../reference/labels";
import { JOBS } from "@sim/types";

const CELL_STYLE: Record<MatrixCellState, string> = {
  wins: "bg-ok-bg text-ok border-ok/40",
  outranked: "bg-warn-bg/60 text-warn border-warn/30",
  starved: "bg-danger-bg/50 text-danger border-danger/30",
  none: "bg-transparent text-ink-faint/30 border-transparent",
};

const CELL_TITLE: Record<MatrixCellState, string> = {
  wins: "Wins assignment — this is where the Pal actually spends its time",
  outranked: "Suited, but a higher-priority job pulls this Pal away",
  starved: "Suited, but no station at this base demands the job",
  none: "No suitability",
};

export function CapabilityMatrix({
  rows,
  ledger,
  onOpenDrawer,
}: {
  rows: MatrixRow[];
  ledger: JobLedgerRow[];
  onOpenDrawer: (id: DrawerId) => void;
}) {
  const priorityByJob = new Map(ledger.map((r) => [r.job, r.priority]));

  return (
    <Panel title="Pal capability matrix">
      {rows.length === 0 ? (
        <EmptyState>Add Pals to your roster to see what they can and can&rsquo;t reach.</EmptyState>
      ) : (
        <>
          <p className="mb-3 text-[13px] text-ink-dim">
            Column headers carry the{" "}
            <DrawerLink onClick={() => onOpenDrawer("priority")}>priority number</DrawerLink>. Values show
            effective level after auras &mdash; a <span className="text-accent">+1</span> means an aura
            carrier in your roster is supplying it.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] border-collapse text-[13px]">
              <thead>
                <tr>
                  <th className="border-b border-line px-2 py-2 text-left font-mono text-[11px] tracking-wide text-ink-faint uppercase">
                    Pal
                  </th>
                  {JOBS.map((job) => (
                    <th
                      key={job}
                      className="border-b border-line px-1 py-2 text-center align-bottom"
                      title={jobLabel(job)}
                    >
                      <span className="block font-mono text-[10px] leading-tight text-ink-faint">
                        {jobLabel(job).slice(0, 9)}
                      </span>
                      <span
                        className={`mt-0.5 block font-mono text-[11px] font-bold ${
                          priorityByJob.get(job) === 19 ? "text-danger" : "text-accent-soft"
                        }`}
                      >
                        {priorityByJob.get(job) ?? "—"}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.palInstanceId}>
                    <td className="border-b border-line/40 px-2 py-1.5 whitespace-nowrap">
                      <span className="text-ink">{row.displayName}</span>
                      {row.isAuraCarrierFor.length > 0 ? (
                        <span
                          className="ml-1.5 font-mono text-[10px] text-accent"
                          title={`Aura source: +1 ${row.isAuraCarrierFor
                            .map(jobLabel)
                            .join(", ")} for every other Pal at this base`}
                        >
                          ✦aura
                        </span>
                      ) : null}
                    </td>
                    {row.cells.map((cell) => (
                      <td key={cell.job} className="border-b border-line/40 px-1 py-1.5 text-center">
                        <span
                          title={`${jobLabel(cell.job)}: ${CELL_TITLE[cell.state]}${
                            cell.auraBonus > 0 ? ` (${cell.naturalLevel} +${cell.auraBonus} aura)` : ""
                          }${cell.permitted ? "" : " — revoked via Monitoring Stand"}`}
                          className={`inline-block min-w-7 rounded-sm border px-1.5 py-0.5 font-mono text-[12px] ${
                            CELL_STYLE[cell.state]
                          } ${cell.permitted ? "" : "line-through opacity-50"}`}
                        >
                          {cell.level > 0 ? cell.level : "·"}
                          {cell.auraBonus > 0 ? (
                            <span className="text-accent">+</span>
                          ) : null}
                        </span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-4 border-t border-line pt-3 font-mono text-[11px] text-ink-faint">
            <span>Legend:</span>
            {(["wins", "outranked", "starved"] as MatrixCellState[]).map((state) => (
              <span key={state} className="flex items-center gap-1.5">
                <span className={`inline-block h-3 w-3 rounded-[2px] border ${CELL_STYLE[state]}`} />
                {CELL_TITLE[state].split(" — ")[0]}
              </span>
            ))}
          </div>
        </>
      )}
    </Panel>
  );
}
