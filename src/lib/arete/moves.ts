/**
 * How each movement is done: the form guide on its card, the muscles it is
 * counted against, how long to rest after it, and what demonstrates it.
 * Exercises in the program point here by `mv`; a movement that appears in
 * several cycles is written once. The movements themselves arrive with the
 * program, behind Access (program.ts, loadProgram).
 *
 * Muscles: `p` is what the set counts toward in the weekly volume, the way the
 * program counts it ("16 chest sets"); `s` is also worked, shown, not counted.
 */
import type { Exercise } from './program.ts';

export type Muscle =
  | 'chest' | 'front-delt' | 'side-delt' | 'rear-delt' | 'biceps' | 'triceps' | 'forearms'
  | 'neck' | 'traps' | 'lats' | 'upper-back' | 'lower-back' | 'abs' | 'obliques'
  | 'glutes' | 'quads' | 'hamstrings' | 'adductors' | 'abductors' | 'calves' | 'tibialis';

export const MUSCLE_NAMES: Record<Muscle, string> = {
  chest: 'Chest', 'front-delt': 'Front delts', 'side-delt': 'Side delts', 'rear-delt': 'Rear delts',
  biceps: 'Biceps', triceps: 'Triceps', forearms: 'Forearms', neck: 'Neck', traps: 'Traps', lats: 'Lats',
  'upper-back': 'Upper back', 'lower-back': 'Lower back', abs: 'Abs', obliques: 'Obliques',
  glutes: 'Glutes', quads: 'Quads', hamstrings: 'Hamstrings', adductors: 'Adductors',
  abductors: 'Abductors', calves: 'Calves', tibialis: 'Tibialis',
};

/** What weekly volume is tallied under. A set counts once per group. `area` is the part of the body, and with it the colour. */
export const GROUPS: readonly { key: string; name: string; area: string; muscles: readonly Muscle[] }[] = [
  { key: 'chest', name: 'Chest', area: 'chest', muscles: ['chest'] },
  { key: 'back', name: 'Back', area: 'back', muscles: ['lats', 'upper-back', 'lower-back'] },
  { key: 'traps', name: 'Traps', area: 'back', muscles: ['traps'] },
  { key: 'neck', name: 'Neck', area: 'back', muscles: ['neck'] },
  { key: 'front-delt', name: 'Front delts', area: 'shoulders', muscles: ['front-delt'] },
  { key: 'side-delt', name: 'Side delts', area: 'shoulders', muscles: ['side-delt'] },
  { key: 'rear-delt', name: 'Rear delts', area: 'shoulders', muscles: ['rear-delt'] },
  { key: 'biceps', name: 'Biceps', area: 'arms', muscles: ['biceps'] },
  { key: 'triceps', name: 'Triceps', area: 'arms', muscles: ['triceps'] },
  { key: 'forearms', name: 'Forearms', area: 'arms', muscles: ['forearms'] },
  { key: 'quads', name: 'Quads', area: 'legs', muscles: ['quads'] },
  { key: 'hamstrings', name: 'Hamstrings', area: 'legs', muscles: ['hamstrings'] },
  { key: 'hips', name: 'Glutes and hips', area: 'legs', muscles: ['glutes', 'adductors', 'abductors'] },
  { key: 'calves', name: 'Calves', area: 'legs', muscles: ['calves'] },
  { key: 'tibialis', name: 'Tibialis', area: 'legs', muscles: ['tibialis'] },
  { key: 'abs', name: 'Abs', area: 'core', muscles: ['abs', 'obliques'] },
];

/** What a movement is done with, for the buttons that narrow a list of them. */
export const TOOLS = [
  ['machine', 'Machine'], ['cable', 'Cable'], ['smith', 'Smith machine'], ['dumbbell', 'Dumbbell'], ['barbell', 'Barbell'], ['plate', 'Plate'], ['body', 'Bodyweight'],
] as const;
export type Tool = (typeof TOOLS)[number][0];

/** The demonstration: a pattern in figure.ts and what varies it. */
export interface Demo {
  p: string;
  [option: string]: string | number | boolean;
}

/**
 * A movement's demonstration, files under /artifacts/private/api/arete/media/.
 * `video` loops in the movement's dialog; `frames` is a start and an end
 * drawing, shown in turn, or a single picture, which moves by itself where it
 * is an animation (oe-); `credit` names their authors and licences, as those
 * licences require.
 */
export interface Media {
  video?: string;
  poster?: string;
  frames?: readonly string[];
  credit: string;
}

/** What is the same wherever a movement is trained: its name, how its weight goes up, its start weight, a hint. */
export type Shared = Pick<Exercise, 'name' | 'k' | 'base' | 'hint' | 'each' | 'ref' | 'rir'>;

export interface Move extends Shared {
  /** A machine takes some of the body's weight off (kind `as`). */
  help?: true;
  /** Names it had before. A day the owner changed stores the name it saw. */
  was?: readonly string[];
  gear: string;
  /** What `gear` comes down to. An older program does not say. */
  tool?: Tool;
  p: readonly Muscle[];
  s?: readonly Muscle[];
  /** Isolation: 3 seconds down, a 1-second pause in the stretch. */
  iso?: true;
  /** A heavy compound lift: it rests longer (restOf). */
  heavy?: true;
  /** Seconds of the negative, held at the contraction and in the stretch, where the program asks. */
  down?: number;
  squeeze?: number;
  pause?: number;
  /** A drawn figure (figure.ts), for a movement with no media. */
  demo?: Demo;
  /** Video and drawings from the exercise library, served behind Access. */
  media?: Media;
  /** The intended emphasis; what it should feel like, and what else works to hold it together. */
  aim?: string;
  feel?: string;
  also?: string;
  setup: string;
  /** The grip, stance or seat: the one used here, and what each of the others would change. */
  hold?: { of: string; use: string; or?: readonly (readonly [name: string, change: string])[] };
  /** The rep in its parts, in the order they come: "Lower", "Stretch", "Press", "Squeeze", and how. */
  cues?: readonly (readonly [part: string, how: string])[];
  /** The rep in a program from before its parts were named. */
  steps?: readonly string[];
  avoid: readonly string[];
  /** Other exercises for the same target muscles, by key; in the older program by name. */
  alt?: readonly string[];
}

/**
 * Every movement the program uses, by the id its exercises give as `mv`.
 * Empty until the program arrives (program.ts, loadProgram).
 */
export const MOVES: Record<string, Move> = {};
/** Whether a movement is one the owner made on the page (program.ts, Own). */
export const isOwn = (mv: string): boolean => mv.startsWith('own-');

/** The movements its guide names to stand in for this one. */
export const altsOf = (mv: string): string[] =>
  (MOVES[mv]?.alt ?? []).flatMap((a) => (MOVES[a] ? a : (Object.keys(MOVES).find((k) => MOVES[k].name.toLowerCase() === a.toLowerCase()) ?? [])));

let edition = 0;
/** A movement came, changed or went without another program: what was worked out from all of them is stale. */
export const movesChanged = (): void => void edition++;
/** Worked out once for a movement, and again when another program, or the owner, brings other ones. */
const once = <T>(work: (m: Move, mv: string) => T) => {
  let kept = new WeakMap<Move, T>();
  let of = edition;
  return (mv: string): T => {
    if (of !== edition) [kept, of] = [new WeakMap(), edition];
    const m = MOVES[mv];
    if (!kept.has(m)) kept.set(m, work(m, mv));
    return kept.get(m)!;
  };
};
/** The words of a name that say what is done and not with what: "press", "row", "fly". */
const wordsOf = once((m) => new Set(m.name.toLowerCase().match(/[a-z]{3,}/g)?.filter((w) => !/^(barbell|dumbbell|cable|machine|smith|bar|bodyweight|weighted|plate|loaded|arm|leg|grip|the|for|and|with|seated|standing|lying|kneeling)$/.test(w))));
/** How many of those words two movements share: a hammer curl is closer to another hammer curl than to any curl. */
export const inName = (a: string, b: string): number => [...wordsOf(a)].filter((w) => wordsOf(b).has(w)).length;
/** How much two lists have in common, 0 to 1. */
const alike = <T>(a: readonly T[], b: readonly T[]): number => {
  const both = a.filter((x) => b.includes(x)).length;
  return both / (a.length + b.length - both || 1);
};

/**
 * Everything that can stand in for a movement, the closest first: the owner's
 * own, what its guide names, then the rest that train its main muscle, and lifts
 * of the same kind, several joints or one, whose own main muscle is among its others.
 * Closest is the same main muscle first of all, then the same muscles, the
 * same kind, and a name in common.
 */
export const swapsFor = once((m, mv): string[] => {
  const main = (x: Move) => (x.p.length ? x.p : (x.s ?? [])); // a hold of the deep core has only helpers
  const all = (x: Move) => [...x.p, ...(x.s ?? [])];
  const score = (k: string): number => {
    const x = MOVES[k];
    const kind = !x.iso === !m.iso;
    if (!main(x).includes(main(m)[0]) && !(kind && main(m).includes(main(x)[0]))) return 0;
    return (main(x)[0] === main(m)[0] ? 2.5 : 0) + 3 * alike(main(m), main(x)) + (kind ? 1.5 : 0) + alike(all(m), all(x)) + inName(mv, k);
  };
  const named = altsOf(mv);
  const rest = Object.keys(MOVES).filter((k) => k !== mv && !named.includes(k)).map((k) => [k, score(k)] as const).filter(([, n]) => n)
    .sort((a, b) => b[1] - a[1] || MOVES[a[0]].name.localeCompare(MOVES[b[0]].name)).map(([k]) => k);
  return [...rest.filter(isOwn), ...named, ...rest.filter((k) => !isOwn(k))];
});

/** The muscles a movement's sets count toward. */
export const musclesOf = (mv: string): readonly Muscle[] => MOVES[mv]?.p ?? [];
/** The muscle group keys a movement's sets count toward, each once. */
export function groupsOf(mv: string): string[] {
  const m = MOVES[mv];
  if (!m) return [];
  return GROUPS.filter((g) => m.p.some((x) => g.muscles.includes(x))).map((g) => g.key);
}

/** Hack squats, leg presses, lunges, the hip thrust machine: no barbell on the back, and as hard to come back from. */
const bigLeg = (m: Move): boolean => !m.iso && m.k !== 'bw' && !!m.s?.length && (m.p[0] === 'quads' || m.p[0] === 'glutes');

/**
 * Rest after a working set, in seconds: what the program asks for, else 90,
 * half a minute more on a heavy lift or a big one for the legs, and more again
 * at eight reps or fewer, where resting is what lets the weight stay heavy:
 * three minutes on those, two on anything else. Half a minute less where one
 * side rests while the other works.
 */
export const restOf = ({ mv, hi, rest }: Pick<Exercise, 'mv'> & Partial<Pick<Exercise, 'hi' | 'rest'>>): number => {
  const m = MOVES[mv];
  const low = (hi ?? 99) <= 8;
  return rest ?? (m && (m.heavy || bigLeg(m)) ? (low ? 180 : 120) : low ? 120 : 90) - (m?.each ? 30 : 0);
};
/** The same in words. */
export const restText = (sec: number): string =>
  `${sec % 60 === 0 ? `${sec / 60} min` : sec > 120 && sec % 60 === 30 ? `${(sec - 30) / 60}½ min` : `${sec} s`} rest`;

/** The tempo line for a card. */
export function tempoOf(mv: string): string {
  const m = MOVES[mv];
  if (!m) return '';
  const down = m.down ?? (m.iso ? 3 : 0);
  const pause = m.pause ?? (m.iso ? 1 : 0);
  return [down && `${down} s negative`, pause && `${pause} s pause in the stretch`, m.squeeze && `${m.squeeze} s squeeze`].filter(Boolean).join(' · ');
}
