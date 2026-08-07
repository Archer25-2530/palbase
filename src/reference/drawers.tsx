import { JOBS, type Job } from "@sim/types";
import { allTableMeta, levers, palById, priorityOrder, structures, workValueCurves } from "../data/tables";
import { workValueForLevel } from "@sim/workValue";
import { jobLabel, requirementLabel, type DrawerId } from "./labels";

const th = "border-b border-line px-2 py-1.5 text-left font-mono text-[11px] uppercase tracking-wide text-ink-faint";
const td = "border-b border-line/50 px-2 py-1.5 align-top";

function PriorityDrawer() {
  return (
    <div className="space-y-4">
      <p>
        Source: <code className="font-mono text-xs text-accent-soft">UPalGameSetting.WorkTypeAssignPriorityOrder</code>.{" "}
        <strong className="text-ink">Lower number wins.</strong> This order is fixed globally and never
        varies with a Pal&rsquo;s level, star rank, or passives &mdash; level only affects how fast a Pal
        finishes the job it already chose.
      </p>
      <p className="rounded-sm border border-warn/40 bg-warn-bg/40 p-3 text-[13px] text-ink-dim">
        A job can occupy several rows depending on context. Mining at a Site (15) is a different row from
        mining a world spawn (14). That&rsquo;s why the simulator keys tasks by context, not by job name.
      </p>
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr>
            <th className={th}>#</th>
            <th className={th}>Task</th>
            <th className={th}>Suitability used</th>
          </tr>
        </thead>
        <tbody>
          {priorityOrder.rows.map((row) => (
            <tr key={row.context} className={row.priority === 19 ? "text-danger" : undefined}>
              <td className={`${td} font-mono font-bold`}>{row.priority}</td>
              <td className={`${td} text-ink`}>{row.label}</td>
              <td className={`${td} font-mono text-xs`}>{row.job ? jobLabel(row.job) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[13px]">
        <strong className="text-danger">Cooling is dead last at 19.</strong> Any Pal with Cooling plus
        anything else will effectively never cool. This is the single most common base failure.
      </p>
      <p className="text-[13px]">
        The Pal Labor Research Lab is <em>not</em> its own row. Researchers inherit the priority of
        whatever suitability the research subject uses, so Handiwork research competes at 13 with every
        bench in the base &mdash; and always loses.
      </p>
      <p className="text-[12px] text-ink-faint">{priorityOrder.meta.notes}</p>
    </div>
  );
}

function ScalingDrawer() {
  const sampleLevels = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  return (
    <div className="space-y-4">
      <p>
        Work value scaling is <strong className="text-ink">nonlinear and differs per job</strong>. This is
        the most counterintuitive fact about 1.0 bases: a Lv6 Handiwork and a Lv6 Mining are not
        comparable quantities.
      </p>
      <p className="rounded-sm border border-warn/40 bg-warn-bg/40 p-3 text-[13px] text-ink-dim">
        Only the level 5 and level 10 anchors are publicly confirmed. Everything between them is
        interpolated with the power curve <code className="font-mono text-xs">value(L) = a &times; L^b</code>,
        chosen because it passes through both anchors and stays monotonic &mdash; not because it&rsquo;s
        known to match the game&rsquo;s real curve. Treat the in-between numbers as approximations.
      </p>
      {workValueCurves.groups.map((group) => (
        <div key={group.id} className="space-y-2">
          <h3 className="font-display text-xs tracking-[1.2px] text-ink uppercase">
            {group.jobs.map((j) => jobLabel(j)).join(", ")}
            {group.confidence === "unverified" ? (
              <span className="ml-2 font-mono text-[10px] normal-case text-danger">
                no confirmed anchors — placeholder curve
              </span>
            ) : null}
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] border-collapse text-[12px]">
              <thead>
                <tr>
                  <th className={th}>Level</th>
                  {sampleLevels.map((l) => (
                    <th key={l} className={`${th} text-right`}>{l}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className={`${td} font-mono text-ink-faint`}>Value</td>
                  {sampleLevels.map((l) => {
                    const confirmed = l === 5 || l === 10;
                    return (
                      <td
                        key={l}
                        className={`${td} text-right font-mono ${confirmed ? "font-bold text-ink" : "text-ink-faint"}`}
                        title={confirmed ? "Confirmed anchor point" : "Interpolated — approximate"}
                      >
                        {Math.round(workValueForLevel(group.jobs[0], l, workValueCurves.groups))}
                        {confirmed ? "" : "~"}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      ))}
      <p className="text-[13px]">
        <strong className="text-ink">Transporting and Farming are excluded.</strong> Transporting level
        raises carry capacity per trip, not speed, and work-speed modifiers don&rsquo;t affect it at all.
        Farming level barely moves output &mdash; the species-specific drop pool decides what a Pal
        produces, and no Ranch level makes a Pal drop something outside its pool.
      </p>
    </div>
  );
}

function LeadersDrawer() {
  const carrierByJob = new Map(levers.auraCarriers.map((c) => [c.job, c.palId]));
  const leadersByJob = new Map<Job, string[]>();
  for (const leader of levers.leaders) {
    leadersByJob.set(leader.job, [...(leadersByJob.get(leader.job) ?? []), leader.palId]);
  }
  const ceilings: Record<Job, number> = {
    Kindling: 8, Watering: 8, Planting: 8, GeneratingElectricity: 8, Handiwork: 8,
    Gathering: 8, Lumbering: 8, Mining: 8, MedicineProduction: 8, Cooling: 8,
    Transporting: 7, Farming: 4,
  };

  return (
    <div className="space-y-4">
      <p>
        Suitability runs 1&ndash;10, but <strong className="text-ink">nothing is naturally 10</strong>. 10
        is an investment ceiling reached through condensing and handbooks, not a stat you&rsquo;ll find in
        the wild.
      </p>
      <table className="w-full border-collapse text-[13px]">
        <thead>
          <tr>
            <th className={th}>Job</th>
            <th className={th}>Natural cap</th>
            <th className={th}>Leader</th>
            <th className={th}>Aura carrier</th>
          </tr>
        </thead>
        <tbody>
          {JOBS.map((job) => (
            <tr key={job}>
              <td className={`${td} text-ink`}>{jobLabel(job)}</td>
              <td className={`${td} font-mono`}>{ceilings[job]}</td>
              <td className={td}>
                {(leadersByJob.get(job) ?? []).map((id) => palById.get(id)?.name ?? id).join(" / ") || "—"}
              </td>
              <td className={`${td} text-accent-soft`}>
                {(() => {
                  const id = carrierByJob.get(job);
                  return id ? (palById.get(id)?.name ?? id) : "—";
                })()}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[13px]">
        An aura is a flat <strong className="text-ink">+1</strong> to that job for every{" "}
        <em>other</em> Pal at the base, clamped at 10. The carrier gets no bonus from its own aura,
        duplicates don&rsquo;t stack, and an aura never grants a job a Pal has no suitability for.
        PalBase derives auras from roster membership &mdash; you never enter them by hand.
      </p>
    </div>
  );
}

function StructuresDrawer() {
  return (
    <div className="space-y-4">
      <p className="rounded-sm border border-warn/40 bg-warn-bg/40 p-3 text-[13px] text-ink-dim">
        Operating requirements and tier multipliers are read per-structure from the source data.
        Worker slots marked <span className="font-mono text-warn">?</span> are an assumption &mdash;
        the source publishes no worker cap for that structure.{" "}
        <code className="font-mono text-xs">workload</code> is a hand-tuned relative unit except on
        plantations, where a real work amount is published.
      </p>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] border-collapse text-[13px]">
          <thead>
            <tr>
              <th className={th}>Structure</th>
              <th className={th}>Requires</th>
              <th className={th}>Slots</th>
              <th className={th}>Tier &times;</th>
              <th className={th}>Workload</th>
            </tr>
          </thead>
          <tbody>
            {structures.structures.map((s) => (
              <tr key={s.id}>
                <td className={`${td} text-ink`}>{s.name}</td>
                <td className={`${td} font-mono text-xs`}>
                  {s.requiredJobs.length
                    ? requirementLabel(s.requiredJobs, s.jobRequirementMode)
                    : "—"}
                  {Object.entries(s.minimumSuitability ?? {}).map(([job, level]) => (
                    <span
                      key={job}
                      className="text-gold"
                      title={`A Pal below ${jobLabel(job as Job)} ${level} cannot be assigned here at all`}
                    >
                      {" "}
                      &ge;{level}
                    </span>
                  ))}
                </td>
                <td className={`${td} font-mono`}>
                  {s.slots}
                  {s.slotsSourced === false ? (
                    <span className="text-warn" title="Assumed — source publishes no worker cap">
                      {" "}?
                    </span>
                  ) : null}
                </td>
                <td className={`${td} font-mono ${s.tierMultiplier > 1 ? "text-gold" : ""}`}>
                  {s.tierMultiplier}&times;
                </td>
                <td className={`${td} font-mono text-ink-faint`}>{s.workload}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[13px]">
        <strong className="text-ink">Slot counts matter.</strong> An assembly line takes 3 Pals; the
        Ancient Material Synthesizer takes exactly 1. A station running 1 of 3 slots is at a third of
        capacity and is scored that way.
      </p>
      <p className="text-[13px]">
        <strong className="text-ink">Multi-requirement stations</strong> assign under <em>each</em>{" "}
        required job independently rather than under a merged priority. Plantations are the clearest
        case: Planting and Watering to grow the crop, then Gathering to harvest it &mdash; three
        separate competitions, at priorities 11, 11 and 10.
      </p>
      <p className="text-[13px]">
        <strong className="text-ink">The suitability a station needs is often not the one you&rsquo;d
        guess.</strong> Cooking stations run on Kindling, not Handiwork. Mill and Crusher run on
        Watering. The Ancient Material Synthesizer runs on Lumbering/Mining, which puts it at priority
        15 with the mining and logging sites rather than at 13 with the workbenches. Every entry in
        the table above is read from the structure&rsquo;s own operating requirement, not from the
        Handiwork cost of building it.
      </p>
    </div>
  );
}

function LeversDrawer() {
  return (
    <div className="space-y-4">
      <h3 className="font-display text-xs tracking-[1.2px] text-ink uppercase">Pair combos</h3>
      <p className="text-[13px]">
        Pair combos are <strong className="text-ink">not auras</strong>. They&rsquo;re work-speed
        multipliers between two specific Pals and live in the buffs term of the throughput formula,
        never in the level stack.
      </p>
      {levers.pairCombos.map((combo) => (
        <div key={combo.id} className="rounded-sm border border-line2 bg-bg2 p-3">
          <p className="font-mono text-xs text-accent-soft">
            {combo.pals.map((id) => palById.get(id)?.name ?? id).join(" + ")}
          </p>
          <p className="mt-1 text-[13px]">{combo.description}</p>
        </div>
      ))}

      <h3 className="pt-2 font-display text-xs tracking-[1.2px] text-ink uppercase">Debuffs</h3>
      {levers.debuffs.map((debuff) => (
        <div key={debuff.id} className="rounded-sm border border-danger/40 bg-danger-bg/40 p-3">
          <p className="font-mono text-xs text-danger">{palById.get(debuff.palId)?.name ?? debuff.palId}</p>
          <p className="mt-1 text-[13px]">{debuff.description}</p>
        </div>
      ))}

      <h3 className="pt-2 font-display text-xs tracking-[1.2px] text-ink uppercase">Permanent levels</h3>
      <p className="text-[13px]">
        PalBase deliberately doesn&rsquo;t model <em>how</em> a Pal reached a level. Condensation is a
        random walk &mdash; each rank raises one game-chosen suitability, and only max rank at 48 copies
        raises all of them &mdash; and handbooks are a shop purchase. Neither is worth simulating. Enter
        what you observe on the Pal.
      </p>

      <h3 className="pt-2 font-display text-xs tracking-[1.2px] text-ink uppercase">Throughput formula</h3>
      <pre className="overflow-x-auto rounded-sm border border-line2 bg-bg2 p-3 font-mono text-[12px] text-ink-dim">
{`Time (seconds) = (Workload × 100) / (Work Speed × Buffs × Research)`}
      </pre>
      <p className="text-[13px]">
        Buffs stack multiplicatively; each buff building contributes +20%.
      </p>
    </div>
  );
}

function MethodologyDrawer() {
  return (
    <div className="space-y-4">
      <p>
        PalBase is built on second-hand data. Every table below lists where it came from and when it was
        retrieved, so a recommendation you disagree with can be traced to its source rather than taken on
        faith.
      </p>
      {allTableMeta.map(({ label, meta }) => (
        <div key={label} className="rounded-sm border border-line2 bg-bg2 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="font-display text-xs tracking-[1.2px] text-ink uppercase">{label}</h3>
            <span
              className={`font-mono text-[10.5px] uppercase ${
                meta.confidence === "good"
                  ? "text-ok"
                  : meta.confidence === "medium"
                    ? "text-warn"
                    : "text-danger"
              }`}
            >
              {meta.confidence}
            </span>
          </div>
          <p className="mt-1 font-mono text-[11.5px] text-ink-faint">
            {meta.source} &middot; retrieved {meta.retrieved} &middot; build {meta.buildString}
          </p>
          {meta.notes ? <p className="mt-2 text-[12.5px] text-ink-dim">{meta.notes}</p> : null}
        </div>
      ))}

      <h3 className="pt-2 font-display text-xs tracking-[1.2px] text-ink uppercase">
        What this tool does not model
      </h3>
      <p className="text-[13px]">
        Pathing, walk distance, SAN drain, hunger interrupts, and raid interrupts can&rsquo;t be derived
        from available data. Rather than build five bad models for them, PalBase applies a single tunable{" "}
        <strong className="text-ink">global efficiency</strong> coefficient (default 0.75) covering all
        unmodeled overhead. One acknowledged fudge factor beats five fabricated precisions.
      </p>
      <p className="text-[13px]">
        The heat map&rsquo;s horizontal axis is a <strong className="text-ink">normalized production
        cycle, not a clock</strong>. The claim &ldquo;this station goes dark and stays dark&rdquo;
        survives an imperfect simulation. &ldquo;It goes dark at 3:40&rdquo; does not.
      </p>
      <p className="text-[13px]">
        Distance is not modeled, so when two stations tie on priority the simulator breaks the tie
        deterministically by station id. That&rsquo;s a stated assumption, not extracted behavior.
      </p>
    </div>
  );
}

export function DrawerContent({ id }: { id: DrawerId }) {
  switch (id) {
    case "priority":
      return <PriorityDrawer />;
    case "scaling":
      return <ScalingDrawer />;
    case "leaders":
      return <LeadersDrawer />;
    case "structures":
      return <StructuresDrawer />;
    case "levers":
      return <LeversDrawer />;
    case "methodology":
      return <MethodologyDrawer />;
  }
}
