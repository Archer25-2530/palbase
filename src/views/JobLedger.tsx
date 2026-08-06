import type { JobLedgerRow } from "@sim/analysis";
import { Panel, Pill } from "../components/Hud";
import { DrawerLink } from "../components/Drawer";
import type { DrawerId } from "../reference/labels";
import { jobLabel } from "../reference/labels";

const th = "border-b border-line px-2 py-2 text-left font-mono text-[11px] uppercase tracking-wide text-ink-faint";
const td = "border-b border-line/40 px-2 py-2";

export function JobLedger({
  rows,
  onOpenDrawer,
}: {
  rows: JobLedgerRow[];
  onOpenDrawer: (id: DrawerId) => void;
}) {
  return (
    <Panel title="Job ledger">
      <p className="mb-3 text-[13px] text-ink-dim">
        Demand from your structures against effective supply from your roster, after auras. This is the
        view that answers &ldquo;is Cooling covered at all&rdquo; &mdash; a question the heat map and the
        matrix both leave implicit.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-[13px]">
          <thead>
            <tr>
              <th className={th}>Job</th>
              <th className={th}>
                <DrawerLink onClick={() => onOpenDrawer("priority")}>Priority</DrawerLink>
              </th>
              <th className={th}>Demand (slots)</th>
              <th className={th}>Supply (Pals)</th>
              <th className={th}>Best level</th>
              <th className={th}>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const idle = row.demandSlots === 0 && row.supplyPals > 0;
              return (
                <tr key={row.job} className={row.uncovered ? "bg-danger-bg/30" : undefined}>
                  <td className={`${td} text-ink`}>{jobLabel(row.job)}</td>
                  <td className={`${td} font-mono ${row.priority === 19 ? "font-bold text-danger" : "text-ink-dim"}`}>
                    {row.priority ?? "—"}
                  </td>
                  <td className={`${td} font-mono`}>{row.demandSlots}</td>
                  <td className={`${td} font-mono`}>
                    {row.supplyPals}
                    {row.outrankedPals > 0 ? (
                      <span
                        className="ml-1.5 text-[11px] text-warn"
                        title={`${row.outrankedPals} of them spend most of their time on a higher-priority job`}
                      >
                        ({row.outrankedPals} pulled away)
                      </span>
                    ) : null}
                  </td>
                  <td className={`${td} font-mono`}>{row.bestLevel || "—"}</td>
                  <td className={td}>
                    {row.uncovered ? (
                      <Pill tone="danger">Uncovered</Pill>
                    ) : row.demandSlots === 0 && row.supplyPals === 0 ? (
                      <span className="font-mono text-[11px] text-ink-faint">n/a</span>
                    ) : idle ? (
                      <Pill tone="neutral">No demand</Pill>
                    ) : row.outrankedPals === row.supplyPals && row.supplyPals > 0 ? (
                      <Pill tone="warn">All outranked</Pill>
                    ) : (
                      <Pill tone="ok">Covered</Pill>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-[12px] text-ink-faint">
        Levels are not comparable across columns &mdash; a Lv6 Handiwork and a Lv6 Mining are different
        quantities. See the{" "}
        <DrawerLink onClick={() => onOpenDrawer("scaling")}>scaling curves</DrawerLink>.
      </p>
    </Panel>
  );
}
