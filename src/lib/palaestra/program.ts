/**
 * The training program behind /artifacts/private/palaestra: twelve weeks, five
 * days, two versions of every day. Version A runs in weeks 1–6, Version B in
 * weeks 7–12, and each version is one intro week, four beast-mode weeks and a
 * deload.
 *
 * Copied, exercise for exercise, from the owner's program document and the
 * training log built from it. Nothing personal lives here: the starting lifts
 * that set the first week's weights, and everything logged, are stored behind
 * Cloudflare Access (edge/palaestra.js), because this file is public on GitHub.
 *
 * An exercise's `id` is what its log is filed under. Never renumber one.
 */

/**
 * How a lift progresses. `inc` is the weight added when every set reaches the
 * top of the range, `rnd` the plate step a start weight is rounded down to,
 * `rir` the reps left in reserve unless the exercise says otherwise.
 */
export type Kind = 'bb' | 'bl' | 'dl' | 'db' | 'ds' | 'mc' | 'm5' | 'bw' | 'bx' | 'sec' | 'st';
export interface KindSpec {
  inc: number;
  rnd: number;
  rir: number;
  /** Bodyweight: reps only. */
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
  bw: { inc: 0, rnd: 0, rir: 0, bw: true },
  bx: { inc: 2.5, rnd: 2.5, rir: 1 }, // weighted pull-ups: added weight
  sec: { inc: 0, rnd: 0, rir: 0, sec: true },
  st: { inc: 2.5, rnd: 2.5, rir: 0 }, // walking lunges, counted in steps
};

/** The lifts whose numbers set the intro weeks' start weights. */
export type LiftKey = 'bench' | 'squat' | 'deadlift' | 'row' | 'dbpress' | 'curl' | 'pulldown';
export const LIFTS: readonly { key: LiftKey; name: string; per?: string }[] = [
  { key: 'bench', name: 'Bench press' },
  { key: 'squat', name: 'Squat' },
  { key: 'deadlift', name: 'Deadlift' },
  { key: 'row', name: 'Wide-grip barbell row' },
  { key: 'dbpress', name: 'Flat dumbbell press', per: 'a dumbbell' },
  { key: 'curl', name: 'Barbell curl' },
  { key: 'pulldown', name: 'Lat pulldown' },
];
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
  v: 'A' | 'B';
  day: number;
}

type Opts = Partial<Pick<Exercise, 'w' | 'rir' | 'base' | 'hint' | 'ref' | 'each'>>;
const E = (
  id: string, n: string, name: string, s: number, lo: number | null, hi: number | null,
  k: Kind, t: string, mv: string, o: Opts = {},
): Exercise => ({ id, n, name, s, lo, hi, k, t, mv, ...o, v: id[0] as 'A' | 'B', day: Number(id[1]) });

const PER_DB = 'Weight is per dumbbell.';

export const DAYS = [
  {
    name: 'Chest + Biceps',
    note: 'If your Day 2 pulling starts to suffer, stop the curls 1 rep short of failure.',
  },
  {
    name: 'Back + Traps',
    note: 'Rear delts are trained on Day 3, so they are left out here.',
  },
  {
    name: 'Shoulders + Triceps',
    note: 'Side delts come right after the press because they are your top priority. There are no front raises, since your pressing already covers the front delts.',
  },
  {
    name: 'Legs + Calves',
    note: 'Romanian deadlifts stay at 2 RIR because you deadlifted on Day 2.',
    end: 'Machine supersets: go back to back only if the two machines are close together. If not, do straight sets with 60 seconds of rest.',
  },
  {
    name: 'Arms + Abs + Cardio',
    note: 'Arm work plus a second weekly session for side delts and calves.',
    end: 'Finish with 20–30 minutes of incline walking you can still talk through, then 10 minutes of posing: front double biceps, side chest, back double biceps, abs and thigh.',
  },
] as const;

export const VERSIONS = {
  A: {
    focus: ['Full chest, lower-chest focus', 'Thickness', 'Heavy press, free-weight delts', 'Squat-led, quads first', 'Biceps focus'],
    vol: ['16 chest sets, 9 biceps sets', '15 back sets, 6 trap sets', '16 shoulder sets, 12 triceps sets', '9 quad, 7 hamstring, 6 hip and 7 calf sets', '8 biceps, 4 triceps, 4 side-delt, 3 calf and 6 ab sets'],
    days: [
      [
        E('A1-1', '1', 'Incline Smith machine press', 3, 6, 10, 'bb', '1 RIR; last set: rest-pause', 'smith-incline-press', { w: '2 warm-up', base: { lift: 'bench', ratio: 0.8 }, hint: "Smith bars differ in weight: count what your gym's bar weighs." }),
        E('A1-2', '2', 'Flat dumbbell press', 3, 8, 12, 'db', '1 RIR, deep stretch', 'db-flat-press', { rir: 1, base: { lift: 'dbpress', ratio: 1 }, hint: PER_DB }),
        E('A1-3', '3A', 'Decline machine press', 3, 8, 12, 'mc', 'To failure', 'decline-machine-press'),
        E('A1-4', '3B', 'High-to-low cable fly', 3, 12, 15, 'mc', 'Last set: drop set', 'cable-fly-high'),
        E('A1-5', '4A', 'Pec deck fly', 2, 12, 15, 'mc', 'Last set: double drop', 'pec-deck'),
        E('A1-6', '4B', 'Push-ups', 2, null, null, 'bw', 'Finisher, to failure', 'push-up'),
        E('A1-7', '5', 'Barbell curl', 3, 6, 10, 'bb', '1 RIR, no swinging', 'barbell-curl', { base: { lift: 'curl', ratio: 1 } }),
        E('A1-8', '6A', 'Single-arm dumbbell preacher curl', 2, 10, 12, 'db', 'To failure, slow lowering', 'db-preacher-curl', { each: 'each arm' }),
        E('A1-9', '6B', 'Cross-body hammer curl', 2, 10, 12, 'db', 'To failure, no swinging', 'cross-hammer-curl'),
        E('A1-10', '7', 'Incline dumbbell curl', 2, 10, 12, 'db', 'Last set: lengthened partials', 'incline-db-curl'),
      ],
      [
        E('A2-1', '1', 'Conventional deadlift', 2, 4, 6, 'dl', '2 RIR, never to failure', 'deadlift', { w: '3–4 ramp-up', base: { lift: 'deadlift', ratio: 1 } }),
        E('A2-2', '2', 'Weighted pull-ups', 3, 6, 10, 'bx', '1 RIR; last set: drop the weight, go to failure', 'weighted-pull-up', { hint: 'Log the added weight: 0 means bodyweight.' }),
        E('A2-3', '3', 'Unsupported T-bar row', 3, 8, 12, 'bb', '1 RIR, flat back', 'tbar-row', { ref: 'row' }),
        E('A2-4', '4', 'Single-arm dumbbell row', 3, 10, 12, 'db', 'Elbow to hip; last set: rest-pause', 'db-row', { rir: 1, each: 'each arm' }),
        E('A2-5', '5A', 'Wide-grip machine row', 2, 10, 12, 'mc', 'To failure', 'machine-row'),
        E('A2-6', '5B', 'Lat pullover machine', 2, 12, 15, 'mc', 'Last set: drop set', 'pullover-machine'),
        E('A2-7', '6A', 'Heavy barbell shrugs', 3, 10, 12, 'bb', '2-second squeeze; last set: drop set', 'barbell-shrug'),
        E('A2-8', '6B', 'Incline Y-raise', 3, 12, 15, 'ds', 'Light, strict, to failure', 'incline-y-raise'),
      ],
      [
        E('A3-1', '1', 'Barbell military press', 3, 6, 8, 'bb', '1 RIR', 'military-press', { w: '2 warm-up', base: { lift: 'bench', ratio: 0.62 } }),
        E('A3-2', '2', 'Dumbbell lateral raise', 3, 10, 15, 'ds', 'Last set: run the rack', 'db-lateral-raise'),
        E('A3-3', '3', 'Bent-over dumbbell rear-delt fly', 2, 12, 15, 'ds', 'Last set: drop set', 'rear-delt-fly'),
        E('A3-4', '4A', 'Reverse pec deck', 2, 15, 20, 'mc', 'To failure', 'reverse-pec-deck'),
        E('A3-5', '4B', 'Rope rear-delt pull (to the face)', 2, 15, 15, 'mc', 'Elbows high, to failure', 'face-pull'),
        E('A3-6', '5A', 'Single-arm cable lateral raise', 2, 12, 15, 'mc', 'Finisher; last set: lengthened partials', 'cable-lateral-raise', { each: 'each arm' }),
        E('A3-7', '5B', 'Lu raise', 2, 10, 15, 'ds', 'Light weight, to failure', 'lu-raise'),
        E('A3-8', '6', 'Close-grip bench press', 3, 6, 10, 'bb', '1 RIR', 'close-grip-bench', { base: { lift: 'bench', ratio: 0.88 } }),
        E('A3-9', '7', 'Seated EZ-bar overhead extension', 3, 8, 12, 'bb', 'Last set: lengthened partials', 'ez-overhead-extension', { rir: 0 }),
        E('A3-10', '8', 'Straight-bar pushdown', 2, 10, 15, 'mc', 'Last set: drop set', 'straight-bar-pushdown'),
        E('A3-11', '9A', 'Single-arm cable kickback', 2, 12, 15, 'mc', 'To failure', 'cable-kickback', { each: 'each arm' }),
        E('A3-12', '9B', 'Close push-ups', 2, null, null, 'bw', 'Finisher, to failure', 'close-push-up'),
      ],
      [
        E('A4-1', '1', 'Barbell back squat', 3, 6, 8, 'bl', '1 RIR, use the safety bars', 'back-squat', { w: '2 warm-up', base: { lift: 'squat', ratio: 1 } }),
        E('A4-2', '2', 'Hack squat', 3, 8, 12, 'm5', 'Last set: drop set (strip plates)', 'hack-squat'),
        E('A4-3', '3', 'Romanian deadlift', 3, 8, 10, 'dl', '2 RIR', 'rdl', { w: '1 ramp-up', base: { lift: 'deadlift', ratio: 0.7 } }),
        E('A4-4', '4A', 'Leg extension', 3, 12, 15, 'mc', 'Last set: double drop', 'leg-extension'),
        E('A4-5', '4B', 'Hip adduction machine', 3, 12, 15, 'mc', 'To failure, 1-second squeeze', 'hip-adduction'),
        E('A4-6', '5A', 'Lying leg curl', 4, 10, 12, 'mc', 'Last set: drop set', 'lying-leg-curl'),
        E('A4-7', '5B', 'Hip abduction machine', 3, 15, 20, 'mc', 'Last set: partials to failure', 'hip-abduction'),
        E('A4-8', '6A', 'Standing calf raise', 4, 10, 15, 'm5', '2-second pause; last set: drop set', 'standing-calf-raise'),
        E('A4-9', '6B', 'Seated calf raise', 3, 15, 20, 'mc', 'Last set: rest-pause', 'seated-calf-raise'),
      ],
      [
        E('A5-1', '1A', 'EZ-bar preacher curl', 3, 8, 12, 'bb', 'Last set: drop set', 'ez-preacher-curl', { w: '2 warm-up', rir: 0, base: { lift: 'curl', ratio: 0.75 } }),
        E('A5-2', '1B', 'Reverse-grip pushdown', 2, 12, 15, 'mc', 'To failure', 'reverse-grip-pushdown'),
        E('A5-3', '2A', 'Hammer curl', 3, 10, 12, 'db', 'To failure', 'hammer-curl'),
        E('A5-4', '2B', 'Overhead rope extension', 2, 12, 15, 'mc', 'Last set: lengthened partials', 'overhead-rope-extension'),
        E('A5-5', '3', 'Cable curl 21s', 2, 21, 21, 'mc', '7 bottom, 7 top, 7 full reps', 'cable-curl-21s'),
        E('A5-6', '4', 'Machine lateral raise', 4, 15, 20, 'mc', 'Last set: partials to failure', 'machine-lateral-raise'),
        E('A5-7', '5', 'Leg press calf raise', 3, 15, 20, 'm5', '2-second pause at the bottom', 'leg-press-calf-raise'),
        E('A5-8', '6A', 'Hanging leg raise', 3, 12, 15, 'bw', 'No swinging, to failure', 'hanging-leg-raise'),
        E('A5-9', '6B', 'Cable crunch', 3, 12, 15, 'mc', 'To failure', 'cable-crunch'),
        E('A5-10', '7', 'Stomach vacuum', 3, 20, 30, 'sec', 'Full exhale, pull the belly in', 'stomach-vacuum'),
      ],
    ],
  },
  B: {
    focus: ['Upper-chest specialization', 'Width', 'Stretch, cables and machines', 'Leg extension first', 'Triceps focus'],
    vol: ['16 chest sets, 9 biceps sets', '15 back sets, 6 trap sets', '15 shoulder sets, 10 triceps sets', '12 quad, 7 hamstring, 7 calf and 3 sumo deadlift sets', '8 triceps, 5 biceps, 4 side-delt, 3 calf and 6 ab sets'],
    days: [
      [
        E('B1-1', '1', 'Incline barbell press', 3, 6, 8, 'bb', '1 RIR', 'incline-barbell-press', { w: '2 warm-up', base: { lift: 'bench', ratio: 0.8 } }),
        E('B1-2', '2', 'Flat machine chest press', 3, 8, 12, 'mc', 'To failure; last set: rest-pause', 'machine-chest-press'),
        E('B1-3', '3A', 'Incline dumbbell fly', 3, 10, 12, 'db', '1-second pause in the stretch', 'incline-db-fly'),
        E('B1-4', '3B', 'Low-to-high cable fly', 3, 12, 15, 'mc', 'Last set: drop set', 'cable-fly-low'),
        E('B1-5', '4A', 'Cable crossover (mid height)', 2, 12, 15, 'mc', 'Last set: rest-pause', 'cable-crossover'),
        E('B1-6', '4B', 'Deficit push-ups', 2, null, null, 'bw', 'Finisher, to failure', 'deficit-push-up'),
        E('B1-7', '5', 'EZ-bar preacher curl', 3, 8, 10, 'bb', 'To failure; last set: rest-pause', 'ez-preacher-curl', { rir: 0, base: { lift: 'curl', ratio: 0.75 } }),
        E('B1-8', '6A', 'Dumbbell hammer curl', 2, 10, 12, 'db', 'To failure, no swinging', 'hammer-curl'),
        E('B1-9', '6B', 'Concentration curl', 2, 10, 12, 'db', 'To failure, squeeze at the top', 'concentration-curl', { each: 'each arm' }),
        E('B1-10', '7', 'Bayesian cable curl', 2, 12, 15, 'mc', 'Last set: drop set', 'bayesian-curl'),
      ],
      [
        E('B2-1', '1', 'Rack pull (bar just below the knee)', 2, 5, 6, 'dl', '2 RIR, straps OK', 'rack-pull', { w: '3–4 ramp-up', base: { lift: 'deadlift', ratio: 1.05 } }),
        E('B2-2', '2', 'Wide-grip lat pulldown', 3, 8, 12, 'mc', 'Full stretch; last set: drop set', 'lat-pulldown', { hint: 'Depends on the machine: find a weight for 8 clean reps.' }),
        E('B2-3', '3', 'Meadows row (one-arm landmine row)', 3, 8, 12, 'bb', '1 RIR', 'meadows-row', { each: 'each side' }),
        E('B2-4', '4', 'Reverse-grip high-to-low row', 3, 10, 12, 'mc', 'Last set: rest-pause', 'high-low-row'),
        E('B2-5', '5A', 'Straight-arm cable pulldown', 2, 12, 15, 'mc', 'To failure, squeeze the lats', 'straight-arm-pulldown'),
        E('B2-6', '5B', 'Close-grip seated cable row', 2, 10, 12, 'mc', 'Last set: drop set', 'cable-row'),
        E('B2-7', '6A', 'Barbell shrugs', 3, 10, 12, 'bb', '2-second squeeze; last set: drop set', 'barbell-shrug'),
        E('B2-8', '6B', 'Cable Y-raise', 3, 12, 15, 'mc', 'Light, strict, to failure', 'cable-y-raise'),
      ],
      [
        E('B3-1', '1', 'Seated dumbbell shoulder press', 3, 8, 10, 'db', '1 RIR', 'seated-db-press', { w: '2 warm-up', rir: 1, base: { lift: 'dbpress', ratio: 0.65 }, hint: PER_DB }),
        E('B3-2', '2', 'Dumbbell lateral raise', 3, 12, 15, 'ds', 'To failure; last set: run the rack', 'db-lateral-raise'),
        E('B3-3', '3', 'Machine lateral raise', 3, 12, 15, 'mc', 'Last set: double drop', 'machine-lateral-raise'),
        E('B3-4', '4A', 'Reverse cable crossover', 3, 15, 15, 'mc', 'To failure', 'reverse-cable-crossover'),
        E('B3-5', '4B', 'Wide cable rear-delt row (elbows high)', 3, 12, 15, 'mc', 'Last set: rest-pause', 'cable-rear-delt-row'),
        E('B3-6', '5', 'EZ-bar skull crusher', 3, 8, 12, 'bb', 'Lower the bar behind your head; 1 RIR', 'skull-crusher'),
        E('B3-7', '6', 'Overhead cable triceps extension', 3, 10, 12, 'mc', 'Last set: lengthened partials', 'cable-overhead-extension'),
        E('B3-8', '7A', 'Rope pushdown', 2, 12, 15, 'mc', 'Last set: drop set', 'rope-pushdown'),
        E('B3-9', '7B', 'Diamond push-ups', 2, null, null, 'bw', 'Finisher, to failure', 'diamond-push-up'),
      ],
      [
        E('B4-1', '1', 'Leg extension', 3, 12, 15, 'mc', 'To failure; tires the quads before squats', 'leg-extension', { w: '2 warm-up' }),
        E('B4-2', '2', 'Front squat (or Smith machine squat)', 3, 6, 8, 'bl', '1 RIR', 'front-squat', { base: { lift: 'squat', ratio: 0.8 } }),
        E('B4-9', '3', 'Sumo deadlift', 3, 5, 8, 'dl', '2 RIR, never to failure', 'sumo-deadlift', { w: '2 ramp-up', base: { lift: 'deadlift', ratio: 0.9, why: '10% lower while you learn sumo' } }),
        E('B4-3', '4A', 'Leg press (feet low and narrow)', 3, 10, 15, 'm5', 'Last set: drop set (strip plates)', 'leg-press'),
        E('B4-4', '4B', 'Walking dumbbell lunges', 3, 20, 20, 'st', 'Long steps; go bodyweight if your balance fades', 'walking-lunge', { hint: PER_DB }),
        E('B4-5', '5', 'Lying leg curl', 4, 10, 12, 'mc', 'Last set: rest-pause', 'lying-leg-curl'),
        E('B4-6', '6', 'Light barbell Romanian deadlift', 3, 10, 12, 'dl', '2 RIR, slow lowering', 'rdl', { w: '1 ramp-up', rir: 3, base: { lift: 'deadlift', ratio: 0.7, why: 'kept light' } }),
        E('B4-7', '7A', 'Leg press calf raise', 4, 12, 15, 'm5', '2-second pause; last set: drop set', 'leg-press-calf-raise'),
        E('B4-8', '7B', 'Seated calf raise', 3, 15, 20, 'mc', 'Last set: rest-pause', 'seated-calf-raise'),
      ],
      [
        E('B5-1', '1A', 'V-bar pushdown (heavy)', 3, 8, 12, 'mc', 'Last set: drop set', 'v-bar-pushdown', { w: '2 warm-up' }),
        E('B5-2', '1B', 'Incline dumbbell curl', 3, 10, 12, 'db', 'To failure', 'incline-db-curl'),
        E('B5-3', '2A', 'Two-hand overhead dumbbell extension', 3, 10, 12, 'db', 'Last set: lengthened partials', 'overhead-db-extension'),
        E('B5-4', '2B', 'Rope hammer curl', 2, 12, 15, 'mc', 'To failure', 'rope-hammer-curl'),
        E('B5-5', '3', 'Single-arm cable kickback', 2, 12, 15, 'mc', 'Last set: drop set', 'cable-kickback', { each: 'each arm' }),
        E('B5-6', '4', 'Seated dumbbell lateral raise', 4, 15, 20, 'ds', 'Last set: partials to failure', 'seated-lateral-raise'),
        E('B5-7', '5', 'Standing calf raise', 3, 12, 15, 'm5', '2-second pause at the bottom', 'standing-calf-raise'),
        E('B5-8', '6A', 'Ab wheel rollout', 3, 8, 12, 'bw', 'Stop before your lower back sags', 'ab-wheel'),
        E('B5-9', '6B', 'Reverse crunch', 3, 12, 15, 'bw', 'Slow, no swinging', 'reverse-crunch'),
        E('B5-10', '7', 'Stomach vacuum', 3, 20, 30, 'sec', 'Full exhale, pull the belly in', 'stomach-vacuum'),
      ],
    ],
  },
} as const;

/** Every exercise by id. */
export const EX: Record<string, Exercise> = {};
for (const v of ['A', 'B'] as const) for (const d of VERSIONS[v].days) for (const x of d) EX[x.id] = x;

export const WEEKS = 12;
export const MAX_CYCLE = 9;

/** Version A in weeks 1–6, Version B in 7–12. */
export const versionOf = (week: number): 'A' | 'B' => (week <= 6 ? 'A' : 'B');
export const blockStart = (week: number): number => (week <= 6 ? 1 : 7);
export type Phase = 'intro' | 'beast' | 'deload';
export const phaseOf = (week: number): Phase => {
  const i = week - blockStart(week);
  return i === 0 ? 'intro' : i === 5 ? 'deload' : 'beast';
};
export const PHASES: Record<Phase, { label: string; how: string }> = {
  intro: {
    label: 'Intro week',
    how: 'Find your working weights. Stop 2 reps short of failure. Use intensity techniques only on the last exercise for each muscle.',
  },
  beast: {
    label: 'Beast mode',
    how: 'Every technique as written. Add reps or weight each week.',
  },
  deload: {
    label: 'Deload',
    how: 'Same exercises, half the sets, stop 3 reps short. No drop sets or supersets.',
  },
};

export const dayList = (week: number, day: number): readonly Exercise[] => VERSIONS[versionOf(week)].days[day - 1];

/** What a session's log is filed under. */
export const sessionKey = (c: number, w: number, d: number): string => `s:c${c}-w${w}-d${d}`;
