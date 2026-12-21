/**
 * The shape of the training program behind /artifacts/private/arete, and
 * the rules that hold whatever is in it: cycles of twelve weeks, each with
 * exercises of its own, Version A in weeks 1–6 and Version B in 7–12, each an
 * intro week, four full weeks and a deload; five days a week.
 *
 * The program itself is not in this repository. It is kept in KV as
 * arete:program, behind Cloudflare Access, and loadProgram() fills the
 * containers below when the page has it. It is written in
 * private/arete/program.json (gitignored) and uploaded with
 * `npm run arete -- push`; the owner's lifts and log never leave KV either.
 *
 * An exercise's `id` is what its log is filed under: a movement keeps one id
 * on a day of a version, whichever cycles it is in. Never renumber one.
 */

/**
 * How a lift progresses. `inc` is the weight added when every set reaches the
 * top of the range, `rnd` the plate step a start weight is rounded down to,
 * `rir` the reps left in reserve unless the exercise says otherwise.
 */
import { MOVES, type Move, type Shared } from './moves.ts';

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
  /** Minutes of cardio after it. */
  cardio?: number;
}
/** Six weeks of a cycle: what each of the five days is about, and its exercises. */
export interface Half<X = Exercise> {
  focus: string[];
  days: X[][];
}
export interface Cycle<X = Exercise> {
  name: string;
  /** What the cycle is for, in a sentence or two. */
  goal: string;
  A: Half<X>;
  B: Half<X>;
}

export const DAYS: Day[] = [];
export const CYCLES: Cycle[] = [];
/** What a cycle trains. After the last one they come round again from the first. */
export const cycleOf = (c: number): Cycle => CYCLES[(c - 1) % CYCLES.length];
/** Every exercise by id, the owner's own changes included (applyEdits). In several cycles, as the last of them has it. */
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
 * The owner's changes to a day, made on the page: from a week of a cycle on,
 * this list in place of the program's, until that version ends. Filed as
 * `p:<version><day>-c<cycle>-w<week>`; a list of null puts the program's back.
 * Oldest first.
 */
export const EDITS: Record<string, { c: number; w: number; list: Exercise[] | null }[]> = {};
export const editKey = (v: 'A' | 'B', day: number, c: number, w: number): string => `p:${v}${day}-c${c}-w${w}`;

/** A day's exercises as the program has them. */
export const programDay = (week: number, day: number, cycle: number): readonly Exercise[] =>
  cycleOf(cycle)[versionOf(week)].days[day - 1];

/**
 * A day's exercises as they stood in a cycle and week: the program's, or the
 * owner's last change in that cycle on or before then. A session before a
 * change keeps the exercises it was trained with, and the next cycle has its own.
 */
export function dayList(week: number, day: number, cycle: number): readonly Exercise[] {
  let list: Exercise[] | null = null;
  for (const e of EDITS[`${versionOf(week)}${day}`] ?? []) if (e.c === cycle && e.w <= week) list = e.list;
  return list ?? programDay(week, day, cycle);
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
    (EDITS[`${v}${day}`] ??= []).push({ c: +m[3], w: +m[4], list });
  }
  for (const list of Object.values(EDITS)) {
    list.sort((a, b) => a.c - b.c || a.w - b.w);
    for (const e of list) for (const x of e.list ?? []) EX[x.id] = x;
  }
}

/**
 * The id a movement takes on a day the owner is changing: the one it has had
 * there before, in any cycle, so its log carries on, or one never used. Those
 * are counted down from 99: the program counts its own up, and must never come
 * to one with sets already under it.
 */
export function idFor(week: number, day: number, mv: string, list: readonly Exercise[], docs: Record<string, unknown>): string | null {
  const pre = `${versionOf(week)}${day}-`;
  const taken = new Set(list.map((x) => x.id));
  const before = Object.values(EX).find((x) => x.id.startsWith(pre) && x.mv === mv && !taken.has(x.id));
  if (before) return before.id;
  for (const id of Object.keys(EX)) taken.add(id);
  // An exercise taken out again leaves its sets behind, under its id.
  for (const doc of Object.values(docs)) for (const id of Object.keys((doc as { x?: object } | null)?.x ?? {})) taken.add(id);
  for (let n = 99; n > 0; n--) if (!taken.has(pre + n)) return pre + n;
  return null;
}

/** What a session's log is filed under. */
export const sessionKey = (c: number, w: number, d: number): string => `s:c${c}-w${w}-d${d}`;

/** An exercise as the program stores it: what it leaves out, its movement says. */
export type Stored = Omit<Exercise, 'v' | 'day' | 'name' | 'k'> & Partial<Pick<Exercise, 'name' | 'k'>>;
const shared = ({ name, k, base, hint, each, ref, rir }: Shared): Shared => ({ name, k, base, hint, each, ref, rir });
export const exercise = (x: Stored): Exercise =>
  ({ ...shared(MOVES[x.mv]), ...x, v: x.id[0], day: Number(x.id[1]) }) as Exercise;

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
  /** Minutes of cardio on a rest day. */
  restCardio?: number;
  phases: Record<Phase, { label: string; how: string }>;
  cycles?: Cycle<Stored>[];
  /** One Version A and B for every cycle: a program from before each had its own (December 2026). */
  versions?: Record<'A' | 'B', Half<Stored>>;
  moves: Record<string, Move>;
}

/** Fills the containers above, and MOVES, from the stored program. */
export function loadProgram(p: Program): void {
  LIFTS.splice(0, LIFTS.length, ...p.lifts);
  DAYS.splice(0, DAYS.length, ...p.days);
  Object.assign(PHASES, p.phases);
  for (const k of Object.keys(MOVES)) delete MOVES[k];
  Object.assign(MOVES, p.moves);
  const half = ({ focus, days }: Half<Stored>): Half => ({ focus, days: days.map((d) => d.map(exercise)) });
  const cycles = p.cycles ?? [{ name: '', goal: '', ...p.versions! }];
  CYCLES.splice(0, CYCLES.length, ...cycles.map((c) => ({ ...c, A: half(c.A), B: half(c.B) })));
  for (const k of Object.keys(BASE)) delete BASE[k];
  for (const c of CYCLES) for (const x of [...c.A.days, ...c.B.days].flat()) BASE[x.id] = x;
  // In the older program each exercise says these for itself: its first use speaks for the movement.
  if (!p.cycles) for (const x of Object.values(BASE)) MOVES[x.mv] = { ...shared(x), ...MOVES[x.mv] };
  applyEdits({});
}
