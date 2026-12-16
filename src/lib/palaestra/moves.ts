/**
 * How each movement is done: the form guide on its card, the muscles it is
 * counted against, how long to rest after it, and which demonstration plays
 * (figure.ts). Exercises in program.ts point here by `mv`; a movement that
 * appears in both versions is written once.
 *
 * Muscles: `p` is what the set counts toward in the weekly volume, the way the
 * program counts it ("16 chest sets"); `s` is also worked, shown, not counted.
 */

export type Muscle =
  | 'chest' | 'front-delt' | 'side-delt' | 'rear-delt' | 'biceps' | 'triceps' | 'forearms'
  | 'traps' | 'lats' | 'upper-back' | 'lower-back' | 'abs' | 'obliques'
  | 'glutes' | 'quads' | 'hamstrings' | 'adductors' | 'abductors' | 'calves';

export const MUSCLE_NAMES: Record<Muscle, string> = {
  chest: 'Chest', 'front-delt': 'Front delts', 'side-delt': 'Side delts', 'rear-delt': 'Rear delts',
  biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', traps: 'Traps', lats: 'Lats',
  'upper-back': 'Upper back', 'lower-back': 'Lower back', abs: 'Abs', obliques: 'Obliques',
  glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', adductors: 'Adductors',
  abductors: 'Abductors', calves: 'Calves',
};

/** What weekly volume is tallied under. A set counts once per group. */
export const GROUPS: readonly { key: string; name: string; muscles: readonly Muscle[] }[] = [
  { key: 'chest', name: 'Chest', muscles: ['chest'] },
  { key: 'back', name: 'Back', muscles: ['lats', 'upper-back', 'lower-back'] },
  { key: 'traps', name: 'Traps', muscles: ['traps'] },
  { key: 'front-delt', name: 'Front delts', muscles: ['front-delt'] },
  { key: 'side-delt', name: 'Side delts', muscles: ['side-delt'] },
  { key: 'rear-delt', name: 'Rear delts', muscles: ['rear-delt'] },
  { key: 'biceps', name: 'Biceps', muscles: ['biceps'] },
  { key: 'triceps', name: 'Triceps', muscles: ['triceps'] },
  { key: 'quads', name: 'Quads', muscles: ['quads'] },
  { key: 'hamstrings', name: 'Hamstrings', muscles: ['hamstrings'] },
  { key: 'hips', name: 'Glutes and hips', muscles: ['glutes', 'adductors', 'abductors'] },
  { key: 'calves', name: 'Calves', muscles: ['calves'] },
  { key: 'abs', name: 'Abs', muscles: ['abs', 'obliques'] },
];

/** The demonstration: a pattern in figure.ts and what varies it. */
export interface Demo {
  p: string;
  [option: string]: string | number | boolean;
}

export interface Move {
  name: string;
  gear: string;
  p: readonly Muscle[];
  s?: readonly Muscle[];
  /** Isolation: 3 seconds down, a 1-second pause in the stretch. */
  iso?: true;
  /** A heavy compound lift: 2 minutes' rest. Everything else gets 60 seconds. */
  heavy?: true;
  /** Seconds held at the contraction and in the stretch, where the program asks. */
  squeeze?: number;
  pause?: number;
  demo: Demo;
  setup: string;
  steps: readonly string[];
  avoid: readonly string[];
}

export const MOVES: Record<string, Move> = {
  /* ---------------------------------------------------------- chest ---- */
  'smith-incline-press': {
    name: 'Incline Smith machine press', gear: 'Smith machine, incline bench',
    p: ['chest', 'front-delt'], s: ['triceps'], heavy: true,
    demo: { p: 'press', bench: 30, gear: 'smith' },
    setup: 'Set the bench to 30° and slide it until the bar touches your upper chest, just under the collarbones.',
    steps: [
      'Squeeze your shoulder blades back and down, keep a small arch and plant your feet.',
      'Unrack and lower to the upper chest, elbows 45–60° from your sides.',
      'Touch, then press up the rails to just short of lockout.',
    ],
    avoid: ['Flaring the elbows straight out to the sides.', 'Bouncing the bar off your chest.'],
  },
  'db-flat-press': {
    name: 'Flat dumbbell press', gear: 'Dumbbells, flat bench',
    p: ['chest'], s: ['front-delt', 'triceps'], heavy: true,
    demo: { p: 'press', bench: 0, gear: 'db' },
    setup: 'Sit with the dumbbells on your knees, lie back and kick them up one at a time.',
    steps: [
      'Pin your shoulder blades, plant your feet, and keep your wrists stacked over your elbows.',
      'Lower until the chest stretches deeply, dumbbells level with your chest.',
      'Press up and slightly in, stopping just before they touch.',
    ],
    avoid: ['Losing the shoulder-blade squeeze at the bottom.', 'Dropping the elbows far below the bench.'],
  },
  'decline-machine-press': {
    name: 'Decline machine press', gear: 'Machine',
    p: ['chest'], s: ['triceps', 'front-delt'],
    demo: { p: 'machine-press', angle: -18 },
    setup: 'Set the seat so the handles line up with your lower chest.',
    steps: [
      'Chest up, shoulder blades back against the pad.',
      'Press down and forward until your arms are nearly straight.',
      'Return slowly until the lower chest stretches.',
    ],
    avoid: ['Shrugging as you press.', 'Letting the stack crash between reps.'],
  },
  'cable-fly-high': {
    name: 'High-to-low cable fly', gear: 'Cables, high pulleys',
    p: ['chest'], s: ['front-delt'], iso: true,
    demo: { p: 'cable-fly', from: 'high' },
    setup: 'Pulleys at the top, one step forward into a staggered stance, a slight bend in the elbows.',
    steps: [
      'Lean slightly forward and keep your chest proud.',
      'Sweep the handles down and in until they meet in front of your hips.',
      'Squeeze, then let the arms open up and wide until the chest stretches.',
    ],
    avoid: ['Turning it into a press by bending the elbows more.', 'Letting the cables pull your shoulders forward at the top.'],
  },
  'pec-deck': {
    name: 'Pec deck fly', gear: 'Pec deck machine',
    p: ['chest'], s: ['front-delt'], iso: true,
    demo: { p: 'pec-deck' },
    setup: 'Set the seat so the handles are at mid-chest, and keep your back flat on the pad.',
    steps: [
      'Hold a soft, fixed bend in the elbows.',
      'Bring the handles together in a wide arc and squeeze for a moment.',
      'Open slowly until the chest is fully stretched.',
    ],
    avoid: ['Rolling the shoulders forward as the handles meet.', 'Opening so far that the front of the shoulder hurts.'],
  },
  'push-up': {
    name: 'Push-up', gear: 'Bodyweight',
    p: ['chest'], s: ['triceps', 'front-delt', 'abs'],
    demo: { p: 'push-up', hands: 'normal' },
    setup: 'Hands a little wider than your shoulders, body in one straight line from head to heels.',
    steps: [
      'Brace your abs and squeeze your glutes.',
      'Lower until your chest is a fist from the floor, elbows about 45° from your body.',
      'Push the floor away to straight arms.',
    ],
    avoid: ['Hips sagging or piking up.', 'Half reps once you tire: end the set instead.'],
  },
  'incline-barbell-press': {
    name: 'Incline barbell press', gear: 'Barbell, incline bench',
    p: ['chest', 'front-delt'], s: ['triceps'], heavy: true,
    demo: { p: 'press', bench: 30, gear: 'barbell' },
    setup: 'Bench at 30°, eyes under the bar, hands a little wider than your shoulders.',
    steps: [
      'Shoulder blades back and down, feet planted.',
      'Lower to the upper chest with the elbows slightly tucked.',
      'Press up and slightly back over your shoulders.',
    ],
    avoid: ['Lowering to the neck or to mid-chest.', 'Lifting your hips off the bench.'],
  },
  'machine-chest-press': {
    name: 'Flat machine chest press', gear: 'Machine',
    p: ['chest'], s: ['triceps', 'front-delt'],
    demo: { p: 'machine-press', angle: 0 },
    setup: 'Set the seat so the handles line up with the middle of your chest.',
    steps: [
      'Shoulder blades back against the pad.',
      'Press until the arms are nearly straight.',
      'Return slowly to a full stretch.',
    ],
    avoid: ['Rolling the shoulders forward as you press.', 'Short, fast reps.'],
  },
  'incline-db-fly': {
    name: 'Incline dumbbell fly', gear: 'Dumbbells, incline bench',
    p: ['chest'], s: ['front-delt'], iso: true, pause: 1,
    demo: { p: 'db-fly', bench: 30 },
    setup: 'Bench at 30°, dumbbells over your chest, palms facing, a slight bend in the elbows.',
    steps: [
      'Open your arms in a wide arc, keeping the elbow bend fixed.',
      'Pause for 1 second in the stretch, level with your chest.',
      'Hug the weights back up over your upper chest.',
    ],
    avoid: ['Bending the elbows more on the way down: that turns it into a press.', 'Going deeper than your shoulders allow.'],
  },
  'cable-fly-low': {
    name: 'Low-to-high cable fly', gear: 'Cables, low pulleys',
    p: ['chest'], s: ['front-delt'], iso: true,
    demo: { p: 'cable-fly', from: 'low' },
    setup: 'Pulleys at the bottom, one step forward, a slight bend in the elbows.',
    steps: [
      'Sweep the handles up and in until they meet at chin height.',
      'Squeeze the upper chest at the top.',
      'Lower slowly back and down to a stretch.',
    ],
    avoid: ['Shrugging toward your ears.', 'Leaning back to lift more.'],
  },
  'cable-crossover': {
    name: 'Cable crossover (mid height)', gear: 'Cables, pulleys at shoulder height',
    p: ['chest'], iso: true,
    demo: { p: 'cable-fly', from: 'mid' },
    setup: 'Pulleys at shoulder height, step forward into a split stance.',
    steps: [
      'Bring the handles together in front of your chest in a hugging arc.',
      'Cross the hands a little and squeeze.',
      'Open slowly until the chest stretches.',
    ],
    avoid: ['Bending the elbows more and more as you tire.', 'Letting the cables yank the arms back.'],
  },
  'deficit-push-up': {
    name: 'Deficit push-up', gear: 'Bodyweight, plates or push-up handles',
    p: ['chest'], s: ['triceps', 'front-delt'],
    demo: { p: 'push-up', hands: 'deficit' },
    setup: 'Hands on two plates or handles, body in one straight line.',
    steps: [
      'Lower your chest below the level of your hands for the extra stretch.',
      'Keep the elbows about 45° from your body.',
      'Press back up to straight arms.',
    ],
    avoid: ['Sagging hips.', 'Forcing depth that pinches the front of the shoulder.'],
  },

  /* ---------------------------------------------------------- biceps --- */
  'barbell-curl': {
    name: 'Barbell curl', gear: 'Barbell',
    p: ['biceps'], s: ['forearms'], iso: true,
    demo: { p: 'curl', gear: 'barbell' },
    setup: 'Stand tall, hands shoulder-width on the bar, palms forward.',
    steps: [
      'Pin your elbows to your sides.',
      'Curl the bar up to your upper chest, elbows barely drifting forward.',
      'Lower for 3 seconds to straight arms.',
    ],
    avoid: ['Swinging with your hips and back.', 'Stopping short of straight arms at the bottom.'],
  },
  'db-preacher-curl': {
    name: 'Single-arm dumbbell preacher curl', gear: 'Dumbbell, preacher bench',
    p: ['biceps'], iso: true,
    demo: { p: 'preacher', gear: 'db' },
    setup: 'Armpit snug over the top of the pad, the back of the upper arm flat along it.',
    steps: [
      'Start from a nearly straight arm.',
      'Curl until the forearm is close to vertical.',
      'Lower slowly: the bottom half is where the work is.',
    ],
    avoid: ['Lifting the upper arm off the pad.', 'Locking out and resting at the bottom.'],
  },
  'cross-hammer-curl': {
    name: 'Cross-body hammer curl', gear: 'Dumbbells',
    p: ['biceps'], s: ['forearms'], iso: true,
    demo: { p: 'curl', gear: 'db', grip: 'neutral', cross: true },
    setup: 'Stand with the dumbbells at your sides, palms facing in.',
    steps: [
      'Curl one dumbbell up and across your body toward the opposite shoulder.',
      'Keep the palm facing in the whole way.',
      'Lower under control, then switch sides.',
    ],
    avoid: ['Twisting your torso to help.', 'Letting the elbow swing forward.'],
  },
  'incline-db-curl': {
    name: 'Incline dumbbell curl', gear: 'Dumbbells, incline bench',
    p: ['biceps'], iso: true,
    demo: { p: 'incline-curl' },
    setup: 'Bench at 45–60°, sit back, arms hanging straight down behind your torso.',
    steps: [
      'Keep the upper arms still, pointing at the floor.',
      'Curl with the palms up, turning the little fingers out at the top.',
      'Lower all the way to a full stretch at the shoulder.',
    ],
    avoid: ['Bringing the elbows forward to make it easier.', 'Lifting your head and shoulders off the bench.'],
  },
  'ez-preacher-curl': {
    name: 'EZ-bar preacher curl', gear: 'EZ bar, preacher bench',
    p: ['biceps'], iso: true,
    demo: { p: 'preacher', gear: 'ez' },
    setup: 'Armpits over the top of the pad, hands on the angled grips.',
    steps: [
      'Start from nearly straight arms.',
      'Curl until the forearms are close to vertical.',
      'Lower for 3 seconds.',
    ],
    avoid: ['Lifting your elbows off the pad.', 'Bouncing out of the bottom.'],
  },
  'hammer-curl': {
    name: 'Dumbbell hammer curl', gear: 'Dumbbells',
    p: ['biceps'], s: ['forearms'], iso: true,
    demo: { p: 'curl', gear: 'db', grip: 'neutral' },
    setup: 'Stand tall, palms facing your thighs.',
    steps: [
      'Curl with the thumbs up and the elbows pinned.',
      'Stop when the forearms are near vertical.',
      'Lower slowly to straight arms.',
    ],
    avoid: ['Swinging the weight up.', 'Elbows drifting forward.'],
  },
  'concentration-curl': {
    name: 'Concentration curl', gear: 'Dumbbell, bench',
    p: ['biceps'], iso: true, squeeze: 1,
    demo: { p: 'concentration' },
    setup: 'Sit, lean forward and brace the back of your upper arm against the inside of your thigh.',
    steps: [
      'Start from a straight arm.',
      'Curl toward your shoulder and squeeze hard at the top.',
      'Lower slowly back to straight.',
    ],
    avoid: ['Pushing the arm with your thigh.', 'Lifting the elbow off the leg.'],
  },
  'bayesian-curl': {
    name: 'Bayesian cable curl', gear: 'Cable, low pulley',
    p: ['biceps'], iso: true,
    demo: { p: 'bayesian' },
    setup: 'Face away from a low pulley and step forward until the arm is drawn behind you.',
    steps: [
      'Keep the upper arm behind your body.',
      'Curl forward and up without moving the elbow.',
      'Lower to a full stretch behind you.',
    ],
    avoid: ['Letting the elbow swing forward.', 'Leaning forward to shorten the stretch.'],
  },
  'cable-curl-21s': {
    name: 'Cable curl 21s', gear: 'Cable, straight bar',
    p: ['biceps'], iso: true,
    demo: { p: 'curl', gear: 'cable' },
    setup: 'Low pulley and a straight bar, elbows at your sides.',
    steps: [
      '7 reps from the bottom to halfway.',
      '7 reps from halfway to the top.',
      '7 full reps, with no rest between the three.',
    ],
    avoid: ['Swinging the elbows forward.', 'Rushing: every rep still under control.'],
  },
  'rope-hammer-curl': {
    name: 'Rope hammer curl', gear: 'Cable, rope',
    p: ['biceps'], s: ['forearms'], iso: true,
    demo: { p: 'curl', gear: 'rope', grip: 'neutral' },
    setup: 'Low pulley with a rope, thumbs up, elbows at your sides.',
    steps: [
      'Curl the rope up, keeping the thumbs on top.',
      'Pull the rope ends apart a little at the top.',
      'Lower slowly to straight arms.',
    ],
    avoid: ['Leaning back.', 'Elbows coming forward.'],
  },

  /* ------------------------------------------------------------ back --- */
  deadlift: {
    name: 'Conventional deadlift', gear: 'Barbell',
    p: ['lower-back', 'glutes', 'hamstrings'], s: ['traps', 'quads', 'forearms', 'lats'], heavy: true,
    demo: { p: 'hinge', style: 'deadlift' },
    setup: 'Mid-foot under the bar, hands just outside the legs, shins touching the bar.',
    steps: [
      'Pull the slack out of the bar: chest up, back flat, lats tight.',
      'Push the floor away and keep the bar dragging up your legs.',
      'Lock out with the glutes, then lower along the same path.',
    ],
    avoid: ['Rounding the lower back.', 'Hips shooting up before the bar leaves the floor.'],
  },
  'weighted-pull-up': {
    name: 'Weighted pull-up', gear: 'Pull-up bar, dip belt',
    p: ['lats'], s: ['biceps', 'upper-back'], heavy: true,
    demo: { p: 'pull-up' },
    setup: 'Hands just wider than your shoulders, a dead hang, the weight on a belt.',
    steps: [
      'Pull the shoulders down first, then drive the elbows toward your ribs.',
      'Chin over the bar, chest toward it.',
      'Lower all the way to a full hang.',
    ],
    avoid: ['Kipping or swinging.', 'Half reps that never reach a dead hang.'],
  },
  'tbar-row': {
    name: 'Unsupported T-bar row', gear: 'T-bar or landmine',
    p: ['upper-back', 'lats'], s: ['biceps', 'rear-delt', 'lower-back'], heavy: true,
    demo: { p: 'row', style: 'tbar' },
    setup: 'Straddle the bar and hinge until your torso is about 45°, handle under your chest.',
    steps: [
      'Back flat, knees soft, brace hard.',
      'Row the handle to your lower chest, driving the elbows back.',
      'Lower until the arms are straight and the shoulders reach forward.',
    ],
    avoid: ['Standing taller with every rep.', 'Rounding the back to reach the stretch.'],
  },
  'db-row': {
    name: 'Single-arm dumbbell row', gear: 'Dumbbell, bench',
    p: ['lats'], s: ['upper-back', 'biceps', 'rear-delt'], heavy: true,
    demo: { p: 'row', style: 'db' },
    setup: 'One hand and knee on the bench, back flat, the dumbbell hanging under your shoulder.',
    steps: [
      'Drive the elbow back toward your hip.',
      'Squeeze the lat at the top.',
      'Lower to a full stretch, letting the shoulder drop.',
    ],
    avoid: ['Twisting your torso open.', 'Pulling the elbow up toward your ear.'],
  },
  'machine-row': {
    name: 'Wide-grip machine row', gear: 'Machine',
    p: ['upper-back'], s: ['lats', 'rear-delt', 'biceps'],
    demo: { p: 'row', style: 'machine' },
    setup: 'Chest against the pad, a wide overhand grip.',
    steps: [
      'Pull the elbows back and out.',
      'Squeeze your shoulder blades together.',
      'Return slowly until the shoulder blades spread apart.',
    ],
    avoid: ['Lifting your chest off the pad.', 'Jerking the weight.'],
  },
  'pullover-machine': {
    name: 'Lat pullover machine', gear: 'Machine',
    p: ['lats'], iso: true,
    demo: { p: 'pullover' },
    setup: "Set the seat so your shoulders line up with the machine's pivot.",
    steps: [
      'Start with the arms overhead in a full stretch.',
      'Pull down in an arc to your sides, squeezing the lats.',
      'Return slowly to the overhead stretch.',
    ],
    avoid: ['Crunching forward to move the weight.', 'Shrugging at the top.'],
  },
  'barbell-shrug': {
    name: 'Barbell shrug', gear: 'Barbell',
    p: ['traps'], iso: true, squeeze: 2,
    demo: { p: 'shrug' },
    setup: 'Stand tall, bar in front of your thighs, hands just outside your hips.',
    steps: [
      'Shrug straight up toward your ears.',
      'Squeeze for 2 seconds at the top.',
      'Lower slowly to a full stretch.',
    ],
    avoid: ['Rolling the shoulders.', 'Bending the elbows to help.'],
  },
  'incline-y-raise': {
    name: 'Incline Y-raise', gear: 'Light dumbbells, incline bench',
    p: ['traps'], s: ['rear-delt', 'side-delt'], iso: true,
    demo: { p: 'y-raise', gear: 'bench' },
    setup: 'Lie face down on a bench at 30–45°, light dumbbells hanging, thumbs up.',
    steps: [
      'Raise the arms forward and out into a Y.',
      'Lead with the thumbs and keep your shoulders down.',
      'Lower slowly.',
    ],
    avoid: ['Shrugging toward your ears.', 'Going heavy: this one is strict.'],
  },
  'rack-pull': {
    name: 'Rack pull', gear: 'Barbell, power rack',
    p: ['upper-back', 'lower-back', 'glutes'], s: ['traps', 'hamstrings', 'forearms'], heavy: true,
    demo: { p: 'hinge', style: 'rack' },
    setup: 'Set the pins so the bar starts just below your knees; grip as for a deadlift.',
    steps: [
      'Chest up, lats tight, back flat.',
      'Drive the hips forward and stand up with the bar.',
      'Lower under control back to the pins.',
    ],
    avoid: ['Leaning back at lockout.', 'Rounding the upper back to finish.'],
  },
  'lat-pulldown': {
    name: 'Wide-grip lat pulldown', gear: 'Cable machine',
    p: ['lats'], s: ['biceps', 'upper-back'],
    demo: { p: 'pulldown' },
    setup: 'Thighs under the pads, a wide overhand grip.',
    steps: [
      'Lean back slightly with your chest up.',
      'Pull the bar to the top of your chest, elbows down and back.',
      'Let it rise until the arms are fully stretched overhead.',
    ],
    avoid: ['Pulling behind your neck.', 'Swinging the torso to move the weight.'],
  },
  'meadows-row': {
    name: 'Meadows row', gear: 'Landmine',
    p: ['upper-back', 'lats'], s: ['biceps', 'rear-delt'], heavy: true,
    demo: { p: 'row', style: 'meadows' },
    setup: "Stand side-on to the end of a landmine, staggered stance, an overhand grip on the bar's end.",
    steps: [
      'Hinge forward with a flat back and rest the free forearm on your knee.',
      'Row the elbow up and back.',
      'Lower until the arm is straight and the shoulder stretches.',
    ],
    avoid: ['Twisting your torso to lift.', 'Standing up as you row.'],
  },
  'high-low-row': {
    name: 'Reverse-grip high-to-low row', gear: 'Cable or machine',
    p: ['lats'], s: ['upper-back', 'biceps'],
    demo: { p: 'high-low-row' },
    setup: 'Sit with the handle above and in front of you, palms up.',
    steps: [
      'Pull down and back toward your hips.',
      'Keep your chest up and squeeze the lats.',
      'Return slowly to a full stretch.',
    ],
    avoid: ['Leaning far back.', 'Shrugging.'],
  },
  'straight-arm-pulldown': {
    name: 'Straight-arm cable pulldown', gear: 'Cable, bar or rope',
    p: ['lats'], iso: true,
    demo: { p: 'straight-arm' },
    setup: 'Face a high pulley, step back and hinge slightly, arms straight.',
    steps: [
      'Sweep the bar down to your thighs in an arc.',
      'Squeeze the lats hard at the bottom.',
      'Let the arms rise slowly back to eye level.',
    ],
    avoid: ['Bending the elbows into a pushdown.', 'Using momentum from your hips.'],
  },
  'cable-row': {
    name: 'Close-grip seated cable row', gear: 'Cable, close-grip handle',
    p: ['upper-back', 'lats'], s: ['biceps', 'rear-delt'],
    demo: { p: 'row', style: 'cable' },
    setup: 'Sit with your feet on the platform, knees soft, back tall.',
    steps: [
      'Row the handle to your stomach.',
      'Squeeze your shoulder blades together.',
      'Let the arms reach forward without rounding your back.',
    ],
    avoid: ['Rocking back and forth.', 'Rounding the lower back at the stretch.'],
  },
  'cable-y-raise': {
    name: 'Cable Y-raise', gear: 'Cables, low pulleys',
    p: ['traps'], s: ['rear-delt', 'side-delt'], iso: true,
    demo: { p: 'y-raise', gear: 'cable' },
    setup: 'Stand between two low pulleys with the cables crossed and a light weight.',
    steps: [
      'Raise the arms up and out into a Y.',
      'Thumbs up, shoulders down.',
      'Lower slowly back to crossed hands.',
    ],
    avoid: ['Shrugging.', 'Leaning back.'],
  },

  /* ------------------------------------------------------- shoulders --- */
  'military-press': {
    name: 'Barbell military press', gear: 'Barbell',
    p: ['front-delt'], s: ['side-delt', 'triceps'], heavy: true,
    demo: { p: 'ohp', gear: 'barbell' },
    setup: 'Bar on the front of your shoulders, hands just outside them, glutes and abs braced.',
    steps: [
      'Press straight up, moving your head back out of the way.',
      'Push your head through once the bar passes your forehead.',
      'Lower to your collarbones.',
    ],
    avoid: ['Leaning back into an incline press.', 'Flaring your ribs.'],
  },
  'db-lateral-raise': {
    name: 'Dumbbell lateral raise', gear: 'Dumbbells',
    p: ['side-delt'], s: ['traps'], iso: true,
    demo: { p: 'lateral', gear: 'db' },
    setup: 'Stand tall with the dumbbells at your sides, leaning slightly forward.',
    steps: [
      'Raise out to the sides, leading with the elbows.',
      'Stop at shoulder height.',
      'Lower for 3 seconds.',
    ],
    avoid: ['Swinging the weight up.', 'Shrugging with the traps.'],
  },
  'rear-delt-fly': {
    name: 'Bent-over dumbbell rear-delt fly', gear: 'Dumbbells',
    p: ['rear-delt'], s: ['upper-back'], iso: true,
    demo: { p: 'rear-fly' },
    setup: 'Hinge until your chest is nearly parallel to the floor, back flat.',
    steps: [
      'Raise the dumbbells out wide, little fingers leading.',
      'Stop when the arms line up with your torso.',
      'Lower slowly.',
    ],
    avoid: ['Pinching the shoulder blades hard: that hands the work to your back.', 'Standing up as you lift.'],
  },
  'reverse-pec-deck': {
    name: 'Reverse pec deck', gear: 'Pec deck machine',
    p: ['rear-delt'], s: ['upper-back'], iso: true,
    demo: { p: 'pec-deck', reverse: true },
    setup: 'Sit facing the pad, handles at shoulder height.',
    steps: [
      'Sweep the arms back in a wide arc.',
      'Stop when the arms line up with your shoulders.',
      'Return slowly.',
    ],
    avoid: ['Shrugging.', 'Pinching the shoulder blades together.'],
  },
  'face-pull': {
    name: 'Rope rear-delt pull (to the face)', gear: 'Cable, rope',
    p: ['rear-delt'], s: ['upper-back', 'traps'], iso: true,
    demo: { p: 'face-pull' },
    setup: 'Pulley at head height or a little above, rope attachment, step back.',
    steps: [
      'Pull the rope toward your face with your elbows high.',
      'Pull the ends apart and turn the hands back.',
      'Return slowly.',
    ],
    avoid: ['Dropping the elbows below the hands.', 'Leaning back.'],
  },
  'cable-lateral-raise': {
    name: 'Single-arm cable lateral raise', gear: 'Cable, low pulley',
    p: ['side-delt'], iso: true,
    demo: { p: 'lateral', gear: 'cable' },
    setup: 'Stand side-on to a low pulley with the handle in your far hand.',
    steps: [
      'Raise the arm out to the side up to shoulder height.',
      'Keep a soft elbow and lead with it.',
      'Lower slowly past your hip for the stretch.',
    ],
    avoid: ['Leaning away to cheat the weight up.', 'Shrugging.'],
  },
  'lu-raise': {
    name: 'Lu raise', gear: 'Light dumbbells',
    p: ['side-delt'], s: ['front-delt', 'traps'], iso: true,
    demo: { p: 'lateral', gear: 'db', lu: true },
    setup: 'Stand tall with very light dumbbells, thumbs up.',
    steps: [
      'Raise the arms out to the sides with straight elbows.',
      'Keep going past shoulder height until they meet overhead.',
      'Lower slowly the same way.',
    ],
    avoid: ['Going heavy.', 'Arching your lower back.'],
  },
  'seated-db-press': {
    name: 'Seated dumbbell shoulder press', gear: 'Dumbbells, upright bench',
    p: ['front-delt'], s: ['side-delt', 'triceps'], heavy: true,
    demo: { p: 'ohp', gear: 'db' },
    setup: 'Sit upright against the back support, dumbbells at shoulder height.',
    steps: [
      'Press up and slightly in.',
      'Stop just before the dumbbells touch.',
      'Lower to about ear level.',
    ],
    avoid: ['Arching your back off the pad.', 'Dropping the weights fast.'],
  },
  'machine-lateral-raise': {
    name: 'Machine lateral raise', gear: 'Machine',
    p: ['side-delt'], iso: true,
    demo: { p: 'lateral', gear: 'machine' },
    setup: "Set the seat so your shoulders line up with the pivot, pads against the outside of your arms.",
    steps: [
      'Raise out to the sides to shoulder height.',
      'Lead with your elbows.',
      'Lower slowly.',
    ],
    avoid: ['Shrugging.', 'Leaning to one side.'],
  },
  'seated-lateral-raise': {
    name: 'Seated dumbbell lateral raise', gear: 'Dumbbells, bench',
    p: ['side-delt'], iso: true,
    demo: { p: 'lateral', gear: 'db', seated: true },
    setup: 'Sit on the end of a bench, dumbbells hanging at your sides.',
    steps: [
      'Raise out to the sides, leading with the elbows.',
      'Stop at shoulder height.',
      'Lower slowly; sitting takes away the swing.',
    ],
    avoid: ['Rocking your torso.', 'Shrugging.'],
  },
  'reverse-cable-crossover': {
    name: 'Reverse cable crossover', gear: 'Cables, crossed at shoulder height',
    p: ['rear-delt'], s: ['upper-back'], iso: true,
    demo: { p: 'reverse-crossover' },
    setup: 'Pulleys at shoulder height and the cables crossed: left hand on the right cable.',
    steps: [
      'Pull the arms out and back in a wide arc.',
      'Stop when the arms line up with your shoulders.',
      'Return slowly.',
    ],
    avoid: ['Bending the elbows into a row.', 'Shrugging.'],
  },
  'cable-rear-delt-row': {
    name: 'Wide cable rear-delt row', gear: 'Cable, rope or wide bar',
    p: ['rear-delt'], s: ['upper-back'],
    demo: { p: 'row', style: 'rear-delt' },
    setup: 'Pulley at chest height, step back, arms straight.',
    steps: [
      'Row with the elbows high and wide, level with your shoulders.',
      'Squeeze the rear delts.',
      'Return slowly.',
    ],
    avoid: ['Dropping the elbows into an ordinary row.', 'Leaning back.'],
  },

  /* --------------------------------------------------------- triceps --- */
  'close-grip-bench': {
    name: 'Close-grip bench press', gear: 'Barbell, flat bench',
    p: ['triceps'], s: ['chest', 'front-delt'], heavy: true,
    demo: { p: 'press', bench: 0, gear: 'barbell', grip: 'close' },
    setup: 'Hands shoulder-width on the bar, shoulder blades pinned.',
    steps: [
      'Lower to your lower chest with the elbows tucked close.',
      'Touch, then press back up.',
      'Finish the lockout with the triceps.',
    ],
    avoid: ['Gripping so narrow that your wrists bend.', 'Flaring the elbows.'],
  },
  'ez-overhead-extension': {
    name: 'Seated EZ-bar overhead extension', gear: 'EZ bar, bench with back support',
    p: ['triceps'], iso: true,
    demo: { p: 'overhead-ext', gear: 'ez' },
    setup: 'Sit tall against the back support with the EZ bar overhead.',
    steps: [
      'Keep the elbows pointing forward.',
      'Lower the bar behind your head into a deep stretch.',
      'Extend the arms back overhead.',
    ],
    avoid: ['Elbows flaring wide.', 'Arching your lower back.'],
  },
  'straight-bar-pushdown': {
    name: 'Straight-bar pushdown', gear: 'Cable, straight bar',
    p: ['triceps'], iso: true,
    demo: { p: 'pushdown', gear: 'bar' },
    setup: 'High pulley, overhand grip, elbows tucked at your sides.',
    steps: [
      'Push down until the arms are straight.',
      'Squeeze the triceps.',
      'Let the bar rise until the forearms pass level.',
    ],
    avoid: ['Elbows drifting forward.', 'Leaning over the bar.'],
  },
  'cable-kickback': {
    name: 'Single-arm cable kickback', gear: 'Cable, low pulley',
    p: ['triceps'], iso: true,
    demo: { p: 'kickback' },
    setup: 'Hinge forward with the upper arm pinned beside your torso, the cable in your hand.',
    steps: [
      'Straighten the arm back.',
      'Squeeze at full extension.',
      'Return slowly.',
    ],
    avoid: ['Swinging the upper arm.', 'Rotating your torso.'],
  },
  'close-push-up': {
    name: 'Close push-up', gear: 'Bodyweight',
    p: ['triceps'], s: ['chest'],
    demo: { p: 'push-up', hands: 'close' },
    setup: 'Hands under your shoulders, elbows tucked.',
    steps: [
      'Lower with the elbows close to your sides.',
      'Push back up to straight arms.',
      'Keep one straight line from head to heels.',
    ],
    avoid: ['Flaring the elbows.', 'Sagging hips.'],
  },
  'skull-crusher': {
    name: 'EZ-bar skull crusher', gear: 'EZ bar, flat bench',
    p: ['triceps'], iso: true, heavy: true,
    demo: { p: 'skull' },
    setup: 'Lie on a flat bench with the EZ bar over your shoulders.',
    steps: [
      'Bend only at the elbows and lower the bar behind your head.',
      'Keep the upper arms angled slightly back.',
      'Extend to straight arms.',
    ],
    avoid: ['Elbows flaring out.', 'Dropping the bar toward your face.'],
  },
  'cable-overhead-extension': {
    name: 'Overhead cable triceps extension', gear: 'Cable, rope or bar',
    p: ['triceps'], iso: true,
    demo: { p: 'overhead-ext', gear: 'cable' },
    setup: 'Face away from the pulley, staggered stance, lean forward, hands behind your head.',
    steps: [
      'Keep the elbows beside your head.',
      'Extend forward and up until the arms are straight.',
      'Return to a deep stretch.',
    ],
    avoid: ['Elbows flaring.', 'Moving the upper arms.'],
  },
  'rope-pushdown': {
    name: 'Rope pushdown', gear: 'Cable, rope',
    p: ['triceps'], iso: true,
    demo: { p: 'pushdown', gear: 'rope' },
    setup: 'High pulley with a rope, elbows at your sides.',
    steps: [
      'Push down and pull the rope ends apart.',
      'Squeeze at the bottom.',
      'Return slowly.',
    ],
    avoid: ['Elbows moving forward.', 'Leaning over the rope.'],
  },
  'diamond-push-up': {
    name: 'Diamond push-up', gear: 'Bodyweight',
    p: ['triceps'], s: ['chest'],
    demo: { p: 'push-up', hands: 'diamond' },
    setup: 'Hands together under your chest, thumbs and index fingers making a diamond.',
    steps: [
      'Lower your chest to your hands.',
      'Keep the elbows close.',
      'Push back up.',
    ],
    avoid: ['Flaring the elbows.', 'Sagging hips.'],
  },
  'reverse-grip-pushdown': {
    name: 'Reverse-grip pushdown', gear: 'Cable, straight bar',
    p: ['triceps'], iso: true,
    demo: { p: 'pushdown', gear: 'reverse' },
    setup: 'Underhand grip on the bar, elbows at your sides.',
    steps: [
      'Push down to straight arms.',
      'Squeeze the triceps.',
      'Return slowly.',
    ],
    avoid: ['Elbows drifting.', 'Pressing with the shoulders.'],
  },
  'overhead-rope-extension': {
    name: 'Overhead rope extension', gear: 'Cable, rope',
    p: ['triceps'], iso: true,
    demo: { p: 'overhead-ext', gear: 'rope' },
    setup: 'Face away from the pulley with the rope behind your head.',
    steps: [
      'Extend forward until the arms are straight.',
      'Pull the rope ends apart at the end.',
      'Return to a deep stretch.',
    ],
    avoid: ['Elbows flaring.', 'Arching your back.'],
  },
  'v-bar-pushdown': {
    name: 'V-bar pushdown', gear: 'Cable, V-bar',
    p: ['triceps'], iso: true,
    demo: { p: 'pushdown', gear: 'v' },
    setup: 'High pulley with a V-bar, elbows pinned to your sides.',
    steps: [
      'Push down to straight arms; this one can go heavy.',
      'Squeeze the triceps.',
      'Let the bar rise until the forearms pass level.',
    ],
    avoid: ['Leaning over the bar to move more weight.', 'Elbows drifting forward.'],
  },
  'overhead-db-extension': {
    name: 'Two-hand overhead dumbbell extension', gear: 'Dumbbell',
    p: ['triceps'], iso: true,
    demo: { p: 'overhead-ext', gear: 'db' },
    setup: 'Hold one dumbbell overhead with both hands under the top plate.',
    steps: [
      'Lower it behind your head with the elbows pointing up.',
      'Go into a deep stretch.',
      'Extend back overhead.',
    ],
    avoid: ['Elbows flaring.', 'Arching your lower back.'],
  },

  /* ------------------------------------------------------------ legs --- */
  'back-squat': {
    name: 'Barbell back squat', gear: 'Barbell, rack with safety bars',
    p: ['quads'], s: ['glutes', 'adductors', 'lower-back'], heavy: true,
    demo: { p: 'squat', style: 'back' },
    setup: 'Bar on your upper back, safety bars just below your bottom position, feet shoulder-width.',
    steps: [
      'Brace hard, then sit down between your heels.',
      'Knees track over the toes and the chest stays up.',
      'Drive up through the whole foot.',
    ],
    avoid: ['Knees caving in.', 'Hips rising faster than your chest.'],
  },
  'hack-squat': {
    name: 'Hack squat', gear: 'Hack squat machine',
    p: ['quads'], s: ['glutes'],
    demo: { p: 'hack' },
    setup: 'Back flat on the pad, feet shoulder-width in the middle of the platform.',
    steps: [
      'Release the handles and lower deep.',
      'Keep your back on the pad.',
      'Drive up without locking your knees.',
    ],
    avoid: ['Heels lifting.', 'Cutting depth as you tire.'],
  },
  rdl: {
    name: 'Romanian deadlift', gear: 'Barbell',
    p: ['hamstrings'], s: ['glutes', 'lower-back'], heavy: true,
    demo: { p: 'hinge', style: 'rdl' },
    setup: 'Stand with the bar at your hips, knees soft.',
    steps: [
      'Push the hips back with a flat back.',
      'Slide the bar down your thighs until the hamstrings stretch.',
      'Drive the hips forward to stand.',
    ],
    avoid: ['Rounding your back.', 'Turning it into a squat.'],
  },
  'leg-extension': {
    name: 'Leg extension', gear: 'Machine',
    p: ['quads'], iso: true,
    demo: { p: 'leg-ext' },
    setup: "Back against the pad, knees lined up with the machine's pivot, the pad on your lower shins.",
    steps: [
      'Straighten your legs fully.',
      'Squeeze the quads at the top.',
      'Lower slowly.',
    ],
    avoid: ['Swinging the weight up.', 'Lifting your hips off the seat.'],
  },
  'hip-adduction': {
    name: 'Hip adduction machine', gear: 'Machine',
    p: ['adductors'], iso: true, squeeze: 1,
    demo: { p: 'hip', out: false },
    setup: 'Sit with the pads against the inside of your knees.',
    steps: [
      'Bring your legs together.',
      'Squeeze for 1 second.',
      'Open slowly to a stretch.',
    ],
    avoid: ['Letting the weights slam.', 'Leaning forward.'],
  },
  'lying-leg-curl': {
    name: 'Lying leg curl', gear: 'Machine',
    p: ['hamstrings'], iso: true,
    demo: { p: 'leg-curl' },
    setup: "Lie face down, knees just past the pad's edge, roller above your heels.",
    steps: [
      'Curl your heels toward your glutes.',
      'Keep your hips pressed into the pad.',
      'Lower slowly to straight legs.',
    ],
    avoid: ['Hips lifting.', 'Half reps.'],
  },
  'hip-abduction': {
    name: 'Hip abduction machine', gear: 'Machine',
    p: ['abductors'], s: ['glutes'], iso: true,
    demo: { p: 'hip', out: true },
    setup: 'Sit with the pads against the outside of your knees.',
    steps: [
      'Push your knees out as wide as they go.',
      'Pause at the end.',
      'Return slowly.',
    ],
    avoid: ['Rocking your torso.', 'Letting the weights slam.'],
  },
  'standing-calf-raise': {
    name: 'Standing calf raise', gear: 'Calf machine',
    p: ['calves'], iso: true, pause: 2,
    demo: { p: 'calf', style: 'standing' },
    setup: 'Shoulders under the pads, the balls of your feet on the edge of the step.',
    steps: [
      'Lower the heels into a deep stretch and pause for 2 seconds.',
      'Rise as high as you can onto your toes.',
      'Lower slowly.',
    ],
    avoid: ['Bouncing out of the bottom.', 'Bending the knees to help.'],
  },
  'seated-calf-raise': {
    name: 'Seated calf raise', gear: 'Machine',
    p: ['calves'], iso: true,
    demo: { p: 'calf', style: 'seated' },
    setup: 'Pad on your lower thighs, the balls of your feet on the platform.',
    steps: [
      'Lower the heels into a full stretch.',
      'Rise all the way up.',
      'Lower slowly.',
    ],
    avoid: ['Bouncing.', 'Half reps.'],
  },
  'front-squat': {
    name: 'Front squat', gear: 'Barbell or Smith machine',
    p: ['quads'], s: ['glutes', 'abs'], heavy: true,
    demo: { p: 'squat', style: 'front' },
    setup: 'Bar on the front of your shoulders, elbows high, feet shoulder-width.',
    steps: [
      'Brace and sit down between your heels with your torso upright.',
      'Keep the elbows up all the way.',
      'Drive up.',
    ],
    avoid: ['Elbows dropping.', 'Tipping forward.'],
  },
  'sumo-deadlift': {
    name: 'Sumo deadlift', gear: 'Barbell',
    p: ['glutes'], s: ['quads', 'hamstrings', 'adductors', 'lower-back'], heavy: true,
    demo: { p: 'hinge', style: 'sumo' },
    setup: 'Wide stance, toes out, hands inside the knees, shins close to the bar.',
    steps: [
      'Push your knees out: chest up, back flat.',
      'Spread the floor apart and stand up.',
      'Lock out with the glutes.',
    ],
    avoid: ['Hips rising first.', 'Knees caving in.'],
  },
  'leg-press': {
    name: 'Leg press', gear: 'Leg press machine',
    p: ['quads'], s: ['glutes'],
    demo: { p: 'leg-press' },
    setup: 'Feet low and narrow on the platform.',
    steps: [
      'Lower deep under control.',
      'Keep your lower back on the pad.',
      'Press up without locking your knees.',
    ],
    avoid: ['Hips lifting off the seat.', 'Locking out hard.'],
  },
  'walking-lunge': {
    name: 'Walking dumbbell lunge', gear: 'Dumbbells',
    p: ['quads'], s: ['glutes', 'adductors', 'hamstrings'],
    demo: { p: 'lunge' },
    setup: 'Dumbbells at your sides, stand tall.',
    steps: [
      'Take a long step forward.',
      'Lower until the back knee nearly touches the floor.',
      'Push through the front foot and step through into the next one.',
    ],
    avoid: ['Front knee caving in.', 'Short, choppy steps.'],
  },
  'leg-press-calf-raise': {
    name: 'Leg press calf raise', gear: 'Leg press machine',
    p: ['calves'], iso: true, pause: 2,
    demo: { p: 'leg-press', calf: true },
    setup: 'The balls of your feet on the bottom edge of the platform, legs straight.',
    steps: [
      'Let your toes come back into a deep stretch and pause for 2 seconds.',
      'Push through the balls of your feet.',
      'Return slowly.',
    ],
    avoid: ['Bending the knees.', 'Bouncing.'],
  },

  /* ------------------------------------------------------------- abs --- */
  'hanging-leg-raise': {
    name: 'Hanging leg raise', gear: 'Pull-up bar',
    p: ['abs'], s: ['obliques'],
    demo: { p: 'hanging-raise' },
    setup: 'Hang from the bar with a firm grip.',
    steps: [
      'Raise your legs while curling the pelvis up.',
      'Pause at the top.',
      'Lower slowly without swinging.',
    ],
    avoid: ['Swinging.', 'Lifting only the legs without curling the hips.'],
  },
  'cable-crunch': {
    name: 'Cable crunch', gear: 'Cable, rope',
    p: ['abs'], iso: true,
    demo: { p: 'cable-crunch' },
    setup: 'Kneel facing a high pulley, the rope beside your head.',
    steps: [
      'Crunch down by curling your spine.',
      'Bring your elbows toward your knees.',
      'Return slowly.',
    ],
    avoid: ['Pulling with your arms.', 'Sitting back with the hips instead of curling.'],
  },
  'stomach-vacuum': {
    name: 'Stomach vacuum', gear: 'Bodyweight',
    p: [], s: ['abs'],
    demo: { p: 'vacuum' },
    setup: 'Stand tall or kneel, hands on your hips.',
    steps: [
      'Breathe all the air out.',
      'Pull your belly button in toward your spine and hold it there.',
      'Take small, shallow breaths while you hold.',
    ],
    avoid: ['Holding your breath until you feel dizzy.', 'Doing it on a full stomach.'],
  },
  'ab-wheel': {
    name: 'Ab wheel rollout', gear: 'Ab wheel',
    p: ['abs'], s: ['lats'],
    demo: { p: 'ab-wheel' },
    setup: 'Kneel on a mat, hands on the wheel under your shoulders.',
    steps: [
      'Brace and roll forward slowly, hips following.',
      'Stop before your lower back sags.',
      'Pull back with your abs.',
    ],
    avoid: ['Letting the lower back arch.', 'Rolling out farther than you can control.'],
  },
  'reverse-crunch': {
    name: 'Reverse crunch', gear: 'Bench or floor',
    p: ['abs'],
    demo: { p: 'reverse-crunch' },
    setup: 'Lie on your back with your knees bent and hands by your sides or holding the bench.',
    steps: [
      'Curl your hips up off the floor, bringing the knees toward your chest.',
      'Pause at the top.',
      'Lower slowly, no swinging.',
    ],
    avoid: ['Swinging the legs for momentum.', 'Only moving the legs without curling the hips.'],
  },
};

/** The muscle group keys a movement's sets count toward, each once. */
export function groupsOf(mv: string): string[] {
  const m = MOVES[mv];
  if (!m) return [];
  return GROUPS.filter((g) => m.p.some((x) => g.muscles.includes(x))).map((g) => g.key);
}

/** Rest after a working set, in seconds. */
export const restOf = (mv: string): number => (MOVES[mv]?.heavy ? 120 : 60);

/** The tempo line for a card. */
export function tempoOf(mv: string): string {
  const m = MOVES[mv];
  if (!m) return '';
  const parts: string[] = [];
  if (m.iso) parts.push(`3 s down, ${m.pause ?? 1} s pause in the stretch`);
  else if (m.pause) parts.push(`${m.pause} s pause in the stretch`);
  if (m.squeeze) parts.push(`${m.squeeze} s squeeze at the top`);
  return parts.join(' · ');
}
