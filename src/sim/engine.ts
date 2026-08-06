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
import { contextForJob } from "./context";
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

function slotKey(stationInstanceId: string, job: Job): string {
  return `${stationInstanceId}::${job}`;
}

function splitSlotKey(key: string): { stationInstanceId: string; job: Job } {
  const idx = key.lastIndexOf("::");
  return { stationInstanceId: key.slice(0, idx), job: key.slice(idx + 2) as Job };
}

interface Candidate {
  key: string;
  stationInstanceId: string;
  job: Job;
  priority: number;
}

/** Resolves the context a job competes under at a given station, handling
 * the Pal Labor Research Lab's dynamic inheritance (§4.4): researchers
 * compete under whatever suitability the research subject uses, defaulting
 * to Handiwork since that's the case the brief documents explicitly. */
function resolveContext(station: StationInstance, job: Job): string | undefined {
  if (station.category === "research") {
    return contextForJob("handiwork", job);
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

  // Build one slot key per (station, requiredJob) pair. Dual-requirement
  // stations (§4.6) get two independently-tracked slot keys sharing the
  // same station instance and per-job slot cap, since the game assigns
  // each MultiWorkType requirement independently rather than merging them.
  const keys: string[] = [];
  for (const station of base.stations) {
    for (const job of station.requiredJobs) {
      if (job === "Transporting") {
        throw new Error(
          `Station ${station.instanceId} requires Transporting, which the v1 engine does not model (§4.7 bypass) — no structure in data/structures.json currently does this; remove the requirement or extend the engine before adding one that does.`,
        );
      }
      keys.push(slotKey(station.instanceId, job));
    }
  }

  const slotsCap = new Map<string, number>();
  const remaining = new Map<string, number>();
  const occupants = new Map<string, Set<string>>();
  for (const key of keys) {
    const { stationInstanceId } = splitSlotKey(key);
    const station = stationOf.get(stationInstanceId)!;
    slotsCap.set(key, station.slots);
    remaining.set(key, station.workload);
    occupants.set(key, new Set());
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
      for (const job of station.requiredJobs) {
        const key = slotKey(station.instanceId, job);
        if (occupants.get(key)!.size >= slotsCap.get(key)!) continue;
        const level = pal.effectiveLevel[job] ?? 0;
        if (level <= 0) continue;
        if (pal.permissions?.[job] === false) continue;
        const context = resolveContext(station, job);
        if (!context) continue;
        out.push({ key, stationInstanceId: station.instanceId, job, priority: priorityFor(context) });
      }
    }
    return out;
  }

  function bestCandidate(pal: PalInstance): Candidate | null {
    if (pal.fixedAssignment) {
      const { stationInstanceId, job } = pal.fixedAssignment;
      const key = slotKey(stationInstanceId, job);
      if (!occupants.has(key)) return null;
      if (occupants.get(key)!.size >= slotsCap.get(key)!) return null;
      return { key, stationInstanceId, job, priority: 4 };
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
  const openVacancy = new Map<string, number>(); // slotKey -> time it went to 0 occupants

  function runAssignmentPass(now: number, triggerKeys: Set<string>): void {
    for (const occ of occupants.values()) occ.clear();
    const sortedPals = [...base.pals].sort((a, b) => a.instanceId.localeCompare(b.instanceId));
    const nextAssignment = new Map<string, Candidate | null>();
    for (const pal of sortedPals) {
      const choice = bestCandidate(pal);
      if (choice) occupants.get(choice.key)!.add(pal.instanceId);
      nextAssignment.set(pal.instanceId, choice);
    }

    for (const pal of base.pals) {
      const prev = currentAssignment.get(pal.instanceId) ?? null;
      const next = nextAssignment.get(pal.instanceId) ?? null;
      if (prev?.key === next?.key) continue;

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
      if (prev && next && prev.key !== next.key && !triggerKeys.has(prev.key)) {
        if (occupants.get(prev.key)!.size === 0) {
          openVacancy.set(prev.key, now);
          contentionEdges.push({
            fromStationInstanceId: prev.stationInstanceId,
            toStationInstanceId: next.stationInstanceId,
            palInstanceId: pal.instanceId,
            atTime: now,
            secondsLost: -1, // resolved in the post-pass below
          });
        }
      }
    }

    for (const key of keys) {
      const isEmpty = occupants.get(key)!.size === 0;
      if (isEmpty && !openVacancy.has(key)) openVacancy.set(key, now);
      if (!isEmpty) openVacancy.delete(key);
    }

    currentAssignment.clear();
    for (const [id, v] of nextAssignment) currentAssignment.set(id, v);
  }

  const achievableRatePerSlot = new Map<string, number>();
  for (const key of keys) {
    const { stationInstanceId, job } = splitSlotKey(key);
    const station = stationOf.get(stationInstanceId)!;
    let bestLevel = 0;
    for (const pal of base.pals) bestLevel = Math.max(bestLevel, pal.effectiveLevel[job] ?? 0);
    const rate = bestLevel > 0 ? getWorkRate(job, bestLevel, config.workValueCurves) * station.tierMultiplier * config.globalEfficiency : 0;
    achievableRatePerSlot.set(key, rate * station.slots);
  }
  const realizedWork = new Map<string, number>(keys.map((k) => [k, 0]));
  const achievableWork = new Map<string, number>(keys.map((k) => [k, 0]));

  function advanceAllBy(from: number, dt: number): void {
    for (const key of keys) {
      const occ = occupants.get(key)!;
      const { stationInstanceId, job } = splitSlotKey(key);
      const station = stationOf.get(stationInstanceId)!;
      let rate = 0;
      for (const palId of occ) rate += palWorkRate(palOf.get(palId)!, job, station);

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
    for (const key of keys) {
      const occ = occupants.get(key)!;
      if (occ.size === 0) continue;
      const { stationInstanceId, job } = splitSlotKey(key);
      const station = stationOf.get(stationInstanceId)!;
      let rate = 0;
      for (const palId of occ) rate += palWorkRate(palOf.get(palId)!, job, station);
      if (rate <= 0) continue;
      const t = clock + remaining.get(key)! / rate;
      if (t < nextTime - EPS) {
        nextTime = t;
        triggerKeys.clear();
        triggerKeys.add(key);
      } else if (Math.abs(t - nextTime) <= EPS) {
        triggerKeys.add(key);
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
      const { stationInstanceId } = splitSlotKey(key);
      remaining.set(key, stationOf.get(stationInstanceId)!.workload);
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
    const key = keys.find((k) => splitSlotKey(k).stationInstanceId === edge.fromStationInstanceId);
    // Find when fromStation next had any occupant after atTime, across all
    // of its slot keys (it may have more than one under dual-requirement).
    let restaffedAt = duration;
    for (const k of keys) {
      if (splitSlotKey(k).stationInstanceId !== edge.fromStationInstanceId) continue;
      for (const seg of slotSegments.get(k)!) {
        if (seg.startTime >= edge.atTime - EPS && seg.occupantCount > 0) {
          restaffedAt = Math.min(restaffedAt, seg.startTime);
        }
      }
    }
    void key;
    edge.secondsLost = Math.max(0, restaffedAt - edge.atTime);
  }

  // Aggregate slot keys up into per-station results.
  const stationResults: StationResult[] = base.stations.map((station) => {
    const stationKeys = station.requiredJobs.map((job) => slotKey(station.instanceId, job));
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
 * [0, duration] window (used to merge a dual-requirement station's
 * independently-tracked slot keys into one occupancy timeline). */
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
