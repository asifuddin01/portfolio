/**
 * Targets and the numbers drawn from the log.
 *
 * The targets are the program's double progression, as the original training
 * log worked them out: start at the bottom of the range, add a rep a set each
 * week at the same weight, and when every set reaches the top, add weight and
 * drop back to the bottom. A set done at a weight of its own goes on from that
 * weight in the same way. Every week's target follows the weeks logged before
 * it; a week not yet logged is projected from the target before it. A block's
 * first week starts from the last time the movement was trained, on any day of
 * any cycle.
 *
 * Pure functions of the log, so they run the same in the page and in
 * scripts/test-arete.mjs.
 */
import {
  KINDS, LIFTS, WEEKS, sessionKey, blockStart, phaseOf, versionOf, cycleOf, dayList, grouped, applyEdits,
  type Exercise, type LiftKey, type Lifts,
} from './program.ts';
import { GROUPS, MOVES, groupsOf, restOf } from './moves.ts';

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
  /**
   * What followed the last set with no rest: each drop at its weight, or a rest-pause at the set's own (null). Those the card
   * asks for first, then any the owner added, kept here even while they are empty.
   */
  dr?: { kg: number | null; r: number | null }[];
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
  ['bw', 'Bodyweight', 'kg'], ['wa', 'Waist', 'cm'], ['ca', 'Cardio', 'min'],
] as const;
export type Measure = (typeof MEASURES)[number][0];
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
  /** Projected from a target rather than from a logged week. */
  proj?: boolean;
}

/* ------------------------------------------------------------ helpers -- */

export const fmt = (n: number | null | undefined): string => (n == null ? '' : String(+(+n).toFixed(2)));
const fill = <T>(n: number, v: T): T[] => Array.from({ length: n }, () => v);
export const rirOf = (x: Exercise): number => x.rir ?? KINDS[x.k].rir;
/** Whether the body is lifted too, with weight hung on it or taken off it. */
const onBody = (x: Pick<Exercise, 'k'>): boolean => x.k === 'bx' || x.k === 'as';
/** A weight in words: what is on the bar or the stack, what is added to the body, or how much the machine helps. */
export const kgText = (x: Pick<Exercise, 'k'>, kg: number): string =>
  x.k === 'as' ? (kg ? `${fmt(-kg)} kg of help` : 'no help') : x.k === 'bx' ? (kg ? `+${fmt(kg)} kg` : 'bodyweight') : `${fmt(kg)} kg`;
const upper = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
export const unitOf = (x: Exercise): string => (KINDS[x.k].sec ? ' s' : x.k === 'st' ? ' steps' : '');
export const rng = (x: Exercise): string =>
  x.lo == null ? 'failure' : (x.lo === x.hi ? String(x.lo) : `${x.lo}–${x.hi}`) + unitOf(x);
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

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

/** What is read of a set: its reps, the working weight, and its own weight where it had one. */
type Sets = Pick<Entry, 'kg' | 'r' | 'k'>;
/** A set's weight: its own, else the working weight. */
export const kgAt = (L: Sets, i: number): number | null => L.k?.[i] ?? L.kg;
/** A set lighter than the working weight is work done, so it counts in the weight lifted. It sets no record. */
export const lighter = (L: Sets, i: number): boolean => L.kg != null && kgAt(L, i)! < L.kg;

/** The weight most of these are; of two as common `like`, or else the later. Null where none is known. */
function usual(kgs: readonly (number | null)[], like: number | null): number | null {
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
/**
 * When a session's first set and its last were done, now that one more is
 * typed. On a day marked complete, or over two hours after the last, that one
 * was done before and only typed now, so the times stay; but where nothing is
 * there yet that could be a workout, it starts here.
 */
export function clock({ a, b, f }: Session, now: number): Pick<Session, 'a' | 'b'> {
  if (f) return { a, b };
  if (a != null && b != null && now - b <= 120 * MIN) return { a, b: now };
  return a != null && b != null && b - a >= LASTS[0] * MIN ? { a, b } : { a: now, b: now };
}
/** Minutes from a session's first set to its last; 0 where that cannot be one workout. */
export function lasted({ a, b }: Session): number {
  const min = a != null && b != null ? Math.round((b - a) / MIN) : 0;
  return min >= LASTS[0] && min <= LASTS[1] ? min : 0;
}

/**
 * The most a lift's own movement has been logged at since the owner last saved
 * the numbers, where that is over the number: cycles whose exercises are new
 * then start from the strength there is now, not from what it was once.
 * `before` a day, for a start weight: a session must not move its own target.
 */
export function loggedMax(ctx: Ctx, key: LiftKey, before = Infinity): number | null {
  const since = String((ctx.lifts as { u?: string }).u ?? '').slice(0, 10);
  const own = Object.keys(MOVES).filter((mv) => MOVES[mv].base?.lift === key && MOVES[mv].base!.ratio === 1);
  const best = Math.max(0, ...own.flatMap((mv) => history(ctx, mv)).filter((p) => (p.t ?? '') >= since && order(p.c, p.w, p.day) < before).map((p) => p.m));
  return best > (ctx.lifts[key]?.e ?? 0) ? best : null;
}

/** The max a start weight is worked out from, and in words where it comes from: the owner's numbers, or the log. */
function startFrom(ctx: Ctx, x: Exercise, before: number): { e: number; src: string } | null {
  if (!x.base) return null;
  const { lift, ratio, why } = x.base;
  const log = loggedMax(ctx, lift, before);
  const e = log ?? ctx.lifts[lift]?.e;
  if (!e) return null;
  const name = lower(LIFTS.find((l) => l.key === lift)!.name);
  return { e: e * ratio, src: `${ratio === 1 ? '' : 'est. '}from your ${log ? 'logged ' : ''}${name}${why ? `, ${why}` : ''}` };
}

/* ------------------------------------------------------------ targets -- */

/** The weeks trained in full: the intro and the deload are easier on purpose. */
const hard = (w: number): boolean => !['intro', 'deload'].includes(phaseOf(w));

/** Reps in hand at a start weight: the exercise's own, and never none, as it is only an estimate. */
const spare = (x: Exercise): number => Math.max(1, rirOf(x));
/** The same in words. Many short sets, and what follows straight on another exercise, are light for a reason. */
const short = (x: Exercise): string => spare(x) > 4 ? 'light on purpose' : `${spare(x)} ${spare(x) === 1 ? 'rep' : 'reps'} short of failure`;
/** The weight for the bottom of the range with those reps in hand, less what the body weighs where it is lifted too. */
const startKg = (x: Exercise, e: number, body = 0, round = (v: number) => Math.floor(v + 1e-9)): number =>
  within(x, round((e / (1 + (x.lo! + spare(x)) / 30) - body) / KINDS[x.k].rnd) * KINDS[x.k].rnd);
/** The exercise as its own sets show it: those were as tired as the next ones will be, so two reps in hand are the most it takes. */
const shown = (x: Exercise): Exercise => ({ ...x, rir: Math.min(spare(x), 2) });
/** No weight is under nothing, and no help is a weight. */
const within = (x: Exercise, kg: number): number => (x.k === 'as' ? Math.min(0, kg) : Math.max(0, kg)) || 0;

/**
 * Whether the last set goes on past its number: where the card takes it to
 * failure or beyond, or to all the clean reps there are. A note that names the
 * limit week means that week alone, and a deload never does.
 */
const allOut = (x: Exercise, w: number): boolean =>
  /last set/i.test(x.t) && phaseOf(w) !== 'deload' && (phaseOf(w) === 'limit' || !/limit week/i.test(x.t));

/** How many reps a max is good for at a weight, by the same estimate as `e1rm`. */
const repsOf = (max: number, kg: number): number => 30 * (max / kg - 1);
/** Whether weights can be told apart by an estimated max: not for holds, steps and bare bodyweight, nor where the body lifted was never weighed. */
const estimates = (x: Exercise, body: number | null): body is number => body != null && x.lo != null && !KINDS[x.k].bw && !KINDS[x.k].sec && x.k !== 'st';

/**
 * The reps asked of set `i` at the weight it is at, `L` being the card as it
 * stands. At the target's weight they are the target's. At one of its own, what
 * makes it worth as much as that, or as the best set before it: fewer at a
 * heavier weight, more at a lighter one, as far as the range goes. A working
 * weight heavier than the target's starts from the bottom of the range.
 */
export function repsAt(ctx: Ctx, x: Exercise, t: Target, L: Sets, i: number): number | null {
  const j = Math.min(i, (t.n ?? x.s) - 1); // one added past the plan is asked for what the last planned one is
  const r = t.r[j];
  const to = t.k?.[j] ?? t.kg;
  const kg = kgAt(L, i);
  if (r == null || kg == null || kg === to) return r;
  const body = onBody(x) ? bodyweightAt(ctx, undefined) : 0;
  const before = L.r.slice(0, i).flatMap((v, n) => (v ? [{ kg: kgAt(L, n)!, r: v }] : []));
  if (to == null || !estimates(x, body)) return (to == null ? before.some((b) => b.kg < kg) : kg > to) ? x.lo : r;
  const max = Math.max(e1rm(to + body, r), ...before.map((b) => e1rm(b.kg + body, b.r)));
  const as = Math.ceil(repsOf(max, kg + body) - 1e-9);
  return kg > to ? Math.min(x.lo!, Math.max(L.k?.[i] == null ? x.lo! : 1, as)) : Math.max(r, Math.min(x.hi!, as));
}

/**
 * The weight for the sets still to come, after one that left its range: what
 * that set's estimated max gives for the bottom of it. Heavier after one past
 * the top; lighter after one under it, where the others would by the same
 * measure end more than a rep short too. Null where the weight is right, or
 * where nobody can say.
 */
export function fromHere(ctx: Ctx, x: Exercise, L: Sets): number | null {
  const i = L.r.findLastIndex((v) => v != null);
  const body = onBody(x) ? bodyweightAt(ctx, undefined) : 0;
  const at = i < 0 ? null : kgAt(L, i);
  if (at == null || !estimates(x, body)) return null;
  const now = L.kg ?? at;
  const max = e1rm(at + body, L.r[i]!);
  if (L.r[i]! > x.hi!) {
    const kg = startKg(shown(x), max, body);
    return kg > Math.max(at, now) ? kg : null;
  }
  if (L.r[i]! >= x.lo! || repsOf(max, now + body) > x.lo! - 1.01) return null;
  const kg = startKg(shown(x), max, body, Math.round);
  return kg < now && (kg || onBody(x)) ? kg : null;
}

/** The target of the first week an exercise is on its day, `w0`. */
function first(ctx: Ctx, x: Exercise, c: number, w0: number): Target {
  const k = KINDS[x.k];
  // Trained before, in this cycle or another: its last full week is what there is to beat.
  const was = history(ctx, x.mv).filter((p) => order(p.c, p.w, 0) < order(c, w0, 0) && phaseOf(p.w) !== 'deload').at(-1);
  const when = was && (was.c === c ? `week ${was.w}` : `cycle ${was.c}`);
  const body = onBody(x) ? bodyweightAt(ctx, was?.t) : 0;
  if (was && (k.bw || k.sec || (was.x.lo === x.lo && was.x.hi === x.hi))) {
    const s = next(x, was.e, body);
    return { ...s, why: `${(s.kg ?? 0) < (mainOf(was.e, x.s) ?? 0) ? 'After' : 'Beat'} ${when}: ${lower(s.why)}` };
  }
  if (was?.e.kg != null) {
    // In another rep range: the weight its estimated max gives for this one.
    const known = x.k !== 'st' && body != null;
    return {
      kg: known ? startKg(x, was.m || e1rm(was.e.kg + body, was.x.lo!), body) : was.e.kg,
      r: fill(x.s, x.lo),
      why: known ? `Worked out from ${when} for ${x.lo} reps, ${short(x)}` : `The weight of ${when}`,
    };
  }
  if (k.bw) return { kg: null, r: fill(x.s, null), why: 'As many clean reps as you can' };
  if (k.sec) return { kg: null, r: fill(x.s, x.lo), why: `Hold ${x.lo} seconds` };
  if (x.k === 'bx') return { kg: 0, r: fill(x.s, x.lo), why: `Bodyweight first: add weight once every set reaches ${x.hi}` };
  if (x.k === 'as') return { kg: null, r: fill(x.s, x.lo), why: `Set the help so that you could do ${x.lo! + spare(x)}, do ${x.lo}, then log it` };
  const from = startFrom(ctx, x, order(c, w0, x.day));
  if (from) return { kg: startKg(x, from.e), r: fill(x.s, x.lo), why: `Start weight ${from.src}, ${short(x)}` };
  // One number, as in 20 steps: that is the weight's whole job. Many short sets have one too, but start far from failure, and say so.
  const fixed = x.lo === x.hi && x.rir == null;
  const why = fixed ? `Find a weight you can finish ${x.lo}${unitOf(x)} with`
    : x.s === 1 && allOut(x, w0) ? `Find a weight for ${x.lo}–${x.hi} reps, do all you can`
    : `Find a weight you could do ${x.lo! + spare(x)} times, do ${x.lo}`;
  return { kg: null, r: fill(x.s, x.lo), why: `${why}, then log it` };
}

/**
 * What to do after a session. Every set goes on from the weight it was done
 * at, those at one weight together (`level`), and two things are read across
 * them. A heavier set that was too heavy for the range counts for the reps it
 * was worth at the weight of the others, unless that is well past the range,
 * and a lighter one that has caught up goes on with them. And what a set can
 * take, the fresher ones before it can too. `body` is what the body weighs
 * where it is lifted too, null where nobody knows.
 */
export function next(x: Exercise, b: Sets & { proj?: boolean }, body: number | null = 0): Target {
  const most = mainOf(b, x.s);
  // No rep at a weight of its own says nothing of that weight, nor of the others'. Of the sets added that day only a heavier one counts.
  const sets = (b.r ?? []).map((v, i) => ({ r: v || b.k?.[i] == null ? v : null, kg: kgAt(b, i) })).filter((s, i) => i < x.s || (s.r && s.kg! > most!));
  const r = sets.map((s) => s.r);
  // A set not done was meant for the weight box, unless the others had to go lighter than that.
  const at = Array.from({ length: Math.max(x.s, r.length) }, (_, i) => (r[i] == null ? Math.min(b.kg ?? most!, most!) : (sets[i].kg ?? most!)));
  if (most == null || at.every((w) => w === most)) return level(x, { ...b, kg: most, r }, body);
  const sized = estimates(x, body);
  const max = (i: number): number => (sized && r[i] ? e1rm(at[i] + body, r[i]!) : 0);
  /** The reps set `i` was worth at a weight. */
  const worth = (i: number, w: number): number => Math.round(repsOf(max(i), w + (body ?? 0)));
  /** The places of the sets at each weight, and what those are asked for next: heavier sets after them may show that they can take a step. */
  const by = new Map([...new Set(at)].map((w) => {
    const own = at.flatMap((v, i) => (v === w ? [i] : []));
    const later = at.map((v, i) => (v > w && i > own.at(-1)! ? max(i) : 0));
    return [w, { own, ...level({ ...x, s: own.length }, { kg: w, r: own.filter((i) => i < r.length).map((i) => r[i]) }, body, Math.max(...later)) }];
  }));
  const to = (w: number): number => by.get(w)!.kg!;
  /** The best set at a weight. */
  const top = (w: number): number => by.get(w)!.own.reduce((a, i) => ((r[i] ?? 0) > (r[a] ?? 0) ? i : a));
  // Where most were too heavy, a lighter weight that goes on from no less leads them.
  const main = to(most) >= most ? most : [...by.keys()].reduce((a, w) => (w < most && to(w) >= to(a) ? w : a), most);
  /** The weight each set goes on from. For a rep past the top of the range at the weight of the others none is changed. */
  const from = at.map((w) => ((w > main ? to(w) > to(main) && (to(w) >= w || worth(top(w), to(main)) > x.hi! + 1) : to(w) < to(main)) ? w : main));
  for (let i = from.length - 2; i >= 0; i--) if (to(from[i]) < to(from[i + 1])) from[i] = from[i + 1];
  const kgs = from.slice(0, x.s).map(to);
  const kg = usual(kgs, to(main))!;
  const out = from.slice(0, x.s).map((w, i) => {
    const g = by.get(w)!;
    if (w === at[i]) return g.r[g.own.indexOf(i)];
    // One that comes over is asked for a rep more than it was worth there, or for the bottom of the range where that weight is new:
    // no more than the one before it at that weight, which is fresher, and no less than the one after.
    const as = g.kg === w || g.kg === at[i] ? worth(i, g.kg) + 1 : 0;
    const j = g.own.filter((n) => n < i).length;
    return Math.max(g.r[j] ?? x.lo!, Math.min(g.r[j - 1] ?? x.hi!, as));
  });
  // Why: what the sets at each weight lead to, and what one too heavy to go on from was worth at the weight of the others.
  const goes = [...new Set(from)].filter((w) => by.get(w)!.own.some((i) => r[i] != null));
  const did = (w: number) => `${kgText(x, w)} × ${by.get(w)!.own.map((i) => r[i]).filter((v) => v != null).join(' · ')}`;
  let why = [...new Set(goes.map((w) => by.get(w)!.why))];
  if (why.length > 1 || !goes.includes(most)) {
    why = why.map((y, i) => `${i ? 'from' : 'From'} ${goes.filter((w) => by.get(w)!.why === y).map(did).join(', ')}: ${lower(y).replace(': ', ', ')}`);
  }
  for (const w of by.keys()) {
    if (from.includes(w) || to(w) >= w) continue;
    const i = top(w);
    why.push(`${kgText(x, w)} × ${r[i]} counts as ${worth(i, from[i])} reps at ${kgText(x, from[i])}`);
  }
  return { kg, r: out, ...(kgs.some((v) => v !== kg) ? { k: kgs.map((v) => (v === kg ? null : v)) } : {}), why: why.join('; ') };
}

/** The double progression of the sets done at one weight. `can` is the most a heavier set after them showed, as an estimated max. */
function level(x: Exercise, b: Pick<Entry, 'kg' | 'r'> & { proj?: boolean }, body: number | null, can = 0): Target {
  const k = KINDS[x.k];
  const n = x.s;
  // Sets the owner took off that day were not asked for: the others decide.
  const asked = Math.min(n, b.r?.length || n);
  const r = Array.from({ length: n }, (_, i) => b.r?.[i] ?? null);
  const hit = r.filter((v): v is number => v != null);
  const helped = x.k === 'as';
  const same = helped ? 'Same help' : 'Same weight';
  if (k.bw) {
    return {
      kg: null,
      r: r.map((v) => (v == null ? (hit.length ? Math.max(...hit) : null) : v + 1)),
      why: 'Beat last week by 1 rep a set',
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
  if (hit.length === asked && hit.every((v) => v >= x.hi!)) {
    if (b.kg == null && b.proj) return { kg: null, r: fill(n, x.hi), why: `Log ${helped ? 'the help' : 'your weight'} to get a target here` };
    if (b.kg == null) return { kg: null, r: fill(n, x.lo), why: `Every set hit ${x.hi}: ${helped ? 'take some help off' : 'go heavier'} and back to ${x.lo}` };
    if (helped && !b.kg) return { kg: 0, r: fill(n, x.hi), why: 'You need no help any more: go on to the one without a machine' };
    const step = within(x, +(b.kg + k.inc).toFixed(2));
    // Every set past the top, as after the rep range came down: one step would leave it too light for weeks.
    const far = body != null && x.k !== 'st' && hit.every((v) => v > x.hi!) ? startKg(shown(x), e1rm(b.kg + body, Math.max(...hit)), body) : step;
    if (far > step) return { kg: far, r: fill(n, x.lo), why: `Every set went past ${x.hi}: worked out again for ${x.lo} reps, ${short(shown(x))}` };
    // 2.5 kg is a fifth of a light dumbbell. The reps go on past the top until they pay for such a step: one short of the bottom there.
    const was = b.kg + (body ?? 0);
    const need = x.k !== 'st' && x.lo! < x.hi! && body != null && was > 0 ? Math.ceil(30 * ((1 + k.inc / was) * (1 + x.lo! / 30) - 1) - 1.001) : 0;
    if (Math.min(...hit) < need && repsOf(can, step + (body ?? 0)) < x.lo! - 1) {
      return {
        kg: b.kg,
        r: r.map((v) => (v == null ? x.hi : v < need ? v + 1 : v)),
        why: `Every set hit ${x.hi}, but ${fmt(k.inc)} kg is ${Math.round((100 * k.inc) / was)}% more: go on to ${need} reps first`,
      };
    }
    return {
      kg: step,
      r: fill(n, x.lo),
      why: `Every set hit ${x.hi}${unitOf(x)}: ${helped ? `take ${fmt(step - b.kg)} kg of help off` : `add ${fmt(k.inc)} kg`}, back to ${x.lo}`,
    };
  }
  if (hit.some((v) => v < x.lo!)) {
    // Not even the best set within a rep of the range: the weight is too heavy, and more weeks at it would not change that.
    // To the nearest step, as the one below can be far too light where the weight is small.
    const best = Math.max(...hit);
    const less = best < x.lo! - 1 && b.kg != null && body != null && x.k !== 'st' ? startKg(shown(x), e1rm(b.kg + body, best), body, Math.round) : null;
    if (less != null && less < b.kg! && (less || onBody(x))) {
      return { kg: less, r: fill(n, x.lo), why: `Too heavy for ${x.lo} reps, so worked out again, ${short(shown(x))}` };
    }
    return { kg: b.kg, r: fill(n, x.lo), why: `${same} until every set reaches ${x.lo}` };
  }
  return {
    kg: b.kg,
    // One not typed before others is asked for what the first of those is.
    r: r.map((_, i) => r.slice(i).find((v) => v != null) ?? null).map((v) => (v == null ? x.lo : Math.max(v, Math.min(x.hi!, v + 1)))),
    why: `${same}, ${x.lo === x.hi ? 'finish every set' : '1 more rep a set'}`,
  };
}

/** The sets an exercise asks for in a week: half of them in a deload, and fewer where the owner took some off that day. */
const setsIn = (x: Exercise, w: number, L?: Entry | null): number => {
  const n = phaseOf(w) === 'deload' ? Math.ceil(x.s / 2) : x.s;
  return Math.min(n, L?.r?.length || n);
};

function deload(x: Exercise, b: Sets, body: number | null): Target {
  const n = Math.ceil(x.s / 2);
  const k = KINDS[x.k];
  const kg = mainOf(b, x.s);
  return {
    kg: kg == null ? kg : Math.min(kg, next(x, b, body).kg ?? kg), // not at a weight that was too heavy
    n,
    r: Array.from({ length: x.s }, (_, i) => (i < n && !k.bw ? x.lo : null)),
    why: `Deload: ${n} of ${x.s} sets, ${k.bw || k.sec ? 'keep them easy' : 'stop 3 reps short'}`,
  };
}

/** The six weeks of a block for one exercise. */
export function plan(ctx: Ctx, x: Exercise, c: number, w0: number): Target[] {
  const out: Target[] = [];
  const body = onBody(x) ? bodyweightAt(ctx, '9999') : 0; // the latest there is
  let b: Sets & { proj?: boolean } = { kg: null, r: [] };
  // Swapped in, or added, after the first week: there is no week before to go on from.
  const isNew = (w: number) => w === w0 || (!!b.proj && !dayList(w - 1, x.day, c).some((y) => y.id === x.id));
  for (let i = 0; i < 6; i++) {
    const s: Target = i === 5 ? deload(x, b, body) : isNew(w0 + i) ? first(ctx, x, c, w0 + i) : next(x, b, body);
    out.push(allOut(x, w0 + i) ? { ...s, up: true } : s);
    const L = got(ctx, c, x, w0 + i);
    b = L ? { ...L, kg: L.kg ?? s.kg } : { ...s, proj: true };
  }
  return out;
}

export const targetFor = (ctx: Ctx, x: Exercise, c: number, w: number): Target =>
  plan(ctx, x, c, blockStart(w))[w - blockStart(w)];

/* ------------------------------------------------- around the sets --- */

/** To the nearest step a weight goes up in, never under one step. */
const nearest = (kg: number, step: number): number => Math.max(step, Math.round(kg / step) * step);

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
  if (x.k === 'bx') return 0;
  if (x.k === 'as') return kg - 10;
  const step = KINDS[x.k].rnd;
  return /run the rack/i.test(x.t) ? Math.max(step, kg - step) : nearest(kg * 0.725, step);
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
  if (x.k === 'bx' && n) return `bodyweight × 6, then ${fmt(nearest(kg / 2, KINDS.bx.rnd))} kg × 3`;
  if (x.k === 'as') return n ? `${kgText(x, kg - 20)} × 6` : '';
  return RAMPS[n].map(([part, reps]) => `${fmt(nearest(kg * part, KINDS[x.k].rnd))} kg × ${reps}`).join(', then ');
}

/* -------------------------------------------------------------- text --- */

export function tgtText(x: Exercise, s: Target): string {
  const k = KINDS[x.k];
  const n = s.n || x.s;
  const r = s.r.slice(0, n);
  const rs = r.every((v) => v == null)
    ? (k.bw ? 'max clean reps' : '')
    : r.map((v) => (v == null ? '?' : v)).join(' · ') + (s.up ? '+' : '') + unitOf(x);
  if (k.bw || k.sec) {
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

export function logText(x: Exercise, L: Entry): string {
  const k = KINDS[x.k];
  const at = (kg: number | null) => (k.bw || k.sec || kg == null ? '' : `${kgText(x, kg)} × `);
  const done = { ...L, k: L.k?.filter((_, i) => L.r[i] != null), r: (L.r ?? []).filter((v) => v != null) };
  const out = runs(done).map((s) => at(s.kg) + s.r.join(' · ') + unitOf(x));
  if (!out.length) out.push(at(L.kg) + (L.d ? 'done, reps not counted' : 'no reps logged'));
  for (const s of L.dr ?? []) if (s.r != null) out.push(s.kg == null ? `${afterName(x)} + ${s.r}` : `drop to ${at(s.kg)}${s.r}`);
  return out.join(', ');
}

/** A block-table cell: what was logged, or the target in its place. */
export function cell(x: Exercise, e: Entry | Target, sug = false): string {
  const k = KINDS[x.k];
  const t = e as Target;
  const all = e.r ?? [];
  // A target's own sets; or every set logged, the added ones too, and a planned one left out as a dash.
  const n = sug ? t.n || x.s : Math.max(x.s, all.findLastIndex((v) => v != null) + 1);
  const at = (kg: number | null) => (k.bw || k.sec ? '' : kg == null ? (sug ? '?' : '') : !onBody(x) ? fmt(kg) : kg ? `${kg > 0 ? '+' : '−'}${fmt(Math.abs(kg))}` : 'BW');
  const sets = all.slice(0, n).every((v) => v == null)
    ? [[at(e.kg), sug && k.bw ? 'max' : '']]
    : runs(e, n).map((s, i, rs) => [at(s.kg), s.r.map((v) => v ?? '–').join('/') + (sug && t.up && i === rs.length - 1 ? '+' : '') + (k.sec ? ' s' : '')]);
  const out = sets.map((s) => s.filter(Boolean).join(' × ')).filter(Boolean);
  for (const s of (sug ? null : (e as Entry).dr) ?? []) if (s.r != null) out.push(s.kg == null ? `+${s.r}` : `↓ ${at(s.kg)} × ${s.r}`);
  return (sug && t.n ? 'deload ' : '') + (out.join(', ') || (!sug && (e as Entry).d ? '✓' : '–'));
}

/** What was logged the last time the movement was trained, wherever that was. */
export function lastLog(ctx: Ctx, x: Exercise, c: number, w: number): string {
  const was = trained(ctx, x.mv).filter((p) => order(p.c, p.w, p.day) < order(c, w, x.day)).at(-1);
  return was ? `${was.c === c ? '' : `cycle ${was.c} `}week ${was.w}, ${logText(was.x, was.e)}${was.e.n ? ` (${was.e.n})` : ''}` : '';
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
  if (k.bw) return is('Total reps', 'reps', total);
  if (kind === 'st') return is('Weight per dumbbell', 'kg');
  if (!body) return is('Estimated one-rep max', 'kg');
  return bodyweightAt(ctx, undefined) == null
    ? is('Total reps', 'reps', `${total} Log your bodyweight below and it becomes an estimated max.`)
    : is('Estimated max, bodyweight included', 'kg');
}

/** Order of two sessions in the program: cycle, then week, then day. */
const order = (c: number, w: number, d: number): number => (c * 100 + w) * 10 + d;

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

/** The same sessions with what each measures, but for those that logged neither a weight nor a rep. */
export function history(ctx: Ctx, mv?: string): Point[] {
  return trained(ctx, mv).flatMap((p) => {
    const { x, e: L } = p;
    if (L.kg == null && !typed(L.r ?? [])) return [];
    const k = KINDS[x.k];
    // The sets that measure strength: done, and not lighter than the working weight.
    const sets = (L.r ?? []).flatMap((r, i) => (r && !lighter(L, i) ? [{ r, kg: kgAt(L, i), i }] : []));
    // Total reps count the planned sets only: a set added one week is not a
    // gain in strength, nor is leaving it out the next a loss.
    const total = () => sets.reduce((a, b) => a + (b.i < x.s ? b.r : 0), 0);
    const top = (of: (b: { r: number; kg: number | null }) => number) => Math.max(0, ...sets.map(of));
    let metric: number;
    if (k.sec) metric = top((b) => b.r);
    else if (k.bw) metric = total();
    else if (x.k === 'st') metric = Math.max(L.kg ?? 0, top((b) => b.kg ?? 0));
    else if (onBody(x)) {
      const bw = bodyweightAt(ctx, p.t);
      // How much a machine helped was not written down: nothing to say of strength.
      metric = bw == null ? total() : top((b) => (b.kg == null && x.k === 'as' ? 0 : e1rm(bw + (b.kg ?? 0), b.r)));
    } else metric = top((b) => (b.kg == null ? 0 : e1rm(b.kg, b.r)));
    return [{ ...p, m: Math.round(metric * 10) / 10 }];
  });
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
      for (const s of L.dr ?? []) t += (s.kg ?? kgAt(L, L.r.length - 1) ?? 0) * (s.r ?? 0);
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

/** The session after the last one logged, in program order. */
export function nextUp(ctx: Ctx): { c: number; w: number; d: number } {
  let best: [number, number, number] | null = null;
  for (const [key, raw] of Object.entries(ctx.docs)) {
    const m = /^s:c(\d+)-w(\d+)-d(\d)$/.exec(key);
    if (!m) continue;
    const s = raw as Session;
    if (!s.f && !Object.values(s.x ?? {}).some(worked)) continue;
    const t: [number, number, number] = [+m[1], +m[2], +m[3]];
    if (!best || order(...t) > order(...best)) best = t;
  }
  if (!best) return { c: 1, w: 1, d: 1 };
  const [c, w, d] = best;
  if (d < 5) return { c, w, d: d + 1 };
  if (w < WEEKS) return { c, w: w + 1, d: 1 };
  return { c: c + 1, w: 1, d: 1 };
}

/* --------------------------------------------------------- the goals --- */

const dayNo = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / 864e5;

/**
 * How fast a measure is changing, a week: the straight line through its
 * check-ins of the last four weeks. Water and food move a day's weight by a
 * kilo either way, so it says nothing of fewer than three of them, or of less
 * than two weeks.
 */
export function trend(ctx: Ctx, key: Measure, now: string): number | null {
  const pts = readings(ctx, key).map(([d, v]) => [dayNo(d) - dayNo(now), v] as const).filter(([d]) => d > -28 && d <= 0);
  if (pts.length < 3 || pts.at(-1)![0] - pts[0][0] < 13) return null;
  const mean = (i: 0 | 1) => pts.reduce((a, p) => a + p[i], 0) / pts.length;
  const [mx, my] = [mean(0), mean(1)];
  return (7 * pts.reduce((a, [x, y]) => a + (x - mx) * (y - my), 0)) / pts.reduce((a, [x]) => a + (x - mx) ** 2, 0);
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
  for (const p of history(ctx)) {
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
