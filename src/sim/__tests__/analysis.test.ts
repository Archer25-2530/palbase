import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { compose, type BaseConfig, type DataTables } from "../compose";
import { simulate, type SimConfig } from "../engine";
import { analyze } from "../analysis";
import type { LeversTable, PalsTable, PriorityTable, StructuresTable } from "../types";
import type { WorkValueGroup } from "../workValue";

// The analysis layer is what every view renders, so it's exercised against
// the real shipped data rather than hand-built fakes — a bad join between
// analysis and /data should fail here, not in the browser.
const dataDir = path.resolve(__dirname, "../../../data");
const load = <T,>(f: string): T => JSON.parse(readFileSync(path.join(dataDir, f), "utf8")) as T;

const tables: DataTables = {
  pals: load<PalsTable>("pals.json"),
  structures: load<StructuresTable>("structures.json"),
  levers: load<LeversTable>("levers.json"),
};
const priorityOrder = load<PriorityTable>("priority_order.json");
const workValueCurves = load<{ groups: WorkValueGroup[] }>("work_value_curves.json").groups;
const priorityByContext = new Map(priorityOrder.rows.map((r) => [r.context, r.priority]));
const speciesNames = new Map(tables.pals.pals.map((p) => [p.id, p.name]));

const config: SimConfig = {
  priorityOrder: priorityOrder.rows,
  workValueCurves,
  globalEfficiency: 0.75,
  durationSeconds: 600,
};

function run(base: BaseConfig) {
  const state = compose(base, tables);
  const result = simulate(state, config);
  return analyze(state, result, tables.levers, priorityByContext, speciesNames);
}

describe("analysis over the real data tables", () => {
  it("flags a Cooling station as abandoned when its only worker has another job", () => {
    // Wumpo has Cooling 5 and Transporting/Lumbering/Handiwork — Cooling is
    // priority 19, so anything else wins.
    const analysis = run({
      id: "t",
      name: "t",
      roster: [{ id: "wumpo-1", speciesId: "Wumpo" }],
      structures: [
        { id: "cooler-1", structureId: "cooler_box" },
        { id: "bench-1", structureId: "primitive_workbench" },
      ],
    });
    const cooler = analysis.heatMap.find((r) => r.stationInstanceId === "cooler-1")!;
    expect(cooler.state).toBe("abandoned");
    expect(cooler.throughputRatio).toBe(0);
  });

  it("reports an uncovered job when no pal in the roster can do it", () => {
    const analysis = run({
      id: "t",
      name: "t",
      roster: [{ id: "jetragon-1", speciesId: "Jetragon" }], // Gathering only
      structures: [{ id: "gen-1", structureId: "power_generator" }],
    });
    const electricity = analysis.ledger.find((r) => r.job === "GeneratingElectricity")!;
    expect(electricity.uncovered).toBe(true);
    expect(analysis.fixes.some((f) => f.kind === "roster-gap")).toBe(true);
  });

  it("never emits duplicate fix ids or two pins for the same pal", () => {
    const analysis = run({
      id: "t",
      name: "t",
      roster: [
        { id: "blazamut-1", speciesId: "Blazamut" },
        { id: "aegidron-1", speciesId: "Aegidron" },
        { id: "renjishi-1", speciesId: "Renjishi" },
      ],
      structures: [
        { id: "mine-1", structureId: "ore_mining_site" },
        { id: "mine-2", structureId: "ore_mining_site" },
        { id: "furnace-1", structureId: "improved_furnace" },
        { id: "furnace-2", structureId: "improved_furnace" },
      ],
    });

    const ids = analysis.fixes.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);

    const pinned = analysis.fixes
      .filter((f) => f.apply?.type === "fixed-assignment")
      .map((f) => (f.apply as { palInstanceId: string }).palInstanceId);
    expect(new Set(pinned).size).toBe(pinned.length);
  });

  it("distinguishes shared-pool contention from priority poaching", () => {
    // Two furnaces, one kindler: same job, not enough bodies.
    const sharedPool = run({
      id: "t",
      name: "t",
      roster: [{ id: "renjishi-1", speciesId: "Renjishi" }],
      structures: [
        { id: "furnace-1", structureId: "improved_furnace" },
        { id: "furnace-2", structureId: "improved_furnace" },
      ],
    });
    expect(sharedPool.contention.some((e) => e.cause === "shared-pool")).toBe(true);

    // Blazamut can mine (15) or kindle (8); kindling wins and the mine goes dark.
    const poached = run({
      id: "t",
      name: "t",
      roster: [{ id: "blazamut-1", speciesId: "Blazamut" }],
      structures: [
        { id: "mine-1", structureId: "ore_mining_site" },
        { id: "furnace-1", structureId: "improved_furnace" },
      ],
    });
    expect(poached.contention.some((e) => e.cause === "poached")).toBe(true);
  });

  it("names aura-carrier suggestions with a display name, not a data slug", () => {
    const analysis = run({
      id: "t",
      name: "t",
      roster: [
        { id: "solenne-1", speciesId: "Solenne" },
        { id: "sekhmet-1", speciesId: "Sekhmet" },
      ],
      structures: [{ id: "bench-1", structureId: "primitive_workbench" }],
    });
    const auraFix = analysis.fixes.find((f) => f.kind === "add-aura-carrier");
    if (auraFix) expect(auraFix.title).not.toMatch(/_/);
  });

  it("never proposes a pin the engine would refuse on a level floor", () => {
    // Foxparks has Kindling 1; the Ancient Furnace demands Kindling 6 and
    // Cooling 6. Suggesting a pin here is worse than silence: it applies
    // cleanly, changes nothing, and buries the real diagnosis.
    const analysis = run({
      id: "t",
      name: "t",
      roster: [
        { id: "p1", speciesId: "Foxparks" },
        { id: "p2", speciesId: "Foxparks_Cryst" },
      ],
      structures: [{ id: "af-1", structureId: "ancient_furnace" }],
    });
    for (const fix of analysis.fixes) {
      expect(fix.apply?.type === "fixed-assignment" && fix.apply.stationInstanceId === "af-1").toBe(
        false,
      );
    }
    expect(analysis.fixes.some((f) => f.kind === "roster-gap" && /Kindling 6/.test(f.title))).toBe(
      true,
    );
  });

  it("produces occupancy bands normalized to [0,1], never raw seconds", () => {
    const analysis = run({
      id: "t",
      name: "t",
      roster: [{ id: "solenne-1", speciesId: "Solenne" }],
      structures: [{ id: "bench-1", structureId: "primitive_workbench" }],
    });
    for (const row of analysis.heatMap) {
      for (const band of row.bands) {
        expect(band.start).toBeGreaterThanOrEqual(0);
        expect(band.end).toBeLessThanOrEqual(1);
      }
    }
  });
});
