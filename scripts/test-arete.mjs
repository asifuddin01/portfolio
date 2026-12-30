/**
 * The training page's rules, checked on a made-up program. The real one is
 * kept behind Cloudflare Access (KV arete:program) and is not in this public
 * repository, and neither are the owner's lifts: the lifts here are made up too.
 *
 * Where private/arete/program.json is on this machine (it is gitignored, so
 * never in CI), the real program is checked as well, and the built site is
 * searched for its text: none of it may reach dist/.
 *
 *   node scripts/test-arete.mjs
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import {
  EX, CYCLES, KINDS, sessionKey, loadProgram, applyEdits, cycleOf, dayList, wholeDay, editKey, idFor, phaseOf, exercise, grouped, numbered, insertAfter, pairWith, unpaired, placeOf, alone, changeDay, MAX_ROW,
} from '../src/lib/arete/program.ts';
import { MOVES, TOOLS, MUSCLE_NAMES, altsOf, swapsFor, groupsOf, musclesOf, movesChanged, restOf, restText } from '../src/lib/arete/moves.ts';
import { bodyMap, TAGS } from '../src/lib/arete/anatomy.ts';
import {
  plan, next, targetFor, tgtText, volume, plannedVolume, recoveryFlag, nextUp, history, metricOf, e1rm, bestBefore, sessionSets, setsTyped, clock, going, lasted, daysDone, logged, cell,
  logText, lastLog, tonnage, afterSets, afterName, askAfter, askedAfter, AFTER, dropTo, warmUp, dayMinutes, weekOrder, weekWords, trend, tapeDay, tapeSteps, cardioWeek, liftTrend, verdict, fromHere, repsAt, stranded, fit, strength,
  nextSet, upNow, setText, wasText, daily, stuck, versus, against, ahead, blockGoal, record, pace, liftGoal, inGym, advice, openAt, taught, tenth, offBy, holds, measure,
} from '../src/lib/arete/engine.ts';
import { aheadFacts, brief, changeOf, comesNext, cue, invented, lastOver, lastTrained, noteFacts, noteLines, recordFacts, review, sessionFacts, slower, viewLines } from '../src/lib/arete/coach.ts';

let passed = 0;
const check = (name, fn) => {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`✗ ${name}\n  ${err.message}`);
    process.exitCode = 1;
  }
};

/* ---- a made-up program, with only what the rules read: as it was before each cycle had its own exercises ---- */

const move = (p, s = [], more = {}) => ({ name: 'Test movement', gear: 'Test', p, s, setup: 'Set up.', steps: ['Brace.', 'Lift.', 'Lower.'], avoid: ['Rushing.', 'Bouncing.'], ...more });
const ex = (id, s, lo, hi, k, mv, more = {}) => ({ id, n: id.split('-')[1], name: `Exercise ${id}`, s, lo, hi, k, t: 'Straight sets', mv, ...more });
loadProgram({
  lede: '',
  manual: '',
  lifts: ['bench', 'squat', 'deadlift', 'dbpress', 'curl'].map((key) => ({ key, name: key })),
  days: [1, 2, 3, 4, 5].map((d) => ({ name: `Day ${d}`, note: '' })),
  phases: { intro: { label: 'Intro', how: '' }, beast: { label: 'Beast', how: '' }, deload: { label: 'Deload', how: '' } },
  versions: {
    A: {
      focus: [],
      days: [
        [
          ex('A1-1', 3, 6, 10, 'bb', 'press-a', { base: { lift: 'bench', ratio: 0.8 } }),
          ex('A1-2', 3, 8, 12, 'db', 'press-b', { rir: 1, base: { lift: 'dbpress', ratio: 1 } }),
          ex('A1-3', 3, 8, 12, 'mc', 'press-b'),
          ex('A1-4', 2, 8, 12, 'bb', 'curl'),
        ],
        [ex('A2-1', 2, 4, 6, 'dl', 'hinge-a', { base: { lift: 'deadlift', ratio: 1 } }), ex('A2-2', 3, 6, 10, 'bx', 'pull-up')],
        [ex('A3-1', 3, 6, 8, 'bb', 'overhead', { base: { lift: 'bench', ratio: 0.62 } })],
        [ex('A4-6', 4, 10, 12, 'mc', 'leg-curl')],
        [ex('A5-10', 3, 20, 30, 'sec', 'hold')],
      ],
    },
    B: {
      focus: [],
      days: [
        [ex('B1-1', 3, 8, 12, 'mc', 'press-b')],
        [ex('B2-1', 3, 8, 12, 'mc', 'pull-up')],
        [ex('B3-1', 3, 8, 12, 'mc', 'overhead')],
        [ex('B4-6', 3, 10, 12, 'dl', 'hinge-b', { rir: 3, base: { lift: 'deadlift', ratio: 0.7 } })],
        [ex('B5-1', 3, 8, 12, 'mc', 'pushdown')],
      ],
    },
  },
  moves: {
    'press-a': move(['chest', 'front-delt'], ['triceps'], { heavy: true }),
    'press-b': move(['chest'], ['triceps']),
    curl: move(['biceps']),
    'hinge-a': move(['lower-back', 'glutes', 'hamstrings'], ['traps'], { heavy: true }),
    'pull-up': move(['lats'], ['biceps']),
    overhead: move(['front-delt'], ['side-delt', 'triceps'], { heavy: true }),
    'leg-curl': move(['hamstrings']),
    'leg-press': move(['quads'], ['glutes']),
    hold: move([], ['abs']),
    'hinge-b': move(['hamstrings'], ['glutes']),
    pushdown: move(['triceps']),
  },
});

const LIFTS = { bench: { e: 100 }, squat: { e: 150 }, deadlift: { e: 200 }, dbpress: { e: 40 }, curl: { e: 50 } };
/** A log: { 'A3-1': { 1: [60, [8, 7, 6]], ... } } for cycle 1, or with `c` for another cycle; a whole entry where the weight changes. */
function ctxOf(entries, c = 1, extra = {}) {
  const docs = { ...extra };
  for (const [id, weeks] of Object.entries(entries)) {
    const x = EX[id];
    for (const [w, e] of Object.entries(weeks)) {
      const key = sessionKey(c, +w, x.day);
      docs[key] ??= { x: {} };
      docs[key].x[id] = Array.isArray(e) ? { kg: e[0], r: e[1] } : e;
    }
  }
  return { docs, lifts: LIFTS };
}

check("start weights: the estimated max over the bottom of the range with the lift's own reps in hand, rounded down", () => {
  // 80% of a 100 kg bench = 80, for 6 reps at 1 RIR → 80 / (1 + 7/30) = 64.9 → 62.5
  assert.equal(targetFor(ctxOf({}), EX['A1-1'], 1, 1).kg, 62.5);
  assert.match(targetFor(ctxOf({}), EX['A1-1'], 1, 1).why, /, 1 rep short of failure$/);
  // Deadlift at 2 RIR: 200 / (1 + 6/30) = 166.7 → 165
  assert.equal(targetFor(ctxOf({}), EX['A2-1'], 1, 1).kg, 165);
  // A light hinge at 3 RIR, 10 reps: 140 / (1 + 13/30) = 97.7 → 97.5
  assert.equal(targetFor(ctxOf({}), EX['B4-6'], 1, 7).kg, 97.5);
  // Machines have no number to start from.
  assert.equal(targetFor(ctxOf({}), EX['A1-3'], 1, 1).kg, null);
});

check('the rule of progression: 8·7·6, then 8·8·7, then 8·8·8, then add 2.5 kg', () => {
  const x = EX['A3-1']; // barbell, 3 × 6–8
  const ctx = ctxOf({ 'A3-1': { 1: [60, [8, 7, 6]], 2: [60, [8, 8, 7]], 3: [60, [8, 8, 8]] } });
  const p = plan(ctx, x, 1, 1);
  assert.deepEqual([p[1].kg, p[1].r], [60, [8, 8, 7]]);
  assert.deepEqual([p[2].kg, p[2].r], [60, [8, 8, 8]]);
  assert.deepEqual([p[3].kg, p[3].r], [62.5, [6, 6, 6]]);
  assert.match(p[3].why, /add 2.5 kg/);
});

check('not even the best set near the range: the weight comes down', () => {
  const x = EX['A3-1']; // 3 × 6–8, a barbell
  const after = (reps, more = {}) => targetFor(ctxOf({ 'A3-1': { 1: [60, reps] } }), { ...x, ...more }, 1, 2);
  // 60 kg for 3 is a max of 66: for 6 reps with 1 in hand, 53.5.
  assert.deepEqual([after([3, 3, 2]).kg, after([3, 3, 2]).r], [52.5, [6, 6, 6]]);
  assert.match(after([3, 3, 2]).why, /^Too heavy for 6 reps, .*1 rep short of failure$/);
  // A second exercise starts light on purpose, but its own sets were as tired as the next will be: that is not taken off again.
  const second = after([3, 3, 2], { rir: 8 });
  assert.deepEqual([second.kg, /2 reps short of failure$/.test(second.why)], [52.5, true]);
  assert.equal(after([5, 3, 2]).kg, 60, 'one set a rep short: the weight is right');
  // The next block starts from there, and does not call less weight a win.
  const later = targetFor(ctxOf({ 'A3-1': { 5: [60, [3, 3, 2]] } }), x, 2, 1);
  assert.deepEqual([later.kg, /^After cycle 1: too heavy/.test(later.why)], [52.5, true]);
  // Where one step down would be far too light, the weight stays and the reps grow.
  assert.equal(targetFor(ctxOf({ 'A1-3': { 1: [5, [9, 8, 8]] } }), { ...EX['A1-3'], lo: 12, hi: 15 }, 1, 2).kg, 5);
  // Added weight counts the body in, and comes off altogether before the body does.
  const chins = (kg, extra) => targetFor(ctxOf({ 'A2-2': { 1: [kg, [2, 2, 1]] } }, 1, extra), EX['A2-2'], 1, 2).kg;
  assert.deepEqual([chins(10, { 'b:2026-01-01': { bw: 80 } }), chins(0, { 'b:2026-01-01': { bw: 80 } }), chins(10, {})], [0, 0, 10]);
});

check('every set past the top, as after the range came down: a weight worked out again, not one step', () => {
  const x = EX['A3-1']; // 3 × 6–8, a barbell
  const after = (reps) => targetFor(ctxOf({ 'A3-1': { 1: [60, reps] } }), x, 1, 2);
  // 60 kg for 12 is a max of 84: for 6 reps with 1 in hand, 68.1.
  assert.deepEqual([after([12, 12, 11]).kg, after([12, 12, 11]).r], [67.5, [6, 6, 6]]);
  assert.equal(after([12, 12, 11]).why, 'You can do more than 8, so worked out again for 6 reps, 1 rep short of failure');
  assert.equal(after([12, 10, 8]).kg, 62.5, 'one set only just there: one step');
  // Added weight counts the body in, and is one step where nobody knows what that weighs.
  const chins = (extra) => targetFor(ctxOf({ 'A2-2': { 1: [0, [15, 14, 13]] } }, 1, extra), EX['A2-2'], 1, 2).kg;
  assert.equal(chins({ 'b:2026-01-01': { bw: 80 } }), 15); // 120 / (1 + 7/30) = 97.3
  assert.equal(chins({}), KINDS.bx.inc);
});

check('a step that is a fifth of a light dumbbell waits until the reps pay for it', () => {
  const x = EX['A1-2']; // 3 × 8–12, dumbbells
  const after = (kg, reps) => targetFor(ctxOf({ 'A1-2': { 1: [kg, reps] } }), x, 1, 2);
  // 12.5 kg for 6, the fewest a weight is right with, is a max of 15: at 10 kg that is 15 reps.
  assert.deepEqual([after(10, [12, 12, 12]).kg, after(10, [12, 12, 12]).r], [10, [13, 13, 13]]);
  assert.match(after(10, [12, 12, 12]).why, /2.5 kg is 25% more: go on to 15 reps first/);
  assert.deepEqual([after(10, [18, 14, 13]).r, after(10, [15, 14, 11]).r], [[18, 15, 14], [15, 14, 12]], 'never fewer than were done');
  assert.deepEqual([after(10, [15, 15, 15]).kg, after(10, [15, 15, 15]).r], [12.5, [6, 6, 6]], 'for what they were worth there');
  assert.deepEqual([after(10, [17, 17, 17]).kg, after(10, [17, 17, 17]).r], [12.5, [8, 8, 8]]);
  assert.equal(after(25, [12, 12, 12]).kg, 27.5, 'a tenth is no such step');
  assert.equal(targetFor(ctxOf({ 'A3-1': { 1: [30, [8, 8, 8]] } }), EX['A3-1'], 1, 2).kg, 32.5, 'just paid for');
});

check('a set under the bottom of the range holds the weight there, and every set is still asked for more than it did', () => {
  const after = (r) => targetFor(ctxOf({ 'A3-1': { 2: [65, r] } }), EX['A3-1'], 1, 3); // 3 × 6–8
  assert.deepEqual([after([7, 6, 5]).kg, after([7, 6, 5]).r], [65, [8, 7, 6]]);
  assert.equal(after([7, 6, 5]).why, 'Same weight, 1 more rep a set');
  assert.deepEqual([after([6, 5, 3]).r, after([6, 5, 3]).why], [[7, 6, 4], 'Same weight, 1 more rep a set, until every set reaches 6']);
  assert.deepEqual(after([5, 7, 4]).r, [8, 8, 5], 'what a later set did, the fresher one before it can too');
  assert.deepEqual(after([7, 5, 5, 7]).r, [8, 8, 8], 'and so can they all where one added after them did it');
});

check('more weight as soon as every set would still be in the range with it, and never for less than was done', () => {
  const after = (r, id = 'A1-1') => targetFor(ctxOf({ [id]: { 2: [60, r] } }), EX[id], 1, 3); // 3 × 6–10, a barbell
  // 60 kg for 10 is a max of 80: at 62.5 kg that is 8 reps.
  assert.deepEqual([after([10, 10, 10]).kg, after([10, 10, 10]).r], [62.5, [8, 8, 8]]);
  assert.equal(after([10, 10, 10]).why, 'Every set hit 10: add 2.5 kg');
  // The last would still do six.
  assert.deepEqual([after([10, 9, 8]).kg, after([10, 9, 8]).r], [62.5, [8, 7, 6]]);
  assert.equal(after([10, 9, 8]).why, 'Add 2.5 kg, as every set should still make 6 reps');
  assert.deepEqual([after([10, 8, 7]).kg, after([10, 8, 7]).r], [60, [10, 9, 8]], 'the last would not');
  assert.deepEqual([after([8, 8, 8]).kg, after([8, 8, 8]).r], [62.5, [6, 6, 6]], 'and none has to be at the top for it');
  assert.equal(after([7, 7, 7]).kg, 60);
});

check('the first sets go up on their own where the last are far behind', () => {
  const x = { ...EX['A4-6'], s: 3 }; // 3 × 10–12, a machine
  const after = (kg, r) => { const t = next(x, { kg, r }); return [tgtText(x, t), t.why]; };
  // 45 kg for 12 is a max of 63: at 47.5 kg that is 10. The last set would need six weeks for as much.
  assert.deepEqual(after(45, [12, 12, 6]), ['47.5 kg × 10 · 10, 45 kg × 7', 'Your first 2 sets hit 12: 47.5 kg for them, 1 more rep for the rest']);
  assert.equal(after(45, [12, 11, 10])[0], '45 kg × 12 · 12 · 11', 'a week or two behind is close enough');
});

check('who trains under the range by choice keeps the weight, and gets more of it from eight reps', () => {
  const x = { ...EX['A4-6'], s: 3, lo: 15, hi: 20 }; // 3 × 15–20, a machine
  const after = (kg, r) => { const t = next(x, { kg, r }); return [tgtText(x, t), t.why]; };
  assert.deepEqual(after(45, [7, 6, 6]), ['45 kg × 8 · 7 · 7', 'Same weight, 1 more rep a set, until every set reaches 8']);
  // 45 kg for 10 is a max of 60: at 47.5 kg that is 8.
  assert.deepEqual(after(45, [11, 10, 10]), ['47.5 kg × 9 · 8 · 8', 'Add 2.5 kg, as every set should still make 8 reps']);
  // 45 kg for 5 is a max of 52.5: for 8 with one in hand 40.4.
  assert.deepEqual(after(45, [5, 5, 4]), ['40 kg × 8 · 8 · 8', 'Too heavy for 8 reps, so worked out again, 1 rep short of failure']);
  // The next pin is 15% more. A log that says little is lost to weight has 50 kg for 11 good for 8 there, the books for 5: a rep more first.
  const stack = { ...x, s: 2, pins: [42.5, 50, 57.5, 65] };
  assert.equal(tgtText(stack, next(stack, { kg: 50, r: [11, 11] }, 0, 7)), '50 kg × 12 · 12');
  assert.equal(tgtText(stack, next(stack, { kg: 50, r: [13, 12] }, 0, 7)), '57.5 kg × 10 · 9');
  // No weight at all is none to work anything out from.
  const crunch = { ...EX['A1-4'], lo: 12, hi: 15 };
  assert.equal(tgtText(crunch, next(crunch, { kg: 0, r: [14, 13] })), '0 kg × 15 · 14');
  assert.equal(tgtText(crunch, next(crunch, { kg: 0, r: [15, 15] })), '2.5 kg × 12 · 12');
});

check('the log teaches what more weight costs, and no target knows the sets it is asked of', () => {
  const x = EX['A3-1']; // 3 × 6–8, a barbell
  // Ten kilos more take two reps of one, and six of another, as the books have it. Both then do 65 kg for 7.
  const tough = { 1: [60, [8, 8, 8]], 2: [70, [6, 6, 6]], 3: [65, [7, 7, 7]] };
  const plain = { 1: [60, [10, 10, 10]], 2: [70, [4, 4, 4]], 3: [65, [7, 7, 7]] };
  const R = (weeks) => Math.round(taught(ctxOf({ 'A3-1': weeks })).R);
  assert.deepEqual([R({}), R(tough) < 20, Math.abs(R(plain) - 30) < 3], [30, true, true], `${R(tough)} and ${R(plain)}`);
  const then = (weeks) => tgtText(x, targetFor(ctxOf({ 'A3-1': weeks }), x, 1, 4));
  assert.deepEqual([then(tough), then(plain)], ['67.5 kg × 6 · 6 · 6', '65 kg × 8 · 8 · 8']);
  assert.equal(then({ ...plain, 4: [80, [8, 8, 8]] }), then(plain), 'its own sets change nothing');
});

check('the page holds its own targets against what was done, and says what a tenth more weight costs', () => {
  const x = EX['A3-1'];
  /** Five weeks of every set done at the weight asked, `miss` reps short of the number. */
  const five = (miss) => {
    const weeks = {};
    for (let w = 1; w < 6; w++) {
      const t = targetFor(ctxOf({ 'A3-1': weeks }), x, 1, w);
      weeks[w] = [t.kg, t.r.map((r) => r - miss)];
    }
    return offBy(ctxOf({ 'A3-1': weeks }));
  };
  assert.deepEqual([five(0), five(1).off > 0, offBy(ctxOf({}))], [{ off: 0, apart: 0 }, true, null]);
  assert.deepEqual(tenth({ ...taught(ctxOf({})), R: 5 }).map((n) => n.toFixed(1)), ['1.4', '3.6']);
});

check('straight after another exercise for the same muscle fewer reps are asked, and more again once it stands alone', () => {
  const x = EX['A3-1']; // 3 × 6–8, for the front delts
  const other = (mv) => ({ ...EX['A1-1'], id: 'A3-2', mv, base: undefined });
  const pair = (mv) => ({ list: [{ ...other(mv), n: '1A' }, { ...x, n: '1B' }] });
  const log = (kg, r) => ({ x: { 'A3-1': { kg, r } } });
  const on = (w, docs) => {
    applyEdits(docs);
    try {
      const y = dayList(w, 3, 1).find((o) => o.id === 'A3-1');
      const t = targetFor({ docs, lifts: LIFTS }, y, 1, w);
      return [tgtText(y, t), t.why];
    } finally {
      applyEdits({});
    }
  };
  const alone = { 's:c1-w1-d3': log(60, [8, 7, 7]) };
  const second = { ...alone, [editKey('A', 3, 1, 2)]: pair('press-a') };
  assert.deepEqual(on(2, alone), ['60 kg × 8 · 8 · 8', 'Same weight, 1 more rep a set']);
  assert.deepEqual(on(2, second), ['60 kg × 7 · 6 · 6', 'Same weight, 1 more rep a set; 2 reps fewer, as the muscle is more tired here than the last time']);
  assert.deepEqual(on(2, { ...alone, [editKey('A', 3, 1, 2)]: pair('press-b') }), on(2, alone), 'one for another muscle takes nothing');
  assert.deepEqual(on(3, { ...second, 's:c1-w2-d3': log(60, [6, 6, 5]) })[0], '60 kg × 7 · 7 · 6', 'the week after it is the same pair');
  const again = on(3, { ...second, 's:c1-w2-d3': log(60, [6, 6, 5]), [editKey('A', 3, 1, 3)]: { list: [x] } });
  assert.match(again[1], /; 2 reps more, as the muscle is fresher here than the last time$/);
  // Never trained: lighter than on its own, by those reps. 62 / (1 + 7/30) = 50.3, and 62 / (1 + 9/30) = 47.7.
  assert.equal(on(1, {})[0], '50 kg × 6 · 6 · 6');
  assert.deepEqual(on(1, { [editKey('A', 3, 1, 1)]: pair('press-a') }), ['47.5 kg × 6 · 6 · 6', 'Start weight est. from your bench, 1 rep short of failure, and lighter, as the muscle is tired by then']);
});

check('weeks not logged are projected from the target before them', () => {
  const p = plan(ctxOf({}), EX['A1-1'], 1, 1);
  // 62.5 kg for 8 is a max of 79.2: at 65 kg that is 6.
  assert.deepEqual(p.map((t) => t.r[0]), [6, 7, 8, 6, 7, 6]);
  assert.deepEqual(p.map((t) => t.kg), [62.5, 62.5, 62.5, 65, 65, 65]);
});

check('deload: half the sets, rounded up, at the weight before it', () => {
  const ctx = ctxOf({ 'A4-6': { 5: [40, [12, 12, 11, 10]] } });
  const t = targetFor(ctx, EX['A4-6'], 1, 6);
  assert.equal(t.n, 2);
  assert.equal(t.kg, 40);
  assert.match(tgtText(EX['A4-6'], t), /^40 kg × 10 · 10$/);
});

check('a new cycle starts from the last beast-mode week of the one before', () => {
  const ctx = ctxOf({ 'A3-1': { 5: [70, [8, 8, 8]], 6: [70, [6, 6]] } });
  const t = targetFor(ctx, EX['A3-1'], 2, 1);
  assert.equal(t.kg, 72.5);
  assert.match(t.why, /^Beat cycle 1/);
});

check('weighted pull-ups start at bodyweight and add weight at the top of the range', () => {
  assert.equal(tgtText(EX['A2-2'], targetFor(ctxOf({}), EX['A2-2'], 1, 1)), 'Bodyweight × 6 · 6 · 6');
  const t = targetFor(ctxOf({ 'A2-2': { 2: [0, [10, 10, 10]] } }), EX['A2-2'], 1, 3);
  assert.equal(tgtText(EX['A2-2'], t), '+2.5 kg × 6 · 6 · 6');
});

check('leg raises past their range: a weight to hold, not reps without end', () => {
  MOVES.raise = { ...MOVES.hold, name: 'Hanging leg raise', p: ['abs'], k: 'bw' };
  MOVES.side = { ...MOVES.raise, name: 'Side raise', hold: { of: '', use: '', or: [['Hands at the head', ''], ['Plate at the chest', '']] } };
  MOVES.wheel = { ...MOVES.raise, name: 'Wheel rollout' };
  const raise = { ...EX['A1-3'], k: 'bw', s: 2, lo: 12, hi: 15, mv: 'raise', t: '' };
  const go = (e, x = raise) => { const t = next(x, e, 0); return [t.kg, t.r, t.why]; };
  assert.deepEqual([raise, { ...raise, mv: 'side' }, { ...raise, mv: 'wheel' }, { ...raise, lo: null, hi: null }, EX['A1-3']].map(holds), ['dumbbell between the feet', 'plate at the chest', null, null, null]);
  assert.deepEqual(go({ kg: null, r: [18, 18] }), [2.5, [12, 12], 'Every set hit 15: hold 2.5 kg (dumbbell between the feet), back to 12']);
  MOVES.shin = { ...MOVES.raise, name: 'Shin raise', p: ['tibialis'], gear: 'Bodyweight, a wall' };
  assert.equal(holds({ ...raise, mv: 'shin' }), 'dumbbell in each hand', 'standing with the back to a wall');
  assert.deepEqual(go({ kg: 2.5, r: [15, 15] }), [5, [12, 12], 'Every set hit 15: add 2.5 kg, back to 12']);
  assert.deepEqual([go({ kg: 2.5, r: [13, 12] }).slice(0, 2), go({ kg: null, r: [18, 13] }).slice(0, 2)], [[2.5, [14, 13]], [0, [18, 14]]], 'one more rep, but none past the top');
  assert.deepEqual(go({ kg: null, r: [18, 18] }, { ...raise, mv: 'wheel' }).slice(0, 2), [null, [19, 19]], 'on a wheel there is nothing to hold');
  assert.deepEqual([tgtText(raise, { kg: 0, r: [18, 14], why: '' }), tgtText(raise, { kg: 2.5, r: [12, 12], why: '', up: true }), logText(raise, { kg: 0, r: [18, 14] }), logText(raise, { kg: 2.5, r: [12, 12] }), cell(raise, { kg: 2.5, r: [12, 11] })],
    ['18 · 14', '+2.5 kg × 12 · 12+', '18 · 14', '+2.5 kg × 12 · 12', '+2.5 × 12/11']);
  // What it measures goes on in reps: 12 with 2.5 kg are worth 16 without, so a record stays one.
  const reps = (e) => measure({ docs: {}, lifts: {} }, raise, e);
  assert.deepEqual([reps({ kg: null, r: [18, 18] }), reps({ kg: 2.5, r: [12, 12] }), reps({ kg: 2.5, r: [15, 15] }), reps({ kg: 5, r: [12, 12] })], [36, 32, 38, 40]);
  const point = (e) => ({ x: raise, e, m: reps(e) });
  assert.deepEqual(versus(point({ kg: 2.5, r: [12, 12] }), point({ kg: null, r: [18, 18] })), { d: 1, say: '+2.5 kg' }, 'the weight that was asked for is no step back');
  assert.equal(versus(point({ kg: 0, r: [19, 18] }), point({ kg: null, r: [18, 18] })).say, '+1 rep');
});

check('a machine that helps: less help is more weight', () => {
  const x = { ...EX['A2-2'], k: 'as', lo: 8, hi: 12 };
  const after = (kg, r, body) => {
    const t = next(x, { kg, r }, body);
    return [tgtText(x, t), t.why];
  };
  assert.deepEqual(after(-20, [9, 8, 8], 80), ['20 kg of help × 10 · 9 · 9', 'Same help, 1 more rep a set']);
  // 60 kg of the body for 12 is a max of 84: at 62.5 kg that is 10.
  assert.deepEqual(after(-20, [12, 12, 12], 80), ['17.5 kg of help × 10 · 10 · 10', 'Every set hit 12: take 2.5 kg of help off']);
  assert.deepEqual(after(-20, [12, 12, 12], null), ['17.5 kg of help × 8 · 8 · 8', 'Every set hit 12: take 2.5 kg of help off, back to 8'], 'with no bodyweight on record it starts again');
  assert.deepEqual(after(-1, [12, 12, 12], 80), ['No help × 11 · 11 · 11', 'Every set hit 12: take 1 kg of help off']);
  assert.match(after(0, [12, 12, 12], 80)[1], /^You need no help any more/);
  // 60 kg of the body for 4 is a max of 68: for 8 with 1 in hand 52.3, so 27.5 kg of the 80 are the machine's.
  assert.deepEqual(after(-20, [4, 3, 3], 80), ['27.5 kg of help × 8 · 8 · 8', 'Too heavy for 8 reps, so worked out again, 1 rep short of failure']);
  // One set with more help is a lighter one, and goes on from there.
  assert.equal(tgtText(x, next(x, { kg: -20, r: [12, 12, 12], k: [null, null, -30] }, 80)), '17.5 kg of help × 10 · 10, 27.5 kg of help × 10');
  assert.deepEqual([dropTo(x, -20), logText(x, { kg: -20, r: [9, 8], dr: [{ kg: -30, r: 5 }] })], [-30, '20 kg of help × 9 · 8, drop to 30 kg of help × 5']);
  assert.equal(cell(x, { kg: -20, r: [9, 8, 8] }), '−20 × 9/8/8');
  const ctx = (e, extra = {}) => ({ lifts: {}, docs: { 'p:A2-c1-w1': { list: [x] }, 's:c1-w2-d2': { t: '2026-01-02', x: { 'A2-2': e } }, ...extra } });
  const was = MOVES['pull-up'].k;
  MOVES['pull-up'].k = 'as';
  const best = (e, extra) => {
    const c = ctx(e, extra);
    applyEdits(c.docs);
    return history(c, 'pull-up')[0].m;
  };
  const weighed = { 'b:2026-01-01': { bw: 80 } };
  assert.equal(best({ kg: -20, r: [9, 8, 8] }, weighed), 78, '60 kg for 9');
  assert.equal(best({ kg: null, r: [9, 8, 8] }, weighed), 0, 'help that was not written down says nothing of strength');
  assert.equal(best({ kg: -20, r: [9, 8, 8] }), 25, 'with no bodyweight, the reps');
  assert.equal(tonnage(ctx({ kg: -20, r: [9, 8, 8] }), 1, 2), 0);
  assert.equal(tgtText(x, targetFor(ctx({ kg: null, r: [] }), x, 1, 1)), 'With help × 8 · 8 · 8');
  MOVES['pull-up'].k = was;
  applyEdits({});
});

check('holds grow by 5 seconds up to the top of the range', () => {
  const t = targetFor(ctxOf({ 'A5-10': { 2: [null, [25, 30, 20]] } }), EX['A5-10'], 1, 3);
  assert.deepEqual(t.r, [30, 30, 25]);
});

check('weekly volume: logged sets per group against the plan', () => {
  const ctx = ctxOf({ 'A1-1': { 2: [60, [8, 8, null]] }, 'A1-2': { 2: [30, [10, 10, 9]] } });
  assert.equal(volume(ctx, 1, 2).chest, 5);
  assert.equal(plannedVolume(2, 1).chest, 9);
  assert.equal(plannedVolume(6, 1).chest, 6); // deload: 2 + 2 + 2, each rounded up
});

check('weekly volume per muscle, and on one day of the week', () => {
  const ctx = ctxOf({ 'A1-1': { 2: [60, [8, 8, null]] }, 'A1-2': { 2: [30, [10, 10, 9]] } });
  assert.deepEqual([volume(ctx, 1, 2, musclesOf).chest, plannedVolume(2, 1, musclesOf).chest], [volume(ctx, 1, 2).chest, plannedVolume(2, 1).chest]);
  const days = [1, 2, 3, 4, 5].map((d) => volume(ctx, 1, 2, groupsOf, d).chest);
  assert.deepEqual([days[0], days.reduce((a, b) => a + b)], [volume(ctx, 1, 2).chest, volume(ctx, 1, 2).chest]);
  assert.equal(volume(ctx, 1, 2, groupsOf, 2).chest, 0);
});

check('the body: every muscle is drawn, and named beside it once', () => {
  const drawn = new Set(['front', 'back'].flatMap((v) => bodyMap(v).parts.map((p) => p.m)));
  for (const m of Object.keys(MUSCLE_NAMES)) assert.ok(drawn.has(m), `${m} is nowhere on the body`);
  assert.deepEqual([...TAGS.front, ...TAGS.back].map(([m]) => m).sort(), Object.keys(MUSCLE_NAMES).sort());
  for (const v of ['front', 'back']) {
    const { head, side, creases, parts } = bodyMap(v);
    for (const [m] of TAGS[v]) assert.ok(parts.some((p) => p.m === m), `${m} is named on the ${v}, where it is not drawn`);
    for (const p of [...parts, ...[head, ...side, creases].map((d) => ({ n: 'body', d, f: '', y: [0, 1] }))]) {
      assert.match(p.d, /^M[-\d]/, p.n);
      assert.ok(!/NaN|undefined/.test(p.d + p.f) && p.y[0] < p.y[1], `${p.n} is broken`);
    }
  }
});

check('progress: estimated max per session, and the best before a session', () => {
  const ctx = ctxOf({ 'A3-1': { 1: [60, [8, 7, 6]], 2: [60, [8, 8, 7]] } });
  const h = history(ctx, 'overhead');
  assert.equal(h.length, 2);
  assert.equal(h[0].m, Math.round(e1rm(60, 8) * 10) / 10);
  assert.equal(bestBefore(ctx, 'overhead', 1, 3, 3), 76);
  assert.equal(bestBefore(ctx, 'overhead', 1, 1, 3), null);
});

check('recovery check: two drops in a row on the first lift flags the next session', () => {
  const ctx = ctxOf({ 'A1-1': { 2: [70, [8, 8, 8]], 3: [70, [7, 7, 7]], 4: [70, [6, 6, 6]] } });
  assert.equal(recoveryFlag(ctx, 1, 5, 1), true);
  assert.equal(recoveryFlag(ctxOf({ 'A1-1': { 2: [70, [8, 8, 8]], 3: [70, [7, 7, 7]] } }), 1, 5, 1), false);
});

check('up next: the session after the last one logged', () => {
  assert.deepEqual(nextUp(ctxOf({})), { c: 1, w: 1, d: 1 });
  assert.deepEqual(nextUp(ctxOf({ 'A2-1': { 3: [100, [5, 5]] } })), { c: 1, w: 3, d: 3 });
  assert.deepEqual(nextUp(ctxOf({ 'B5-1': { 12: [30, [10, 10, 10]] } })), { c: 2, w: 1, d: 1 });
});

check('a day marked complete counts as trained, and a set done as planned counts as done', () => {
  const ctx = ctxOf({}, 1, { [sessionKey(1, 2, 4)]: { f: true, x: {} } });
  assert.deepEqual(nextUp(ctx), { c: 1, w: 2, d: 5 });
  assert.deepEqual(daysDone(ctx, 1, 2), [false, false, false, true, false]);
  const done = ctxOf({}, 1, { [sessionKey(1, 2, 2)]: { x: { 'A2-2': { kg: null, r: [9, null, null], d: true } } } });
  assert.deepEqual(sessionSets(done, 1, 2, 2), { done: 3, planned: 5, extra: 0 });
});

check('sets added to an exercise count as work done, never against its target', () => {
  const three = ctxOf({ 'A1-1': { 2: [60, [10, 10, 10]] } });
  const four = ctxOf({ 'A1-1': { 2: [60, [10, 10, 10, 5]] } });
  assert.deepEqual(targetFor(four, EX['A1-1'], 1, 3), targetFor(three, EX['A1-1'], 1, 3), 'next week asks the same');
  assert.equal(volume(four, 1, 2).chest, volume(three, 1, 2).chest + 1);
  assert.deepEqual(sessionSets(four, 1, 2, 1), { done: 3, planned: 11, extra: 1 });
  assert.equal(cell(EX['A1-1'], { kg: 60, r: [10, 10, 10, 5] }), '60 × 10/10/10/5');
  assert.equal(cell(EX['A1-1'], { kg: 60, r: [10, 10, 10, null] }), '60 × 10/10/10', 'added, not done yet');
  // Pull-ups, bodyweight unknown: total reps of the three planned sets.
  const reps = (r) => history(ctxOf({ 'A2-2': { 2: [null, r] } }), 'pull-up')[0].m;
  assert.equal(reps([8, 8, 8, 8]), reps([8, 8, 8]));
  const ticked = ctxOf({}, 1, { [sessionKey(1, 2, 2)]: { x: { 'A2-2': { kg: null, r: [null, null, null, 7], d: true } } } });
  assert.deepEqual(sessionSets(ticked, 1, 2, 2), { done: 3, planned: 5, extra: 1 });
  assert.equal(logged({ kg: null, r: [null, null, null, null] }), false, 'a set only added is nothing logged');
  assert.equal(logged({ kg: null, r: [null, null, null, 4] }), true);
});

check('sets taken off an exercise are not asked for, and the others decide', () => {
  const x = EX['A3-1']; // 3 × 6–8
  const two = ctxOf({ 'A3-1': { 2: [60, [8, 8]] } });
  assert.deepEqual(sessionSets(two, 1, 2, 3), { done: 2, planned: 2, extra: 0 });
  assert.deepEqual([targetFor(two, x, 1, 3).kg, targetFor(two, x, 1, 3).r], [62.5, [6, 6, 6]], 'both reached the top; next week asks for all three again');
  assert.equal(targetFor(ctxOf({ 'A3-1': { 2: [60, [8, 8, null]] } }), x, 1, 3).kg, 60, 'a set asked for and left out still counts against it');
  assert.deepEqual(sessionSets(ctxOf({ 'A3-1': { 2: [null, [null, null]] } }), 1, 2, 3), { done: 0, planned: 2, extra: 0 }, 'before any is done');
  assert.deepEqual(sessionSets(ctxOf({ 'A3-1': { 2: { kg: null, r: [null, null], d: true } } }), 1, 2, 3), { done: 2, planned: 2, extra: 0 });
  assert.equal(logged({ kg: null, r: [null] }), false, 'and that alone is nothing logged');
  assert.equal(volume(two, 1, 2)['front-delt'], 2);
  assert.equal(cell(x, { kg: 60, r: [8, 8] }), '60 × 8/8');
  assert.deepEqual(sessionSets(ctxOf({ 'A4-6': { 6: [40, [10]] } }), 1, 6, 4), { done: 1, planned: 1, extra: 0 }, 'one of the two of a deload');
});

check('a set out of its range asks for another weight at once', () => {
  const x = EX['A3-1']; // 3 × 6–8, a barbell
  const to = (e, y = x, extra = {}) => fromHere(ctxOf({}, 1, extra), y, e);
  const weighed = { 'b:2026-01-01': { bw: 80 } };
  assert.equal(to({ kg: 60, r: [12, null, null] }), 67.5, 'a max of 84, for 6 reps with 1 in hand');
  assert.equal(to({ kg: 60, r: [8, null, null] }), null, 'the top itself is what was asked');
  assert.equal(to({ kg: null, r: [12, null, null] }), null, 'at no weight nobody can say');
  assert.equal(to({ kg: 67.5, r: [12, 7, null], k: [60, null, null] }), null, 'the last set done decides');
  assert.equal(to({ kg: 0, r: [15, null, null] }, EX['A2-2'], weighed), 15, 'the body counts in');
  assert.equal(to({ kg: 0, r: [15, null, null] }, EX['A2-2']), null);
  assert.equal(to({ kg: null, r: [40, null, null] }, EX['A5-10']), null, 'a hold has no weight');
  // Under it: a max of 66 is 52.5 kg for 6.
  assert.equal(to({ kg: 60, r: [3, null, null] }), 52.5);
  assert.equal(to({ kg: 60, r: [5, null, null] }), null, 'a rep short is near enough');
  assert.equal(to({ kg: 60, r: [3, null, null], k: [70, null, null] }), null, 'too heavy alone: the others are right by it');
  assert.equal(to({ kg: 60, r: [1, null, null], k: [65, null, null] }), 52.5, 'and too heavy too by this one');
  assert.equal(to({ kg: 60, r: [7, null, null], k: [45, null, null] }), null, 'light, and in the range: as meant');
  assert.equal(to({ kg: 20, r: [3, null, null] }, EX['A2-2'], weighed), 10);
  // A second exercise starts light on purpose; its own sets say what it takes from there.
  assert.equal(to({ kg: 60, r: [3, null, null] }, { ...x, rir: 8 }), 52.5);
  // Taken up: the first set was lighter then, and next week it joins the others.
  const t = targetFor(ctxOf({ 'A3-1': { 2: { kg: 67.5, r: [12, 7, 6], k: [60, null, null] } } }), x, 1, 3);
  assert.deepEqual([t.kg, t.r], [67.5, [8, 8, 7]]);
});

check('the reps asked of a set go with the weight it is at', () => {
  const asks = (L, i = 0, x = EX['A3-1'], t = { kg: 60, r: [7, 7, 7] }) => repsAt(ctxOf({}), x, t, { kg: 60, r: [], ...L }, i);
  const own = (kg) => asks({ k: [kg] });
  assert.deepEqual([own(null), own(62.5), own(65), own(70), own(90)], [7, 6, 5, 2, 1], 'as much work at a heavier one');
  assert.deepEqual([own(57.5), own(50)], [8, 8], 'more at a lighter one, as far as the range goes');
  assert.deepEqual([asks({ kg: 65 }), asks({ kg: 65 }, 2)], [5, 5], 'whichever box it is typed in');
  assert.equal(asks({ r: [12], k: [null, 70] }, 1), 6, 'a set that showed more asks for more');
  assert.equal(asks({}, 3), 7, 'one added past the plan is as the last');
  assert.deepEqual([0, 2].map((i) => asks({ k: [null, null, 50] }, i, EX['A3-1'], { kg: 60, r: [8, 7, 6], k: [null, null, 50] })), [8, 6], 'at the weight asked of it');
  const pull = { kg: 10, r: [8, 8, 8] };
  assert.deepEqual([asks({ kg: 10, k: [20] }, 0, EX['A2-2'], pull), asks({ kg: 10, k: [0] }, 0, EX['A2-2'], pull)], [6, 8], 'with no bodyweight on record');
  // 30 kg for 12 is a max of 42: at 35 kg that is 6.
  assert.equal(asks({ kg: 35, r: [12], k: [30] }, 1, EX['A3-1'], { kg: null, r: [8, 8, 8] }), 6, 'taken up where no weight was known');
});

check('the last set goes on past its number where the card says so, and never in a deload', () => {
  const said = (t, w = 2) => {
    const x = { ...EX['A4-6'], t };
    return [tgtText(x, targetFor(ctxOf({ 'A4-6': { 1: [40, [10, 10, 10, 10]] } }), x, 1, w)), cell(x, targetFor(ctxOf({}), x, 1, w), true)];
  };
  assert.deepEqual(said('Hold back; last set to failure'), ['40 kg × 11 · 11 · 11 · 11+', '? × 11/11/11/11+']);
  assert.deepEqual(said('Hold back'), ['40 kg × 11 · 11 · 11 · 11', '? × 11/11/11/11']);
  assert.equal(said('Last set: drop set', 6)[0], '42.5 kg × 10 · 10');
});

check('every set goes on from the weight it was done at', () => {
  const after = (id, e) => next(EX[id], e, id === 'A2-2' ? null : 0); // by the books: what the log teaches has a check of its own
  const said = (r, k) => {
    const t = after('A3-1', { kg: 60, r, k }); // 3 × 6–8, a barbell
    return [tgtText(EX['A3-1'], t), t.why];
  };
  const o = null;
  // In the range: from its own weight.
  assert.deepEqual(said([6, 8, 8], [70, o, o]), ['70 kg × 7, 62.5 kg × 6 · 6', '70 kg: 1 more rep a set; 60 kg: add 2.5 kg']);
  assert.deepEqual(said([7, 6, 8], [o, o, 50]), ['60 kg × 8 · 7, 52.5 kg × 6', '60 kg: 1 more rep a set; 50 kg: add 2.5 kg']);
  assert.deepEqual(said([6, 7, 6], [70, o, 50]), ['70 kg × 7, 60 kg × 8, 50 kg × 7', 'Every set at its own weight, 1 more rep a set']);
  assert.equal(after('A3-1', { kg: 60, r: [6, 7, 6], k: [70, o, 50] }).kg, 60, 'and the weight box keeps the one that was in it');
  // Too heavy for it: what it was worth at the weight of the others, wherever it came.
  assert.deepEqual(said([3, 7, 6], [70, o, o]), ['60 kg × 8 · 8 · 7', 'Same weight, 1 more rep a set; 70 kg × 3 counts as 8 reps at 60 kg']);
  assert.equal(said([6, 6, 3], [o, o, 70])[0], '60 kg × 8 · 8 · 8', 'and the fresher ones are asked for as much');
  assert.equal(said([8, 8, 3], [o, o, 70])[0], '62.5 kg × 7 · 7 · 7');
  assert.equal(said([3, 7, 6], [80, o, o])[0], '72.5 kg × 6, 60 kg × 8 · 7', 'a max of 88 says more than that');
  assert.deepEqual(said([4, 4, 7], [65, 65, o]), ['60 kg × 8 · 8 · 8', 'Same weight, 1 more rep a set; 65 kg × 4 counts as 7 reps at 60 kg'], 'so were most');
  assert.deepEqual(said([5, 2, 6], [70, 80, o]), ['70 kg × 6 · 6, 60 kg × 7', 'Every set at its own weight, 1 more rep a set; 80 kg × 2 counts as 6 reps at 70 kg'], 'at the next one down that was right');
  // Four weights, one of them too heavy: a top weight and one for the sets after it are enough. 95 kg for 1 is a max of 98.2, and at 80 kg that is 6.
  assert.equal(tgtText(EX['A4-6'], next({ ...EX['A4-6'], k: 'bl', lo: 4, hi: 6 }, { kg: 60, r: [4, 1, 5, 8], k: [80, 95, 70, o] })), '80 kg × 6 · 6, 65 kg × 6 · 5');
  // What a later set can take, those before it can too.
  assert.deepEqual(said([8, 8, 7], [o, o, 65]), ['65 kg × 8 · 8 · 8', 'Start at 65 kg, the weight you came to last time; 1 more rep a set']);
  assert.equal(said([12, 7, 6], [50, o, o])[0], '60 kg × 8 · 8 · 7');
  assert.equal(said([7, 6, 8], [o, o, 57.5])[0], '60 kg × 8 · 7 · 7', 'caught up');
  assert.equal(said([7, 8, 8], [62.5, o, o])[0], '62.5 kg × 8 · 6 · 6', 'done there before');
  assert.equal(said([8, 8, 8], [55, 55, 55])[0], '57.5 kg × 6 · 6 · 6', 'whichever box it was typed in');
  assert.equal(said([7, 7, 0], [o, o, 70])[0], '60 kg × 8 · 8 · 8', 'no rep says nothing, and a set not done is asked for as many as the one before it');
  assert.equal(tgtText(EX['A3-1'], after('A3-1', { kg: 70, r: [4, 6], k: [o, 60] })), '60 kg × 8 · 7 · 7', 'also where the others were at two weights');
  // A step that costs much waits for the reps that pay for it, unless a heavier set after shows that it can be taken.
  const cable = (kg, r, k = [o, o, o]) => tgtText(EX['A1-3'], after('A1-3', { kg, r, k })); // 3 × 8–12, a machine
  assert.equal(cable(10, [12, 12, 12]), '10 kg × 13 · 13 · 13');
  assert.equal(cable(10, [12, 12, 8], [o, o, 12.5]), '12.5 kg × 9 · 9 · 9');
  assert.equal(cable(10, [8, 12, 12], [12.5, o, o]), '12.5 kg × 9, 10 kg × 13 · 13', 'one before them shows it of itself alone');
  // Six reps are enough to stay at a weight, and too few to bring the sets before them there: those get the step they showed.
  assert.equal(cable(15, [12, 12, 6], [o, o, 20]), '17.5 kg × 11 · 11, 20 kg × 7');
  // Of more sets than planned, one far too heavy before sets in the range was a try.
  assert.equal(said([3, 7, 7, 6], [80, o, o, o])[0], '60 kg × 8 · 8 · 7');
  // Both far past the top: 30 kg for 20 is a max of 50, and for 8 with one in hand 38.5. The lighter one goes there with it, for as many.
  assert.equal(cable(30, [20, 20], [25, o]), '37.5 kg × 8 · 8 · 8');
  // Of the sets added that day a heavier one counts, and only for it.
  assert.equal(said([8, 8, 8, 7], [o, o, o, 65])[0], '65 kg × 8 · 8 · 8');
  assert.equal(said([7, 7, 7, 3], [o, o, o, 70])[0], '60 kg × 8 · 8 · 8');
  assert.equal(said([8, 8, 8, 5], [o, o, o, 50])[0], '62.5 kg × 6 · 6 · 6');
  // More sets than planned: the light ones before the working weight were a warm-up.
  assert.equal(said([12, 8, 7, 6], [30, 50, o, o])[0], '60 kg × 8 · 8 · 7');
  assert.equal(said([12, 10, 7, 7, 6], [30, 45, o, o, o])[0], said([7, 7, 6], [o, o, o])[0]);
  // Pull-ups that end on bodyweight.
  assert.equal(tgtText(EX['A2-2'], after('A2-2', { kg: 10, r: [10, 10, 7], k: [o, o, 0] })), '+12.5 kg × 6 · 6, bodyweight × 8');
  // The weeks after are projected the same way, the table shows it, and it starts the next cycle. As many reps at 70 kg as at
  // 60 kg say that weight costs this one little: 7 are enough for a step.
  const x = EX['A3-1'];
  const six = plan(ctxOf({ 'A3-1': { 1: { kg: 60, r: [6, 6, 6], k: [70, o, o] } } }), x, 1, 1);
  assert.deepEqual(six.slice(1, 5).map((t) => cell(x, t, true)), ['70 × 7, 60 × 7/7', '72.5 × 6, 62.5 × 6/6', '72.5 × 7, 62.5 × 7/7', '75 × 6, 65 × 6/6']);
  assert.equal(targetFor(ctxOf({ 'A2-2': { 5: { kg: 10, r: [10, 10, 4], k: [o, o, 0] } } }), EX['A2-2'], 2, 1).kg, 12.5);
  // A weight left blank is the one asked for, and no deload is at one that was too heavy.
  assert.equal(targetFor(ctxOf({ 'A3-1': { 2: [60, [8, 8, 7]], 3: { kg: o, r: [8, 8, 8], k: [o, o, 50] } } }), x, 1, 4).kg, 62.5);
  assert.deepEqual([[7, 7, 6], [3, 3, 3]].map((r) => targetFor(ctxOf({ 'A3-1': { 5: [60, r] } }), x, 1, 6).kg), [60, 52.5]);
});

check('records read the sets at the working weight or over it', () => {
  const best = (id, e, extra) => history(ctxOf({ [id]: { 2: e } }, 1, extra), EX[id].mv)[0].m;
  const one = (kg, r) => Math.round(e1rm(kg, r) * 10) / 10;
  const bw = { 'b:2026-01-01': { bw: 75 } };
  assert.equal(metricOf('pull-up', ctxOf({}, 1, bw)).unit, 'kg');
  assert.equal(metricOf('pull-up', ctxOf({})).unit, 'reps', 'with no bodyweight a pull-up has no max to show');
  assert.equal(best('A2-2', { kg: 10, r: [8, 8, 12], k: [null, null, 0] }, bw), one(85, 8));
  assert.equal(best('A3-1', { kg: 60, r: [5, 5, 15], k: [null, null, 50] }), one(60, 5));
  assert.equal(best('A3-1', { kg: 60, r: [5, 5, 4], k: [null, null, 70] }), one(70, 4));
  assert.equal(best('A3-1', { kg: 60, r: [8, 8, 8], dr: [{ kg: 45, r: 30 }] }), one(60, 8), 'a drop sets none');
  assert.equal(best('A3-1', [80, [0, null, null]]), 0, 'nor does a set with no rep in it');
  assert.equal(best('A2-2', [20, [null, null, null]], bw), 0, 'nor a weight alone');
});

check('the weight lifted counts every set at its own weight, the drops and the rest-pause with them', () => {
  const ctx = ctxOf({
    'A3-1': { 2: { kg: 60, r: [8, 8, 10], k: [null, null, 50], dr: [{ kg: 42.5, r: 9 }] } },
    'A1-3': { 2: { kg: 40, r: [12, 11, 10], k: [null, null, 35], dr: [{ kg: null, r: 6 }] } },
  });
  assert.equal(tonnage(ctx, 1, 2, 3), Math.round(60 * 16 + 50 * 10 + 42.5 * 9));
  assert.equal(tonnage(ctx, 1, 2, 1), 40 * 23 + 35 * 10 + 35 * 6, 'a rest-pause is at its last set\'s weight');
  assert.equal(tonnage(ctx, 1, 2), tonnage(ctx, 1, 2, 1) + tonnage(ctx, 1, 2, 3));
  assert.deepEqual(sessionSets(ctx, 1, 2, 3), { done: 3, planned: 3, extra: 0 }, 'a drop is part of its set');
});

check('a log reads back with each weight and what followed the last set', () => {
  const [press, pull] = [EX['A3-1'], EX['A2-2']];
  const said = (x, e) => [logText(x, e), cell(x, e)];
  assert.deepEqual(said(press, { kg: 60, r: [8, 8, 8] }), ['60 kg × 8 · 8 · 8', '60 × 8/8/8']);
  assert.deepEqual(said(pull, { kg: 10, r: [8, 8, 12], k: [null, null, 0] }), ['+10 kg × 8 · 8, bodyweight × 12', '+10 × 8/8, BW × 12']);
  assert.deepEqual(said(press, { kg: 60, r: [8, 8, 8], dr: [{ kg: 42.5, r: 9 }, { kg: 30, r: null }] }), ['60 kg × 8 · 8 · 8, drop to 42.5 kg × 9', '60 × 8/8/8, ↓ 42.5 × 9']);
  const at = (t, dr) => said({ ...press, t }, { kg: 60, r: [8, 8, 8], dr });
  assert.deepEqual(at('one rest-pause to end', [{ kg: null, r: 7 }]), ['60 kg × 8 · 8 · 8, rest-pause + 7', '60 × 8/8/8, +7']);
  // A drop the owner added, on a card that asks for nothing after the last set: with no weight typed it is still a drop.
  assert.deepEqual(at('Slowly', [{ kg: null, r: 7 }, { kg: null, r: null }]), ['60 kg × 8 · 8 · 8, drop + 7', '60 × 8/8/8, +7']);
  assert.deepEqual(said(press, { kg: 60, r: [8, null, 6], k: [null, null, 55] }), ['60 kg × 8, 55 kg × 6', '60 × 8/–, 55 × 6']);
  assert.equal(logged({ kg: null, r: [null, null, null], k: [null, null, 50] }), false, 'a weight set out for a set is no work yet');
  assert.equal(logged({ kg: null, r: [null, null, null], dr: [{ kg: 30, r: 9 }] }), true);
  assert.equal(logged({ kg: null, r: [null, null, null], dr: [{ kg: null, r: null }] }), false, 'nor is a drop added and not done yet');
});

check('a drop after any set: read back in its place, and the sets before it decide', () => {
  const x = EX['A3-1']; // 3 × 6–8, a barbell
  const D = (i, r = 9, kg = 42.5) => ({ kg, r, i });
  const said = (r, dr, more) => [logText(x, { kg: 60, r, dr, ...more }), cell(x, { kg: 60, r, dr, ...more })];
  assert.deepEqual(said([8, 8, 6], [D(1)]), ['60 kg × 8 · 8, drop to 42.5 kg × 9, 60 kg × 6', '60 × 8/8, ↓ 42.5 × 9, 60 × 6']);
  assert.deepEqual(said([8, 7, 6], [D(0), D(0, 7, 30), { kg: 42.5, r: 8 }]), ['60 kg × 8, drop to 42.5 kg × 9, drop to 30 kg × 7, 60 kg × 7 · 6, drop to 42.5 kg × 8', '60 × 8, ↓ 42.5 × 9, ↓ 30 × 7, 60 × 7/6, ↓ 42.5 × 8']);
  assert.deepEqual(said([8, 8, 6], [D(1, null)]), said([8, 8, 6]), 'one put in and not done says nothing');
  assert.deepEqual(said([8, 8], [D(4)]), said([8, 8], [{ kg: 42.5, r: 9 }]), 'nor is one lost whose set was taken off');

  const logs = (r, dr, more) => ctxOf({ 'A3-1': { 2: { kg: 60, r, dr, ...more } } });
  const then = (r, dr, more, w = 3) => tgtText(x, targetFor(logs(r, dr, more), x, 1, w));
  assert.deepEqual([then([8, 8, 4]), then([8, 8, 4], [D(1)])], ['62.5 kg × 6 · 6, 60 kg × 5', '62.5 kg × 6 · 6, 55 kg × 6']);
  assert.deepEqual([then([7, 7, 5]), then([7, 7, 5], [D(1)])], ['60 kg × 8 · 8 · 6', '60 kg × 8 · 8 · 6']);
  assert.equal(then([7, 7, 6], [D(1)], { k: [null, null, 50] }), '60 kg × 8 · 8, 50 kg × 7', 'a lighter one goes on at its own weight');
  assert.equal(then([8, 7, 6], [D(0), D(1), { kg: 42.5, r: 8 }]), '62.5 kg × 6, 60 kg × 8 · 7', 'one after every set');
  assert.equal(then([6, 7, 7], [D(0)]), '60 kg × 8 · 8 · 8', 'what can be done tired can be done fresh');
  assert.equal(then([8, 8, null], [D(1)]), '62.5 kg × 6 · 6 · 6', 'the set after it left out');
  assert.equal(then([6, 6, 6, 3], [D(2)]), then([6, 6, 6]), 'one added after it');
  assert.deepEqual([then([7, 7, 5], undefined, {}, 4), then([7, 7, 5], [D(1)], {}, 4)], ['60 kg × 8 · 8 · 7', '62.5 kg × 6 · 6, 60 kg × 7'], 'and the week after that');
  assert.equal(targetFor(logs([8, 8, 5], [D(1)]), x, 1, 3).why, 'Before your drop: every set hit 8: add 2.5 kg, back to 6; after it: 1 more rep a set');
  assert.deepEqual([[], [D(0)]].map((dr) => fromHere(ctxOf({}), x, { kg: 60, r: [11, null, null], dr })), [65, null], 'no heavier right after one');
  // On the day: a set after a drop is asked for no more than the one before the drop did. One planned for after a drop is a fresh one where it is left out.
  const next = (was, now) => { const { docs } = ctxOf({ 'A3-1': { 2: was, 3: now } }); return setText(nextSet({ docs, lifts: LIFTS }, x, 1, 3)); };
  const six = { kg: 60, r: [6, 6, 6] };
  assert.deepEqual([[8, []], [8, [D(1)]], [5, [D(1)]]].map(([r, dr]) => next(six, { kg: 60, r: [7, r, null], dr })), ['Set 3 of 3: 60 kg × 8', 'Set 3 of 3: 60 kg × 7', 'Set 3 of 3: 60 kg × 5']);
  const tired = { kg: 60, r: [8, 8, 5], dr: [D(1)] };
  assert.deepEqual([[], [D(1)]].map((dr) => next(tired, { kg: 62.5, r: [6, 6, null], dr })), ['Set 3 of 3: 62.5 kg × 6', 'Set 3 of 3: 60 kg × 6']);
  assert.equal(next(tired, { kg: null, r: [null, null, null] }), 'Set 1 of 3: 62.5 kg × 6');
});

check('a set done tired after a drop counts as work, and against nothing', () => {
  const D = { kg: 42.5, r: 9, i: 1 };
  const week = (e) => ctxOf({ 'A3-1': { 1: [60, [7, 7, 7]], 2: { kg: 60, ...e } } });
  const [with3, two] = [week({ r: [8, 8, 3], dr: [D] }), week({ r: [8, 8] })];
  assert.deepEqual(taught(with3), taught(two), 'the page learns nothing from it');
  const vs = (ctx) => versus(...history(ctx, 'overhead').reverse());
  assert.deepEqual([vs(with3).say, vs(week({ r: [8, 8, 3] })).say], [vs(two).say, '−2 reps']);
  assert.equal(history(with3, 'overhead').at(-1).m, history(two, 'overhead').at(-1).m);
  assert.deepEqual(sessionSets(with3, 1, 2, 3), { done: 3, planned: 3, extra: 0 });
  assert.equal(tonnage(with3, 1, 2, 3), Math.round(60 * 19 + 42.5 * 9));
  const pause = ctxOf({ 'A1-3': { 2: { kg: 40, r: [12, 11, 10], k: [null, 35, null], dr: [{ kg: null, r: 6, i: 1 }] } } });
  assert.equal(tonnage(pause, 1, 2, 1), 40 * 22 + 35 * 11 + 35 * 6, 'a rest-pause is at the weight of the set it followed');
  const facts = (ctx) => sessionFacts(ctx, lastTrained(ctx), []);
  const fell = /reps fell by a quarter or more/;
  const both = (dr) => ({ docs: { 's:c1-w2-d1': { t: '2026-01-08', x: Object.fromEntries(['A1-1', 'A1-3'].map((id) => [id, { kg: 60, r: [9, 9, 5], dr }])) } }, lifts: LIFTS });
  assert.deepEqual([fell.test(facts(both())), fell.test(facts(both([D])))], [true, false], 'nor is the coach told that the rest was too short');
});

check('the technique says what follows the last set, and the weights are worked out', () => {
  const x = (t, k = 'mc') => ({ ...EX['A1-3'], k, t });
  assert.deepEqual(afterSets(x('finish on a drop set')), { label: 'Drop', n: 1 });
  assert.deepEqual(afterSets(x('finish on a double drop')), { label: 'Drop', n: 2 });
  assert.deepEqual(afterSets(x('Slow reps, then run the rack')), { label: 'Drop', n: 3 });
  assert.deepEqual(afterSets(x('one rest-pause to end')), { label: 'Rest-pause', n: 1 });
  for (const t of ['Slow on the way down', 'half reps to end', '']) assert.equal(afterSets(x(t)), null);
  assert.equal(dropTo(x('finish on a drop set'), 60), 42.5);
  assert.equal(dropTo(x('finish on a drop set', 'm5'), 100), 75);
  assert.equal(dropTo(x('run the rack to end', 'ds'), 8), 7);
  assert.equal(dropTo(x('drop the weight and carry on', 'bx'), 10), 0);
  for (let kg = 20; kg <= 200; kg += 2.5) {
    const cut = 1 - dropTo(x('finish on a drop set'), kg) / kg;
    assert.ok(cut >= 0.2 && cut <= 0.35, `${kg} kg drops by ${Math.round(cut * 100)}%`);
  }
  const warm = (w) => warmUp({ ...EX['A1-1'], w }, 100);
  assert.equal(warm('2 warm-up'), '50 kg × 8, then 75 kg × 4');
  assert.equal(warm('1 ramp-up'), '60 kg × 6');
  assert.equal(warm('3–4 ramp-up'), '40 kg × 8, then 60 kg × 5, then 75 kg × 3, then 90 kg × 1');
  assert.equal(warm(undefined), '');
  assert.equal(warmUp({ ...EX['A1-1'], k: 'bx', w: '2 warm-up' }, 20), 'bodyweight × 6, then 10 kg × 3');
  const light = Object.keys(MOVES).find((mv) => !MOVES[mv].heavy);
  assert.deepEqual([[EX['A1-1'].mv, 8], [EX['A1-1'].mv, 10], [light, 8], [light, 12], [light, null]].map(([mv, hi]) => restOf({ mv, hi })), [180, 120, 120, 90, 90]);
  assert.deepEqual([8, 12].map((hi) => restOf({ mv: 'leg-press', hi })), [180, 120], 'a big leg lift rests like a heavy one');
  MOVES[light].each = 'each arm';
  assert.equal(restOf({ mv: light, hi: 12 }), 60, 'one side rests while the other works');
  delete MOVES[light].each;
  assert.equal(restOf({ mv: light, hi: 12, rest: 45 }), 45, 'or what the program asks for');
  assert.deepEqual([180, 90, 150, 100].map(restText), ['3 min rest', '90 s rest', '2½ min rest', '100 s rest']);
  // Three sets of six at 3.5 s a rep, three rests of three minutes, two warm-ups and the setting up.
  const day = [{ ...EX['A1-1'], s: 3, hi: 6, w: '2 warm-up' }];
  assert.equal(dayMinutes(day, 2), 15);
  assert.ok(dayMinutes(day, 6) < 15, 'a deload is shorter');
  assert.ok(dayMinutes([{ ...day[0], s: 9, hi: 12, each: 'each arm' }], 2) > dayMinutes([{ ...day[0], s: 9, hi: 12 }], 2), 'and each side has its turn');
  const three = (ns, t = '') => dayMinutes(ns.map((n) => ({ ...day[0], n, t })), 2);
  assert.deepEqual([three(['1', '2', '3']) - three(['1', '2A', '2B']), three(['1', '2', '3']) - three(['1A', '1B', '1C'])], [10, 15], 'nine minutes of rest less for each that goes straight into the next, in steps of five');
  assert.ok(three(['1', '2', '3'], 'run the rack') > three(['1', '2', '3']), 'the drops take their time');
});

check('a note is made to ask for a drop set, or for none, and keeps the rest of what it says', () => {
  const x = (t, k = 'mc') => ({ ...EX['A1-3'], k, t });
  const drop = (t) => askAfter(t, 'a drop set');
  assert.equal(drop(''), 'Last set to failure, then a drop set');
  assert.equal(drop('Elbows in'), 'Elbows in; last set to failure, then a drop set');
  assert.equal(drop('Elbows in; last set to failure'), 'Elbows in; last set to failure, then a drop set');
  assert.equal(drop('Stop 3 short, never to failure'), 'Stop 3 short, never to failure, then a drop set', 'and is not sent to failure by it');
  assert.equal(drop('Elbows in. Last set: drop the weight and go again'), 'Elbows in. Last set: to failure, then a drop set');
  assert.equal(askAfter('Elbows in; last set to failure, then a double drop', 'rest-pause'), 'Elbows in; last set to failure, then rest-pause');
  assert.equal(askAfter('Half reps to end, then drop the weight and do them again', ''), 'Half reps to end');
  assert.equal(askAfter('Dropset on the last one', 'a double drop'), 'Last set to failure, then a double drop', "the owner's own words go whole");
  for (const t of ['', 'Elbows in', 'Last set: rest-pause', 'Drop sets, then a double drop set', 'Slow. Run the rack to end.']) {
    for (const what of ['', ...AFTER.map(([words]) => words)]) assert.equal(askedAfter(x(askAfter(t, what))), what, `"${t}" asked for "${what}"`);
  }
  // However it is spelled, the card gets its box.
  for (const t of ['dropset', 'Drop-set to end', 'two drop sets']) assert.deepEqual(afterSets(x(t)), { label: 'Drop', n: 1 }, t);
  assert.deepEqual([afterName(x('rest pause')), afterName(x('Slowly')), afterSets(x('dropset', 'sec'))], ['rest-pause', 'drop', null]);
});

check('the goals: how fast the body changes, and whether the heavy lifts go up', () => {
  const days = (key, list) => Object.fromEntries(list.map(([d, v]) => [`b:2026-01-${d}`, { [key]: v }]));
  const on = (docs) => ({ docs, lifts: LIFTS });
  const losing = on(days('bw', [['01', 80], ['08', 79.5], ['15', 79], ['22', 78.5]]));
  assert.ok(Math.abs(trend(losing, 'bw', '2026-01-22') + 0.5) < 1e-9, 'half a kilo a week');
  assert.equal(trend(losing, 'bw', '2026-01-10'), null, 'two weigh-ins say nothing yet, and those ahead are not read');
  assert.equal(trend(on(days('bw', [['01', 80], ['02', 81], ['03', 79]])), 'bw', '2026-01-03'), null, 'nor do three in three days');
  assert.equal(trend(losing, 'bw', '2026-03-01'), null, 'nor do old ones');
  assert.equal(trend(losing, 'wa', '2026-01-22'), null);
  assert.equal(cardioWeek(on(days('ca', [['01', 30], ['02', 20], ['08', 25]])), '2026-01-08'), 45, 'the 1st is a week ago');

  const lifted = { 'A1-1': { 1: [50, [6]], 2: [60, [6]], 4: [66, [6]], 6: [40, [6]] }, 'A2-1': { 2: [100, [5]], 4: [102, [5]] } };
  assert.equal(liftTrend(ctxOf(lifted), true), null, 'two lifts are too few');
  const log = ctxOf({ ...lifted, 'A3-1': { 2: [40, [8]], 3: [42, [8]] }, 'A1-2': { 2: [30, [8]], 3: [60, [8]] } });
  const t = liftTrend(log, true);
  assert.equal(liftTrend(log, false), null, 'one light lift is too few');
  assert.deepEqual([Math.round(t.pct), t.lifts, t.c, t.v], [5, 3, 1, 'A'], 'the middle of 2, 5 and 10%, with the intro, the deload and the light lifts left out');

  const say = (...of) => verdict(...of).head;
  assert.equal(say(null, -1, 5), 'Not enough check-ins yet');
  assert.equal(say(-1.2, -0.3, 5), 'Too fast');
  assert.equal(say(-0.6, null, null), 'On pace');
  assert.equal(say(-0.6, -0.3, -4), 'Your lifts are dropping with your weight');
  assert.equal(say(0, -0.3, 2), 'Fat down, muscle up');
  assert.equal(say(0.1, 0, 2), 'Holding steady');
  assert.equal(say(0.4, 0.3, 2), 'Gaining weight');
  assert.equal(say(0.4, null, 2), 'Gaining weight');
  assert.equal(say(0.4, 0, 2), 'Gaining, but not at the waist');
});

check('after each set the next one asks for as much as that one showed', () => {
  const x = EX['A3-1']; // 3 × 6–8
  const ctx = (r) => ctxOf({ 'A3-1': { 1: [60, [6, 5, 5]], 2: [60, Array.from({ length: 3 }, (_, i) => r[i] ?? null)] } });
  const t = targetFor(ctx([]), x, 1, 2);
  assert.deepEqual(t.r, [7, 6, 6]);
  const asked = (...r) => { const c = ctx(r); return [1, 2].map((i) => repsAt(c, x, targetFor(c, x, 1, 2), { kg: 60, r }, i)); };
  assert.deepEqual(asked(7), [6, 6], 'on its number: the plan stands');
  assert.deepEqual(asked(8), [7, 7], 'one past it: one more of the others');
  assert.deepEqual(asked(12), [8, 8], 'and never past the top of the range');
  assert.deepEqual(asked(5), [5, 5], 'two short: no more than that');
  assert.deepEqual(asked(8, 5)[1], 5, 'the last one done is what counts');
  const n = nextSet(ctx([8]), x, 1, 2);
  assert.deepEqual([n.i, n.n, n.kg, n.r, n.was, setText(n), wasText(n)], [1, 3, 60, 7, { kg: 60, r: 5 }, 'Set 2 of 3: 60 kg × 7', 'last time 5']);
  assert.equal(nextSet(ctx([8, 7, 7]), x, 1, 2), null, 'every set is in');
  const heavier = nextSet(ctxOf({ 'A3-1': { 1: [60, [8, 8, 8]] } }), x, 1, 2);
  assert.deepEqual([setText(heavier), wasText(heavier)], ['Set 1 of 3: 62.5 kg × 6', 'last time 60 kg × 8']);
});

check('what comes next goes through a superset in turn, then on, then back to what was left out', () => {
  const [a, b, c, d] = dayList(1, 1, 1);
  const docs = { [editKey('A', 1, 1, 1)]: { list: [{ ...a, n: '1' }, { ...b, n: '2A' }, { ...c, mv: 'curl', n: '2B' }, { ...d, mv: 'pushdown', n: '3' }] } };
  applyEdits(docs);
  try {
    const at = (x, after) => { const n = upNow({ docs: { ...docs, 's:c1-w1-d1': { x } }, lifts: LIFTS }, 1, 1, 1, after); return n && `${n.x.n} ${n.i + 1}`; };
    const did = (...r) => ({ kg: 20, r: Array.from({ length: 3 }, (_, i) => r[i] ?? null) });
    assert.equal(at({}), '1 1');
    assert.equal(at({ 'A1-1': did(8, 8) }, 'A1-1'), '1 3');
    assert.equal(at({ 'A1-1': did(8, 8, 8), 'A1-2': did(9) }, 'A1-2'), '2B 1', 'straight into the other of the two');
    assert.equal(at({ 'A1-1': did(8, 8, 8), 'A1-2': did(9), 'A1-3': did(9) }, 'A1-3'), '2A 2');
    assert.equal(at({ 'A1-2': did(9, 9, 9), 'A1-3': did(9, 9, 9) }, 'A1-3'), '3 1');
    assert.equal(at({ 'A1-2': did(9, 9, 9), 'A1-3': did(9, 9, 9), 'A1-4': did(9, 9, 9) }, 'A1-4'), '1 1', 'the one passed over');
    assert.equal(at({ 'A1-1': did(8, 8, 8), 'A1-2': did(9, 9, 9), 'A1-3': did(9, 9, 9), 'A1-4': did(9, 9, 9) }, 'A1-4'), null);
  } finally {
    applyEdits({});
  }
});

check('a session against the one before it: reps at the same weight, else what the weight is worth', () => {
  const than = (now, was) => { const [p, q] = history(ctxOf({ 'A3-1': { 1: was, 2: now } }), 'overhead').reverse(); return versus(p, q); };
  assert.deepEqual(than([60, [8, 7, 7]], [60, [7, 6, 6]]), { d: 1, say: '+3 reps' });
  assert.deepEqual(than([60, [7, 6, 5]], [60, [7, 6, 6]]), { d: -1, say: '−1 rep' });
  assert.deepEqual(than([60, [7, 6]], [60, [7, 6, 6]]), { d: 0, say: 'the same' }, 'only the sets done both times');
  assert.deepEqual(than([62.5, [6, 6, 6]], [60, [7, 6, 6]]), { d: 1, say: '+2.5 kg', max: 'max 74 → 75 kg' });
  assert.equal(than([62.5, [5, 5, 5]], [60, [7, 6, 6]]).d, 1, 'a rep or so fewer at more weight is a step up');
  assert.deepEqual(than([50, [8, 8, 8]], [60, [8, 8, 8]]), { d: -1, say: '−10 kg', max: 'max 76 → 63.3 kg' });
  // In a session: against the last full one, whichever week that was, and a deload is against none.
  const ctx = ctxOf({ 'A3-1': { 5: [60, [8, 8, 8]], 6: [40, [6, 6]] } });
  Object.assign(ctx.docs, ctxOf({ 'A3-1': { 1: [60, [8, 8, 9]] } }, 2).docs);
  assert.deepEqual(against(ctx, 2, 1, 3).map((v) => v.say), ['+1 rep']);
  assert.deepEqual(against(ctx, 1, 6, 3), []);
});

check('the sessions ahead have their days, the rest days between them, and never one gone by', () => {
  const on = (t, now, more = {}) => ahead({ lifts: LIFTS, docs: { 's:c1-w1-d2': { t, x: { 'A2-1': { kg: 100, r: [5] } }, ...more } } }, [2, 5], now, 5).map((a) => `w${a.w}d${a.d} ${a.t.slice(5)}`);
  assert.deepEqual(on('2026-01-05', '2026-01-05'), ['w1d3 01-07', 'w1d4 01-08', 'w1d5 01-09', 'w2d1 01-11', 'w2d2 01-12']);
  assert.deepEqual(on('2026-01-05', '2026-01-10').slice(0, 2), ['w1d3 01-10', 'w1d4 01-11'], 'days missed move it on');
  assert.deepEqual(ahead({ docs: {}, lifts: {} }, [2, 5], '2026-01-05', 1), [{ c: 1, w: 1, d: 1, t: '2026-01-05' }]);
  // It opens on the one under way until that is marked complete.
  const open = (f, now) => { const a = openAt({ lifts: {}, docs: { 's:c1-w1-d2': { t: '2026-01-05', f, x: { 'A2-1': { kg: 100, r: [5] } } } } }, now); return a.d; };
  assert.deepEqual([open(undefined, '2026-01-05'), open(true, '2026-01-05'), open(undefined, '2026-01-06')], [2, 3, 3]);
});

check("the record of a movement: how it went, when it comes back, and where its six weeks take it", () => {
  const ctx = ctxOf({ 'A3-1': { 1: [60, [7, 6, 6]], 2: [60, [8, 7, 7]] } });
  ctx.docs['s:c1-w1-d3'].t = '2026-01-05';
  ctx.docs['s:c1-w2-d3'].t = '2026-01-12';
  const days = ahead(ctx, [2, 5], '2026-01-12');
  const [r, none] = record(ctx, days);
  assert.deepEqual([r.mv, r.pts.length, r.was.say, r.back.t, r.back.to.kg, r.back.to.r, none], ['overhead', 2, '+3 reps', '2026-01-19', 60, [8, 8, 8], undefined]);
  // Week 3 fills the range, week 4 goes up to 62.5 × 6, and week 5 asks for one more of each.
  assert.deepEqual([r.goal.w, r.goal.t.kg, r.goal.t.r], [5, 62.5, [7, 7, 7]]);
  assert.equal(blockGoal(ctx, EX['A3-1'], 1, 5), null, 'the fifth week is the goal');
  // The body alone: a range gives its first week a number to beat, and with none it is every rep there is.
  const body = (lo, hi) => [1, 5].map((w) => { const x = { ...EX['A1-3'], k: 'bw', lo, hi }; return tgtText(x, targetFor(ctxOf({}), x, 1, w)).replace('+', ''); });
  assert.deepEqual([body(12, 15), body(null, null)], [['12 · 12 · 12', '16 · 16 · 16'], ['max clean reps', 'max clean reps']]);
});

check('the goals of a lift: the round numbers ahead, by the pace it goes, and an aim with a day', () => {
  const press = (kgs, every = 7) => ({ lifts: LIFTS, docs: Object.fromEntries(kgs.map((kg, i) => [`s:c1-w${i + 1}-d3`, { t: new Date(Date.UTC(2026, 0, 5 + every * i)).toISOString().slice(0, 10), x: { 'A3-1': { kg, r: [6, 6, 6] } } }])) });
  const now = '2026-01-26';
  Object.assign(MOVES.overhead, { k: 'bb' });
  Object.assign(MOVES['pull-up'], { k: 'bx' });
  const of = (ctx, aim, mv = 'overhead') => liftGoal(ctx, mv, now, ahead(ctx, [2, 5], now), aim);
  assert.equal(of(press([])), null, 'nothing to go by');
  // 60 kg × 6 is a max of 72: 2% a month until there are three sessions over three weeks.
  const g = of(press([60]));
  assert.deepEqual([g.say, g.pace, g.steps.map((x) => x.say)], ['72 kg', { by: 0.02, own: false }, ['75 kg', '80 kg', '85 kg']]);
  assert.equal(g.steps[0].t, '2026-03-30', 'ln(75/72) / ln(1.02) is two months'); // 2.06 × 30.4 = 63 days
  // From 50 to 53 in three weeks is 8.7% a month, more than anyone keeps up.
  assert.deepEqual(pace(press([50, 51, 52, 53]), 'overhead', now), { by: 0.06, own: true });
  assert.ok(Math.abs(pace(press([60, 60.25, 60.5, 60.75]), 'overhead', now).by - 0.0181) < 0.0003);
  assert.equal(pace(press([60, 58, 56, 54]), 'overhead', now).by, 0.005, 'one going down has a goal too');
  assert.equal(pace(press([50, 51, 52], 4), 'overhead', now).own, false, 'three in eight days say nothing');
  // An aim for a day: 80 kg takes 5.3 months of it.
  const need = (by) => of(press([60]), { v: 80, by }).need;
  assert.deepEqual([need('2026-12-31') < 1, Math.round(need('2026-03-28')), need('2026-01-01')], [true, 3, Infinity]);
  assert.deepEqual(of(press([60]), { v: 80 }).steps.map((x) => x.say), ['80 kg']);
  assert.equal(inGym(press([60]), 'overhead', 80), '67.5 kg × 6');
  // Where the body is lifted, clean reps, and an aim is said in them.
  const pulled = (docs) => ({ lifts: LIFTS, docs: { 's:c1-w1-d2': { t: '2026-01-05', x: { 'A2-2': { kg: 0, r: [5, 4, 4] } } }, ...docs } });
  assert.equal(of(pulled({}), undefined, 'pull-up'), null, 'not without a bodyweight');
  const up = of(pulled({ 'b:2026-01-04': { bw: 80 } }), undefined, 'pull-up');
  assert.deepEqual([up.say, up.steps.map((x) => x.say)], ['5 reps', ['6 reps', '8 reps', '10 reps']]);
  assert.deepEqual(of(pulled({ 'b:2026-01-04': { bw: 80 } }), { v: 7 }, 'pull-up').steps.map((x) => x.say), ['7 reps']);
});

check('the tape, once a month: how a muscle grows, what is ahead of it, and what to do when it does not', () => {
  const on = (list, more = {}) => ({ lifts: LIFTS, docs: { ...Object.fromEntries(list.map(([d, ar]) => [`b:2026-${d}`, { ar }])), ...more } });
  const grown = on([['01-05', 40], ['02-02', 40.2], ['03-02', 40.4]]);
  assert.ok(Math.abs(4 * trend(grown, 'ar', '2026-03-02') - 0.2) < 1e-9, 'two millimetres in four weeks');
  assert.equal(trend(on([['01-05', 40], ['03-02', 40.4]]), 'ar', '2026-03-02'), null, 'twice says nothing yet');
  assert.equal(trend(on([['01-05', 40], ['01-19', 40.2], ['02-02', 40.4]]), 'ar', '2026-02-02'), null, 'nor do four weeks');
  // Half a percent a month, 2 mm of 40 cm, until its own pace is known.
  assert.deepEqual(tapeSteps(on([['01-05', 40]]), 'ar', '2026-01-05'), [{ v: 40.5, t: '2026-03-22' }, { v: 41, t: '2026-06-06' }]);
  assert.deepEqual(tapeSteps(grown, 'ar', '2026-03-02').map((x) => x.v), [41, 41.5], 'the first at least 1% away');
  const flat = [['01-05', 40], ['02-02', 40], ['03-02', 40]];
  assert.deepEqual(tapeSteps(on(flat), 'ar', '2026-03-02'), [{ v: 40.5, t: '' }], 'no day for what does not grow');
  assert.equal(tapeSteps(on([['01-05', 40], ['02-02', 40.1], ['03-02', 40.2]]), 'ar', '2026-03-02').length, 2);
  assert.equal(tapeDay(on([['01-05', 40]]), 'ar', '2026-07-01', 40.5), '2026-07-01', 'never a day that has passed');

  const say = (ctx, now) => advice(ctx, now, ahead(ctx, [2, 5], now), 0).map((t) => t.head).filter((t) => /tape|growth/i.test(t));
  const due = 'Tape your arm, chest and thigh tomorrow morning';
  assert.deepEqual([say(on([]), '2026-01-05'), say(grown, '2026-03-29'), say(grown, '2026-03-30')], [[due], [], [due]], 'four weeks after the last');
  assert.deepEqual(say(on(flat), '2026-03-02'), ['Arm: no growth in two months']);
  const slim = Object.fromEntries([['02-10', 82], ['02-18', 81], ['02-26', 80]].map(([d, bw]) => [`b:2026-${d}`, { bw }]));
  assert.deepEqual(say(on(flat, slim), '2026-03-02'), [], 'not while the weight comes off');
});

check('what the log says to do next', () => {
  const say = (ctx, now, cardio = 0) => advice(ctx, now, ahead(ctx, [2, 5], now), cardio).map((t) => t.head);
  const fresh = { 'b:2026-01-19': { bw: 80, wa: 90, ca: 40, ar: 40 } };
  const log = (weeks, more = fresh) => ctxOf({ 'A3-1': weeks }, 1, more);
  const dated = (ctx) => { for (const [key, s2] of Object.entries(ctx.docs)) { const m = /w(\d)-d(\d)$/.exec(key); if (m) s2.t = `2026-01-${String(7 * (m[1] - 1) + 5).padStart(2, '0')}`; } return ctx; };
  const flat = dated(log({ 1: [60, [8, 8, 8]], 2: [60, [7, 7, 7]], 3: [60, [7, 7, 7]] }));
  assert.deepEqual(say(flat, '2026-01-20'), [], 'the intro week does not count: two sessions are no plateau');
  const stuck = dated(log({ 2: [60, [7, 7, 7]], 3: [60, [7, 7, 7]], 4: [60, [7, 6, 6]] }, { 'b:2026-01-26': { bw: 80, wa: 90, ca: 40, ar: 40 } }));
  assert.deepEqual(say(stuck, '2026-01-27'), ['Exercise A3-1: no gain in three sessions'].map((t) => t.replace('Exercise A3-1', 'Test movement')));
  assert.deepEqual(say(flat, '2026-01-28', 100), ['9 days since your last workout', 'Weigh in tomorrow morning', 'Cardio: 0 of 100 minutes in seven days']);
  // Two exercises begun far too heavy, and one of the day left out.
  const own = { [editKey('A', 1, 1, 1)]: { list: dayList(1, 1, 1).map((x) => (x.id === 'A1-2' ? { ...x, mv: 'hinge-a' } : x)) } };
  applyEdits(own);
  const day = dated(ctxOf({ 'A1-1': { 2: [80, [3, 3, 3]] }, 'A1-4': { 2: [40, [5, 5]] }, 'A1-3': { 2: [40, [12, 12, 12]] } }, 1, { 'b:2026-01-12': { bw: 80, wa: 90, ar: 40 } }));
  assert.deepEqual(say(day, '2026-01-13'), ['The first set was too heavy in 2 of 3 exercises', '1 exercise left out in ten days']);
  // Unless it has been taken out of that day since.
  applyEdits({ ...own, [editKey('A', 1, 1, 3)]: { list: dayList(3, 1, 1).filter((x) => x.id !== 'A1-2') } });
  const later = say(day, '2026-01-13');
  applyEdits({});
  assert.deepEqual(later, ['The first set was too heavy in 2 of 3 exercises']);
  // The weight that was right came only after the first set, in five of six: late where the card had asked for it from the start.
  const o = null;
  const week1 = { 'A1-1': [60, [8, 8, 8]], 'A1-3': [40, [10, 10, 10]], 'A1-4': [30, [10, 9]], 'A2-1': [100, [5, 5]], 'A3-1': [50, [7, 7, 7]], 'A4-6': [40, [11, 11, 10, 10]] };
  const climb = (part = 1) => dated(ctxOf(Object.fromEntries(Object.entries({
    'A1-1': { kg: 60, r: [8, 8, 8], k: [50, o, o] }, 'A1-3': { kg: 40, r: [12, 10, 10], k: [35, o, o] }, 'A1-4': { kg: 30, r: [12, 9], k: [25, o] },
    'A2-1': { kg: 100, r: [6, 5], k: [90, o] }, 'A3-1': { kg: 50, r: [8, 8, 8], k: [40, o, o] }, 'A4-6': [40, [12, 11, 10, 10]],
  }).map(([id, e]) => [id, { 1: [week1[id][0] * part, week1[id][1]], 2: e }])), 1, { 'b:2026-01-12': { bw: 80, wa: 90, ar: 40 } }));
  assert.ok(say(climb(), '2026-01-13').includes('You came to your weight late in 5 of 6 exercises'), say(climb(), '2026-01-13').join(' | '));
  assert.ok(!say(climb(0.75), '2026-01-13').some((t) => /late/.test(t)), 'going up from the weight on the card is what the card asks for');
  // The next session asks for more than the best so far.
  const next3 = dated(ctxOf({ 'A3-1': { 1: [60, [6, 6, 6]] }, 'A2-1': { 2: [100, [5, 5]] } }, 1, { 'b:2026-01-12': { bw: 80, wa: 90 } }));
  assert.ok(say(next3, '2026-01-14').includes('1 record within reach'), say(next3, '2026-01-14').join(' | '));
});

check('the coach is told what was done, counted and compared, and no number of its own gets through', () => {
  const ctx = ctxOf({ 'A1-1': { 1: [80, [8, 8, 8]], 2: [80, [8, 9, 8]] }, 'A1-3': { 1: [40, [10, 10, 10]], 2: [40, [6, 6, 6]] }, 'A1-4': { 2: [20, [12, 12]] } }, 1);
  Object.assign(ctx.docs['s:c1-w1-d1'], { t: '2026-01-05' });
  Object.assign(ctx.docs['s:c1-w2-d1'], { t: '2026-01-12', f: true });
  ctx.docs['s:c1-w2-d1'].x['A1-4'].k = [15, null];
  ctx.docs['s:c1-w2-d1'].x['A1-4'].n = 'my shoulder hurt';
  const at = lastTrained(ctx);
  assert.deepEqual(at, { c: 1, w: 2, d: 1, t: '2026-01-12' });
  assert.equal(lastTrained({ docs: {}, lifts: {} }), undefined);
  const days = ahead(ctx, [2, 5], '2026-01-12');
  const said = sessionFacts(ctx, at, days);
  assert.match(said, /^LAST WORKOUT \(12 January\): Day 1, .*week 2 of 12/);
  assert.match(said, /1 went better than the last time, 0 the same, 1 worse/);
  const line = (id) => said.split('\n').find((l) => l.startsWith(`- ${EX[id].name},`));
  assert.match(line('A1-1'), /did 80 kg × 8 · 9 · 8; better than the last time, \+1 rep; next time /);
  assert.match(line('A1-3'), /did 40 kg × 6 · 6 · 6; worse than the last time.*; next time /);
  // What several exercises share is counted, with its reason and the one that shows it best, so that the model has none to find.
  assert.match(said, new RegExp(`- Nothing went wrong in two exercises or more\\. 1 of 2 went better than the last time\\. ${EX['A1-1'].name} shows it best: 80 kg × 8 · 9 · 8 for [^.]+ reps, and next time `), 'one of them is no pattern');
  Object.assign(ctx.docs['s:c1-w2-d1'].x, { 'A1-2': { kg: 100, r: [2, 2, 2] } });
  assert.match(sessionFacts(ctx, at, days), new RegExp(`- In 2 of 4 exercises no set came near the planned reps, so the weight is still too heavy for them\\. ${EX['A1-2'].name} shows it best: 100 kg × 2 · 2 · 2 for [^.]+ reps, and next time [^A]+ Also ${EX['A1-3'].name}, a second time that day\\.`));
  assert.match(line('A1-4'), /, with the note “my shoulder hurt”/, "the owner's own notes are read too");
  // Sets past their range say nothing in a week that is light on purpose.
  ctx.docs['s:c1-w6-d1'] = { x: { 'A1-1': { kg: 60, r: [15, 15] }, 'A1-3': { kg: 30, r: [20, 20] } }, t: '2026-02-09', f: true };
  assert.match(sessionFacts(ctx, lastTrained(ctx), days), /PATTERNS[^\n]*\n- It was the light week.*\nITS/);
  delete ctx.docs['s:c1-w6-d1'];
  const all = [said, aheadFacts(ctx, days, '2026-01-12'), recordFacts(ctx, days, '2026-01-12', 90)].join('\n');
  assert.ok(!/undefined|NaN|\[object|null/.test(all), all.match(/.{30}(undefined|NaN|\[object|null).{30}/)?.[0]);
  assert.match(all, /NEXT WORKOUT \(13 January, which is tomorrow\)/);
  // What comes next is the page's own sentence, and so is the goal in it.
  assert.match(comesNext(ctx, days, '2026-01-12'), /^Day 2, [^.]+, on 13 January\. Start with the .+\.$/);
  assert.match(comesNext(ctx, [{ ...days[0], w: 6 }], '2026-01-12'), /in the light week\. Start with the [^.]+(\.5[^.]*)?\.$/, 'and that moves no goal');
  // What it says is held against that: a number that is nowhere in it was made up, and so is one of another exercise.
  const [kept, press, row] = [MOVES['press-a'].name, 'Cable row', 'Leg curl'];
  [MOVES['press-a'].name, MOVES.curl.name] = [press, row];
  const facts = `TODAY is 5 May.\n- ${press}: did 40 kg × 10; next time 42.5 kg × 11.\n- ${row}: did 35 kg × 7.\n- Up: 3.\nSETS THIS WEEK: chest 17 of 16.`;
  assert.deepEqual(invented(`You did 40 kg × 10 on the ${press}. Your chest has 17 sets.`, facts), []);
  assert.deepEqual(invented('Try 47.5 kg, or 47,5 kg.', facts), ['47.5']);
  assert.deepEqual(invented(`The ${press} is then 42.5 kg × 10.`, facts), ['42.5 kg × 10'], 'each number is there, the set is not');
  assert.deepEqual(invented(`Take the ${press} to 35 kg.`, facts), ['35'], 'that was the other one');
  assert.deepEqual(invented(`The ${press} did 40 kg, the ${row} 35 kg.`, facts), []);
  assert.deepEqual(invented('Next: 42.5 kg × 11+ on it.', facts), []);
  assert.deepEqual(invented('Step up to 42.5 kg in the superset.', facts), [], '"up" is no exercise');
  assert.deepEqual(invented('You get there about 5 June.', facts), ['5 june'], 'nor is that day in it');
  MOVES['press-a'].name = MOVES.curl.name = kept;
  assert.deepEqual(viewLines('Going well: more reps.\n**In the way:** the rest.\n- Next: the squat.\nDo first: rest longer.'), [['Going well', 'More reps.'], ['In the way', 'The rest.'], ['Do first', 'Rest longer.']]);
  assert.deepEqual(viewLines('Great job today!'), []);
});

check('a note is read beside its sets, and the change it calls for is held against the day, the log and the library', () => {
  const ctx = ctxOf({ 'A1-1': { 2: [60, [10, 9, 6]] }, 'A1-3': { 2: { kg: 40, r: [12, 10, 8], n: 'Set 2 had a drop too, 30 x 9' } } });
  Object.assign(ctx.docs['s:c1-w2-d1'], { t: '2026-01-12', n: 'Also did 2 sets of the wheel' });
  const at = { c: 1, w: 2, d: 1 };
  const days = ahead(ctx, [2, 5], '2026-01-13');
  const told = noteFacts(ctx, at, 'A1-3', days);
  assert.match(told, /^THE WORKOUT \(12 January\)/);
  assert.match(told, /\n- 3 Exercise A1-3: 40 kg × 12 · 10 · 8\.\n- 4 Exercise A1-4: no sets\./);
  assert.match(told, /\nTHE NOTE stands beside 3 Exercise A1-3: “Set 2 had a drop too, 30 x 9”$/);
  assert.match(told, /\nNAMES of exercises close to it: Test movement \[test\]/, 'each with what it is done with');
  assert.match(noteFacts(ctx, at, '', days), /\nTHE NOTE is on the whole workout: “Also did 2 sets of the wheel”$/);
  assert.deepEqual(noteLines('Say: **A drop** is missing.\nChange: none.'), { say: 'A drop is missing.', change: '' });
  assert.deepEqual(noteLines('Say: Put it in.\n**Change:** log 3: 40 kg × 12'), { say: 'Put it in.', change: 'log 3: 40 kg × 12' });
  assert.equal(noteLines('Great job!'), null);

  const made = (line, id = 'A1-3') => changeOf(ctx, at, id, line);
  assert.deepEqual(made('superset 3 after 1'), { do: 'superset', x: 'A1-3', after: 'A1-1' });
  assert.deepEqual(made('Superset 3 Exercise A1-3 with 1.'), { do: 'superset', x: 'A1-3', after: 'A1-1' }, 'whatever stands beside the numbers');
  assert.deepEqual([made('superset 3 after 3'), made('superset 3 after 9'), made('split 9'), made('stretch 3'), made('none'), made('')], [null, null, null, null, null, null]);
  assert.deepEqual(['split 3', 'remove 3'].map((l) => made(l).do), ['split', 'remove']);
  assert.deepEqual(made('sets 3 to 40'), { do: 'sets', x: 'A1-3', s: 8 });
  assert.deepEqual(made('swap 3 for wheel-rollout'), { do: 'swap', x: 'A1-3', name: 'Wheel rollout', mv: 'wheel' });
  assert.deepEqual(made('swap 3 for new kneeling side bend'), { do: 'swap', x: 'A1-3', name: 'Kneeling side bend', mv: '' });
  assert.deepEqual(made('add Wheel rollout, 2 sets'), { do: 'add', name: 'Wheel rollout', mv: 'wheel', s: 2 });
  assert.deepEqual(made('add Wheel rollout [ab wheel], 2 sets'), { do: 'add', name: 'Wheel rollout', mv: 'wheel', s: 2 });
  // Sets are read back as the log writes them: a drop after the set it followed, a set at a weight of its own.
  assert.deepEqual(made('log 3: 40 kg × 12 · 10, drop to 30 kg × 9, 40 kg × 8').e, { kg: 40, r: [12, 10, 8], dr: [{ kg: 30, r: 9, i: 1 }] });
  assert.deepEqual(made('log 3: 40 kg x 12 · 10, 30 kg x 8').e, { kg: 40, r: [12, 10, 8], k: [null, null, 30] });
  assert.deepEqual(made('log 3: 40 kg × 12, 40 kg × 10 · 8, drop to 30 kg × 9').e, { kg: 40, r: [12, 10, 8], dr: [{ kg: 30, r: 9 }] }, 'a weight said twice');
  assert.equal(made('log 3: 40 kg × 12 · 10 · 8 · 11'), null, 'a set nobody wrote down');
  assert.equal(made('log 3: 12 · 10 · 8'), null, 'a set with its weight lost');
  assert.equal(made('log 3: 40 kg × 12 · 10 · 8, 9'), null, 'and one more without any');
  assert.equal(made('log 3: 40 kg × 12 · 10, drop to 30 kg × 9'), null, 'a set of the log left out');
  assert.equal(made('log 3: 12 and 10 at 40 kg'), null);
  assert.equal(made('log 3: 40 kg × 12 · 10, drop to 30 kg × 9, drop to 40 kg × 8, 40 kg × 8'), null, 'a drop that goes up');
  assert.equal(made('log 3: 9 kg × 12, 40 kg × 10 · 8').e.k[0], 9, 'the note has a 9');
  ctx.docs['s:c1-w2-d1'].x['A1-3'].k = [35, null, null];
  assert.equal(made('log 3: 40 kg × 12 · 10 · 8'), null, 'a set done at a weight of its own, which the note says nothing against');
  delete ctx.docs['s:c1-w2-d1'].x['A1-3'].k;
  ctx.docs['s:c1-w2-d1'].x['A1-3'].dr = [{ kg: 30, r: 9 }];
  assert.equal(made('log 3: 40 kg × 12 · 10 · 8'), null, 'a drop of the log left out');
  assert.ok(made('log 3: 40 kg × 12 · 10 · 8, drop to 30 kg × 9'));
});

check('the coach speaks on every card at every set, on top of the day and at its end', () => {
  const [flat, held] = [EX['A1-3'], EX['A1-1']]; // 3 × 8–12 on a machine, 3 × 6–10 with a barbell
  // The first time: what there is to go by.
  assert.match(cue(ctxOf({}), held, 1, 1), /^New to you\. Do the first set at this weight/);
  assert.match(cue(ctxOf({}), flat, 1, 1), /^New to you\. Feel your way/);
  assert.match(cue(ctxOf({}), EX['A5-10'], 1, 1), /^New to you\. What you do today/);
  const body = { ...flat, k: 'bw' }; // nothing to hold: no word of a weight
  assert.match(cue(ctxOf({}), body, 1, 1), /^New to you\. What you do today/);
  // The reps fell the last time: said before the first set, and the timer has its minute more.
  const week = (e2, e1 = { 'A1-3': [40, [12, 12, 7]], 'A1-1': [60, [8, 8, 8]] }) => {
    const ctx = ctxOf(Object.fromEntries(Object.entries(e1).map(([id, e]) => [id, { 1: e, ...(e2?.[id] ? { 2: e2[id] } : {}) }])));
    ctx.docs['s:c1-w1-d1'].t = '2026-01-05';
    if (e2) ctx.docs['s:c1-w2-d1'].t = '2026-01-12';
    return ctx;
  };
  assert.equal(cue(week(), flat, 1, 2), 'Last time the reps fell from 12 to 7. This time rest a minute longer between the sets: the timer adds it.');
  assert.deepEqual([slower(week(), flat, 1, 2), slower(week(), held, 1, 2), slower(week(), flat, 1, 6)], [true, false, false]);
  assert.equal(cue(week(), held, 1, 2), 'The card asks for 6: 7 reps on the first set are a new best.', 'at 62.5 kg, after 60 for 8');
  assert.equal(cue(week(null, { 'A1-1': [40, [7, 7, 7]] }), held, 1, 5), 'Make the target and it is a new best.', 'weeks ahead it takes far fewer reps than the card asks for');
  assert.equal(cue(week(null, { 'A1-1': [60, [8, 7, 6]] }), held, 1, 2), '9 reps on the first set are a new best.');
  // Never against the card: it goes up where every set was past its reps, and stays where the next weight is too far off.
  const past = (kg, r, x = held) => cue(week(null, { [x.id]: [kg, r] }), x, 1, 2);
  assert.equal(past(60, [12, 12, 12]), 'Last time every set went past 10 reps. So the card asks for more weight.');
  assert.equal(past(2.5, [12, 12, 12]), '13 reps on the first set are a new best.');
  assert.equal(past(60, [4, 4, 4]), 'Last time no set reached 6 reps. So the card asks for less weight.');
  assert.match(past(-20, [6, 6, 6], { ...flat, k: 'as' }), /help/, 'help on a machine is no weight');
  // After each set how it went, and with the last one ahead that it goes all the way.
  const after = (r, id = 'A1-3', k) => cue(week({ [id]: { kg: id === 'A1-3' ? 40 : 62.5, r, ...(k ? { k } : {}) } }), { ...EX[id], t: 'Last set to failure' }, 1, 2);
  assert.equal(after([null, null, null]), cue(week(), flat, 1, 2), 'a weight typed before the reps is no set yet');
  assert.equal(after([10, null, null]), '10 reps, 2 short of the 12 asked, 2 fewer than the last time.');
  assert.equal(after([12, 12, null]), '12 reps, just as asked, the same as the last time. One set left: go on until no clean rep is left.');
  assert.equal(after([12, 8, null]), '8 reps, 4 fewer than the set before. Rest a minute longer before the next one: the timer adds it.');
  assert.equal(after([11, null, null], 'A1-1', [65, null, null]).split(', ').at(-1), 'at 5 kg more than the last time.');
  // All of them in: what they have in common, held against what the card had asked.
  assert.equal(after([12, 12, 8]), 'The reps fell from 12 to 8. Next time rest a minute longer between the sets: the timer adds it.');
  assert.deepEqual([[6, 6, 6], [7, 6, 6], [6, 6, 5]].map((r) => after(r, 'A1-1')), ['Every set met its target.', 'Every set met its target.', '2 of 3 sets met their target.']);
  assert.deepEqual([[13, 13, 13], [5, 5, 5]].map((r) => cue(week({ 'A1-3': { kg: null, r } }, { 'A1-3': [null, [4, 4, 4]] }), body, 1, 2)), ['Every set met its target.', 'No set reached 8 reps. Next time get one more on every set.']);
  assert.match(after([10, 9, 9], 'A1-1', [50, null, null]), /^The first set, at 50 kg, was a warm-up\. Next time do it before/);
  assert.doesNotMatch(after([9, 8, 8], 'A1-1', [null, 67.5, 67.5]), /warm-up/, 'the first one was at the weight on the card');
  assert.match(after([3, 9, 9], 'A1-1', [80, null, null]), /^80 kg was too much for the first set\. Next time start at the weight on the card/);
  assert.equal(cue(week(), flat, 1, 6), '', 'a light week is light on purpose');

  // On top of the day: what it showed the last time, and until the first set is in where to start.
  const both = { 'A1-3': [40, [12, 12, 7]], 'A1-1': [60, [10, 9, 6]] };
  const at = { c: 1, w: 2, d: 1 };
  const top = (ctx, p = at) => brief(ctx, p, ahead(ctx, [2, 5], '2026-01-12'), '2026-01-12');
  const said = top(week(null, both));
  assert.deepEqual(said.map(([head]) => head), ['Last time, 5 January', 'This time', 'Where to start']);
  assert.match(said[0][1], /^In 2 of 2 exercises the reps fell by a quarter or more/);
  assert.match(said[1][1], /Watch the exercise A1-3 most: it went 40 kg × 12 · 12 · 7\.$/);
  assert.match(said[2][1], /^Start with the exercise A1-1 at 60 kg × /);
  assert.deepEqual(top(week({ 'A1-1': [60, [10]] }, both)).map(([head]) => head), ['Last time, 5 January', 'This time']);
  assert.deepEqual(top(week(null, both), { ...at, w: 6 }), [], 'and none in a light week');
  // At its end, once two exercises are in; the model reads the log after a workout that is over.
  const now = week({ 'A1-1': [60, [10, 9, 6]] }, both);
  assert.deepEqual(review(now, lastTrained(now), []), []);
  now.docs['s:c1-w2-d1'].x['A1-3'] = { kg: 40, r: [12, 12, 8] };
  assert.deepEqual(review(now, lastTrained(now), ahead(now, [2, 5], '2026-01-12')).map(([head]) => head), ['What I see', 'Next time']);
  assert.equal(lastOver(now, '2026-01-12').w, 1);
  assert.equal(lastOver(now, '2026-01-13').w, 2, 'another day');
  now.docs['s:c1-w2-d1'].f = true;
  assert.equal(lastOver(now, '2026-01-12').w, 2, 'marked complete');
  // A note goes along with the sets it stands beside, and one on the whole workout with that.
  now.docs['s:c1-w2-d1'].n = 'slept\n badly';
  now.docs['s:c1-w2-d1'].x['A1-3'].n = 'straight after the first';
  const all = recordFacts(now, ahead(now, [2, 5], '2026-01-12'), '2026-01-12', 0);
  assert.match(all, /40 kg × 12 · 12 · 8, with the note “straight after the first”/);
  assert.match(all, /; the lifter noted: “slept badly”\./);
  // What comes back is counted over all of them, for the model has no way to.
  assert.match(recordFacts(now, ahead(now, [2, 5], '2026-01-12'), '2026-01-12', 0), /HABITS, counted over all 2 workouts so far, in which 4 exercises were done[^\n]*\n- In 4 exercises the reps fell/);
});

check('a rest day can follow any training day, two of them in a row', () => {
  assert.deepEqual(weekOrder([1, 4]), [1, 0, 2, 3, 4, 0, 5]);
  assert.deepEqual(weekOrder([2, 2]), [1, 2, 0, 0, 3, 4, 5]);
  assert.equal(weekWords(weekOrder([1, 4])), 'Train 1 day, rest 1 day, train 3 days, rest 1 day, train 1 day');
  assert.equal(weekWords(weekOrder([5, 5])), 'Train 5 days, rest 2 days');
});

check("the owner's change to a day holds from its week on, and the sessions before keep theirs", () => {
  const fly = { id: 'A1-5', n: '5', name: 'Fly', s: 4, lo: 12, hi: 15, k: 'mc', t: '', mv: 'press-b' };
  const docs = { [editKey('A', 1, 1, 3)]: { list: [EX['A1-1'], fly] }, [editKey('A', 1, 1, 5)]: { list: null } };
  applyEdits(docs);
  assert.equal(dayList(2, 1, 1).length, 4, 'week 2 is before the change');
  assert.deepEqual(dayList(3, 1, 1).map((x) => x.id), ['A1-1', 'A1-5']);
  assert.deepEqual(dayList(4, 1, 1).map((x) => x.id), ['A1-1', 'A1-5'], 'and it holds the week after');
  assert.equal(dayList(5, 1, 1).length, 4, 'until the program is put back');
  assert.equal(dayList(3, 1, 2).length, 4, 'the next cycle has its own');
  assert.equal(dayList(7, 1, 1).length, 1, 'Version B is its own');
  assert.equal(EX['A1-5'].day, 1);
  // A1-2 logged in week 2 stays in its history; in week 3 the day no longer has it.
  const ctx = ctxOf({ 'A1-2': { 2: [30, [10, 10, 10]], 3: [30, [12, 12, 12]] } }, 1, docs);
  assert.deepEqual(history(ctx, 'press-b').map((p) => p.w), [2]);
  assert.equal(plannedVolume(3, 1).chest, 3 + 4);
  applyEdits({});
  assert.equal(dayList(3, 1, 1).length, 4);
});

check('a program without a limit week has none', () => assert.deepEqual([4, 5, 6].map(phaseOf), ['beast', 'beast', 'deload']));

/* ---- another, whose cycles each have their own exercises, and a limit week ---- */

const at = (id, s, lo, hi, mv, more = {}) => ({ id, n: id.split('-')[1], s, lo, hi, t: '', mv, ...more });
const half = (...first) => ({ focus: ['', '', '', '', ''], days: [first, [], [], [], []] });
loadProgram({
  lede: '',
  manual: '',
  lifts: [{ key: 'bench', name: 'Bench' }],
  days: [1, 2, 3, 4, 5].map((d) => ({ name: `Day ${d}`, note: '' })),
  phases: { intro: { label: '', how: '' }, beast: { label: '', how: '' }, limit: { label: 'Limit', how: '' }, deload: { label: '', how: '' } },
  cycles: [
    {
      name: 'One', goal: 'First.',
      A: { focus: ['Press', '', '', '', ''], days: [[at('A1-1', 3, 6, 8, 'press'), at('A1-2', 3, 8, 12, 'row')], [], [at('A3-1', 3, 6, 10, 'dip')], [], [at('A5-1', 3, 20, 20, 'walk')]] },
      B: half(at('B1-1', 3, 8, 12, 'fly')),
    },
    {
      name: 'Two', goal: 'Second.',
      A: { focus: ['Row', '', '', '', ''], days: [[at('A1-21', 3, 8, 12, 'fly'), at('A1-2', 3, 8, 12, 'row')], [], [at('A3-1', 3, 5, 6, 'dip')], [], [at('A5-1', 3, 30, 30, 'walk')]] },
      B: half(at('B1-22', 3, 12, 15, 'press')),
    },
  ],
  moves: {
    press: move(['chest'], [], { name: 'Press', k: 'bb', base: { lift: 'bench', ratio: 1 }, alt: ['fly', 'dip'] }),
    row: move(['lats'], [], { name: 'Row', k: 'mc' }),
    fly: move(['chest'], [], { name: 'Fly', k: 'mc', rir: 1, hint: 'Slowly.', base: { lift: 'bench', ratio: 0.5 } }),
    dip: move(['chest'], [], { name: 'Dip', k: 'bx' }),
    walk: move(['glutes'], [], { name: 'Walk', k: 'st' }),
  },
});

check('each cycle has its own exercises, and after the last they come round again', () => {
  const day = (c, w) => dayList(w, 1, c).map((x) => x.name);
  assert.deepEqual([day(1, 1), day(1, 7), day(2, 1), day(2, 7)], [['Press', 'Row'], ['Fly'], ['Fly', 'Row'], ['Press']]);
  assert.deepEqual([day(3, 1), cycleOf(3).name, cycleOf(4).name], [day(1, 1), 'One', 'Two']);
  // What an exercise does not say, its movement does.
  const [fly] = dayList(1, 1, 2);
  assert.deepEqual([fly.k, fly.rir, fly.hint, fly.v, fly.day], ['mc', 1, 'Slowly.', 'A', 1]);
  assert.deepEqual(altsOf('press'), ['fly', 'dip']);
});

check('the last hard week is the limit, and what a card keeps for it is asked for only then', () => {
  assert.deepEqual([1, 2, 4, 5, 6, 7, 10, 11, 12].map(phaseOf), ['intro', 'beast', 'beast', 'limit', 'deload', 'intro', 'beast', 'limit', 'deload']);
  const up = (t) => [1, 4, 5, 6].filter((w) => targetFor({ docs: {}, lifts: LIFTS }, { ...dayList(1, 1, 1)[0], t }, 1, w).up);
  assert.deepEqual(up('1 RIR. Limit week, last set: every clean rep there is'), [5]);
  assert.deepEqual(up('Stop short, but the last set all the way'), [1, 4, 5]);
  // What follows the last set goes one round further then, and a deload has none of it.
  const after = (t) => [1, 2, 5, 6].map((w) => afterSets({ ...dayList(1, 1, 1)[0], t }, w)?.n ?? 0);
  assert.deepEqual([after('finish on a drop set'), after('one rest-pause to end'), after('half reps to end')], [[1, 1, 2, 0], [1, 1, 2, 0], [0, 0, 0, 0]]);
  // It is a full week: the recovery check and the trends read it.
  const on = (...kgs) => ({ lifts: LIFTS, docs: Object.fromEntries(kgs.map((kg, i) => [`s:c1-w${i + 3}-d1`, { x: { 'A1-1': { kg, r: [8, 8, 8] } } }])) });
  assert.deepEqual([recoveryFlag(on(70, 65, 60), 1, 6, 1), recoveryFlag(on(70, 65, 70), 1, 6, 1)], [true, false]);
});

check('the hint for a first weight fits the sets it is for', () => {
  const why = (x) => targetFor({ docs: {}, lifts: {} }, { ...dayList(1, 1, 2)[0], base: undefined, rir: undefined, t: '', ...x }, 2, 1).why;
  assert.match(why({ s: 3, lo: 8, hi: 12, rir: 1 }), /could do 9 times, do 8,/);
  assert.match(why({ s: 1, lo: 15, hi: 20, t: 'One long last set' }), /for 15–20 reps, do all you can,/, 'one set, and it is the last');
  assert.match(why({ s: 8, lo: 8, hi: 8, rir: 12 }), /could do 20 times, do 8,/, 'many short sets start light');
  assert.match(why({ s: 3, lo: 20, hi: 20 }), /can finish 20/);
});

check('exercises are numbered by where they stand, a superset together', () => {
  const list = (...ns) => ns.map((n) => ({ n }));
  const by = (xs) => numbered(xs).map((x) => x.n).join(' ');
  assert.deepEqual(grouped(list('1', '2A', '2B', '3', '4A', '4B', '4C')).map((g) => g.length), [1, 2, 1, 3]);
  assert.equal(by(list('1', '2A', '2B', '3')), '1 2A 2B 3');
  assert.equal(by(list('', '1', '2A', '2B', '', '3')), '1 2 3A 3B 4 5', 'two put in');
  assert.equal(by(list('1', '2B', '3')), '1 2 3', 'half a superset is an exercise');
  assert.equal(by(list('1A', '1C', '2')), '1A 1B 2', 'two of three are still one');
  assert.equal(by(list('9', '10A', '10B', '13')), '1 2A 2B 3');
  const three = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const into = (id) => insertAfter(three, { id: 'x' }, id).map((x) => x.id).join('');
  assert.deepEqual([into(''), into('a'), into('c'), into('gone')], ['xabc', 'axbc', 'abcx', 'abcx']);
});

check('a superset is made of two exercises, grows by one, and comes apart', () => {
  const day = (...ns) => ns.map((n, i) => ({ id: 'abcdefghijkl'[i], n, t: 'Slowly' }));
  const by = (xs) => xs.map((x) => x.n + x.id).join(' ');
  const [own, x] = [day('1', '2', '3'), { id: 'x', n: '', t: '' }];
  assert.equal(by(pairWith(own, x, 'a')), '1Aa 1Bx 2b 3c', 'a new one goes straight after');
  assert.equal(by(pairWith(own, own[2], 'a')), '1Aa 1Bc 2b', "one of the day's own moves there");
  const pair = day('1', '2A', '2B', '3');
  assert.equal(by(pairWith(pair, x, 'b')), '1a 2Ab 2Bc 2Cx 3d', 'a third goes last, whichever of the two is named');
  assert.equal(by(pairWith(pair, pair[1], 'd')), '1a 2c 3Ad 3Bb', 'half of one makes another');
  assert.equal(by(pairWith(own, x, 'gone')), '1a 2b 3c 4x', 'with nothing to stand beside, it stands alone');
  assert.equal(by(unpaired(pair, 'c')), '1a 2b 3c 4d');
  assert.equal(by(unpaired(pair, 'a')), by(pair), 'what is none stays as it is');
  assert.equal(by(numbered(pairWith(own, x, 'a'))), by(pairWith(own, x, 'a')), 'numbering them again changes nothing');
  const full = day(...'ABCDEFGH'.slice(0, MAX_ROW).split('').map((l) => `1${l}`));
  assert.equal(pairWith(full, x, 'a').at(-1).n, '2', 'a full one takes no more');
  // What a note says of the exercise beside it is gone with that one; the rest stays.
  const told = [{ id: 'a', n: '1A', t: 'Slowly, then straight into the rows; last set to failure' }, { id: 'b', n: '1B', t: 'Straight from the press' }, { id: 'c', n: '2', t: 'Straight on from there' }];
  const t = (xs) => xs.map((y) => y.t);
  assert.deepEqual(t(unpaired(told, 'a')), ['Last set to failure', '', 'Straight on from there'], 'the third was never in it');
  assert.deepEqual(t(pairWith(told, told[1], 'c')), ['Last set to failure', 'Straight on from there', '']);
  assert.deepEqual(t(pairWith(told, x, 'a')).slice(0, 2), t(told).slice(0, 2), 'they are still side by side');
  assert.equal(alone('Arms straight, one at a time'), 'Arms straight, one at a time');
  // In a later week another exercise may stand in its place, or the program's own where this one is the stand-in.
  const [theirs, mine, added] = [{ id: 'a', n: '1' }, { id: 'z', n: '1', of: 'a' }, { id: 'y', n: '2', of: '' }];
  const place = (list, x) => placeOf(list, x)?.id;
  assert.deepEqual([place([added, mine], theirs), place([added, theirs], mine), place([mine, theirs], theirs), place([mine], added), place([theirs], added)], ['z', 'a', 'a', undefined, undefined]);
});

check('a day is changed for the rest of its six weeks, or for one of them', () => {
  const dip = exercise(at('A1-999', 3, 8, 12, 'dip'));
  const add = (id) => (list) => insertAfter(list, dip, id);
  const drop = (id) => (list) => list.filter((x) => x.id !== id);
  let docs = {};
  const change = (w, op, once) => {
    applyEdits(docs);
    const made = changeDay(w, 1, 1, op, once);
    docs = { ...docs, ...Object.fromEntries(made) };
    applyEdits(docs);
    return made.map(([key]) => key);
  };
  const day = (w) => dayList(w, 1, 1).map((x) => `${x.n} ${x.name}`).join(', ');
  const own = '1 Press, 2 Row';
  // One week alone: the day is as it was the week after.
  assert.deepEqual(change(2, add(''), true), ['p:A1-c1-w2', 'p:A1-c1-w3']);
  assert.deepEqual([day(1), day(2), day(3), day(6)], [own, '1 Dip, 2 Press, 3 Row', own, own]);
  assert.equal(docs['p:A1-c1-w3'].list, null, 'the program again, whatever that is by then');
  // For good: the week after must not bring it back.
  change(2, drop('A1-2'));
  assert.deepEqual([day(1), day(2), day(3), day(6)], [own, '1 Dip, 2 Press', '1 Press', '1 Press']);
  assert.equal(dayList(7, 1, 1).length + dayList(1, 1, 2).length, 3, 'Version B and the next cycle keep theirs');
  // Put in again where it was, it is the program's day.
  const row = cycleOf(1).A.days[0][1];
  change(3, (list) => insertAfter(list, { ...row, n: '' }, 'A1-1'));
  assert.equal(docs['p:A1-c1-w3'].list, null);
  // One week in the middle of a change that lasts, and one with nothing after it.
  change(4, add('A1-1'));
  change(5, drop('A1-1'), true);
  assert.deepEqual([day(4), day(5), day(6)], ['1 Press, 2 Dip, 3 Row', '1 Dip, 2 Row', '1 Press, 2 Dip, 3 Row']);
  assert.deepEqual(change(6, drop('A1-2'), true), ['p:A1-c1-w6'], 'Version B begins the week after');
  assert.equal(day(6), '1 Press, 2 Dip');
  // A superset of the day's own two, for good, and apart again for one week.
  const pair = (list) => pairWith(list, list.find((x) => x.mv === 'row') ?? dip, 'A1-1');
  change(4, pair);
  assert.deepEqual([day(3), day(4), day(5), day(6)], [own, '1A Press, 1B Row, 2 Dip', '1 Dip, 2 Row', '1A Press, 1B Dip']);
  change(4, (list) => unpaired(list, 'A1-2'), true);
  assert.deepEqual([day(4), day(6)], ['1 Press, 2 Row, 3 Dip', '1A Press, 1B Dip']);
  assert.ok(docs['p:A1-c1-w4'].list.every((x) => !('v' in x) && !('day' in x)), 'the id says those');
  applyEdits({});
});

check('an exercise of every second week sits out the weeks between, and goes on from the last time it was on', () => {
  const fly = (wk) => exercise(at('A1-999', 3, 8, 12, 'fly', { base: undefined, wk }));
  const day = (w) => dayList(w, 1, 1).map((x) => `${x.n} ${x.name}`).join(', ');
  const put = (wk) => Object.fromEntries(changeDay(1, 1, 1, (l) => pairWith(l, fly(wk), 'A1-1')));
  const [on, off] = ['1A Press, 1B Fly, 2 Row', '1 Press, 2 Row'];
  const docs = put(1);
  applyEdits(docs);
  try {
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(day), [on, off, on, off, on, off]);
    assert.equal(wholeDay(2, 1, 1).length, 3, 'the whole day still has it');
    assert.equal(docs['p:A1-c1-w1'].list[1].wk, 1, 'and the change to the day keeps how often');
    assert.deepEqual([plannedVolume(1, 1).chest, plannedVolume(2, 1).chest], [9, 6], 'nothing is planned for a week it is not in');
    // It goes on from two weeks before, logged or not, and as tired as it was then, straight after the press.
    const x = dayList(1, 1, 1)[1];
    const ctx = (weeks) => ({ lifts: {}, docs: { ...docs, ...Object.fromEntries(Object.entries(weeks).map(([w, r]) => [`s:c1-w${w}-d1`, { t: `2026-01-0${w}`, x: { 'A1-999': { kg: 40, r } } }])) } });
    const asks = (weeks) => [3, 5].map((w) => tgtText(x, targetFor(ctx(weeks), x, 1, w)));
    assert.deepEqual(asks({ 1: [10, 10, 9] }), ['40 kg × 11 · 11 · 10', '40 kg × 12 · 12 · 11']);
    assert.equal(asks({ 1: [10, 10, 9], 3: [11, 11, 11] })[1], '42.5 kg × 8 · 8 · 8', 'and what is logged changes what comes next');
    assert.match(targetFor(ctx({ 1: [10, 10, 9] }), x, 1, 3).why, /^Same weight, 1 more rep a set$/);
    // A change made in a week it sits out leaves it in the day; and what that week was like says nothing of how tired it is in its own.
    const bare = Object.fromEntries(changeDay(2, 1, 1, (l) => l.filter((y) => y.mv !== 'press'), true));
    applyEdits({ ...docs, ...bare });
    assert.deepEqual([2, 3].map(day), ['1 Row', on]);
    const was = ctx({ 1: [10, 10, 9] });
    assert.equal(targetFor({ ...was, docs: { ...was.docs, ...bare } }, x, 1, 3).r.join(), '11,11,10');
    applyEdits(docs);
    // Its goal is the last full week it is in, and it comes back in the next week it is in.
    assert.equal(blockGoal(ctx({ 1: [10, 10, 9] }), x, 1, 1).w, 5);
    assert.deepEqual(ahead(ctx({ 1: [10, 10, 9] }), [], '2026-01-01').filter((a) => a.d === 1 && dayList(a.w, 1, a.c).some((y) => y.mv === 'fly')).slice(0, 2).map((a) => a.w), [3, 5]);
    // In a week it is not in it is not left out; in one of its own it is, though the day next comes without it.
    const left = (w) => /Fly/.test(advice({ lifts: {}, docs: { ...docs, [`s:c1-w${w}-d1`]: { t: '2026-01-04', f: true, x: { 'A1-1': { kg: 60, r: [8, 8, 8] }, 'A1-2': { kg: 40, r: [9, 9, 9] } } } } }, '2026-01-04',
      ahead({ lifts: {}, docs: { ...docs, [`s:c1-w${w}-d1`]: { t: '2026-01-04', f: true, x: {} } } }, [], '2026-01-04'), 0).find((t) => /left out/.test(t.head))?.say ?? '');
    assert.deepEqual([left(1), left(2)], [true, false]);
    // One with sets in a week it would then sit out stays as it is.
    const often = (wk) => Object.fromEntries(changeDay(1, 1, 1, (l) => l.map((y) => (y.mv === 'fly' ? { ...y, wk } : y))));
    assert.deepEqual([stranded(ctx({ 1: [10, 10, 9] }), 1, 1, 1, often(0))?.w, stranded(ctx({ 1: [10, 10, 9] }), 1, 1, 1, often(undefined))], [1, null]);
    // The even weeks, and never the light one.
    applyEdits(put(0));
    assert.deepEqual([1, 2, 3, 4, 5, 6].map(day), [off, on, off, on, off, off]);
    assert.equal(blockGoal({ lifts: {}, docs: put(0) }, dayList(2, 1, 1)[1], 1, 2).w, 4);
    assert.match(targetFor({ lifts: {}, docs: put(0) }, dayList(2, 1, 1)[1], 1, 2).why, /weight/, 'the first time it is on is its first time');
  } finally {
    applyEdits({});
  }
});

check('the same exercise twice in a day: each goes on from its own last time, and the day counts once', () => {
  // The row of the program, 3 × 8–12, and two sets more of it as the first of the day from week 2 on.
  const row = dayList(1, 1, 1)[1];
  const id = idFor(2, 1, 'row', dayList(2, 1, 1), {});
  assert.deepEqual([row.id, id], ['A1-2', 'A1-999'], 'with an id of its own');
  const two = Object.fromEntries(changeDay(2, 1, 1, (l) => insertAfter(l, { ...row, id, of: '', s: 2 }, '')));
  const on = (c, w, ...rs) => [`s:c${c}-w${w}-d1`, { t: `2026-0${c}-0${w}`, x: Object.fromEntries(rs) }];
  const log = (...days) => ({ lifts: LIFTS, docs: { ...two, ...Object.fromEntries(days) } });
  const one = on(1, 1, ['A1-2', { kg: 40, r: [10, 9, 8] }]);
  const both = on(1, 2, ['A1-999', { kg: 40, r: [11, 10] }], ['A1-2', { kg: 40, r: [8, 7, 7] }]);
  applyEdits(two);
  try {
    const [first, , second] = dayList(2, 1, 1);
    assert.deepEqual(dayList(2, 1, 1).map((x) => [x.n, x.mv, x.s]), [['1', 'row', 2], ['2', 'press', 3], ['3', 'row', 3]]);
    // The week it is put in, both go on from the one there was, and the second is asked for a rep less: the muscle has worked by then.
    const asks = (ctx, x, w, c = 1) => { const t = targetFor(ctx, x, c, w); return `${tgtText(x, t)}${/(; .*)?$/.exec(t.why)[0]}`; };
    assert.deepEqual([first, second].map((x) => asks(log(one), x, 2)), ['40 kg × 11 · 10', '40 kg × 10 · 9 · 8; 1 rep fewer, as the muscle is more tired here than the last time']);
    // From then on each has its own last time and its own target.
    const ctx = log(one, both);
    assert.deepEqual([first, second].map((x) => asks(ctx, x, 3)), ['40 kg × 12 · 11', '40 kg × 9 · 8 · 8']);
    assert.deepEqual([first, second].map((x) => lastLog(ctx, x, 1, 3)), ['week 2, 40 kg × 11 · 10', 'week 2, 40 kg × 8 · 7 · 7']);
    assert.deepEqual([first, second].map((x) => lastLog(ctx, x, 1, 2)), Array(2).fill('week 1, 40 kg × 10 · 9 · 8'));
    // The first is held against the one there was, and the second against nothing yet: it was no second go.
    assert.deepEqual(against(ctx, 1, 2, 1).map((v) => [v.x.id, v.say]), [['A1-999', '+2 reps']]);
    const third = log(one, both, on(1, 3, ['A1-999', { kg: 40, r: [12, 11] }], ['A1-2', { kg: 40, r: [8, 8, 7] }]));
    assert.deepEqual(against(third, 1, 3, 1).map((v) => [v.x.id, v.say]), [['A1-999', '+2 reps'], ['A1-2', '+1 rep']]);
    assert.deepEqual(wasText(nextSet(ctx, second, 1, 3)), 'last time 8');
    // Done once of the two it is not left out; the press is.
    const once = log(one, on(1, 2, ['A1-999', { kg: 40, r: [11, 10] }]));
    assert.match(advice(once, '2026-01-04', ahead(once, [], '2026-01-04'), 0).find((t) => /left out/.test(t.head)).say, /^Press\. Do it first/);
    // In another cycle, where neither has the id it had, the first is the first and the second the second.
    const next = ['A1-21', 'A1-22'].map((id) => ({ ...row, id }));
    applyEdits({ ...two, [editKey('A', 1, 2, 1)]: { list: next } });
    assert.deepEqual(next.map((x) => lastLog(ctx, x, 2, 1)), ['cycle 1 week 2, 40 kg × 11 · 10', 'cycle 1 week 2, 40 kg × 8 · 7 · 7']);
    assert.deepEqual(next.map((x) => asks(ctx, x, 1, 2)), ['40 kg × 12 · 11 · 11', '40 kg × 9 · 8 · 8'], 'and so do their targets');
    // Put the other way round, each still goes by its own.
    applyEdits({ ...two, [editKey('A', 1, 1, 3)]: { list: [second, first] } });
    assert.deepEqual(dayList(3, 1, 1).map((x) => lastLog(ctx, x, 1, 3)), ['week 2, 40 kg × 8 · 7 · 7', 'week 2, 40 kg × 11 · 10']);
    applyEdits(two);
    // The day counts once: with its better one, and where reps are counted with both together.
    const m = (ctx) => daily(ctx, history(ctx, 'row')).map((p) => p.m);
    assert.deepEqual([m(third), history(third, 'row').length], [[53.3, 54.7, 56], 5]);
    assert.equal(record(third, []).find((r) => r.mv === 'row').was.say, '+2 reps');
    // Three sessions make a lift stuck, not three goes in two of them.
    const goes = (w) => on(1, w, ['A1-999', { kg: 40, r: [8, 8] }], ['A1-2', { kg: 40, r: [12, 11, 11] }]);
    assert.deepEqual([log(goes(2), goes(3)), log(goes(2), goes(3), goes(4))].map((k) => stuck(k, 'row')), [false, true]);
    MOVES.row.k = 'bw';
    applyEdits(two);
    assert.deepEqual(m(log(on(1, 2, ['A1-999', { kg: null, r: [11, 10] }], ['A1-2', { kg: null, r: [8, 7, 7] }]))), [43]);
    // What it teaches: a second go is held against a second go, so one done weaker every time says nothing of the weights.
    MOVES.row.k = 'mc';
    applyEdits(two);
    const same = log(both, on(1, 3, ['A1-999', { kg: 50, r: [6, 6] }], ['A1-2', { kg: 40, r: [8, 7, 7] }]));
    const alone = { ...same, docs: Object.fromEntries(Object.entries(same.docs).map(([k, s]) => [k, s.x ? { ...s, x: { 'A1-999': s.x['A1-999'] } } : s])) };
    assert.ok(Math.abs(taught(same).R - taught(alone).R) < 1.5, `${taught(same).R} and ${taught(alone).R}`);
    assert.match(sessionFacts(third, lastTrained(third), []), /- Row, for 8–12 reps: did 40 kg × 12 · 11.*\n.*\n- Row, a second time that day, for/);
  } finally {
    MOVES.row.k = 'mc';
    applyEdits({});
  }
});

check('a day the owner changed follows a movement to its new name, and keeps a name of their own', () => {
  const [first] = dayList(1, 1, 1);
  const named = (name) => {
    applyEdits({ [editKey('A', 1, 1, 1)]: { list: [{ ...first, name }] } });
    return dayList(1, 1, 1)[0].name;
  };
  MOVES[first.mv].was = ['Old press'];
  assert.deepEqual(['Old press', 'My press', first.name].map(named), [MOVES[first.mv].name, 'My press', first.name]);
  delete MOVES[first.mv].was;
  // The way it is counted is the movement's too: the same sets read alike whichever week they are from.
  applyEdits({ [editKey('A', 1, 1, 1)]: { list: [{ ...first, k: 'bw' }] } });
  assert.equal(dayList(1, 1, 1)[0].k, MOVES[first.mv].k);
  applyEdits({});
});

check('an exercise the owner made stands beside the program\'s: on a day, in the counts, first among the alternatives', () => {
  const mine = { name: 'My press', tool: 'cable', k: 'mc', p: ['chest', 'no such muscle'], s: [] };
  const [first] = dayList(1, 1, 1); // the program's press, for the chest
  const day = { [editKey('A', 1, 1, 2)]: { list: [{ ...first, id: 'A1-999', mv: 'own-1', name: 'My press' }] } };
  const others = swapsFor(first.mv);
  applyEdits({ 'm:own-1': mine, ...day });
  assert.deepEqual([MOVES['own-1'].gear, MOVES['own-1'].p, MOVES['own-1'].iso], ['Cable', ['chest'], true]);
  assert.deepEqual(swapsFor(first.mv), ['own-1', ...others]);
  assert.deepEqual(dayList(2, 1, 1).map((x) => x.name), ['My press']);
  const log = { docs: { 's:c1-w2-d1': { x: { 'A1-999': { kg: 30, r: [7, 7, 6] } } } }, lifts: {} };
  assert.equal(volume(log, 1, 2).chest, 3);
  assert.equal(targetFor(log, dayList(3, 1, 1)[0], 1, 3).kg, 30, 'and it has a target the week after');
  // Changed: the name and the muscles everywhere at once, a day that saved the old name too.
  applyEdits({ 'm:own-1': { ...mine, name: 'My curl', p: ['biceps'], s: ['forearms'], was: ['My press'] }, ...day });
  assert.deepEqual([dayList(2, 1, 1)[0].name, MOVES['own-1'].iso, swapsFor(first.mv)], ['My curl', undefined, others]);
  // Taken out again, or not one the page can draw.
  for (const doc of [{ ...mine, gone: true }, { ...mine, k: 'zz' }, { ...mine, p: ['no such muscle'] }, null]) {
    applyEdits({ 'm:own-1': doc });
    assert.ok(!('own-1' in MOVES), JSON.stringify(doc));
  }
  applyEdits({ 'm:press': { ...mine, name: 'Not mine to change' } });
  assert.notEqual(MOVES[first.mv].name, 'Not mine to change');
  applyEdits({});
});

check('an exercise put in after the first week starts there, and goes on from it', () => {
  const x = { ...dayList(1, 1, 1)[1], id: 'A1-999', of: 'A1-2', mv: 'walk', k: 'mc', base: undefined, lo: 12, hi: 15 };
  const list = [dayList(1, 1, 1)[0], x];
  const why = (docs, w) => targetFor({ docs, lifts: {} }, x, 1, w).why;
  applyEdits({ [editKey('A', 1, 1, 3)]: { list } });
  assert.match(why({}, 3), /^Find a weight you could do 13 times/);
  assert.equal(why({}, 4), 'Same weight, 1 more rep a set', 'the week after, as if that one were done');
  assert.equal(why({ 's:c1-w3-d1': { x: { 'A1-999': { kg: 30, r: [15, 15, 15] } } } }, 4).slice(0, 16), 'Every set hit 15');
  applyEdits({});
});

check('a workout lasts from its first set to its last, whatever is typed in later', () => {
  /** A session with a set done at each of these hours. */
  const day = (hours, from = {}) => hours.reduce((s, h) => ({ ...s, ...clock(s, Date.UTC(2026, 0, 5) + h * 3_600_000) }), from);
  const long = day([16, 16.5, 17.6]);
  assert.equal(lasted(long), 96);
  assert.equal(lasted(day([22], long)), 96, 'a forgotten set, typed in at night');
  const at = (s, h) => going(s, Date.UTC(2026, 0, 5) + h * 3_600_000);
  assert.deepEqual([at(long, 17.7), at(long, 22), at({ ...long, f: true }, 17.7), at({}, 16)], [true, false, false, false], 'only one going on has a rest after a set');
  assert.equal(lasted(day([18], { ...long, f: true })), 96, 'a complete day keeps its length');
  assert.equal(lasted(day([18], long)), 120, 'and one that goes on does not');
  assert.equal(lasted(day([-18, -17.99, 16, 17, 17.5])), 90, 'the page was tried the day before');
  assert.deepEqual([day([]), day([16]), { a: 1, b: 358 * 60_000 }].map(lasted), [0, 0, 0], 'nothing yet, one set, and hours no workout takes');
  // What moves it is one set more, not a weight, a note, or another number in its place.
  const typed = [{ kg: 50, r: [null, null], n: 'Easy' }, { kg: 50, r: [8, null] }, { kg: 50, r: [9, null] }, { kg: 50, r: [9, 7], dr: [{ kg: 40, r: 6 }, { kg: 30, r: null }] }, { kg: null, r: [], d: true }];
  assert.deepEqual([null, ...typed].map(setsTyped), [0, 0, 1, 1, 3, 1]);
});

check('no exercise with sets logged leaves its day', () => {
  const ctx = { lifts: LIFTS, docs: { 's:c1-w3-d1': { x: { 'A1-2': { kg: 40, r: [10] } } } } };
  const without = (id, w, once) => {
    const lost = stranded(ctx, 1, w, 1, Object.fromEntries(changeDay(w, 1, 1, (l) => l.filter((x) => x.id !== id), once)));
    return lost && [lost.x.name, lost.w];
  };
  assert.deepEqual(without('A1-2', 3, true), ['Row', 3]);
  assert.deepEqual(without('A1-2', 1), ['Row', 3], 'nor in a week after');
  assert.equal(without('A1-2', 1, true), null, 'the week before it is free to');
  assert.equal(without('A1-2', 4), null, 'and so are those after');
  assert.equal(without('A1-1', 1), null, 'nothing logged for that one');
  assert.equal(dayList(1, 1, 1).length, 2, 'asking changes nothing');
});

check('an exercise added on the page never takes the id of another with sets under it', () => {
  const list = dayList(1, 1, 1);
  assert.equal(idFor(1, 1, 'fly', list, {}), 'A1-21', 'the one it has on this day in another cycle');
  assert.equal(idFor(1, 1, 'dip', list, {}), 'A1-999', 'a new one, far from where the program counts');
  // It was A1-999 once, and was taken out again with sets logged.
  const docs = { 's:c1-w2-d1': { x: { 'A1-999': { kg: 10, r: [8] } } }, lifts: { bench: { e: 100 } }, week: null };
  assert.equal(idFor(1, 1, 'walk', list, docs), 'A1-998');
  applyEdits({ [editKey('A', 1, 1, 3)]: { list: [{ ...list[0], id: 'A1-999', mv: 'dip' }] } });
  assert.equal(idFor(1, 1, 'dip', list, docs), 'A1-999', 'and the same movement comes back to its own');
  assert.equal(idFor(1, 1, 'walk', list, {}), 'A1-998');
  applyEdits({});
});

check('an exercise starts from the last time its movement was trained, on any day of any cycle', () => {
  const on = (c, w, i = 0) => dayList(w, 1, c)[i];
  const log = (entries) => ({ lifts: LIFTS, docs: Object.fromEntries(Object.entries(entries).map(([key, x]) => [key, { x }])) });
  // Nothing logged: the first press starts from the bench, and so does the next cycle's.
  assert.equal(targetFor(log({}), on(2, 7), 2, 7).kg, 67.5); // 100 / (1 + 13/30) = 69.8
  // 70 kg for 8, 8, 8 at 6–8: in another rep range its estimated max, 88.7, gives 12 reps with 1 in hand.
  const pressed = log({ 's:c1-w5-d1': { 'A1-1': { kg: 70, r: [8, 8, 8] } }, 's:c1-w6-d1': { 'A1-1': { kg: 50, r: [6, 6] } } });
  const press = targetFor(pressed, on(2, 7), 2, 7);
  // 13 is one short of what 88.7 is good for at 60 kg.
  assert.deepEqual([press.kg, press.r], [60, [13, 13, 13]]);
  assert.match(press.why, /^Worked out from cycle 1 for 13 reps, 1 rep short of failure/);
  // The same rep range: carried on, though it moved from Version B to Version A.
  const flew = targetFor(log({ 's:c1-w11-d1': { 'B1-1': { kg: 20, r: [12, 12, 12] } } }), on(2, 1), 2, 1);
  assert.deepEqual([flew.kg, flew.r], [22.5, [8, 8, 8]]);
  assert.match(flew.why, /^Beat cycle 1: every set hit 12/);
  // Two cycles back, and never a session still ahead.
  assert.equal(targetFor(log({ 's:c1-w2-d1': { 'A1-2': { kg: 40, r: [10, 10, 10] } } }), on(3, 1, 1), 3, 1).kg, 40);
  assert.equal(targetFor(log({ 's:c2-w2-d1': { 'A1-2': { kg: 40, r: [10, 10, 10] } } }), on(1, 1, 1), 1, 1).kg, null);
  // Last time, whichever cycle that was.
  assert.equal(lastLog(pressed, on(2, 7), 2, 7), 'cycle 1 week 6, 50 kg × 6 · 6');
  assert.equal(lastLog(pressed, on(1, 6), 1, 6), 'week 5, 70 kg × 8 · 8 · 8');
  assert.equal(lastLog(pressed, { ...on(1, 6), day: 3 }, 1, 6), 'week 6, Day 1, 50 kg × 6 · 6', 'and on which day, where that is another');
  assert.equal(lastLog(log({ 's:c1-w5-d1': { 'A1-1': { kg: 70, r: [8], n: 'Seat on 4' } } }), on(1, 6), 1, 6), 'week 5, 70 kg × 8 (Seat on 4)', 'and what was noted with it');
});

check('an exercise never trained starts from the strength in the log, up or down from the number typed', () => {
  const fly = dayList(1, 1, 2)[0]; // half the bench, 8–12 at 1 RIR
  const from = (docs, u) => targetFor({ docs, lifts: { bench: { e: 100 }, u } }, fly, 2, 1);
  assert.equal(from({}).kg, 37.5); // 50 / (1 + 9/30)
  assert.match(from({}).why, /^Start weight est. from your bench, 1 rep short/);
  // The bench's own movement, 100 kg × 6, is a max of 120.
  const pressed = (kg, w = 5) => ({ [`s:c1-w${w}-d1`]: { t: `2026-02-0${w}`, x: { 'A1-1': { kg, r: [6, 6, 6] } } } });
  assert.equal(from(pressed(100), '2026-01-01T09:00:00Z').kg, 45);
  assert.equal(from(pressed(100), '2026-01-01T09:00:00Z').why, 'Start weight from your press, 1 rep short of failure');
  assert.equal(from(pressed(100), '2026-03-01T09:00:00Z').kg, 37.5, 'a number saved since then is the newer word');
  assert.equal(from(pressed(60)).kg, 27.5, 'and it is no use to start from what is not there any more');
  assert.equal(from({ ...pressed(100, 4), ...pressed(60, 5) }).kg, 45, 'one bad day takes nothing off');
  const own = { docs: { 's:c1-w1-d1': { t: '2026-02-01', x: { 'A1-1': { kg: 100, r: [6, 6, 6] } } } }, lifts: { bench: { e: 100 } } };
  assert.equal(targetFor(own, dayList(1, 1, 1)[0], 1, 1).kg, 80, 'a session does not move its own target');
});

/** Movements put beside the program's for one check, and Day 2 of cycle 1 made of those named, with what was done in week 1. */
function beside(moves, sets, fn) {
  Object.assign(MOVES, moves);
  movesChanged();
  const ids = Object.fromEntries(Object.keys(moves).map((mv, i) => [mv, `A2-${900 + i}`]));
  const list = Object.keys(moves).map((mv) => ({ id: ids[mv], n: '1', s: 3, lo: 8, hi: 12, t: '', mv, k: moves[mv].k, name: moves[mv].name, base: moves[mv].base }));
  const docs = {
    [editKey('A', 2, 1, 1)]: { list },
    's:c1-w1-d2': { t: '2026-02-02', x: Object.fromEntries(Object.entries(sets).map(([mv, [kgs, r]]) => [ids[mv], { kg: kgs[0], r, k: kgs.map((kg) => (kg === kgs[0] ? null : kg)) }])) },
  };
  applyEdits(docs);
  const ctx = { docs, lifts: { bench: { e: 100 } } };
  const x = (mv, more) => ({ ...dayList(2, 2, 1).find((y) => y.mv === mv), ...more });
  try {
    fn(ctx, x, (mv, more) => targetFor(ctx, x(mv, more), 2, 1));
  } finally {
    for (const mv of Object.keys(moves)) delete MOVES[mv];
    movesChanged();
    applyEdits({});
  }
}

check('the strength of a lift never trained is that of its nearest relative', () => {
  const bar = (name, tool, p, ratio, more) => move([p], [], { name, tool, k: 'bb', base: { lift: 'bench', ratio }, ...more });
  beside({
    asked: bar('Asked', 'barbell', 'chest', 0.9),
    near: bar('Near', 'barbell', 'triceps', 0.85),
    smith: bar('Smith', 'smith', 'chest', 0.9), // without the bar's own weight in the log it says too little
    joint: bar('One joint', 'barbell', 'triceps', 0.9, { iso: true }),
  }, { near: [[85], [6, 6, 6]], smith: [[50], [6, 6, 6]], joint: [[80], [12, 12, 12]] }, (ctx, x) => {
    const s = strength(ctx, 'asked');
    assert.deepEqual([Math.round(s.e), s.by.x.mv], [108, 'near']); // 85 kg × 6 is 102: 120 of the bench, and 90% of that
    assert.equal(strength(ctx, 'smith').by.x.mv, 'smith', 'its own log comes first');
  });
});

check('a movement with nothing to go by starts from the most like it that was trained', () => {
  const push = (name, tool, gear, more) => move(['triceps'], [], { name, tool, gear, k: 'mc', iso: true, ...more });
  beside({
    'v-pushdown': push('V-bar pushdown', 'machine', 'Pushdown machine, V-bar'),
    'one-pushdown': push('One-arm pushdown', 'machine', 'Pushdown machine', { each: 'each arm' }),
    'rope-pushdown': push('Rope pushdown', 'machine', 'Pushdown machine (a stack)'),
    'over-extension': push('Overhead extension', 'machine', 'Pushdown machine'),
    'bar-pushdown': push('Pushdown', 'cable', 'Cable, straight bar'),
    'sled-pushdown': push('V-bar pushdown on a sled', 'machine', 'Sled machine'),
    'two-pushdown': push('Two-cable pushdown', 'cable', 'Cables, high pulleys'),
    'light-kickback': push('Kickback', 'dumbbell', 'Light dumbbells', { k: 'ds' }),
    'heavy-kickback': push('Heavy kickback', 'dumbbell', 'Dumbbells', { k: 'db' }),
  }, {
    'one-pushdown': [[10], [10, 10, 10]], 'rope-pushdown': [[40], [10, 10, 10]], 'over-extension': [[20], [10, 10, 10]], 'bar-pushdown': [[60], [10, 10, 10]],
    'sled-pushdown': [[160], [10, 10, 10]], 'light-kickback': [[4], [10, 10, 10]],
  }, (ctx, x, start) => {
    // 40 kg × 10 is a max of 53.3. A tenth off, for 8 reps with 1 in hand: 36.9.
    const t = start('v-pushdown');
    assert.deepEqual([t.kg, t.r, t.why], [37.5, [8, 8, 8], 'A first guess from your rope pushdown, 1 rep short of failure']);
    assert.equal(start('two-pushdown').kg, null, 'the weight of one cable for both hands is not that of a cable in each');
    assert.equal(start('heavy-kickback').kg, null, 'nor that of a light raise the weight of a heavy lift');
  });
});

check('a machine is asked for the weights it has, learnt from the log', () => {
  const on = (name, tool, k = 'mc') => move(['lats'], [], { name, tool, k });
  beside({ a: on('High row', 'cable'), b: on('Low row', 'cable'), c: on('Straight-arm pull', 'cable'), stack: on('Stack', 'machine'), more: on('More', 'machine'), plates: on('Plates', 'machine'), light: { ...on('Raise', 'dumbbell', 'ds'), iso: true } },
    { a: [[11, 18, 25], [12, 12, 12]], b: [[32, 45], [9, 6]], c: [[59], [12, 12]], stack: [[50, 54], [12, 9]], more: [[41, 45], [12, 12]], plates: [[40, 45, 50], [9, 9, 9]], light: [[5, 7.5], [12, 12]] }, (ctx, x, start) => {
      const pins = (mv) => fit(ctx, x(mv)).pins;
      // 10, 25, 40 pounds and on; and 10, 20, 30, from four labels side by side.
      assert.deepEqual(pins('a').slice(0, 12), [5, 11, 18, 25, 32, 39, 45, 52, 59, 66, 73, 79], 'one stack for every cable, its gaps filled');
      assert.deepEqual(pins('stack').slice(3, 13), [18, 23, 27, 32, 36, 41, 45, 50, 54, 59]);
      assert.deepEqual([pins('plates'), fit(ctx, { ...x('a'), k: 'bb' }).pins], [undefined, undefined], 'plates go up as they always did');
      assert.deepEqual(pins('light').slice(0, 4), [2.5, 5, 7.5, 10]);
      const after = (mv, kg, r, more) => next(fit(ctx, x(mv, more)), { kg, r });
      // 32 kg to 39 is a fifth more: 12 reps are not enough for that, and 14 are, for 6 there.
      assert.deepEqual([after('a', 32, [12, 12, 12]).kg, after('a', 32, [12, 12, 12]).r], [32, [13, 13, 13]]);
      assert.match(after('a', 32, [12, 12, 12]).why, /^Every set hit 12, but the next weight, 39 kg, is 22% more: go on to 14 reps first$/);
      assert.deepEqual([after('a', 32, [16, 16, 16]).kg, after('a', 32, [16, 16, 16]).why], [39, 'Every set hit 12: go up to 39 kg, back to 8']);
      // Five past the top is as far as it goes. The step is taken then, for what the reps were worth there, and it is not taken back.
      assert.deepEqual([after('a', 18, [17, 17, 17]).kg, after('a', 18, [17, 17, 17]).r], [25, [4, 4, 4]]);
      assert.equal(after('a', 25, [5, 5, 4]).kg, 25);
      // A small weight that doubles is asked for more than one rep: the arm or the head that goes up with it weighs what it did.
      assert.deepEqual([after('light', 2.5, [25, 25, 25], { lo: 15, hi: 20 }).kg, after('light', 2.5, [25, 25, 25], { lo: 15, hi: 20 }).r], [5, [8, 8, 8]]);
      // Too heavy: down to a pin there is, for the reps that gives.
      assert.deepEqual([after('stack', 50, [5, 5, 4]).kg, after('stack', 50, [5, 5, 4]).r], [45, [8, 8, 8]]);
      assert.deepEqual([fromHere(ctx, fit(ctx, x('stack')), { kg: 50, r: [4, null, null] }), dropTo(fit(ctx, x('stack')), 41)], [45, 32]);
      // A stored day never keeps them.
      const made = changeDay(1, 2, 1, (list) => list.map((y) => fit(ctx, y)));
      assert.ok(made.every(([, doc]) => (doc.list ?? []).every((y) => !('pins' in y))));
    });
});

check('added weight and steps in another rep range', () => {
  const log = (x, extra = {}) => ({ lifts: {}, docs: { 's:c1-w5-d3': { t: '2026-01-02', x }, 's:c1-w5-d5': { x }, ...extra } });
  const dips = { 'A3-1': { kg: 10, r: [10, 10, 10] } };
  const dip = dayList(1, 3, 2)[0]; // 5–6 where it was 6–10
  assert.equal(targetFor(log(dips), dip, 2, 1).kg, 10, 'with no bodyweight on record, the same weight');
  // 80 + 10 for 10 is a max of 120; for 5 with 1 in hand 100, of which 80 is the body.
  assert.equal(targetFor(log(dips, { 'b:2026-01-01': { bw: 80 } }), dip, 2, 1).kg, 20);
  assert.equal(targetFor(log({ 'A5-1': { kg: 12.5, r: [20, 20, 20] } }), dayList(1, 5, 2)[0], 2, 1).kg, 12.5, 'more steps, the same dumbbells');
  // In another range, with nothing on the bar the last time: there is no max to work it out from.
  const press = dayList(7, 1, 2)[0];
  const bare = targetFor({ lifts: {}, docs: { 's:c1-w5-d1': { x: { 'A1-1': { kg: 0, r: [8, 8, 8] } } } } }, press, 2, 7);
  assert.deepEqual([bare.kg, bare.r], [0, [press.lo, press.lo, press.lo]]);
});

check('what can stand in for an exercise: what its guide names, then the closest, and nothing for other muscles', () => {
  const lift = (name, p, s, more) => move(p, s, { name, ...more });
  Object.assign(MOVES, {
    bench: lift('Barbell bench press', ['chest'], ['front-delt', 'triceps'], { alt: ['cable fly'] }),
    cables: lift('Cable fly', ['chest'], [], { iso: true }),
    pec: lift('Pec deck fly', ['chest'], [], { iso: true }),
    machine: lift('Machine press', ['chest'], ['front-delt', 'triceps']),
    pushup: lift('Push-up', ['chest'], ['front-delt', 'triceps', 'abs']),
    close: lift('Close-grip press', ['triceps', 'chest'], ['front-delt']),
    pushdown: lift('Pushdown', ['triceps', 'chest'], [], { iso: true }),
    curls: lift('Curl', ['biceps'], []),
    brace: lift('Brace', [], ['deep-core', 'abs']),
    crunch: lift('Crunch', ['abs'], []),
  });
  const first = (mv, n) => swapsFor(mv).filter((k) => !['press', 'fly', 'dip'].includes(k)).slice(0, n);
  // The named one first; then the same muscles and "press" in the name, the same muscles, the chest alone, and the triceps lifts last.
  assert.deepEqual(first('bench'), ['cables', 'machine', 'pushup', 'pec', 'close', 'pushdown']);
  // The other way round, the triceps lift that needs the chest, but no fly.
  assert.ok(swapsFor('close').includes('bench') && !swapsFor('close').includes('pec'));
  assert.ok(!swapsFor('bench').some((k) => ['bench', 'curls', 'row', 'walk'].includes(k)));
  assert.deepEqual(swapsFor('curls'), []);
  assert.ok(!swapsFor('brace').includes('brace'), 'a hold with only helpers has some of its own');
});

/* ---- the real program, where this machine has it ---- */

const PRIVATE = path.resolve(import.meta.dirname, '../private/arete/program.json');
const DIST = path.resolve(import.meta.dirname, '../dist');
if (existsSync(PRIVATE)) {
  const real = JSON.parse(readFileSync(PRIVATE, 'utf8'));
  loadProgram(real);

  check('the program: every exercise has a movement with a form guide and something to show', () => {
    for (const x of Object.values(EX)) {
      const m = MOVES[x.mv];
      assert.ok(m, `${x.id}: no movement "${x.mv}"`);
      assert.ok(m.setup && (m.cues ?? m.steps).length >= 3 && m.avoid.length >= 2, `${x.mv}: incomplete form guide`);
      if (real.cycles) assert.ok(m.aim && m.feel && m.hold?.use && altsOf(x.mv).length >= 3, `${x.mv}: no emphasis, feel, grip or alternatives`);
      assert.ok(m.use?.length || m.demo?.p, `${x.mv}: no pictures and no figure`);
      assert.ok(KINDS[x.k], `${x.id}: kind "${x.k}"`);
    }
  });

  if (real.drills) {
    check('the program: enough to choose from for every exercise, and a warm-up and stretches on every day', () => {
      for (const { mv, id } of Object.values(EX)) assert.ok(swapsFor(mv).length >= 5, `${id}: only ${swapsFor(mv).length} for ${mv}`);
      for (const [mv, m] of Object.entries(MOVES)) {
        assert.ok(TOOLS.some(([t]) => t === m.tool), `${mv}: done with "${m.tool}"`);
        assert.ok(m.setup && m.cues.length >= 3 && m.avoid.length >= 2 && m.aim && m.feel && (m.use?.length || m.demo), `${mv}: incomplete guide`);
      }
      for (const day of real.days) {
        for (const part of ['warm', 'cool']) {
          assert.ok(day[part].min > 0 && day[part].steps.length >= 3, `${day.name}: ${part}`);
          for (const s of day[part].steps) assert.ok(s.dose && real.drills[s.d]?.how && real.drills[s.d].use?.length, `${day.name}: ${s.d}`);
        }
      }
    });
  }

  check('the program: an id is one movement, on its own day of its own version', () => {
    const is = {};
    for (const c of CYCLES) {
      for (const v of ['A', 'B']) {
        c[v].days.forEach((list, i) => {
          for (const x of list) {
            assert.ok(x.id.startsWith(`${v}${i + 1}-`), `${x.id} sits on ${v}${i + 1}`);
            assert.equal((is[x.id] ??= x.mv), x.mv, `${x.id} is two movements`);
          }
          assert.equal(new Set(list.map((x) => x.id)).size, list.length, `cycle ${c.name}, ${v}${i + 1}: an id is there twice`);
        });
      }
    }
  });

  if (real.cycles) {
    check('the program: no two blocks have nearly the same day, and each trains the whole body twice over', () => {
      const blocks = CYCLES.flatMap((c, i) => ['A', 'B'].map((v) => ({ at: `${i + 1}${v}`, days: c[v].days.map((l) => new Set(l.map((x) => x.mv))) })));
      // What all of them have on a day says nothing about two of them being alike.
      const own = (block, d) => [...block.days[d]].filter((mv) => !blocks.every((x) => x.days[d].has(mv)));
      blocks.forEach((p, i) => blocks.slice(0, i).forEach((q) => p.days.forEach((_, d) => {
        const [a, b] = [own(p, d), own(q, d)];
        const share = a.filter((mv) => b.includes(mv)).length / Math.min(a.length, b.length);
        assert.ok(share <= 0.75, `day ${d + 1} of ${q.at} and ${p.at} share ${Math.round(share * 100)}%`);
      })));
      for (const c of CYCLES) {
        for (const h of [c.A, c.B]) {
          const mvs = h.days.flat().map((x) => x.mv);
          assert.equal(new Set(mvs).size, mvs.length, `cycle ${c.name}: a movement twice in a week`);
          for (const g of ['chest', 'back', 'side-delt', 'rear-delt', 'biceps', 'triceps', 'quads', 'hamstrings', 'hips', 'calves', 'abs']) {
            assert.ok(mvs.some((mv) => groupsOf(mv).includes(g)), `cycle ${c.name}: nothing for ${g}`);
          }
        }
      }
    });
  }

  if (existsSync(DIST)) {
    check('the built site carries none of the program', () => {
      // Sentences of it, cut where HTML or JS might escape a character.
      const text = [
        real.lede, real.manual, ...real.days.map((d) => d.note), ...Object.values(real.phases).map((p) => p.how), ...(real.cycles ?? []).map((c) => c.goal),
        ...Object.values(real.drills ?? {}).flatMap((x) => [x.aim, x.how]), ...real.days.flatMap((d) => [d.warm?.note, d.cool?.note]),
        ...Object.values(real.moves).flatMap((m) => [m.setup, m.aim, m.feel, m.also, ...(m.cues ?? []).map(([, how]) => how), ...m.avoid]),
      ].filter(Boolean);
      const needles = [...new Set(text.flatMap((t) => t.split(/<[^>]*>|["'\n<>&\\]/)).map((t) => t.trim()).filter((t) => t.length >= 30))];
      assert.ok(needles.length > 50, `only ${needles.length} sentences to look for`);
      const any = new RegExp(needles.map(RegExp.escape).join('|')); // one pass a file: ten times as fast as looking for each
      assert.ok(needles.every((t) => any.test(`x\\n${t}y`)));
      const files = readdirSync(DIST, { recursive: true }).filter((f) => /\.(html|js|mjs|json|xml|txt|css)$/.test(f));
      for (const f of files) {
        const body = readFileSync(path.join(DIST, f), 'utf8').replace(/\\u([0-9a-f]{4})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)));
        const [hit] = body.match(any) ?? [];
        assert.ok(!hit, `dist/${f} holds program text: "${hit?.slice(0, 40)}…"`);
      }
    });
  } else console.log('dist/ is not built: the site was not searched for program text.');
} else console.log('private/arete/program.json is not on this machine: the real program and dist/ were not checked.');

console.log(`${passed} Arete checks passed${process.exitCode ? ', some failed' : ''}.`);
