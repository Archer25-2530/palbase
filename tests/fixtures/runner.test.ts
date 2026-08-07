import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { compose, type BaseConfig, type DataTables } from "../../src/sim/compose";
import { simulate, type SimConfig } from "../../src/sim/engine";
import type { LeversTable, PalsTable, StructuresTable } from "../../src/sim/types";
import type { WorkValueGroup } from "../../src/sim/workValue";

const root = path.resolve(__dirname, "../..");
const dataDir = path.join(root, "data");

function loadJson<T>(relativePath: string): T {
  return JSON.parse(readFileSync(path.join(dataDir, relativePath), "utf8")) as T;
}

const tables: DataTables = {
  pals: loadJson<PalsTable>("pals.json"),
  structures: loadJson<StructuresTable>("structures.json"),
  levers: loadJson<LeversTable>("levers.json"),
};
const workValueCurves = loadJson<{ groups: WorkValueGroup[] }>("work_value_curves.json").groups;

interface ObservedStation {
  stationInstanceId: string;
  throughputRatio: number;
  throughputTolerance: number;
  longestDarkRunSeconds: number;
  darkRunToleranceSeconds: number;
  /** Optional, exact. How many Pals the station ever held at once. This is
   * the only observation that distinguishes a station whose required jobs
   * are alternatives for one seat from one whose jobs are concurrent tasks —
   * both read ~1.0 throughput and zero dark time, because each is measured
   * against its own achievable bar. */
  peakOccupancy?: number;
}

interface Fixture {
  id: string;
  description: string;
  stub: boolean;
  /** Where the `observed` values come from. "priority-order" means they are
   * the unambiguous consequence of the published task priority table for a
   * configuration built to have exactly one possible outcome. "gameplay"
   * means someone watched a real base for `durationSeconds`. */
  expectationSource?: "priority-order" | "gameplay";
  base: BaseConfig;
  durationSeconds: number;
  observed: { stations: ObservedStation[] };
}

const fixtureFiles = readdirSync(__dirname).filter((f) => f.endsWith(".json"));

describe.each(fixtureFiles)("fixture %s", (file) => {
  const fixture = loadJson<Fixture>(path.relative(dataDir, path.join(__dirname, file)));

  it("composes and simulates without throwing", () => {
    const config: SimConfig = {
      priorityOrder: (loadJson<{ rows: SimConfig["priorityOrder"] }>("priority_order.json")).rows,
      workValueCurves,
      globalEfficiency: fixture.base.worldSettings?.globalEfficiency ?? 0.75,
      durationSeconds: fixture.durationSeconds,
    };
    const result = simulate(compose(fixture.base, tables), config);
    expect(result.durationSeconds).toBe(fixture.durationSeconds);
    expect(result.stations.length).toBe(fixture.base.structures.length);
  });

  it.skipIf(fixture.stub)(
    "matches expected outcome within tolerance",
    () => {
      const config: SimConfig = {
        priorityOrder: (loadJson<{ rows: SimConfig["priorityOrder"] }>("priority_order.json")).rows,
        workValueCurves,
        globalEfficiency: fixture.base.worldSettings?.globalEfficiency ?? 0.75,
        durationSeconds: fixture.durationSeconds,
      };
      const result = simulate(compose(fixture.base, tables), config);
      for (const observed of fixture.observed.stations) {
        const actual = result.stations.find((s) => s.stationInstanceId === observed.stationInstanceId);
        expect(actual, `station ${observed.stationInstanceId} missing from result`).toBeDefined();
        expect(
          Math.abs(actual!.throughputRatio - observed.throughputRatio),
          `${observed.stationInstanceId} throughputRatio ${actual!.throughputRatio} vs observed ${observed.throughputRatio}`,
        ).toBeLessThanOrEqual(observed.throughputTolerance);
        expect(
          Math.abs(actual!.longestDarkRunSeconds - observed.longestDarkRunSeconds),
          `${observed.stationInstanceId} longestDarkRunSeconds ${actual!.longestDarkRunSeconds} vs observed ${observed.longestDarkRunSeconds}`,
        ).toBeLessThanOrEqual(observed.darkRunToleranceSeconds);
        if (observed.peakOccupancy !== undefined) {
          const peak = actual!.occupancy.reduce((max, i) => Math.max(max, i.occupantCount), 0);
          expect(peak, `${observed.stationInstanceId} peakOccupancy`).toBe(observed.peakOccupancy);
        }
      }
    },
  );
});
