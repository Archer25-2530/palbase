import { useCallback, useEffect, useMemo, useState } from "react";
import type { BaseConfig, RosterMember, StructurePlacement } from "@sim/compose";
import { compose, sanitizeBase } from "@sim/compose";
import { simulate, type SimConfig } from "@sim/engine";
import type { SimResult } from "@sim/result";
import { DEFAULT_WORLD_SETTINGS, type Job } from "@sim/types";
import { priorityOrder, tables, templates, workValueCurves } from "../data/tables";

const STORAGE_KEY = "palbase:base";
const SHARE_PARAM = "b";

/** The window the sim runs over. Rendered only as a normalized production
 * cycle, never as a clock (§10). */
export const SIM_DURATION_SECONDS = 600;

export function emptyBase(): BaseConfig {
  return {
    id: "base-1",
    name: "Untitled base",
    roster: [],
    structures: [],
    worldSettings: { ...DEFAULT_WORLD_SETTINGS },
  };
}

export function baseFromTemplate(templateId: string): BaseConfig {
  const template = templates.find((t) => t.id === templateId);
  if (!template) return emptyBase();

  const structures: StructurePlacement[] = [];
  for (const entry of template.structures) {
    for (let i = 0; i < entry.count; i++) {
      structures.push({
        id: `${entry.structureId}-${i + 1}`,
        structureId: entry.structureId,
      });
    }
  }

  const roster: RosterMember[] = [];
  for (const entry of template.suggestedRoster) {
    for (let i = 0; i < entry.count; i++) {
      roster.push({ id: `${entry.palId}-${i + 1}`, speciesId: entry.palId });
    }
  }

  return {
    id: template.id,
    name: template.name,
    roster,
    structures,
    worldSettings: { ...DEFAULT_WORLD_SETTINGS },
  };
}

function encodeBase(base: BaseConfig): string {
  const json = JSON.stringify(base);
  // btoa is latin1-only; route through UTF-8 first so Pal names with
  // non-ASCII characters survive a round trip.
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function decodeBase(encoded: string): BaseConfig | null {
  try {
    const padded = encoded.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(padded);
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as BaseConfig;
    if (!Array.isArray(parsed.roster) || !Array.isArray(parsed.structures)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function shareUrlFor(base: BaseConfig): string {
  const url = new URL(window.location.href);
  url.search = `?${SHARE_PARAM}=${encodeBase(base)}`;
  url.hash = "";
  return url.toString();
}

/** Everything here is untrusted input that can outlive a data rebuild, so it
 * all goes through sanitizeBase before it reaches the sim. A base saved
 * before the 2026-08-06 structures rebuild names ids that no longer exist,
 * and one of them is enough to make compose() throw on every render. */
function loadInitialBase(): { base: BaseConfig; notices: string[] } {
  const params = new URLSearchParams(window.location.search);
  const shared = params.get(SHARE_PARAM);
  if (shared) {
    const decoded = decodeBase(shared);
    if (decoded) return sanitizeBase(decoded, tables);
  }
  const stored = window.localStorage.getItem(STORAGE_KEY);
  if (stored) {
    try {
      return sanitizeBase(JSON.parse(stored) as BaseConfig, tables);
    } catch {
      // Corrupt localStorage shouldn't brick the app; fall through to a
      // starter template.
    }
  }
  return { base: baseFromTemplate("ore"), notices: [] };
}

export interface BaseStore {
  base: BaseConfig;
  result: SimResult;
  simError: string | null;
  /** What sanitizeBase had to migrate or drop when loading a saved or shared
   * base. Shown once, then dismissable — a base silently losing a station is
   * worse than being told it did. */
  loadNotices: string[];
  dismissLoadNotices: () => void;
  setBase: (updater: BaseConfig | ((prev: BaseConfig) => BaseConfig)) => void;
  addPal: (speciesId: string) => void;
  removePal: (instanceId: string) => void;
  setOverride: (instanceId: string, job: Job, level: number | null) => void;
  setPermission: (instanceId: string, job: Job, allowed: boolean) => void;
  setFixedAssignment: (
    instanceId: string,
    assignment: { stationInstanceId: string; job: Job } | null,
  ) => void;
  addStructure: (structureId: string) => void;
  removeStructure: (instanceId: string) => void;
  setGlobalEfficiency: (value: number) => void;
  loadTemplate: (templateId: string) => void;
  reset: () => void;
}

function nextInstanceId(prefix: string, existing: { id: string }[]): string {
  let n = 1;
  const taken = new Set(existing.map((e) => e.id));
  while (taken.has(`${prefix}-${n}`)) n++;
  return `${prefix}-${n}`;
}

export function useBaseStore(): BaseStore {
  const [loaded] = useState(loadInitialBase);
  const [base, setBaseState] = useState<BaseConfig>(loaded.base);
  const [loadNotices, setLoadNotices] = useState<string[]>(loaded.notices);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(base));
  }, [base]);

  const setBase = useCallback(
    (updater: BaseConfig | ((prev: BaseConfig) => BaseConfig)) => {
      setBaseState((prev) => (typeof updater === "function" ? updater(prev) : updater));
    },
    [],
  );

  const { result, simError } = useMemo(() => {
    const config: SimConfig = {
      priorityOrder: priorityOrder.rows,
      workValueCurves: workValueCurves.groups,
      globalEfficiency:
        base.worldSettings?.globalEfficiency ?? DEFAULT_WORLD_SETTINGS.globalEfficiency,
      durationSeconds: SIM_DURATION_SECONDS,
    };
    try {
      return { result: simulate(compose(base, tables), config), simError: null };
    } catch (err) {
      return {
        result: { durationSeconds: SIM_DURATION_SECONDS, stations: [], pals: [], contentionEdges: [] },
        simError: err instanceof Error ? err.message : String(err),
      };
    }
  }, [base]);

  const addPal = useCallback(
    (speciesId: string) => {
      setBase((prev) => ({
        ...prev,
        roster: [...prev.roster, { id: nextInstanceId(speciesId, prev.roster), speciesId }],
      }));
    },
    [setBase],
  );

  const removePal = useCallback(
    (instanceId: string) => {
      setBase((prev) => ({
        ...prev,
        roster: prev.roster.filter((m) => m.id !== instanceId),
      }));
    },
    [setBase],
  );

  const setOverride = useCallback(
    (instanceId: string, job: Job, level: number | null) => {
      setBase((prev) => ({
        ...prev,
        roster: prev.roster.map((m) => {
          if (m.id !== instanceId) return m;
          const overrides = { ...(m.overrides ?? {}) };
          if (level === null) delete overrides[job];
          else overrides[job] = level;
          return { ...m, overrides };
        }),
      }));
    },
    [setBase],
  );

  const setPermission = useCallback(
    (instanceId: string, job: Job, allowed: boolean) => {
      setBase((prev) => ({
        ...prev,
        roster: prev.roster.map((m) => {
          if (m.id !== instanceId) return m;
          const permissions = { ...(m.permissions ?? {}) };
          if (allowed) delete permissions[job];
          else permissions[job] = false;
          return { ...m, permissions };
        }),
      }));
    },
    [setBase],
  );

  const setFixedAssignment = useCallback(
    (instanceId: string, assignment: { stationInstanceId: string; job: Job } | null) => {
      setBase((prev) => ({
        ...prev,
        roster: prev.roster.map((m) =>
          m.id === instanceId ? { ...m, fixedAssignment: assignment } : m,
        ),
      }));
    },
    [setBase],
  );

  const addStructure = useCallback(
    (structureId: string) => {
      setBase((prev) => ({
        ...prev,
        structures: [
          ...prev.structures,
          { id: nextInstanceId(structureId, prev.structures), structureId },
        ],
      }));
    },
    [setBase],
  );

  const removeStructure = useCallback(
    (instanceId: string) => {
      setBase((prev) => ({
        ...prev,
        structures: prev.structures.filter((s) => s.id !== instanceId),
        // Drop any fixed assignment pointing at the station we just removed,
        // otherwise it silently becomes a dangling reference the sim ignores.
        roster: prev.roster.map((m) =>
          m.fixedAssignment?.stationInstanceId === instanceId
            ? { ...m, fixedAssignment: null }
            : m,
        ),
      }));
    },
    [setBase],
  );

  const setGlobalEfficiency = useCallback(
    (value: number) => {
      setBase((prev) => ({
        ...prev,
        worldSettings: { ...prev.worldSettings, globalEfficiency: value },
      }));
    },
    [setBase],
  );

  const loadTemplate = useCallback(
    (templateId: string) => setBase(baseFromTemplate(templateId)),
    [setBase],
  );

  const reset = useCallback(() => setBase(emptyBase()), [setBase]);

  const dismissLoadNotices = useCallback(() => setLoadNotices([]), []);

  return {
    base,
    result,
    simError,
    loadNotices,
    dismissLoadNotices,
    setBase,
    addPal,
    removePal,
    setOverride,
    setPermission,
    setFixedAssignment,
    addStructure,
    removeStructure,
    setGlobalEfficiency,
    loadTemplate,
    reset,
  };
}
