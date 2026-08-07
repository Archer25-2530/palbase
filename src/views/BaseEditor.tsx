import { useMemo, useState } from "react";
import type { BaseStore } from "../state/store";
import { pals, palById, structures, structureById, templates } from "../data/tables";
import { Panel, Pill, Button, EmptyState } from "../components/Hud";
import { DrawerLink } from "../components/Drawer";
import type { DrawerId } from "../reference/labels";
import { jobLabel, requirementLabel } from "../reference/labels";
import { JOBS, type Job } from "@sim/types";

const inputClass =
  "rounded-sm border border-line2 bg-bg2 px-2 py-1.5 font-mono text-[12.5px] text-ink outline-none focus:border-accent-dim";

function PalRow({
  store,
  member,
  onOpenDrawer,
}: {
  store: BaseStore;
  member: BaseStore["base"]["roster"][number];
  onOpenDrawer: (id: DrawerId) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const def = palById.get(member.speciesId);
  if (!def) return null;

  const suitedJobs = JOBS.filter(
    (job) => (def.suitability[job] ?? 0) > 0 || member.overrides?.[job] !== undefined,
  );

  return (
    <div className="rounded-sm border border-line2 bg-bg2">
      <div className="flex flex-wrap items-center gap-2 p-2.5">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="cursor-pointer font-mono text-[11px] text-ink-faint hover:text-accent"
          aria-expanded={expanded}
        >
          {expanded ? "▾" : "▸"}
        </button>
        <span className="text-[14px] font-semibold text-ink">{def.name}</span>
        <span className="flex flex-wrap gap-1">
          {suitedJobs.map((job) => {
            const overridden = member.overrides?.[job] !== undefined;
            const level = member.overrides?.[job] ?? def.suitability[job] ?? 0;
            return (
              <span
                key={job}
                title={`${jobLabel(job)} ${level}${overridden ? " (your permanent-level override)" : ""}`}
                className={`rounded-sm border px-1.5 py-0.5 font-mono text-[10.5px] ${
                  overridden
                    ? "border-accent-dim bg-accent/15 text-ink"
                    : "border-line2 bg-panel text-ink-dim"
                }`}
              >
                {jobLabel(job).slice(0, 4)} {level}
              </span>
            );
          })}
        </span>
        {member.fixedAssignment ? (
          <Pill tone="accent" title="Pinned at priority 4">
            pinned
          </Pill>
        ) : null}
        <span className="ml-auto">
          <Button tone="danger" onClick={() => store.removePal(member.id)}>
            Remove
          </Button>
        </span>
      </div>

      {expanded ? (
        <div className="space-y-3 border-t border-line px-3 py-3">
          <div>
            <p className="mb-1.5 font-mono text-[11px] tracking-wide text-ink-faint uppercase">
              Permanent level &mdash; condensing and handbooks only
            </p>
            <p className="mb-2 text-[12px] text-ink-faint">
              Enter what you actually observe on this Pal. PalBase doesn&rsquo;t model{" "}
              <DrawerLink onClick={() => onOpenDrawer("levers")}>how it got there</DrawerLink>. Auras are
              derived from your roster and are not entered here.
            </p>
            <div className="flex flex-wrap gap-2">
              {suitedJobs.map((job) => (
                <label key={job} className="flex items-center gap-1.5">
                  <span className="font-mono text-[11px] text-ink-dim">{jobLabel(job).slice(0, 6)}</span>
                  <input
                    type="number"
                    min={0}
                    max={10}
                    value={member.overrides?.[job] ?? def.suitability[job] ?? 0}
                    onChange={(e) => {
                      const raw = Number(e.target.value);
                      const natural = def.suitability[job] ?? 0;
                      store.setOverride(member.id, job, raw === natural ? null : raw);
                    }}
                    className={`${inputClass} w-14`}
                  />
                </label>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 font-mono text-[11px] tracking-wide text-ink-faint uppercase">
              Monitoring stand &mdash; revoke jobs
            </p>
            <div className="flex flex-wrap gap-2">
              {suitedJobs.map((job) => {
                const allowed = member.permissions?.[job] !== false;
                return (
                  <button
                    key={job}
                    type="button"
                    onClick={() => store.setPermission(member.id, job, !allowed)}
                    className={`cursor-pointer rounded-sm border px-2 py-1 font-mono text-[11px] transition ${
                      allowed
                        ? "border-line2 bg-panel text-ink-dim hover:border-accent-dim"
                        : "border-danger/50 bg-danger-bg text-danger line-through"
                    }`}
                  >
                    {jobLabel(job)}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-1.5 font-mono text-[11px] tracking-wide text-ink-faint uppercase">
              Fixed assignment (priority 4)
            </p>
            <select
              className={inputClass}
              value={
                member.fixedAssignment
                  ? `${member.fixedAssignment.stationInstanceId}::${member.fixedAssignment.job}`
                  : ""
              }
              onChange={(e) => {
                if (!e.target.value) {
                  store.setFixedAssignment(member.id, null);
                  return;
                }
                const [stationInstanceId, job] = e.target.value.split("::");
                store.setFixedAssignment(member.id, { stationInstanceId, job: job as Job });
              }}
            >
              <option value="">Not pinned — follows the priority order</option>
              {store.base.structures.flatMap((placement) => {
                const sdef = structureById.get(placement.structureId);
                if (!sdef) return [];
                return sdef.requiredJobs
                  .filter((job) => (def.suitability[job] ?? 0) > 0 || member.overrides?.[job])
                  .map((job) => (
                    <option key={`${placement.id}::${job}`} value={`${placement.id}::${job}`}>
                      {sdef.name} — {jobLabel(job)}
                    </option>
                  ));
              })}
            </select>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function BaseEditor({
  store,
  onOpenDrawer,
}: {
  store: BaseStore;
  onOpenDrawer: (id: DrawerId) => void;
}) {
  const [palQuery, setPalQuery] = useState("");
  const workerCap = store.base.worldSettings?.workerCap ?? 15;
  const efficiency = store.base.worldSettings?.globalEfficiency ?? 0.75;

  const palMatches = useMemo(() => {
    const q = palQuery.trim().toLowerCase();
    if (!q) return [];
    return pals.pals.filter((p) => p.name.toLowerCase().includes(q)).slice(0, 8);
  }, [palQuery]);

  const overCap = store.base.roster.length > workerCap;

  return (
    <div className="space-y-4">
      <Panel
        title="Base"
        actions={
          <select
            className={inputClass}
            value=""
            onChange={(e) => e.target.value && store.loadTemplate(e.target.value)}
          >
            <option value="">Load a template…</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id} title={t.description}>
                {t.name}
              </option>
            ))}
          </select>
        }
      >
        <label className="block">
          <span className="mb-1 block font-mono text-[11px] tracking-wide text-ink-faint uppercase">
            Base name
          </span>
          <input
            className={`${inputClass} w-full`}
            value={store.base.name}
            onChange={(e) => store.setBase((prev) => ({ ...prev, name: e.target.value }))}
          />
        </label>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <label className="block">
            <span className="mb-1 block font-mono text-[11px] tracking-wide text-ink-faint uppercase">
              Worker cap (world setting)
            </span>
            <input
              type="number"
              min={1}
              max={30}
              className={`${inputClass} w-24`}
              value={workerCap}
              onChange={(e) =>
                store.setBase((prev) => ({
                  ...prev,
                  worldSettings: { ...prev.worldSettings, workerCap: Number(e.target.value) },
                }))
              }
            />
          </label>

          <label className="block">
            <span className="mb-1 block font-mono text-[11px] tracking-wide text-ink-faint uppercase">
              Global efficiency: {efficiency.toFixed(2)}
            </span>
            <input
              type="range"
              min={0.3}
              max={1}
              step={0.05}
              value={efficiency}
              onChange={(e) => store.setGlobalEfficiency(Number(e.target.value))}
              className="w-full accent-[var(--color-accent)]"
            />
            <span className="mt-1 block text-[11.5px] text-ink-faint">
              One acknowledged approximation covering pathing, walk distance, SAN drain, hunger and raid
              interrupts &mdash; none of which are modelable from available data.{" "}
              <DrawerLink onClick={() => onOpenDrawer("methodology")}>Why one number?</DrawerLink>
            </span>
          </label>
        </div>
      </Panel>

      <Panel
        title="Roster"
        actions={
          <span className={`font-mono text-[11px] ${overCap ? "text-danger" : "text-ink-faint"}`}>
            {store.base.roster.length} / {workerCap} workers
          </span>
        }
      >
        {overCap ? (
          <p className="mb-3 rounded-sm border border-danger/40 bg-danger-bg/40 p-2 text-[12.5px] text-danger">
            Roster exceeds the worker cap. The game won&rsquo;t let all of these work at once, so the
            simulation below is optimistic.
          </p>
        ) : null}

        <div className="relative mb-3">
          <input
            className={`${inputClass} w-full`}
            placeholder="Search Pals to add…"
            value={palQuery}
            onChange={(e) => setPalQuery(e.target.value)}
          />
          {palMatches.length > 0 ? (
            <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-sm border border-line2 bg-panel shadow-xl">
              {palMatches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    store.addPal(p.id);
                    setPalQuery("");
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-[13px] transition hover:bg-accent/10"
                >
                  <span className="text-ink">{p.name}</span>
                  <span className="font-mono text-[10.5px] text-ink-faint">
                    {JOBS.filter((j) => (p.suitability[j] ?? 0) > 0)
                      .map((j) => `${jobLabel(j).slice(0, 4)}${p.suitability[j]}`)
                      .join(" ") || "no work suitability"}
                  </span>
                </button>
              ))}
            </div>
          ) : null}
        </div>

        {store.base.roster.length === 0 ? (
          <EmptyState>No Pals yet. Search above, or load a template.</EmptyState>
        ) : (
          <div className="space-y-2">
            {store.base.roster.map((member) => (
              <PalRow key={member.id} store={store} member={member} onOpenDrawer={onOpenDrawer} />
            ))}
          </div>
        )}
      </Panel>

      <Panel
        title="Structures"
        actions={
          <select
            className={inputClass}
            value=""
            onChange={(e) => e.target.value && store.addStructure(e.target.value)}
          >
            <option value="">Add a structure…</option>
            {structures.structures.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        }
      >
        {store.base.structures.length === 0 ? (
          <EmptyState>No structures yet. Add one above, or load a template.</EmptyState>
        ) : (
          <div className="space-y-1.5">
            {store.base.structures.map((placement) => {
              const def = structureById.get(placement.structureId);
              // Render a row even when the id resolves to nothing, so an
              // unknown structure can always be removed. Returning null here
              // is what made a stale saved base unrecoverable: the sim threw
              // on the id, every view went blank, and the one row that could
              // have fixed it was invisible.
              if (!def)
                return (
                  <div
                    key={placement.id}
                    className="flex flex-wrap items-center gap-2 rounded-sm border border-danger/50 bg-danger-bg/50 px-2.5 py-2"
                  >
                    <span className="text-[13.5px] text-danger">Unknown structure</span>
                    <span className="font-mono text-[11px] text-ink-faint">
                      {placement.structureId} &middot; not in this build&rsquo;s structure table
                    </span>
                    <span className="ml-auto">
                      <Button tone="danger" onClick={() => store.removeStructure(placement.id)}>
                        Remove
                      </Button>
                    </span>
                  </div>
                );
              return (
                <div
                  key={placement.id}
                  className="flex flex-wrap items-center gap-2 rounded-sm border border-line2 bg-bg2 px-2.5 py-2"
                >
                  <span className="text-[13.5px] text-ink">{def.name}</span>
                  <span className="font-mono text-[11px] text-ink-faint">
                    {requirementLabel(def.requiredJobs, def.jobRequirementMode)} &middot; {def.slots} slot
                    {def.slots === 1 ? "" : "s"}
                    {def.tierMultiplier > 1 ? ` · ${def.tierMultiplier}× tier` : ""}
                  </span>
                  <span className="ml-auto">
                    <Button tone="danger" onClick={() => store.removeStructure(placement.id)}>
                      Remove
                    </Button>
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </Panel>
    </div>
  );
}
