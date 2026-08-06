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
