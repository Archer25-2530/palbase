import type { BaseState, PalInstance, StationInstance } from "./state";
import type { SimResult } from "./result";
import type { Job, LeversTable } from "./types";
import { JOBS } from "./types";
import { contextForJob, defaultCategoryForJob } from "./context";

/**
 * Everything the five views render is derived here, from exactly one
 * SimResult plus the BaseState that produced it (§9). No view computes its
 * own numbers — if two screens disagree the tool is worthless, so there is
 * one place for each derived quantity and this is it.
 */

export interface JobLedgerRow {
  job: Job;
  /** Priority number this job competes at in its most common context. */
  priority: number | null;
  /** Slots across all stations that require this job. */
  demandSlots: number;
  /** Pals in the roster with a non-zero effective level for this job. */
  supplyPals: number;
  /** Best effective level available in the roster. */
  bestLevel: number;
  /** Pals whose best-priority job is something else, so they'll rarely
   * actually do this one. */
  outrankedPals: number;
  /** True when stations demand this job and nobody in the roster can do it. */
  uncovered: boolean;
}

export type MatrixCellState =
  | "wins" // this is the job the pal actually gets assigned to
  | "outranked" // pal is suited, but a higher-priority job takes them
  | "starved" // pal is suited and unranked, but no station demands it
  | "none"; // pal has no suitability here

export interface MatrixCell {
  job: Job;
  level: number;
  naturalLevel: number;
  auraBonus: number;
  state: MatrixCellState;
  permitted: boolean;
}

export interface MatrixRow {
  palInstanceId: string;
  displayName: string;
  speciesId: string;
  isAuraCarrierFor: Job[];
  cells: MatrixCell[];
}

export interface HeatMapRow {
  stationInstanceId: string;
  name: string;
  requiredJobs: Job[];
  /** Whether requiredJobs are concurrent tasks ("all") or alternatives for
   * one seat ("any") — the heat map has to say which, since "Lumbering +
   * Mining" and "Lumbering or Mining" are different stations. */
  jobRequirementMode: "all" | "any";
  slots: number;
  throughputRatio: number;
  longestDarkRunSeconds: number;
  /** Normalized [0,1] production-cycle bands — never a clock (§10). */
  bands: { start: number; end: number; occupantCount: number }[];
  /** Peak simultaneous occupancy seen over the run, against slot count. */
  peakOccupancy: number;
  state: "at-capacity" | "partial" | "wrong-pal" | "abandoned";
}

export interface ContentionGraphEdge {
  from: string;
  fromName: string;
  to: string;
  toName: string;
  eventCount: number;
  secondsLost: number;
  /** "poached" — a Pal was pulled to a higher-priority job elsewhere.
   * "shared-pool" — both stations need the same job and there aren't enough
   * suited Pals to staff both. "abandoned-mid-run" — the engine observed an
   * actual mid-simulation switch. Different problems, different fixes. */
  cause: "poached" | "shared-pool" | "abandoned-mid-run";
}

export type FixKind =
  | "fixed-assignment"
  | "monitoring-stand"
  | "add-aura-carrier"
  | "roster-gap"
  | "overstaffed";

export interface Fix {
  id: string;
  kind: FixKind;
  /** Ranked worst-first by the throughput headroom it would recover. */
  severity: number;
  title: string;
  detail: string;
  /** Machine-readable payload so the fix queue can apply it (§9 view 5). */
  apply?:
    | { type: "fixed-assignment"; palInstanceId: string; stationInstanceId: string; job: Job }
    | { type: "monitoring-stand"; palInstanceId: string; job: Job };
}

export interface Analysis {
  heatMap: HeatMapRow[];
  matrix: MatrixRow[];
  ledger: JobLedgerRow[];
  contention: ContentionGraphEdge[];
  fixes: Fix[];
}

const SECONDS_TO_RATIO = (seconds: number, duration: number) =>
  duration > 0 ? seconds / duration : 0;

/** Mirrors the engine's hard gate: a station may publish a suitability floor
 * and a Pal below it cannot work there by any route. Anything that proposes
 * an assignment has to apply the same test the engine will, or it proposes
 * placements the engine silently drops. */
function meetsStationMinimum(pal: PalInstance, job: Job, station: StationInstance): boolean {
  const min = station.minimumSuitability?.[job];
  if (min === undefined) return true;
  return (pal.effectiveLevel[job] ?? 0) >= min;
}

export function analyze(
  base: BaseState,
  result: SimResult,
  levers: LeversTable,
  priorityByContext: Map<string, number>,
  /** speciesId -> display name, so suggestions read "Katress Ignis" rather
   * than the raw data slug "Katress_Ignis". */
  speciesNames?: Map<string, string>,
): Analysis {
  const speciesName = (id: string) => speciesNames?.get(id) ?? id.replace(/_/g, " ");
  const duration = result.durationSeconds;
  const stationById = new Map(base.stations.map((s) => [s.instanceId, s]));

  // ---- Heat map ----------------------------------------------------------
  const heatMap: HeatMapRow[] = result.stations.map((stationResult) => {
    const station = stationById.get(stationResult.stationInstanceId)!;
    const bands = stationResult.occupancy.map((interval) => ({
      start: SECONDS_TO_RATIO(interval.startTime, duration),
      end: SECONDS_TO_RATIO(interval.endTime, duration),
      occupantCount: interval.occupantCount,
    }));
    const peakOccupancy = bands.reduce((max, b) => Math.max(max, b.occupantCount), 0);
    const workedAtAll = bands.some((b) => b.occupantCount > 0);

    let state: HeatMapRow["state"];
    if (!workedAtAll) {
      state = "abandoned";
    } else if (stationResult.throughputRatio >= 0.85) {
      state = "at-capacity";
    } else if (peakOccupancy >= station.slots) {
      // Fully staffed but still well short of achievable throughput: the
      // station is being worked by the wrong Pal, which the nonlinear work
      // value scaling (§4.5) makes far more costly than it looks.
      state = "wrong-pal";
    } else {
      state = "partial";
    }

    return {
      stationInstanceId: station.instanceId,
      name: station.name,
      requiredJobs: station.requiredJobs,
      jobRequirementMode: station.jobRequirementMode,
      slots: station.slots,
      throughputRatio: stationResult.throughputRatio,
      longestDarkRunSeconds: stationResult.longestDarkRunSeconds,
      bands,
      peakOccupancy,
      state,
    };
  });
  heatMap.sort((a, b) => a.throughputRatio - b.throughputRatio);

  // ---- Which job each pal actually spends the most time on ---------------
  const dominantJob = new Map<string, Job | null>();
  const timeByPalJob = new Map<string, Map<Job, number>>();
  for (const palResult of result.pals) {
    const perJob = new Map<Job, number>();
    for (const seg of palResult.timeline) {
      if (!seg.job) continue;
      const job = seg.job as Job;
      perJob.set(job, (perJob.get(job) ?? 0) + (seg.endTime - seg.startTime));
    }
    timeByPalJob.set(palResult.palInstanceId, perJob);
    let best: Job | null = null;
    let bestTime = 0;
    for (const [job, time] of perJob) {
      if (time > bestTime) {
        bestTime = time;
        best = job;
      }
    }
    dominantJob.set(palResult.palInstanceId, best);
  }

  // ---- Job ledger --------------------------------------------------------
  const demandSlots = new Map<Job, number>();
  for (const station of base.stations) {
    // An "any" station's single seat is counted under each alternative job,
    // so its slot total slightly overstates the seats that exist. That's the
    // deliberate trade: this number's real job is to decide "uncovered" and
    // "starved", and a Synthesizer genuinely is somewhere a Lumbering Pal
    // can go AND somewhere a Mining Pal can go. Deduping it would strand one
    // of them as starved when it has real work available.
    for (const job of station.requiredJobs) {
      demandSlots.set(job, (demandSlots.get(job) ?? 0) + station.slots);
    }
  }

  const ledger: JobLedgerRow[] = JOBS.map((job) => {
    const context = contextForJob(defaultCategoryForJob(job), job);
    const priority = context ? (priorityByContext.get(context) ?? null) : null;
    let supplyPals = 0;
    let bestLevel = 0;
    let outrankedPals = 0;
    for (const pal of base.pals) {
      const level = pal.effectiveLevel[job] ?? 0;
      if (level <= 0) continue;
      supplyPals++;
      bestLevel = Math.max(bestLevel, level);
      if (dominantJob.get(pal.instanceId) !== job) outrankedPals++;
    }
    const demand = demandSlots.get(job) ?? 0;
    return {
      job,
      priority,
      demandSlots: demand,
      supplyPals,
      bestLevel,
      outrankedPals,
      uncovered: demand > 0 && supplyPals === 0,
    };
  });

  // ---- Capability matrix -------------------------------------------------
  const carriersByJob = new Map<Job, string>();
  for (const carrier of levers.auraCarriers) carriersByJob.set(carrier.job, carrier.palId);

  const matrix: MatrixRow[] = base.pals.map((pal) => {
    const isAuraCarrierFor = [...carriersByJob.entries()]
      .filter(([, speciesId]) => speciesId === pal.speciesId)
      .map(([job]) => job);
    const winner = dominantJob.get(pal.instanceId) ?? null;

    const cells: MatrixCell[] = JOBS.map((job) => {
      const level = pal.effectiveLevel[job] ?? 0;
      const permitted = pal.permissions?.[job] !== false;
      let state: MatrixCellState = "none";
      if (level > 0) {
        if (winner === job) state = "wins";
        else if ((demandSlots.get(job) ?? 0) === 0) state = "starved";
        else state = "outranked";
      }
      return {
        job,
        level,
        naturalLevel: pal.permanentLevel[job] ?? 0,
        auraBonus: pal.auraBonus[job]?.amount ?? 0,
        state,
        permitted,
      };
    });

    return {
      palInstanceId: pal.instanceId,
      displayName: pal.displayName,
      speciesId: pal.speciesId,
      isAuraCarrierFor,
      cells,
    };
  });

  // ---- Contention graph --------------------------------------------------
  const edgeMap = new Map<string, ContentionGraphEdge>();
  for (const edge of result.contentionEdges) {
    const key = `${edge.fromStationInstanceId}->${edge.toStationInstanceId}`;
    const existing = edgeMap.get(key);
    if (existing) {
      existing.eventCount++;
      existing.secondsLost += edge.secondsLost;
    } else {
      edgeMap.set(key, {
        from: edge.fromStationInstanceId,
        fromName: stationById.get(edge.fromStationInstanceId)?.name ?? edge.fromStationInstanceId,
        to: edge.toStationInstanceId,
        toName: stationById.get(edge.toStationInstanceId)?.name ?? edge.toStationInstanceId,
        eventCount: 1,
        secondsLost: edge.secondsLost,
        cause: "abandoned-mid-run",
      });
    }
  }
  // The engine's edges only capture *dynamic* poaching — a Pal abandoning a
  // station mid-run. The more common failure is static: a Pal never walks to
  // a station at all, because the priority order ranks somewhere else higher.
  // That's contention too, and it's the case the whole tool exists to explain,
  // so it's reconstructed here rather than left invisible.
  const darkByStation = new Map(
    result.stations.map((s) => [s.stationInstanceId, s.longestDarkRunSeconds]),
  );
  for (const station of base.stations) {
    const darkSeconds = darkByStation.get(station.instanceId) ?? 0;
    if (darkSeconds <= 0) continue;
    for (const job of station.requiredJobs) {
      for (const pal of base.pals) {
        if ((pal.effectiveLevel[job] ?? 0) <= 0) continue;
        if (pal.permissions?.[job] === false) continue;
        const actual = dominantJob.get(pal.instanceId);
        if (!actual) continue;

        // Where did this Pal go instead? Note this deliberately also counts
        // same-job cases: two furnaces competing over the only two Kindling
        // Pals is station-vs-station contention just as much as a Pal being
        // pulled to a higher-priority job elsewhere.
        const heldBy = result.pals
          .find((p) => p.palInstanceId === pal.instanceId)
          ?.timeline.find((seg) => seg.job === actual && seg.stationInstanceId);
        if (!heldBy?.stationInstanceId || heldBy.stationInstanceId === station.instanceId) continue;

        const key = `${station.instanceId}->${heldBy.stationInstanceId}`;
        const existing = edgeMap.get(key);
        if (existing) {
          existing.eventCount++;
        } else {
          edgeMap.set(key, {
            from: station.instanceId,
            fromName: station.name,
            to: heldBy.stationInstanceId,
            toName: stationById.get(heldBy.stationInstanceId)?.name ?? heldBy.stationInstanceId,
            eventCount: 1,
            secondsLost: darkSeconds,
            cause: actual === job ? "shared-pool" : "poached",
          });
        }
      }
    }
  }

  const contention = [...edgeMap.values()].sort((a, b) => b.secondsLost - a.secondsLost);

  // ---- Fix queue ---------------------------------------------------------
  const fixes: Fix[] = [];

  for (const row of heatMap) {
    if (row.state !== "abandoned" && row.throughputRatio >= 0.85) continue;
    const station = stationById.get(row.stationInstanceId)!;

    // Who could work this station but is currently doing something else?
    for (const job of station.requiredJobs) {
      const suited = base.pals.filter((pal) => (pal.effectiveLevel[job] ?? 0) > 0);
      const rescuers = suited
        .filter((pal) => meetsStationMinimum(pal, job, station))
        .filter((pal) => pal.permissions?.[job] !== false)
        .filter((pal) => !pal.fixedAssignment)
        .filter((pal) => dominantJob.get(pal.instanceId) !== job)
        .sort((a, b) => (b.effectiveLevel[job] ?? 0) - (a.effectiveLevel[job] ?? 0));

      const best = rescuers[0];
      if (!best) {
        // A station with a level floor and nobody who clears it looks exactly
        // like a staffing problem and is not one. Suggesting a pin here was
        // worse than saying nothing: the engine refuses the placement, so the
        // queue's top recommendation applied cleanly and changed nothing,
        // while the real diagnosis — the roster can't reach the floor — never
        // surfaced, because the job ledger sees a suited Pal and calls the
        // job covered.
        const floor = station.minimumSuitability?.[job];
        if (floor !== undefined && suited.length > 0) {
          const bestLevel = Math.max(...suited.map((p) => p.effectiveLevel[job] ?? 0));
          if (bestLevel < floor) {
            fixes.push({
              id: `fix-floor-${row.stationInstanceId}-${job}`,
              kind: "roster-gap",
              severity: 120,
              title: `Nobody clears ${row.name}'s ${job} ${floor} requirement`,
              detail:
                `${row.name} refuses any Pal below ${job} ${floor}. The best in this roster is ${bestLevel}, ` +
                `so the station cannot be staffed at all — not by reassignment, and not by a fixed assignment ` +
                `either, which the game rejects outright. Condensing, a handbook or an aura carrier that ` +
                `raises ${job} is the only route.`,
            });
          }
        }
        continue;
      }

      const headroom = 1 - row.throughputRatio;
      fixes.push({
        id: `fix-assign-${row.stationInstanceId}-${job}-${best.instanceId}`,
        kind: "fixed-assignment",
        severity: headroom * 100,
        title: `Fix ${best.displayName} to ${row.name}`,
        detail:
          `${row.name} is at ${(row.throughputRatio * 100).toFixed(0)}% of achievable throughput. ` +
          `${best.displayName} has ${job} ${best.effectiveLevel[job]} but is currently pulled to ` +
          `${dominantJob.get(best.instanceId) ?? "nothing"}. A fixed assignment injects at priority 4 ` +
          `and short-circuits everything below it.`,
        apply: {
          type: "fixed-assignment",
          palInstanceId: best.instanceId,
          stationInstanceId: row.stationInstanceId,
          job,
        },
      });

      // The alternative to pinning: revoke the competing job instead.
      const competing = dominantJob.get(best.instanceId);
      if (competing && competing !== job) {
        fixes.push({
          id: `fix-monitor-${best.instanceId}-${competing}`,
          kind: "monitoring-stand",
          severity: headroom * 90,
          title: `Revoke ${competing} from ${best.displayName}`,
          detail:
            `Using a Monitoring Stand to forbid ${competing} frees ${best.displayName} to fall through ` +
            `to ${job}. Less rigid than a fixed assignment — they can still switch between remaining jobs.`,
          apply: { type: "monitoring-stand", palInstanceId: best.instanceId, job: competing },
        });
      }
    }
  }

  for (const row of ledger) {
    if (!row.uncovered) continue;
    fixes.push({
      id: `fix-gap-${row.job}`,
      kind: "roster-gap",
      severity: 120,
      title: `Nobody at this base can do ${row.job}`,
      detail:
        `${row.demandSlots} slot(s) demand ${row.job} and no Pal in the roster has any suitability for it. ` +
        `No amount of reassignment fixes this — the base needs a Pal that can actually do the job.`,
    });
  }

  // Aura carriers are evaluated as a suggestion, never baked into input (§7).
  for (const [job, carrierSpecies] of carriersByJob) {
    const demand = demandSlots.get(job) ?? 0;
    if (demand === 0) continue;
    const alreadyPresent = base.pals.some((p) => p.speciesId === carrierSpecies);
    if (alreadyPresent) continue;
    const beneficiaries = base.pals.filter((p) => (p.effectiveLevel[job] ?? 0) > 0).length;
    if (beneficiaries < 2) continue;
    fixes.push({
      id: `fix-aura-${job}`,
      kind: "add-aura-carrier",
      severity: beneficiaries * 4,
      title: `Add ${speciesName(carrierSpecies)} for the ${job} aura`,
      detail:
        `${beneficiaries} Pals here work ${job}. ${speciesName(carrierSpecies)} grants every OTHER Pal at the base ` +
        `+1 ${job} (it doesn't buff itself, and a second copy wouldn't stack). Costs one worker slot.`,
    });
  }

  fixes.sort((a, b) => b.severity - a.severity);

  // The same remedy can be reached from several starving stations (one Pal
  // can rescue two mining sites, and revoking their competing job is the
  // same action either way). Keep the highest-severity instance of each.
  const seenFixIds = new Set<string>();
  const dedupedFixes = fixes.filter((fix) => {
    if (seenFixIds.has(fix.id)) return false;
    seenFixIds.add(fix.id);
    return true;
  });

  // A Pal can only be pinned to one station, so competing fixed-assignment
  // suggestions for the same Pal are mutually exclusive — offer only the
  // most valuable one rather than a list the user can't fully apply.
  const pinnedPals = new Set<string>();
  const finalFixes = dedupedFixes.filter((fix) => {
    if (fix.apply?.type !== "fixed-assignment") return true;
    if (pinnedPals.has(fix.apply.palInstanceId)) return false;
    pinnedPals.add(fix.apply.palInstanceId);
    return true;
  });

  return { heatMap, matrix, ledger, contention, fixes: finalFixes };
}
