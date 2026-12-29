/**
 * The coach: what a small language model is told of the log, and what its
 * answer is held against.
 *
 * Every number is the engine's. Held against the owner's own sets, a language
 * model guessed the reps to come worse than the page does, so it is never
 * asked for one: it says what several of them have in common, and answers
 * questions. It runs in the account the log is kept in (edge/coach.js), and
 * is sent the facts below: what was lifted, without a name or a note of the
 * owner's. A number in its answer that is not among them was made up, and is
 * caught here (`invented`).
 */
import {
  advice, against, bestBefore, blockGoal, bodyweightAt, cameLate, comesBack, dayMinutes, fmt, history, kgAt, lasted, liftGoal, logText, lower, plannedVolume, record, rng, session, sessionSets, taught, targetFor, tenth, tgtText, trend, volume,
  type Ahead, type Aims, type Ctx, type Entry, type LiftGoal, type Session,
} from './engine.ts';
import { AIMS, DAYS, dayList, grouped, sessionKey, type Exercise } from './program.ts';
import { GROUPS, MOVES } from './moves.ts';

/** A session by its place in the program, and the day it was trained. */
export interface Place { c: number; w: number; d: number; t?: string }

/** The last session trained, null in an empty log. */
export function lastTrained(ctx: Ctx): Place | null {
  const p = history(ctx).at(-1);
  return p ? { c: p.c, w: p.w, d: p.day, t: p.t } : null;
}

/** A day by its date: a note is read for days, and "tomorrow" is not. */
const day = (iso?: string): string => (iso ? new Date(`${iso}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'UTC' }) : 'some day');
const plain = (s: string): string => s.replaceAll('\u00a0', ' ');
const say = (...parts: (string | false | null | undefined)[]): string => plain(parts.filter(Boolean).join('; '));

/**
 * What can stand out in the sets of an exercise, with the reason, and what helps, which is never other than what the card
 * asks. All of it is said and counted for the model: left to find a reason itself, it took the opposite one as readily.
 */
const SEEN = {
  late: ['the first of the planned sets went on a lighter weight than the later ones, so it was a warm-up', 'do one light set first and leave it out of the log, then start at the weight on the card, so that every set counts'],
  heavy: ['the weight had to come down after the first set, so that one was too heavy', 'start at the weight on the card, which is worked out for all the sets'],
  under: ['no set came near the planned reps, so the weight was too heavy for them', 'add no weight there yet: stay at the weight on the card and put one more rep on every set first'],
  over: ['every set went past the planned reps, so the weight was too light', 'take the next weight as soon as the card gives it'],
  fell: ['the reps fell by three or more from one set to the next at the same weight, most often a sign of too little rest', 'rest a minute longer before the next set'],
} as const;
type Mark = keyof typeof SEEN;
/** What stood out in the sets of an exercise, and how much: the largest of it is the example to give. */
function seen(x: Exercise, e: Entry): Map<Mark, number> {
  const sets = e.r.flatMap((r, i) => (r ? [{ r, kg: kgAt(e, i) ?? 0 }] : []));
  const out = new Map<Mark, number>();
  if (x.lo == null || x.hi == null || !sets.length) return out;
  const [kgs, reps] = [sets.map((s) => s.kg), sets.map((s) => s.r)];
  const [top, best] = [Math.max(...kgs), Math.max(...reps)];
  const fall = Math.max(...sets.map((s, i) => (i && kgs[i - 1] === s.kg ? reps[i - 1] - s.r : 0)));
  if (cameLate(x, e)) out.set('late', 1 - kgs[0] / top);
  else if (kgs[0] > kgs.at(-1)!) out.set('heavy', 1 - kgs.at(-1)! / kgs[0]);
  if (best < x.lo - 1) out.set('under', 1 - best / x.lo);
  else if (Math.min(...reps) > x.hi) out.set('over', best / x.hi);
  if (fall >= 3) out.set('fell', fall);
  return out;
}

/** Every exercise done in a session, with what stood out in it. */
const marksOf = (ctx: Ctx, { c, w, d }: Place): Map<Exercise, Map<Mark, number>> => {
  const done = (session(ctx, sessionKey(c, w, d)) as Session | null)?.x;
  return new Map(dayList(w, d, c).flatMap((x) => (done?.[x.id]?.r?.some(Boolean) ? [[x, seen(x, done[x.id])] as const] : [])));
};

/** The exercise done right before this one with no rest between, null where it stands alone or comes first. */
function rightAfter(c: number, w: number, x: Exercise): Exercise | null {
  const row = grouped(dayList(w, x.day, c)).find((g) => g.some((y) => y.id === x.id)) ?? [];
  return row[row.findIndex((y) => y.id === x.id) - 1] ?? null;
}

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
  const best = history(ctx).filter((p) => p.c === c && p.w === w && p.day === d && p.m > (bestBefore(ctx, p.x.mv, c, w, d) ?? Infinity)).map((p) => p.x);
  const marks = marksOf(ctx, at);
  // The workouts before this one: whether a thing is a habit, and what this day was the last time.
  const earlier = [...new Map(history(ctx).map((p) => [sessionKey(p.c, p.w, p.day), { c: p.c, w: p.w, d: p.day }])).values()].filter((p) => !(p.c === c && p.w === w && p.d === d));
  const were = earlier.flatMap((p) => [...marksOf(ctx, p).values()]);
  const same = earlier.filter((p) => p.d === d).at(-1);
  const took = same && lasted((session(ctx, sessionKey(same.c, same.w, same.d)) ?? {}) as Session);
  /** What stood out, the most frequent first, each with the exercise that shows it best. */
  const stood = (Object.keys(SEEN) as Mark[])
    .map((k) => ({ k, of: [...marks].filter(([, m]) => m.has(k)).sort((a, b) => b[1].get(k)! - a[1].get(k)!).map(([x]) => x) }))
    .filter(({ of }) => of.length > 1)
    .sort((a, b) => b.of.length - a.of.length)
    .map(({ k, of: [x, ...others] }) => {
      const all = [x, ...others];
      const second = all.filter((y) => rightAfter(c, w, y)).length;
      return `- In ${all.length} of ${marks.size} exercises ${SEEN[k][0]}. ${x.name} shows it best: ${plain(logText(x, s.x![x.id]))} for ${rng(x)} reps. Also ${others.map((y) => y.name).join(', ')}.`
        + (second > 1 ? ` ${second === all.length ? 'All of them' : `${second} of the ${all.length}`} came second in a superset.` : '')
        + (were.length ? ` In the workouts before it was ${were.filter((m) => m.has(k)).length} of ${were.length}.` : '')
        + ` What helps: ${SEEN[k][1]}.`;
    });
  return [
    `LAST WORKOUT (${day(at.t)}): Day ${d}, ${DAYS[d - 1].name}, week ${w} of 12; ${done} of ${planned} sets done${minutes ? `, in ${minutes} minutes` : ''}.`,
    same ? `The same day the time before: ${sessionSets(ctx, same.c, same.w, same.d).done} sets${took ? `, in ${took} minutes` : ''}.` : '',
    went.size ? `Of the exercises done before, ${n(1)} went better than the last time, ${n(0)} the same, ${n(-1)} worse.` : '',
    best.length ? `New bests: ${best.map((x) => x.name).join(', ')}.` : '',
    ...(stood.length ? ['PATTERNS in it, the first the most frequent:', ...stood] : []),
    'ITS EXERCISES:',
    ...list.flatMap((x) => {
      const e = s.x?.[x.id];
      if (!e?.r?.some(Boolean)) return [`- ${x.name}: left out.`];
      const v = went.get(x.id);
      const next = back.get(x.mv);
      // Fewer reps in a superset are no step back, and more reps out of one are no step up: say which it was.
      const after = rightAfter(c, w, x);
      const was = history(ctx, x.mv).filter((p) => !(p.c === c && p.w === w && p.day === d)).at(-1);
      const other = was && !!rightAfter(was.c, was.w, was.x) !== !!after;
      return [`- ${say(
        `${x.name}, for ${rng(x)} reps${after ? `, straight after ${after.name} with no rest` : ''}: did ${logText(x, e)}`,
        v && `${v.d > 0 ? 'better than' : v.d < 0 ? 'worse than' : 'the same as'} the last time${other ? `, when it ${after ? 'stood alone, not in a superset' : 'came second in a superset'}` : ''}${v.max ? `, estimated ${v.max}` : v.d ? `, ${v.say}` : ''}`,
        next && `next time ${tgtText(next.x, targetFor(ctx, next.x, next.c, next.w))}`,
      )}.`];
    }),
  ].filter(Boolean).join('\n');
}

/** What comes next: the workout and its targets, the goals and their days, and how the week and the body stand. */
export function aheadFacts(ctx: Ctx, days: readonly Ahead[], now: string, aims: Aims = {}): string {
  const { c, w, d, t } = days[0];
  const list = dayList(w, d, c);
  const [did, plan] = [volume(ctx, c, w), plannedVolume(w, c)];
  const me = taught(ctx);
  const body = bodyweightAt(ctx, now);
  const [kg, cm] = [trend(ctx, 'bw', now), trend(ctx, 'wa', now)];
  const goals = [...new Set([...AIMS, ...Object.keys(aims)])]
    .flatMap((mv) => (MOVES[mv] && liftGoal(ctx, mv, now, days, aims[mv])) || [])
    .sort((a, b) => a.steps[0].t.localeCompare(b.steps[0].t));
  const toward = (g: LiftGoal): string => `${g.steps[0].say}, about ${day(g.steps[0].t)}`;
  /** The goals a lift of this workout moves: its own, or that of the lift it stands in for. */
  const moved = (x: Exercise): LiftGoal[] => goals.filter(({ next: n }) => n && n.x.id === x.id && n.c === c && n.w === w && n.d === d);
  // Where to start and which goal it brings closer, in one line: a model that has to look for them takes the date of another goal.
  const main = list.find((x) => moved(x).length);
  const at = (x: Exercise): string => `the ${lower(x.name)} at ${tgtText(x, targetFor(ctx, x, c, w))}`;
  const short = [
    `start with ${at(list[0])}`,
    main ? `${main === list[0] ? 'that' : at(main)} moves the goal of the ${lower(MOVES[moved(main)[0].mv].name)}, ${toward(moved(main)[0])}`
      : goals[0] ? `no lift of this day moves a goal, and the closest is the ${lower(MOVES[goals[0].mv].name)}, ${toward(goals[0])}` : '',
  ];
  return [
    `NEXT WORKOUT (${day(t)}): Day ${d}, ${DAYS[d - 1].name}, week ${w}, about ${dayMinutes(list, w)} minutes. Its targets, set by set (a + after the last: as many as possible, at least that):`,
    ...list.map((x) => {
      const by = blockGoal(ctx, x, c, w);
      return `- ${say(`${x.name}: ${tgtText(x, targetFor(ctx, x, c, w))}`, by && by.t.kg != null && `by week ${by.w} ${tgtText(x, by.t)}`)}.`;
    }),
    `IN SHORT: ${say(...short)}.`,
    'GOALS, the most that could be lifted once, the closest first:',
    ...goals.map((g) => `- ${say(`${MOVES[g.mv].name}: ${g.say} now`, `next ${toward(g)}`, g.need != null && g.need > 1.05 && 'later than the day the lifter set')}.`),
    `SETS THIS WEEK so far, of those planned: ${GROUPS.filter((g) => plan[g.key]).map((g) => `${g.name.toLowerCase()} ${did[g.key] ?? 0} of ${plan[g.key]}`).join(', ')}.`,
    body ? `BODY: ${say(`${fmt(body)} kg`, kg != null && `${fmt(Math.abs(+kg.toFixed(2)))} kg a week ${kg < 0 ? 'down' : 'up'}`, cm != null && `waist ${fmt(Math.abs(+cm.toFixed(2)))} cm a week ${cm < 0 ? 'down' : 'up'}`)}.` : '',
    me.n >= 30 ? `LEARNED from the log: 10% more weight takes about ${fmt(+tenth(me)[0].toFixed(1))} reps from a set of ten.` : '',
  ].filter(Boolean).join('\n');
}

/** For a question, which can be about anything: every exercise trained, with why it is asked for what comes next, and what the page advises. */
export function recordFacts(ctx: Ctx, days: readonly Ahead[], now: string, cardio: number): string {
  return [
    `TODAY is ${day(now)}.`,
    'EVERY EXERCISE TRAINED, its last sessions and its next target:',
    ...record(ctx, days).map((r) => `- ${say(
      `${MOVES[r.mv].name}: ${r.pts.slice(-3).map((p) => `${day(p.t)}: ${logText(p.x, p.e)}`).join('; ')}`,
      r.back && `next ${day(r.back.t)}: ${tgtText(r.back.x, r.back.to)}, because: ${r.back.to.why}`,
    )}.`),
    'WHAT THE PAGE ADVISES:',
    ...advice(ctx, now, days, cardio).map((a) => `- ${plain(a.head)}. ${plain(a.say)}`),
  ].join('\n');
}

/** What the model is told to be, and to write. The example is of a pattern the page never finds, as a small model copies what it can. */
const COACH =
  'You are a strength coach. You write to the lifter whose training log is summed up below, and call them "you". ' +
  'A program has already worked out every number, pattern and reason. Copy numbers from the facts exactly as they stand there, each with the exercise it belongs to; never work out or guess one. ' +
  'The lifter wants maximum strength and muscle and trains to failure, so never tell them to take it easy. ' +
  'Short sentences and everyday words: English is not their first language. No greeting, no headings, no bold type.\n\n';
export const TASKS = {
  note:
    COACH +
    'Write exactly three lines, each of one or two short sentences:\n' +
    'I see: the first of the patterns with its reason, said simply, and the exercise that shows it best with its sets.\n' +
    'Change: what helps against that, as one clear order for the next time, and what it gains.\n' +
    'Next: the day that comes next and when, then what stands after IN SHORT, said simply.\n\n' +
    'This is how it reads for another lifter:\n' +
    'I see: You left out the last set in 3 of 12 exercises, because the time ran out. The leg curl shows it best: 30 kg × 11 · 10, then nothing.\n' +
    'Change: Do the exercise you cut short first the next time. What comes first gets your best work.\n' +
    'Next: Day 2, back, on 4 May. Start with the barbell row at 70 kg × 6 · 6 · 6. It moves you to 90 kg, about 3 June.',
  ask:
    COACH +
    'Answer the question at the end in two to four sentences, from the facts alone, with the numbers that show it. If the facts do not hold the answer, say so in one sentence.',
} as const;

const numbers = (s: string): string[] => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => String(+n.replace(',', '.')));
/** The numbers of an answer that are nowhere in the facts, and those said of an exercise that are in no line about it. */
export function invented(answer: string, facts: string): string[] {
  const lines = facts.toLowerCase().split('\n');
  const names = [...new Set(lines.flatMap((l) => /^- ([^:,]+)[:,]/.exec(l)?.[1] ?? []))];
  return [...new Set(answer.toLowerCase().replace(/([.!?;])\s/g, '$1\n').split('\n').flatMap((said) => {
    const of = names.filter((n) => said.includes(n));
    const known = new Set(numbers((of.length ? lines.filter((l) => !l.startsWith('- ') || of.some((n) => l.includes(n))) : lines).join(' ')));
    return numbers(said).filter((n) => !known.has(n));
  }))];
}

/** A note taken apart into its lines, each with its label; null where it is not in the shape asked for. */
export function noteLines(text: string): [label: string, say: string][] | null {
  const out = text.split('\n').flatMap((l): [string, string][] => {
    const m = /^\W*(I see|Change|Next)\W*:\W*(.+)$/i.exec(l.trim());
    return m ? [[m[1], m[2].replaceAll('**', '').trim()]] : [];
  });
  return out.length === 3 ? out : null;
}
