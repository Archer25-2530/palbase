// Validates referential integrity across the /data tables described in
// src/sim/types.ts. Run: node scripts/validate-data.mjs

import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const dataDir = path.join(root, "data");

const JOBS = new Set([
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
]);

const errors = [];
const warn = (msg) => errors.push(msg);

function loadJson(file) {
  return JSON.parse(readFileSync(path.join(dataDir, file), "utf8"));
}

const pals = loadJson("pals.json");
const structures = loadJson("structures.json");
const priorityOrder = loadJson("priority_order.json");
const levers = loadJson("levers.json");
const workValueCurves = loadJson("work_value_curves.json");

for (const table of [pals, structures, priorityOrder, levers, workValueCurves]) {
  if (!table.meta?.buildString || !table.meta?.source || !table.meta?.retrieved) {
    warn(`Table missing required meta fields: ${JSON.stringify(table.meta)}`);
  }
}

const palIds = new Set(pals.pals.map((p) => p.id));
if (palIds.size !== pals.pals.length) warn("Duplicate pal id detected");

for (const p of pals.pals) {
  for (const job of Object.keys(p.suitability)) {
    if (!JOBS.has(job)) warn(`Pal ${p.id} has invalid job key "${job}"`);
    const v = p.suitability[job];
    if (v < 0 || v > 10) warn(`Pal ${p.id} has out-of-range suitability ${job}=${v}`);
  }
}

const structureIds = new Set();
for (const s of structures.structures) {
  if (structureIds.has(s.id)) warn(`Duplicate structure id ${s.id}`);
  structureIds.add(s.id);
  for (const job of s.requiredJobs) {
    if (!JOBS.has(job)) warn(`Structure ${s.id} references invalid job "${job}"`);
  }
  // The build brief assumed a max of two required jobs. Game data disproves
  // that: plantations need Planting + Watering + Gathering. Three is the
  // real ceiling observed so far, so flag anything beyond it as suspect.
  if (s.requiredJobs.length > 3) {
    warn(`Structure ${s.id} has ${s.requiredJobs.length} required jobs; no station in 1.0 is known to need more than 3`);
  }
  if (s.slots < 0) warn(`Structure ${s.id} has negative slots`);

  // These two only bite a structure that is actually worked, which is why
  // the Monitoring Stand (no required jobs, no workload, no slots) is fine.
  // A workable station with no workload completes its cycle in zero time and
  // makes the engine's event loop schedule an event at the current instant
  // forever — a hung tab, not a wrong number. One with no slots is merely
  // dead, but dead silently.
  if (s.requiredJobs.length > 0 && !(s.workload > 0)) {
    warn(`Structure ${s.id} requires work but has workload ${s.workload}; a cycle that completes instantly hangs the sim`);
  }
  if (s.requiredJobs.length > 0 && !(s.slots >= 1)) {
    warn(`Structure ${s.id} requires work but has ${s.slots} slots, so no Pal could ever work it`);
  }

  // A bare list of two jobs is ambiguous, and guessing wrong is exactly how
  // the Ancient Material Synthesizer shipped seating two Pals instead of one.
  // Anything with a choice to make has to state which it is.
  if (s.jobRequirementMode !== undefined && !["all", "any"].includes(s.jobRequirementMode)) {
    warn(`Structure ${s.id} has invalid jobRequirementMode "${s.jobRequirementMode}" (expected "all" or "any")`);
  }
  if (s.requiredJobs.length > 1 && s.jobRequirementMode === undefined) {
    warn(
      `Structure ${s.id} lists ${s.requiredJobs.length} required jobs but declares no jobRequirementMode — state whether they are concurrent tasks ("all") or alternatives for one seat ("any")`,
    );
  }
  if (s.requiredJobs.length <= 1 && s.jobRequirementMode !== undefined) {
    warn(`Structure ${s.id} declares jobRequirementMode with ${s.requiredJobs.length} required job(s), where it has no meaning`);
  }

  // The engine gates assignment on these, so a floor naming a job the
  // structure doesn't require is dead weight that reads as if it bites.
  for (const [job, level] of Object.entries(s.minimumSuitability ?? {})) {
    if (!JOBS.has(job)) warn(`Structure ${s.id} minimumSuitability references invalid job "${job}"`);
    if (!s.requiredJobs.includes(job)) {
      warn(`Structure ${s.id} sets a minimumSuitability for ${job}, which is not one of its requiredJobs — it would never be checked`);
    }
    if (!Number.isInteger(level) || level < 1 || level > 10) {
      warn(`Structure ${s.id} has out-of-range minimumSuitability ${job}=${level}`);
    }
  }
}

// Every (category, job) pairing a structure declares must resolve to a real
// priority context. Without this, a mis-categorized structure silently
// becomes unworkable in the sim instead of failing loudly — which is how the
// pre-2026-08-06 version of structures.json shipped wrong for weeks.
const CONTEXT_MAP = {
  cooking: { Kindling: "cooking" },
  refining: { Kindling: "refinement", Cooling: "refinement" },
  milling: { Watering: "refinement" },
  handiwork: { Handiwork: "handiwork", MedicineProduction: "handiwork" },
  deforest_mining: { Lumbering: "lumberingSite", Mining: "miningSite" },
  mining: { Mining: "miningSite" },
  lumbering: { Lumbering: "lumberingSite" },
  electricity: { GeneratingElectricity: "electricity", Watering: "electricity" },
  cooling: { Cooling: "cooling" },
  medicine: { MedicineProduction: "medicine" },
  farming: { Planting: "plantingFarm", Watering: "wateringFarm", Gathering: "harvestFarm" },
  ranch: { Farming: "ranch" },
  gathering: { Gathering: "harvestWorldSpawn" },
  transporting: { Transporting: "transport" },
  research: {},
  management: {},
  storage: {},
};
for (const s of structures.structures) {
  if (!(s.category in CONTEXT_MAP)) {
    warn(`Structure ${s.id} has unknown category "${s.category}"`);
    continue;
  }
  for (const job of s.requiredJobs) {
    if (!CONTEXT_MAP[s.category][job]) {
      warn(`Structure ${s.id} (category "${s.category}") requires ${job}, but that pairing maps to no priority context — the sim would treat this station as unworkable`);
    }
  }
}

const priorities = new Map();
for (const row of priorityOrder.rows) {
  if (row.priority < 1 || row.priority > 19) warn(`Priority row "${row.context}" out of 1-19 range`);
  if (row.job !== null && !JOBS.has(row.job)) warn(`Priority row "${row.context}" references invalid job "${row.job}"`);
  if (priorities.has(row.context)) warn(`Duplicate priority context "${row.context}"`);
  priorities.set(row.context, row.priority);
}
const distinctPriorities = new Set(priorityOrder.rows.map((r) => r.priority));
for (let i = 1; i <= 19; i++) {
  if (!distinctPriorities.has(i)) warn(`Priority order is missing tier ${i}`);
}

for (const c of levers.auraCarriers) {
  if (!JOBS.has(c.job)) warn(`Aura carrier references invalid job "${c.job}"`);
  if (!palIds.has(c.palId)) warn(`Aura carrier references unknown pal "${c.palId}"`);
}
for (const l of levers.leaders) {
  if (!JOBS.has(l.job)) warn(`Leader references invalid job "${l.job}"`);
  if (!palIds.has(l.palId)) warn(`Leader references unknown pal "${l.palId}"`);
}
for (const pc of levers.pairCombos) {
  for (const id of pc.pals) {
    if (!palIds.has(id)) warn(`Pair combo ${pc.id} references unknown pal "${id}"`);
  }
}
for (const d of levers.debuffs) {
  if (!palIds.has(d.palId)) warn(`Debuff ${d.id} references unknown pal "${d.palId}"`);
}

for (const g of workValueCurves.groups) {
  for (const job of g.jobs) {
    if (!JOBS.has(job)) warn(`Work-value curve group ${g.id} references invalid job "${job}"`);
  }
}

const templatesDir = path.join(dataDir, "templates");
for (const file of readdirSync(templatesDir)) {
  const t = loadJson(path.join("templates", file));
  for (const s of t.structures ?? []) {
    if (!structureIds.has(s.structureId)) {
      warn(`Template ${t.id} references unknown structure "${s.structureId}"`);
    }
  }
  for (const r of t.suggestedRoster ?? []) {
    if (!palIds.has(r.palId)) {
      warn(`Template ${t.id} references unknown pal "${r.palId}"`);
    }
  }
}

if (errors.length > 0) {
  console.error(`Data validation failed with ${errors.length} issue(s):`);
  for (const e of errors) console.error(" -", e);
  process.exit(1);
}

console.log(
  `Data validation passed: ${pals.pals.length} pals, ${structures.structures.length} structures, ${priorityOrder.rows.length} priority rows, ${levers.auraCarriers.length} aura carriers, ${levers.leaders.length} leaders, ${levers.pairCombos.length} pair combos.`,
);
