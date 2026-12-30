/**
 * The coach: what the page itself sees in the log and says of it, and what a
 * language model is told of it.
 *
 * What a set, a workout and the whole log show is found by rule and said in the
 * page's own words: on top of the day (`brief`), on every card after every set
 * (`cue`) and at the end of the day (`review`). So it is there at once, with no
 * signal too, and whatever becomes of the model.
 *
 * The model reads the whole log after a workout, every note the owner writes
 * beside an exercise or on a workout, and answers questions. Held against the
 * owner's own sets, one guessed the reps to come worse than the page does, so
 * it is never asked for a number. What a note calls for it says in one line,
 * which is made out here and held against the day and the library
 * (`changeOf`): the owner makes the change, with a button. The model runs in
 * the account the log is kept in (edge/coach.js), and is sent the facts below:
 * what was lifted and noted, without a name. A number in its answer that is
 * not among them was made up, and is caught here (`invented`).
 */
import {
  advice, against, bestBefore, blockGoal, bodyweightAt, cameLate, cardKg, comesBack, dayMinutes, fit, fmt, got, history, holds, kgAt, kgText, lasted, lastTime, liftGoal, logText, lower, measure, plannedAt, plannedVolume, record, repsAt, rng, session, sessionSets, sinceLast, stuck, taught, targetFor, tenth, tgtText, tiredAt, trend, unitOf, usual, volume,
  type Ahead, type Aims, type Ctx, type Entry, type LiftGoal, type Point, type Row, type Session, type Versus,
} from './engine.ts';
import { AIMS, DAYS, KINDS, dayList, grouped, phaseOf, sessionKey, type Exercise } from './program.ts';
import { GROUPS, MOVES, swapsFor } from './moves.ts';

/** A session by its place in the program, and the day it was trained. */
export interface Place { c: number; w: number; d: number; t?: string }

/** Every session trained, the first first. */
const trained = (ctx: Ctx): Place[] =>
  [...new Map(history(ctx).map((p) => [sessionKey(p.c, p.w, p.day), { c: p.c, w: p.w, d: p.day, t: p.t }])).values()];
/** The last session trained. */
export const lastTrained = (ctx: Ctx): Place | undefined => trained(ctx).at(-1);
/** The last one that is over: marked complete, or of another day. */
export const lastOver = (ctx: Ctx, now: string): Place | undefined =>
  trained(ctx).findLast((p) => p.t !== now || (session(ctx, sessionKey(p.c, p.w, p.d)) as Session).f);

/** The last time a day was trained before this one, the light weeks left out. */
export const lastOfDay = (ctx: Ctx, at: Place): Place | undefined =>
  trained(ctx).findLast((p) => p.d === at.d && (p.c - at.c || p.w - at.w) < 0 && phaseOf(p.w) !== 'deload');

/** A day by its date: what the coach says is read for days, and "tomorrow" is not. */
const day = (iso?: string): string => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }) : 'some day');
const plain = (s: string): string => s.replaceAll('\u00a0', ' ');
const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim();
/** A note of the owner's as the model is told of it, after what it stands beside; '' for none. */
const noted = (n: string | undefined, before = ', with the note '): string => (n?.trim() ? `${before}“${oneLine(n)}”` : '');
const say = (...parts: (string | false | null | undefined)[]): string => plain(parts.filter(Boolean).join('; '));

/**
 * What can stand out in the sets of an exercise, with the reason, and what helps, which is never other than what the card
 * asks. All of it is said and counted for the model: left to find a reason itself, it took the opposite one as readily.
 */
const SEEN = {
  late: ['the first planned set was a warm-up, lighter than the card asked', 'do the warm-up before the first set and leave it out of the log, so that every set counts'],
  heavy: ['the first set was heavier than the card asked, and the weight had to come down after it', 'start at the weight on the card, which is worked out for all the sets'],
  under: ['no set came near the planned reps, so the weight is still too heavy for them', 'add no weight there yet: stay at the weight on the card and put one more rep on every set first'],
  over: ['every set went past the planned reps, so the weight is too light by now', 'take the next weight as soon as the card gives it'],
  fell: ['the reps fell by a quarter or more from one set to the next at the same weight, most often from too little rest', 'rest a minute longer before the next set'],
} as const;
type Mark = keyof typeof SEEN;
/** Whether the reps fell more from one set to the next than the set before takes out of anybody. */
const sharp = (from: number, to: number): boolean => from - to >= 3 && to <= from * 0.75;
/** The sharpest such fall between two sets at one weight. One done tired after a drop is weaker for that alone; and of seconds and steps, three are nothing. */
function fall(x: Exercise, e: Entry): [from: number, to: number] | null {
  const sets = e.r.flatMap((r, i) => (r && !tiredAt(e, i) ? [{ r, kg: kgAt(e, i) }] : []));
  const all = sets.flatMap((s, i): [number, number][] => (i && sets[i - 1].kg === s.kg && sharp(sets[i - 1].r, s.r) ? [[sets[i - 1].r, s.r]] : []));
  return (!unitOf(x) && all.sort((a, b) => a[1] / a[0] - b[1] / b[0])[0]) || null;
}
/** Whether an exercise can be made heavier: not a hold in seconds, nor the body alone where nothing can be held. */
const grows = (x: Exercise): boolean => !KINDS[x.k].sec && (!KINDS[x.k].bw || !!holds(x));
/** What stood out in the sets of an exercise, and how much: the largest of it is the example to give. `card` is the weight its card asked of the first. */
function seen(x: Exercise, e: Entry, card: number | null): Map<Mark, number> {
  const sets = e.r.flatMap((r, i) => (r && !tiredAt(e, i) ? [{ r, kg: kgAt(e, i) ?? 0 }] : []));
  const out = new Map<Mark, number>();
  if (x.lo == null || x.hi == null || !sets.length) return out;
  const [kgs, reps] = [sets.map((s) => s.kg), sets.map((s) => s.r)];
  const best = Math.max(...reps);
  const fell = fall(x, e);
  if (cameLate(x, e, card)) out.set('late', 1 - kgs[0] / Math.max(...kgs));
  else if (card != null && kgs[0] > card && kgs[0] > kgs.at(-1)!) out.set('heavy', 1 - kgs.at(-1)! / kgs[0]);
  if (best < x.lo - 1) out.set('under', 1 - best / x.lo);
  else if (grows(x) && Math.min(...reps) > x.hi) out.set('over', best / x.hi);
  if (fell) out.set('fell', 1 - fell[1] / fell[0]);
  return out;
}

/** Every exercise done in a session, with what stood out in it. */
const marksOf = (ctx: Ctx, { c, w, d }: Place): Map<Exercise, Map<Mark, number>> => {
  const done = (session(ctx, sessionKey(c, w, d)) as Session | null)?.x;
  return new Map(dayList(w, d, c).flatMap((x) => (done?.[x.id]?.r?.some(Boolean) ? [[x, seen(x, done[x.id], cardKg(ctx, x, c, w))] as const] : [])));
};

/** An exercise the last time before a session, the light weeks left out: they are no measure. */
const before = (ctx: Ctx, x: Exercise, c: number, w: number): Point | undefined =>
  lastTime(history(ctx, x.mv).filter((p) => phaseOf(p.w) !== 'deload'), x, c, w);

/** Whether an exercise needs a minute more between its sets: its reps fell sharply the last time, or do so now. */
export function slower(ctx: Ctx, x: Exercise, c: number, w: number): boolean {
  const [e, was] = [got(ctx, c, x, w), before(ctx, x, c, w)];
  return phaseOf(w) !== 'deload' && !!((e && fall(x, e)) || (was && fall(was.x, was.e)));
}

/**
 * What the coach says on the card of an exercise: before its first set, what the last time showed and what to do about it;
 * after each set, how that one went; and with all of them in, what they have in common. Nothing in a light week.
 */
export function cue(ctx: Ctx, ex: Exercise, c: number, w: number): string {
  if (phaseOf(w) === 'deload') return '';
  const x = fit(ctx, ex);
  const t = targetFor(ctx, ex, c, w);
  const [L, was] = [got(ctx, c, ex, w), before(ctx, ex, c, w)];
  const e = L && (L.d || L.r.some(Boolean)) ? L : null; // a weight typed is no set yet
  const reps = (n: number): string => `${n}${unitOf(x) || (n === 1 ? ' rep' : ' reps')}`;
  const kg = (L: Entry | typeof t, i = 0): string => kgText(x, kgAt(L, i)!);
  /** What stood out in these sets, and what to do about it; `asked` is the weight the card had for the first. Never against the card of now, which goes by more than this. */
  const said = (y: Exercise, L: Entry, asked: number | null, then: boolean): string => {
    const [marks, fell, card] = [seen(y, L, asked), fall(y, L), kgAt(t, 0)];
    const to = then && card != null ? Math.sign(card - (kgAt(L, 0) ?? 0)) : 0; // which way the card goes from there
    const help = x.k === 'as';
    const [last, next] = then ? ['Last time ', 'This time '] : ['', 'Next time '];
    const out = marks.has('heavy') && (!then || to < 0) ? `${kg(L)} was too ${help ? 'little' : 'much'} for the first set. ${next}start at ${then ? kg(t) : 'the weight on the card'}.`
      : marks.has('late') && (!then || to > 0) ? `the first set, at ${kg(L)}, was a warm-up. ${next}do it before and leave it out of the log${then ? `, then start at ${kg(t)}` : ', so that every set counts'}.`
      : marks.has('fell') ? `the reps fell from ${fell![0]} to ${fell![1]}. ${next}rest a minute longer between the sets: the timer adds it.`
      : marks.has('under') && to <= 0 ? `no set reached ${reps(y.lo!)}. ${to ? `So the card asks for ${help ? 'more help' : 'less weight'}` : grows(x) ? `Get one more on every set before you ${help ? 'take less help' : 'add weight'}` : `${next}get one more on every set`}.`
      : marks.has('over') && (!then || to > 0) ? `every set went past ${reps(y.hi!)}. ${to ? `So the card asks for ${help ? 'less help' : 'more weight'}` : 'Take the next weight as soon as the card gives it'}.` : '';
    return out && last + (then && !/^\d/.test(out) ? out : out.charAt(0).toUpperCase() + out.slice(1));
  };
  if (!e) {
    if (!was) {
      return `New to you. ${t.kg ? 'Do the first set at this weight, and the card sets the others by it.'
        : t.kg === 0 || KINDS[x.k].bw || unitOf(x) || x.lo == null ? 'What you do today is what the next time has to beat.' : 'Feel your way with light sets, and log only the hard ones.'}`;
    }
    const stood = said(was.x, was.e, cardKg(ctx, was.x, was.c, was.w), true);
    if (stood) return stood;
    if (stuck(ctx, x.mv)) return 'No gain in three sessions. Do one set less today, and give every one of them all you have.';
    const went = sinceLast(ctx, was);
    // The fewest reps that would be a new best, where one set is enough for it.
    const best = bestBefore(ctx, x.mv, c, w, x.day) ?? Infinity;
    const [asked, top] = [t.r[0] ?? 0, Math.max(t.r[0] ?? 0, x.hi ?? 0)];
    const n = Array.from({ length: top }, (_, i) => i + 1).find((r) => measure(ctx, x, { kg: kgAt(t, 0), r: [r] }) > best);
    return (went?.d ? `The last time went ${went.d > 0 ? 'up' : 'down'}: ${went.say}. ` : '')
      + (n && n > asked - 3 ? `${n > asked ? `The card asks for ${asked}: ` : ''}${reps(n)} on the first set ${n === 1 ? 'is' : 'are'} a new best.`
        : measure(ctx, x, t) > best ? 'Make the target and it is a new best.' : 'Every rep past the target brings the next weight closer.');
  }
  if (e.d) return 'Done as planned. Type the reps too, and the next target goes by them.';
  const n = Math.min(t.n ?? x.s, e.r.length || x.s);
  const done = e.r.flatMap((r, i) => (r ? [i] : []));
  if (done.length < n) {
    const i = done.at(-1)!;
    const [v, asked, then] = [e.r[i]!, repsAt(ctx, x, t, e, i), was?.e.r[i]];
    const from = e.r[i - 1];
    if (from && !unitOf(x) && !tiredAt(e, i) && kgAt(e, i) === kgAt(e, i - 1) && sharp(from, v)) return `${reps(v)}, ${from - v} fewer than the set before. Rest a minute longer before the next one: the timer adds it.`;
    const off = asked == null ? 0 : v - asked;
    const more = then && tiredAt(e, i) === tiredAt(was!.e, i) ? (kgAt(e, i) ?? 0) - (kgAt(was!.e, i) ?? 0) : null;
    return [
      [
        reps(v),
        asked == null ? '' : off > 0 ? `${off} more than asked` : off < 0 ? `${-off} short of the ${asked} asked` : 'just as asked',
        more == null ? '' : more > 0 ? (x.k === 'as' ? 'with less help than the last time' : `at ${fmt(more)} kg more than the last time`) : more < 0 ? '' : v === then ? 'the same as the last time' : `${Math.abs(v - then!)} ${v > then! ? 'more' : 'fewer'} than the last time`,
      ].filter(Boolean).join(', '),
      t.up && done.length === n - 1 ? 'One set left: go on until no clean rep is left' : '',
    ].filter(Boolean).map((s) => `${s}.`).join(' ');
  }
  // Held against the plan, not against the rep more that a good set asks of the next one.
  const held = done.flatMap((i) => { const r = i < n ? plannedAt(ctx, x, t, e, i) : null; return r == null ? [] : [e.r[i]! >= r]; });
  const [asked, met] = [held.length, held.filter(Boolean).length];
  return said(x, e, kgAt(t, 0), false)
    || (!asked ? 'All the sets are in.' : met === asked ? 'Every set met its target.' : `${met || 'None'} of ${met ? '' : 'the '}${asked} sets met ${met > 1 ? 'their' : 'its'} target.`);
}

/** What several exercises of a session have in common, the most frequent first, each with the one that shows it best in front. Nothing in a light week: it is light on purpose. */
function shared(ctx: Ctx, at: Place): { k: Mark; of: Exercise[] }[] {
  const marks = [...marksOf(ctx, at)];
  return (phaseOf(at.w) === 'deload' ? [] : (Object.keys(SEEN) as Mark[]))
    .map((k) => ({ k, of: marks.filter(([, m]) => m.has(k)).sort((a, b) => b[1].get(k)! - a[1].get(k)!).map(([x]) => x) }))
    .filter(({ of }) => of.length > 1)
    .sort((a, b) => b.of.length - a.of.length);
}

/** An exercise of a day by its name; where the day has it twice, the second says so. */
const called = (list: readonly Exercise[], x: Exercise): string =>
  `${x.name}${list.slice(0, list.findIndex((y) => y.id === x.id)).some((y) => y.mv === x.mv) ? ', a second time that day' : ''}`;

/** The exercise done right before this one with no rest between, null where it stands alone or comes first. */
function rightAfter(c: number, w: number, x: Exercise): Exercise | null {
  const row = grouped(dayList(w, x.day, c)).find((g) => g.some((y) => y.id === x.id)) ?? [];
  return row[row.findIndex((y) => y.id === x.id) - 1] ?? null;
}

/** What an exercise is asked for when it comes back, in its own place where that day still has it. */
function nextOf(ctx: Ctx, back: ReturnType<typeof comesBack>, x: Exercise): string {
  const n = back.get(x.mv);
  const y = n && (dayList(n.w, n.d, n.c).find((o) => o.id === x.id) ?? n.x);
  return y ? tgtText(y, targetFor(ctx, y, n.c, n.w)) : '';
}

/** Lines of the coach, each with its label. */
export type Said = [label: string, say: string][];
/** What the page sees in a workout: what several exercises have in common, what helps, and the one that shows it best with its sets. Null after a light week's. */
function stood(ctx: Ctx, at: Place): { see: string; help: string; x?: Exercise; did?: string } | null {
  const marks = marksOf(ctx, at);
  if (marks.size < 2 || phaseOf(at.w) === 'deload') return null; // one exercise is not a workout yet
  const [first] = shared(ctx, at);
  if (!first) {
    const went = against(ctx, at.c, at.w, at.d);
    const up = went.filter((v) => v.d > 0).length;
    return { see: `${went.length ? `${up || 'None'} of ${went.length} exercises went better than the time before.` : 'The first time through this day.'} No weak spot showed in more than one.`, help: 'Go on like this: the weight on the card, and every rep there is on the last set.' };
  }
  const [x] = first.of;
  const [why, help] = SEEN[first.k];
  const { kg, k, r } = (session(ctx, sessionKey(at.c, at.w, at.d)) as Session).x![x.id];
  return { see: `In ${first.of.length} of ${marks.size} exercises ${why}.`, help: `${help.charAt(0).toUpperCase()}${help.slice(1)}.`, x, did: logText(x, { kg, k, r }) };
}

/** The coach after a workout: what it showed, and what to do about it the next time. Nothing after one of a light week. */
export function review(ctx: Ctx, at: Place, days: readonly Ahead[]): Said {
  const n = stood(ctx, at);
  const next = n?.x && nextOf(ctx, comesBack(days), n.x);
  return n ? [
    ['What I see', `${n.see}${n.x ? ` The ${lower(n.x.name)} shows it best: ${n.did}.` : ''}`],
    ['Next time', `${n.help}${next ? ` Target for the ${lower(n.x!.name)}: ${lower(next)}.` : ''}`],
  ] : [];
}

/** A step up or down in a few words: the estimated max where it went that way too, else the weight or the reps. */
const step = (v: Versus): string => {
  const [, was, now] = /([\d.]+) → ([\d.]+)/.exec(v.max ?? '') ?? [];
  return was && Math.sign(+now - +was) === v.d ? `estimated ${v.max}` : v.say;
};

/** The last session: each exercise as it was done, how that compares, and what it is asked for when it comes back. */
export function sessionFacts(ctx: Ctx, at: Place, days: readonly Ahead[]): string {
  const { c, w, d } = at;
  const list = dayList(w, d, c);
  const back = comesBack(days);
  const s = (session(ctx, sessionKey(c, w, d)) ?? {}) as Session;
  const went = new Map(against(ctx, c, w, d).map((v) => [v.x.id, v]));
  const n = (sign: number): number => [...went.values()].filter((v) => v.d === sign).length;
  const { done, planned } = sessionSets(ctx, c, w, d);
  const minutes = lasted(s);
  const best = history(ctx).filter((p) => p.c === c && p.w === w && p.day === d && p.m > (bestBefore(ctx, p.x.mv, c, w, d) ?? Infinity)).map((p) => p.x).filter((x, i, all) => all.findIndex((y) => y.mv === x.mv) === i);
  const marks = marksOf(ctx, at);
  const asked = (x: Exercise): string => {
    const next = nextOf(ctx, back, x);
    return next && `next time ${next}`;
  };
  /** An exercise as the example of a thing, with all that is to be said of it. */
  const show = (x: Exercise): string => `${x.name} shows it best: ${plain(logText(x, s.x![x.id]))} for ${rng(x)} reps${asked(x) && `, and ${plain(asked(x))}`}.`;
  // The workouts before this one: whether a thing is a habit, and what this day was the last time.
  const earlier = trained(ctx).filter((p) => !(p.c === c && p.w === w && p.d === d));
  const were = earlier.flatMap((p) => [...marksOf(ctx, p).values()]);
  const same = earlier.filter((p) => p.d === d).at(-1);
  const took = same && lasted((session(ctx, sessionKey(same.c, same.w, same.d)) ?? {}) as Session);
  const stood = shared(ctx, at).map(({ k, of }) => {
    const second = of.filter((y) => rightAfter(c, w, y)).length;
    return `- In ${of.length} of ${marks.size} exercises ${SEEN[k][0]}. ${show(of[0])} Also ${of.slice(1).map((y) => called(list, y)).join(', ')}.`
      + (second > 1 ? ` ${second === of.length ? 'All of them' : `${second} of the ${of.length}`} came second in a superset.` : '')
      + (were.length ? ` In the workouts before it was ${were.filter((m) => m.has(k)).length} of ${were.length}.` : '')
      + ` What helps: ${SEEN[k][1]}.`;
  });
  // A day on which nothing went wrong twice has something to show too.
  const top = best[0] ?? [...went.values()].find((v) => v.d > 0)?.x ?? [...marks.keys()][0];
  if (phaseOf(w) === 'deload') stood.push('- It was the light week, with less weight and fewer sets on purpose, so that the body can catch up. What helps: hold back until it is over, and start the next block fresh.');
  else if (!stood.length && top) stood.push(`- Nothing went wrong in two exercises or more.${went.size ? ` ${n(1)} of ${went.size} went better than the last time.` : ''} ${show(top)} What helps: go on like this, with the weight on the card and every rep there is on the last set.`);
  return [
    `LAST WORKOUT (${day(at.t)}): Day ${d}, ${DAYS[d - 1].name}, week ${w} of 12; ${done} of ${planned} sets done${minutes ? `, in ${minutes} minutes` : ''}${noted(s.n, '. The lifter noted: ')}.`,
    same ? `The same day the time before: ${sessionSets(ctx, same.c, same.w, same.d).done} sets${took ? `, in ${took} minutes` : ''}.` : '',
    went.size ? `Of the exercises done before, ${n(1)} went better than the last time, ${n(0)} the same, ${n(-1)} worse.` : '',
    best.length ? `New bests: ${best.map((x) => x.name).join(', ')}.` : '',
    ...(stood.length ? ['PATTERNS in it, the first the most frequent:', ...stood] : []),
    'ITS EXERCISES:',
    ...list.flatMap((x) => {
      const e = s.x?.[x.id];
      if (!e?.r?.some(Boolean)) return [`- ${called(list, x)}: left out.`];
      const v = went.get(x.id);
      // Fewer reps in a superset are no step back, and more reps out of one are no step up: say which it was.
      const after = rightAfter(c, w, x);
      const was = lastTime(history(ctx, x.mv), x, c, w);
      const other = was && !!rightAfter(was.c, was.w, was.x) !== !!after;
      return [`- ${say(
        `${called(list, x)}, for ${rng(x)} reps${after ? `, straight after ${after.name} with no rest` : ''}: did ${logText(x, e)}${noted(e.n)}`,
        v && `${v.d > 0 ? 'better than' : v.d < 0 ? 'worse than' : 'the same as'} the last time${other ? `, when it ${after ? 'stood alone, not in a superset' : 'came second in a superset'}` : ''}${v.d ? `, ${step(v)}` : ''}`,
        asked(x),
      )}.`];
    }),
  ].filter(Boolean).join('\n');
}

/** The goals of the lifts, the closest first, each with more steps ahead than the page shows: a question can be about any of them. */
const goalsAhead = (ctx: Ctx, days: readonly Ahead[], now: string, aims: Aims): LiftGoal[] =>
  [...new Set([...AIMS, ...Object.keys(aims)])]
    .flatMap((mv) => (MOVES[mv] && liftGoal(ctx, mv, now, days, aims[mv], 6)) || [])
    .sort((a, b) => a.steps[0].t.localeCompare(b.steps[0].t));
const toward = (g: LiftGoal): string => `${g.steps[0].say}, about ${day(g.steps[0].t)}`;

/** Where to start in the first of these workouts, and which goal it brings closer. In the page's own words, as a model took the day of another goal, or gave a goal to the wrong lift. */
function startWith(ctx: Ctx, days: readonly Ahead[], now: string, aims: Aims): string {
  const { c, w, d } = days[0];
  const list = dayList(w, d, c);
  const light = phaseOf(w) === 'deload'; // it moves no goal, and is not meant to
  const goals = light ? [] : goalsAhead(ctx, days, now, aims);
  /** The goal a lift of this workout moves: its own, or that of the lift it stands in for. */
  const goal = (x: Exercise): LiftGoal | undefined => goals.find(({ next: n }) => n && n.x.id === x.id && n.c === c && n.w === w && n.d === d);
  const main = list.find((x) => goal(x));
  const g = main ? goal(main) : goals[0];
  const at = (x: Exercise): string => `${lower(x.name)} at ${lower(tgtText(x, targetFor(ctx, x, c, w)))}`;
  return [
    list[0] && `Start with the ${at(list[0])}.`,
    g && (main
      ? `${main === list[0] ? 'That' : `The ${at(main)}`} brings your goal${main.mv === g.mv ? '' : ` for the ${lower(MOVES[g.mv].name)}`} closer: ${toward(g)}.`
      : `No lift of that day moves a goal. The closest is your ${lower(MOVES[g.mv].name)}: ${toward(g)}.`),
  ].filter(Boolean).join(' ');
}

/** The workout that comes next, and where to start in it. */
export function comesNext(ctx: Ctx, days: readonly Ahead[], now: string, aims: Aims = {}): string {
  const { w, d, t } = days[0];
  return `Day ${d}, ${DAYS[d - 1].name}, on ${day(t)}${phaseOf(w) === 'deload' ? ', in the light week' : ''}. ${startWith(ctx, days, now, aims)}`.trim();
}

/** The coach on top of a workout, before it and during it: what that day showed the last time, what to do about it, and until the first set is in where to start. Nothing in a light week. */
export function brief(ctx: Ctx, at: Place, days: readonly Ahead[], now: string, aims: Aims = {}): Said {
  const list = dayList(at.w, at.d, at.c);
  if (phaseOf(at.w) === 'deload' || !list.length) return [];
  const was = lastOfDay(ctx, at);
  const n = was && stood(ctx, was);
  return [
    ...(n ? [
      [`Last time, ${day(was.t)}`, n.see],
      ['This time', `${n.help}${n.x && list.some((x) => x.mv === n.x!.mv) ? ` Watch the ${lower(n.x.name)} most: it went ${n.did}.` : ''}`],
    ] as Said : []),
    ...(list.some((x) => got(ctx, at.c, x, at.w)) ? [] : [['Where to start', startWith(ctx, [{ ...at, t: now }, ...days], now, aims)]] as Said),
  ];
}

/** What comes next: the workout and its targets, the goals and their days, and how the week and the body stand. */
export function aheadFacts(ctx: Ctx, days: readonly Ahead[], now: string, aims: Aims = {}): string {
  const { c, w, d, t } = days[0];
  const list = dayList(w, d, c);
  const [did, plan] = [volume(ctx, c, w), plannedVolume(w, c)];
  const me = taught(ctx);
  const body = bodyweightAt(ctx, now);
  const [kg, cm] = [trend(ctx, 'bw', now), trend(ctx, 'wa', now)];
  const off = Math.round((Date.parse(t) - Date.parse(now)) / 864e5);
  return [
    `NEXT WORKOUT (${day(t)}, which is ${off === 0 ? 'today' : off === 1 ? 'tomorrow' : `in ${off} days`}): Day ${d}, ${DAYS[d - 1].name}, week ${w}${phaseOf(w) === 'deload' ? ', the light week, held back on purpose' : ''}, about ${dayMinutes(list, w)} minutes. Its targets, set by set (a + after the last: as many as possible, at least that):`,
    ...list.map((x) => {
      const by = blockGoal(ctx, x, c, w);
      return `- ${say(`${called(list, x)}: ${tgtText(x, targetFor(ctx, x, c, w))}`, by && by.t.kg != null && `by week ${by.w} ${tgtText(x, by.t)}`)}.`;
    }),
    `IN SHORT: ${plain(comesNext(ctx, days, now, aims))}`,
    'GOALS, the most that could be lifted once, the closest first, each day less sure the further it is away:',
    ...goalsAhead(ctx, days, now, aims).map((g) => `- ${say(`${MOVES[g.mv].name}: ${g.say} now`, `next ${toward(g)}`, ...g.steps.slice(1).map((s) => `then ${s.say}, about ${day(s.t)} ${s.t.slice(0, 4)}`), g.need != null && g.need > 1.05 && 'later than the day the lifter set')}.`),
    `SETS THIS WEEK so far, of those planned: ${GROUPS.filter((g) => plan[g.key]).map((g) => `${g.name.toLowerCase()} ${did[g.key] ?? 0} of ${plan[g.key]}`).join(', ')}.`,
    body ? `BODY: ${say(`${fmt(body)} kg`, kg != null && `${fmt(Math.abs(+kg.toFixed(2)))} kg a week ${kg < 0 ? 'down' : 'up'}`, cm != null && `waist ${fmt(Math.abs(+cm.toFixed(2)))} cm a week ${cm < 0 ? 'down' : 'up'}`)}.` : '',
    me.n >= 30 ? `LEARNED from the log: 10% more weight takes about ${fmt(+tenth(me)[0].toFixed(1))} reps from a set of ten.` : '',
  ].filter(Boolean).join('\n');
}

/** For a question, which can be about anything: every exercise trained, with why it is asked for what comes next, and what the page advises. */
export function recordFacts(ctx: Ctx, days: readonly Ahead[], now: string, cardio: number): string {
  const rows = record(ctx, days);
  const gain = ({ pts }: Row): number => pts.at(-1)!.m / pts.at(-2)!.m;
  /** The exercises that went one way since the time before. The one that went furthest has a line of its own: a model does not go by the order of a list. */
  const moved = (sign: number, went: string): string[] => {
    const [most, ...rest] = rows.filter((r) => r.was?.d === sign).sort((a, b) => sign * (gain(b) - gain(a))).map((r) => `${MOVES[r.mv].name} (${step(r.was!)})`);
    return [`- The exercise that ${went} most: ${most ?? 'none'}.`, ...(rest.length ? [`- Others that ${went}: ${rest.join(', ')}.`] : [])];
  };
  const flat = rows.filter((r) => stuck(ctx, r.mv)).map((r) => MOVES[r.mv].name);
  const all = trained(ctx);
  const latest = [...new Map(all.map((p) => [p.d, p])).values()].sort((a, b) => a.t!.localeCompare(b.t!));
  // What comes back in one workout after another: only counted over all of them does it show.
  const heavy = all.filter((p) => phaseOf(p.w) !== 'deload').map((p) => ({ p, marks: [...marksOf(ctx, p)] }));
  const times = (k: Mark, of = heavy) => of.flatMap(({ p, marks }) => marks.flatMap(([x, m]) => (m.has(k) ? [{ p, x, much: m.get(k)! }] : [])));
  const habits = (Object.keys(SEEN) as Mark[]).map((k) => ({ k, of: times(k).sort((a, b) => b.much - a.much) })).filter(({ of }) => of.length > 1).sort((a, b) => b.of.length - a.of.length);
  return [
    `TODAY is ${day(now)}.`,
    'HOW THE EXERCISES STAND, the last time against the time before:',
    `- Stuck: ${flat.join(', ') || 'no exercise so far'}. One is stuck when three sessions in a row bring no gain.`,
    ...moved(1, 'grew'),
    ...moved(-1, 'fell'),
    `- Done only once, so with nothing to compare: ${rows.filter((r) => !r.was).length} exercises.`,
    `HABITS, counted over all ${heavy.length} workouts so far, in which ${heavy.reduce((n, { marks }) => n + marks.length, 0)} exercises were done, the most frequent first:`,
    ...(habits.length ? habits.map(({ k, of }) => `- In ${of.length} exercises ${SEEN[k][0]}, ${times(k, heavy.slice(-3)).length || 'none'} of these in the last three workouts. Most of all in ${of[0].x.name} on ${day(of[0].p.t)}: ${logText(of[0].x, session(ctx, sessionKey(of[0].p.c, of[0].p.w, of[0].p.d))!.x![of[0].x.id])}. What helps: ${SEEN[k][1]}.`) : ['- None: nothing went wrong twice.']),
    'HOW THE LAST WORKOUT OF EACH DAY WENT:',
    ...latest.map((p) => {
      const { done, planned } = sessionSets(ctx, p.c, p.w, p.d);
      const e = (session(ctx, sessionKey(p.c, p.w, p.d)) ?? {}) as Session;
      const minutes = lasted(e);
      const went = against(ctx, p.c, p.w, p.d);
      const did = marksOf(ctx, p);
      return `- The last ${DAYS[p.d - 1].name} day was on ${day(p.t)} (Day ${p.d}, week ${p.w}): ${say(
        `${done} of ${planned} sets${minutes ? ` in ${minutes} minutes` : ''}`,
        went.length ? `${went.filter((v) => v.d > 0).length} exercises went better than the time before, ${went.filter((v) => v.d < 0).length} worse` : 'it was the first of its kind, so there is nothing to compare',
        ...shared(ctx, p).map(({ k, of }) => `in ${of.length} of ${did.size} exercises ${SEEN[k][0]}, most of all in ${of[0].name}: ${logText(of[0], e.x![of[0].id])}`),
        `all of its exercises: ${[...did.keys()].map((x) => x.name).join(', ')}`,
        noted(e.n, 'the lifter noted: '),
      )}.`;
    }),
    'EVERY EXERCISE TRAINED, its last sessions and its next target:',
    ...rows.map((r) => `- ${say(
      `${MOVES[r.mv].name}: ${r.pts.slice(-3).map((p) => `${day(p.t)}: ${logText(p.x, p.e)}${noted(p.e.n)}`).join('; ')}`,
      r.back && `next ${day(r.back.t)}: ${tgtText(r.back.x, r.back.to)}, because: ${r.back.to.why}`,
    )}.`),
    'WHAT THE PAGE ADVISES:',
    ...advice(ctx, now, days, cardio).map((a) => `- ${plain(a.head)}. ${plain(a.say)}`),
  ].join('\n');
}

/** What the model is told to be, and to write. The examples are of things the page never finds, as a model copies what it can. */
const COACH =
  'You are a strength coach. You write to the lifter whose training log is summed up below, and call them "you". ' +
  'A program has already worked out every number, pattern and reason. Copy numbers from the facts exactly as they stand there, each with the exercise it belongs to; never work out or guess one. ' +
  'The lifter wants maximum strength and muscle and trains to failure, so never tell them to take it easy, but for a light week. ' +
  'The notes are their own words, written in the gym: they tell what the sets do not, so go by them. ' +
  'Short sentences and everyday words: English is not their first language. No greeting, no headings, no bold type.\n\n';
export const TASKS = {
  view:
    COACH +
    'Read the whole log and write exactly three lines, each of one or two short sentences:\n' +
    'Going well: what has grown most so far, with its numbers.\n' +
    'In the way: the one thing that costs this lifter most, seen over all the workouts and not only the last, with how often it showed and the exercise that shows it best.\n' +
    'Do first: what helps against that, as one clear order for the next workout, and the goal that is closest with its day.\n\n' +
    'This is how it reads for another lifter:\n' +
    'Going well: Your front squat grew most, by 3 reps since the time before.\n' +
    'In the way: You left out the last set in 9 of 40 exercises. The leg curl shows it best: 30 kg × 11 · 10, then nothing.\n' +
    'Do first: Do the exercise you cut short first, while there is time. Your closest goal is 90 kg on the front squat, about 3 March.',
  ask:
    COACH +
    'Answer the question at the end in two to four sentences, from the facts alone: the answer first, then the numbers that show it, then what to do about it where the facts say so. ' +
    'Speak as a coach who knows the lifter, never of facts, lists or sections. Where no reason is given for a thing, say that the log does not show why, and make none up.\n\n' +
    'This is how it reads for another lifter:\n' +
    'QUESTION: Is my front squat stuck?\n' +
    'No, it grew by 3 reps since the time before. Stay at 70 kg until every set has 8 reps, then take the next weight.\n' +
    'QUESTION: Do I sleep enough?\n' +
    'Your log does not show how you sleep. It has your lifts, your notes, your weight and your tape.',
  note:
    COACH +
    'Read the note at the end beside the sets it belongs to, and answer in exactly two lines:\n' +
    'Say: one or two short sentences: what the note tells you that the sets do not, and what to do about it the next time.\n' +
    'Change: the one change to the plan or to the log that the note calls for, in one of the forms below, or none.\n' +
    'superset 5 after 4 (5 was done straight after 4 with no rest, or is to be)\n' +
    'split 5 (5 is to stand on its own, with rest before it)\n' +
    'swap 5 for Cable side bend (another exercise was done in place of 5, or is wanted there)\n' +
    'add Cable side bend, 2 sets (an exercise was done, or is wanted, that the day does not have)\n' +
    'remove 5 (5 is not wanted any more)\n' +
    'sets 5 to 4 (5 is to have 4 sets)\n' +
    'log 5: 30 kg × 11 · 10, drop to 20 kg × 9 (every set of 5 as it was done, where the log has it otherwise)\n' +
    'The numbers of the exercises are those of the workout below. Take the name of a new one from the names below, letter by letter: the one that is done on what the note says, as it stands in the brackets. Only where none of them is what the note means, write new before a name of your own: swap 5 for new Kneeling side bend. ' +
    'Most notes call for no change: where the log and the workout already have what the note says, or it only tells how a set was done, write none.\n\n' +
    'This is how it reads for other lifters:\n' +
    'THE NOTE stands beside 2 Front squat: “knees fine today”\n' +
    'Say: Good that your knees felt fine. Go on with the weight on the card.\n' +
    'Change: none\n' +
    'THE NOTE stands beside 4 Leg curl, in the log with 30 kg × 11 · 10: “third set on the other machine 25x12”\n' +
    'Say: Your third set is not in the log yet. Put it in, so that the next target counts it.\n' +
    'Change: log 4: 30 kg × 11 · 10, 25 kg × 12\n' +
    'THE NOTE stands beside 6 Barbell row: “bar was taken, did it with the T-bar”\n' +
    'Say: A T-bar row has other weights, so these reps say little about the barbell row. Swap it if the bar is often taken.\n' +
    'Change: swap 6 for T-bar row',
} as const;

const numbers = (s: string): string[] => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => String(+n.replace(',', '.')));
/** What has to stand in the facts as a whole: a weight with its reps, and a day. */
const WHOLE = /[\d.]+ kg(?: of help)? × \d+(?: · \d+)*|\d+ (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*/g;
/** The numbers of an answer that are nowhere in the facts, those said of an exercise that are in no line about it, and sets and days put together from two others. */
export function invented(answer: string, facts: string): string[] {
  // "11+" is 11 or more: a plus left out or put in changes no number.
  const lines = facts.toLowerCase().replaceAll('+', '').split('\n');
  const names = Object.values(MOVES).map((m) => m.name.toLowerCase()).filter((n) => lines.some((l) => l.includes(n)));
  return [...new Set(answer.toLowerCase().replaceAll('+', '').replace(/([.!?;])\s/g, '$1\n').split('\n').flatMap((said) => {
    const of = names.filter((n) => said.includes(n));
    const about = (of.length ? lines.filter((l) => !l.startsWith('- ') || of.some((n) => l.includes(n))) : lines).join('\n');
    const known = new Set(numbers(about));
    return [...numbers(said).filter((n) => !known.has(n)), ...(said.match(WHOLE) ?? []).filter((s) => !about.includes(s))];
  }))];
}

/** What the model says of the whole log, line by line with its label. */
export const viewLines = (text: string): Said =>
  text.split('\n').flatMap((l): Said => {
    const m = /^\W*(Going well|In the way|Do first)\W*:\W*(.+)$/i.exec(l.trim());
    const said = m?.[2].replaceAll('**', '').trim();
    return m && said ? [[m[1], said.charAt(0).toUpperCase() + said.slice(1)]] : [];
  });

/* ---- a note, and the change it calls for ---- */

/** The movements that share the rarest words with a note, the closest first: names for a change to take. */
function namesIn(note: string): string[] {
  const all = Object.entries(MOVES).map(([mv, m]) => [mv, [m.name, ...(m.was ?? []), m.gear].join(' ').toLowerCase()] as const);
  const worth = new Map<string, number>();
  for (const word of new Set(note.toLowerCase().match(/[a-z]{4,}/g) ?? [])) {
    if (/^(with|from|then|than|that|this|each|also|last|same|used|were|did|done|sets?|super|exercise)$/.test(word)) continue;
    const has = all.filter(([, text]) => new RegExp(`\\b${word}`).test(text));
    if (has.length < 40) for (const [mv] of has) worth.set(mv, (worth.get(mv) ?? 0) + 1 / has.length); // more have it: it says nothing
  }
  const best = Math.max(...worth.values());
  return [...worth].filter(([, n]) => n > best / 3).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([mv]) => mv);
}

/** The note beside an exercise of a workout (`id`), or with none on the whole of it. */
export const noteAt = (ctx: Ctx, at: Place, id: string): string => {
  const s = session(ctx, sessionKey(at.c, at.w, at.d));
  return oneLine((id ? s?.x?.[id]?.n : s?.n) ?? '');
};

/** What the model is told to read a note: the workout as the log has it, how else the exercise can be done, the names a change can take, and the note. */
export function noteFacts(ctx: Ctx, at: Place, id: string, days: readonly Ahead[]): string {
  const { c, w, d } = at;
  const s = (session(ctx, sessionKey(c, w, d)) ?? {}) as Session;
  const list = dayList(w, d, c);
  const x = list.find((y) => y.id === id);
  const next = x && nextOf(ctx, comesBack(days), x);
  const names = (mvs: readonly string[]): string => mvs.map((mv) => `${MOVES[mv].name} [${lower(MOVES[mv].gear)}]`).join(', ');
  const near = x ? swapsFor(x.mv).slice(0, 8) : [];
  const like = namesIn(noteAt(ctx, at, id)).filter((mv) => mv !== x?.mv && !near.includes(mv));
  const ways = x ? (MOVES[x.mv].hold?.or ?? []) : [];
  return [
    `THE WORKOUT (${day(s.t)}): Day ${d}, ${DAYS[d - 1].name}${phaseOf(w) === 'deload' ? ', in a light week: less weight and fewer sets on purpose' : ''}. Its exercises, each after its number, with the sets the log has:`,
    ...list.map((y) => {
      const [e, after] = [s.x?.[y.id], rightAfter(c, w, y)];
      return `- ${y.n} ${y.name}${after ? ` (straight after ${after.n} with no rest)` : ''}: ${e?.d || e?.r?.some(Boolean) ? plain(logText(y, e)) : 'no sets'}.`;
    }),
    next ? `The next time the card asks of ${x!.n} ${x!.name}: ${plain(next)}.` : '',
    ways.length ? `Its guide has these other ways to do it: ${ways.map(([way, why]) => `${way} (${why.replace(/\.$/, '')})`).join('; ')}.` : '',
    near.length ? `NAMES of exercises close to it: ${names(near)}.` : '',
    like.length ? `NAMES of exercises with a word of the note: ${names(like)}.` : '',
    `THE NOTE ${x ? `stands beside ${x.n} ${x.name}` : 'is on the whole workout'}${noted(noteAt(ctx, at, id), ': ')}`,
  ].filter(Boolean).join('\n');
}

/** What the model says of a note, and the change it wants, '' for none. Null where it said nothing that can be used. */
export function noteLines(text: string): { say: string; change: string } | null {
  const [say, change] = ['Say', 'Change'].map((head) => new RegExp(`^\\W*${head}\\W*:\\W*(.+)$`, 'im').exec(text)?.[1].replaceAll('**', '').trim() ?? '');
  return say ? { say, change: /^none\b/i.test(change) ? '' : change } : null;
}

/** Sets as the log writes them, read back into an entry. Null where they cannot be made out, or have lost their weight. */
function entryOf(text: string, was: Entry | undefined): Entry | null {
  const sets: { kg: number | null; r: number; dr: { kg: number | null; r: number }[] }[] = [];
  for (const part of text.split(/,\s*/)) {
    const m = /^(drop to )?(?:(bodyweight|no help|[+−-]?[\d.]+ kg(?: of help)?) × )?(\d+(?: · \d+)*)(?: s| steps)?$/i.exec(part.trim());
    if (!m || (m[1] && !sets.length)) return null;
    const n = parseFloat((m[2] ?? '').replace('−', '-'));
    const kg = m[2] ? (n || 0) * (/help$/i.test(m[2]) ? -1 : 1) || 0 : null;
    const reps = m[3].split(' · ').map(Number);
    const s = sets.at(-1);
    if (m[1] && s && kg! > (s.dr.at(-1)?.kg ?? s.kg ?? Infinity)) return null; // a drop goes down
    if (m[1]) s!.dr.push(...reps.map((r) => ({ kg, r })));
    else sets.push(...reps.map((r) => ({ kg, r, dr: [] })));
  }
  const kg = usual(sets.map((s) => s.kg), was?.kg ?? null);
  const own = sets.map((s) => (s.kg === kg ? null : s.kg));
  const dr = sets.flatMap((s, i) => s.dr.map((q) => ({ ...q, ...(i < sets.length - 1 ? { i } : {}) })));
  const e: Entry = { kg, r: sets.map((s) => s.r), ...(own.some((v) => v != null) ? { k: own } : {}), ...(dr.length ? { dr } : {}) };
  return was?.kg != null && sets.some((s) => s.kg == null) ? null : e;
}

/** A change to a day or to its log. Its exercises go by id: the numbers the model knows them by move with every change. */
export interface Change {
  do: 'superset' | 'split' | 'swap' | 'add' | 'remove' | 'sets' | 'log';
  /** The exercise it is made to; none for one that is added. */
  x?: string;
  /** For a superset: the one it is done straight after. */
  after?: string;
  /** What comes in: its name, and its movement, '' where the library has none by that name. */
  mv?: string;
  name?: string;
  /** How many sets it is to have. */
  s?: number;
  /** The sets as they were done. */
  e?: Entry;
}
/** Whether every set and drop with reps in a log is in this one too: a change may correct what was typed, and never loses a set. */
export function keepsAll(was: Entry | undefined, e: Entry): boolean {
  const reps = (L?: Entry): (number | null)[] => [...(L?.r ?? []), ...(L?.dr ?? []).map((q) => q.r)].filter(Boolean);
  const left = reps(e);
  return reps(was).every((r) => left.includes(r) && left.splice(left.indexOf(r), 1));
}
/** What stands after the name of each change: the numbers of its exercises first, whatever the model puts beside them. */
const FORMS: Record<Change['do'], RegExp> = {
  superset: /^(\d+[a-h]?)\b.*?\b(?:after|with|and) (\d+[a-h]?)\b/i,
  split: /^(\d+[a-h]?)\b/i,
  swap: /^(\d+[a-h]?)\b.*?\bfor (.+)$/i,
  add: /^(.+?),? (\d+) sets?\b/i,
  remove: /^(\d+[a-h]?)\b/i,
  sets: /^(\d+[a-h]?)\b.*?\bto (\d+)\b/i,
  log: /^(\d+[a-h]?)\b[^:]*: *(.+)$/i,
};
/**
 * The change the model wrote after a note, made out. Null where it is none the page knows, or names what the day has not; and
 * for the log, where it has a number that nobody wrote down, loses a set that is there, or gives one a weight the note does
 * not name.
 */
export function changeOf(ctx: Ctx, at: Place, id: string, line: string): Change | null {
  const [, word, rest] = /^(\w+) (.+?)\.?$/.exec(plain(oneLine(line)).replace(/ x (?=\d)/g, ' × ')) ?? [];
  const what = word?.toLowerCase() as Change['do'];
  const m = FORMS[what]?.exec(rest);
  if (!m) return null;
  const named = (n: string): Exercise | undefined => dayList(at.w, at.d, at.c).find((x) => x.n === n.toUpperCase());
  const same = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  const coming = (said: string): Pick<Change, 'mv' | 'name'> => {
    const name = said.replace(/^new /i, '').replace(/ *\[.*/, '');
    const mv = Object.keys(MOVES).find((k) => same(MOVES[k].name) === same(name)) ?? '';
    return { mv, name: mv ? MOVES[mv].name : name.charAt(0).toUpperCase() + name.slice(1) };
  };
  const some = (n: string): number => Math.min(8, Math.max(1, Number(n)));
  if (what === 'add') return { do: what, ...coming(m[1]), s: some(m[2]) };
  const x = named(m[1]);
  if (!x) return null;
  const one = { do: what, x: x.id };
  if (what === 'superset') {
    const after = named(m[2]);
    return after && after !== x ? { ...one, after: after.id } : null;
  }
  if (what === 'swap') return { ...one, ...coming(m[2]) };
  if (what === 'sets') return { ...one, s: some(m[2]) };
  if (what !== 'log') return one;
  const was = (session(ctx, sessionKey(at.c, at.w, at.d)) as Session | null)?.x?.[x.id];
  const inNote = numbers(noteAt(ctx, at, id));
  const known = new Set([...numbers(was ? logText(x, was) : ''), ...inNote]);
  const e = numbers(m[2]).every((n) => known.has(n)) ? entryOf(m[2], was) : null;
  const other = (i: number): boolean => kgAt(e!, i) !== kgAt(was!, i) && !inNote.includes(String(Math.abs(kgAt(e!, i) ?? 0)));
  return e && keepsAll(was, e) && !was?.r.some((r, i) => r && r === e.r[i] && other(i)) ? { ...one, e } : null;
}
