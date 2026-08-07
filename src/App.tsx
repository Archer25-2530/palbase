import { useMemo, useState } from "react";
import { compose } from "@sim/compose";
import { analyze } from "@sim/analysis";
import { useBaseStore, shareUrlFor } from "./state/store";
import { gameBuildString, levers, priorityOrder, tables } from "./data/tables";
import { Drawer } from "./components/Drawer";
import { Button, HudBar } from "./components/Hud";
import { DrawerContent } from "./reference/drawers";
import { DRAWER_TITLES, type DrawerId } from "./reference/labels";
import { BaseEditor } from "./views/BaseEditor";
import { HeatMap } from "./views/HeatMap";
import { JobLedger } from "./views/JobLedger";
import { CapabilityMatrix } from "./views/CapabilityMatrix";
import { ContentionGraph } from "./views/ContentionGraph";
import { FixQueue } from "./views/FixQueue";
import type { Fix } from "@sim/analysis";

const TABS = [
  { id: "heatmap", label: "Heat map" },
  { id: "contention", label: "Contention" },
  { id: "matrix", label: "Pal matrix" },
  { id: "ledger", label: "Job ledger" },
  { id: "fixes", label: "Fix queue" },
] as const;

type TabId = (typeof TABS)[number]["id"];

export default function App() {
  const store = useBaseStore();
  const [tab, setTab] = useState<TabId>("heatmap");
  const [drawer, setDrawer] = useState<DrawerId | null>(null);
  const [copied, setCopied] = useState(false);

  const priorityByContext = useMemo(
    () => new Map(priorityOrder.rows.map((r) => [r.context, r.priority])),
    [],
  );

  const speciesNames = useMemo(
    () => new Map(tables.pals.pals.map((p) => [p.id, p.name])),
    [],
  );

  const analysis = useMemo(() => {
    if (store.simError) return null;
    try {
      return analyze(
        compose(store.base, tables),
        store.result,
        levers,
        priorityByContext,
        speciesNames,
      );
    } catch {
      return null;
    }
  }, [store.base, store.result, store.simError, priorityByContext, speciesNames]);

  function applyFix(fix: Fix) {
    if (!fix.apply) return;
    if (fix.apply.type === "fixed-assignment") {
      const { palInstanceId, stationInstanceId, job } = fix.apply;
      store.setFixedAssignment(palInstanceId, { stationInstanceId, job });
    } else if (fix.apply.type === "monitoring-stand") {
      store.setPermission(fix.apply.palInstanceId, fix.apply.job, false);
    }
  }

  async function copyShareLink() {
    try {
      await navigator.clipboard.writeText(shareUrlFor(store.base));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard can be blocked by permissions; surface the URL instead of
      // silently doing nothing.
      window.prompt("Copy this share link:", shareUrlFor(store.base));
    }
  }

  return (
    <div className="min-h-screen bg-bg text-ink">
      <header className="border-b border-line bg-panel2">
        <div className="mx-auto max-w-6xl px-5 py-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <HudBar label="Palworld 1.0 base contention" accent />
              <h1 className="mt-3 font-display text-3xl font-semibold tracking-wide uppercase">
                Pal<span className="text-accent">Base</span>
              </h1>
              <p className="mt-1.5 max-w-xl text-[13.5px] text-ink-dim">
                Simulates the game&rsquo;s fixed work-assignment priority order to predict which stations
                get worked and which sit idle &mdash; then tells you how to fix it.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={copyShareLink}>{copied ? "Copied ✓" : "Share link"}</Button>
              <Button onClick={() => setDrawer("methodology")}>Methodology</Button>
            </div>
          </div>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-5 px-5 py-6 lg:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
        <div className="min-w-0">
          <BaseEditor store={store} onOpenDrawer={setDrawer} />
        </div>

        <div className="min-w-0 space-y-4">
          <nav className="flex flex-wrap gap-1.5" aria-label="Diagnostic views">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                aria-current={tab === t.id ? "page" : undefined}
                className={`cursor-pointer rounded-sm border px-3 py-1.5 font-mono text-[12px] transition ${
                  tab === t.id
                    ? "border-accent bg-accent text-accent-ink font-semibold"
                    : "border-line2 bg-bg2 text-ink-dim hover:border-accent-dim hover:text-ink"
                }`}
              >
                {t.label}
              </button>
            ))}
          </nav>

          {store.loadNotices.length > 0 ? (
            <div className="mb-3 rounded-sm border border-warn/50 bg-warn-bg/50 p-4">
              <p className="font-mono text-[12px] text-warn">
                Your saved base was updated for this build
              </p>
              <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-[13px] text-ink-dim">
                {store.loadNotices.map((notice, i) => (
                  <li key={i}>{notice}</li>
                ))}
              </ul>
              <p className="mt-2">
                <Button onClick={store.dismissLoadNotices}>Dismiss</Button>
              </p>
            </div>
          ) : null}

          {store.simError ? (
            <div className="rounded-sm border border-danger/50 bg-danger-bg/50 p-4">
              <p className="font-mono text-[12px] text-danger">Simulation failed</p>
              <p className="mt-1.5 text-[13px] text-ink-dim">{store.simError}</p>
              <p className="mt-2 text-[13px] text-ink-dim">
                This usually means the base references something this build doesn&rsquo;t have. The
                Base tab lists every structure, including unknown ones, so you can remove the
                offender without losing the rest.
              </p>
            </div>
          ) : !analysis ? (
            <div className="rounded-sm border border-line2 bg-bg2 p-4 text-[13px] text-ink-dim">
              Nothing to analyze yet.
            </div>
          ) : (
            <>
              {tab === "heatmap" ? (
                <HeatMap rows={analysis.heatMap} onOpenDrawer={setDrawer} />
              ) : null}
              {tab === "contention" ? (
                <ContentionGraph
                  edges={analysis.contention}
                  durationSeconds={store.result.durationSeconds}
                />
              ) : null}
              {tab === "matrix" ? (
                <CapabilityMatrix
                  rows={analysis.matrix}
                  ledger={analysis.ledger}
                  onOpenDrawer={setDrawer}
                />
              ) : null}
              {tab === "ledger" ? (
                <JobLedger rows={analysis.ledger} onOpenDrawer={setDrawer} />
              ) : null}
              {tab === "fixes" ? (
                <FixQueue fixes={analysis.fixes} onApply={applyFix} onOpenDrawer={setDrawer} />
              ) : null}
            </>
          )}
        </div>
      </main>

      <footer className="border-t border-line bg-panel2">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 px-5 py-4 font-mono text-[11.5px] text-ink-faint">
          <span>
            Game build: <span className="text-ink-dim">{gameBuildString}</span>
          </span>
          <span className="flex flex-wrap gap-x-3">
            {(Object.keys(DRAWER_TITLES) as DrawerId[]).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => setDrawer(id)}
                className="cursor-pointer text-accent-soft transition hover:text-ink"
              >
                {DRAWER_TITLES[id]}
              </button>
            ))}
          </span>
          <span className="ml-auto">
            Unofficial fan project. Not affiliated with Pocketpair, Inc.
          </span>
        </div>
      </footer>

      <Drawer
        title={drawer ? DRAWER_TITLES[drawer] : ""}
        open={drawer !== null}
        onClose={() => setDrawer(null)}
      >
        {drawer ? <DrawerContent id={drawer} /> : null}
      </Drawer>
    </div>
  );
}
