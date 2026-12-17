/**
 * How each movement is done: the form guide on its card, the muscles it is
 * counted against, how long to rest after it, and what demonstrates it.
 * Exercises in the program point here by `mv`; a movement that appears in
 * both versions is written once. The movements themselves arrive with the
 * program, behind Access (program.ts, loadProgram).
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

/**
 * A movement's demonstration, files under /artifacts/private/api/arete/media/.
 * `video` loops in the movement's dialog; `frames` is a start and an end
 * drawing, shown in turn, or a single picture; `credit` names their authors
 * and licences, as those licences require.
 */
export interface Media {
  video?: string;
  poster?: string;
  frames?: readonly string[];
  credit: string;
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
  /** A drawn figure (figure.ts), for a movement with no media. */
  demo?: Demo;
  /** Video and drawings from the exercise library, served behind Access. */
  media?: Media;
  setup: string;
  steps: readonly string[];
  avoid: readonly string[];
  /** Other exercises for the same target muscles, by name. One the program uses opens its own guide. */
  alt?: readonly string[];
}

/**
 * Every movement the program uses, by the id its exercises give as `mv`.
 * Empty until the program arrives (program.ts, loadProgram).
 */
export const MOVES: Record<string, Move> = {};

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
