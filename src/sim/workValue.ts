import type { Job } from "./types";

/**
 * A curve fit for one or more jobs sharing the same L5/L10 anchor points
 * (§4.5). `confidence` mirrors the source table's per-group confidence so
 * callers (the UI) can flag "unverified" groups distinctly from "good" ones.
 */
export interface WorkValueGroup {
  id: string;
  jobs: Job[];
  fit: { a: number; b: number };
  confidence: "good" | "medium" | "unverified";
}

/** Jobs deliberately excluded from work-value scaling — see getWorkRate. */
const BYPASS_JOBS = new Set<Job>(["Transporting", "Farming"]);

function findGroup(job: Job, groups: WorkValueGroup[]): WorkValueGroup {
  const group = groups.find((g) => g.jobs.includes(job));
  if (!group) {
    throw new Error(
      `No work-value curve group covers job "${job}". Transporting and Farming are handled separately by getWorkRate — this function should not be called for them.`,
    );
  }
  return group;
}

/**
 * Interpolated work value at a given suitability level, per the power-curve
 * fit value(L) = a * L^b documented in data/work_value_curves.json. This is
 * an approximation between two confirmed anchor points, never an extracted
 * fact — the UI must label it as such (§10).
 */
export function workValueForLevel(
  job: Job,
  level: number,
  groups: WorkValueGroup[],
): number {
  if (level <= 0) return 0;
  const group = findGroup(job, groups);
  return group.fit.a * Math.pow(level, group.fit.b);
}

/** Flat, level-insensitive work rate for Farming (§4.7) — not sourced from
 * the curve table, just a constant standing in for "barely moves." */
const FARMING_FLAT_WORK_RATE = 200;

/**
 * Raw work rate (work-value units per second) for a job at a given level,
 * before buffs/tier/GLOBAL_EFFICIENCY are applied (§8.3). Transporting is
 * excluded on purpose — level there raises carry capacity per trip, not
 * work speed (§4.7), so it never bottlenecks a station's queue in this
 * model and the engine must not call this for Transporting candidates.
 */
export function getWorkRate(
  job: Job,
  level: number,
  groups: WorkValueGroup[],
): number {
  if (job === "Transporting") {
    throw new Error(
      "getWorkRate called for Transporting — it bypasses the drain model entirely (§4.7); the engine must special-case it before reaching here.",
    );
  }
  if (job === "Farming") {
    return level > 0 ? FARMING_FLAT_WORK_RATE : 0;
  }
  if (BYPASS_JOBS.has(job)) {
    throw new Error(`Unexpected bypass job "${job}" reached getWorkRate`);
  }
  return workValueForLevel(job, level, groups);
}
