/**
 * Targets and the numbers drawn from the log.
 *
 * The targets are the program's double progression, as the original training
 * log worked them out: start at the bottom of the range, add a rep a set each
 * week at the same weight, and when every set reaches the top, add weight and
 * drop back to the bottom. Every week's target follows the weeks logged before
 * it; a week not yet logged is projected from the target before it.
 *
 * Pure functions of the log, so they run the same in the page and in
 * scripts/test-arete.mjs.
 */
import {
  KINDS, LIFTS, VERSIONS, EX, WEEKS, sessionKey, blockStart, phaseOf, dayList,
  type Exercise, type Lifts,
} from './program.ts';
import { GROUPS, groupsOf } from './moves.ts';

/** One exercise as logged: the working weight and the reps of each set. */
export interface Entry {
  kg: number | null;
  r: (number | null)[];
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
  /** First and last set logged, ms since epoch: the session's length. */
  a?: number;
  b?: number;
  /** Marked complete. */
  f?: boolean;
}
/** A body check-in, filed as `b:YYYY-MM-DD`. */
export interface Check {
  bw?: number | null;
  wa?: number | null;
  u?: string;
}
export type Docs = Record<string, unknown>;

export interface Ctx {
  docs: Docs;
  lifts: Lifts;
}

export interface Target {
  kg: number | null;
  r: (number | null)[];
  why: string;
  /** Deload: how many of the sets to do. */
  n?: number;
  /** Projected from a target rather than from a logged week. */
  proj?: boolean;
}

/* ------------------------------------------------------------ helpers -- */

export const fmt = (n: number | null | undefined): string => (n == null ? '' : String(+(+n).toFixed(2)));
const fill = <T>(n: number, v: T): T[] => Array.from({ length: n }, () => v);
export const rirOf = (x: Exercise): number => x.rir ?? KINDS[x.k].rir;
const floorTo = (v: number, r: number): number => Math.floor(v / r + 1e-9) * r;
export const unitOf = (x: Exercise): string => (KINDS[x.k].sec ? ' s' : x.k === 'st' ? ' steps' : '');
export const rng = (x: Exercise): string =>
  x.lo == null ? 'failure' : (x.lo === x.hi ? String(x.lo) : `${x.lo}–${x.hi}`) + unitOf(x);
const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

export function session(ctx: Ctx, key: string): Session | null {
  const s = ctx.docs[key];
  return s && typeof s === 'object' ? (s as Session) : null;
}

/** The exercise as logged that week, or null when nothing was typed. */
export function got(ctx: Ctx, c: number, x: Exercise, w: number): Entry | null {
  const L = session(ctx, sessionKey(c, w, x.day))?.x?.[x.id];
  return L && (L.kg != null || L.d || (L.r ?? []).some((v) => v != null)) ? L : null;
}

const typed = (r: readonly (number | null)[]): number => r.filter((v) => v != null).length;

/** Whether an entry holds anything. A set added and still empty is nothing yet. */
export const logged = (L: Entry | null | undefined): boolean =>
  !!L && (L.kg != null || !!L.d || !!L.n || typed(L.r ?? []) > 0);

/** Sets done: the `n` planned, all of them where marked done as planned, and any the owner added after them. */
const setsDone = (L: Entry | null, n: number): number => {
  const r = L?.r ?? [];
  return L?.d ? n + typed(r.slice(n)) : typed(r);
};

/** The start weight's estimated one-rep max, from the owner's numbers. */
export function startE(ctx: Ctx, x: Exercise): number | null {
  if (!x.base) return null;
  const e = ctx.lifts[x.base.lift]?.e;
  return e ? e * x.base.ratio : null;
}

function startSrc(x: Exercise): string {
  const lift = LIFTS.find((l) => l.key === x.base!.lift)!;
  return (x.base!.ratio === 1 ? 'from your ' : 'est. from your ') + lower(lift.name) + (x.base!.why ? `, ${x.base!.why}` : '');
}

/* ------------------------------------------------------------ targets -- */

function first(ctx: Ctx, x: Exercise, c: number, w0: number): Target {
  const k = KINDS[x.k];
  if (c > 1) {
    // A new cycle starts from the last beast-mode week logged in the one
    // before ("start from your week 5 weights and beat them").
    for (let w = w0 + 4; w >= w0; w--) {
      const L = got(ctx, c - 1, x, w);
      if (L) {
        const s = next(x, { kg: L.kg, r: L.r ?? [] });
        s.why = `Beat cycle ${c - 1}: ${lower(s.why)}`;
        return s;
      }
    }
  }
  if (k.bw) return { kg: null, r: fill(x.s, null), why: 'Max clean reps, stop 2 short this week' };
  if (k.sec) return { kg: null, r: fill(x.s, x.lo), why: `Hold ${x.lo} seconds` };
  if (x.k === 'bx') return { kg: 0, r: fill(x.s, x.lo), why: `Bodyweight first: add weight once every set reaches ${x.hi}` };
  const e = startE(ctx, x);
  if (e) {
    const kg = floorTo(e / (1 + (x.lo! + Math.max(2, rirOf(x) + 1)) / 30), k.rnd);
    return { kg, r: fill(x.s, x.lo), why: `Start weight ${startSrc(x)}, 2 reps short of failure` };
  }
  if (x.lo === x.hi) {
    return { kg: null, r: fill(x.s, x.lo), why: `Find a weight you can finish ${x.lo}${unitOf(x)} with, then log it` };
  }
  return { kg: null, r: fill(x.s, x.lo), why: `Find a weight for ${x.lo} reps with 2 left in the tank, then log it` };
}

export function next(x: Exercise, b: { kg: number | null; r: (number | null)[]; proj?: boolean }): Target {
  const k = KINDS[x.k];
  const n = x.s;
  const r = Array.from({ length: n }, (_, i) => (b.r && b.r[i] != null ? b.r[i] : null));
  const hit = r.filter((v): v is number => v != null);
  if (k.bw) {
    return {
      kg: null,
      r: r.map((v) => (v == null ? (hit.length ? Math.max(...hit) : null) : v + 1)),
      why: 'Beat last week by 1 rep a set',
    };
  }
  if (k.sec) {
    const top = hit.length === n && hit.every((v) => v >= x.hi!);
    return {
      kg: null,
      r: r.map((v) => Math.min(x.hi!, (v == null ? x.lo! : v) + 5)),
      why: top ? `Keep the ${x.hi}-second holds` : 'Add 5 seconds to each hold',
    };
  }
  if (hit.length === n && hit.every((v) => v >= x.hi!)) {
    if (b.kg == null && b.proj) return { kg: null, r: fill(n, x.hi), why: 'Log your weight to get a target here' };
    if (b.kg == null) return { kg: null, r: fill(n, x.lo), why: `Every set hit ${x.hi}: go heavier and back to ${x.lo}` };
    return {
      kg: +(b.kg + k.inc).toFixed(2),
      r: fill(n, x.lo),
      why: `Every set hit ${x.hi}${unitOf(x)}: add ${fmt(k.inc)} kg, back to ${x.lo}`,
    };
  }
  if (hit.some((v) => v < x.lo!)) return { kg: b.kg, r: fill(n, x.lo), why: `Same weight until every set reaches ${x.lo}` };
  return {
    kg: b.kg,
    r: r.map((v) => (v == null ? x.lo : Math.min(x.hi!, v + 1))),
    why: x.lo === x.hi ? 'Same weight, finish every set' : 'Same weight, 1 more rep a set',
  };
}

function deload(x: Exercise, b: { kg: number | null }): Target {
  const n = Math.ceil(x.s / 2);
  const k = KINDS[x.k];
  return {
    kg: b.kg,
    n,
    r: Array.from({ length: x.s }, (_, i) => (i < n && !k.bw ? x.lo : null)),
    why: `Deload: ${n} of ${x.s} sets, ${k.bw || k.sec ? 'keep them easy' : 'stop 3 reps short'}`,
  };
}

/** The six weeks of a block for one exercise. */
export function plan(ctx: Ctx, x: Exercise, c: number, w0: number): Target[] {
  const out: Target[] = [];
  let b: (Target & { proj?: boolean }) | { kg: number | null; r: (number | null)[] } = { kg: null, r: [] };
  for (let i = 0; i < 6; i++) {
    const s: Target = i === 0 ? first(ctx, x, c, w0) : i === 5 ? deload(x, b) : next(x, b);
    out.push(s);
    const L = got(ctx, c, x, w0 + i);
    b = L ? { kg: L.kg != null ? L.kg : s.kg, r: L.r ?? [] } : { ...s, proj: true };
  }
  return out;
}

export const targetFor = (ctx: Ctx, x: Exercise, c: number, w: number): Target =>
  plan(ctx, x, c, blockStart(w))[w - blockStart(w)];

/* -------------------------------------------------------------- text --- */

export function tgtText(x: Exercise, s: Target): string {
  const k = KINDS[x.k];
  const n = s.n || x.s;
  const r = s.r.slice(0, n);
  const rs = r.every((v) => v == null)
    ? (k.bw ? 'max clean reps' : '')
    : r.map((v) => (v == null ? '?' : v)).join(' · ') + unitOf(x);
  if (k.bw || k.sec) {
    return s.n ? `${n} easy ${n === 1 ? 'set' : 'sets'}${rs && rs !== 'max clean reps' ? `: ${rs}` : ''}` : rs;
  }
  const kg = s.kg == null ? 'Your weight' : x.k === 'bx' ? (s.kg ? `+${fmt(s.kg)} kg` : 'Bodyweight') : `${fmt(s.kg)} kg`;
  return kg + (rs ? ` × ${rs}` : '');
}

export function logText(x: Exercise, L: Entry): string {
  const k = KINDS[x.k];
  const r = (L.r ?? []).filter((v) => v != null);
  const kg = k.bw || k.sec || L.kg == null
    ? ''
    : x.k === 'bx' ? (L.kg ? `+${fmt(L.kg)} kg × ` : 'bodyweight × ') : `${fmt(L.kg)} kg × `;
  return kg + (r.length ? r.join(' · ') + unitOf(x) : L.d ? 'done, reps not counted' : 'no reps logged');
}

/** A block-table cell: what was logged, or the target in its place. */
export function cell(x: Exercise, e: Entry | Target, sug = false): string {
  const k = KINDS[x.k];
  const t = e as Target;
  const all = e.r ?? [];
  // A target's own sets; or every set logged, the added ones too, and a planned one left out as a dash.
  const r = all.slice(0, sug ? t.n || x.s : Math.max(x.s, all.findLastIndex((v) => v != null) + 1));
  const rs = r.every((v) => v == null) ? (sug && k.bw ? 'max' : '') : r.map((v) => (v == null ? '–' : v)).join('/');
  const kg = k.bw || k.sec ? '' : e.kg == null ? (sug ? '?' : '') : x.k === 'bx' ? (e.kg ? `+${fmt(e.kg)}` : 'BW') : fmt(e.kg);
  const out = (kg && rs ? `${kg} × ${rs}` : kg || rs) + (k.sec && rs ? ' s' : '');
  return (sug && t.n ? 'deload ' : '') + (out || (!sug && (e as Entry).d ? '✓' : '–'));
}

export function lastLog(ctx: Ctx, x: Exercise, c: number, w: number): string {
  const w0 = blockStart(w);
  for (let k = w - 1; k >= w0; k--) {
    const L = got(ctx, c, x, k);
    if (L) return `week ${k}, ${logText(x, L)}`;
  }
  if (c > 1) {
    for (let k = w0 + 5; k >= w0; k--) {
      const L = got(ctx, c - 1, x, k);
      if (L) return `cycle ${c - 1} week ${k}, ${logText(x, L)}`;
    }
  }
  return '';
}

/* -------------------------------------------------------- the record --- */

/** Estimated one-rep max (Epley). Comparable across weeks of one lift. */
export const e1rm = (kg: number, reps: number): number => (reps <= 1 ? kg : kg * (1 + reps / 30));

/** The latest bodyweight on or before a day, else the earliest on record. */
export function bodyweightAt(ctx: Ctx, day: string | undefined): number | null {
  const checks = Object.entries(ctx.docs)
    .filter(([k, v]) => k.startsWith('b:') && (v as Check)?.bw)
    .map(([k, v]) => [k.slice(2), (v as Check).bw!] as const)
    .sort((a, b) => a[0].localeCompare(b[0]));
  if (!checks.length) return null;
  const before = day ? checks.filter(([d]) => d <= day) : [];
  return (before.at(-1) ?? checks[0])[1];
}

export interface Point {
  c: number;
  w: number;
  day: number;
  id: string;
  /** The day trained. */
  t?: string;
  kg: number | null;
  r: number[];
  /** What the chart plots: an estimated max, total reps, or the longest hold. */
  m: number;
  /** Weight times reps, summed. */
  vol: number;
}
/** What a movement's progress is measured in. */
export function metricOf(mv: string): { label: string; unit: string } {
  const x = Object.values(EX).find((e) => e.mv === mv);
  const k = x ? KINDS[x.k] : KINDS.mc;
  if (k.sec) return { label: 'Longest hold', unit: 's' };
  if (k.bw) return { label: 'Total reps', unit: 'reps' };
  if (x?.k === 'st') return { label: 'Weight per dumbbell', unit: 'kg' };
  return { label: x?.k === 'bx' ? 'Estimated max, bodyweight included' : 'Estimated one-rep max', unit: 'kg' };
}

/** Every logged session of a movement, across both versions and every cycle, in order. */
export function history(ctx: Ctx, mv: string): Point[] {
  const out: Point[] = [];
  for (const [key, raw] of Object.entries(ctx.docs)) {
    const m = /^s:c(\d+)-w(\d+)-d(\d)$/.exec(key);
    if (!m) continue;
    const s = raw as Session;
    for (const x of dayList(+m[2], +m[3], +m[1])) {
      if (x.mv !== mv) continue;
      const L = s.x?.[x.id];
      const r = (L?.r ?? []).filter((v): v is number => v != null);
      if (!L || (!r.length && L.kg == null)) continue;
      const k = KINDS[x.k];
      // Total reps count the planned sets only: a set added one week is not a
      // gain in strength, nor is leaving it out the next a loss.
      const total = () => (L.r ?? []).slice(0, x.s).reduce<number>((a, b) => a + (b ?? 0), 0);
      let metric: number;
      if (k.sec) metric = r.length ? Math.max(...r) : 0;
      else if (k.bw) metric = total();
      else if (x.k === 'st') metric = L.kg ?? 0;
      else if (x.k === 'bx') {
        const bw = bodyweightAt(ctx, s.t);
        metric = bw == null ? total() : e1rm(bw + (L.kg ?? 0), r.length ? Math.max(...r) : 0);
      } else metric = L.kg != null && r.length ? e1rm(L.kg, Math.max(...r)) : 0;
      out.push({
        c: +m[1], w: +m[2], day: x.day, id: x.id, t: s.t, kg: L.kg, r, m: Math.round(metric * 10) / 10,
        vol: (L.kg ?? 0) * r.reduce((a, b) => a + b, 0),
      });
    }
  }
  return out.sort((a, b) => a.c - b.c || a.w - b.w || a.day - b.day);
}

/** Order of two sessions in the program: cycle, then week, then day. */
const order = (c: number, w: number, d: number): number => (c * 100 + w) * 10 + d;

/** The best a movement had reached before this session, or null if never logged. */
export function bestBefore(ctx: Ctx, mv: string, c: number, w: number, d: number): number | null {
  const h = history(ctx, mv).filter((p) => order(p.c, p.w, p.day) < order(c, w, d) && p.m > 0);
  return h.length ? Math.max(...h.map((p) => p.m)) : null;
}

/** Working sets logged per muscle group in one week. */
export function volume(ctx: Ctx, c: number, w: number): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(GROUPS.map((g) => [g.key, 0]));
  for (let d = 1; d <= 5; d++) {
    for (const x of dayList(w, d, c)) {
      const sets = setsDone(got(ctx, c, x, w), phaseOf(w) === 'deload' ? Math.ceil(x.s / 2) : x.s);
      if (!sets) continue;
      for (const g of groupsOf(x.mv)) out[g] += sets;
    }
  }
  return out;
}

/** Working sets the program plans per muscle group in one week of a cycle. */
export function plannedVolume(w: number, c: number): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(GROUPS.map((g) => [g.key, 0]));
  const deload = phaseOf(w) === 'deload';
  for (let d = 1; d <= 5; d++) {
    for (const x of dayList(w, d, c)) {
      const sets = deload ? Math.ceil(x.s / 2) : x.s;
      for (const g of groupsOf(x.mv)) out[g] += sets;
    }
  }
  return out;
}

/** Weight moved in a week: kilograms times reps, weighted lifts only. */
export function tonnage(ctx: Ctx, c: number, w: number): number {
  let t = 0;
  for (let d = 1; d <= 5; d++) {
    for (const x of dayList(w, d, c)) {
      const L = got(ctx, c, x, w);
      if (!L || !L.kg || KINDS[x.k].bw || KINDS[x.k].sec) continue;
      t += L.kg * (L.r ?? []).reduce<number>((a, b) => a + (b ?? 0), 0);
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

/** Sets logged in one session of those the program asks for, and how many were added on top. */
export function sessionSets(ctx: Ctx, c: number, w: number, d: number): { done: number; planned: number; extra: number } {
  const deload = phaseOf(w) === 'deload';
  const out = { done: 0, planned: 0, extra: 0 };
  for (const x of dayList(w, d, c)) {
    const n = deload ? Math.ceil(x.s / 2) : x.s;
    const s = setsDone(got(ctx, c, x, w), n);
    out.planned += n;
    out.done += Math.min(n, s);
    out.extra += Math.max(0, s - n);
  }
  return out;
}

/**
 * The program's recovery check: if the first lift of a day went down two
 * sessions in a row, skip that day's finisher for a week. Intro and deload
 * weeks are left out, since both are meant to be lighter.
 */
export function recoveryFlag(ctx: Ctx, c: number, w: number, d: number): boolean {
  const x = dayList(w, d, c)[0];
  if (!x) return false;
  const pts = history(ctx, x.mv).filter(
    (p) => p.id === x.id && order(p.c, p.w, p.day) < order(c, w, d) && phaseOf(p.w) === 'beast' && p.m > 0,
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
    const any = s.f || Object.values(s.x ?? {}).some((L) => L && (L.kg != null || L.d || (L.r ?? []).some((v) => v != null)));
    if (!any) continue;
    const t: [number, number, number] = [+m[1], +m[2], +m[3]];
    if (!best || order(...t) > order(...best)) best = t;
  }
  if (!best) return { c: 1, w: 1, d: 1 };
  const [c, w, d] = best;
  if (d < 5) return { c, w, d: d + 1 };
  if (w < WEEKS) return { c, w: w + 1, d: 1 };
  return { c: c + 1, w: 1, d: 1 };
}

/** Which version and focus a week and day belong to. */
export function dayInfo(w: number, d: number) {
  const v = w <= 6 ? 'A' : 'B';
  return { v, focus: VERSIONS[v].focus[d - 1], vol: VERSIONS[v].vol[d - 1] } as const;
}
