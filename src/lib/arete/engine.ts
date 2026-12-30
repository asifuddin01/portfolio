/**
 * Targets and the numbers drawn from the log.
 *
 * The targets are the program's double progression: start at the bottom of the
 * range, add a rep a set each week at the same weight, and add weight as soon as
 * every set would still be in the range with it. What more weight costs in reps
 * is learned from the owner's own sets (`taught`), and so is what a superset takes
 * from the second of two exercises for one muscle. The reps then asked are what
 * each set was worth at the new weight, so no target is easier than what was
 * done. A set done at a weight of its own goes on from that weight in the same
 * way. Every week's target follows the weeks logged before it; a week not yet
 * logged is projected from the target before it. A block's first week starts
 * from the last time the movement was trained, on any day of any cycle, and one
 * never trained from its nearest relative in the log.
 *
 * Pure functions of the log, so they run the same in the page and in
 * scripts/test-arete.mjs.
 */
import {
  EX, KINDS, LIFTS, WEEKS, sessionKey, blockStart, phaseOf, versionOf, cycleOf, dayList, isOn, grouped, applyEdits,
  type Exercise, type LiftKey, type Lifts,
} from './program.ts';
import { GROUPS, MOVES, groupsOf, inName, restOf, swapsFor, type Move, type Tool } from './moves.ts';

/** What followed a set with no rest: a drop at its weight, or a rest-pause at the set's own (null). */
export interface Drop {
  kg: number | null;
  r: number | null;
  /** The place in `r` of the set it came after; with none it came after the last. */
  i?: number;
}
/**
 * One exercise as logged: the working weight and the reps of each set. A weight
 * is under none where a machine takes some of the body's off: 20 kg of help is -20.
 */
export interface Entry {
  kg: number | null;
  /** Shorter than the plan where the owner took sets off that day, longer where they added some. */
  r: (number | null)[];
  /** The weight of each set done at one of its own, by its place in `r`; null where it was `kg`. */
  k?: (number | null)[];
  /** What followed the sets, in their order. After the last come those the card asks for, then any the owner added, kept here even while they are empty. */
  dr?: Drop[];
  /** How many of those the card asks for the owner took off that day. */
  o?: number;
  /** A note for this exercise in this session. */
  n?: string;
  /** Every set done as planned: a set left blank was done, its count not typed. */
  d?: boolean;
}
/** One session, filed as `s:c<cycle>-w<week>-d<day>`. */
export interface Session {
  /** The day it was trained, YYYY-MM-DD. */
  t?: string;
  /** Last changed, ISO time. Newer wins when two devices disagree. */
  u?: string;
  x?: Record<string, Entry>;
  /** A note for the whole session. */
  n?: string;
  /** When the first set and the last were done, ms since epoch (`clock`). */
  a?: number;
  b?: number;
  /** Marked complete. */
  f?: boolean;
}
/** What a check-in can hold, in the order it is asked for: its letters in the document, its name and unit. */
export const MEASURES = [
  ['bw', 'Bodyweight', 'kg'], ['wa', 'Waist', 'cm'], ['ca', 'Cardio', 'min'], ['ar', 'Arm', 'cm'], ['ch', 'Chest', 'cm'], ['th', 'Thigh', 'cm'],
] as const;
export type Measure = (typeof MEASURES)[number][0];
/** Those a tape goes round once in so many days: a muscle grows too slowly to look more often. */
export const TAPE: readonly Measure[] = ['ar', 'ch', 'th'];
export const TAPE_DAYS = 28;
/** A day's check-in, filed as `b:YYYY-MM-DD`: any of the measures, and none of them needed. */
export type Check = { u?: string } & { [K in Measure]?: number | null };
export type Docs = Record<string, unknown>;

export interface Ctx {
  docs: Docs;
  lifts: Lifts;
}

export interface Target {
  /** The weight most of the sets are asked for at. */
  kg: number | null;
  r: (number | null)[];
  /** The weight of each set asked for at another, by its place in `r`; null where it is `kg`. */
  k?: (number | null)[];
  why: string;
  /** Deload: how many of the sets to do. */
  n?: number;
  /** The last set goes on past its number, until no clean rep is left. */
  up?: boolean;
  /** The place of the first set asked for as one done tired, after a drop as the last time. */
  tail?: number;
  /** Projected from a target rather than from a logged week. */
  proj?: boolean;
}

/* ------------------------------------------------------------ helpers -- */

export const fmt = (n: number | null | undefined): string => (n == null ? '' : String(+(+n).toFixed(2)));
const fill = <T>(n: number, v: T): T[] => Array.from({ length: n }, () => v);
export const rirOf = (x: Exercise): number => x.rir ?? KINDS[x.k].rir;
/** Whether the body is lifted too, with weight hung on it or taken off it. */
const onBody = (x: Pick<Exercise, 'k'>): boolean => x.k === 'bx' || x.k === 'as';
/**
 * What an exercise done with the body alone is made heavier with once its reps are past the range, as its guide says it:
 * "plate at the chest". Null where nothing can be held, as on a wheel, and where it goes to failure and has no range.
 */
export function holds(x: Pick<Exercise, 'k' | 'lo' | 'mv'>): string | null {
  const m = MOVES[x.mv];
  if (!KINDS[x.k].bw || x.lo == null || !m) return null;
  const or = m.hold?.or?.map(([name]) => name).find((name) => /^(light )?(plate|dumbbell|ankle weight)/i.test(name));
  return or ? lower(or) : m.p[0] === 'abs' && /(leg|knee) raise|reverse crunch/i.test(m.name) ? 'dumbbell between the feet'
    : m.p[0] === 'tibialis' && /a wall$/.test(m.gear) ? 'dumbbell in each hand' : null;
}
/** Whether reps alone say it all: a hold in seconds, or the body with nothing held. */
const bare = (x: Pick<Exercise, 'k'>, kg: number | null | undefined): boolean => !!KINDS[x.k].sec || (!!KINDS[x.k].bw && !kg);
/** A weight in words: what is on the bar or the stack, what is added to the body, or how much the machine helps. */
export const kgText = (x: Pick<Exercise, 'k'>, kg: number): string =>
  x.k === 'as' ? (kg ? `${fmt(-kg)} kg of help` : 'no help') : x.k === 'bx' || x.k === 'bw' ? (kg ? `+${fmt(kg)} kg` : 'bodyweight') : `${fmt(kg)} kg`;
const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const unitOf = (x: Exercise): string => (KINDS[x.k].sec ? ' s' : x.k === 'st' ? ' steps' : '');
export const rng = (x: Exercise): string =>
  x.lo == null ? 'failure' : (x.lo === x.hi ? String(x.lo) : `${x.lo}–${x.hi}`) + unitOf(x);
const PROPER = /^(Arnold|Bayesian|Bulgarian|Copenhagen|Lu|Nordic|Pallof|Pendlay|Romanian|Russian|Smith|Spoto|Tate|Zercher|Zottman)\b/;
/** A name or a sentence as it goes on in another: "EZ-bar curl", "V-bar pushdown" and "Romanian deadlift" keep their capital. */
export const lower = (s: string): string => (/^.[a-z ]/.test(s) && !PROPER.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s);

export function session(ctx: Ctx, key: string): Session | null {
  const s = ctx.docs[key];
  return s && typeof s === 'object' ? (s as Session) : null;
}

const typed = (r: readonly (number | null)[]): number => r.filter((v) => v != null).length;

/** Whether an entry holds any work. A set added and still empty is nothing yet, and neither is a note alone. */
const worked = (L: Entry | null | undefined): boolean =>
  !!L && (L.kg != null || !!L.d || typed(L.r ?? []) > 0 || typed((L.dr ?? []).map((s) => s.r)) > 0);
/** Whether an entry holds anything, a note included. */
export const logged = (L: Entry | null | undefined): boolean => worked(L) || !!L?.n;

/** The exercise as logged that week, or null when nothing was typed. */
export function got(ctx: Ctx, c: number, x: Exercise, w: number): Entry | null {
  const L = session(ctx, sessionKey(c, w, x.day))?.x?.[x.id];
  return L && worked(L) ? L : null;
}

/**
 * The first exercise with sets logged that new lists for a day (changeDay)
 * would take off it, from this week on, and the week: its sets would go out of
 * sight with it. Null where none would.
 */
export function stranded(ctx: Ctx, c: number, w: number, d: number, made: Docs): { x: Exercise; w: number } | null {
  const weeks = Array.from({ length: blockStart(w) + 6 - w }, (_, i) => w + i);
  const had = weeks.flatMap((v) => dayList(v, d, c).filter((x) => got(ctx, c, x, v)).map((x) => ({ x, w: v })));
  applyEdits({ ...ctx.docs, ...made });
  const lost = had.find((e) => !dayList(e.w, d, c).some((y) => y.id === e.x.id)) ?? null;
  applyEdits(ctx.docs);
  return lost;
}

/** What is read of a set: its reps, the working weight, its own weight where it had one, and what followed it. */
type Sets = Pick<Entry, 'kg' | 'r' | 'k' | 'dr'>;
/** The place of the set a drop came after. */
const placeOf = (L: Sets, s: Drop): number => Math.min(s.i ?? Infinity, L.r.length - 1);
/** What followed set `i` with no rest. */
export const dropsAfter = (L: Sets, i: number): Drop[] => (L.dr ?? []).filter((s) => placeOf(L, s) === i);
/** Whether a set was done tired, after the drop of one before it. Its reps say nothing of the others, and no fresh set is held against it. */
export const tiredAt = (L: Pick<Sets, 'dr'>, i: number): boolean => !!L.dr?.some((s) => s.r && s.i != null && s.i < i);
/** A set's weight: its own, else the working weight. */
export const kgAt = (L: Sets, i: number): number | null => L.k?.[i] ?? L.kg;
/** A set lighter than the working weight is work done, so it counts in the weight lifted. It sets no record. */
export const lighter = (L: Sets, i: number): boolean => L.kg != null && kgAt(L, i)! < L.kg;

/** The weight most of these are; of two as common `like`, or else the later. Null where none is known. */
export function usual(kgs: readonly (number | null)[], like: number | null): number | null {
  const count = (w: number | null) => kgs.filter((v) => v === w).length + (w === like ? 0.5 : 0);
  return kgs.reduce((a, v) => (v != null && (a == null || count(v) >= count(a)) ? v : a), null);
}
/** The weight most of the first `n` sets were done at, whichever box it was typed in; the working weight where none was. */
const mainOf = (b: Sets, n: number): number | null => usual((b.r ?? []).slice(0, n).map((v, i) => (v ? kgAt(b, i) : null)), b.kg) ?? b.kg;

/** Sets done: the `n` planned, all of them where marked done as planned, and any the owner added after them. */
const setsDone = (L: Entry | null, n: number): number => {
  const r = L?.r ?? [];
  return L?.d ? n + typed(r.slice(n)) : typed(r);
};

/** Reps typed on a card, those of its drops and a tick for "as planned" among them: one more is a set done, as many as before a correction. */
export const setsTyped = (L: Entry | null | undefined): number => typed([...(L?.r ?? []), ...(L?.dr ?? []).map((s) => s.r)]) + (L?.d ? 1 : 0);

const MIN = 60_000;
/** Minutes a workout can last: less is the page being tried, more is a set typed in long after it. */
const LASTS = [10, 240] as const;
/** Whether a workout is going on. On a day marked complete, or over two hours after its last set, one typed was done before and is only typed now. */
export const going = ({ b, f }: Session, now: number): boolean => !f && b != null && now - b <= 120 * MIN;
/**
 * When a session's first set and its last were done, now that one more is
 * typed. In a workout that is over the times stay; but where nothing is there
 * yet that could be one, it starts here.
 */
export function clock(s: Session, now: number): Pick<Session, 'a' | 'b'> {
  const { a, b, f } = s;
  if (f) return { a, b };
  if (a != null && going(s, now)) return { a, b: now };
  return a != null && b != null && b - a >= LASTS[0] * MIN ? { a, b } : { a: now, b: now };
}
/** Minutes from a session's first set to its last; 0 where that cannot be one workout. */
export function lasted({ a, b }: Session): number {
  const min = a != null && b != null ? Math.round((b - a) / MIN) : 0;
  return min >= LASTS[0] && min <= LASTS[1] ? min : 0;
}

/* ------------------------------------------ what the log is good for -- */

/** The better of a movement's last two sessions before a day of the program, as an estimated max: one bad day takes nothing off. */
function lately(ctx: Ctx, mv: string, before: number): Point | null {
  const since = String((ctx.lifts as { u?: string }).u ?? '').slice(0, 10);
  const last = daily(ctx, history(ctx, mv).filter((p) => p.m > 0 && (p.t ?? '9') >= since && order(p.c, p.w, p.day) < before)).slice(-2);
  return last.length ? last.reduce((a, p) => (p.m >= a.m ? p : a)) : null;
}

/**
 * A movement and the lifts that go by the same number, each a known share of it, the nearest first: done with the same
 * thing, a barbell or a Smith machine, for the same muscle, and close to as heavy. One for a single joint says nothing of
 * a lift for several.
 */
function kin(mv: string): string[] {
  const m = MOVES[mv];
  if (!m.base) return [mv];
  const near = (y: string): number => {
    const o = MOVES[y];
    return (y === mv ? 9 : 0) + (o.tool === m.tool ? 2 : 0) + (o.p[0] === m.p[0] ? 1.5 : 0) + (o.base!.ratio === 1 ? 0.5 : 0) - 2 * Math.abs(Math.log(o.base!.ratio / m.base!.ratio));
  };
  return Object.keys(MOVES).filter((y) => MOVES[y].base?.lift === m.base!.lift && (m.iso || !MOVES[y].iso)).sort((a, b) => near(b) - near(a));
}

/**
 * What a movement is good for by the log since the owner last saved their numbers, as an estimated max: its own sessions, or
 * those of its nearest `kin`. `before` a day, for a start weight: a session must not move its own target.
 */
export function strength(ctx: Ctx, mv: string, before = Infinity): { e: number; by: Point } | null {
  for (const y of kin(mv)) {
    const by = lately(ctx, y, before);
    if (by) return { e: y === mv ? by.m : (by.m * MOVES[mv].base!.ratio) / MOVES[y].base!.ratio, by };
  }
  return null;
}

/**
 * What a weight hangs on, as far as its number goes: the machine by its name, as one says nothing of another, and whether
 * there is a cable in each hand or one for both.
 */
const rig = ({ tool, gear }: Move): string | boolean => (tool === 'machine' ? gear.replace(/\s*[,(].*/, '') : /^Cables/.test(gear));

/**
 * The most like it that was trained, for a movement with no number to go by: of what it stands in for on its day and its
 * alternatives, those done with the same thing, for the same muscle, in the same way, the one with most of its name. A light
 * raise is not like a shrug, though dumbbells do both.
 */
function twin(ctx: Ctx, x: Exercise, before: number): Point | null {
  const m = MOVES[x.mv];
  const like = (y: string): boolean => {
    const o = MOVES[y];
    return y !== x.mv && !!o && o.tool === m.tool && o.k === m.k && rig(o) === rig(m) && (o.p.includes(m.p[0]) || m.p.includes(o.p[0])) && !o.iso === !m.iso && (o.tool === 'dumbbell' || !o.each === !m.each) && estimates({ ...x, k: o.k }, 0);
  };
  const all = [EX[x.of ?? '']?.mv ?? '', ...swapsFor(x.mv)].filter(like).flatMap((y) => lately(ctx, y, before) ?? []);
  return all.reduce<Point | null>((a, p) => (!a || inName(x.mv, p.x.mv) > inName(x.mv, a.x.mv) ? p : a), null);
}

/** The max a start weight is worked out from, and in words where it comes from: a session in the log, `like` it only where it is a guess, or the owner's numbers. */
function startFrom(ctx: Ctx, x: Exercise, before: number): { e: number; src: string; by?: Point; like?: boolean } | null {
  const name = (p: Point): string => lower(MOVES[p.x.mv].name);
  if (!x.base) {
    // Alike is not the same: a tenth off, and the first set says the rest.
    const by = estimates(x, 0) && !onBody(x) ? twin(ctx, x, before) : null;
    return by && { e: by.m * 0.9, src: `A first guess from your ${name(by)}`, by, like: true };
  }
  const { lift, ratio, why } = x.base;
  const log = strength(ctx, x.mv, before);
  if (log) return { e: log.e, src: `Start weight from your ${name(log.by)}`, by: log.by };
  const e = ctx.lifts[lift]?.e;
  return e ? { e: e * ratio, src: `Start weight ${ratio === 1 ? '' : 'est. '}from your ${lower(LIFTS.find((l) => l.key === lift)!.name)}${why ? `, ${why}` : ''}` } : null;
}

/** The weights each movement done with this was logged at. */
function weightsOf(ctx: Ctx, tool: Tool): Map<string, Set<number>> {
  const at = new Map<string, Set<number>>();
  for (const { x, e } of trained(ctx)) {
    if (MOVES[x.mv].tool !== tool || onBody(x) || KINDS[x.k].bw) continue;
    const kgs = at.get(x.mv) ?? new Set<number>();
    for (const kg of [...(e.r ?? []).map((r, i) => (r ? kgAt(e, i) : null)), ...(e.dr ?? []).map((s) => (s.r ? s.kg : null))]) if (kg) kgs.add(kg);
    at.set(x.mv, kgs);
  }
  return at;
}

/**
 * The exercise with the weights its machine has (`pins`), where the log shows it has ones of its own: a stack marked in
 * pounds goes 32, 36, 41. All cables share theirs. A machine is taken for one once it was itself used at such a weight, as
 * others are loaded with plates. Between and past the weights seen, a stack goes on in steps as far apart as those are: in
 * fives of pounds, as nearly all of them do, where the rounding of the labels allows it.
 */
export function fit(ctx: Ctx, x: Exercise): Exercise {
  const tool = MOVES[x.mv]?.tool;
  // Light dumbbells go up a kilo at a time, unless the owner has used one in between: then the rack is in steps of two and a half.
  if (x.k === 'ds' && !x.pins && [...weightsOf(ctx, 'dumbbell').values()].some((kgs) => [...kgs].some((kg) => kg % 1))) return { ...x, pins: Array.from({ length: 24 }, (_, i) => 2.5 * (i + 1)) };
  if (x.pins || (tool !== 'cable' && tool !== 'machine') || (x.k !== 'mc' && x.k !== 'm5')) return x;
  const at = weightsOf(ctx, tool);
  const marked = (kgs?: Set<number>): boolean => [...(kgs ?? [])].some((kg) => kg % 2.5 !== 0);
  if (tool === 'machine' && !marked(at.get(x.mv))) return x;
  // Its own last: what its own label says of a pin is what the owner looks for.
  const seen = [...[...at.values()].filter(marked).flatMap((kgs) => [...kgs]), ...(at.get(x.mv) ?? [])];
  const kgs = [...new Set(seen)].sort((a, b) => a - b);
  const gaps = kgs.slice(1).map((kg, i) => kg - kgs[i]);
  const apart = gaps.filter((g) => g >= 2).sort((a, b) => a - b); // 36 and 37 are one pin, read twice
  if (apart.length < 2) return x;
  const usual = apart[apart.length >> 1];
  const n = gaps.reduce((a, g) => a + Math.round(g / usual), 0);
  const far = (kgs.at(-1)! - kgs[0]) / n;
  const fives = (kg: number): number => 2.268 * Math.round(kg / 2.268);
  const lb = Math.abs(far - fives(far)) <= 1 / n;
  const step = lb ? fives(far) : far;
  const place = (kg: number): number => Math.round((kg - kgs[0]) / step);
  const label = new Map(seen.map((kg) => [place(kg), kg]));
  const mid = kgs.reduce((a, kg) => a + kg - place(kg) * step, 0) / kgs.length;
  const from = lb ? fives(mid) : mid;
  const low = -Math.floor((from - step / 2) / step);
  return { ...x, pins: Array.from({ length: place(kgs.at(-1)!) - low + 25 }, (_, i) => label.get(i + low) ?? Math.round(from + (i + low) * step)) };
}

/* --------------------------------------------- what the log teaches -- */

/**
 * What the log says of the owner, in two numbers: the constant of the rep formula, and the reps an exercise loses straight
 * after another for the same muscle. By the books they are 30, where a tenth more weight takes four of ten reps, and two.
 */
export interface Taught {
  R: number;
  cost: number;
  /** How much of that second number is the log's and not the books', from 0 to 1. */
  sure: number;
  /** How many sets they are learned from. */
  n: number;
}
const BOOK: Taught = { R: 30, cost: 2, sure: 0, n: 0 };

/** How often its movement was done on its day before it: once for the second of two goes at it. */
const goOf = (c: number, w: number, x: Exercise): number => {
  const list = dayList(w, x.day, c);
  return list.slice(0, Math.max(0, list.findIndex((y) => y.id === x.id))).filter((y) => y.mv === x.mv).length;
};

/**
 * The last of these sessions of a movement before an exercise's own. Where it was done twice that day, the same one of the two,
 * by its id or else by its turn: a second go finds the muscle tired, and is no measure for a first one.
 */
export function lastTime<T extends Done>(all: readonly T[], x: Exercise, c: number, w: number): T | undefined {
  const was = all.findLast((p) => order(p.c, p.w, p.day) < order(c, w, x.day));
  const that = was ? all.filter((p) => p.c === was.c && p.w === was.w && p.day === was.day) : [];
  return that.find((p) => p.x.id === x.id) ?? that[goOf(c, w, x)] ?? was;
}

/** How tired an exercise finds its main muscle: 1 straight after another for it in a superset, a half after one it only helps in or in a second go at the same that day, else 0. */
function tired(c: number, w: number, x: Exercise): number {
  const row = grouped(dayList(w, x.day, c)).find((g) => g.some((y) => y.id === x.id)) ?? [];
  const main = MOVES[x.mv].p[0];
  const before = row.slice(0, row.findIndex((y) => y.id === x.id)).map((y) => MOVES[y.mv]);
  return Math.max(goOf(c, w, x) ? 0.5 : 0, ...before.map((m) => (m.p.includes(main) ? 1 : m.s?.includes(main) ? 0.5 : 0)));
}

/**
 * The two numbers as they stood after each exercise logged, in order. Every set is held against the one before it that day and
 * against those of the last time: what its reps came to, at the weight it was. A straight line goes through all of them, by
 * least squares. It starts from the books, as if they had been seen already (30 give or take 15, and 2 give or take 1), so
 * that a few sets alone do not decide it.
 */
function learn(ctx: Ctx): (Taught & { at: number })[] {
  type Seen = { r: number; kg: number; after: number };
  const past = new Map<string, (Done & { sets: Seen[] })[]>();
  let [rr, rc, cc, ry, cy, n] = [1 / 15 ** 2, 0, 1, BOOK.R / 15 ** 2, BOOK.cost, 0];
  const see = (from: Seen[], to: Seen, share: number): void => {
    const mean = (of: (s: Seen) => number): number => from.reduce((a, s) => a + of(s), 0) / from.length;
    const [x, y, z] = [mean((s) => s.kg / to.kg) - 1, to.r - mean((s) => (s.r * s.kg) / to.kg), mean((s) => s.after) - to.after];
    const v = share / 6; // taken as known: a set goes some two and a half reps its own way
    rr += v * x * x; rc += v * x * z; cc += v * z * z; ry += v * x * y; cy += v * z * y;
  };
  return trained(ctx).map((p) => {
    const body = onBody(p.x) ? bodyweightAt(ctx, p.t) : 0;
    if (phaseOf(p.w) !== 'deload' && estimates(p.x, body)) {
      const after = tired(p.c, p.w, p.x);
      const sets = (p.e.r ?? []).flatMap((r, i) => { const kg = (kgAt(p.e, i) ?? NaN) + body; return r && kg > 0 && !tiredAt(p.e, i) ? [{ r, kg, after }] : []; });
      const all = past.get(p.x.mv) ?? [];
      const was = lastTime(all, p.x, p.c, p.w)?.sets;
      sets.forEach((s, i) => {
        if (i) see([sets[i - 1]], s, 1);
        if (was) see(was, s, 1 / sets.length);
        if (i || was) n++;
      });
      if (sets.length) past.set(p.x.mv, [...all, { ...p, sets }]);
    }
    const all = rr * cc - rc * rc;
    const [R, cost] = [(ry * cc - cy * rc) / all, (rr * cy - rc * ry) / all];
    return { at: order(p.c, p.w, p.day), n, R: Math.min(45, Math.max(5, R)), cost: Math.min(4, Math.max(0, cost)), sure: 1 - rr / all };
  });
}

let looked: Ctx | null = null;
let read: unknown[] = [];
let lessons: ReturnType<typeof learn> = [];
/**
 * What the log has taught before a day of the program, or up to now: no target may know the sets it is asked of. The log is
 * read again only once something in it is new, and looked through for that once a `ctx`: the page makes one for every view.
 */
export function taught(ctx: Ctx, before = Infinity): Taught {
  if (ctx !== looked) {
    const docs = Object.values(ctx.docs);
    if (docs.length !== read.length || docs.some((d, i) => d !== read[i])) [read, lessons] = [docs, learn(ctx)];
    looked = ctx;
  }
  return lessons.findLast((o) => o.at < before) ?? BOOK;
}
/** The reps a tenth more weight takes from a set of ten: the owner's, and those of the books. */
export const tenth = (me: Taught): [own: number, usual: number] => [me, BOOK].map(({ R }) => (R + 10) * (1 - 1 / 1.1)) as [number, number];

/**
 * How far the reps asked were from those done, a set, over the last workouts (`off`). Each of them is asked again by today's
 * rules from what was logged before that day, so that is what is put to the test. And how far apart two sets in a row at one
 * weight are themselves (`apart`), as no target can be much closer than that. Null while there is little to go by.
 */
export function offBy(ctx: Ctx, workouts = 5): { off: number; apart: number } | null {
  const all = full(ctx);
  const off = [...new Set(all.map((p) => order(p.c, p.w, p.day)))].slice(-workouts).flatMap((day) => {
    const then: Ctx = { ...ctx, docs: Object.fromEntries(Object.entries(ctx.docs).filter(([key]) => !(orderOf(key) >= day))) };
    return all.filter((p) => order(p.c, p.w, p.day) === day).flatMap(({ x: ex, e, c, w }) => {
      const [x, t] = [fit(then, ex), targetFor(then, ex, c, w)];
      return t.kg == null ? [] : (e.r ?? []).flatMap((r, i) => {
        const as = r && !tiredAt(e, i) && repsAt(then, x, t, { kg: e.kg, k: e.k, r: e.r.slice(0, i) }, i);
        return as ? [Math.abs(as - r)] : [];
      });
    });
  });
  const apart = all.flatMap(({ e }) => (e.r ?? []).flatMap((r, i) => (r && e.r[i - 1] && !tiredAt(e, i) && kgAt(e, i) === kgAt(e, i - 1) ? [Math.abs(r - e.r[i - 1]!)] : [])));
  const mean = (a: number[]): number => a.reduce((n, v) => n + v, 0) / a.length;
  return off.length < 10 || apart.length < 10 ? null : { off: mean(off), apart: mean(apart) };
}

/* ------------------------------------------------------------ targets -- */

/** The weeks trained in full: the intro and the deload are easier on purpose. */
const hard = (w: number): boolean => !['intro', 'deload'].includes(phaseOf(w));

/** Reps in hand at a start weight: the exercise's own, and never none, as it is only an estimate. */
const spare = (x: Exercise): number => Math.max(1, rirOf(x));
/** The same in words. Many short sets are light for a reason. */
const short = (x: Exercise): string => spare(x) > 4 ? 'light on purpose' : `${spare(x)} ${spare(x) === 1 ? 'rep' : 'reps'} short of failure`;
/** A weight the exercise can be done at: the plate or the pin under this one, or the nearest. */
const load = (x: Exercise, kg: number, near = false): number => {
  const { rnd } = KINDS[x.k];
  if (!x.pins) return (near ? Math.round(kg / rnd) : Math.floor(kg / rnd + 1e-9)) * rnd;
  const under = x.pins.findLast((p) => p <= kg + 0.5) ?? x.pins[0];
  const over = x.pins.find((p) => p > under) ?? under;
  return near && over - kg < kg - under ? over : under;
};
/** The next weight up from this one. */
const heavier = (x: Exercise, kg: number): number => x.pins?.find((p) => p > kg + 1) ?? within(x, +(kg + KINDS[x.k].inc).toFixed(2));
/** The weight for the bottom of the range with those reps in hand, less what the body weighs where it is lifted too. */
const startKg = (x: Exercise, e: number, body = 0, near = false): number => within(x, load(x, e / (1 + (x.lo! + spare(x)) / 30) - body, near));
/** The reps that leave as many in hand at a weight rounded to what there is, which can be far lighter on a stack. */
const startReps = (x: Exercise, e: number, kg: number, body = 0): number =>
  Math.max(x.lo!, Math.min(x.hi!, goodFor(e, kg + body) - spare(x)));
/** The exercise as its own sets show it: those were as tired as the next ones will be, so two reps in hand are the most it takes. */
const shown = (x: Exercise): Exercise => ({ ...x, rir: Math.min(spare(x), 2) });
/**
 * The fewest reps a weight is still right with: one short of the range, or six where that starts higher. Sets of six build as
 * much muscle as sets of twenty when they are as hard, so a weight the owner chose above the range is theirs to keep.
 */
const least = (x: Exercise): number => Math.min(x.lo! - 1, 6);
/** The reps to ask for where a set is worth `as`: in the range, its bottom for one short of that, and no fewer than `min` where it is further off. */
const ask = (x: Exercise, as: number, min = least(x)): number => Math.min(x.hi!, Math.max(as === x.lo! - 1 ? x.lo! : min, as));
/** The bottom of the range for an owner who trains under it: eight reps, where the card's own starts higher. */
const lowered = (x: Exercise): Exercise => ({ ...x, lo: Math.min(x.lo!, 8) });
/** No weight is under nothing, and no help is a weight. */
const within = (x: Exercise, kg: number): number => (x.k === 'as' ? Math.min(0, kg) : Math.max(0, kg)) || 0;

/**
 * Whether the last set goes on past its number: where the card takes it to
 * failure or beyond, or to all the clean reps there are. A note that names the
 * limit week means that week alone, and a deload never does.
 */
const allOut = (x: Exercise, w: number): boolean =>
  /last set/i.test(x.t) && phaseOf(w) !== 'deload' && (phaseOf(w) === 'limit' || !/limit week/i.test(x.t));

/** What a set comes to, to tell its reps at one weight from those at another: a max by the rep formula, `R` being its constant (`taught`). */
const maxOf = (kg: number, reps: number, R: number): number => kg * (1 + reps / R);
/** How many reps a max is good for at a weight, by the same formula. */
const repsOf = (max: number, kg: number, R = BOOK.R): number => R * (max / kg - 1);
/** The most the sets of a session come to, `body` being what is lifted with the weight. */
const bestOf = (L: Sets, body: number, R: number): number =>
  Math.max(0, ...(L.r ?? []).map((v, i) => (v && kgAt(L, i) != null ? maxOf(kgAt(L, i)! + body, v, R) : 0)));
/** The same as reps to ask for: most of one is one, and half of one is none. */
const goodFor = (max: number, kg: number, R = BOOK.R): number => Math.floor(repsOf(max, kg, R) + 0.25);
/** Whether weights can be told apart by an estimated max: not for holds, steps and bare bodyweight, nor where the body lifted was never weighed. */
const estimates = (x: Exercise, body: number | null): body is number => body != null && x.lo != null && !KINDS[x.k].bw && !KINDS[x.k].sec && x.k !== 'st';

/**
 * The place in the target that set `i` goes by: its own. One added past the plan goes by the last planned one, and one planned
 * for after a drop, where that is left out today, by the one before it.
 */
export const goesBy = (x: Exercise, t: Target, L: Pick<Sets, 'r' | 'dr'>, i: number): number =>
  Math.min(i, (t.n ?? x.s) - 1, t.tail && L.r[t.tail - 1] && !tiredAt(L, i) ? t.tail - 1 : Infinity);

/**
 * The reps the plan asks of set `i` at the weight it is at, `L` being the card
 * as it stands. At the target's weight they are the target's. At one of its
 * own, what makes it worth as much as that, or as the best set before it, by
 * what the log says a rep is worth: fewer at a heavier weight, more at a
 * lighter one, as far as the range goes. Where the target has no weight, the
 * sets before it say what this one can do.
 */
export function plannedAt(ctx: Ctx, x: Exercise, t: Target, L: Sets, i: number): number | null {
  const j = goesBy(x, t, L, i);
  const r = t.r[j];
  const to = t.k?.[j] ?? t.kg;
  const kg = kgAt(L, i);
  if (r == null || kg == null || kg === to) return r;
  const body = onBody(x) ? bodyweightAt(ctx, undefined) : 0;
  const before = L.r.slice(0, i).flatMap((v, n) => (v ? [{ kg: kgAt(L, n)!, r: v }] : []));
  if (!estimates(x, body)) return to != null && kg > to ? x.lo : r;
  const { R } = taught(ctx);
  const max = Math.max(0, ...(to == null ? [] : [maxOf(to + body, r, R)]), ...before.map((b) => maxOf(b.kg + body, b.r, R)));
  if (!max) return r;
  const as = Math.max(1, Math.min(x.hi!, Math.ceil(repsOf(max, kg + body, R) - 1e-9)));
  return to == null ? as : kg > to ? Math.min(r, as) : Math.max(r, as);
}

/**
 * The reps asked of set `i` now: the plan's, as the last set before it at that
 * weight went. One that went past its number shows that this one can, up to the
 * top of the range, unless a drop came between; after one that fell short, no
 * more than it did.
 */
export function repsAt(ctx: Ctx, x: Exercise, t: Target, L: Sets, i: number): number | null {
  const r = plannedAt(ctx, x, t, L, i);
  const j = L.r.slice(0, i).findLastIndex((v, n) => v && kgAt(L, n) === kgAt(L, i));
  const was = j < 0 || t.n ? null : plannedAt(ctx, x, t, L, j);
  if (r == null || was == null) return r;
  const did = L.r[j]!;
  return did < was || tiredAt(L, i) ? Math.min(r, did) : Math.min(Math.max(r, x.hi ?? Infinity), r + did - was);
}

/** A set to do: which of how many, its weight and reps, and what was done at it the last time. */
export interface NextSet {
  x: Exercise;
  i: number;
  n: number;
  kg: number | null;
  r: number | null;
  /** It goes on past its number, until no clean rep is left. */
  up: boolean;
  was: { kg: number | null; r: number } | null;
}

/** The set of an exercise to do now, null once all it asks for are done. */
export function nextSet(ctx: Ctx, ex: Exercise, c: number, w: number): NextSet | null {
  const L = got(ctx, c, ex, w);
  const n = setsIn(ex, w, L);
  const i = Array.from({ length: n }, (_, j) => L?.r?.[j] ?? null).indexOf(null);
  if (L?.d || i < 0) return null;
  const x = fit(ctx, ex);
  const t = targetFor(ctx, ex, c, w);
  const kg = L?.kg ?? t.kg;
  // The card as it stands: a set still to do is at its own weight, else at the one asked of it.
  const typed = { r: L?.r ?? [], dr: L?.dr };
  const now: Sets = { kg, ...typed, k: Array.from({ length: n }, (_, j) => L?.k?.[j] ?? (L?.r?.[j] == null && kg === t.kg ? t.k?.[goesBy(x, t, typed, j)] ?? null : null)) };
  const last = previous(ctx, ex, c, w)?.e;
  return {
    x, i, n, kg: kgAt(now, i), r: repsAt(ctx, x, t, now, i), up: !!t.up && i === n - 1,
    was: last?.r?.[i] ? { kg: kgAt(last, i), r: last.r[i]! } : null,
  };
}

/**
 * What to do now in a session, in the order it is trained: the sets of a superset
 * in turn, and after the exercise named the ones that follow, then any left out
 * before it. Null once every set is in.
 */
export function upNow(ctx: Ctx, c: number, w: number, d: number, after?: string): NextSet | null {
  const list = dayList(w, d, c);
  const groups = phaseOf(w) === 'deload' ? list.map((x) => [x]) : grouped(list);
  const at = Math.max(0, groups.findIndex((g) => g.some((x) => x.id === after)));
  for (const g of [...groups.slice(at), ...groups.slice(0, at)]) {
    const open = g.flatMap((x) => nextSet(ctx, x, c, w) ?? []);
    if (open.length) return open.reduce((a, s) => (s.i < a.i ? s : a));
  }
  return null;
}

/** The exercise of a session worked on last, by its place in the day. */
export const lastDone = (ctx: Ctx, c: number, w: number, d: number): string | undefined =>
  dayList(w, d, c).filter((x) => got(ctx, c, x, w)).at(-1)?.id;

/** A set to do in words: "Set 3 of 4: 40 kg × 8+". */
export function setText(s: NextSet): string {
  const kg = s.kg == null || bare(s.x, s.kg) ? '' : kgText(s.x, s.kg);
  const r = s.r == null ? (KINDS[s.x.k].bw ? 'all you can' : '') : `${s.r}${s.up ? '+' : ''}${unitOf(s.x)}`;
  return `Set ${s.i + 1} of ${s.n}: ${[kg, r].filter(Boolean).join(' × ') || 'your weight'}`;
}
/** What was done at it the last time: the reps, and the weight where that was another. */
export const wasText = (s: NextSet): string =>
  !s.was ? '' : `last time ${s.was.kg == null || s.was.kg === s.kg || bare(s.x, s.was.kg) ? '' : `${kgText(s.x, s.was.kg)} × `}${s.was.r}${unitOf(s.x)}`;

/**
 * The weight for the sets still to come, after one that left its range: what
 * that set's estimated max gives for the bottom of it. Heavier after one past
 * the top, unless a drop has followed it; lighter after one far under it
 * (`least`), where the others would by the same measure end there too. Null
 * where the weight is right, or where nobody can say.
 */
export function fromHere(ctx: Ctx, x: Exercise, L: Sets): number | null {
  const i = L.r.findLastIndex((v) => v != null);
  const body = onBody(x) ? bodyweightAt(ctx, undefined) : 0;
  const at = i < 0 ? null : kgAt(L, i);
  if (at == null || !estimates(x, body)) return null;
  const now = L.kg ?? at;
  const { R } = taught(ctx);
  const max = e1rm(at + body, L.r[i]!);
  if (L.r[i]! > x.hi!) {
    const kg = startKg(shown(x), max, body);
    return kg > Math.max(at, now) && !dropsAfter(L, i).some((s) => s.r) ? kg : null;
  }
  if (Math.max(L.r[i]!, goodFor(maxOf(at + body, L.r[i]!, R), now + body, R)) >= least(x)) return null;
  const kg = startKg(shown(lowered(x)), max, body, true);
  return kg < now && (kg || onBody(x)) ? kg : null;
}

/** The reps it takes or gives back where an exercise finds its muscle more or less tired than the last time, and in words. */
function place({ cost }: Taught, now: number, then: number): { n: number; say: string } {
  const n = Math.round(cost * (now - then));
  const by = `${Math.abs(n)} ${Math.abs(n) === 1 ? 'rep' : 'reps'}`;
  return { n, say: !n ? '' : n > 0 ? `; ${by} fewer, as the muscle is more tired here than the last time` : `; ${by} more, as the muscle is fresher here than the last time` };
}
/** Sets as they would have gone with `n` reps less in them. */
const minus = <T extends Sets>(L: T, n: number): T => (n ? { ...L, r: L.r.map((v) => v && Math.max(1, v - n)) } : L);

/** The target of the first week an exercise is on its day, `w0`. */
function first(ctx: Ctx, x: Exercise, c: number, w0: number): Target {
  const k = KINDS[x.k];
  const me = taught(ctx, order(c, w0, x.day));
  const now = tired(c, w0, x);
  // In a superset the card keeps reps in hand for what the exercise before it takes: here that is what the log says it does.
  const alone = now ? { ...x, rir: 1 } : x;
  const held = (n: number): Exercise => ({ ...alone, rir: spare(alone) + Math.max(0, n) });
  // Trained before, in this cycle or another: its last full week is what there is to beat.
  const was = lastTime(full(ctx, x.mv).filter((p) => order(p.c, p.w, 0) < order(c, w0, 0)), x, c, w0);
  const when = was && (was.c === c ? `week ${was.w}` : `cycle ${was.c}`);
  const body = onBody(x) ? bodyweightAt(ctx, was?.t) : 0;
  const less = was && !k.sec ? place(me, now, tired(was.c, was.w, was.x)) : { n: 0, say: '' };
  if (was && (k.bw || k.sec || (was.x.lo === x.lo && was.x.hi === x.hi))) {
    const s = next(x, minus(was.e, less.n), body, me.R);
    return { ...s, why: `${(s.kg ?? 0) < (mainOf(was.e, x.s) ?? 0) ? 'After' : 'Beat'} ${when}: ${lower(s.why)}${less.say}` };
  }
  if (was?.e.kg != null) {
    // In another rep range: the weight its estimated max gives for this one.
    if (x.k === 'st' || body == null || !(was.e.kg + body)) return { kg: was.e.kg, r: fill(x.s, x.lo), why: `The weight of ${when}` };
    // The weight by the books, which is the smaller step down; the reps at it by the owner's own sets.
    const kg = startKg(held(less.n), was.m || e1rm(was.e.kg + body, was.x.lo!), body);
    const best = bestOf(was.e, body, me.R) || maxOf(was.e.kg + body, was.x.lo!, me.R);
    const r = ask(x, goodFor(best, kg + body, me.R) - spare(alone) - less.n);
    return { kg, r: fill(x.s, r), why: `Worked out from ${when} for ${r} reps, ${short(alone)}${less.say}` };
  }
  if (k.bw) return { kg: holds(x) ? 0 : null, r: fill(x.s, x.lo), why: x.lo ? `At least ${x.lo} clean reps a set, and as many more as you can` : 'As many clean reps as you can' };
  if (k.sec) return { kg: null, r: fill(x.s, x.lo), why: `Hold ${x.lo} seconds` };
  if (x.k === 'bx') return { kg: 0, r: fill(x.s, x.lo), why: `Bodyweight first: add weight once every set reaches ${x.hi}` };
  /** The reps to be good for with the muscle fresh, at a weight nobody knows yet. */
  const fresh = x.lo! + spare(held(place(me, now, 0).n));
  if (x.k === 'as') return { kg: null, r: fill(x.s, x.lo), why: `Set the help so that you could do ${fresh}, do ${x.lo}, then log it` };
  const from = startFrom(ctx, x, order(c, w0, x.day));
  if (from) {
    const { n } = place(me, now, from.by ? tired(from.by.c, from.by.w, from.by.x) : 0);
    const kg = startKg(held(n), from.e, 0, from.like);
    const r = from.like ? ask(x, goodFor(0.9 * bestOf(from.by!.e, 0, me.R), kg, me.R) - spare(alone) - n) : x.pins ? startReps(held(n), from.e, kg) : x.lo;
    if (kg) return { kg, r: fill(x.s, r), why: `${from.src}, ${short(alone)}${n > 0 ? ', and lighter, as the muscle is tired by then' : ''}` };
  }
  // One number, as in 20 steps: that is the weight's whole job. Many short sets have one too, but start far from failure, and say so.
  const fixed = x.lo === x.hi && x.rir == null;
  const why = fixed ? `Find a weight you can finish ${x.lo}${unitOf(x)} with`
    : x.s === 1 && allOut(x, w0) ? `Find a weight for ${x.lo}–${x.hi} reps, do all you can`
    : `Find a weight you could do ${fresh} times, do ${x.lo}`;
  return { kg: null, r: fill(x.s, x.lo), why: `${why}, then log it` };
}

/**
 * What to do after a session. Every set goes on from the weight it was done
 * at, those at one weight together (`level`), and two things are read across
 * them. A heavier set that was too heavy for the range counts for the reps it
 * was worth at the weight of the others, unless that is well past the range,
 * and a lighter one that has caught up goes on with them. And what a set can
 * take, the fresher ones before it can too: a weight found on the last set is
 * where the next session starts. `body` is what the body weighs where it is
 * lifted too, null where nobody knows, and `R` what the log says a rep is worth.
 */
export function next(x: Exercise, b: Sets & { proj?: boolean }, body: number | null = 0, R = BOOK.R): Target {
  if (b.kg == null && holds(x)) b = { ...b, kg: 0 };
  // No rep at a weight of its own says nothing of that weight, nor of the others'.
  const sets: Did[] = (b.r ?? []).map((v, i) => ({ r: v || b.k?.[i] == null ? v : null, kg: kgAt(b, i), tired: tiredAt(b, i) }));
  // Of more sets than were planned, the light ones before the working weight were a warm-up, and one too heavy for the range before others in it was a try.
  const tried = (s: { r: number | null }): boolean => x.lo != null && !!s.r && s.r < x.lo - 1 && sets.some((o) => o.r && o.r >= x.lo! && o.r <= x.hi!);
  while (sets.length > x.s && sets[0].r && (sets[0].kg! < Math.max(...sets.map((s) => (s.r && s.kg) || 0)) || tried(sets[0]))) sets.shift();
  // The sets before a drop decide. Those done tired after it go on from what they did, as an exercise of their own: they may well be as tired again.
  const n = sets.findIndex((s, i) => i > 0 && s.tired);
  const then = n < 0 ? [] : sets.slice(n, x.s).filter((s) => s.r);
  if (!then.length) return onward(x, b, n < 0 || n >= x.s ? sets : sets.slice(0, n), body, R);
  const [t, u] = [onward({ ...x, s: n }, b, sets, body, R), onward({ ...x, s: x.s - n }, { ...b, kg: then[0].kg }, then, body, R)];
  const kgs = [t, u].flatMap((s) => s.r.map((_, i) => kgAt(s, i)));
  const [kg, r] = [kgs[n - 1], t.r[n - 1] ?? Infinity];
  const say = u.say ?? lower(u.why);
  return {
    ...settled(kgs, kg), tail: n,
    r: [...t.r, ...u.r.map((v, i) => (v != null && kgs[n + i] === kg ? Math.min(v, r) : v))],
    why: say === (t.say ?? lower(t.why)) || kgs.slice(n).every((v) => v === kg) ? t.why : `Before your drop: ${lower(t.why)}; after it: ${say}`,
  };
}

/** A set as the rule reads it: its reps, its weight, and whether it was done tired (`tiredAt`). */
interface Did {
  r: number | null;
  kg: number | null;
  tired: boolean;
}
/** The weight most of the sets are asked for at, and that of each of the others. */
const settled = (kgs: (number | null)[], like: number | null): Pick<Target, 'kg' | 'k'> => {
  const kg = usual(kgs, like);
  return { kg, ...(kgs.some((v) => v !== kg) ? { k: kgs.map((v) => (v === kg ? null : v)) } : {}) };
};

/** The same for sets done one like the other, with no drop between them that anyone need know of. */
function onward(x: Exercise, b: Sets & { proj?: boolean }, all: readonly Did[], body: number | null, R: number): Target & { say?: string } {
  const sets = all.map((s) => ({ ...s }));
  const most = mainOf({ kg: b.kg, r: sets.map((s) => s.r), k: sets.map((s) => s.kg) }, x.s);
  // One added after them never counts against them. It shows what they can do, at their weight or at a heavier one.
  for (const e of sets.splice(x.s)) {
    if (!e.r) continue;
    if (e.kg! > most!) sets.push(e);
    else for (const s of sets) if (s.kg === e.kg && s.r != null) s.r = Math.max(s.r, e.r);
  }
  const r = sets.map((s) => s.r);
  // A set not done was meant for the weight box, unless the others had to go lighter than that.
  const at = Array.from({ length: Math.max(x.s, r.length) }, (_, i) => (r[i] == null ? Math.min(b.kg ?? most!, most!) : (sets[i].kg ?? most!)));
  if (most == null || at.every((w) => w === most)) {
    const t = level(x, { ...b, kg: most, r }, body, 0, R);
    return t.k ? { ...t, ...settled(t.r.map((_, i) => kgAt(t, i)), most) } : t;
  }
  const sized = estimates(x, body);
  const max = (i: number): number => (sized && r[i] ? maxOf(at[i] + body, r[i]!, R) : 0);
  /** The reps set `i` was worth at a weight. */
  const worth = (i: number, w: number): number => goodFor(max(i), w + (body ?? 0), R);
  /** The places of the sets at each weight, and what those are asked for next: heavier sets after them may show that they can take a step. */
  const by = new Map([...new Set(at)].map((w) => {
    const own = at.flatMap((v, i) => (v === w ? [i] : []));
    const later = at.map((v, i) => (v > w && i > own.at(-1)! ? max(i) : 0));
    return [w, { own, ...level({ ...x, s: own.length }, { kg: w, r: own.filter((i) => i < r.length).map((i) => r[i]) }, body, Math.max(...later), R) }];
  }));
  const to = (w: number): number => by.get(w)!.kg!;
  /** The best set at a weight. */
  const top = (w: number): number => by.get(w)!.own.reduce((a, i) => ((r[i] ?? 0) > (r[a] ?? 0) ? i : a));
  /** Whether a weight is one to go on from: its best set had reps enough (`least`). */
  const right = (w: number): boolean => !sized || r[top(w)] == null || r[top(w)]! >= least(x);
  // Where most were too heavy, the heaviest of the others that is right leads them.
  const main = right(most) ? most : [...by.keys()].filter((w) => w < most && right(w)).reduce((a, w) => (a == null || w > a ? w : a), null as number | null) ?? most;
  // The weight those at each go on from: their own, or the next one down that was right. For a rep past the top of the range there none is changed.
  const goOn = new Map([[main, main]]);
  let under = main;
  for (const w of [...by.keys()].sort((a, b) => a - b)) {
    if (w > main && (right(w) ? to(w) >= to(under) : to(w) > to(under) && to(w) < w && worth(top(w), to(under)) > x.hi! + 1)) under = w;
    goOn.set(w, w >= main ? under : to(w) < to(main) ? w : main);
  }
  let from = at.map((w) => goOn.get(w)!);
  const well = (w: number): boolean => !sized || r[top(w)] == null || r[top(w)]! >= lowered(x).lo!;
  // What a later set can take, the ones before it can too: also where their own step would only bring them there.
  for (let i = from.length - 2; i >= 0; i--) if ((to(from[i + 1]) - to(from[i]) || from[i + 1] - from[i]) > 0 && well(from[i + 1])) from[i] = from[i + 1];
  // Three weights are the owner's own plan while each was right. Once one had to be worked out again, two will do: the top one, and one lighter for the rest.
  const [high, low] = [Math.max(...from.map(to)), from.reduce((a, w) => (to(w) < to(a) ? w : a))];
  if (new Set(from.map(to)).size > 2 && at.some((w) => to(w) < w)) from = from.map((w) => (to(w) === high ? w : low));
  const kgs: number[] = [];
  const out: (number | null)[] = [];
  for (const [i, w] of from.slice(0, x.s).entries()) {
    const g = by.get(w)!;
    // Its own place among the sets at that weight, or for one that comes over that of the set after it there.
    const j = Math.min(g.own.length - 1, g.own.filter((n) => n < i).length);
    const kg = kgAt(g, j)!;
    // One that comes over is asked for what it was worth there, and a rep more where that weight is not new, but no less than the
    // one after it. Coming up to a weight that is new to both, it is asked for the same.
    const as = w === at[i] || r[i] == null || (kg !== w && kg > at[i] && g.own[j] > i) ? g.r[j] : Math.max(g.own[j] > i ? g.r[j]! : 1, Math.min(x.hi!, worth(i, kg) + (kg === w || kg === at[i] ? 1 : 0)));
    // And never more than the one before it at that weight, which is fresher.
    out.push(as != null && i && kgs[i - 1] === kg ? Math.min(out[i - 1] ?? as, as) : as);
    kgs.push(kg);
  }
  // Why, in a few words: what the sets at each weight lead to, and what the one too heavy to go on from was worth at the weight of the others.
  const goes = [...new Set(from)].filter((w) => by.get(w)!.own.some((i) => r[i] != null));
  const say = new Set(goes.map((w) => by.get(w)!.say));
  // Sets that were still on the way to a weight start at it now.
  const late = kgs.findIndex((w, i) => r[i] && at[i] < w && by.has(w) && to(w) === w);
  const why = late >= 0 ? `Start at ${kgText(x, kgs[late])}, the weight you came to last time; ${by.get(kgs[late])!.say}` : goes.length < 2 ? by.get(goes[0] ?? main)!.why : say.size < 2 ? `Every set at its own weight, ${[...say][0]}` : goes.map((w) => `${kgText(x, w)}: ${by.get(w)!.say}`).join('; ');
  const over = Math.max(...at.filter((w) => !from.includes(w) && to(w) < w));
  const i = over > -Infinity ? top(over) : -1;
  return {
    ...settled(kgs, to(main)), r: out,
    why: i < 0 ? why : `${why}; ${kgText(x, over)} × ${r[i]} counts as ${worth(i, to(from[i]))} reps at ${kgText(x, to(from[i]))}`,
  };
}

/** The most reps past the top of a range that a step too large for the weight waits for. */
const PAST = 5;

/**
 * The double progression of the sets done at one weight: more of it as soon as every set would still be in the range, and
 * one more rep a set until then. `can` is the most a heavier set after them showed, as an estimated max; `say` is the reason
 * in a few words, for a card that has one for each of two weights.
 */
function level(x: Exercise, b: Pick<Entry, 'kg' | 'r'> & { proj?: boolean }, body: number | null, can = 0, R = BOOK.R): Target & { say?: string } {
  const k = KINDS[x.k];
  const n = x.s;
  // Sets the owner took off that day were not asked for: the others decide.
  const asked = Math.min(n, b.r?.length || n);
  const r = Array.from({ length: n }, (_, i) => b.r?.[i] ?? null);
  const hit = r.filter((v): v is number => v != null);
  /** What each set can do: as much as it did, and as much as any after it, which was more tired. */
  const able = r.map((_, i) => r.slice(i).reduce((a, v) => (v != null && (a == null || v > a) ? v : a), null));
  const helped = x.k === 'as';
  const same = helped ? 'Same help' : 'Same weight';
  if (k.bw) {
    const held = holds(x);
    // Past the range more reps build endurance, so a weight is held from there on, and the reps start again at its bottom.
    if (held && hit.length === asked && hit.every((v) => v >= x.hi!)) {
      const by = b.kg ? `add ${fmt(k.inc)} kg` : `hold ${fmt(k.inc)} kg (${held})`;
      return { kg: heavier(x, b.kg ?? 0), r: fill(n, x.lo), why: `Every set hit ${x.hi}: ${by}, back to ${x.lo}`, say: by };
    }
    return {
      kg: held ? b.kg : null,
      r: able.map((v) => (v == null ? (hit.length ? Math.max(...hit) : null) : held && v >= x.hi! ? v : v + 1)),
      why: '1 more rep a set than the last time',
    };
  }
  if (k.sec) {
    const top = hit.length === asked && hit.every((v) => v >= x.hi!);
    return {
      kg: null,
      r: r.map((v) => Math.min(x.hi!, (v == null ? x.lo! : v) + 5)),
      why: top ? `Keep the ${x.hi}-second holds` : 'Add 5 seconds to each hold',
    };
  }
  const [lo, hi] = [x.lo!, x.hi!];
  const top = hit.length === asked && hit.every((v) => v >= hi);
  if (top && b.kg == null && b.proj) return { kg: null, r: fill(n, hi), why: `Log ${helped ? 'the help' : 'your weight'} to get a target here` };
  if (top && b.kg == null) return { kg: null, r: fill(n, lo), why: `Every set hit ${hi}: ${helped ? 'take some help off' : 'go heavier'} and back to ${lo}` };
  if (top && helped && !b.kg) return { kg: 0, r: fill(n, hi), why: 'You need no help any more: go on to the one without a machine' };
  const was = (b.kg ?? 0) + (body ?? 0);
  const sized = b.kg != null && was > 0 && estimates(x, body);
  /** The reps a set of `v` was worth at another weight. */
  const worth = (v: number, kg: number): number => goodFor(maxOf(was, v, R), kg + (body ?? 0), R);
  const best = Math.max(0, ...hit);
  // Who trains under the range by choice has a range of their own, from eight reps: more weight comes before more reps there too.
  const from = sized && best && best < lo - 1 ? lowered(x).lo! : lo;
  /**
   * Whether every set would still be in the range at a weight. The next pin can be a sixth more, and over a step like that the
   * owner's own number is trusted only where the books leave reps enough too.
   */
  const keeps = (kg: number): boolean => sized && best > 0 && lo < hi
    && able.every((v) => v == null || (worth(v, kg) >= from && goodFor(maxOf(was, v, BOOK.R), kg + body!) >= least(x)));
  let step = b.kg == null ? null : heavier(x, b.kg);
  // Where the steps are small for the weight, as many as make a twentieth of it.
  while (step != null && heavier(x, step) > step && heavier(x, step) + (body ?? 0) <= was * 1.05 && keeps(heavier(x, step))) step = heavier(x, step);
  /** A set not done is asked for as much as the one before it. */
  const filled = (l: (number | null)[]): number[] => l.reduce<number[]>((a, v) => [...a, v ?? a.at(-1) ?? lo], []);
  if (step != null && hit.length === asked && (top || keeps(step))) {
    // Every set can go past the top, as after the rep range came down: one step would leave it too light for weeks. The weight is
    // the one the books give for the bottom, or the owner's own sets for the top, so that the reps are in the range by either.
    const far = sized && able.every((v) => v == null || v > hi) ? Math.max(startKg(shown(x), e1rm(was, best), body!), within(x, load(x, maxOf(was, best, R) / (1 + hi / R) - body!))) : step;
    if (far > step) return { kg: far, r: fill(n, lo), why: `You can do more than ${hi}, so worked out again for ${lo} reps, ${short(shown(x))}`, say: `you can do more than ${hi}, so heavier` };
    // 2.5 kg is a fifth of a light dumbbell, and a pin can be a third more. The reps go on past the top until the weight is right after such a step.
    const need = sized && lo < hi && was > 0 ? Math.ceil(repsOf(maxOf(step + body!, least(x), R), was, R) - 0.25) : 0;
    const goal = Math.min(need, hi + PAST);
    if (top && Math.min(...hit) < goal && goodFor(can, step + (body ?? 0), R) < least(x)) {
      return {
        kg: b.kg,
        r: able.map((v) => (v == null ? hi : v < goal ? v + 1 : v)),
        why: `Every set hit ${hi}, but ${x.pins ? `the next weight, ${fmt(step)} kg,` : `${fmt(step - b.kg!)} kg`} is ${Math.round((100 * (step - b.kg!)) / was)}% more: go on to ${goal} reps first`,
        say: `go on to ${goal} reps first`,
      };
    }
    // As many as the set was worth there, or as a heavier one after it showed, so that more weight never asks for less than was done.
    // Half the bottom of the range at least: where a small weight doubles, the arm or the head that goes up with it has not.
    const at = filled(able.map((v) => v && (sized ? ask({ ...x, lo: from }, Math.max(worth(v, step), goodFor(can, step + body!, R)), Math.ceil(from / 2)) : lo)));
    const by = helped ? `take ${fmt(step - b.kg!)} kg of help off` : x.pins ? `go up to ${fmt(step)} kg` : `add ${fmt(step - b.kg!)} kg`;
    const why = top ? `Every set hit ${hi}${unitOf(x)}: ${by}${at.every((v) => v === lo) ? `, back to ${lo}` : ''}` : `${upper(by)}, as every set should still make ${from} reps`;
    return { kg: step, r: at, why, say: by };
  }
  if (best && best < least(x) && sized) {
    // Not even the best set had reps enough: the weight is too heavy, and more weeks at it would not change that.
    // To the nearest step, as the one below can be far too light where the weight is small.
    const less = startKg(shown(lowered(x)), e1rm(was, best), body!, true);
    const as = worth(best, less) - spare(shown(x));
    if (less < b.kg! && (less || onBody(x)) && as <= hi) {
      return { kg: less, r: fill(n, ask({ ...x, lo: from }, as)), why: `Too heavy for ${from} reps, so worked out again, ${short(shown(x))}`, say: `too heavy for ${from} reps, so ${kgText(x, less)}` };
    }
  }
  // One more than each set did, never less than it did, and as many as a heavier set after it showed. One not typed is asked for what those after it can do.
  const showed = sized ? goodFor(can, was, R) : 0;
  const more = filled(able.map((v) => v && Math.max(v, Math.min(hi, Math.max(v + 1, showed)))));
  // The sets at the top go up on their own where the ones after them, which are more tired, are more than two weeks behind.
  const lead = step == null || !sized || lo === hi || hit.length < asked || able.every((v) => v == null || worth(v + 2, step) >= from) ? 0
    : able.filter((v) => v != null && v >= hi && worth(v, step) >= from).length;
  if (lead) {
    const [first, them] = lead === 1 ? ['first set', 'it'] : [`first ${lead} sets`, 'them'];
    return {
      kg: b.kg,
      r: more.map((v, i) => (i < lead ? ask(x, worth(able[i]!, step!)) : v)),
      k: more.map((_, i) => (i < lead ? step : null)),
      why: `Your ${first} hit ${hi}: ${kgText(x, step!)} for ${them}, 1 more rep for the rest`,
      say: `${kgText(x, step!)} for the ${first}, 1 more rep for the rest`,
    };
  }
  return {
    kg: b.kg,
    r: more,
    why: lo === hi ? `${same}, finish every set` : `${same}, 1 more rep a set${more.some((v) => v < from) ? `, until every set reaches ${from}` : ''}`,
    say: lo === hi ? 'finish every set' : '1 more rep a set',
  };
}

/** The sets an exercise asks for in a week: half of them in a deload, and fewer where the owner took some off that day. */
const setsIn = (x: Exercise, w: number, L?: Entry | null): number => {
  const n = phaseOf(w) === 'deload' ? Math.ceil(x.s / 2) : x.s;
  return Math.min(n, L?.r?.length || n);
};

function deload(x: Exercise, b: Sets, body: number | null, R: number): Target {
  const n = Math.ceil(x.s / 2);
  const k = KINDS[x.k];
  const kg = mainOf(b, x.s);
  return {
    kg: kg == null || k.bw ? null : Math.min(kg, next(x, b, body, R).kg ?? kg), // not at a weight that was too heavy
    n,
    r: Array.from({ length: x.s }, (_, i) => (i < n && !k.bw ? x.lo : null)),
    why: `Deload: ${n} of ${x.s} sets, ${k.bw || k.sec ? 'keep them easy' : 'stop 3 reps short'}`,
  };
}

/** The six weeks of a block for one exercise. */
export function plan(ctx: Ctx, ex: Exercise, c: number, w0: number): Target[] {
  const x = fit(ctx, ex);
  const out: Target[] = [];
  const body = onBody(x) ? bodyweightAt(ctx, '9999') : 0; // the latest there is
  let b: Sets & { proj?: boolean } = { kg: null, r: [] };
  /** The week that is from: the one before, or for an exercise of every second week the last it was on; 0 for none. */
  let at = 0;
  // Swapped in, or added, after the first week: there is no week before to go on from.
  const isNew = () => !at || (!!b.proj && !dayList(at, x.day, c).some((y) => y.id === x.id));
  for (let i = 0; i < 6; i++) {
    const w = w0 + i;
    const me = taught(ctx, order(c, w, x.day));
    const less = at && !KINDS[x.k].sec ? place(me, tired(c, w, x), tired(c, at, x)) : { n: 0, say: '' };
    const was = i === 5 || isNew() ? null : next(x, minus(b, less.n), body, me.R);
    const s: Target = i === 5 ? deload(x, b, body, me.R) : was ? { ...was, why: was.why + less.say } : first(ctx, x, c, w);
    out.push(allOut(x, w) ? { ...s, up: true } : s);
    const L = got(ctx, c, x, w);
    if (!L && !isOn(x, w)) continue; // it sits this week out: the next time goes on from the one before
    b = L ? { ...L, kg: L.kg ?? s.kg } : { ...s, dr: b.dr, proj: true };
    at = w;
  }
  return out;
}

export const targetFor = (ctx: Ctx, x: Exercise, c: number, w: number): Target =>
  plan(ctx, x, c, blockStart(w))[w - blockStart(w)];

/* ------------------------------------------------- around the sets --- */

/** The nearest weight there is, never under the lightest. */
const nearest = (x: Exercise, kg: number): number => Math.max(x.pins?.[0] ?? KINDS[x.k].rnd, load(x, kg, true));

/**
 * What the technique column puts straight after the last set, with no rest: a
 * drop set is one drop, a double drop two, running the rack three. A rest-pause
 * is one box for all its reps. Null for any other technique. In a week given,
 * the limit week goes one round further, and a deload does none of it.
 */
export function afterSets(x: Exercise, w?: number): { label: string; n: number } | null {
  const ph = w && phaseOf(w);
  if (KINDS[x.k].sec || ph === 'deload') return null;
  const pause = /rest[- ]pause/i.test(x.t);
  const n = pause ? 1 : /run the rack/i.test(x.t) ? 3 : /double drop/i.test(x.t) ? 2 : /drop[- ]?set|drop the weight/i.test(x.t) ? 1 : 0;
  return n ? { label: pause ? 'Rest-pause' : 'Drop', n: n + (ph === 'limit' ? 1 : 0) } : null;
}

/** What a card can ask for straight after its last set: the words its note says it with (afterSets), and the name on a menu. */
export const AFTER = [['a drop set', 'A drop set'], ['a double drop', 'A double drop'], ['run the rack', 'Three drops, down the rack'], ['rest-pause', 'A rest-pause']] as const;
/** Which of them a card asks for, '' for none. */
export const askedAfter = (x: Exercise): string => {
  const a = afterSets(x);
  return !a ? '' : a.label === 'Drop' ? AFTER[a.n - 1][0] : 'rest-pause';
};
const ASKS = '(?:an? )?(?:rest[- ]pause|run the rack|double drop(?:[- ]?sets?)?|drop[- ]?sets?|drop the weight[^;.]*)';
/** A note that asks for one of them, or for none (''), in place of what it asked for. The rest of it stays as it is. */
export function askAfter(t: string, what: string): string {
  const rest = t
    .replace(new RegExp(`,? *\\bthen ${ASKS}`, 'gi'), '')
    .replace(new RegExp(`: *${ASKS}`, 'gi'), ': to failure')
    .replace(new RegExp(`(?:^|[;,.] *)[^;,.]*${ASKS}[^;,.]*`, 'gi'), '') // in the owner's own words: all that says it
    .replace(/^[\s,;.]+|[\s,;.]+$/g, '');
  if (!what) return rest;
  if (/last set|failure|all out/i.test(rest)) return `${rest}, then ${what}`;
  return rest ? `${rest}; last set to failure, then ${what}` : `Last set to failure, then ${what}`;
}
/** What was done after the last set is called, where it has no weight of its own: what the card asks for, or else a drop. */
export const afterName = (x: Exercise): string => (afterSets(x)?.label ?? 'Drop').toLowerCase();

/**
 * The weight to drop to: 25–30% less, at the nearest step. Running the rack it
 * is the next pair down, and added weight comes off altogether. On a machine
 * that helps, a drop is ten kilos more of it.
 */
export function dropTo(x: Exercise, kg: number): number {
  if (x.k === 'bx' || KINDS[x.k].bw) return 0;
  if (x.k === 'as') return kg - 10;
  return /run the rack/i.test(x.t) ? nearest(x, x.pins?.findLast((p) => p < kg) ?? kg - KINDS[x.k].rnd) : nearest(x, kg * 0.725);
}

/** Warm-up sets, by how many there are: each a share of the working weight, and its reps. */
const RAMPS: readonly (readonly (readonly [number, number])[])[] = [
  [],
  [[0.6, 6]],
  [[0.5, 8], [0.75, 4]],
  [[0.4, 8], [0.6, 5], [0.8, 3]],
  [[0.4, 8], [0.6, 5], [0.75, 3], [0.9, 1]],
];

/** How many warm-up sets a card asks for: "3–4 ramp-up" is four. */
const warmUps = (x: Exercise): number => Math.min(Number(x.w?.match(/\d/g)?.at(-1) ?? 0), RAMPS.length - 1);

/** The warm-up sets before a lift, or '' where its card asks for none. Weight hung from a belt starts with none on it. */
export function warmUp(x: Exercise, kg: number): string {
  const n = warmUps(x);
  if (x.k === 'bx' && n) return `bodyweight × 6, then ${fmt(nearest(x, kg / 2))} kg × 3`;
  if (x.k === 'as') return n ? `${kgText(x, kg - 20)} × 6` : '';
  return RAMPS[n].map(([part, reps]) => `${fmt(nearest(x, kg * part))} kg × ${reps}`).join(', then ');
}

/* -------------------------------------------------------------- text --- */

export function tgtText(x: Exercise, s: Target): string {
  const k = KINDS[x.k];
  const n = s.n || x.s;
  const r = s.r.slice(0, n);
  const rs = r.every((v) => v == null)
    ? (k.bw ? 'max clean reps' : '')
    : r.map((v) => (v == null ? '?' : v)).join(' · ') + (s.up ? '+' : '') + unitOf(x);
  if (s.n ? k.bw || k.sec : [s.kg, ...(s.k ?? [])].every((kg) => bare(x, kg))) {
    return s.n ? `${n} easy ${n === 1 ? 'set' : 'sets'}${rs && rs !== 'max clean reps' ? `: ${rs}` : ''}` : rs;
  }
  if (s.kg == null) return (x.k === 'as' ? 'With help' : 'Your weight') + (rs ? ` × ${rs}` : '');
  if (!rs) return upper(kgText(x, s.kg));
  return upper(runs(s, n).map((p) => `${kgText(x, p.kg!)} × ${p.r.map((v) => v ?? '?').join(' · ')}`).join(', ')) + (s.up ? '+' : '') + unitOf(x);
}

/** The first `n` sets, those in a row at one weight together. A set left out stays with the sets before it. */
function runs(L: Sets, n = L.r?.length ?? 0): { kg: number | null; r: (number | null)[] }[] {
  const out: { kg: number | null; r: (number | null)[] }[] = [];
  (L.r ?? []).slice(0, n).forEach((v, i) => {
    const last = out[out.length - 1];
    if (last && (v == null || kgAt(L, i) === last.kg)) last.r.push(v);
    else out.push({ kg: v == null ? L.kg : kgAt(L, i), r: [v] });
  });
  return out;
}

/** The sets in the stretches they were done in: each up to one with a drop, and what followed it. */
function stretches(L: Sets): { L: Sets; dr: Drop[] }[] {
  const dr = (L.dr ?? []).filter((s) => s.r != null);
  const ends = [...new Set([...dr.map((s) => placeOf(L, s)), L.r.length - 1])].sort((a, b) => a - b);
  return ends.map((to, n) => {
    const from = n ? ends[n - 1] + 1 : 0;
    return { L: { ...L, r: L.r.slice(from, to + 1), k: L.k?.slice(from, to + 1) }, dr: dr.filter((s) => placeOf(L, s) === to) };
  });
}

export function logText(x: Exercise, L: Entry): string {
  const at = (kg: number | null) => (bare(x, kg) || kg == null ? '' : `${kgText(x, kg)} × `);
  const out = typed(L.r) ? [] : [at(L.kg) + (L.d ? 'done, reps not counted' : 'no reps logged')];
  for (const { L: s, dr } of stretches(L)) {
    out.push(...runs({ ...s, k: s.k?.filter((_, i) => s.r[i] != null), r: s.r.filter((v) => v != null) }).map((o) => at(o.kg) + o.r.join(' · ') + unitOf(x)));
    out.push(...dr.map((o) => (o.kg == null ? `${afterName(x)} + ${o.r}` : `drop to ${at(o.kg)}${o.r}`)));
  }
  return out.join(', ');
}

/** A block-table cell: what was logged, or the target in its place. */
export function cell(x: Exercise, e: Entry | Target, sug = false): string {
  const k = KINDS[x.k];
  const t = e as Target;
  const all = e.r ?? [];
  // A target's own sets; or every set logged, the added ones too, and a planned one left out as a dash.
  const n = sug ? t.n || x.s : Math.max(x.s, all.findLastIndex((v) => v != null) + 1);
  const at = (kg: number | null) => (bare(x, kg) ? '' : kg == null ? (sug ? '?' : '') : !onBody(x) && !k.bw ? fmt(kg) : kg ? `${kg > 0 ? '+' : '−'}${fmt(Math.abs(kg))}` : 'BW');
  const none = all.slice(0, n).every((v) => v == null);
  const out = none ? [[at(e.kg), sug && k.bw ? 'max' : ''].filter(Boolean).join(' × ')] : [];
  for (const { L, dr } of stretches({ kg: e.kg, k: e.k, dr: sug ? [] : (e as Entry).dr, r: all.slice(0, n) })) {
    if (!none) out.push(...runs(L).map((s, i, rs) => [at(s.kg), s.r.map((v) => v ?? '–').join('/') + (sug && t.up && i === rs.length - 1 ? '+' : '') + (k.sec ? ' s' : '')].filter(Boolean).join(' × ')));
    out.push(...dr.map((s) => (s.kg == null ? `+${s.r}` : `↓ ${at(s.kg)} × ${s.r}`)));
  }
  return (sug && t.n ? 'deload ' : '') + (out.filter(Boolean).join(', ') || (!sug && (e as Entry).d ? '✓' : '–'));
}

/** The last time the movement was trained, wherever that was. */
const previous = (ctx: Ctx, x: Exercise, c: number, w: number): Point | undefined => lastTime(history(ctx, x.mv), x, c, w);
/** What was logged then, and on which day where that was another: a target goes by the exercise's own day. */
export function lastLog(ctx: Ctx, x: Exercise, c: number, w: number): string {
  const was = lastTime(trained(ctx, x.mv), x, c, w);
  return was ? `${was.c === c ? '' : `cycle ${was.c} `}week ${was.w}${was.day === x.day ? '' : `, Day ${was.day}`}, ${logText(was.x, was.e)}${was.e.n ? ` (${was.e.n})` : ''}` : '';
}

/* -------------------------------------------------------- the record --- */

/** Estimated one-rep max (Epley). Comparable across weeks of one lift. */
export const e1rm = (kg: number, reps: number): number => (reps <= 1 ? kg : kg * (1 + reps / 30));

/** One measure as checked in, in order: the day and the number. */
export const readings = (ctx: Ctx, key: Measure): [string, number][] =>
  Object.entries(ctx.docs)
    .filter(([k, v]) => k.startsWith('b:') && (v as Check)?.[key])
    .map(([k, v]): [string, number] => [k.slice(2), (v as Check)[key]!])
    .sort((a, b) => a[0].localeCompare(b[0]));

/** The latest bodyweight on or before a day, else the earliest on record. */
export function bodyweightAt(ctx: Ctx, day: string | undefined): number | null {
  const checks = readings(ctx, 'bw');
  if (!checks.length) return null;
  const before = day ? checks.filter(([d]) => d <= day) : [];
  return (before.at(-1) ?? checks[0])[1];
}

/** One exercise of one session: where it stands, what it was there, and what was logged. */
interface Done {
  c: number;
  w: number;
  day: number;
  x: Exercise;
  /** The day trained. */
  t?: string;
  e: Entry;
}
export interface Point extends Done {
  /** What the chart plots: an estimated max, total reps, or the longest hold. */
  m: number;
}
/** What a movement's progress is measured in: the same choice `history` makes. */
export function metricOf(mv: string, ctx: Ctx): { label: string; unit: string; how: string } {
  const kind = MOVES[mv]?.k ?? 'mc';
  const k = KINDS[kind];
  const body = onBody({ k: kind });
  const is = (label: string, unit: string, how = `${label}, from the best set of each session.`) => ({ label, unit, how });
  if (k.sec) return is('Longest hold', 's', 'The longest hold of each session.');
  const total = 'Total reps of each session.';
  if (k.bw) return is('Total reps', 'reps', `${total} With a weight held, as many as those are worth without it.`);
  if (kind === 'st') return is('Weight per dumbbell', 'kg');
  if (!body) return is('Estimated one-rep max', 'kg');
  return bodyweightAt(ctx, undefined) == null
    ? is('Total reps', 'reps', `${total} Log your bodyweight below and it becomes an estimated max.`)
    : is('Estimated max, bodyweight included', 'kg');
}

/** Order of two sessions in the program: cycle, then week, then day. */
const order = (c: number, w: number, d: number): number => (c * 100 + w) * 10 + d;
/** The same of a session by its key in the log, and no number for any other document there. */
const orderOf = (key: string): number => {
  const m = /^s:c(\d+)-w(\d+)-d(\d)$/.exec(key);
  return m ? order(+m[1], +m[2], +m[3]) : NaN;
};

/** Every session a movement was trained in, on any day of any cycle, in order; with none named, every movement's. */
function trained(ctx: Ctx, mv?: string): Done[] {
  const out: Done[] = [];
  for (const [key, raw] of Object.entries(ctx.docs)) {
    const m = /^s:c(\d+)-w(\d+)-d(\d)$/.exec(key);
    if (!m) continue;
    const { x: log, t } = raw as Session;
    if (!log) continue;
    for (const x of dayList(+m[2], +m[3], +m[1])) {
      const e = log[x.id];
      if ((!mv || x.mv === mv) && worked(e)) out.push({ c: +m[1], w: +m[2], day: x.day, x, t, e });
    }
  }
  return out.sort((a, b) => order(a.c, a.w, a.day) - order(b.c, b.w, b.day));
}

/** Reps with a weight held as the reps they are worth without it, by the same formula: two legs, or the trunk over the hips, come to 25 kg or more. */
const unheld = (reps: number, kg: number): number => Math.round(repsOf(maxOf(25 + kg, reps, BOOK.R), 25));

/** What a session of an exercise measures, or a target would: an estimated max, total reps, or the longest hold (metricOf). */
export function measure(ctx: Ctx, x: Exercise, L: Sets, t?: string): number {
  const k = KINDS[x.k];
  // The sets that measure strength: done, and not lighter than the working weight.
  const sets = (L.r ?? []).flatMap((r, i) => (r && !lighter(L, i) ? [{ r, kg: kgAt(L, i), i }] : []));
  // Total reps count the planned sets only: a set added one week is not a
  // gain in strength, nor is leaving it out the next a loss.
  const total = () => sets.reduce((a, b) => a + (b.i < x.s ? (k.bw && b.kg ? unheld(b.r, b.kg) : b.r) : 0), 0);
  const top = (of: (b: { r: number; kg: number | null }) => number) => Math.max(0, ...sets.map(of));
  let m: number;
  if (k.sec) m = top((b) => b.r);
  else if (k.bw) m = total();
  else if (x.k === 'st') m = Math.max(L.kg ?? 0, top((b) => b.kg ?? 0));
  else if (onBody(x)) {
    const bw = bodyweightAt(ctx, t);
    // How much a machine helped was not written down: nothing to say of strength.
    m = bw == null ? total() : top((b) => (b.kg == null && x.k === 'as' ? 0 : e1rm(bw + (b.kg ?? 0), b.r)));
  } else m = top((b) => (b.kg == null ? 0 : e1rm(b.kg, b.r)));
  return Math.round(m * 10) / 10;
}

/** The same sessions with what each measures, but for those that logged neither a weight nor a rep. */
export function history(ctx: Ctx, mv?: string): Point[] {
  return trained(ctx, mv).flatMap((p) => (p.e.kg == null && !typed(p.e.r ?? []) ? [] : [{ ...p, m: measure(ctx, p.x, p.e, p.t) }]));
}

/** One of these for each session of a movement: where it was done twice that day the better of the two, or for a count of reps both together. */
export function daily(ctx: Ctx, pts: readonly Point[]): Point[] {
  const out = new Map<string, Point>();
  for (const p of pts) {
    const key = `${p.x.mv} ${order(p.c, p.w, p.day)}`;
    const was = out.get(key);
    out.set(key, !was ? p : metricOf(p.x.mv, ctx).unit === 'reps' ? { ...was, m: was.m + p.m } : p.m > was.m ? p : was);
  }
  return [...out.values()];
}

/** The best a movement had reached before this session, or null if never logged. */
export function bestBefore(ctx: Ctx, mv: string, c: number, w: number, d: number): number | null {
  const h = history(ctx, mv).filter((p) => order(p.c, p.w, p.day) < order(c, w, d) && p.m > 0);
  return h.length ? Math.max(...h.map((p) => p.m)) : null;
}

/** Working sets logged per muscle group in one week, or on one `day` of it: per muscle, with `of` musclesOf. */
export function volume(ctx: Ctx, c: number, w: number, of: (mv: string) => readonly string[] = groupsOf, day?: number): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(GROUPS.map((g) => [g.key, 0]));
  for (const d of day ? [day] : [1, 2, 3, 4, 5]) {
    for (const x of dayList(w, d, c)) {
      const L = got(ctx, c, x, w);
      const sets = setsDone(L, setsIn(x, w, L));
      if (!sets) continue;
      for (const g of of(x.mv)) out[g] = (out[g] ?? 0) + sets;
    }
  }
  return out;
}

/** Working sets the program plans per muscle group, or per muscle, in one week of a cycle. */
export function plannedVolume(w: number, c: number, of: (mv: string) => readonly string[] = groupsOf): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(GROUPS.map((g) => [g.key, 0]));
  for (let d = 1; d <= 5; d++) {
    for (const x of dayList(w, d, c)) {
      const sets = setsIn(x, w);
      for (const g of of(x.mv)) out[g] = (out[g] ?? 0) + sets;
    }
  }
  return out;
}

/** Weight moved in a week, or on one day of it: kilograms times reps, every set at its own weight and the drops with them. */
export function tonnage(ctx: Ctx, c: number, w: number, day?: number): number {
  let t = 0;
  for (const d of day ? [day] : [1, 2, 3, 4, 5]) {
    for (const x of dayList(w, d, c)) {
      const L = got(ctx, c, x, w);
      if (!L || KINDS[x.k].bw || KINDS[x.k].sec || x.k === 'as') continue;
      (L.r ?? []).forEach((r, i) => (t += (kgAt(L, i) ?? 0) * (r ?? 0)));
      for (const s of L.dr ?? []) t += (s.kg ?? kgAt(L, placeOf(L, s)) ?? 0) * (s.r ?? 0);
    }
  }
  return Math.round(t);
}

/**
 * The week as it is trained: the five days in order, a rest (0) after each day
 * `rest` names. The same day named twice is two rest days in a row.
 */
export const weekOrder = (rest: readonly number[]): number[] =>
  [1, 2, 3, 4, 5].flatMap((d) => [d, ...rest.filter((r) => r === d).map(() => 0)]);

/** A week in words: "Train 2 days, rest 1 day, train 3 days, rest 1 day". */
export function weekWords(order: readonly number[]): string {
  const runs: [boolean, number][] = [];
  for (const d of order) {
    const last = runs[runs.length - 1];
    if (last && last[0] === !d) last[1]++;
    else runs.push([!d, 1]);
  }
  const words = runs.map(([rest, n]) => `${rest ? 'rest' : 'train'} ${n} day${n === 1 ? '' : 's'}`).join(', ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** Which days of a week have anything logged, or are marked complete. */
export function daysDone(ctx: Ctx, c: number, w: number): boolean[] {
  return [1, 2, 3, 4, 5].map((d) => !!session(ctx, sessionKey(c, w, d))?.f || dayList(w, d, c).some((x) => got(ctx, c, x, w)));
}

/** Sets logged in one session of those asked for that day, and how many were added on top. */
export function sessionSets(ctx: Ctx, c: number, w: number, d: number): { done: number; planned: number; extra: number } {
  const out = { done: 0, planned: 0, extra: 0 };
  for (const x of dayList(w, d, c)) {
    const n = setsIn(x, w, session(ctx, sessionKey(c, w, d))?.x?.[x.id]);
    const s = setsDone(got(ctx, c, x, w), n);
    out.planned += n;
    out.done += Math.min(n, s);
    out.extra += Math.max(0, s - n);
  }
  return out;
}

/**
 * The program's recovery check: whether the first lift of a day went down two
 * sessions in a row, and the day should be lighter for a week. Intro and deload
 * weeks are left out, since both are meant to be lighter.
 */
export function recoveryFlag(ctx: Ctx, c: number, w: number, d: number): boolean {
  const x = dayList(w, d, c)[0];
  if (!x) return false;
  const pts = history(ctx, x.mv).filter(
    (p) => p.c === c && p.x.id === x.id && order(p.c, p.w, p.day) < order(c, w, d) && hard(p.w) && p.m > 0,
  );
  const last = pts.slice(-3);
  return last.length === 3 && last[2].m < last[1].m && last[1].m < last[0].m;
}

/** The furthest session logged, in program order. */
function furthest(ctx: Ctx): [number, number, number] | null {
  let best: [number, number, number] | null = null;
  for (const [key, raw] of Object.entries(ctx.docs)) {
    const m = /^s:c(\d+)-w(\d+)-d(\d)$/.exec(key);
    if (!m) continue;
    const s = raw as Session;
    if (!s.f && !Object.values(s.x ?? {}).some(worked)) continue;
    const t: [number, number, number] = [+m[1], +m[2], +m[3]];
    if (!best || order(...t) > order(...best)) best = t;
  }
  return best;
}
/** The session after that one. */
export function nextUp(ctx: Ctx): { c: number; w: number; d: number } {
  const best = furthest(ctx);
  return best ? after(...best) : { c: 1, w: 1, d: 1 };
}
/** The session to open on: the one under way today, until it is marked complete, or else the next. */
export function openAt(ctx: Ctx, now: string): { c: number; w: number; d: number } {
  const at = furthest(ctx);
  const s = at && session(ctx, sessionKey(...at));
  return at && s?.t === now && !s.f ? { c: at[0], w: at[1], d: at[2] } : nextUp(ctx);
}
const after = (c: number, w: number, d: number): { c: number; w: number; d: number } =>
  d < 5 ? { c, w, d: d + 1 } : w < WEEKS ? { c, w: w + 1, d: 1 } : { c: c + 1, w: 1, d: 1 };

/* ------------------------------------------------ against last time -- */

/** How a session went against an earlier one: up, the same or down, by how much, and where the weights were not the same the max they come to. */
export interface Versus { d: number; say: string; max?: string }
/** The two compared: reps where the weights are the same, else what they are worth. A set done tired after a drop is no match for a fresh one. */
export function versus(now: Point, was: Point): Versus | null {
  const { x, e } = now;
  const both = (e.r ?? []).flatMap((r, i) => (i < x.s && r && was.e.r?.[i] && tiredAt(e, i) === tiredAt(was.e, i) ? [i] : []));
  if (!both.length) return null;
  const signed = (n: number, what: string) => `${n > 0 ? '+' : '−'}${fmt(Math.abs(n))}${what}`;
  if (both.every((i) => (kgAt(e, i) || null) === (kgAt(was.e, i) || null))) {
    const n = both.reduce((a, i) => a + e.r[i]! - was.e.r[i]!, 0);
    return { d: Math.sign(n), say: n ? signed(n, unitOf(x) || (Math.abs(n) === 1 ? ' rep' : ' reps')) : 'the same' };
  }
  const kg = (mainOf(e, x.s) ?? 0) - (mainOf(was.e, x.s) ?? 0);
  const part = was.m ? now.m / was.m - 1 : 0;
  // One rep fewer than the heavier weight was worth is still a step up.
  const d = part > 0.005 || (kg > 0 && (part > -0.03 || KINDS[x.k].bw)) ? 1 : part < -0.005 ? -1 : 0;
  const sized = estimates(x, 0) && now.m !== was.m;
  const say = kg ? (x.k === 'as' ? `${fmt(Math.abs(kg))} kg ${kg > 0 ? 'less' : 'more'} help` : signed(kg, ' kg')) : sized ? `${signed(+(now.m - was.m).toFixed(1), ' kg')} max` : 'the same';
  return { d, say, ...(sized ? { max: `max ${fmt(was.m)} → ${fmt(now.m)} kg` } : {}) };
}

/** A movement's sessions but for the deloads, which are light on purpose. */
const full = (ctx: Ctx, mv?: string): Point[] => history(ctx, mv).filter((p) => phaseOf(p.w) !== 'deload');

/** An exercise as it was done, against the last time: nothing in a deload, and a second go at it that day has only a second go to be held against. */
export function sinceLast(ctx: Ctx, p: Point): Versus | null {
  const was = phaseOf(p.w) !== 'deload' && lastTime(full(ctx, p.x.mv).filter((q) => q.m > 0), p.x, p.c, p.w);
  return was && goOf(p.c, p.w, p.x) === goOf(was.c, was.w, was.x) ? versus(p, was) : null;
}

/** Each exercise of a session against the last time it was trained. */
export const against = (ctx: Ctx, c: number, w: number, d: number): (Versus & { x: Exercise })[] =>
  history(ctx).filter((p) => order(p.c, p.w, p.day) === order(c, w, d)).flatMap((p) => {
    const v = sinceLast(ctx, p);
    return v ? [{ x: p.x, ...v }] : [];
  });

/* --------------------------------------------------- what is ahead --- */

/** A session still to come, and the day it falls on. */
export interface Ahead { c: number; w: number; d: number; t: string }

/** The sessions ahead, from the one up next on: one a day after the last one trained, with the owner's `rest` days between, and never in the past. */
export function ahead(ctx: Ctx, rest: readonly number[], now: string, n = WEEKS * 10): Ahead[] {
  const gap = (d: number): number => 1 + rest.filter((r) => r === d).length;
  const last = Object.entries(ctx.docs)
    .flatMap(([key, s]) => { const { t, f, x } = (s ?? {}) as Session; return key.startsWith('s:') && t && (f || Object.values(x ?? {}).some(worked)) ? [dayNo(t) + gap(Number(key.at(-1)))] : []; });
  let day = Math.max(dayNo(now), ...last);
  let at = nextUp(ctx);
  return Array.from({ length: n }, () => {
    const one = { ...at, t: isoOf(day) };
    day += gap(at.d);
    at = after(at.c, at.w, at.d);
    return one;
  });
}

/** Where each movement comes back first in the sessions ahead. */
export function comesBack(days: readonly Ahead[]): Map<string, Ahead & { x: Exercise }> {
  const out = new Map<string, Ahead & { x: Exercise }>();
  for (const a of days) for (const x of dayList(a.w, a.d, a.c)) if (!out.has(x.mv)) out.set(x.mv, { ...a, x });
  return out;
}

/** Where its six weeks take an exercise: the target of their last full week, the fifth, or the fourth where it sits that one out. Null from that week on, or where it is not trained in it. */
export function blockGoal(ctx: Ctx, x: Exercise, c: number, w: number): { w: number; t: Target } | null {
  const w0 = blockStart(w);
  const i = isOn(x, w0 + 4) ? 4 : 3;
  return w < w0 + i && dayList(w0 + i, x.day, c).some((y) => y.id === x.id) ? { w: w0 + i, t: plan(ctx, x, c, w0)[i] } : null;
}

/** A movement's record: every full session of it, the last against the one before, and what comes next. */
export interface Row {
  mv: string;
  pts: Point[];
  /** The last session against the one before it; null after the first. */
  was: Versus | null;
  back?: Ahead & { x: Exercise; to: Target };
  goal?: { w: number; t: Target } | null;
}
/** The record of every movement trained, the latest first. */
export function record(ctx: Ctx, days: readonly Ahead[]): Row[] {
  const back = comesBack(days);
  const by = new Map<string, Point[]>();
  for (const p of daily(ctx, full(ctx))) if (p.m > 0) by.set(p.x.mv, [...(by.get(p.x.mv) ?? []), p]);
  return [...by].map(([mv, pts]) => {
    const at = back.get(mv);
    return {
      mv, pts, was: pts.length > 1 ? versus(pts.at(-1)!, pts.at(-2)!) : null,
      ...(at ? { back: { ...at, to: targetFor(ctx, at.x, at.c, at.w) }, goal: blockGoal(ctx, at.x, at.c, at.w) } : {}),
    };
  }).sort((a, b) => { const [p, q] = [a.pts.at(-1)!, b.pts.at(-1)!]; return order(q.c, q.w, q.day) - order(p.c, p.w, p.day); });
}

/* --------------------------------------------------------- the goals --- */

const dayNo = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / 864e5;
const isoOf = (n: number): string => new Date(n * 864e5).toISOString().slice(0, 10);
/** The slope of the straight line through these points. */
const slope = (pts: readonly (readonly [number, number])[]): number => {
  const mean = (i: 0 | 1) => pts.reduce((a, p) => a + p[i], 0) / pts.length;
  const [mx, my] = [mean(0), mean(1)];
  return pts.reduce((a, [x, y]) => a + (x - mx) * (y - my), 0) / pts.reduce((a, [x]) => a + (x - mx) ** 2, 0);
};

/**
 * How fast a measure is changing, a week: the straight line through its
 * check-ins of the last four weeks. Water and food move a day's weight by a
 * kilo either way, so it says nothing of fewer than three of them, or of less
 * than two weeks. A muscle's go by the last half year, and by eight weeks at
 * least: what one grows in a month, a tape can be wrong by.
 */
export function trend(ctx: Ctx, key: Measure, now: string): number | null {
  const [back, least] = TAPE.includes(key) ? [183, 55] : [28, 13];
  const pts = readings(ctx, key).map(([d, v]) => [dayNo(d) - dayNo(now), v] as const).filter(([d]) => d > -back && d <= 0);
  if (pts.length < 3 || pts.at(-1)![0] - pts[0][0] < least) return null;
  return 7 * slope(pts);
}

/** Whether a muscle has not grown in two months, by the tape. */
export const still = (ctx: Ctx, key: Measure, now: string): boolean => (trend(ctx, key, now) ?? 1) < 0.02;
/** Whether fat is coming off, by the scale or the waist: a tape round a muscle can hold then while the muscle grows. */
export const leaner = (ctx: Ctx, now: string): boolean => (trend(ctx, 'bw', now) ?? 0) < -0.1 || (trend(ctx, 'wa', now) ?? 0) <= -0.125;

/**
 * The day a muscle's tape says so much, about: at its own pace once that is
 * known, held to between 0.25% and 1.5% a month, and until then at 0.5%, a
 * little under the 1.5% trained men put on their arms in eight supervised
 * weeks (de França 2015). None for a muscle that does not grow.
 */
export function tapeDay(ctx: Ctx, key: Measure, now: string, v: number): string {
  if (still(ctx, key, now)) return '';
  const [day, at] = readings(ctx, key).at(-1)!;
  const own = trend(ctx, key, now);
  const month = at * (own == null ? 0.005 : Math.min(0.015, Math.max(0.0025, (own * 4.35) / at)));
  return isoOf(Math.max(dayNo(now), Math.round(dayNo(day) + (30.4 * (v - at)) / month)));
}
/** Its next round numbers and their days: the first at least 1% away, the second where it is due within a year. */
export function tapeSteps(ctx: Ctx, key: Measure, now: string): { v: number; t: string }[] {
  const at = readings(ctx, key).at(-1)![1];
  const step = [0.5, 1].find((v) => v >= at * 0.012) ?? 2;
  const first = step * Math.ceil((at * 1.01) / step);
  return [first, first + step].map((v) => ({ v, t: tapeDay(ctx, key, now, v) })).filter((st, i) => !i || (st.t && dayNo(st.t) - dayNo(now) < 365));
}

/** Minutes of cardio in the seven days up to this one. */
export const cardioWeek = (ctx: Ctx, now: string): number =>
  readings(ctx, 'ca').reduce((a, [d, v]) => a + (dayNo(now) - dayNo(d) >= 0 && dayNo(now) - dayNo(d) < 7 ? v : 0), 0);

/**
 * How the lifts are moving, the heavy compounds or all the others: each one's
 * last hard week against its first, in the latest six weeks that have two of
 * them, and the middle one of them all, in percent. The heavy ones show
 * strength. The others, taken to failure in the middle rep ranges, are the
 * best sign of muscle a log can give. The intro and the deload are easier on
 * purpose, so they are left out; null until there are three lifts to go by.
 */
export function liftTrend(ctx: Ctx, heavy: boolean): { pct: number; lifts: number; c: number; v: 'A' | 'B' } | null {
  const blocks = new Map<string, Map<string, Point[]>>();
  for (const p of daily(ctx, history(ctx))) {
    if (!MOVES[p.x.mv]?.heavy === heavy || !hard(p.w) || !p.m || metricOf(p.x.mv, ctx).unit !== 'kg') continue;
    const key = `${p.c}${versionOf(p.w)}`;
    const lifts = blocks.get(key) ?? new Map<string, Point[]>();
    blocks.set(key, lifts.set(p.x.mv, [...(lifts.get(p.x.mv) ?? []), p]));
  }
  for (const lifts of [...blocks.values()].reverse()) {
    const twice = [...lifts.values()].filter((ps) => ps.length > 1);
    if (twice.length < 3) continue;
    const all = twice.map((ps) => (ps.at(-1)!.m / ps[0].m - 1) * 100).sort((a, b) => a - b);
    const mid = all.length >> 1;
    return { pct: all.length % 2 ? all[mid] : (all[mid - 1] + all[mid]) / 2, lifts: all.length, c: twice[0][0].c, v: versionOf(twice[0][0].w) };
  }
  return null;
}

/**
 * What the numbers say together, and what to do: bodyweight in percent a week,
 * the waist in centimetres a week, strength in percent over a block. Losing
 * around 0.7% a week kept and even built muscle where 1.4% did not (Garthe
 * 2011), and 0.5–1% is what lean lifters are advised (Helms 2014).
 */
export function verdict(weight: number | null, waist: number | null, strength: number | null): { head: string; say: string } {
  const is = (head: string, say: string) => ({ head, say });
  if (weight == null) {
    return is('Not enough check-ins yet', 'Weigh in two or three mornings a week and measure your waist once. After two weeks this says whether the fat is coming off, and at the right speed.');
  }
  if (weight < -1) return is('Too fast', 'You are losing more than 1% of your weight a week, and at that speed muscle goes with the fat. Eat about 300 kcal a day more.');
  if (weight <= -0.25) {
    return strength != null && strength < -2
      ? is('Your lifts are dropping with your weight', 'Eat about 200 kcal a day more and sleep more. Keep the weights heavy: they are what tells the body to hold on to muscle.')
      : is('On pace', 'The weight is coming off slowly enough to keep the muscle. Keep going as you are.');
  }
  // Half a centimetre in four weeks: a tape reads no finer.
  const [down, up] = [waist != null && waist <= -0.125, waist != null && waist >= 0.125];
  if (weight < 0.25) {
    return down
      ? is('Fat down, muscle up', 'Your weight holds while your waist shrinks: that is a recomposition. Keep going as you are.')
      : is('Holding steady', 'To lose fat, eat about 300 kcal a day less, or walk half an hour more. Then give it two weeks before you change it again.');
  }
  return up || waist == null
    ? is('Gaining weight', `${up ? 'Your waist grows with it, so some of it is fat.' : 'Measure your waist too, to know what of it is fat.'} To lose fat, eat about 300 kcal a day less.`)
    : is('Gaining, but not at the waist', 'Most of it is muscle. If you want to lose fat as well, eat about 200 kcal a day less.');
}

/**
 * About how long a session takes, in minutes: setting up each exercise and
 * each warm-up at a minute and a quarter, the reps at three and a half seconds
 * or, lowered slowly, five, twice over where each side has its turn, and the
 * rests, and forty seconds for each drop or rest-pause after the last set.
 * Those of a superset rest together, after its last exercise.
 */
export function dayMinutes(list: readonly Exercise[], w: number): number {
  const sec = grouped(list).flatMap((g) =>
    g.map((x, i) => {
      const m = MOVES[x.mv];
      const set = KINDS[x.k].sec ? (x.hi ?? 45) : (x.hi ?? 12) * (m?.iso || (m?.down ?? 0) > 2 ? 5 : 3.5);
      const after = 40 * (afterSets(x, w)?.n ?? 0);
      return 75 * (1 + warmUps(x)) + setsIn(x, w) * (set * (x.each ? 2 : 1) + (i < g.length - 1 ? 0 : restOf(x))) + after;
    }),
  ).reduce((a, b) => a + b, 0);
  return Math.round(sec / 300) * 5;
}

/** Which version a session belongs to, and what its day is about in that cycle. */
export function dayInfo(c: number, w: number, d: number) {
  const v = versionOf(w);
  return { v, focus: cycleOf(c)[v].focus[d - 1] ?? '' } as const;
}

/* ------------------------------------------------- the lifts' goals --- */

/** What a trained lifter gains on a big lift in a month, as a share of it: about 20 kg a year on a squat, 11 on a bench (Latella 2022). */
const PACE = 0.02;
/**
 * How fast a movement goes up, as a share of it a month: the straight line
 * through its own full sessions of the last twelve weeks, once there are three
 * over three weeks, held to between 0.5% and 6%. Until then what others gain.
 */
export function pace(ctx: Ctx, mv: string, now: string): { by: number; own: boolean } {
  const pts = daily(ctx, full(ctx, mv)).flatMap((p) => (p.t && p.m > 0 ? [[dayNo(p.t) - dayNo(now), p.m] as const] : [])).filter(([d]) => d > -84 && d <= 0);
  if (pts.length < 3 || pts.at(-1)![0] - pts[0][0] < 21) return { by: PACE, own: false };
  return { by: Math.min(0.06, Math.max(0.005, (30.4 * slope(pts)) / pts[0][1])), own: true };
}

/** An aim of the owner's own, by movement or by measure, in the document `goals`, and the day it is for: an estimated max, clean reps where the body is lifted, or what the scale or the tape says. */
export interface Aim { v: number; by?: string }
export type Aims = Record<string, Aim | undefined>;

/** A number to reach: the estimated max it takes, in the words a lifter says it in, and about when. */
export interface Step { e: number; say: string; t: string }
export interface LiftGoal {
  mv: string;
  /** What it is good for now, and by which session. */
  e: number;
  say: string;
  by: Point;
  /** The round numbers ahead, or the owner's own aim alone. */
  steps: Step[];
  /** The gain a month it is worked out with, and whether that is the owner's own. */
  pace: { by: number; own: boolean };
  /** For an aim with a day: how many times that pace it takes. */
  need?: number;
  /** Where it is trained next: itself, or the nearest that goes by the same number. */
  next?: Ahead & { x: Exercise; to: Target };
}

/** A lift's estimated max in a lifter's words: kilos, or for one of the body's own weight the clean reps until twelve, and then the weight added. */
function maxText(ctx: Ctx, mv: string, e: number): string {
  if (!onBody(MOVES[mv] as Pick<Exercise, 'k'>)) return `${fmt(Math.round(e * 2) / 2)} kg`;
  const body = bodyweightAt(ctx, undefined)!;
  const r = Math.max(1, goodFor(e, body));
  return r <= 12 ? `${r} ${r === 1 ? 'rep' : 'reps'}` : `+${fmt(Math.round(e - body))} kg`;
}

/** The next round numbers over an estimated max, the first at least 1.5% away. */
function milestones(ctx: Ctx, mv: string, e: number, n: number): number[] {
  const out: number[] = [];
  if (onBody(MOVES[mv] as Pick<Exercise, 'k'>)) {
    const body = bodyweightAt(ctx, undefined)!;
    for (let r = 2 * Math.floor(Math.max(0, goodFor(e, body)) / 2) + 2; r <= 12 && out.length < n; r += 2) out.push(e1rm(body, r));
    for (let kg = 10 * Math.ceil((Math.max(e, body * 1.4) - body) / 10 + 0.05); out.length < n; kg += 10) out.push(body + kg);
    return out;
  }
  const by = [2.5, 5].find((v) => v >= e * 0.035) ?? 10;
  for (let at = by * Math.ceil((e * 1.015) / by); out.length < n; at += by) out.push(at);
  return out;
}

/**
 * Where a lift stands and where it is going: the next round numbers and about
 * when each is due at the pace it goes, or the owner's own aim and whether
 * that pace gets there in time. Null for a lift the log says nothing of.
 */
export function liftGoal(ctx: Ctx, mv: string, now: string, days: readonly Ahead[], aim?: Aim, n = 3): LiftGoal | null {
  const m = MOVES[mv];
  const at = m && strength(ctx, mv);
  if (!at || (onBody(m as Pick<Exercise, 'k'>) && bodyweightAt(ctx, undefined) == null)) return null;
  const p = pace(ctx, at.by.x.mv, now);
  const months = (e: number): number => Math.max(0, Math.log(e / at.e) / Math.log(1 + p.by));
  const own = aim && (onBody(m as Pick<Exercise, 'k'>) ? e1rm(bodyweightAt(ctx, undefined)!, aim.v) : aim.v);
  const steps = (own ? [own] : milestones(ctx, mv, at.e, n)).map((e) => ({ e, say: maxText(ctx, mv, e), t: isoOf(Math.round(dayNo(now) + months(e) * 30.4)) }));
  const left = aim?.by ? (dayNo(aim.by) - dayNo(now)) / 30.4 : null;
  // Within the week, or else whenever it comes back.
  const [soon, later] = [comesBack(days.slice(0, 5)), comesBack(days)];
  const near = kin(mv).flatMap((y) => soon.get(y) ?? [])[0] ?? later.get(mv);
  return {
    mv, e: at.e, say: maxText(ctx, mv, at.e), by: at.by, steps, pace: p,
    ...(left != null ? { need: left > 0 ? months(own!) / left : Infinity } : {}),
    ...(near ? { next: { ...near, to: targetFor(ctx, near.x, near.c, near.w) } } : {}),
  };
}

/** What a max is in the gym: a weight there is, for about five reps. */
export function inGym(ctx: Ctx, mv: string, e: number): string {
  const x = { ...MOVES[mv], mv, lo: 5, hi: 5 } as unknown as Exercise;
  if (onBody(x)) return '';
  const kg = nearest(x, e / (1 + 5 / 30));
  return `${fmt(kg)} kg × ${Math.max(1, Math.ceil(repsOf(e, kg) - 0.25))}`;
}

/** The weight the card asks of an exercise's first set, null where it knows of none. */
export const cardKg = (ctx: Ctx, x: Exercise, c: number, w: number): number | null => kgAt(targetFor(ctx, x, c, w), 0);
/**
 * Whether sets of the plan went on the way up to a weight that was right, from a lighter one than the card asked for: they are
 * warm-ups, and the hard sets are fewer for it. Going up from the weight on the card is what the card itself asks for.
 */
export const cameLate = (x: Exercise, e: Entry, card: number | null): boolean =>
  card != null && kgAt(e, 0)! < card && e.r.filter(Boolean).length <= x.s && e.r.some((r, i) => r && r >= least(x) && kgAt(e, i)! > kgAt(e, 0)!);

/** Whether a movement has not gone up in its last three full sessions. */
export function stuck(ctx: Ctx, mv: string): boolean {
  const m = daily(ctx, full(ctx, mv)).filter((p) => hard(p.w) && p.m > 0).slice(-3).map((p) => p.m);
  return m.length === 3 && Math.max(m[1], m[2]) <= m[0];
}

/** Something the log says to do: what was seen, what to do about it, and the movement to look at. */
export interface Tip { head: string; say: string; mv?: string }

/** What the log says to do next, the most pressing first. `cardio` is what the program asks for in a week. */
export function advice(ctx: Ctx, now: string, days: readonly Ahead[], cardio: number): Tip[] {
  const out: Tip[] = [];
  const names = (mvs: string[], n = 3): string => {
    const some = [...new Set(mvs)].map((mv) => lower(MOVES[mv].name));
    const said = some.length > n ? [...some.slice(0, n - 1), `${some.length - n + 1} more`] : some;
    return upper(said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said.at(-1)}` : said[0]);
  };
  const ago = (t?: string): number => (t ? dayNo(now) - dayNo(t) : 99);
  const all = full(ctx);
  const recent = all.filter((p) => ago(p.t) >= 0 && ago(p.t) < 10);
  const last = Math.min(...all.map((p) => ago(p.t)));
  if (last > 4 && last < 99) {
    out.push({ head: `${last} days since your last workout`, say: last < 21 ? 'Strength holds for about three weeks, so go on where you stopped, at the same targets. The first set tells the card if a weight is too heavy today.' : 'Start each exercise one weight lighter than its target, and let the card take you up from there.' });
  }
  // Records the next session asks for.
  const next = days[0];
  const best = new Map<string, number>();
  for (const p of all) best.set(p.x.mv, Math.max(best.get(p.x.mv) ?? 0, p.m));
  const reach = next && phaseOf(next.w) !== 'deload'
    ? [...new Set(dayList(next.w, next.d, next.c).filter((x) => best.get(x.mv) && measure(ctx, x, targetFor(ctx, x, next.c, next.w)) > best.get(x.mv)!).map((x) => x.mv))]
    : [];
  if (reach.length) out.push({ head: `${reach.length} ${reach.length === 1 ? 'record' : 'records'} within reach`, say: `Hit the targets in your next workout and these go past your best: ${lower(names(reach, 4))}.` });
  const flat = [...new Set(all.map((p) => p.x.mv))].filter((mv) => stuck(ctx, mv) && recent.some((p) => p.x.mv === mv));
  if (flat.length) out.push({ head: `${names(flat)}: no gain in three sessions`, say: 'Do one set less of it next time and give every one of them all you have. If that does not move it, swap it for one under Alternatives.', mv: flat[0] });
  // The first set under its range: what it costs is every set after it.
  const latest = [...new Map(recent.filter((p) => estimates(p.x, 0)).map((p) => [p.x.mv, p])).values()];
  const heavy = latest.filter((p) => (p.e.r?.[0] ?? 99) < least(p.x));
  if (heavy.length > 1) out.push({ head: `The first set was too heavy in ${heavy.length} of ${latest.length} exercises`, say: `${names(heavy.map((p) => p.x.mv))}. A first set far under its range leaves less for all the sets after it. The weights are worked out again: start at the one the card says.` });
  const late = latest.filter(({ x, e, c, w }) => cameLate(x, e, cardKg(ctx, x, c, w)));
  if (late.length > 4) out.push({ head: `You came to your weight late in ${late.length} of ${latest.length} exercises`, say: `${names(late.map((p) => p.x.mv))}. Do a light set first and leave it out of the log. Then start at the weight on the card, so that every set counts.` });
  // Left out of a session that was trained, one round and the other where it stands in it twice, and still there when that day comes back, or the week after that.
  const missed = [...new Set([...new Set(recent.map((p) => `${p.c} ${p.w} ${p.day}`))].flatMap((key) => {
    const [c, w, d] = key.split(' ').map(Number);
    const s = session(ctx, sessionKey(c, w, d));
    const again = days.filter((a) => a.d === d).slice(0, 2).flatMap((a) => dayList(a.w, d, a.c));
    const list = dayList(w, d, c);
    const did = new Set(list.filter((x) => got(ctx, c, x, w)).map((x) => x.mv));
    return s?.f || ago(s?.t) > 0 ? list.filter((x) => !did.has(x.mv) && again.some((y) => y.id === x.id)).map((x) => x.mv) : [];
  }))];
  if (missed.length) out.push({ head: `${missed.length} ${missed.length === 1 ? 'exercise' : 'exercises'} left out in ten days`, say: `${names(missed)}. Do ${missed.length === 1 ? 'it' : 'them'} first next time, or take ${missed.length === 1 ? 'it' : 'them'} out of the day.` });
  const [bw, wa] = (['bw', 'wa'] as const).map((k) => ago(readings(ctx, k).at(-1)?.[0]));
  if (bw > 4 || wa > 10) {
    const what = bw > 4 ? (wa > 10 ? 'Weigh in and measure your waist' : 'Weigh in') : 'Measure your waist';
    const seen = Math.max(bw > 4 ? bw : 0, wa > 10 ? wa : 0);
    out.push({ head: `${what} tomorrow morning`, say: `${seen < 99 ? `The last time was ${seen} days ago. ` : ''}Two or three weigh-ins a week and the waist once: without them nobody can say if the fat is coming off.` });
  }
  // The tape: when it is due, and a muscle it does not see grow, unless fat coming off hides it.
  const tape = Math.min(...TAPE.map((k) => ago(readings(ctx, k).at(-1)?.[0])));
  if (tape >= TAPE_DAYS) out.push({ head: 'Tape your arm, chest and thigh tomorrow morning', say: `${tape < 99 ? `The last time was ${tape} days ago. ` : ''}Once a month, before you train: it shows the muscle you build, which the scale cannot.` });
  const slow = leaner(ctx, now) ? [] : MEASURES.filter(([k]) => TAPE.includes(k) && still(ctx, k, now));
  const feeds: Partial<Record<Measure, string>> = { ar: 'biceps and triceps', ch: 'chest and lats', th: 'quads and hamstrings' };
  if (slow.length) out.push({ head: `${upper(slow.map(([, name]) => name.toLowerCase()).join(', ').replace(/, (?=[^,]*$)/, ' and '))}: no growth in two months`, say: `Do one hard set more a week for ${slow.map(([k]) => feeds[k]).join(', ')}, eat your protein every day and sleep eight hours. The tape says in a month if it works.` });
  const did = cardioWeek(ctx, now);
  if (cardio && did < cardio * 0.7) out.push({ head: `Cardio: ${did} of ${cardio} minutes in seven days`, say: 'Walk on the next rest day too: it takes fat off and costs you no strength.' });
  return out;
}
