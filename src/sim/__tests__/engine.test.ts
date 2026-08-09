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

describe("a pin cannot be outbid for its seat", () => {
  // Seats are filled greedily in instanceId order, so the pinned Pal has to
  // be seated before the ordering can hand its seat to someone else. Here
  // "a-grizz" sorts first and would take the only workbench seat, leaving
  // the Pal actually pinned to it with nothing.
  it("seats the pinned Pal even when an unpinned one sorts ahead of it", () => {
    const base: BaseConfig = {
      id: "b-pin-race",
      name: "test base",
      roster: [
        { id: "a-grizz", speciesId: "Grizzbolt" },
        {
          id: "z-grizz",
          speciesId: "Grizzbolt",
          fixedAssignment: { stationInstanceId: "wb-1", job: "Handiwork" },
        },
      ],
      structures: [{ id: "wb-1", structureId: "workbench" }],
    };
    const result = simulate(compose(base, tables), config);
    const pinned = result.pals.find((p) => p.palInstanceId === "z-grizz")!;
    expect(pinned.timeline.some((seg) => seg.stationInstanceId === "wb-1")).toBe(true);
    const unpinned = result.pals.find((p) => p.palInstanceId === "a-grizz")!;
    expect(unpinned.timeline.every((seg) => seg.stationInstanceId !== "wb-1")).toBe(true);
  });
});

describe("the achievable bar carries the same buffs as the realized work", () => {
  // A base-wide multiplier applies to the actual staffing and to the ideal
  // staffing alike, so it has to appear on both sides of the ratio and
  // cancel. Left in the numerator only, a debuff made a perfectly staffed
  // station read as badly staffed and a pair combo could hide a badly
  // staffed one at 100%.
  const debuffed: LeversTable = {
    ...LEVERS,
    debuffs: [
      { id: "hunger", palId: "Grizzbolt", description: "test debuff", workSpeedMultiplier: -0.5 },
    ],
  };
  it("reads 1.0 for a fully staffed station despite an active debuff", () => {
    const base: BaseConfig = {
      id: "b-debuff",
      name: "test base",
      roster: [{ id: "grizz-1", speciesId: "Grizzbolt" }],
      structures: [{ id: "gen-1", structureId: "generator" }],
    };
    const state = compose(base, { ...tables, levers: debuffed });
    expect(state.debuffMultiplier).toBeCloseTo(0.5, 6);
    const gen = simulate(state, config).stations.find((s) => s.stationInstanceId === "gen-1")!;
    expect(gen.throughputRatio).toBeGreaterThan(0.99);
  });

  // Same property, the other buff term: a pair combo boosts realized work,
  // and if it didn't boost the achievable bar too, a badly-staffed station
  // could read as 100% instead of a well-staffed one correctly reading 100%.
  const paired: LeversTable = {
    ...LEVERS,
    pairCombos: [
      {
        id: "combo",
        pals: ["Grizzbolt"],
        description: "test combo",
        workSpeedMultiplier: 0.75,
        jobFilter: ["GeneratingElectricity"],
        stationCategoryFilter: ["electricity"],
      },
    ],
  };
  it("reads 1.0 for a fully staffed station despite an active pair combo", () => {
    const base: BaseConfig = {
      id: "b-combo",
      name: "test base",
      roster: [{ id: "grizz-1", speciesId: "Grizzbolt" }],
      structures: [{ id: "gen-1", structureId: "generator" }],
    };
    const state = compose(base, { ...tables, levers: paired });
    expect(state.activePairCombos).toHaveLength(1);
    const gen = simulate(state, config).stations.find((s) => s.stationInstanceId === "gen-1")!;
    expect(gen.throughputRatio).toBeGreaterThan(0.99);
  });
});

describe("the research lab inherits its subject's priority row (§4.4)", () => {
  // The lab has no row of its own. Its research subject decides which row it
  // competes at, and that has to work for every job — not just the Handiwork
  // case the brief spells out.
  const withLab: StructuresTable = {
    ...STRUCTURES,
    structures: [
      ...STRUCTURES.structures,
      { id: "lab", name: "Pal Labor Research Lab", category: "research", requiredJobs: [], slots: 1, tierMultiplier: 1, workload: 200 },
    ],
  };
  const smith: PalsTable = {
    ...PALS,
    pals: [{ id: "Smith", paldexNumber: "3", name: "Smith", suitability: { Kindling: 6 }, ranchDrops: [], elements: ["Fire"] }],
  };
  const rows: PriorityRow[] = [
    ...PRIORITY_ROWS,
    { priority: 8, label: "Refinement", job: null, context: "refinement" },
  ];

  it("staffs a lab researching Kindling, which resolves at Refinement", () => {
    const base: BaseConfig = {
      id: "b-lab",
      name: "test base",
      roster: [{ id: "smith-1", speciesId: "Smith" }],
      structures: [{ id: "lab-1", structureId: "lab", researchJob: "Kindling" }],
    };
    const result = simulate(
      compose(base, { pals: smith, structures: withLab, levers: LEVERS }),
      { ...config, priorityOrder: rows },
    );
    expect(result.stations[0].throughputRatio).toBeGreaterThan(0.99);
  });

  // MedicineProduction is the one job whose native row (CONTEXT_MAP's
  // handiwork entry) isn't the row named after it — the bench's Medicine
  // Production seat competes at Handiwork (13), not the dedicated Medicine
  // row. `rows` here has no "medicine" context at all, so a lab that
  // resolved this job there would throw "No priority row for context" —
  // this test fails loudly instead of silently drifting to the wrong tier.
  it("staffs a lab researching Medicine Production, which resolves at Handiwork", () => {
    const doctor: PalsTable = {
      ...PALS,
      pals: [
        {
          id: "Doc",
          paldexNumber: "4",
          name: "Doc",
          suitability: { MedicineProduction: 6 },
          ranchDrops: [],
          elements: ["Neutral"],
        },
      ],
    };
    const base: BaseConfig = {
      id: "b-lab-medicine",
      name: "test base",
      roster: [{ id: "doc-1", speciesId: "Doc" }],
      structures: [{ id: "lab-1", structureId: "lab", researchJob: "MedicineProduction" }],
    };
    const result = simulate(
      compose(base, { pals: doctor, structures: withLab, levers: LEVERS }),
      { ...config, priorityOrder: rows },
    );
    expect(result.stations[0].throughputRatio).toBeGreaterThan(0.99);
  });
});

describe("data shapes that would hang the event loop", () => {
  it("throws on a workable station whose cycle costs no work", () => {
    const zeroWork: StructuresTable = {
      ...STRUCTURES,
      structures: [
        { ...STRUCTURES.structures.find((s) => s.id === "workbench")!, workload: 0 },
      ],
    };
    const base: BaseConfig = {
      id: "b-zero",
      name: "test base",
      roster: [{ id: "grizz-1", speciesId: "Grizzbolt" }],
      structures: [{ id: "wb-1", structureId: "workbench" }],
    };
    expect(() =>
      simulate(compose(base, { ...tables, structures: zeroWork }), config),
    ).toThrow(/workload/);
  });
});

describe("jobRequirementMode: alternatives vs. concurrent tasks", () => {
  // The Ancient Material Synthesizer's shape: two acceptable suitabilities,
  // one seat. Two Pals, each suited to exactly one of them, so the "any" vs
  // "all" reading is directly observable in how many of them get to work.
  const SITE_ROWS: PriorityRow[] = [
    ...PRIORITY_ROWS,
    { priority: 15, label: "Lumbering (Site)", job: "Lumbering", context: "lumberingSite" },
    { priority: 15, label: "Mining (Site)", job: "Mining", context: "miningSite" },
  ];
  const SITE_CURVES: WorkValueGroup[] = [
    ...WORK_VALUE_GROUPS,
    { id: "gathering-planting-watering-lumbering-mining", jobs: ["Lumbering", "Mining"], fit: { a: 0.9495246806086602, b: 3.7548875021634687 }, confidence: "good" },
  ];
  const crew: PalsTable = {
    ...PALS,
    pals: [
      { id: "Lumberjack", paldexNumber: "1", name: "Lumberjack", suitability: { Lumbering: 8 }, ranchDrops: [], elements: ["Grass"] },
      { id: "Digger", paldexNumber: "2", name: "Digger", suitability: { Mining: 8 }, ranchDrops: [], elements: ["Ground"] },
    ],
  };
  const synthTable = (mode: "any" | "all"): StructuresTable => ({
    ...STRUCTURES,
    structures: [
      {
        id: "synth",
        name: "Ancient Material Synthesizer",
        category: "deforest_mining",
        requiredJobs: ["Lumbering", "Mining"],
        jobRequirementMode: mode,
        slots: 1,
        tierMultiplier: 1,
        workload: 150,
      },
    ],
  });
  const base: BaseConfig = {
    id: "b-synth",
    name: "test base",
    roster: [{ id: "lum-1", speciesId: "Lumberjack" }, { id: "dig-1", speciesId: "Digger" }],
    structures: [{ id: "synth-1", structureId: "synth" }],
  };
  const runWith = (mode: "any" | "all") =>
    simulate(compose(base, { pals: crew, structures: synthTable(mode), levers: LEVERS }), {
      ...config,
      priorityOrder: SITE_ROWS,
      workValueCurves: SITE_CURVES,
    });

  const workedCount = (result: ReturnType<typeof simulate>) =>
    result.pals.filter((p) => p.timeline.some((seg) => seg.stationInstanceId !== null)).length;

  it("under \"any\", the two jobs are alternatives competing for ONE seat", () => {
    const result = runWith("any");
    expect(workedCount(result)).toBe(1);
    // One seat means one occupant at every instant, never two.
    const station = result.stations.find((s) => s.stationInstanceId === "synth-1")!;
    expect(Math.max(...station.occupancy.map((i) => i.occupantCount))).toBe(1);
  });

  it("under \"all\", the same two jobs are concurrent tasks with a seat each", () => {
    const result = runWith("all");
    expect(workedCount(result)).toBe(2);
    const station = result.stations.find((s) => s.stationInstanceId === "synth-1")!;
    expect(Math.max(...station.occupancy.map((i) => i.occupantCount))).toBe(2);
  });

  it("does not let \"any\" double the achievable output by counting both jobs", () => {
    // The regression this whole change exists to prevent: reading the list as
    // "all" gave the station two independent workload queues, so a single
    // seat's worth of Pals appeared to produce two seats' worth of work.
    const any = runWith("any");
    const all = runWith("all");
    const ratioOf = (r: ReturnType<typeof simulate>) =>
      r.stations.find((s) => s.stationInstanceId === "synth-1")!.throughputRatio;
    // Both read as fully staffed against their own achievable bar...
    expect(ratioOf(any)).toBeGreaterThan(0.99);
    expect(ratioOf(all)).toBeGreaterThan(0.99);
    // ...but "all" is doing twice the real work, which is the bug.
    const workUnits = (r: ReturnType<typeof simulate>) =>
      r.stations.find((s) => s.stationInstanceId === "synth-1")!.occupancy.reduce(
        (sum, i) => sum + i.occupantCount * (i.endTime - i.startTime),
        0,
      );
    expect(workUnits(all)).toBeCloseTo(workUnits(any) * 2, 0);
  });
});

describe("minimumSuitability is a hard gate, not a label", () => {
  // The Ancient Power Generator publishes Required Level 6 on its Generating
  // Electricity row. Grizzbolt has 5 — one short.
  const ancientGen: StructuresTable = {
    ...STRUCTURES,
    structures: [
      ...STRUCTURES.structures,
      {
        id: "ancient_generator",
        name: "Ancient Power Generator",
        category: "electricity",
        requiredJobs: ["GeneratingElectricity"],
        slots: 2,
        tierMultiplier: 1,
        workload: 90,
        minimumSuitability: { GeneratingElectricity: 6 },
      },
    ],
  };
  const localTables: DataTables = { pals: PALS, structures: ancientGen, levers: LEVERS };

  it("refuses a Pal below the floor even when nothing else competes for it", () => {
    const base: BaseConfig = {
      id: "b-gen",
      name: "test base",
      roster: [{ id: "grizz-1", speciesId: "Grizzbolt" }],
      structures: [{ id: "agen-1", structureId: "ancient_generator" }],
    };
    const result = simulate(compose(base, localTables), config);
    const gen = result.stations.find((s) => s.stationInstanceId === "agen-1")!;
    expect(gen.throughputRatio).toBe(0);
    expect(gen.longestDarkRunSeconds).toBeCloseTo(600, 0);
  });

  it("is not bypassed by a fixed assignment", () => {
    // A pin injects at priority 4 and short-circuits ranking, but the game
    // refuses the placement outright — a pin must not out-rank a hard gate.
    const base: BaseConfig = {
      id: "b-gen-pin",
      name: "test base",
      roster: [
        {
          id: "grizz-1",
          speciesId: "Grizzbolt",
          fixedAssignment: { stationInstanceId: "agen-1", job: "GeneratingElectricity" },
        },
      ],
      structures: [{ id: "agen-1", structureId: "ancient_generator" }],
    };
    const result = simulate(compose(base, localTables), config);
    expect(result.stations.find((s) => s.stationInstanceId === "agen-1")!.throughputRatio).toBe(0);
  });

  it("admits Pals that clear the floor and passes over the one that doesn't", () => {
    const mixed: PalsTable = {
      ...PALS,
      pals: [
        ...PALS.pals,
        { id: "Sparky", paldexNumber: "2", name: "Sparky", suitability: { GeneratingElectricity: 7 }, ranchDrops: [], elements: ["Electric"] },
      ],
    };
    const base: BaseConfig = {
      id: "b-gen-ok",
      name: "test base",
      roster: [
        { id: "grizz-1", speciesId: "Grizzbolt" },
        { id: "sparky-1", speciesId: "Sparky" },
        { id: "sparky-2", speciesId: "Sparky" },
      ],
      structures: [{ id: "agen-1", structureId: "ancient_generator" }],
    };
    const result = simulate(compose(base, { ...localTables, pals: mixed }), config);
    const gen = result.stations.find((s) => s.stationInstanceId === "agen-1")!;
    // Both seats taken by the two eligible Pals; Grizzbolt is turned away
    // rather than filling a seat and quietly under-producing in it.
    expect(gen.throughputRatio).toBeGreaterThan(0.99);
    expect(Math.max(...gen.occupancy.map((i) => i.occupantCount))).toBe(2);
    const grizz = result.pals.find((p) => p.palInstanceId === "grizz-1")!;
    expect(grizz.timeline.every((seg) => seg.stationInstanceId !== "agen-1")).toBe(true);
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
