import type { Job, StructureCategory } from "./types";

/**
 * Maps (structure category, job) -> the priority_order.json `context` key
 * that task competes under. This is what makes task enumeration
 * context-aware rather than job-keyed (§4.4): the same job can occupy
 * different priority rows depending on where the work happens, and this
 * table is the single place that decision is made.
 *
 * Note the distinction this table exists to preserve: the JOB is which
 * suitability stat lets a Pal do the work, the CONTEXT is which priority
 * row the task competes at. They are frequently different stats. Cooking
 * and smelting both draw on Kindling, but cooking competes at 9 and
 * refining at 8. The Ancient Material Synthesizer draws on Lumbering and
 * Mining, so it competes at 15 alongside logging and mining sites rather
 * than with the workbenches at 13.
 */
const CONTEXT_MAP: Partial<Record<StructureCategory, Partial<Record<Job, string>>>> = {
  // Kindling-suited, but cooking is its own row at priority 9.
  cooking: { Kindling: "cooking" },
  // Kindling-suited; furnaces are Refinement at priority 8.
  refining: { Kindling: "refinement" },
  // Mill and Crusher are Watering-suited. The priority table has no row of
  // its own for milling, so they are modeled as Refinement (8) alongside
  // the furnaces. ASSUMPTION — see data/structures.json meta.notes.
  milling: { Watering: "refinement" },
  handiwork: { Handiwork: "handiwork" },
  // Requires Lumbering OR Mining, each competing at its Site row (15).
  deforest_mining: { Lumbering: "lumberingSite", Mining: "miningSite" },
  mining: { Mining: "miningSite" },
  lumbering: { Lumbering: "lumberingSite" },
  electricity: { GeneratingElectricity: "electricity" },
  cooling: { Cooling: "cooling" },
  medicine: { MedicineProduction: "medicine" },
  // Plantations need planting and watering to grow the crop (both 11) and
  // Gathering to bring the harvest in (Harvest (Farm), 10).
  farming: { Planting: "plantingFarm", Watering: "wateringFarm", Gathering: "harvestFarm" },
  ranch: { Farming: "ranch" },
  gathering: { Gathering: "harvestWorldSpawn" },
  transporting: { Transporting: "transport" },
  // The research lab is not its own priority row — it inherits whichever
  // suitability the research subject uses (§4.4), resolved at sim time.
  research: {},
  management: {},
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
