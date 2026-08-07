// Domain types shared by the data layer and the sim engine.
// This file is the data contract described in the build brief §5.1 — a
// game patch should mean swapping /data JSON, not touching these shapes.

/** The 12 jobs a Pal can be assigned to, plus Oil Extraction kept for
 * forward-compat only (§4.1). OIL_EXTRACTION_JOB must never be shown in UI. */
export const JOBS = [
  "Kindling",
  "Watering",
  "Planting",
  "GeneratingElectricity",
  "Handiwork",
  "Gathering",
  "Lumbering",
  "Mining",
  "MedicineProduction",
  "Cooling",
  "Transporting",
  "Farming",
] as const;

export type Job = (typeof JOBS)[number];

/** Exists in game data at level 0 for every Pal; no leader, no aura carrier.
 * Kept in the schema, excluded from all UI per §4.1. */
export const OIL_EXTRACTION_JOB = "OilExtraction" as const;

/** Natural suitability ceilings observed in the wild (§4.2). 10 is an
 * investment ceiling (condensing/handbooks), never a natural roll. */
export const NATURAL_CEILING: Record<Job, number> = {
  Kindling: 8,
  Watering: 8,
  Planting: 8,
  GeneratingElectricity: 8,
  Handiwork: 8,
  Gathering: 8,
  Lumbering: 8,
  Mining: 8,
  MedicineProduction: 8,
  Cooling: 8,
  Transporting: 7,
  Farming: 4,
};

export const INVESTMENT_CEILING = 10;

export interface TableMeta {
  /** Palworld game build string this table was derived from/for. */
  buildString: string;
  source: string;
  /** ISO 8601 date the data was retrieved/verified. */
  retrieved: string;
  confidence: "good" | "medium" | "unverified";
  notes?: string;
}

export interface PartnerSkill {
  name: string;
  description: string;
  tags: string[];
}

export interface Pal {
  id: string;
  paldexNumber: string;
  name: string;
  /** Natural suitability levels, keyed by job. Missing job = 0/not suited. */
  suitability: Partial<Record<Job, number>>;
  partnerSkill?: PartnerSkill;
  /** Ranch drop pool — species-specific, doesn't scale meaningfully with
   * Farming level (§4.7). Empty for Pals with no Ranch drops. */
  ranchDrops: string[];
  icon?: string;
  elements: string[];
}

export interface PalsTable {
  meta: TableMeta;
  pals: Pal[];
}

/** Mirrors the game's own TypeUIDisplay grouping, which is what actually
 * determines the priority row a station's work competes at. */
export type StructureCategory =
  | "cooking"
  | "refining"
  | "milling"
  | "handiwork"
  | "deforest_mining"
  | "mining"
  | "lumbering"
  | "electricity"
  | "cooling"
  | "medicine"
  | "farming"
  | "ranch"
  | "gathering"
  | "transporting"
  | "research"
  | "management"
  | "storage";

export interface Structure {
  id: string;
  name: string;
  category: StructureCategory;
  techLevel?: number;
  /** The work suitabilities that can operate this station. How they combine
   * is `jobRequirementMode` — a bare list is ambiguous and reading it as
   * "all" for the Ancient Material Synthesizer was a shipped bug. */
  requiredJobs: Job[];
  /** How multiple `requiredJobs` combine. Meaningless below two entries.
   *
   * "all" — every job is a separate task worked independently, each with its
   * own pool of `slots`. Plantations are the real case: planting, watering
   * and harvesting are three jobs done by up to three Pals at once, and the
   * crop needs all three to happen.
   *
   * "any" — the jobs are *alternatives* for one shared pool of `slots`. The
   * Ancient Material Synthesizer (TypeUIDisplay `Deforest_Mining`) is worked
   * by a Lumbering Pal OR a Mining Pal, and staffing it with one does not
   * leave a second seat open for the other.
   *
   * Defaults to "all", which is also what the single-job case degenerates to. */
  jobRequirementMode?: "all" | "any";
  slots: number;
  /** Cooking/refining tier multiplier: 1 (T1), 1.5 (T2), 3 (T3), 4.5 (T4).
   * 1 for stations outside that shared curve (§4.6). */
  tierMultiplier: number;
  /** Arbitrary work-value units to drain per production cycle (§8.3).
   * Sourced for plantations; hand-tuned and approximate elsewhere. */
  workload: number;
  /** False where the source page publishes no Worker Max, meaning `slots`
   * is an assumption rather than extracted data. Surfaced in the UI so a
   * capacity claim can be told apart from a guess. */
  slotsSourced?: boolean;
  /** Minimum suitability level a Pal needs before it can work here at all —
   * the source page's "Required Level" against a work-suitability row. Every
   * ordinary station publishes 1; the Ancient Power Generator publishes 6,
   * and a Pal below the bar cannot be assigned by any means, including a
   * fixed assignment. Enforced in the engine, not merely descriptive. */
  minimumSuitability?: Partial<Record<Job, number>>;
}

export interface StructuresTable {
  meta: TableMeta;
  structures: Structure[];
}

/**
 * A task can occupy multiple priority rows depending on where it happens
 * (Mining at a Site vs. a world spawn, for instance) — see §4.4. `job` is
 * null for tasks with no work-suitability job behind them (Defense, Aid,
 * Extinguish, Construction, Repair).
 */
export interface PriorityRow {
  priority: number;
  label: string;
  job: Job | null;
  /** Machine-readable context key the sim keys assignment candidates by.
   * e.g. "miningSite" vs "miningWorldSpawn". */
  context: string;
}

export interface PriorityTable {
  meta: TableMeta;
  rows: PriorityRow[];
}

export interface AuraCarrier {
  job: Job;
  palId: string;
  /** Flat suitability bonus applied to every other Pal at the base,
   * clamped at 10. Carrier excluded from its own aura. Duplicates don't
   * stack (§7). */
  effect: number;
}

export interface JobLeader {
  job: Job;
  palId: string;
}

export interface PairCombo {
  id: string;
  pals: string[];
  description: string;
  /** Multiplicative work-speed bonus, e.g. 0.4 for +40%. Lives in the
   * Buffs term of the throughput formula, never in the level stack (§7). */
  workSpeedMultiplier?: number;
  efficiencyMultiplier?: number;
  jobFilter?: Job[];
  stationCategoryFilter?: StructureCategory[];
}

export interface Debuff {
  id: string;
  palId: string;
  description: string;
  workSpeedMultiplier: number;
}

export interface LeversTable {
  meta: TableMeta;
  auraCarriers: AuraCarrier[];
  leaders: JobLeader[];
  pairCombos: PairCombo[];
  debuffs: Debuff[];
}

export interface WorldSettings {
  workerCap: number;
  baseCap: number;
  globalEfficiency: number;
}

export const DEFAULT_WORLD_SETTINGS: WorldSettings = {
  workerCap: 15,
  baseCap: 4,
  globalEfficiency: 0.75,
};
