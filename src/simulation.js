/**
 * simulation.js
 * Ateneo Campus Traffic ABM — JavaScript Port
 *
 * Faithful translation of the Python/Mesa notebook into a self-contained
 * ES module with zero runtime dependencies.
 *
 * Exported classes
 * ─────────────────
 *  buildCampusGraph()   → CampusGraph   – the 60-node, 82-edge road network
 *  DemandSchedule       – time-of-day spawn rate + p_dropoff + level weights
 *  DropOffZone          – bay (capacity-limited) + overflow queue per node
 *  PedestrianCrossing   – active/inactive crossing timer
 *  TrafficLight         – green/red cycle with phase offset
 *  Vehicle              – NS car-following agent
 *  CampusSimulation     – top-level model (mirrors CampusTrafficModel)
 *
 * Usage (Vite / React)
 * ─────────────────────
 *   import { CampusSimulation, buildCampusGraph } from './simulation.js';
 *
 *   const sim = new CampusSimulation({ seed: 42 });
 *   for (let i = 0; i < 100; i++) sim.step();
 *   console.log(sim.metrics());
 */

// ─────────────────────────────────────────────────────────────────────────────
// Section 0 — Seeded PRNG (Mulberry32)
// Mirrors Python's random.seed() behaviour so runs are reproducible.
// ─────────────────────────────────────────────────────────────────────────────

function makePRNG(seed = 42) {
  let s = seed >>> 0;
  return {
    /** Float in [0, 1) */
    random() {
      s |= 0; s = s + 0x6D2B79F5 | 0;
      let t = Math.imul(s ^ s >>> 15, 1 | s);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    },
    /** Integer in [min, max] inclusive — mirrors Python randint(a, b) */
    randInt(min, max) {
      return min + Math.floor(this.random() * (max - min + 1));
    },
    /** Choose one element from an array uniformly */
    choice(arr) {
      return arr[Math.floor(this.random() * arr.length)];
    },
    /** Weighted choice: weights array must align with items array */
    choices(items, weights) {
      const total = weights.reduce((a, b) => a + b, 0);
      let r = this.random() * total;
      for (let i = 0; i < items.length; i++) {
        r -= weights[i];
        if (r <= 0) return items[i];
      }
      return items[items.length - 1];
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 1 — CampusGraph  (replaces NetworkX DiGraph)
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Lightweight directed graph.
 * Nodes  → Map<id, { type, label, schoolLevel?, pos? }>
 * Edges  → Map<"from→to", { length, lanes }>
 * Adjacency → Map<id, Set<id>>   (successors)
 */
export class CampusGraph {
  constructor() {
    this.nodes = new Map();       // nodeId → attributes
    this.edges = new Map();       // "u→v"  → { length, lanes }
    this.successors = new Map();  // nodeId → Set<nodeId>
  }

  addNode(id, attrs) {
    this.nodes.set(id, attrs);
    if (!this.successors.has(id)) this.successors.set(id, new Set());
  }

  addEdge(u, v, attrs) {
    this.edges.set(`${u}→${v}`, attrs);
    if (!this.successors.has(u)) this.successors.set(u, new Set());
    if (!this.successors.has(v)) this.successors.set(v, new Set());
    this.successors.get(u).add(v);
  }

  getNode(id) { return this.nodes.get(id) ?? {}; }
  getEdge(u, v) { return this.edges.get(`${u}→${v}`) ?? null; }
  getSuccessors(id) { return [...(this.successors.get(id) ?? [])]; }

  nodesByType(type) {
    return [...this.nodes.entries()]
      .filter(([, d]) => d.type === type)
      .map(([id]) => id);
  }

  /**
   * BFS shortest path (unweighted).
   * Returns array of node IDs, or null if no path exists.
   * Mirrors nx.shortest_path(G, source, target).
   */
  shortestPath(start, end) {
    if (start === end) return [start];
    const prev = new Map([[start, null]]);
    const queue = [start];
    while (queue.length) {
      const cur = queue.shift();
      for (const nb of this.getSuccessors(cur)) {
        if (!prev.has(nb)) {
          prev.set(nb, cur);
          if (nb === end) {
            // Reconstruct
            const path = [];
            let node = end;
            while (node !== null) { path.push(node); node = prev.get(node); }
            return path.reverse();
          }
          queue.push(nb);
        }
      }
    }
    return null; // no path
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 2 — buildCampusGraph()
// Direct port of build_campus_graph() from the notebook.
// ─────────────────────────────────────────────────────────────────────────────

export function buildCampusGraph() {
  const G = new CampusGraph();

  // ── Nodes ──────────────────────────────────────────────────────────────────
  const nodes = [
    // Entry / Exit
    ['gate3_entry',   { type: 'entry',               label: 'Gate 3 Entry' }],
    ['gate3.1_entry', { type: 'entry',               label: 'Gate 3.1 Entry' }],
    ['gate2_entry',   { type: 'entry',               label: 'Gate 2 Entry' }],
    ['gate3.2_exit',  { type: 'exit',                label: 'Gate 3.2 Exit' }],
    ['gate2.9_exit',  { type: 'exit',                label: 'Gate 2.9 Exit' }],
    ['gate3.5_exit',  { type: 'exit',                label: 'Gate 3.5 Exit' }],
    ['gate2.5_exit',  { type: 'exit',                label: 'Gate 2.5 Exit' }],

    // Drop-off zones
    ['dropoff_leong',   { type: 'dropoff', schoolLevel: 'university',   label: 'Leong Drop-off' }],
    ['dropoff_xavier',  { type: 'dropoff', schoolLevel: 'university',   label: 'Xavier Drop-off' }],
    ['dropoff_gonzaga', { type: 'dropoff', schoolLevel: 'university',   label: 'Gonzaga Drop-off' }],
    ['dropoff_jsec',    { type: 'dropoff', schoolLevel: 'university',   label: 'JSEC Drop-off' }],
    ['dropoff_bel',     { type: 'dropoff', schoolLevel: 'university',   label: 'Bellarmine Drop-off' }],
    ['dropoff_jhs',     { type: 'dropoff', schoolLevel: 'high_school',  label: 'JHS Drop-off' }],
    ['dropoff_shs',     { type: 'dropoff', schoolLevel: 'high_school',  label: 'SHS Drop-off' }],
    ['dropoff_gs1',     { type: 'dropoff', schoolLevel: 'grade_school', label: 'GS Drop-off 1' }],
    ['dropoff_gs2',     { type: 'dropoff', schoolLevel: 'grade_school', label: 'GS Drop-off 2' }],

    // Intersections
    ['inter_A',        { type: 'intersection', label: 'Intersection A' }],
    ['inter_B',        { type: 'intersection', label: 'Intersection B' }],
    ['inter_C',        { type: 'intersection', label: 'Intersection C' }],
    ['inter_D',        { type: 'intersection', label: 'Intersection D' }],
    ['inter_E',        { type: 'intersection', label: 'Intersection E' }],
    ['inter_F',        { type: 'intersection', label: 'Intersection F' }],
    ['inter_G',        { type: 'intersection', label: 'Intersection G' }],
    ['inter_H',        { type: 'intersection', label: 'Intersection H' }],
    ['inter_I',        { type: 'intersection', label: 'Intersection I' }],
    ['inter_J',        { type: 'intersection', label: 'Intersection J' }],
    ['inter_K',        { type: 'intersection', label: 'Intersection K' }],
    ['inter_L',        { type: 'intersection', label: 'Intersection L' }],
    ['inter_M',        { type: 'intersection', label: 'Intersection M' }],
    ['inter_N',        { type: 'intersection', label: 'Intersection N' }],
    ['inter_O',        { type: 'intersection', label: 'Intersection O' }],
    ['inter_P',        { type: 'intersection', label: 'Intersection P' }],
    ['inter_Q',        { type: 'intersection', label: 'Intersection Q' }],
    ['inter_leong',    { type: 'intersection', label: 'Intersection Leong' }],
    ['inter_gonzaga',  { type: 'intersection', label: 'Intersection Gonzaga' }],
    ['inter_jsec',     { type: 'intersection', label: 'Intersection JSEC' }],
    ['inter_bel',      { type: 'intersection', label: 'Intersection Bellarmine' }],
    ['inter_jhs',      { type: 'intersection', label: 'Intersection JHS' }],
    ['inter_shs',      { type: 'intersection', label: 'Intersection SHS' }],
    ['inter_gs1',      { type: 'intersection', label: 'Intersection GS1' }],
    ['inter_gs2',      { type: 'intersection', label: 'Intersection GS2' }],

    // Pedestrian crossings
    ['ped_cross_1',  { type: 'pedestrian_crossing', label: 'Ped Crossing 1' }],
    ['ped_cross_2',  { type: 'pedestrian_crossing', label: 'Ped Crossing 2' }],
    ['ped_cross_3',  { type: 'pedestrian_crossing', label: 'Ped Crossing 3' }],
    ['ped_cross_4',  { type: 'pedestrian_crossing', label: 'Ped Crossing 4' }],
    ['ped_cross_5',  { type: 'pedestrian_crossing', label: 'Ped Crossing 5' }],
    ['ped_cross_6',  { type: 'pedestrian_crossing', label: 'Ped Crossing 6' }],
    ['ped_cross_7',  { type: 'pedestrian_crossing', label: 'Ped Crossing 7' }],
    ['ped_cross_8',  { type: 'pedestrian_crossing', label: 'Ped Crossing 8' }],
    ['ped_cross_9',  { type: 'pedestrian_crossing', label: 'Ped Crossing 9' }],
    ['ped_cross_10', { type: 'pedestrian_crossing', label: 'Ped Crossing 10' }],
    ['ped_cross_11', { type: 'pedestrian_crossing', label: 'Ped Crossing 11' }],
    ['ped_cross_13', { type: 'pedestrian_crossing', label: 'Ped Crossing 13' }],
    ['ped_cross_14', { type: 'pedestrian_crossing', label: 'Ped Crossing 14' }],
    ['ped_cross_15', { type: 'pedestrian_crossing', label: 'Ped Crossing 15' }],
    ['ped_cross_16', { type: 'pedestrian_crossing', label: 'Ped Crossing 16' }],

    // ID stations
    ['ID_claiming',   { type: 'id_station', label: 'ID Claiming' }],
    ['ID_deposit',    { type: 'id_station', label: 'ID Deposit' }],
    ['ID_claiming_2', { type: 'id_station', label: 'ID Claiming 2' }],
    ['ID_deposit_2',  { type: 'id_station', label: 'ID Deposit 2' }],
  ];
  for (const [id, attrs] of nodes) G.addNode(id, attrs);

  // ── Edges  [from, to, { length (cells), lanes }] ───────────────────────────
  const edges = [
    // Gate 3
    ['gate3.1_entry', 'inter_J',        { length: 55, lanes: 1 }],
    ['gate3_entry',   'ID_deposit',     { length: 14, lanes: 2 }],
    ['gate3_entry',   'ped_cross_1',    { length: 27, lanes: 2 }],
    ['ID_deposit',    'ped_cross_1',    { length: 28, lanes: 1 }],
    ['ped_cross_1',   'inter_leong',    { length:  2, lanes: 2 }],
    ['inter_leong',   'dropoff_leong',  { length:  7, lanes: 1 }],
    ['dropoff_leong', 'inter_leong',    { length:  7, lanes: 1 }],
    ['inter_leong',   'inter_J',        { length: 26, lanes: 2 }],
    ['inter_J',       'inter_H',        { length: 30, lanes: 2 }],
    ['inter_H',       'ped_cross_2',    { length:  1, lanes: 2 }],
    ['ped_cross_2',   'dropoff_xavier', { length:  2, lanes: 1 }],
    ['dropoff_xavier','ped_cross_2',    { length:  2, lanes: 1 }],
    ['ped_cross_2',   'ped_cross_3',    { length: 21, lanes: 2 }],
    ['ped_cross_3',   'inter_A',        { length:  2, lanes: 2 }],

    // Gesu
    ['inter_A',         'ped_cross_4',    { length:  9, lanes: 2 }],
    ['ped_cross_4',     'inter_gonzaga',  { length: 18, lanes: 2 }],
    ['inter_gonzaga',   'dropoff_gonzaga',{ length:  1, lanes: 1 }],
    ['dropoff_gonzaga', 'inter_gonzaga',  { length:  1, lanes: 1 }],
    ['inter_gonzaga',   'ped_cross_5',    { length: 17, lanes: 2 }],
    ['ped_cross_5',     'inter_B',        { length: 30, lanes: 2 }],

    // JSEC turn
    ['inter_B',     'inter_jsec',    { length: 31, lanes: 2 }],
    ['inter_B',     'inter_F',       { length: 34, lanes: 2 }],
    ['inter_F',     'inter_D',       { length: 30, lanes: 2 }],
    ['inter_jsec',  'ped_cross_6',   { length: 28, lanes: 2 }],
    ['inter_jsec',  'dropoff_jsec',  { length:  1, lanes: 1 }],
    ['dropoff_jsec','inter_jsec',    { length:  1, lanes: 1 }],
    ['ped_cross_6', 'inter_C',       { length:  5, lanes: 2 }],

    // Exit route
    ['inter_C',    'ped_cross_1',  { length: 79, lanes: 2 }],
    ['inter_C',    'inter_G',      { length:  2, lanes: 2 }],
    ['inter_G',    'gate2.9_exit', { length: 58, lanes: 2 }],

    // Gate 2
    ['gate2_entry',  'ID_deposit_2',  { length:  1, lanes: 2 }],
    ['ID_deposit_2', 'inter_D',       { length:  6, lanes: 2 }],
    ['inter_D',      'ped_cross_9',   { length: 23, lanes: 2 }],
    ['inter_D',      'ID_claiming_2', { length:  9, lanes: 2 }],
    ['ID_claiming_2','ped_cross_16',  { length: 15, lanes: 2 }],
    ['ped_cross_16', 'gate2.5_exit',  { length: 12, lanes: 1 }],
    ['ped_cross_16', 'inter_Q',       { length:  5, lanes: 1 }],
    ['inter_Q',      'inter_G',       { length: 19, lanes: 2 }],
    ['ped_cross_9',  'inter_C',       { length: 28, lanes: 2 }],

    // Bellarmine route
    ['inter_A',      'inter_E',       { length: 25, lanes: 2 }],
    ['inter_E',      'ped_cross_7',   { length:  2, lanes: 2 }],
    ['ped_cross_7',  'ped_cross_8',   { length: 17, lanes: 2 }],
    ['ped_cross_8',  'inter_bel',     { length:  4, lanes: 2 }],
    ['inter_bel',    'dropoff_bel',   { length: 14, lanes: 1 }],
    ['dropoff_bel',  'inter_bel',     { length: 14, lanes: 1 }],
    ['inter_bel',    'ped_cross_10',  { length:  1, lanes: 2 }],
    ['inter_bel',    'inter_H',       { length: 23, lanes: 1 }],
    ['inter_H',      'inter_bel',     { length: 23, lanes: 1 }],
    ['ped_cross_10', 'inter_I',       { length: 27, lanes: 2 }],
    ['inter_I',      'ID_claiming',   { length: 65, lanes: 1 }],
    ['ID_claiming',  'ped_cross_11',  { length: 13, lanes: 1 }],
    ['inter_I',      'ped_cross_11',  { length: 77, lanes: 1 }],
    ['ped_cross_11', 'gate3.2_exit',  { length:  6, lanes: 1 }],
    ['ped_cross_11', 'gate3.5_exit',  { length: 12, lanes: 1 }],
    ['inter_I',      'inter_J',       { length: 20, lanes: 2 }],

    // High school route
    ['inter_E',      'ped_cross_13', { length: 28, lanes: 1 }],
    ['ped_cross_13', 'inter_K',      { length:  8, lanes: 1 }],
    ['inter_K',      'inter_jhs',    { length: 35, lanes: 2 }],
    ['inter_jhs',    'dropoff_jhs',  { length:  2, lanes: 1 }],
    ['dropoff_jhs',  'inter_jhs',    { length:  2, lanes: 1 }],
    ['inter_jhs',    'inter_shs',    { length: 38, lanes: 2 }],
    ['inter_shs',    'dropoff_shs',  { length:  2, lanes: 1 }],
    ['inter_jhs',    'inter_P',      { length: 33, lanes: 1 }],
    ['dropoff_shs',  'inter_shs',    { length:  2, lanes: 1 }],
    ['inter_shs',    'inter_L',      { length: 23, lanes: 2 }],
    ['inter_L',      'inter_P',      { length: 28, lanes: 2 }],
    ['inter_P',      'inter_K',      { length: 67, lanes: 2 }],
    ['inter_K',      'inter_E',      { length: 29, lanes: 1 }],
    ['ped_cross_13', 'inter_E',      { length: 28, lanes: 2 }],

    // Grade school route
    ['inter_D',      'inter_M',      { length: 22, lanes: 2 }],
    ['inter_M',      'inter_N',      { length:  3, lanes: 2 }],
    ['ped_cross_14', 'inter_O',      { length: 14, lanes: 2 }],
    ['inter_N',      'ped_cross_15', { length:  2, lanes: 2 }],
    ['inter_M',      'ped_cross_14', { length:  2, lanes: 2 }],
    ['ped_cross_15', 'inter_gs1',    { length: 14, lanes: 2 }],
    ['inter_gs1',    'dropoff_gs1',  { length:  1, lanes: 1 }],
    ['dropoff_gs1',  'inter_gs1',    { length:  1, lanes: 1 }],
    ['inter_gs1',    'inter_O',      { length:  8, lanes: 2 }],
    ['inter_O',      'inter_gs2',    { length: 12, lanes: 2 }],
    ['inter_gs2',    'dropoff_gs2',  { length:  1, lanes: 1 }],
    ['dropoff_gs2',  'inter_gs2',    { length:  1, lanes: 1 }],
    ['inter_gs2',    'inter_F',      { length: 14, lanes: 2 }],
  ];
  for (const [u, v, attrs] of edges) G.addEdge(u, v, attrs);

  return G;
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 3 — DemandSchedule
// Mirrors DemandSchedule in the notebook exactly.
// ─────────────────────────────────────────────────────────────────────────────

/** Time-of-day Ateneo arrival knots [minute_of_day, veh/gate/min] */
const ATENEO_ARRIVAL_RATE = [
  [   0, 0.00],  // 12:00 am — closed
  [ 390, 3.00],  //  6:30 am — early trickle
  [ 420, 5.00],  //  7:00 am — early arrivals
  [ 450, 6.00],  //  7:30 am — first wave
  [ 480, 5.00],  //  8:00 am — morning peak
  [ 510, 4.00],  //  8:30 am — post-peak drop
  [ 540, 2.00],  //  9:00 am — morning lull
  [ 690, 3.00],  // 11:30 am — lunch approach
  [ 720, 4.00],  // 12:00 pm — lunch rush
  [ 780, 5.00],  //  1:00 pm — afternoon
  [ 990, 6.00],  //  4:30 pm — pick-up ramp
  [1020, 5.00],  //  5:00 pm — pick-up peak
  [1050, 4.00],  //  5:30 pm — tail
  [1080, 3.00],  //  6:00 pm — late stragglers
  [1200, 2.00],  //  8:00 pm — campus closed
  [1440, 0.00],  // end of day
];

/** Probability that a spawned vehicle has a drop-off target */
const ATENEO_P_DROPOFF = [
  [   0, 0.00],
  [ 390, 0.50],
  [ 480, 1.00],  // 8:00 am — peak drop-off
  [ 540, 0.70],
  [ 660, 0.70],
  [ 780, 0.70],
  [ 900, 0.80],
  [1020, 1.00],  // 5:00 pm — pick-up times
  [1200, 0.50],
  [1440, 0.10],
];

/** [minute, p_grade_school, p_high_school, p_university] */
const ATENEO_LEVEL_SPLIT = [
  [   0, 0.33, 0.33, 0.34],
  [ 390, 0.30, 0.30, 0.40],
  [ 480, 0.33, 0.33, 0.34],
  [ 540, 0.50, 0.25, 0.25],
  [ 660, 0.90, 0.05, 0.05],
  [ 780, 0.15, 0.80, 0.05],
  [ 900, 0.05, 0.20, 0.75],
  [1020, 0.30, 0.30, 0.40],
  [1200, 0.05, 0.00, 0.99],
  [1440, 0.01, 0.01, 0.98],
];

export class DemandSchedule {
  /**
   * @param {Object} opts
   * @param {Array}  [opts.arrivalSchedule]   - override ATENEO_ARRIVAL_RATE
   * @param {Array}  [opts.dropoffSchedule]   - override ATENEO_P_DROPOFF
   * @param {Array}  [opts.levelSplitSchedule]- override ATENEO_LEVEL_SPLIT
   * @param {number} [opts.ticksPerMinute=6]  - sim ticks that equal 1 real minute
   */
  constructor({
    arrivalSchedule   = ATENEO_ARRIVAL_RATE,
    dropoffSchedule   = ATENEO_P_DROPOFF,
    levelSplitSchedule = ATENEO_LEVEL_SPLIT,
    ticksPerMinute    = 6.0,
  } = {}) {
    this.arrivalSchedule    = arrivalSchedule;
    this.dropoffSchedule    = dropoffSchedule;
    this.levelSplitSchedule = levelSplitSchedule;
    this.ticksPerMinute     = ticksPerMinute;
  }

  /**
   * Linear interpolation between (minute, value) knots.
   * Mirrors _interpolate() in the notebook.
   */
  _interpolate(schedule, tick, startMinute) {
    const minute = (startMinute + tick / this.ticksPerMinute) % 1440;
    for (let i = 0; i < schedule.length - 1; i++) {
      const [m0, v0] = schedule[i];
      const [m1, v1] = schedule[i + 1];
      if (minute >= m0 && minute <= m1) {
        const span = m1 - m0;
        if (span === 0) return v0;
        return v0 + ((minute - m0) / span) * (v1 - v0);
      }
    }
    return schedule[schedule.length - 1][1];
  }

  /**
   * Expected vehicles to spawn per gate at this tick (veh/tick).
   * Mirrors spawn_rate_at(tick, start_minute).
   */
  spawnRateAt(tick, startMinute = 420) {
    return this._interpolate(this.arrivalSchedule, tick, startMinute)
           / this.ticksPerMinute;
  }

  /**
   * Probability that a spawned vehicle has a drop-off target [0, 1].
   * Mirrors p_dropoff_at(tick, start_minute).
   */
  pDropoffAt(tick, startMinute = 420) {
    return this._interpolate(this.dropoffSchedule, tick, startMinute);
  }

  /**
   * Returns [pGradeSchool, pHighSchool, pUniversity] interpolated weights.
   * Mirrors level_weights_at(tick, start_minute).
   */
  levelWeightsAt(tick, startMinute = 420) {
    const minute = (startMinute + tick / this.ticksPerMinute) % 1440;
    const s = this.levelSplitSchedule;
    const mins = s.map(r => r[0]);

    if (minute <= mins[0]) return [s[0][1], s[0][2], s[0][3]];
    if (minute >= mins[mins.length - 1]) {
      const last = s[s.length - 1];
      return [last[1], last[2], last[3]];
    }
    for (let i = 0; i < s.length - 1; i++) {
      if (minute >= s[i][0] && minute < s[i + 1][0]) {
        const t = (minute - s[i][0]) / (s[i + 1][0] - s[i][0]);
        return [
          s[i][1] + t * (s[i + 1][1] - s[i][1]),
          s[i][2] + t * (s[i + 1][2] - s[i][2]),
          s[i][3] + t * (s[i + 1][3] - s[i][3]),
        ];
      }
    }
    const last = s[s.length - 1];
    return [last[1], last[2], last[3]];
  }

  /**
   * Human-readable clock label for a given tick.
   * Mirrors hour_label(tick, start_minute).
   */
  hourLabel(tick, startMinute = 420) {
    const total = Math.floor(startMinute + tick / this.ticksPerMinute) % 1440;
    const h = Math.floor(total / 60).toString().padStart(2, '0');
    const m = (total % 60).toString().padStart(2, '0');
    return `${h}:${m}`;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 4 — DropOffZone
// Bay (capacity-limited) + overflow queue.
// ─────────────────────────────────────────────────────────────────────────────

export class DropOffZone {
  /**
   * @param {string} nodeId
   * @param {number} [capacity=5]
   */
  constructor(nodeId, capacity = 5) {
    this.nodeId   = nodeId;
    this.capacity = capacity;
    this.bay      = [];    // vehicles currently in the bay
    this.queue    = [];    // FIFO overflow queue (use push/shift)
  }

  get isFull() { return this.bay.length >= this.capacity; }
  get occupancy() { return this.bay.length; }

  /**
   * Attempt to add vehicle to the bay.
   * Returns true if entered bay; false if added to overflow queue.
   */
  enter(vehicle) {
    if (!this.isFull) {
      this.bay.push(vehicle);
      return true;
    }
    this.queue.push(vehicle);
    return false;
  }

  /**
   * Vehicle finished dropping off.
   * Frees bay slot and pulls next queued vehicle in.
   */
  release(vehicle, rng) {
    const idx = this.bay.indexOf(vehicle);
    if (idx !== -1) this.bay.splice(idx, 1);

    if (this.queue.length > 0) {
      const next = this.queue.shift();
      this.bay.push(next);
      next.state        = 'dropping_off';
      next.dropoffTimer = rng.randInt(1, 3);
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 5 — PedestrianCrossing
// ─────────────────────────────────────────────────────────────────────────────

export class PedestrianCrossing {
  constructor(nodeId) {
    this.nodeId        = nodeId;
    this.isActive      = false;
    this.remainingTime = 0;
  }

  activate(duration) {
    this.isActive      = true;
    this.remainingTime = duration;
  }

  tick() {
    if (this.isActive) {
      this.remainingTime -= 1;
      if (this.remainingTime <= 0) this.isActive = false;
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 6 — TrafficLight
// Mirrors TrafficLightAgent. Not a Mesa agent here — stepped by the model.
// ─────────────────────────────────────────────────────────────────────────────

export class TrafficLight {
  /**
   * @param {string} nodeId
   * @param {number} greenDuration
   * @param {number} redDuration
   * @param {number} [phaseOffset=0] - ticks into cycle at t=0
   */
  constructor(nodeId, greenDuration = 6, redDuration = 6, phaseOffset = 0) {
    this.nodeId        = nodeId;
    this.greenDuration = greenDuration;
    this.redDuration   = redDuration;
    this.timer         = phaseOffset;
    this.state         = 'red';
  }

  get isGreen() { return this.state === 'green'; }

  step() {
    this.timer += 1;
    if (this.state === 'green' && this.timer >= this.greenDuration) {
      this.state = 'red';
      this.timer = 0;
    } else if (this.state === 'red' && this.timer >= this.redDuration) {
      this.state = 'green';
      this.timer = 0;
    }
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 7 — Vehicle
// Full Nagel-Schreckenberg car-following agent.
// Mirrors VehicleAgent v7 from the notebook.
// ─────────────────────────────────────────────────────────────────────────────

const MAX_SPEED  = 50;   // cells per tick
const P_SLOWDOWN = 0.2;  // NS randomization probability

export class Vehicle {
  /**
   * @param {number}      id
   * @param {CampusSimulation} sim      - reference to the owning simulation
   * @param {string}      startNode
   * @param {string[]}    route         - ordered node IDs
   * @param {string|null} targetDropoff - node ID or null
   * @param {string}      [lane='right']
   */
  constructor(id, sim, startNode, route, targetDropoff = null, lane = 'right') {
    this.id           = id;
    this.sim          = sim;
    this.route        = route;
    this.routeIndex   = 0;
    this.currentNode  = startNode;
    this.lane         = lane;

    this.targetDropoff  = targetDropoff;
    this.hasDroppedOff  = false;
    this.schoolLevel    = targetDropoff
      ? (sim.graph.getNode(targetDropoff).schoolLevel ?? null)
      : null;

    // Movement
    this.speed          = 0;
    this.distanceOnEdge = 0;
    this.edgeLength     = 0;
    this.currentEdge    = null;  // tuple-like string "u→v" or null

    // State machine
    // 'moving' | 'waiting' | 'dropping_off' | 'exiting' | 'done'
    this.state        = 'moving';
    this.dropoffTimer = 0;
    this.waitTime     = 0;   // generic wait countdown

    this.spawnTick = sim.tick;
  }

  // ── Route helpers ──────────────────────────────────────────────────────────

  peekNextNode() {
    if (this.routeIndex + 1 < this.route.length) {
      return this.route[this.routeIndex + 1];
    }
    // Off the pre-computed route — pick a random successor
    const succs = this.sim.graph.getSuccessors(this.currentNode);
    return succs.length > 0 ? this.sim.rng.choice(succs) : null;
  }

  advanceRoute() {
    if (this.routeIndex + 1 < this.route.length) {
      this.routeIndex  += 1;
      this.currentNode  = this.route[this.routeIndex];
    } else {
      const next = this.peekNextNode();
      if (next) {
        this.route.push(next);
        this.routeIndex  += 1;
        this.currentNode  = next;
      }
    }
  }

  // ── Edge registry helpers ──────────────────────────────────────────────────

  _enterEdge(fromNode, toNode) {
    const key = `${fromNode}→${toNode}`;
    if (!this.sim.edgeVehicles.has(key)) this.sim.edgeVehicles.set(key, []);
    const list = this.sim.edgeVehicles.get(key);
    if (!list.includes(this)) list.push(this);
    this.currentEdge = key;
  }

  _leaveEdge() {
    if (this.currentEdge !== null) {
      const list = this.sim.edgeVehicles.get(this.currentEdge);
      if (list) {
        const idx = list.indexOf(this);
        if (idx !== -1) list.splice(idx, 1);
      }
      this.currentEdge = null;
    }
  }

  // ── Nagel-Schreckenberg ────────────────────────────────────────────────────

  /**
   * Compute gap (cells) ahead of this vehicle on the current edge.
   * Implements the v7 fix: also checks for stopped vehicles at the
   * destination node that physically block the road end.
   */
  computeGap() {
    const remaining = Math.max(0, this.edgeLength - this.distanceOnEdge);

    if (this.currentEdge === null) return Math.floor(remaining);

    const onEdge = this.sim.edgeVehicles.get(this.currentEdge) ?? [];

    // Nearest vehicle ahead in the same lane
    let minGap = Infinity;
    for (const other of onEdge) {
      if (other === this) continue;
      if (other.lane !== this.lane) continue;
      const aheadDist = other.distanceOnEdge - this.distanceOnEdge;
      if (aheadDist > 0) {
        const gap = aheadDist - 1;
        if (gap < minGap) minGap = gap;
      }
    }

    // v7 fix: check if any vehicle is STOPPED at the destination node
    const [, destNode] = this.currentEdge.split('→');
    const destType = this.sim.graph.getNode(destNode).type ?? 'intersection';
    const iNeedToStop = (
      (destType === 'dropoff'
        && this.targetDropoff === destNode
        && !this.hasDroppedOff)
      || destType === 'pedestrian_crossing'
    );

    if (iNeedToStop) {
      const nodeBlocked = this.sim.vehicles.some(v =>
        v !== this
        && v.currentNode === destNode
        && v.currentEdge === null
        && (v.state === 'waiting' || v.state === 'dropping_off')
      );
      if (nodeBlocked) {
        const nodeGap = Math.max(0, Math.floor(remaining) - 1);
        if (nodeGap < minGap) minGap = nodeGap;
      }
    }

    if (minGap === Infinity) return Math.floor(remaining);
    return Math.max(0, Math.floor(Math.min(minGap, remaining)));
  }

  /**
   * Four-step NS update. Returns new speed.
   *
   *  Step 1 — Accelerate: v ← min(v + 1, v_max)
   *  Step 2 — Brake:      v ← min(v, gap)
   *  Step 3 — Randomize:  if rand() < p: v ← max(v - 1, 0)
   *  Step 4 — (caller moves vehicle by v cells)
   */
  nsUpdate() {
    let v   = this.speed;
    const gap = this.computeGap();

    v = Math.min(v + 1, MAX_SPEED);         // 1. Accelerate
    v = Math.min(v, gap);                   // 2. Brake
    if (v > 0 && this.sim.rng.random() < P_SLOWDOWN) {
      v = Math.max(v - 1, 0);              // 3. Randomize
    }
    return v;
  }

  // ── Node arrival handler ───────────────────────────────────────────────────

  /**
   * Called every time the vehicle reaches a new node.
   * Transitions state based on node type.
   * Mirrors handle_node_arrival() in the notebook.
   */
  handleNodeArrival() {
    const nodeType = this.sim.graph.getNode(this.currentNode).type ?? 'intersection';

    if (nodeType === 'dropoff') {
      // Only stop at OUR assigned target; drive through all others
      if (this.targetDropoff === this.currentNode && !this.hasDroppedOff) {
        const zone = this.sim.dropoffZones.get(this.currentNode);
        if (zone) {
          const entered = zone.enter(this);
          if (entered) {
            this.state        = 'dropping_off';
            this.dropoffTimer = this.sim.rng.randInt(3, 10);
          } else {
            this.state = 'waiting';
            this.lane  = 'right';
          }
        }
      }
      // else: not our target → keep moving

    } else if (nodeType === 'exit') {
      this.state = 'exiting';

    } else if (nodeType === 'pedestrian_crossing') {
      const crossing = this.sim.crossings.get(this.currentNode);
      if (crossing && crossing.isActive) {
        this.state = 'waiting';
      }
    }
    // intersection → stay 'moving'
  }

  // ── Main step ──────────────────────────────────────────────────────────────

  /**
   * Advance this vehicle by one simulation tick.
   * Mirrors VehicleAgent.step() in the notebook.
   */
  step() {
    if (this.state === 'done') return;

    // Generic wait countdown (used for future extensions)
    if (this.waitTime > 0) {
      this.waitTime -= 1;
      if (this.waitTime === 0) this.state = 'moving';
      return;
    }

    // ── Dropping off ──
    if (this.state === 'dropping_off') {
      this.dropoffTimer -= 1;
      if (this.dropoffTimer <= 0) {
        const zone = this.sim.dropoffZones.get(this.currentNode);
        if (zone) zone.release(this, this.sim.rng);
        this.state         = 'moving';
        this.hasDroppedOff = true;
      }
      return;
    }

    // ── Waiting (pedestrian crossing or bay queue) ──
    if (this.state === 'waiting') {
      const nodeType = this.sim.graph.getNode(this.currentNode).type;
      if (nodeType === 'pedestrian_crossing') {
        const crossing = this.sim.crossings.get(this.currentNode);
        if (crossing && !crossing.isActive) this.state = 'moving';
      }
      // waiting in dropoff bay queue: release() in DropOffZone handles it
      return;
    }

    // ── Exiting ──
    if (this.state === 'exiting') {
      const tl = this.sim.trafficLights.get(this.currentNode);
      if (tl && !tl.isGreen) return;  // wait for green
      this.state = 'done';
      this.sim.removeVehicle(this);
      return;
    }

    // ── Moving (NS rules) ──
    if (this.state === 'moving') {
      const nextNode = this.peekNextNode();
      if (nextNode === null) return;

      // Load edge attributes when first entering this edge
      if (this.distanceOnEdge === 0) {
        const edgeData     = this.sim.graph.getEdge(this.currentNode, nextNode);
        this.edgeLength    = edgeData ? edgeData.length : 10;
        this._enterEdge(this.currentNode, nextNode);
      }

      // Apply NS rules
      this.speed          = this.nsUpdate();
      this.distanceOnEdge += this.speed;

      // Reached the far end of the edge?
      if (this.distanceOnEdge >= this.edgeLength) {
        this._leaveEdge();
        this.distanceOnEdge = 0;
        this.advanceRoute();
        this.handleNodeArrival();
      }
    }
  }

  // ── Interpolated position for rendering ───────────────────────────────────

  /**
   * Returns { x, y, fraction } where fraction ∈ [0,1] is how far along
   * the current edge the vehicle is. Used by the Canvas renderer.
   */
  get edgeFraction() {
    if (this.edgeLength === 0) return 0;
    return Math.min(1, this.distanceOnEdge / this.edgeLength);
  }

  /**
   * The edge this vehicle is currently traversing as [fromNode, toNode],
   * or null if sitting at a node.
   */
  get edgePair() {
    if (!this.currentEdge) return null;
    return this.currentEdge.split('→');
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 8 — CampusSimulation (top-level model)
// Mirrors CampusTrafficModel in the notebook.
// ─────────────────────────────────────────────────────────────────────────────

export class CampusSimulation {
  /**
   * @param {Object}  opts
   * @param {number}  [opts.greenDuration=6]
   * @param {number}  [opts.redDuration=6]
   * @param {number}  [opts.spawnRate=1]          fallback when no demand schedule
   * @param {number}  [opts.dropoffCapacity=5]
   * @param {number}  [opts.pedestrianSpawnProb=0.05]
   * @param {DemandSchedule|null} [opts.demandSchedule]
   * @param {number}  [opts.ticksPerMinute=6]
   * @param {number}  [opts.simulationStartMinute=420]  420 = 7:00 am
   * @param {number}  [opts.pDropoff=0.9]
   * @param {number}  [opts.seed=42]
   */
  constructor({
    greenDuration           = 6,
    redDuration             = 6,
    spawnRate               = 1,
    dropoffCapacity         = 5,
    pedestrianSpawnProb     = 0.05,
    demandSchedule          = null,
    ticksPerMinute          = 6.0,
    simulationStartMinute   = 420,
    pDropoff                = 0.9,
    seed                    = 42,
  } = {}) {
    this.rng = makePRNG(seed);

    // Road network
    this.graph = buildCampusGraph();

    // Sim params
    this.spawnRate             = spawnRate;
    this.spawnMultiplier       = 1.0;   // live-adjustable; scales DemandSchedule output
    this.pedestrianSpawnProb   = pedestrianSpawnProb;
    this.pDropoff              = pDropoff;
    this.demandSchedule        = demandSchedule ?? new DemandSchedule({ ticksPerMinute });
    this.ticksPerMinute        = ticksPerMinute;
    this.simulationStartMinute = simulationStartMinute;

    // State
    this.tick               = 0;
    this.vehicles           = [];          // active vehicles
    this.completedVehicles  = 0;
    this.transitTimes       = [];          // per-vehicle ticks from spawn to exit
    this._vehicleIdCounter  = 0;

    // Per-edge vehicle registry for gap sensing
    this.edgeVehicles = new Map();         // "u→v" → Vehicle[]

    // Drop-off zones
    this.dropoffZones = new Map(
      this.graph.nodesByType('dropoff')
        .map(id => [id, new DropOffZone(id, dropoffCapacity)])
    );

    // Pedestrian crossings
    this.crossings = new Map(
      this.graph.nodesByType('pedestrian_crossing')
        .map(id => [id, new PedestrianCrossing(id)])
    );

    // Traffic lights — one per entry + exit node, staggered
    this.trafficLights = new Map();
    const gateNodes = [
      ...this.graph.nodesByType('entry'),
      ...this.graph.nodesByType('exit'),
    ];
    gateNodes.forEach((nodeId, i) => {
      this.trafficLights.set(
        nodeId,
        new TrafficLight(nodeId, greenDuration, redDuration, i * 15)
      );
    });
  }

  // ── Spawning ───────────────────────────────────────────────────────────────

  _nextVehicleId() { return this._vehicleIdCounter++; }

  /**
   * Create a new Vehicle at an entry node.
   * Mirrors spawn_vehicle() in the notebook — assigns targeted drop-off,
   * stitches route (entry → dropoff → exit), handles fallbacks.
   */
  spawnVehicle(entryNode) {
    const pDrop = this.demandSchedule
      ? this.demandSchedule.pDropoffAt(this.tick, this.simulationStartMinute)
      : this.pDropoff;

    const dropoffNodes = this.graph.nodesByType('dropoff');
    const exitNodes    = this.graph.nodesByType('exit');

    let targetDropoff = null;
    let route         = null;

    // Attempt to assign a school-level-appropriate drop-off target
    if (this.rng.random() < pDrop && dropoffNodes.length && exitNodes.length) {
      const [pGs, pHs, pUni] = this.demandSchedule
        ? this.demandSchedule.levelWeightsAt(this.tick, this.simulationStartMinute)
        : [1 / 3, 1 / 3, 1 / 3];

      const level = this.rng.choices(
        ['grade_school', 'high_school', 'university'],
        [pGs, pHs, pUni]
      );

      const levelNodes = dropoffNodes.filter(
        n => this.graph.getNode(n).schoolLevel === level
      );
      const chosenDropoff = this.rng.choice(levelNodes.length ? levelNodes : dropoffNodes);
      const chosenExit    = this.rng.choice(exitNodes);

      const routeToDropoff       = this.graph.shortestPath(entryNode, chosenDropoff);
      const routeDropoffToExit   = routeToDropoff
        ? this.graph.shortestPath(chosenDropoff, chosenExit)
        : null;

      if (routeToDropoff && routeDropoffToExit) {
        // Concatenate, skipping the duplicated dropoff node at the junction
        route         = [...routeToDropoff, ...routeDropoffToExit.slice(1)];
        targetDropoff = chosenDropoff;
      }
    }

    // Fallback: pure pass-through route to a random exit
    if (route === null) {
      if (exitNodes.length === 0) {
        route = [entryNode];
      } else {
        const targetExit = this.rng.choice(exitNodes);
        route = this.graph.shortestPath(entryNode, targetExit) ?? [entryNode];
      }
    }

    const v = new Vehicle(
      this._nextVehicleId(),
      this,
      entryNode,
      route,
      targetDropoff
    );
    this.vehicles.push(v);
  }

  /** Spawn a pedestrian at a random inactive crossing node. */
  spawnPedestrian() {
    const crossingNodes = [...this.crossings.keys()];
    if (crossingNodes.length === 0) return;
    const node    = this.rng.choice(crossingNodes);
    const crossing = this.crossings.get(node);
    if (!crossing.isActive) {
      const duration = this.rng.randInt(1, 6);
      crossing.activate(duration);
    }
  }

  /** Remove a vehicle that has reached an exit. */
  removeVehicle(vehicle) {
    vehicle._leaveEdge();
    const idx = this.vehicles.indexOf(vehicle);
    if (idx !== -1) {
      this.vehicles.splice(idx, 1);
      this.completedVehicles += 1;
      this.transitTimes.push(this.tick - vehicle.spawnTick);
    }
  }

  // ── Main tick ──────────────────────────────────────────────────────────────

  /**
   * Advance the simulation by one tick.
   *
   * Order mirrors the notebook's CampusTrafficModel.step():
   *  1. Spawn vehicles at green entry nodes
   *  2. Randomly spawn pedestrians
   *  3. Step all agents (vehicles + traffic lights + crossings)
   *  4. Advance tick counter
   */
  step() {
    // 1. Spawn vehicles
    for (const entryNode of this.graph.nodesByType('entry')) {
      const tl = this.trafficLights.get(entryNode);
      if (tl && tl.isGreen) {
        const baseRate = this.demandSchedule
          ? this.demandSchedule.spawnRateAt(this.tick, this.simulationStartMinute)
          : this.spawnRate;
        const rate     = baseRate * this.spawnMultiplier;
        // Stochastic rounding: preserves expected value of fractional rates
        const floorN   = Math.floor(rate);
        const extra    = this.rng.random() < (rate - floorN) ? 1 : 0;
        const nSpawn   = floorN + extra;
        for (let i = 0; i < nSpawn; i++) this.spawnVehicle(entryNode);
      }
    }

    // 2. Spawn pedestrians
    if (this.rng.random() < this.pedestrianSpawnProb) {
      this.spawnPedestrian();
    }

    // 3a. Step traffic lights
    for (const tl of this.trafficLights.values()) tl.step();

    // 3b. Tick pedestrian crossings
    for (const crossing of this.crossings.values()) crossing.tick();

    // 3c. Step all vehicles (simultaneous: iterate over a snapshot)
    //     Mirrors SimultaneousActivation — all vehicles read state from
    //     the SAME tick before any writes take effect.
    const snapshot = [...this.vehicles];
    for (const v of snapshot) v.step();

    // 4. Advance clock
    this.tick += 1;
  }

  // ── Metrics snapshot (mirrors datacollector reporters) ────────────────────

  /**
   * Returns a plain object with the same metrics the Python DataCollector
   * records each tick. Call after step() for the current tick's values.
   */
  metrics() {
    const active   = this.vehicles;
    const avgSpeed = active.length
      ? active.reduce((s, v) => s + v.speed, 0) / active.length
      : 0;

    // Road queue: speed==0 on an edge, OR stopped at a node
    const roadQueue = active.filter(v =>
      (v.currentEdge !== null && v.speed === 0)
      || (v.currentEdge === null && (v.state === 'waiting' || v.state === 'dropping_off'))
    ).length;

    // Congested edges: ≥ 2 stopped vehicles on same edge
    const congestedEdges = [...this.edgeVehicles.entries()]
      .filter(([, list]) =>
        list.length > 0 && list.filter(v => v.speed === 0).length >= 2
      ).length;

    const peakEdgeDensity = (() => {
      let max = 0;
      for (const [key, list] of this.edgeVehicles) {
        const [u, v] = key.split('→');
        const len = this.graph.getEdge(u, v)?.length ?? 1;
        const d   = list.length / len;
        if (d > max) max = d;
      }
      return max;
    })();

    const totalBayOccupancy = [...this.dropoffZones.values()]
      .reduce((s, z) => s + z.occupancy, 0);

    const bayOverflowQueue = [...this.dropoffZones.values()]
      .reduce((s, z) => s + z.queue.length, 0);

    const simMinute = Math.floor(
      (this.simulationStartMinute + this.tick / this.ticksPerMinute) % 1440
    );

    const avgTransitTime = this.transitTimes.length
      ? this.transitTimes.reduce((a, b) => a + b, 0) / this.transitTimes.length
      : 0;

    const demandRate = this.demandSchedule
      ? this.demandSchedule.spawnRateAt(this.tick, this.simulationStartMinute)
      : this.spawnRate;

    return {
      tick:               this.tick,
      simMinute,
      timeLabel:          this.demandSchedule?.hourLabel(this.tick, this.simulationStartMinute) ?? '',
      activeVehicles:     active.length,
      completedVehicles:  this.completedVehicles,
      avgSpeed:           +avgSpeed.toFixed(3),
      vehiclesDroppingOff: active.filter(v => v.state === 'dropping_off').length,
      vehiclesWaiting:    active.filter(v => v.state === 'waiting').length,
      totalBayOccupancy,
      totalQueueLength:   roadQueue,
      roadQueueLength:    roadQueue,
      roadOccupancy:      active.filter(v => v.currentEdge !== null).length,
      peakEdgeDensity:    +peakEdgeDensity.toFixed(4),
      congestedEdges,
      bayOverflowQueue,
      demandRate:         +demandRate.toFixed(4),
      avgTransitTime:     +avgTransitTime.toFixed(2),
      gsDroppingOff:      active.filter(v => v.state === 'dropping_off' && v.schoolLevel === 'grade_school').length,
      hsDroppingOff:      active.filter(v => v.state === 'dropping_off' && v.schoolLevel === 'high_school').length,
      uniDroppingOff:     active.filter(v => v.state === 'dropping_off' && v.schoolLevel === 'university').length,
    };
  }

  /**
   * Run the simulation for N ticks and return an array of metric snapshots.
   * Useful for pre-computing data to plot, or for running headless.
   *
   * @param {number} nSteps
   * @returns {Object[]}
   */
  run(nSteps) {
    const records = [];
    for (let i = 0; i < nSteps; i++) {
      this.step();
      records.push(this.metrics());
    }
    return records;
  }

  /** Convenience: return the current clock as "HH:MM" */
  get timeLabel() {
    return this.demandSchedule?.hourLabel(this.tick, this.simulationStartMinute) ?? '';
  }
}
