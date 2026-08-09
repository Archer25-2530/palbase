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
 *
 * THE STATION-REQUEST RULE. Work a station asks for competes at THAT
 * STATION'S row, whatever suitability happens to back it — a bench asking
 * for Handiwork, a cooking pot asking for Kindling and an Ancient Furnace
 * asking for Cooling are all the same kind of thing, a station work request,
 * and they sit in the station's bucket. The rows named after a bare job
 * (Cooling 19, Watering 12, Harvesting (World Spawn) 18) are for the AMBIENT
 * version of that job — cooling a Cooler Box or a Refrigerator, watering
 * loose crops — not for a station that happens to need the same stat. So a
 * dual-requirement station's two seats compete at the SAME row as each
 * other, and every row in this table maps its category's jobs to one
 * context. A mapping that sends one of a station's jobs somewhere else is a
 * bug: it was briefly true of the Ancient Furnace's Cooling seat, which
 * modeled the station as unrunnable-in-practice by putting half of it at
 * priority 19, dead last behind everything.
 */
const CONTEXT_MAP: Partial<Record<StructureCategory, Partial<Record<Job, string>>>> = {
  // Kindling-suited, but cooking is its own row at priority 9.
  cooking: { Kindling: "cooking" },
  // Kindling-suited; furnaces are Refinement at priority 8. The Ancient
  // Furnace's second seat is Cooling ("melted with fire, then quickly cooled
  // and solidified using ice") and it competes at Refinement too, NOT at the
  // generic Cooling row — see the station-request rule above. Owner-confirmed:
  // the ice half of the furnace is a station work request exactly like the
  // fire half, not the ambient cooling that a Cooler Box asks for.
  refining: { Kindling: "refinement", Cooling: "refinement" },
  // Mill and Crusher are Watering-suited. The priority table has no row of
  // its own for milling, so they are modeled as Refinement (8) alongside
  // the furnaces. ASSUMPTION — see data/structures.json meta.notes.
  milling: { Watering: "refinement" },
  // The Ancient Workbench's second seat is Medicine Production, competing at
  // the bench's own Handiwork row (13) rather than the dedicated Medicine
  // row (12). Consequence worth knowing: a Pal with Medicine Production will
  // choose a Medicine Workbench over an Ancient Workbench, because 12 beats
  // 13 — the Ancient bench is the lower-priority home for that suitability.
  handiwork: { Handiwork: "handiwork", MedicineProduction: "handiwork" },
  // Requires Lumbering OR Mining, each competing at its Site row (15).
  deforest_mining: { Lumbering: "lumberingSite", Mining: "miningSite" },
  mining: { Mining: "miningSite" },
  lumbering: { Lumbering: "lumberingSite" },
  // The Ancient Power Generator "is prone to overheating while in operation"
  // and takes a second Pal with any level of Watering to keep it down. That
  // seat competes at the generator's own Electricity row (6), not the generic
  // Watering row (12) — a Pal cooling the generator is answering the
  // station's request, the same as the Pal powering it.
  electricity: { GeneratingElectricity: "electricity", Watering: "electricity" },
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

/**
 * The station category a job is most typically performed at. Two callers
 * need it and they need the same answer: the job ledger, to pick one
 * representative priority number for a job that occupies several rows
 * depending on context, and the research lab, which has no row of its own
 * and inherits whichever suitability the research subject uses (§4.4).
 *
 * Every job maps to a category that maps it back, so `contextForJob` on
 * this category always resolves — which is the property the research lab
 * depends on. Resolving the lab through a hard-coded "handiwork" category
 * instead left a lab researching anything but Handiwork or Medicine
 * Production with no context at all, and therefore unstaffable by the
 * priority order while still staffable by a pin.
 */
export function defaultCategoryForJob(job: Job): StructureCategory {
  switch (job) {
    // Kindling backs both cooking (9) and refining (8); refining is the
    // tighter constraint and the more common base use, so it's shown.
    case "Kindling":
      return "refining";
    case "Watering":
    case "Planting":
      return "farming";
    case "Farming":
      return "ranch";
    case "GeneratingElectricity":
      return "electricity";
    case "Handiwork":
      return "handiwork";
    case "Gathering":
      return "gathering";
    case "Lumbering":
      return "lumbering";
    case "Mining":
      return "mining";
    // The Ancient Workbench's Medicine Production seat competes at the
    // bench's own Handiwork row (13), not the dedicated Medicine row (12) —
    // see CONTEXT_MAP's handiwork entry. A lab researching Medicine
    // Production has to inherit that same row, or it silently competes one
    // priority tier tighter than the ordinary bench does.
    case "MedicineProduction":
      return "handiwork";
    case "Cooling":
      return "cooling";
    case "Transporting":
      return "transporting";
  }
}
