import {
  DEFAULT_WORLD_SETTINGS,
  INVESTMENT_CEILING,
  JOBS,
  type Job,
  type LeversTable,
  type PalsTable,
  type StructuresTable,
  type WorldSettings,
} from "./types";
import type { BaseState, PalInstance, StationInstance } from "./state";

/** One physical Pal at the base. Fixed assignment and Monitoring Stand
 * permissions are inherently per-individual (§6, §8.2), so the roster is a
 * flat list of instances rather than a species+count table. */
export interface RosterMember {
  id: string;
  speciesId: string;
  /** "Permanent level — condensing and handbooks only" (§6): overrides the
   * natural suitability from data/pals.json for specific jobs. The tool
   * doesn't model how the Pal got there, just what the user observes. */
  overrides?: Partial<Record<Job, number>>;
  fixedAssignment?: { stationInstanceId: string; job: Job } | null;
  permissions?: Partial<Record<Job, boolean>>;
}

export interface StructurePlacement {
  id: string;
  structureId: string;
  /** Pal Labor Research Lab only — which job's priority/context this
   * instance's research currently inherits (§4.4). Defaults to Handiwork,
   * the only case the brief documents. */
  researchJob?: Job;
}

export interface BaseConfig {
  id: string;
  name: string;
  roster: RosterMember[];
  structures: StructurePlacement[];
  worldSettings?: Partial<WorldSettings>;
}

export interface DataTables {
  pals: PalsTable;
  structures: StructuresTable;
  levers: LeversTable;
}

/**
 * Structure ids that have been renamed since a base could have been saved
 * with them. `compose()` is right to throw on an id it doesn't know — that's
 * a programmer error — but localStorage and share links are untrusted input
 * that can outlive a data rebuild, and a base saved before the 2026-08-06
 * structures rebuild will name ids that no longer exist.
 *
 * Only add an entry where the old id is unambiguously the same structure
 * under a new slug. Anything else should be dropped by `sanitizeBase` with a
 * notice rather than silently turned into a different building.
 */
const RENAMED_STRUCTURE_IDS: Record<string, string> = {
  ore_mine_site: "ore_mining_site",
};

export interface SanitizeResult {
  base: BaseConfig;
  /** Human-readable notes about anything migrated or dropped. Empty when the
   * input was already clean. Surfaced in the UI — a base quietly losing a
   * station is worse than being told it did. */
  notices: string[];
}

/**
 * Reconciles a base loaded from untrusted storage against the current data
 * tables, so a stale reference degrades into a warning instead of wedging
 * the app. Without this, one unknown id makes `compose()` throw, every view
 * renders empty, and the offending row can't even be removed from the editor
 * because there's no structure definition to render a row from.
 */
export function sanitizeBase(config: BaseConfig, tables: DataTables): SanitizeResult {
  const notices: string[] = [];
  const knownStructures = new Set(tables.structures.structures.map((s) => s.id));
  const knownPals = new Set(tables.pals.pals.map((p) => p.id));

  // A research lab inherits its research subject's suitability, and the value
  // arrives from storage rather than from anything the editor can produce.
  // An unknown job leaves the lab permanently unstaffable, and Transporting
  // makes the engine throw outright (§4.7 bypass) — both taking the whole app
  // down with them rather than one station. Fall back to the documented
  // default instead.
  const usableResearchJob = (job: Job | undefined): job is Job =>
    job !== undefined && JOBS.includes(job) && job !== "Transporting";

  const structures: StructurePlacement[] = [];
  for (const placement of config.structures ?? []) {
    const renamed = RENAMED_STRUCTURE_IDS[placement.structureId];
    const target = renamed && knownStructures.has(renamed) ? renamed : placement.structureId;
    if (renamed && knownStructures.has(renamed)) {
      notices.push(`Renamed structure "${placement.structureId}" to "${renamed}".`);
    } else if (!knownStructures.has(placement.structureId)) {
      notices.push(`Removed unknown structure "${placement.structureId}" from your base.`);
      continue;
    }
    let clean: StructurePlacement = { ...placement, structureId: target };
    if (clean.researchJob !== undefined && !usableResearchJob(clean.researchJob)) {
      notices.push(
        `Reset the research subject on "${clean.id}" to Handiwork — "${clean.researchJob}" is not a job the sim can staff.`,
      );
      clean = { ...clean, researchJob: undefined };
    }
    structures.push(clean);
  }

  const liveStationIds = new Set(structures.map((s) => s.id));
  const roster: RosterMember[] = [];
  for (const member of config.roster ?? []) {
    if (!knownPals.has(member.speciesId)) {
      notices.push(`Removed unknown Pal "${member.speciesId}" from your roster.`);
      continue;
    }
    // A pin at a station that just went away is a dangling reference the sim
    // silently ignores, leaving the Pal looking pinned in the UI forever.
    if (member.fixedAssignment && !liveStationIds.has(member.fixedAssignment.stationInstanceId)) {
      notices.push(`Unpinned ${member.speciesId} — the station it was fixed to is gone.`);
      roster.push({ ...member, fixedAssignment: null });
      continue;
    }
    roster.push(member);
  }

  return { base: { ...config, structures, roster }, notices };
}

export function compose(config: BaseConfig, tables: DataTables): BaseState {
  const palDefById = new Map(tables.pals.pals.map((p) => [p.id, p]));
  const structureDefById = new Map(tables.structures.structures.map((s) => [s.id, s]));

  const speciesCounts = new Map<string, number>();
  for (const member of config.roster) {
    speciesCounts.set(member.speciesId, (speciesCounts.get(member.speciesId) ?? 0) + 1);
  }

  // Aura derivation (§7): flat +1 per job from any present carrier species,
  // applied to every OTHER pal, clamped at 10. Duplicate carriers of the
  // same species don't stack; the carrier only receives the bonus back if
  // a second copy of itself is present to source it.
  const auraBonus = new Map<string, Partial<Record<Job, number>>>();
  for (const member of config.roster) auraBonus.set(member.id, {});
  for (const carrier of tables.levers.auraCarriers) {
    const count = speciesCounts.get(carrier.palId) ?? 0;
    if (count === 0) continue;
    for (const member of config.roster) {
      const isCarrierItself = member.speciesId === carrier.palId;
      if (isCarrierItself && count < 2) continue;
      const bonuses = auraBonus.get(member.id)!;
      bonuses[carrier.job] = (bonuses[carrier.job] ?? 0) + carrier.effect;
    }
  }

  const carrierSpeciesByJob = new Map<Job, string>();
  for (const carrier of tables.levers.auraCarriers) {
    carrierSpeciesByJob.set(carrier.job, carrier.palId);
  }

  const pals: PalInstance[] = config.roster.map((member) => {
    const def = palDefById.get(member.speciesId);
    if (!def) throw new Error(`Unknown pal species "${member.speciesId}" in roster`);
    const bonuses = auraBonus.get(member.id) ?? {};
    const effectiveLevel: Partial<Record<Job, number>> = {};
    const permanentLevel: Partial<Record<Job, number>> = {};
    const appliedAura: PalInstance["auraBonus"] = {};
    const jobs = new Set<Job>([
      ...(Object.keys(def.suitability) as Job[]),
      ...(Object.keys(member.overrides ?? {}) as Job[]),
    ]);
    for (const job of jobs) {
      const permanent = member.overrides?.[job] ?? def.suitability[job] ?? 0;
      permanentLevel[job] = permanent;
      // An aura raises suitability a Pal already has; it never grants a job
      // the Pal can't do at all. A 0 stays a 0.
      const bonus = permanent > 0 ? (bonuses[job] ?? 0) : 0;
      if (bonus > 0) {
        appliedAura[job] = { amount: bonus, fromSpeciesId: carrierSpeciesByJob.get(job) ?? "" };
      }
      effectiveLevel[job] = Math.max(0, Math.min(INVESTMENT_CEILING, permanent + bonus));
    }
    return {
      instanceId: member.id,
      speciesId: member.speciesId,
      displayName: def.name,
      effectiveLevel,
      permanentLevel,
      auraBonus: appliedAura,
      fixedAssignment: member.fixedAssignment ?? null,
      permissions: member.permissions,
    };
  });

  // Pair combos are a Buffs-term speed multiplier, never baked into the
  // level stack (§7) — active for the whole base if every named pal is
  // present anywhere in the roster.
  const activePairCombos = tables.levers.pairCombos.filter((combo) =>
    combo.pals.every((id) => (speciesCounts.get(id) ?? 0) > 0),
  );

  let debuffMultiplier = 1;
  for (const debuff of tables.levers.debuffs) {
    if ((speciesCounts.get(debuff.palId) ?? 0) > 0) {
      debuffMultiplier *= 1 + debuff.workSpeedMultiplier;
    }
  }

  // Bases routinely hold several copies of one structure, and every view
  // identifies stations by name — so number the duplicates here rather than
  // rendering two rows both labelled "Improved Furnace".
  const structureCounts = new Map<string, number>();
  for (const placement of config.structures) {
    structureCounts.set(
      placement.structureId,
      (structureCounts.get(placement.structureId) ?? 0) + 1,
    );
  }
  const seenSoFar = new Map<string, number>();

  const stations: StationInstance[] = config.structures.map((placement) => {
    const def = structureDefById.get(placement.structureId);
    if (!def) throw new Error(`Unknown structure "${placement.structureId}"`);
    const researchJob = def.category === "research" ? placement.researchJob ?? "Handiwork" : undefined;
    const ordinal = (seenSoFar.get(placement.structureId) ?? 0) + 1;
    seenSoFar.set(placement.structureId, ordinal);
    const isDuplicated = (structureCounts.get(placement.structureId) ?? 0) > 1;
    return {
      instanceId: placement.id,
      structureId: def.id,
      name: isDuplicated ? `${def.name} #${ordinal}` : def.name,
      category: def.category,
      requiredJobs: researchJob ? [researchJob] : def.requiredJobs,
      // A research lab is rewritten down to a single inherited job, so the
      // mode is moot there; everywhere else "all" is the safe default and
      // only the Synthesizer currently opts into "any".
      jobRequirementMode: researchJob ? "all" : def.jobRequirementMode ?? "all",
      slots: def.slots,
      minimumSuitability: def.minimumSuitability,
      tierMultiplier: def.tierMultiplier,
      workload: def.workload,
      researchJob,
    };
  });

  return {
    id: config.id,
    name: config.name,
    pals,
    stations,
    worldSettings: { ...DEFAULT_WORLD_SETTINGS, ...config.worldSettings },
    activePairCombos,
    debuffMultiplier,
  };
}
