import { describe, expect, it } from "vitest";
import { compose, type BaseConfig, type DataTables } from "../compose";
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
