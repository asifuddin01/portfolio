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
  { key: 'forearms', name: 'Forearms', muscles: ['forearms'] },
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
  gear: string;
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

/** The movements that can stand in for this one. */
export const altsOf = (mv: string): string[] =>
  (MOVES[mv]?.alt ?? []).flatMap((a) => (MOVES[a] ? a : (Object.keys(MOVES).find((k) => MOVES[k].name.toLowerCase() === a.toLowerCase()) ?? [])));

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
