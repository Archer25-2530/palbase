import type { Job, PriorityRow } from "./types";
import type { BaseState, PalInstance, StationInstance } from "./state";
import type {
  AssignmentSegment,
  ContentionEdge,
  OccupancyInterval,
  PalResult,
  SimResult,
  StationResult,
} from "./result";
import { contextForJob, defaultCategoryForJob } from "./context";
import { getWorkRate, type WorkValueGroup } from "./workValue";

export interface SimConfig {
  priorityOrder: PriorityRow[];
  workValueCurves: WorkValueGroup[];
  globalEfficiency: number;
  /** Simulated window in seconds. The brief's fixtures observe a 10-minute
   * (600s) window; the UI normalizes this onto a 0-1 axis for display and
   * must never render it as a literal clock (§10). */
  durationSeconds: number;
}

const EPS = 1e-9;

/** A station may publish a hard suitability floor (the Ancient Power
 * Generator needs Generating Electricity 6). Below it a Pal cannot be
 * assigned at all — not by the priority order, and not by a fixed
 * assignment either, since the game refuses the placement outright.
 * Checked against effective level, so a base-wide aura counts toward it.
 * Shared with analysis.ts, which has to apply the same gate when proposing
 * fixes or it recommends placements the engine silently drops. */
export function meetsMinimum(pal: PalInstance, job: Job, station: StationInstance): boolean {
  const min = station.minimumSuitability?.[job];
  if (min === undefined) return true;
  return (pal.effectiveLevel[job] ?? 0) >= min;
}

/**
 * One independently-staffed pool of seats at a station, with its own slot
 * cap and its own workload queue.
 *
 * A station's `requiredJobs` does NOT map one-to-one onto these. Under
 * `jobRequirementMode: "all"` each job is its own pool — a plantation runs
 * planting, watering and harvesting as three concurrent tasks. Under "any"
 * every job shares a single pool, because the jobs are alternatives: the
 * Ancient Material Synthesizer seats one Pal who is doing *either* Lumbering
 * *or* Mining, and filling that seat does not leave a second one open.
 *
 * Collapsing the two cases into "one key per required job" is what made the
 * Synthesizer seat two Pals and produce double its real output.
 */
interface SlotGroup {
  key: string;
  stationInstanceId: string;
  /** Suitabilities that can fill a seat here. One entry under "all". */
  jobs: Job[];
}

interface Candidate {
  key: string;
  stationInstanceId: string;
  job: Job;
  priority: number;
}

/** Resolves the context a job competes under at a given station, handling
 * the Pal Labor Research Lab's dynamic inheritance (§4.4): researchers
 * compete under whatever suitability the research subject uses. The lab has
 * no priority row of its own, so the job is resolved at the category it is
 * natively performed at — Kindling research competes at Refinement, Mining
 * research at the Mining Site row, and so on. Reading the lab at a fixed
 * "handiwork" category instead resolved only Handiwork and Medicine
 * Production, and left a lab set to any other job unstaffable by the
 * priority order while a pin could still fill it. */
function resolveContext(station: StationInstance, job: Job): string | undefined {
  if (station.category === "research") {
    return contextForJob(defaultCategoryForJob(job), job);
  }
  return contextForJob(station.category, job);
}

export function simulate(base: BaseState, config: SimConfig): SimResult {
  const priorityByContext = new Map(config.priorityOrder.map((r) => [r.context, r.priority]));
  const priorityFor = (context: string): number => {
    const p = priorityByContext.get(context);
    if (p === undefined) throw new Error(`No priority row for context "${context}"`);
    return p;
  };

  const stationOf = new Map(base.stations.map((s) => [s.instanceId, s]));
  const palOf = new Map(base.pals.map((p) => [p.instanceId, p]));

  // Build the slot groups (see SlotGroup): one per required job under "all",
  // a single shared one under "any".
  const groups: SlotGroup[] = [];
  const groupsByStation = new Map<string, SlotGroup[]>();
  for (const station of base.stations) {
    for (const job of station.requiredJobs) {
      if (job === "Transporting") {
        throw new Error(
          `Station ${station.instanceId} requires Transporting, which the v1 engine does not model (§4.7 bypass) — no structure in data/structures.json currently does this; remove the requirement or extend the engine before adding one that does.`,
        );
      }
    }
    // A workable station with a zero-or-negative workload completes its cycle
    // in no time at all, which makes the event loop schedule an event at the
    // current instant forever and hangs the tab. Fail loudly on the data
    // defect instead — data/structures.json is validated for this too, but
    // the engine also runs against bases from storage and share links.
    if (station.requiredJobs.length > 0) {
      if (!(station.workload > 0)) {
        throw new Error(
          `Station ${station.instanceId} (${station.structureId}) requires work but has workload ${station.workload}; a cycle that completes instantly cannot be simulated.`,
        );
      }
      if (!(station.slots >= 1)) {
        throw new Error(
          `Station ${station.instanceId} (${station.structureId}) requires work but has ${station.slots} slots, so no Pal could ever be assigned to it.`,
        );
      }
    }
    const stationGroups: SlotGroup[] =
      station.jobRequirementMode === "any" && station.requiredJobs.length > 0
        ? [
            {
              key: `${station.instanceId}::${station.requiredJobs.join("|")}`,
              stationInstanceId: station.instanceId,
              jobs: [...station.requiredJobs],
            },
          ]
        : station.requiredJobs.map((job) => ({
            key: `${station.instanceId}::${job}`,
            stationInstanceId: station.instanceId,
            jobs: [job],
          }));
    groupsByStation.set(station.instanceId, stationGroups);
    groups.push(...stationGroups);
  }

  const keys = groups.map((g) => g.key);
  const groupOf = new Map(groups.map((g) => [g.key, g]));

  const slotsCap = new Map<string, number>();
  const remaining = new Map<string, number>();
  /** slotKey -> (palInstanceId -> the job that Pal is doing in that seat).
   * The job has to be carried per-occupant rather than read off the key,
   * because under "any" two occupants of one pool can be doing different
   * jobs at different work rates. */
  const occupants = new Map<string, Map<string, Job>>();
  for (const group of groups) {
    const station = stationOf.get(group.stationInstanceId)!;
    slotsCap.set(group.key, station.slots);
    remaining.set(group.key, station.workload);
    occupants.set(group.key, new Map());
  }

  function palWorkRate(pal: PalInstance, job: Job, station: StationInstance): number {
    const level = pal.effectiveLevel[job] ?? 0;
    if (level <= 0) return 0;
    let rate = getWorkRate(job, level, config.workValueCurves);
    rate *= station.tierMultiplier;
    rate *= config.globalEfficiency;
    rate *= base.debuffMultiplier;
    for (const combo of base.activePairCombos) {
      const jobMatches = !combo.jobFilter || combo.jobFilter.includes(job);
      const stationMatches =
        !combo.stationCategoryFilter || combo.stationCategoryFilter.includes(station.category);
      if (jobMatches && stationMatches) {
        if (combo.workSpeedMultiplier) rate *= 1 + combo.workSpeedMultiplier;
        if (combo.efficiencyMultiplier) rate *= 1 + combo.efficiencyMultiplier;
      }
    }
    return rate;
  }

  function candidatesFor(pal: PalInstance): Candidate[] {
    const out: Candidate[] = [];
    for (const station of base.stations) {
      for (const group of groupsByStation.get(station.instanceId) ?? []) {
        if (occupants.get(group.key)!.size >= slotsCap.get(group.key)!) continue;
        // Under "any" the same seat is reachable by more than one job, at
        // potentially different priorities; each is offered separately and
        // the ranking below picks the one that actually wins.
        for (const job of group.jobs) {
          const level = pal.effectiveLevel[job] ?? 0;
          if (level <= 0) continue;
          if (pal.permissions?.[job] === false) continue;
          if (!meetsMinimum(pal, job, station)) continue;
          const context = resolveContext(station, job);
          if (!context) continue;
          out.push({
            key: group.key,
            stationInstanceId: station.instanceId,
            job,
            priority: priorityFor(context),
          });
        }
      }
    }
    return out;
  }

  function bestCandidate(pal: PalInstance): Candidate | null {
    if (pal.fixedAssignment) {
      const { stationInstanceId, job } = pal.fixedAssignment;
      const station = stationOf.get(stationInstanceId);
      if (!station) return null;
      const group = (groupsByStation.get(stationInstanceId) ?? []).find((g) =>
        g.jobs.includes(job),
      );
      if (!group) return null;
      if (occupants.get(group.key)!.size >= slotsCap.get(group.key)!) return null;
      // A pin injects at priority 4 and short-circuits the ranking, but it
      // cannot conjure capability: a Pal with no suitability, a revoked
      // permission, or a level under the station's floor still can't work.
      if ((pal.effectiveLevel[job] ?? 0) <= 0) return null;
      if (pal.permissions?.[job] === false) return null;
      if (!meetsMinimum(pal, job, station)) return null;
      return { key: group.key, stationInstanceId, job, priority: 4 };
    }
    const candidates = candidatesFor(pal);
    if (candidates.length === 0) return null;
    // Tiebreak on stationInstanceId is a stated assumption standing in for
    // distance, which isn't modeled (§8.2).
    candidates.sort((a, b) => a.priority - b.priority || a.stationInstanceId.localeCompare(b.stationInstanceId));
    return candidates[0];
  }

  const currentAssignment = new Map<string, Candidate | null>();
  for (const pal of base.pals) currentAssignment.set(pal.instanceId, null);

  const palSegments = new Map<string, AssignmentSegment[]>();
  for (const pal of base.pals) palSegments.set(pal.instanceId, []);

  const slotSegments = new Map<string, OccupancyInterval[]>();
  for (const key of keys) slotSegments.set(key, []);

  const contentionEdges: ContentionEdge[] = [];

  /** True when no slot group anywhere at this station currently holds a Pal.
   * A contention edge is measured over the whole station (`secondsLost` is
   * "seconds fromStation sat vacant"), so it has to be RAISED on the whole
   * station going dark too. Raising it when a single slot group emptied
   * meant that on a multi-seat station — a plantation, an Ancient Furnace —
   * an edge was recorded whose loss was then measured against a station that
   * had never actually stopped, and always came back as zero seconds. */
  function stationIsEmpty(stationInstanceId: string): boolean {
    for (const group of groupsByStation.get(stationInstanceId) ?? []) {
      if (occupants.get(group.key)!.size > 0) return false;
    }
    return true;
  }

  function runAssignmentPass(now: number, triggerKeys: Set<string>): void {
    for (const occ of occupants.values()) occ.clear();
    const sortedPals = [...base.pals].sort((a, b) => a.instanceId.localeCompare(b.instanceId));
    // Seats are filled greedily in instanceId order, so ORDER DECIDES who
    // gets a contested seat — and a pin has to be seated before anyone can
    // take its seat away. Without this split, an unpinned Pal earlier in the
    // id order occupied the station the pinned Pal was fixed to and the pin
    // silently evaluated to "unassigned": the priority-4 short-circuit lost
    // to an alphabetical accident. That is the one remediation the fix queue
    // recommends most, so it has to be the thing that cannot be outbid.
    const pinnedFirst = [
      ...sortedPals.filter((p) => p.fixedAssignment),
      ...sortedPals.filter((p) => !p.fixedAssignment),
    ];
    const nextAssignment = new Map<string, Candidate | null>();
    for (const pal of pinnedFirst) {
      const choice = bestCandidate(pal);
      if (choice) occupants.get(choice.key)!.set(pal.instanceId, choice.job);
      nextAssignment.set(pal.instanceId, choice);
    }

    for (const pal of base.pals) {
      const prev = currentAssignment.get(pal.instanceId) ?? null;
      const next = nextAssignment.get(pal.instanceId) ?? null;
      // Job as well as key: under "any" a Pal can stay in the same seat but
      // switch which suitability it's working under, and the timeline has to
      // show that rather than silently keeping the stale job.
      if (prev?.key === next?.key && prev?.job === next?.job) continue;

      const segments = palSegments.get(pal.instanceId)!;
      const last = segments[segments.length - 1];
      if (last) last.endTime = now;
      segments.push({
        startTime: now,
        endTime: now,
        stationInstanceId: next?.stationInstanceId ?? null,
        job: next?.job ?? null,
      });

      // A contention edge is a departure caused by SOMETHING ELSE completing
      // (a slot the pal wasn't even working just refilled and out-prioritized
      // their current task), not the pal simply finishing its own cycle.
      if (
        prev &&
        next &&
        prev.stationInstanceId !== next.stationInstanceId &&
        !triggerKeys.has(prev.key) &&
        stationIsEmpty(prev.stationInstanceId)
      ) {
        contentionEdges.push({
          fromStationInstanceId: prev.stationInstanceId,
          toStationInstanceId: next.stationInstanceId,
          palInstanceId: pal.instanceId,
          atTime: now,
          secondsLost: -1, // resolved in the post-pass below
        });
      }
    }

    currentAssignment.clear();
    for (const [id, v] of nextAssignment) currentAssignment.set(id, v);
  }

  // The achievable bar is what the best-suited eligible Pal in the roster
  // could do at full slot capacity. Three things matter here: under "any" the
  // bar is the best across the alternatives, not the sum of them; a Pal under
  // the station's suitability floor can't set a bar it isn't allowed to
  // reach, or every Ancient Power Generator would read below 100%; and the
  // bar is measured with `palWorkRate`, the same function the realized work
  // uses.
  //
  // That last point is what the ratio means. Computing the bar from the raw
  // curve instead left the base-wide multipliers — the debuff term and the
  // pair-combo buffs — in the numerator only, so a Woolipop's hunger aura
  // dragged every station's ratio down as if each were badly staffed, and a
  // pair combo pushed realized work ABOVE achievable, where the clamp below
  // quietly hid it and a station worked by the wrong Pal could read 100%.
  // The ratio's job is to isolate staffing quality; anything that applies
  // equally to the actual and the ideal staffing has to appear on both sides
  // and cancel.
  const achievableRatePerSlot = new Map<string, number>();
  for (const group of groups) {
    const station = stationOf.get(group.stationInstanceId)!;
    let best = 0;
    for (const job of group.jobs) {
      for (const pal of base.pals) {
        if (pal.permissions?.[job] === false) continue;
        if (!meetsMinimum(pal, job, station)) continue;
        best = Math.max(best, palWorkRate(pal, job, station));
      }
    }
    achievableRatePerSlot.set(group.key, best * station.slots);
  }
  const realizedWork = new Map<string, number>(keys.map((k) => [k, 0]));
  const achievableWork = new Map<string, number>(keys.map((k) => [k, 0]));

  /** Total work rate a slot group is currently producing, summed over its
   * occupants at whatever job each of them is actually doing. */
  function groupRate(group: SlotGroup): number {
    const station = stationOf.get(group.stationInstanceId)!;
    let rate = 0;
    for (const [palId, job] of occupants.get(group.key)!) {
      rate += palWorkRate(palOf.get(palId)!, job, station);
    }
    return rate;
  }

  function advanceAllBy(from: number, dt: number): void {
    for (const group of groups) {
      const key = group.key;
      const occ = occupants.get(key)!;
      const rate = groupRate(group);

      realizedWork.set(key, realizedWork.get(key)! + rate * dt);
      achievableWork.set(key, achievableWork.get(key)! + achievableRatePerSlot.get(key)! * dt);
      remaining.set(key, Math.max(0, remaining.get(key)! - rate * dt));

      const segs = slotSegments.get(key)!;
      const last = segs[segs.length - 1];
      if (last && last.occupantCount === occ.size) {
        last.endTime = from + dt;
      } else {
        segs.push({ startTime: from, endTime: from + dt, occupantCount: occ.size });
      }
    }
  }

  // Initial assignment pass at t=0 — nothing has "just completed" yet.
  runAssignmentPass(0, new Set());

  let clock = 0;
  const duration = config.durationSeconds;
  while (clock < duration - EPS) {
    let nextTime = Infinity;
    const triggerKeys = new Set<string>();
    for (const group of groups) {
      if (occupants.get(group.key)!.size === 0) continue;
      const rate = groupRate(group);
      if (rate <= 0) continue;
      const t = clock + remaining.get(group.key)! / rate;
      if (t < nextTime - EPS) {
        nextTime = t;
        triggerKeys.clear();
        triggerKeys.add(group.key);
      } else if (Math.abs(t - nextTime) <= EPS) {
        triggerKeys.add(group.key);
      }
    }

    if (nextTime === Infinity || nextTime > duration) {
      advanceAllBy(clock, duration - clock);
      clock = duration;
      break;
    }

    const dt = nextTime - clock;
    advanceAllBy(clock, dt);
    clock = nextTime;
    for (const key of triggerKeys) {
      const group = groupOf.get(key)!;
      remaining.set(key, stationOf.get(group.stationInstanceId)!.workload);
    }
    runAssignmentPass(clock, triggerKeys);
  }

  // Close out open segments and resolve contention edges' secondsLost.
  for (const segs of palSegments.values()) {
    const last = segs[segs.length - 1];
    if (last) last.endTime = duration;
  }
  for (const segs of slotSegments.values()) {
    const last = segs[segs.length - 1];
    if (last) last.endTime = duration;
  }
  for (const edge of contentionEdges) {
    // Find when fromStation next had any occupant after atTime, across all
    // of its slot groups (a plantation has three).
    let restaffedAt = duration;
    for (const group of groupsByStation.get(edge.fromStationInstanceId) ?? []) {
      for (const seg of slotSegments.get(group.key)!) {
        if (seg.startTime >= edge.atTime - EPS && seg.occupantCount > 0) {
          restaffedAt = Math.min(restaffedAt, seg.startTime);
        }
      }
    }
    edge.secondsLost = Math.max(0, restaffedAt - edge.atTime);
  }

  // Aggregate slot keys up into per-station results.
  const stationResults: StationResult[] = base.stations.map((station) => {
    const stationKeys = (groupsByStation.get(station.instanceId) ?? []).map((g) => g.key);
    const merged = mergeIntervalSum(stationKeys.map((k) => slotSegments.get(k)!));
    const totalRealized = stationKeys.reduce((sum, k) => sum + realizedWork.get(k)!, 0);
    const totalAchievable = stationKeys.reduce((sum, k) => sum + achievableWork.get(k)!, 0);
    const throughputRatio = totalAchievable > 0 ? totalRealized / totalAchievable : 0;
    let longestDark = 0;
    for (const interval of merged) {
      if (interval.occupantCount === 0) {
        longestDark = Math.max(longestDark, interval.endTime - interval.startTime);
      }
    }
    return {
      stationInstanceId: station.instanceId,
      occupancy: merged,
      throughputRatio: Math.min(1, throughputRatio),
      longestDarkRunSeconds: longestDark,
    };
  });

  const palResults: PalResult[] = base.pals.map((pal) => ({
    palInstanceId: pal.instanceId,
    timeline: palSegments.get(pal.instanceId)!,
  }));

  return {
    durationSeconds: duration,
    stations: stationResults,
    pals: palResults,
    contentionEdges,
  };
}

/** Sums occupant counts across multiple interval lists covering the same
 * [0, duration] window (used to merge a station's separately-tracked slot
 * groups — a plantation's three — into one occupancy timeline). */
function mergeIntervalSum(lists: OccupancyInterval[][]): OccupancyInterval[] {
  if (lists.length === 1) return lists[0];
  const breakpoints = new Set<number>();
  for (const list of lists) for (const seg of list) {
    breakpoints.add(seg.startTime);
    breakpoints.add(seg.endTime);
  }
  const sorted = [...breakpoints].sort((a, b) => a - b);
  const result: OccupancyInterval[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const start = sorted[i];
    const end = sorted[i + 1];
    if (end - start <= EPS) continue;
    const mid = (start + end) / 2;
    let count = 0;
    for (const list of lists) {
      const seg = list.find((s) => s.startTime <= mid && mid < s.endTime);
      if (seg) count += seg.occupantCount;
    }
    const last = result[result.length - 1];
    if (last && last.occupantCount === count) {
      last.endTime = end;
    } else {
      result.push({ startTime: start, endTime: end, occupantCount: count });
    }
  }
  return result;
}
