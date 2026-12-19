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
import { EX, VERSIONS, KINDS, sessionKey, loadProgram, applyEdits, dayList, editKey } from '../src/lib/arete/program.ts';
import { MOVES, groupsOf } from '../src/lib/arete/moves.ts';
import {
  plan, targetFor, tgtText, volume, plannedVolume, recoveryFlag, nextUp, history, metricOf, e1rm, bestBefore, sessionSets, daysDone, logged, cell,
  logText, tonnage, afterSets, dropTo, warmUp, weekOrder, weekWords,
} from '../src/lib/arete/engine.ts';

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

/* ---- a made-up program, with only what the rules read ---- */

const move = (p, s = []) => ({ name: 'Test movement', gear: 'Test', p, s, setup: 'Set up.', steps: ['Brace.', 'Lift.', 'Lower.'], avoid: ['Rushing.', 'Bouncing.'] });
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
      vol: [],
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
      vol: [],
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
    'press-a': move(['chest', 'front-delt'], ['triceps']),
    'press-b': move(['chest'], ['triceps']),
    curl: move(['biceps']),
    'hinge-a': move(['lower-back', 'glutes', 'hamstrings'], ['traps']),
    'pull-up': move(['lats'], ['biceps']),
    overhead: move(['front-delt'], ['side-delt', 'triceps']),
    'leg-curl': move(['hamstrings']),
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

check('start weights: the estimated max over the bottom of the range, 2 reps in hand, rounded down', () => {
  // 80% of a 100 kg bench = 80, for 6 reps at 1 RIR → 80 / (1 + 8/30) = 63.2 → 62.5
  assert.equal(targetFor(ctxOf({}), EX['A1-1'], 1, 1).kg, 62.5);
  // Deadlift at 2 RIR: 200 / (1 + 7/30) = 162.2 → 160
  assert.equal(targetFor(ctxOf({}), EX['A2-1'], 1, 1).kg, 160);
  // A light hinge at 3 RIR, 10 reps: 140 / (1 + 14/30) = 95.45 → 95
  assert.equal(targetFor(ctxOf({}), EX['B4-6'], 1, 7).kg, 95);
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

check('a set under the bottom of the range holds the weight there', () => {
  const ctx = ctxOf({ 'A3-1': { 2: [65, [7, 6, 5]] } });
  const t = targetFor(ctx, EX['A3-1'], 1, 3);
  assert.deepEqual([t.kg, t.r], [65, [6, 6, 6]]);
});

check('weeks not logged are projected from the target before them', () => {
  const p = plan(ctxOf({}), EX['A1-1'], 1, 1);
  assert.deepEqual(p.map((t) => t.r[0]), [6, 7, 8, 9, 10, 6]);
  assert.deepEqual(p.map((t) => t.kg), [62.5, 62.5, 62.5, 62.5, 62.5, 62.5]);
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

check('a set at its own weight: a lighter one sets no target, a heavier one counts', () => {
  const after = (id, e) => targetFor(ctxOf({ [id]: { 2: e } }), EX[id], 1, 3);
  // Pull-ups that end on bodyweight: the two sets with weight on reached 10, so add weight.
  const pull = after('A2-2', { kg: 10, r: [10, 10, 7], k: [null, null, 0] });
  assert.deepEqual([pull.kg, pull.r], [12.5, [6, 6, 6]]);
  assert.match(pull.why, /^Every full-weight set hit 10: add 2.5 kg/);
  // Its reps are not asked for again at the full weight either.
  assert.deepEqual(after('A2-2', { kg: 10, r: [8, 7, 15], k: [null, null, 0] }).r, [9, 8, 6]);
  // Two sets of three lighter: the weight was not held, so it stays.
  const two = after('A3-1', { kg: 60, r: [8, 8, 8], k: [null, 55, 55] });
  assert.deepEqual([two.kg, two.r], [60, [8, 6, 6]]);
  assert.match(two.why, /^Every set at this weight/);
  assert.equal(after('A3-1', { kg: 60, r: [8, 8, 8], k: [55, 55, 55] }).kg, 60, 'no set at the weight');
  assert.equal(after('A3-1', { kg: 60, r: [8, 8, 8], k: [null, 62.5, 65] }).kg, 62.5);
  // The weight left blank is the one asked for, and lighter is lighter than that.
  const blank = ctxOf({ 'A3-1': { 2: [60, [8, 8, 7]], 3: { kg: null, r: [8, 8, 8], k: [null, 50, 50] } } });
  assert.equal(targetFor(blank, EX['A3-1'], 1, 4).kg, 60);
  // And it starts the next cycle the same way.
  const next = ctxOf({ 'A2-2': { 5: { kg: 10, r: [10, 10, 4], k: [null, null, 0] } } });
  assert.equal(targetFor(next, EX['A2-2'], 2, 1).kg, 12.5);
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
  assert.deepEqual(said(press, { kg: 60, r: [8, 8, 8], dr: [{ kg: null, r: 7 }] }), ['60 kg × 8 · 8 · 8, rest-pause + 7', '60 × 8/8/8, +7']);
  assert.deepEqual(said(press, { kg: 60, r: [8, null, 6], k: [null, null, 55] }), ['60 kg × 8, 55 kg × 6', '60 × 8/–, 55 × 6']);
  assert.equal(logged({ kg: null, r: [null, null, null], k: [null, null, 50] }), false, 'a weight set out for a set is no work yet');
  assert.equal(logged({ kg: null, r: [null, null, null], dr: [{ kg: 30, r: 9 }] }), true);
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
  assert.equal(warmUp(EX['A1-1'], 60), '30 kg × 8, then 45 kg × 4');
});

check('a rest day can follow any training day, two of them in a row', () => {
  assert.deepEqual(weekOrder([1, 4]), [1, 0, 2, 3, 4, 0, 5]);
  assert.deepEqual(weekOrder([2, 2]), [1, 2, 0, 0, 3, 4, 5]);
  assert.equal(weekWords(weekOrder([1, 4])), 'Train 1 day, rest 1 day, train 3 days, rest 1 day, train 1 day');
  assert.equal(weekWords(weekOrder([5, 5])), 'Train 5 days, rest 2 days');
});

check("the owner's change to a day holds from its week on, and the sessions before keep theirs", () => {
  const fly = { id: 'A1-5', n: '5', name: 'Fly', s: 4, lo: 12, hi: 15, k: 'mc', t: '', mv: 'press-b' };
  const docs = { [editKey('A', 1, 1, 3)]: { list: [EX['A1-1'], fly] }, [editKey('A', 1, 2, 2)]: { list: null } };
  applyEdits(docs);
  assert.equal(dayList(2, 1, 1).length, 4, 'week 2 is before the change');
  assert.deepEqual(dayList(3, 1, 1).map((x) => x.id), ['A1-1', 'A1-5']);
  assert.deepEqual(dayList(1, 1, 2).map((x) => x.id), ['A1-1', 'A1-5'], 'and it carries into the next cycle');
  assert.equal(dayList(2, 1, 2).length, 4, 'until the program is put back');
  assert.equal(dayList(1, 1, Infinity).length, 4);
  assert.equal(dayList(7, 1, 1).length, 1, 'Version B is its own');
  assert.equal(EX['A1-5'].day, 1);
  // A1-2 logged in week 2 stays in its history; in week 3 the day no longer has it.
  const ctx = ctxOf({ 'A1-2': { 2: [30, [10, 10, 10]], 3: [30, [12, 12, 12]] } }, 1, docs);
  assert.deepEqual(history(ctx, 'press-b').map((p) => p.w), [2]);
  assert.equal(plannedVolume(3, 1).chest, 3 + 4);
  applyEdits({});
  assert.equal(dayList(3, 1, 1).length, 4);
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
      assert.ok(m.setup && m.steps.length >= 3 && m.avoid.length >= 2, `${x.mv}: incomplete form guide`);
      assert.ok(m.use?.length || m.demo?.p, `${x.mv}: no pictures and no figure`);
      assert.ok(KINDS[x.k], `${x.id}: kind "${x.k}"`);
    }
  });

  check('the program: ids are unique and filed under their own day', () => {
    let n = 0;
    for (const v of ['A', 'B']) {
      VERSIONS[v].days.forEach((list, i) => {
        for (const x of list) assert.equal(x.day, i + 1, `${x.id} sits on day ${i + 1}`);
        n += list.length;
      });
    }
    assert.equal(Object.keys(EX).length, n, 'an id is used twice');
  });

  check("the program: each day's sets add up to the volume it states", () => {
    const word = { trap: 'traps', shoulder: 'shoulders', quad: 'quads', hamstring: 'hamstrings', hip: 'hips', sumo: 'hips', calf: 'calves', ab: 'abs' };
    for (const v of ['A', 'B']) {
      VERSIONS[v].days.forEach((list, i) => {
        const got = {};
        for (const x of list) {
          const gs = groupsOf(x.mv);
          for (const g of gs) got[g] = (got[g] ?? 0) + x.s;
          if (gs.some((g) => g.endsWith('-delt'))) got.shoulders = (got.shoulders ?? 0) + x.s;
        }
        const said = [...VERSIONS[v].vol[i].matchAll(/(\d+) ([a-z-]+)/g)];
        assert.ok(said.length, `Version ${v} day ${i + 1}: no volume stated`);
        for (const [, n, w] of said) assert.equal(got[word[w] ?? w], +n, `Version ${v} day ${i + 1}: ${w}`);
      });
    }
  });

  if (existsSync(DIST)) {
    check('the built site carries none of the program', () => {
      // Sentences of it, cut where HTML or JS might escape a character.
      const text = [real.lede, real.manual, ...real.days.map((d) => d.note), ...Object.values(real.phases).map((p) => p.how), ...Object.values(real.moves).map((m) => m.setup)];
      const needles = [...new Set(text.flatMap((t) => t.split(/<[^>]*>|["'\n<>&\\]/)).map((t) => t.trim()).filter((t) => t.length >= 30))];
      assert.ok(needles.length > 50, `only ${needles.length} sentences to look for`);
      const files = readdirSync(DIST, { recursive: true }).filter((f) => /\.(html|js|mjs|json|xml|txt|css)$/.test(f));
      for (const f of files) {
        const body = readFileSync(path.join(DIST, f), 'utf8').replace(/\\u([0-9a-f]{4})/gi, (_, x) => String.fromCharCode(parseInt(x, 16)));
        const hit = needles.find((t) => body.includes(t));
        assert.ok(!hit, `dist/${f} holds program text: "${hit?.slice(0, 40)}…"`);
      }
    });
  } else console.log('dist/ is not built: the site was not searched for program text.');
} else console.log('private/arete/program.json is not on this machine: the real program and dist/ were not checked.');

console.log(`${passed} Arete checks passed${process.exitCode ? ', some failed' : ''}.`);
