import { describe, expect, it } from "vitest";
import { simulate, type SimConfig } from "../engine";
import { compose, type BaseConfig, type DataTables } from "../compose";
import type { LeversTable, PalsTable, PriorityRow, StructuresTable } from "../types";
import type { WorkValueGroup } from "../workValue";

const PRIORITY_ROWS: PriorityRow[] = [
  { priority: 6, label: "Generating Electricity", job: "GeneratingElectricity", context: "electricity" },
  { priority: 13, label: "Handiwork", job: "Handiwork", context: "handiwork" },
  { priority: 19, label: "Cooling", job: "Cooling", context: "cooling" },
];

const WORK_VALUE_GROUPS: WorkValueGroup[] = [
  { id: "handiwork-kindling-medicine", jobs: ["Handiwork", "Kindling", "MedicineProduction"], fit: { a: 0.9495246806086602, b: 3.7548875021634687 }, confidence: "good" },
  { id: "electricity", jobs: ["GeneratingElectricity"], fit: { a: 15.382343031747636, b: 2.415037499278844 }, confidence: "good" },
  { id: "cooling", jobs: ["Cooling"], fit: { a: 4.018568018970325, b: 2.3959286763311396 }, confidence: "unverified" },
];

const PALS: PalsTable = {
  meta: { buildString: "test", source: "test", retrieved: "2026-01-01", confidence: "good" },
  pals: [
    {
      id: "Grizzbolt",
      paldexNumber: "185",
      name: "Grizzbolt",
      suitability: { GeneratingElectricity: 5, Handiwork: 4 },
      ranchDrops: [],
      elements: ["Electric"],
    },
  ],
};

const STRUCTURES: StructuresTable = {
  meta: { buildString: "test", source: "test", retrieved: "2026-01-01", confidence: "good" },
  structures: [
    { id: "workbench", name: "Workbench", category: "handiwork", requiredJobs: ["Handiwork"], slots: 1, tierMultiplier: 1, workload: 100 },
    { id: "generator", name: "Power Generator", category: "electricity", requiredJobs: ["GeneratingElectricity"], slots: 1, tierMultiplier: 1, workload: 100 },
  ],
};

const LEVERS: LeversTable = {
  meta: { buildString: "test", source: "test", retrieved: "2026-01-01", confidence: "good" },
  auraCarriers: [],
  leaders: [],
  pairCombos: [],
  debuffs: [],
};

const tables: DataTables = { pals: PALS, structures: STRUCTURES, levers: LEVERS };
const config: SimConfig = {
  priorityOrder: PRIORITY_ROWS,
  workValueCurves: WORK_VALUE_GROUPS,
  globalEfficiency: 1,
  durationSeconds: 600,
};

describe("thesis case: Grizzbolt abandons the workbench for the generator", () => {
  it("assigns 100% of the run to Electricity (priority 6) over Handiwork (priority 13)", () => {
    const base: BaseConfig = {
      id: "b1",
      name: "test base",
      roster: [{ id: "grizz-1", speciesId: "Grizzbolt" }],
      structures: [
        { id: "wb-1", structureId: "workbench" },
        { id: "gen-1", structureId: "generator" },
      ],
    };
    const result = simulate(compose(base, tables), config);

    const workbench = result.stations.find((s) => s.stationInstanceId === "wb-1")!;
    const generator = result.stations.find((s) => s.stationInstanceId === "gen-1")!;

    expect(generator.throughputRatio).toBeGreaterThan(0.99);
    expect(workbench.throughputRatio).toBe(0);
    expect(workbench.longestDarkRunSeconds).toBeCloseTo(600, 0);

    const palTimeline = result.pals[0].timeline;
    expect(palTimeline.every((seg) => seg.stationInstanceId !== "wb-1")).toBe(true);
  });
});

describe("fixed assignment short-circuits priority (§4.4 priority 4)", () => {
  it("keeps a fixed-assigned pal on the workbench even though Electricity outranks it", () => {
    const base: BaseConfig = {
      id: "b2",
      name: "test base",
      roster: [
        {
          id: "grizz-1",
          speciesId: "Grizzbolt",
          fixedAssignment: { stationInstanceId: "wb-1", job: "Handiwork" },
        },
      ],
      structures: [
        { id: "wb-1", structureId: "workbench" },
        { id: "gen-1", structureId: "generator" },
      ],
    };
    const result = simulate(compose(base, tables), config);
    const workbench = result.stations.find((s) => s.stationInstanceId === "wb-1")!;
    expect(workbench.throughputRatio).toBeGreaterThan(0);
    const generator = result.stations.find((s) => s.stationInstanceId === "gen-1")!;
    expect(generator.throughputRatio).toBe(0);
  });
});

describe("cooling is dead last (§4.4 priority 19)", () => {
  it("never gets worked when any other suitable job is available", () => {
    const palsWithCooling: PalsTable = {
      ...PALS,
      pals: [
        {
          id: "Multi",
          paldexNumber: "1",
          name: "Multi",
          suitability: { Handiwork: 8, Cooling: 8 },
          ranchDrops: [],
          elements: ["Neutral"],
        },
      ],
    };
    const structuresWithCooler: StructuresTable = {
      ...STRUCTURES,
      structures: [
        ...STRUCTURES.structures,
        { id: "cooler", name: "Cooler", category: "cooling", requiredJobs: ["Cooling"], slots: 1, tierMultiplier: 1, workload: 100 },
      ],
    };
    const localTables: DataTables = { pals: palsWithCooling, structures: structuresWithCooler, levers: LEVERS };
    const base: BaseConfig = {
      id: "b3",
      name: "test base",
      roster: [{ id: "m-1", speciesId: "Multi" }],
      structures: [
        { id: "wb-1", structureId: "workbench" },
        { id: "cooler-1", structureId: "cooler" },
      ],
    };
    const result = simulate(compose(base, localTables), { ...config, workValueCurves: [...WORK_VALUE_GROUPS] });
    const cooler = result.stations.find((s) => s.stationInstanceId === "cooler-1")!;
    expect(cooler.throughputRatio).toBe(0);
  });
});
