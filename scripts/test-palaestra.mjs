/**
 * The training page's targets, checked against the program's own rules.
 *
 * The lifts here are made up: the owner's real numbers live behind Cloudflare
 * Access and never in this public repository.
 *
 *   node scripts/test-palaestra.mjs
 */
import assert from 'node:assert/strict';
import { EX, VERSIONS, KINDS, sessionKey } from '../src/lib/palaestra/program.ts';
import { MOVES, groupsOf } from '../src/lib/palaestra/moves.ts';
import {
  plan, targetFor, tgtText, volume, plannedVolume, recoveryFlag, nextUp, history, e1rm, bestBefore,
} from '../src/lib/palaestra/engine.ts';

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

const LIFTS = { bench: { e: 100 }, squat: { e: 150 }, deadlift: { e: 200 }, dbpress: { e: 40 }, curl: { e: 50 } };
/** A log: { 'A3-1': { 1: [60, [8, 7, 6]], ... } } for cycle 1, or with `c` for another cycle. */
function ctxOf(entries, c = 1, extra = {}) {
  const docs = { ...extra };
  for (const [id, weeks] of Object.entries(entries)) {
    const x = EX[id];
    for (const [w, [kg, r]] of Object.entries(weeks)) {
      const key = sessionKey(c, +w, x.day);
      docs[key] ??= { x: {} };
      docs[key].x[id] = { kg, r };
    }
  }
  return { docs, lifts: LIFTS };
}

check('every exercise points at a movement with a form guide and a demonstration', () => {
  for (const x of Object.values(EX)) {
    const m = MOVES[x.mv];
    assert.ok(m, `${x.id} ${x.name}: no movement "${x.mv}"`);
    assert.ok(m.demo?.p && m.setup && m.steps.length >= 3 && m.avoid.length >= 2, `${x.mv}: incomplete`);
  }
});

check('ids are unique and filed under their own day', () => {
  for (const v of ['A', 'B']) {
    VERSIONS[v].days.forEach((list, i) => {
      for (const x of list) assert.equal(x.day, i + 1, `${x.id} sits on day ${i + 1}`);
    });
  }
  assert.equal(Object.keys(EX).length, 95);
});

check('start weights: the estimated max over the bottom of the range, 2 reps in hand, rounded down', () => {
  // Incline Smith press: 80% of a 100 kg bench = 80, for 6 reps at 1 RIR → 80 / (1 + 8/30) = 63.2 → 62.5
  assert.equal(targetFor(ctxOf({}), EX['A1-1'], 1, 1).kg, 62.5);
  // Deadlift at 2 RIR: 200 / (1 + 7/30) = 162.2 → 160
  assert.equal(targetFor(ctxOf({}), EX['A2-1'], 1, 1).kg, 160);
  // Light Romanian deadlift at 3 RIR, 10 reps: 140 / (1 + 14/30) = 95.45 → 95
  assert.equal(targetFor(ctxOf({}), EX['B4-6'], 1, 7).kg, 95);
  // Machines have no number to start from.
  assert.equal(targetFor(ctxOf({}), EX['A1-3'], 1, 1).kg, null);
});

check("the program's example: 8·7·6, then 8·8·7, then 8·8·8, then add 2.5 kg", () => {
  const x = EX['A3-1']; // military press, 3 × 6–8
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

check('the muscle map counts sets the way the program does, day by day', () => {
  const count = (v, d) => {
    const out = {};
    for (const x of VERSIONS[v].days[d - 1]) {
      const gs = groupsOf(x.mv);
      for (const g of gs) out[g] = (out[g] ?? 0) + x.s;
      if (gs.some((g) => g.endsWith('-delt'))) out.shoulders = (out.shoulders ?? 0) + x.s;
    }
    return out;
  };
  const expect = {
    A: [
      { chest: 16, biceps: 9 }, { back: 15, traps: 6 }, { shoulders: 16, triceps: 12 },
      { quads: 9, hamstrings: 7, hips: 6, calves: 7 }, { biceps: 8, triceps: 4, 'side-delt': 4, calves: 3, abs: 6 },
    ],
    B: [
      { chest: 16, biceps: 9 }, { back: 15, traps: 6 }, { shoulders: 15, triceps: 10 },
      { quads: 12, hamstrings: 7, calves: 7, hips: 3 }, { triceps: 8, biceps: 5, 'side-delt': 4, calves: 3, abs: 6 },
    ],
  };
  for (const v of ['A', 'B']) {
    expect[v].forEach((want, i) => {
      const got = count(v, i + 1);
      for (const [g, n] of Object.entries(want)) assert.equal(got[g], n, `Version ${v} day ${i + 1}: ${g}`);
    });
  }
});

check('weekly volume: logged sets per group against the plan', () => {
  const ctx = ctxOf({ 'A1-1': { 2: [60, [8, 8, null]] }, 'A1-2': { 2: [30, [10, 10, 9]] } });
  assert.equal(volume(ctx, 1, 2).chest, 5);
  assert.equal(plannedVolume(2).chest, 16);
  assert.equal(plannedVolume(6).chest, 10); // deload: 2+2+2+2+1+1, each rounded up
});

check('progress: estimated max per session, and the best before a session', () => {
  const ctx = ctxOf({ 'A3-1': { 1: [60, [8, 7, 6]], 2: [60, [8, 8, 7]] } });
  const h = history(ctx, 'military-press');
  assert.equal(h.length, 2);
  assert.equal(h[0].m, Math.round(e1rm(60, 8) * 10) / 10);
  assert.equal(bestBefore(ctx, 'military-press', 1, 3, 3), 76);
  assert.equal(bestBefore(ctx, 'military-press', 1, 1, 3), null);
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

check('kinds the program uses are all defined', () => {
  for (const x of Object.values(EX)) assert.ok(KINDS[x.k], x.id);
});

console.log(`${passed} Palaestra checks passed${process.exitCode ? ', some failed' : ''}.`);
