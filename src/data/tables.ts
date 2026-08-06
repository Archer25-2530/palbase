import palsRaw from "@data/pals.json";
import structuresRaw from "@data/structures.json";
import priorityOrderRaw from "@data/priority_order.json";
import leversRaw from "@data/levers.json";
import workValueCurvesRaw from "@data/work_value_curves.json";

import oreTemplate from "@data/templates/ore.json";
import cakeTemplate from "@data/templates/cake.json";
import ingotTemplate from "@data/templates/ingot.json";
import ranchTemplate from "@data/templates/ranch.json";
import breedingTemplate from "@data/templates/breeding.json";
import workshopTemplate from "@data/templates/workshop.json";

import type {
  LeversTable,
  PalsTable,
  PriorityTable,
  StructuresTable,
  TableMeta,
} from "@sim/types";
import type { DataTables } from "@sim/compose";
import type { WorkValueGroup } from "@sim/workValue";

// The JSON files are validated by scripts/validate-data.mjs in CI before a
// build is allowed through, so these casts assert a contract that's checked
// upstream rather than papering over an unchecked one.
export const pals = palsRaw as PalsTable;
export const structures = structuresRaw as StructuresTable;
export const priorityOrder = priorityOrderRaw as PriorityTable;
export const levers = leversRaw as LeversTable;
export const workValueCurves = workValueCurvesRaw as {
  meta: TableMeta;
  groups: WorkValueGroup[];
};

export const tables: DataTables = { pals, structures, levers };

export interface BaseTemplate {
  id: string;
  name: string;
  description: string;
  structures: { structureId: string; count: number }[];
  suggestedRoster: { palId: string; count: number }[];
}

export const templates: BaseTemplate[] = [
  oreTemplate,
  ingotTemplate,
  cakeTemplate,
  ranchTemplate,
  workshopTemplate,
  breedingTemplate,
] as BaseTemplate[];

/** Every table's provenance, for the methodology drawer (§5.2, §10). */
export const allTableMeta: { label: string; meta: TableMeta }[] = [
  { label: "Pals + suitability", meta: pals.meta },
  { label: "Structures", meta: structures.meta },
  { label: "Priority order", meta: priorityOrder.meta },
  { label: "Levers (auras, leaders, pair combos)", meta: levers.meta },
  { label: "Work-value curves", meta: workValueCurves.meta },
];

/** Rendered in the footer so a data swap is visible at a glance (§5.1). */
export const gameBuildString = pals.meta.buildString;

export const palById = new Map(pals.pals.map((p) => [p.id, p]));
export const structureById = new Map(structures.structures.map((s) => [s.id, s]));
