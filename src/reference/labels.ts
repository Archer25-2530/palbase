import type { Job } from "@sim/types";

export type DrawerId =
  | "priority"
  | "scaling"
  | "leaders"
  | "structures"
  | "levers"
  | "methodology";

export const DRAWER_TITLES: Record<DrawerId, string> = {
  priority: "Work assignment priority order",
  scaling: "Work value scaling curves",
  leaders: "Job leaders & aura carriers",
  structures: "Structure index",
  levers: "Upgrade levers",
  methodology: "Methodology & data provenance",
};

/** Job ids are stored without spaces so they're safe as object keys; this is
 * the only place they get turned back into the game's own wording. */
const JOB_LABELS: Record<Job, string> = {
  Kindling: "Kindling",
  Watering: "Watering",
  Planting: "Planting",
  GeneratingElectricity: "Generating Electricity",
  Handiwork: "Handiwork",
  Gathering: "Gathering",
  Lumbering: "Lumbering",
  Mining: "Mining",
  MedicineProduction: "Medicine Production",
  Cooling: "Cooling",
  Transporting: "Transporting",
  Farming: "Farming",
};

export function jobLabel(job: Job): string {
  return JOB_LABELS[job];
}

/**
 * How a station's work requirement reads. The separator is the whole point:
 * "+" means concurrent tasks that each need their own Pal (a plantation
 * needs planting AND watering AND harvesting), "or" means alternatives for
 * a single seat (the Ancient Material Synthesizer takes one Pal working
 * either Lumbering or Mining). Rendering both as "+" is what let the
 * Synthesizer read as a two-Pal station on every screen.
 */
export function requirementLabel(
  requiredJobs: Job[],
  mode: "all" | "any" = "all",
): string {
  if (requiredJobs.length === 0) return "no job";
  return requiredJobs.map(jobLabel).join(mode === "any" ? " or " : " + ");
}
