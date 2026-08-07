import type { Job, PairCombo, StructureCategory, WorldSettings } from "./types";

export interface PalInstance {
  instanceId: string;
  speciesId: string;
  displayName: string;
  /** Final suitability per job for THIS instance, after user override,
   * aura bonuses, and clamping at 10 — already resolved by compose-time
   * code (§7's "user-entered permanent level -> aura -> clamp" order).
   * Pair combos are NOT baked in here; they live in the Buffs term
   * (§7) and are evaluated per-candidate by the engine instead. */
  effectiveLevel: Partial<Record<Job, number>>;
  /** The permanent level before auras — natural suitability, or the user's
   * override where they've entered one. Kept alongside effectiveLevel so the
   * UI can show "6 (+1 aura)" honestly instead of a bare derived number. */
  permanentLevel: Partial<Record<Job, number>>;
  /** Per-job aura contribution and which species is granting it (§7). */
  auraBonus: Partial<Record<Job, { amount: number; fromSpeciesId: string }>>;
  /** Priority-4 short-circuit: a Monitoring Stand-style fixed assignment
   * that bypasses normal candidate ranking (§4.4, §8.2). */
  fixedAssignment?: { stationInstanceId: string; job: Job } | null;
  /** Monitoring Stand per-job toggles; a job absent here defaults to
   * permitted. Set to false to forbid the pal from ever taking it. */
  permissions?: Partial<Record<Job, boolean>>;
}

export interface StationInstance {
  instanceId: string;
  structureId: string;
  name: string;
  category: StructureCategory;
  /** Suitabilities that can operate this station; `jobRequirementMode` says
   * whether they are concurrent tasks or alternatives. */
  requiredJobs: Job[];
  /** "all" (default) — each job is its own task with its own `slots` pool.
   * "any" — the jobs are alternatives sharing one `slots` pool. */
  jobRequirementMode: "all" | "any";
  slots: number;
  /** Hard suitability floor per job; a Pal below it can't work here at all. */
  minimumSuitability?: Partial<Record<Job, number>>;
  tierMultiplier: number;
  /** Work-value units needed to complete one production cycle (§8.3). */
  workload: number;
  /** For the Pal Labor Research Lab only: the job whose priority/context
   * this instance's research currently inherits (§4.4). Undefined for
   * every other station. */
  researchJob?: Job;
}

export interface BaseState {
  id: string;
  name: string;
  pals: PalInstance[];
  stations: StationInstance[];
  worldSettings: WorldSettings;
  /** Resolved once at compose time: which pair combos are active given
   * who's actually in the roster (§7). */
  activePairCombos: PairCombo[];
  /** Net work-speed multiplier from active debuffs (e.g. Woolipop hunger),
   * already combined into a single multiplicative factor. 1 = no debuff. */
  debuffMultiplier: number;
}
