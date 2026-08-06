// Normalizes the raw MagitekZed/palworld-helper extract (data/raw) into the
// canonical pals table (data/pals.json) described in src/sim/types.ts.
//
// Run: node scripts/normalize-pals.mjs

import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const WORK_KEY_TO_JOB = {
  Kindling: "Kindling",
  Watering: "Watering",
  Planting: "Planting",
  "Generating Electricity": "GeneratingElectricity",
  Handiwork: "Handiwork",
  Gathering: "Gathering",
  Lumbering: "Lumbering",
  Mining: "Mining",
  "Medicine Production": "MedicineProduction",
  Cooling: "Cooling",
  Transporting: "Transporting",
  Farming: "Farming",
};

const suitability = readFileSync(
  path.join(root, "data/raw/pals_work_suitability.json"),
  "utf8",
);
const partnerSkills = readFileSync(
  path.join(root, "data/raw/pals_partner_skills.json"),
  "utf8",
);

const suitabilityData = JSON.parse(suitability);
const partnerSkillData = JSON.parse(partnerSkills);

const pals = suitabilityData.pals.map((raw) => {
  const jobSuitability = {};
  for (const [rawKey, value] of Object.entries(raw.works ?? {})) {
    const job = WORK_KEY_TO_JOB[rawKey];
    if (!job) {
      throw new Error(`Unknown work key "${rawKey}" on ${raw.name}`);
    }
    jobSuitability[job] = value;
  }

  const skill = partnerSkillData.pals[raw.name];

  return {
    id: raw.slug,
    paldexNumber: raw.paldex,
    name: raw.name,
    suitability: jobSuitability,
    partnerSkill: skill
      ? { name: skill.skill, description: skill.desc, tags: skill.tags }
      : undefined,
    ranchDrops: (raw.ranch ?? []).map((r) => r.name),
    icon: raw.icon,
    elements: raw.elements ?? [],
  };
});

const table = {
  meta: {
    buildString: "1.0 (released 2026-07-10)",
    source:
      "MagitekZed/palworld-helper data/pals_work_suitability.json + data/pals_partner_skills.json (paldb.cc-derived)",
    retrieved: "2026-07-27",
    confidence: "good",
    notes:
      "298 pals; Astralym (paldex #204) excluded upstream as an uncatchable/unbreedable story boss. Partner skill tags are upstream-derived from trigger phrases, not first-party.",
  },
  pals,
};

writeFileSync(
  path.join(root, "data/pals.json"),
  JSON.stringify(table, null, 2) + "\n",
);

console.log(`Wrote data/pals.json with ${pals.length} pals.`);
