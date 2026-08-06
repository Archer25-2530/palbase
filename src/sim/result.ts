export interface OccupancyInterval {
  /** Seconds from simulation start. */
  startTime: number;
  endTime: number;
  occupantCount: number;
}

export interface StationResult {
  stationInstanceId: string;
  /** Raw occupancy intervals over the simulated window — the UI is
   * responsible for normalizing this onto a 0-1 production-cycle axis
   * before rendering (§10: never render a literal clock). */
  occupancy: OccupancyInterval[];
  /** realized / achievable work over the full simulated window, in [0,1].
   * Achievable is computed against the best-suited pal in the roster at
   * full slot capacity, so 100% occupancy by a mediocre pal still reads
   * below 1 (§9, heat map cell metric). */
  throughputRatio: number;
  /** Longest unbroken stretch with zero occupants, in seconds. */
  longestDarkRunSeconds: number;
}

export interface AssignmentSegment {
  startTime: number;
  endTime: number;
  stationInstanceId: string | null;
  job: string | null;
}

export interface PalResult {
  palInstanceId: string;
  timeline: AssignmentSegment[];
}

export interface ContentionEdge {
  fromStationInstanceId: string;
  toStationInstanceId: string;
  palInstanceId: string;
  atTime: number;
  /** Seconds fromStation sat vacant (0 workers) as a direct result of this
   * poaching event, until it was re-staffed or the simulation ended. */
  secondsLost: number;
}

export interface SimResult {
  durationSeconds: number;
  stations: StationResult[];
  pals: PalResult[];
  contentionEdges: ContentionEdge[];
}
