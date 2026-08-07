import { describe, expect, it } from "vitest";
import { compose, sanitizeBase, type BaseConfig, type DataTables } from "../compose";
import type { LeversTable, PalsTable, StructuresTable } from "../types";

const meta = { buildString: "test", source: "test", retrieved: "2026-01-01", confidence: "good" } as const;

const PALS: PalsTable = {
  meta,
  pals: [
    { id: "Ribbuny", paldexNumber: "1", name: "Ribbuny", suitability: { Handiwork: 1, Gathering: 1 }, ranchDrops: [], elements: [] },
    { id: "Solenne", paldexNumber: "2", name: "Solenne", suitability: { Handiwork: 8 }, ranchDrops: [], elements: [] },
    // Deliberately has no Handiwork at all — the aura must not invent it.
    { id: "Jetragon", paldexNumber: "3", name: "Jetragon", suitability: { Gathering: 8 }, ranchDrops: [], elements: [] },
  ],
};

const STRUCTURES: StructuresTable = { meta, structures: [] };

const LEVERS: LeversTable = {
  meta,
  auraCarriers: [{ job: "Handiwork", palId: "Ribbuny", effect: 1 }],
  leaders: [],
  pairCombos: [],
  debuffs: [],
};

const tables: DataTables = { pals: PALS, structures: STRUCTURES, levers: LEVERS };

function baseWith(roster: BaseConfig["roster"]): BaseConfig {
  return { id: "b", name: "b", roster, structures: [] };
}

describe("aura derivation (§7)", () => {
  it("gives every other pal +1 in the carrier's job", () => {
    const state = compose(
      baseWith([
        { id: "ribbuny-1", speciesId: "Ribbuny" },
        { id: "solenne-1", speciesId: "Solenne" },
      ]),
      tables,
    );
    const solenne = state.pals.find((p) => p.instanceId === "solenne-1")!;
    expect(solenne.permanentLevel.Handiwork).toBe(8);
    expect(solenne.effectiveLevel.Handiwork).toBe(9);
    expect(solenne.auraBonus.Handiwork).toEqual({ amount: 1, fromSpeciesId: "Ribbuny" });
  });

  it("excludes the carrier from its own aura", () => {
    const state = compose(
      baseWith([
        { id: "ribbuny-1", speciesId: "Ribbuny" },
        { id: "solenne-1", speciesId: "Solenne" },
      ]),
      tables,
    );
    const ribbuny = state.pals.find((p) => p.instanceId === "ribbuny-1")!;
    expect(ribbuny.effectiveLevel.Handiwork).toBe(1);
    expect(ribbuny.auraBonus.Handiwork).toBeUndefined();
  });

  it("does not stack duplicate carriers", () => {
    const state = compose(
      baseWith([
        { id: "ribbuny-1", speciesId: "Ribbuny" },
        { id: "ribbuny-2", speciesId: "Ribbuny" },
        { id: "solenne-1", speciesId: "Solenne" },
      ]),
      tables,
    );
    const solenne = state.pals.find((p) => p.instanceId === "solenne-1")!;
    expect(solenne.effectiveLevel.Handiwork).toBe(9);
  });

  it("never grants a job the pal has no suitability for", () => {
    const state = compose(
      baseWith([
        { id: "ribbuny-1", speciesId: "Ribbuny" },
        { id: "jetragon-1", speciesId: "Jetragon" },
      ]),
      tables,
    );
    const jetragon = state.pals.find((p) => p.instanceId === "jetragon-1")!;
    expect(jetragon.effectiveLevel.Handiwork ?? 0).toBe(0);
  });

  it("clamps at the investment ceiling of 10", () => {
    const state = compose(
      baseWith([
        { id: "ribbuny-1", speciesId: "Ribbuny" },
        { id: "solenne-1", speciesId: "Solenne", overrides: { Handiwork: 10 } },
      ]),
      tables,
    );
    const solenne = state.pals.find((p) => p.instanceId === "solenne-1")!;
    expect(solenne.effectiveLevel.Handiwork).toBe(10);
  });

  it("applies a user override ahead of natural suitability", () => {
    const state = compose(baseWith([{ id: "solenne-1", speciesId: "Solenne", overrides: { Handiwork: 4 } }]), tables);
    const solenne = state.pals[0];
    expect(solenne.permanentLevel.Handiwork).toBe(4);
    expect(solenne.effectiveLevel.Handiwork).toBe(4);
  });
});

describe("sanitizeBase reconciles untrusted saved state (regression: ore_mine_site)", () => {
  // Reported in the wild: "Unknown structure \"ore_mine_site\"". A base saved
  // before the 2026-08-06 structures rebuild named ids that no longer exist.
  // compose() threw on every render, every view went blank, and the editor
  // skipped rendering the offending row, so it could not even be removed.
  const realish: DataTables = {
    pals: PALS,
    structures: {
      meta,
      structures: [
        { id: "ore_mining_site", name: "Ore Mining Site", category: "mining", requiredJobs: ["Mining"], slots: 2, tierMultiplier: 1, workload: 60 },
      ],
    },
    levers: LEVERS,
  };

  it("migrates a renamed structure id instead of throwing", () => {
    const stale: BaseConfig = {
      id: "b", name: "stale",
      roster: [],
      structures: [{ id: "mine-1", structureId: "ore_mine_site" }],
    };
    expect(() => compose(stale, realish)).toThrow(/ore_mine_site/);

    const { base, notices } = sanitizeBase(stale, realish);
    expect(base.structures).toEqual([{ id: "mine-1", structureId: "ore_mining_site" }]);
    expect(notices.join(" ")).toMatch(/Renamed structure "ore_mine_site"/);
    // The whole point: the sanitized base composes.
    expect(() => compose(base, realish)).not.toThrow();
  });

  it("drops a structure it cannot resolve, and says so", () => {
    const { base, notices } = sanitizeBase(
      { id: "b", name: "x", roster: [], structures: [{ id: "s-1", structureId: "farm_plot" }] },
      realish,
    );
    expect(base.structures).toEqual([]);
    expect(notices.join(" ")).toMatch(/Removed unknown structure "farm_plot"/);
  });

  it("drops an unknown Pal species rather than throwing on it", () => {
    const { base, notices } = sanitizeBase(
      { id: "b", name: "x", roster: [{ id: "p-1", speciesId: "NotAPal" }], structures: [] },
      realish,
    );
    expect(base.roster).toEqual([]);
    expect(notices.join(" ")).toMatch(/Removed unknown Pal "NotAPal"/);
  });

  it("unpins a Pal whose fixed station was dropped, so no dangling reference survives", () => {
    const { base, notices } = sanitizeBase(
      {
        id: "b", name: "x",
        roster: [{ id: "p-1", speciesId: "Solenne", fixedAssignment: { stationInstanceId: "gone-1", job: "Handiwork" } }],
        structures: [{ id: "gone-1", structureId: "farm_plot" }],
      },
      realish,
    );
    expect(base.roster[0].fixedAssignment).toBeNull();
    expect(notices.join(" ")).toMatch(/Unpinned Solenne/);
  });

  it("is a no-op on a clean base, producing no notices", () => {
    const clean: BaseConfig = {
      id: "b", name: "clean",
      roster: [{ id: "p-1", speciesId: "Solenne" }],
      structures: [{ id: "mine-1", structureId: "ore_mining_site" }],
    };
    const { base, notices } = sanitizeBase(clean, realish);
    expect(notices).toEqual([]);
    expect(base).toEqual(clean);
  });
});
