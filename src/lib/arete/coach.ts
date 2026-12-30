/**
 * The coach: what a small language model is told of the log, and what its
 * answer is held against.
 *
 * Every number is the engine's. Held against the owner's own sets, a language
 * model guessed the reps to come worse than the page does, so it is never
 * asked for one: it says what several of them have in common and what helps,
 * and answers questions. What comes next is said by the page itself
 * (`comesNext`). It runs in the account the log is kept in (edge/coach.js), and
 * is sent the facts below: what was lifted, without a name or a note of the
 * owner's. A number in its answer that is not among them was made up, and is
 * caught here (`invented`).
 */
import {
  advice, against, bestBefore, blockGoal, bodyweightAt, cameLate, comesBack, dayMinutes, fmt, history, kgAt, lasted, lastTime, liftGoal, logText, lower, plannedVolume, record, rng, session, sessionSets, stuck, taught, targetFor, tenth, tgtText, tiredAt, trend, volume,
  type Ahead, type Aims, type Ctx, type Entry, type LiftGoal, type Row, type Session, type Versus,
} from './engine.ts';
import { AIMS, DAYS, dayList, grouped, phaseOf, sessionKey, type Exercise } from './program.ts';
import { GROUPS, MOVES } from './moves.ts';

/** A session by its place in the program, and the day it was trained. */
export interface Place { c: number; w: number; d: number; t?: string }

/** The last session trained, null in an empty log. */
export function lastTrained(ctx: Ctx): Place | null {
  const p = history(ctx).at(-1);
  return p ? { c: p.c, w: p.w, d: p.day, t: p.t } : null;
}

/** Every session trained, the first first. */
const trained = (ctx: Ctx): Place[] =>
  [...new Map(history(ctx).map((p) => [sessionKey(p.c, p.w, p.day), { c: p.c, w: p.w, d: p.day, t: p.t }])).values()];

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
/** What stood out in the sets of an exercise, and how much: the largest of it is the example to give. One done tired after a drop is weaker for that alone. */
function seen(x: Exercise, e: Entry): Map<Mark, number> {
  const sets = e.r.flatMap((r, i) => (r && !tiredAt(e, i) ? [{ r, kg: kgAt(e, i) ?? 0 }] : []));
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
    const n = back.get(x.mv);
    const y = n && (dayList(n.w, n.d, n.c).find((o) => o.id === x.id) ?? n.x);
    return y ? `next time ${tgtText(y, targetFor(ctx, y, n.c, n.w))}` : '';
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
    `LAST WORKOUT (${day(at.t)}): Day ${d}, ${DAYS[d - 1].name}, week ${w} of 12; ${done} of ${planned} sets done${minutes ? `, in ${minutes} minutes` : ''}.`,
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
        `${called(list, x)}, for ${rng(x)} reps${after ? `, straight after ${after.name} with no rest` : ''}: did ${logText(x, e)}`,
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

/** The workout that comes next: where to start, and which goal it brings closer. In the page's own words, as a model took the day of another goal, or gave a goal to the wrong lift. */
export function comesNext(ctx: Ctx, days: readonly Ahead[], now: string, aims: Aims = {}): string {
  const { c, w, d, t } = days[0];
  const list = dayList(w, d, c);
  const light = phaseOf(w) === 'deload'; // it moves no goal, and is not meant to
  const goals = light ? [] : goalsAhead(ctx, days, now, aims);
  /** The goal a lift of this workout moves: its own, or that of the lift it stands in for. */
  const goal = (x: Exercise): LiftGoal | undefined => goals.find(({ next: n }) => n && n.x.id === x.id && n.c === c && n.w === w && n.d === d);
  const main = list.find((x) => goal(x));
  const g = main ? goal(main) : goals[0];
  const at = (x: Exercise): string => `${lower(x.name)} at ${lower(tgtText(x, targetFor(ctx, x, c, w)))}`;
  return [
    `Day ${d}, ${DAYS[d - 1].name}, on ${day(t)}${light ? ', in the light week' : ''}.`,
    list[0] && `Start with the ${at(list[0])}.`,
    g && (main
      ? `${main === list[0] ? 'That' : `The ${at(main)}`} brings your goal for the ${lower(MOVES[g.mv].name)} closer: ${toward(g)}.`
      : `No lift of that day moves a goal. The closest is your ${lower(MOVES[g.mv].name)}: ${toward(g)}.`),
  ].filter(Boolean).join(' ');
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
  const latest = [...new Map(trained(ctx).map((p) => [p.d, p])).values()].sort((a, b) => a.t!.localeCompare(b.t!));
  return [
    `TODAY is ${day(now)}.`,
    'HOW THE EXERCISES STAND, the last time against the time before:',
    `- Stuck: ${flat.join(', ') || 'no exercise so far'}. One is stuck when three sessions in a row bring no gain.`,
    ...moved(1, 'grew'),
    ...moved(-1, 'fell'),
    `- Done only once, so with nothing to compare: ${rows.filter((r) => !r.was).length} exercises.`,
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
      )}.`;
    }),
    'EVERY EXERCISE TRAINED, its last sessions and its next target:',
    ...rows.map((r) => `- ${say(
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
  'The lifter wants maximum strength and muscle and trains to failure, so never tell them to take it easy, but for a light week. ' +
  'Short sentences and everyday words: English is not their first language. No greeting, no headings, no bold type.\n\n';
export const TASKS = {
  note:
    COACH +
    'Write exactly two lines, each of two short sentences:\n' +
    'I see: the first of the patterns, said simply: in how many exercises, the reason, and the exercise that shows it best with its sets.\n' +
    'Change: what helps, as one clear order, and what that exercise is asked for the next time.\n\n' +
    'This is how it reads for another lifter:\n' +
    'I see: You left out the last set in 3 of 12 exercises, because the time ran out. The leg curl shows it best: 30 kg × 11 · 10, then nothing.\n' +
    'Change: Do the exercise you cut short first, while there is time. The leg curl is then 30 kg × 12 · 11 · 11.',
  ask:
    COACH +
    'Answer the question at the end in two to four sentences, from the facts alone: the answer first, then the numbers that show it, then what to do about it where the facts say so. ' +
    'Speak as a coach who knows the lifter, never of facts, lists or sections. Where no reason is given for a thing, say that the log does not show why, and make none up.\n\n' +
    'This is how it reads for another lifter:\n' +
    'QUESTION: Is my front squat stuck?\n' +
    'No, it grew by 3 reps since the time before. Stay at 70 kg until every set has 8 reps, then take the next weight.\n' +
    'QUESTION: Do I sleep enough?\n' +
    'Your log does not show how you sleep. It has your lifts, your weight and your tape.',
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

/** A note taken apart into its lines, each with its label; null where it is not in the shape asked for. */
export function noteLines(text: string): [label: string, say: string][] | null {
  const out = text.split('\n').flatMap((l): [string, string][] => {
    const m = /^\W*(I see|Change)\W*:\W*(.+)$/i.exec(l.trim());
    const said = m?.[2].replaceAll('**', '').trim();
    return m && said ? [[m[1], said.charAt(0).toUpperCase() + said.slice(1)]] : [];
  });
  return out.length === 2 ? out : null;
}
