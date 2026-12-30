/**
 * The shape of the training program behind /artifacts/private/arete, and
 * the rules that hold whatever is in it: cycles of twelve weeks, each with
 * a plan of its own, Version A in weeks 1–6 and Version B in 7–12, each an
 * intro week, four full weeks, the last of them the hardest, and a deload;
 * five days a week.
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
import { MOVES, MUSCLE_NAMES, TOOLS, movesChanged, type Media, type Move, type Muscle, type Shared, type Tool } from './moves.ts';

export type Kind = 'bb' | 'bl' | 'dl' | 'db' | 'ds' | 'mc' | 'm5' | 'bw' | 'bx' | 'as' | 'sec' | 'st';
export interface KindSpec {
  inc: number;
  rnd: number;
  rir: number;
  /** Bodyweight: reps, and a weight held once they are past the range. */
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
  bw: { inc: 2.5, rnd: 2.5, rir: 0, bw: true },
  bx: { inc: 2.5, rnd: 2.5, rir: 1 }, // weighted pull-ups: added weight
  as: { inc: 2.5, rnd: 2.5, rir: 0 }, // assisted pull-ups: weight taken off, so its kilograms are kept as less than none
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
/** The movements whose strength has a goal on the Progress view. */
export const AIMS: string[] = [];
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
  /** Seconds of rest after a set, where the program asks for its own (restOf). */
  rest?: number;
  /** Trained every second week only (isOn): 1 in the odd weeks, 0 in the even ones. */
  wk?: 0 | 1;
  /** The weights its machine has, learnt from the log (engine.ts, fit). Never stored. */
  pins?: readonly number[];
  /** In a day the owner changed: the program's exercise this one stands in for, by id; '' for one they added. */
  of?: string;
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
  /** What it opens with, before the first exercise, and the stretches it closes with. An older program has neither. */
  warm?: Routine;
  cool?: Routine;
}
/** A few drills in a row, `min` minutes in all, of which `inside` fit into rests that are taken anyway. */
export interface Routine {
  min: number;
  inside?: number;
  /** Each a key of DRILLS, how many or how long, and the seconds a timer runs for it. */
  steps: readonly { d: string; dose: string; sec?: number }[];
  note?: string;
}
/** A warm-up or a stretch: what it is for, how, and its picture. Not a movement: it is never logged, counted or swapped in. */
export interface Drill {
  name: string;
  aim: string;
  how: string;
  media?: Media;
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
export const DRILLS: Record<string, Drill> = {};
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
export type Phase = 'intro' | 'beast' | 'limit' | 'deload';
/** The last hard week before the deload is the limit, in a program that has one. */
export const phaseOf = (week: number): Phase => {
  const i = week - blockStart(week);
  return i === 0 ? 'intro' : i === 5 ? 'deload' : i === 4 && PHASES.limit.label ? 'limit' : 'beast';
};
export const PHASES: Record<Phase, { label: string; how: string }> = {
  intro: { label: '', how: '' },
  beast: { label: '', how: '' },
  limit: { label: '', how: '' },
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
 * A day's whole list as it stood in a cycle and week, with what sits that week
 * out: the program's, or the owner's last change in that cycle on or before
 * then. A session before a change keeps the exercises it was trained with, and
 * the next cycle has its own. Changes are made to this one (changeDay).
 */
export function wholeDay(week: number, day: number, cycle: number): readonly Exercise[] {
  let list: Exercise[] | null = null;
  for (const e of EDITS[`${versionOf(week)}${day}`] ?? []) if (e.c === cycle && e.w <= week) list = e.list;
  return list ?? programDay(week, day, cycle);
}
/** Whether an exercise is trained in a week: one for every second week sits out the ones between, and the light week. */
export const isOn = (x: Pick<Exercise, 'wk'>, week: number): boolean => x.wk == null || (week % 2 === x.wk && phaseOf(week) !== 'deload');
/** A day's exercises as they are trained in a cycle and week. */
export function dayList(week: number, day: number, cycle: number): readonly Exercise[] {
  const all = wholeDay(week, day, cycle);
  return all.every((x) => isOn(x, week)) ? all : numbered(all.filter((x) => isOn(x, week)));
}

/** A day's exercises as they are done: those of a superset (3A, 3B) together, any other alone. */
export function grouped(list: readonly Exercise[]): Exercise[][] {
  const out: Exercise[][] = [];
  for (const x of list) {
    const was = out.at(-1)?.at(-1)?.n ?? '';
    if (/[A-Z]$/.test(x.n) && was < x.n && was.slice(0, -1) === x.n.slice(0, -1)) out.at(-1)!.push(x);
    else out.push([x]);
  }
  return out;
}

/** One for each exercise of a superset: as many as it can hold. */
const LETTERS = 'ABCDEFGH';
export const MAX_ROW = LETTERS.length;

/** A note without what it says of the exercise before or after it in a superset: beside another, or on its own, that is wrong. */
export const alone = (t = ''): string => {
  const kept = t.split(/; */).filter((part) => !/straight (?:into|from|on)\b|sit up for/i.test(part)).join('; ');
  return kept.charAt(0).toUpperCase() + kept.slice(1);
};
const paired = (x: Exercise): boolean => /[A-Z]$/.test(x.n);

/** Groups of exercises as one list, numbered by where they stand: 1, 2, 3A and 3B. What is left of a superset counts on its own. */
const inOrder = (groups: readonly (readonly Exercise[])[]): Exercise[] =>
  groups.flatMap((g, i) => g.map((x, j) => (g.length > 1 ? { ...x, n: `${i + 1}${LETTERS[j]}` } : { ...x, n: String(i + 1), ...(paired(x) ? { t: alone(x.t) } : {}) })));

/** The same exercises numbered by where they stand. */
export const numbered = (list: readonly Exercise[]): Exercise[] => inOrder(grouped(list));

/**
 * A list in which an exercise, a new one or one it has, is done straight after the one with this id: the two are a superset,
 * or it is the last of the superset that one is in. Where that is not there, or is full, it stands on its own at the end.
 */
export function pairWith(list: readonly Exercise[], x: Exercise, id: string): Exercise[] {
  const groups = grouped(list.filter((y) => y.id !== x.id));
  const g = groups.find((g) => g.length < MAX_ROW && g.some((y) => y.id === id));
  // It may come out of another superset, with a note about the exercise it stood beside there.
  const own = paired(x) ? { ...x, t: alone(x.t) } : x;
  if (g) g.push(own);
  else groups.push([own]);
  return inOrder(groups);
}

/** The exercise of another week's list that is this one, or that stands in its place there, as one was swapped for the other. */
export const placeOf = (list: readonly Exercise[], x: Exercise): Exercise | undefined =>
  list.find((y) => y.id === x.id) ?? list.find((y) => (y.of || y.id) === (x.of || x.id));

/** A list with the superset of the exercise with this id taken apart: each of its exercises stands on its own, where it was. */
export const unpaired = (list: readonly Exercise[], id: string): Exercise[] =>
  inOrder(grouped(list).flatMap((g) => (g.some((y) => y.id === id) ? g.map((y) => [y]) : [g])));

/** A list with one more exercise in it, straight after the one with this id: first where there is none, last where it is not there. */
export function insertAfter(list: readonly Exercise[], x: Exercise, id: string): Exercise[] {
  const i = id ? list.findIndex((y) => y.id === id) + 1 || list.length : 0;
  return [...list.slice(0, i), x, ...list.slice(i)];
}

/** An exercise as a changed day stores it. */
function plain(x: Exercise): Partial<Exercise> {
  const y: Partial<Exercise> = { ...x };
  delete y.v;
  delete y.day;
  delete y.pins;
  // One end of a range alone is both ends; a reversed range is turned round.
  if (y.lo == null || y.hi == null) y.lo = y.hi = y.lo ?? y.hi ?? null;
  else if (y.lo > y.hi) [y.lo, y.hi] = [y.hi, y.lo];
  return y;
}

/**
 * The documents that change a day: from a week until its version ends, or in
 * that week alone, after which the day is as it was. What lasts is done to the
 * owner's later changes of the same weeks as well, so that none of them undoes
 * it. A list that comes out as the program's own is stored as null.
 */
export function changeDay(week: number, day: number, cycle: number, op: (list: Exercise[]) => Exercise[], once = false): [key: string, doc: { list: Partial<Exercise>[] | null }][] {
  const v = versionOf(week);
  const own = programDay(week, day, cycle);
  const now = wholeDay(week, day, cycle);
  const later = (EDITS[`${v}${day}`] ?? []).filter((e) => e.c === cycle && e.w > week);
  const doc = (w: number, list: readonly Exercise[]): [string, { list: Partial<Exercise>[] | null }] => {
    const mine = list.map(plain);
    return [editKey(v, day, cycle, w), { list: JSON.stringify(mine) === JSON.stringify(own.map(plain)) ? null : mine }];
  };
  const done = (list: readonly Exercise[]) => numbered(op(list.map((x) => ({ ...x }))));
  if (!once) return [doc(week, done(now)), ...later.map((e) => doc(e.w, done(e.list ?? own)))];
  const alone = week === blockStart(week) + 5 || later.some((e) => e.w === week + 1);
  return [doc(week, done(now)), ...(alone ? [] : [doc(week + 1, now)])];
}

/** An exercise the owner made on the page, as the log keeps it: `m:own-<when>`. */
export interface Own {
  name: string;
  tool: Tool;
  k: Kind;
  /** The muscle its sets count toward, and those that help. */
  p: Muscle[];
  s?: Muscle[];
  /** How it is done, in the owner's words. */
  setup?: string;
  /** Names it had before. */
  was?: string[];
  gone?: boolean;
}
/** The owner's own exercises as they were last put in MOVES. */
let owned = '[]';
/** Puts the owner's own exercises in MOVES, beside the program's. */
function applyOwn(docs: Record<string, unknown>): void {
  const mine = Object.entries(docs).flatMap(([key, doc]) => {
    const [, mv] = /^m:(own-\w+)$/.exec(key) ?? [];
    const { name, tool, k, p, s, setup, was, gone } = (doc ?? {}) as Partial<Own>;
    const known = (of?: Muscle[]) => (of ?? []).filter((m) => m in MUSCLE_NAMES);
    return mv && !gone && name && KINDS[k!] && known(p).length ? [[mv, { name, tool, k, p: known(p), s: known(s), setup, was }] as const] : [];
  });
  const now = JSON.stringify(mine);
  if (now === owned) return;
  owned = now;
  for (const mv of Object.keys(MOVES)) if (mv.startsWith('own-')) delete MOVES[mv];
  for (const [mv, m] of mine) {
    MOVES[mv] = {
      ...m, k: m.k!, setup: m.setup ?? '', avoid: [], gear: TOOLS.find(([t]) => t === m.tool)?.[1] ?? '',
      ...(m.s.length ? {} : { iso: true }), ...(m.tool === 'dumbbell' ? { hint: 'Weight is per dumbbell.' } : {}),
    };
  }
  movesChanged();
}

/** Reads the owner's own exercises and their changes to the days from the log's documents, into MOVES, EDITS and EX. */
export function applyEdits(docs: Record<string, unknown>): void {
  applyOwn(docs);
  for (const k of Object.keys(EDITS)) delete EDITS[k];
  for (const k of Object.keys(EX)) delete EX[k];
  Object.assign(EX, BASE);
  for (const [key, doc] of Object.entries(docs)) {
    const m = /^p:([AB])([1-5])-c(\d+)-w(\d+)$/.exec(key);
    if (!m || !doc || typeof doc !== 'object') continue;
    const v = m[1] as 'A' | 'B';
    const day = +m[2];
    const raw = (doc as { list?: unknown }).list;
    // Only what the page can draw: a movement it knows and a kind of progression. Both may have changed since.
    const list = Array.isArray(raw)
      ? (raw as Exercise[]).filter((x) => x && MOVES[x.mv] && KINDS[x.k] && x.id?.startsWith(`${v}${day}-`)).map((x) => {
          const m = MOVES[x.mv];
          return { ...x, name: m.was?.includes(x.name) ? m.name : x.name, k: m.k ?? x.k, v, day };
        })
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
 * are counted down from 999: the program counts its own up, and must never come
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
  for (let n = 999; n > 0; n--) if (!taken.has(pre + n)) return pre + n;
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
  /** The movements to set goals for; without it, those the lifts above are counted in. */
  goals?: string[];
  days: Day[];
  drills?: Record<string, Drill>;
  /** Minutes of cardio on a rest day. */
  restCardio?: number;
  phases: Partial<typeof PHASES>;
  cycles?: Cycle<Stored>[];
  /** One Version A and B for every cycle: a program from before each had its own (December 2026). */
  versions?: Record<'A' | 'B', Half<Stored>>;
  moves: Record<string, Move>;
}

/** Fills the containers above, and MOVES, from the stored program. */
export function loadProgram(p: Program): void {
  LIFTS.splice(0, LIFTS.length, ...p.lifts);
  AIMS.splice(0, AIMS.length, ...(p.goals ?? p.lifts.flatMap((l) => Object.keys(p.moves).find((mv) => p.moves[mv].base?.lift === l.key && p.moves[mv].base?.ratio === 1) ?? [])));
  DAYS.splice(0, DAYS.length, ...p.days);
  for (const k of Object.keys(DRILLS)) delete DRILLS[k];
  Object.assign(DRILLS, p.drills);
  Object.assign(PHASES, { limit: { label: '', how: '' } }, p.phases);
  for (const k of Object.keys(MOVES)) delete MOVES[k];
  // A page left open from before there was a kind for it would stop at one it does not know: the program says `help` beside one it does.
  for (const [mv, m] of Object.entries(p.moves)) MOVES[mv] = m.help ? { ...m, k: 'as' } : m;
  const half = ({ focus, days }: Half<Stored>): Half => ({ focus, days: days.map((d) => d.map(exercise)) });
  const cycles = p.cycles ?? [{ name: '', goal: '', ...p.versions! }];
  CYCLES.splice(0, CYCLES.length, ...cycles.map((c) => ({ ...c, A: half(c.A), B: half(c.B) })));
  for (const k of Object.keys(BASE)) delete BASE[k];
  for (const c of CYCLES) for (const x of [...c.A.days, ...c.B.days].flat()) BASE[x.id] = x;
  // In the older program each exercise says these for itself: its first use speaks for the movement.
  if (!p.cycles) for (const x of Object.values(BASE)) MOVES[x.mv] = { ...shared(x), ...MOVES[x.mv] };
  applyEdits({});
}
