import type { Job, StructureCategory } from "./types";

/**
 * Maps (structure category, job) -> the priority_order.json `context` key
 * that task competes under. This is what makes task enumeration
 * context-aware rather than job-keyed (§4.4): the same job can occupy
 * different priority rows depending on where the work happens, and this
 * table is the single place that decision is made.
 *
 * Only categories actually present in data/structures.json are mapped.
 * Gathering/world-spawn contexts (harvestWorldSpawn, harvestFarm,
 * lumberingWorldSpawn, miningWorldSpawn) have no corresponding placeable
 * structure in v1's data and are a documented gap, not a bug — see
 * data/structures.json meta.notes.
 */
const CONTEXT_MAP: Partial<Record<StructureCategory, Partial<Record<Job, string>>>> = {
  kindling: { Kindling: "kindling", Cooling: "cooling" },
  cooking: { Handiwork: "cooking" },
  refining: { Handiwork: "refinement" },
  handiwork: { Handiwork: "handiwork", MedicineProduction: "medicine" },
  electricity: { GeneratingElectricity: "electricity" },
  cooling: { Cooling: "cooling" },
  medicine: { MedicineProduction: "medicine" },
  farming: { Planting: "plantingFarm", Watering: "wateringFarm", Farming: "ranch" },
  mining: { Mining: "miningSite" },
  lumbering: { Lumbering: "lumberingSite" },
  gathering: { Gathering: "harvestWorldSpawn" },
  transporting: { Transporting: "transport" },
  research: {},
  storage: {},
};

/**
 * Resolves the priority context for a job at a structure of the given
 * category. Returns undefined if this (category, job) pairing has no
 * mapping — callers should treat that as "this structure can't actually
 * be worked for this job" rather than falling back to a guess.
 */
export function contextForJob(
  category: StructureCategory,
  job: Job,
): string | undefined {
  return CONTEXT_MAP[category]?.[job];
}
