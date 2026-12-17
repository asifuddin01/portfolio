/**
 * The shape of the training program behind /artifacts/private/arete, and
 * the rules that hold whatever is in it: twelve weeks a cycle, Version A in
 * weeks 1–6 and Version B in 7–12, each an intro week, four full weeks and a
 * deload; five days a week.
 *
 * The program itself is not in this repository. It is kept in KV as
 * arete:program, behind Cloudflare Access, and loadProgram() fills the
 * containers below when the page has it. It is written in
 * private/arete/program.json (gitignored) and uploaded with
 * `npm run arete -- push`; the owner's lifts and log never leave KV either.
 *
 * An exercise's `id` is what its log is filed under. Never renumber one.
 */

/**
 * How a lift progresses. `inc` is the weight added when every set reaches the
 * top of the range, `rnd` the plate step a start weight is rounded down to,
 * `rir` the reps left in reserve unless the exercise says otherwise.
 */
import { MOVES, type Move } from './moves.ts';

export type Kind = 'bb' | 'bl' | 'dl' | 'db' | 'ds' | 'mc' | 'm5' | 'bw' | 'bx' | 'sec' | 'st';
export interface KindSpec {
  inc: number;
  rnd: number;
  rir: number;
  /** Bodyweight: reps only. */
  bw?: true;
  /** A hold, in seconds. */
  sec?: true;
}
export const KINDS: Record<Kind, KindSpec> = {
  bb: { inc: 2.5, rnd: 2.5, rir: 1 }, // barbells, Smith, EZ bar
  bl: { inc: 5, rnd: 2.5, rir: 1 }, // squats
  dl: { inc: 5, rnd: 2.5, rir: 2 }, // deadlifts, rack pulls, Romanian deadlifts
  db: { inc: 2.5, rnd: 2.5, rir: 0 }, // dumbbells
  ds: { inc: 1, rnd: 1, rir: 0 }, // light dumbbell raises
  mc: { inc: 2.5, rnd: 2.5, rir: 0 }, // machines and cables
  m5: { inc: 5, rnd: 5, rir: 0 }, // hack squat, leg press, calf machines
  bw: { inc: 0, rnd: 0, rir: 0, bw: true },
  bx: { inc: 2.5, rnd: 2.5, rir: 1 }, // weighted pull-ups: added weight
  sec: { inc: 0, rnd: 0, rir: 0, sec: true },
  st: { inc: 2.5, rnd: 2.5, rir: 0 }, // walking lunges, counted in steps
};

/** The lifts whose numbers set the intro weeks' start weights. */
export type LiftKey = string;
export interface Lift {
  key: LiftKey;
  name: string;
  per?: string;
}
export const LIFTS: Lift[] = [];
/** The owner's numbers, kept behind Access: an estimated one-rep max and what it came from. */
export type Lifts = Partial<Record<LiftKey, { e?: number | null; note?: string }>>;

export interface Exercise {
  id: string;
  /** Its number on the day's card: 1, 2, 3A, 3B… */
  n: string;
  name: string;
  /** Working sets. */
  s: number;
  /** Rep range; null for "to failure". */
  lo: number | null;
  hi: number | null;
  k: Kind;
  /** The technique column, as the program writes it. */
  t: string;
  /** The movement: its form guide, muscles and demonstration (moves.ts). */
  mv: string;
  /** Warm-up or ramp-up sets before the working sets. */
  w?: string;
  rir?: number;
  /** Start weight: this share of one of the owner's lifts. */
  base?: { lift: LiftKey; ratio: number; why?: string };
  hint?: string;
  /** A lift of the owner's that is only a rough guide to this one's weight. */
  ref?: LiftKey;
  each?: string;
  v: 'A' | 'B';
  day: number;
}

export interface Day {
  name: string;
  note: string;
  /** Said after the day's last exercise. */
  end?: string;
}
export interface Version {
  focus: string[];
  vol: string[];
  days: Exercise[][];
}

export const DAYS: Day[] = [];
export const VERSIONS: Record<'A' | 'B', Version> = {
  A: { focus: [], vol: [], days: [] },
  B: { focus: [], vol: [], days: [] },
};
/** Every exercise by id, the owner's own changes included (applyEdits). */
export const EX: Record<string, Exercise> = {};
/** The program's exercises by id, as written. */
const BASE: Record<string, Exercise> = {};

export const WEEKS = 12;
/** As far as the log's keys go (edge/arete.js). */
export const MAX_CYCLE = 99;

/** Version A in weeks 1–6, Version B in 7–12. */
export const versionOf = (week: number): 'A' | 'B' => (week <= 6 ? 'A' : 'B');
export const blockStart = (week: number): number => (week <= 6 ? 1 : 7);
export type Phase = 'intro' | 'beast' | 'deload';
export const phaseOf = (week: number): Phase => {
  const i = week - blockStart(week);
  return i === 0 ? 'intro' : i === 5 ? 'deload' : 'beast';
};
export const PHASES: Record<Phase, { label: string; how: string }> = {
  intro: { label: '', how: '' },
  beast: { label: '', how: '' },
  deload: { label: '', how: '' },
};

/**
 * The owner's changes to a day, made on the page: from a cycle and week on,
 * this list in place of the program's. Filed as `p:<version><day>-c<cycle>-w<week>`;
 * a list of null puts the program's back. Oldest first, by `at`.
 */
export const EDITS: Record<string, { at: number; list: Exercise[] | null }[]> = {};
const at = (c: number, w: number): number => c * 100 + w;
export const editKey = (v: 'A' | 'B', day: number, c: number, w: number): string => `p:${v}${day}-c${c}-w${w}`;

/**
 * A day's exercises as they stood in a cycle and week: the program's, or the
 * last change made on or before then. Infinity for the cycle gives the day as
 * it stands now. A session before a change keeps the exercises it was trained with.
 */
export function dayList(week: number, day: number, cycle: number): readonly Exercise[] {
  const v = versionOf(week);
  let list: readonly Exercise[] = VERSIONS[v].days[day - 1];
  for (const e of EDITS[`${v}${day}`] ?? []) {
    if (e.at > at(cycle, week)) break;
    list = e.list ?? VERSIONS[v].days[day - 1];
  }
  return list;
}

/** Reads the owner's changes from the log's documents into EDITS and EX. */
export function applyEdits(docs: Record<string, unknown>): void {
  for (const k of Object.keys(EDITS)) delete EDITS[k];
  for (const k of Object.keys(EX)) delete EX[k];
  Object.assign(EX, BASE);
  for (const [key, doc] of Object.entries(docs)) {
    const m = /^p:([AB])([1-5])-c(\d+)-w(\d+)$/.exec(key);
    if (!m || !doc || typeof doc !== 'object') continue;
    const v = m[1] as 'A' | 'B';
    const day = +m[2];
    const raw = (doc as { list?: unknown }).list;
    // Only what the page can draw: a movement it knows and a kind of progression.
    const list = Array.isArray(raw)
      ? (raw as Exercise[]).filter((x) => x && MOVES[x.mv] && KINDS[x.k] && x.id?.startsWith(`${v}${day}-`)).map((x) => ({ ...x, v, day }))
      : null;
    (EDITS[`${v}${day}`] ??= []).push({ at: at(+m[3], +m[4]), list });
  }
  for (const list of Object.values(EDITS)) {
    list.sort((a, b) => a.at - b.at);
    for (const e of list) for (const x of e.list ?? []) EX[x.id] = x;
  }
}

/** What a session's log is filed under. */
export const sessionKey = (c: number, w: number, d: number): string => `s:c${c}-w${w}-d${d}`;

/** The program, as arete:program stores it. */
export interface Program {
  /** When it was uploaded, an ISO date. */
  u?: string;
  /** The line under the page's title. */
  lede: string;
  /** The Manual view: the owner's own text, as HTML. */
  manual: string;
  lifts: Lift[];
  days: Day[];
  phases: Record<Phase, { label: string; how: string }>;
  versions: Record<'A' | 'B', { focus: string[]; vol: string[]; days: Omit<Exercise, 'v' | 'day'>[][] }>;
  moves: Record<string, Move>;
}

/** Fills the containers above, and MOVES, from the stored program. */
export function loadProgram(p: Program): void {
  LIFTS.splice(0, LIFTS.length, ...p.lifts);
  DAYS.splice(0, DAYS.length, ...p.days);
  Object.assign(PHASES, p.phases);
  for (const k of Object.keys(BASE)) delete BASE[k];
  for (const v of ['A', 'B'] as const) {
    const src = p.versions[v];
    VERSIONS[v] = {
      focus: src.focus,
      vol: src.vol,
      days: src.days.map((d) => d.map((x) => ({ ...x, v, day: Number(x.id[1]) }))),
    };
    for (const d of VERSIONS[v].days) for (const x of d) BASE[x.id] = x;
  }
  for (const k of Object.keys(MOVES)) delete MOVES[k];
  Object.assign(MOVES, p.moves);
  applyEdits({});
}
