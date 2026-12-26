/**
 * One emblem for each god the Olympians chapter names, drawn in a 48 by 48 box
 * the way a black-figure painter would: a dark shape, with the details cut
 * through to the clay. Ink is `currentColor`, the cut lines are `--cut`.
 */
import { dancer } from './glyphs';

const f = (v: number) => +v.toFixed(1);
/** A leaf or a grain: pointed at both ends, `a` degrees from upright. */
const leaf = (x: number, y: number, len: number, wide: number, a: number) => {
  const r = (a * Math.PI) / 180, s = Math.sin(r), c = Math.cos(r);
  const p = (u: number, v: number) => `${f(x + u * c + v * s)} ${f(y + u * s - v * c)}`;
  return `M${p(0, 0)}Q${p(wide, len / 2)} ${p(0, len)}Q${p(-wide, len / 2)} ${p(0, 0)}Z`;
};
const fill = (d: string) => `<path fill="currentColor" d="${d}"/>`;
const line = (d: string, w = 2.4) => `<path fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" d="${d}"/>`;
const cut = (d: string, w = 1.1) => `<path fill="none" stroke="var(--cut)" stroke-width="${w}" stroke-linecap="round" d="${d}"/>`;
const dot = (x: number, y: number, r: number, c = 'var(--cut)') => `<circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/>`;

const ear = (side: number) => {
  const lean = side * 14;
  const at = (t: number) => [24 + side * (1 + t * 10.5), 45 - t * 37] as const;
  return Array.from({ length: 5 }, (_, i) => {
    const [x, y] = at(0.46 + i * 0.11);
    return leaf(x, y, 8, 3.6, lean - 30) + leaf(x, y, 8, 3.6, lean + 30);
  }).join('') + leaf(...at(0.98), 7, 3.2, lean);
};
/** The jagged harpe that Gaia made. */
const teeth = Array.from({ length: 15 }, (_, k) => {
  const a = ((-28 - k * 11.6) * Math.PI) / 180, r = k % 2 ? 11.6 : 14.2;
  return `${f(28 + r * Math.cos(a))} ${f(23 + r * Math.sin(a))}`;
}).join('L');

export const emblems = {
  Zeus: fill('M21 21H27V27H21Z') + fill('M24 22L21.6 14Q21.8 9 24 3Q26.2 9 26.4 14ZM22 21C15 19 11 13 13 5C15 11 18 14.5 23 16.5ZM26 21C33 19 37 13 35 5C33 11 30 14.5 25 16.5ZM24 26L21.6 34Q21.8 39 24 45Q26.2 39 26.4 34ZM22 27C15 29 11 35 13 43C15 37 18 33.5 23 31.5ZM26 27C33 29 37 35 35 43C33 37 30 33.5 25 31.5Z'),
  Hera: fill('M8 36C7.5 24 14 14 24 11C34 14 40.5 24 40 36C35 32.5 30 31.5 24 31.5C18 31.5 13 32.5 8 36ZM24 12L22 6.5A2.3 2.3 0 1 1 26 6.5ZM15.5 16L11.3 12.5A2.2 2.2 0 1 1 14.6 10.3ZM32.5 16L36.7 12.5A2.2 2.2 0 1 0 33.4 10.3Z') + cut('M12.5 31C14 23.5 18 18.5 24 16.5C30 18.5 34 23.5 35.5 31') + [[18, 26], [24, 23.5], [30, 26]].map(([x, y]) => dot(x!, y!, 1.7)).join(''),
  Poseidon: fill('M23 22H25V46H23ZM12 9L14.5 4L16.5 9C16 16 18.5 19.5 24 20C29.5 19.5 32 16 31.5 9L33.5 4L36 9C37 18.5 33 24 24 24C15 24 11 18.5 12 9ZM22.8 21V9L20.8 9.5L24 2.5L27.2 9.5L25.2 9V21Z'),
  Demeter: line('M24 45L14.5 12M24 45L33.5 12', 1.6) + fill(ear(-1) + ear(1)),
  Athena: fill('M14.5 14C12.5 23 14 32.5 19 38L16.5 41.5H22L23 39.5H25L26 41.5H31.5L29 38C34 32.5 35.5 23 33.5 14C34.2 11 33.8 8.5 33.5 6.5C30.5 8.8 27.5 9.3 24 9.3C20.5 9.3 17.5 8.8 14.5 6.5C14.2 8.5 13.8 11 14.5 14Z') + dot(19.3, 16, 4) + dot(28.7, 16, 4) + dot(19.7, 16, 1.7, 'currentColor') + dot(28.3, 16, 1.7, 'currentColor') + `<path fill="var(--cut)" d="M24 18.5L22.6 21.5L24 24L25.4 21.5Z"/>` + cut('M18.5 27Q21 31 21.7 36.5M24 27.5V37M29.5 27Q27 31 26.3 36.5'),
  Apollo: fill('M13.5 34C13.5 41.5 18.5 45 24 45C29.5 45 34.5 41.5 34.5 34C34.5 30.5 31 29.5 24 29.5C17 29.5 13.5 30.5 13.5 34ZM16.5 32C9.5 25 9.5 13.5 15.5 4.5L18.2 6C13.8 14 14 23.5 19.5 31ZM31.5 32C38.5 25 38.5 13.5 32.5 4.5L29.8 6C34.2 14 34 23.5 28.5 31Z') + fill('M10.5 9.5H37.5V12.5H10.5Z') + fill('M19.6 12H20.7V31H19.6ZM22 12H23.1V31H22ZM24.9 12H26V31H24.9ZM27.3 12H28.4V31H27.3Z') + cut('M18.5 38.5H29.5'),
  Artemis: fill('M15 4C18 8.5 27 9.5 32 16.5C35.5 21.5 35.5 26.5 32 31.5C27 38.5 18 39.5 15 44L13.3 42.5C16 37.5 24.5 36 29 30C31.5 26 31.5 22 29 18C24.5 12 16 10.5 13.3 5.5ZM13.8 5H14.9V43H13.8ZM7 23.2H40V24.8H7ZM39 20.3L46 24L39 27.7ZM9.5 23.5L6 20H2.5L5.5 24L2.5 28H6L9.5 24.5Z'),
  Ares: fill('M7.5 33C2.5 19 9 5 23 3C32 2 39 6 41.5 12C36 8.8 30 8 25 9C15 11 11 19 12.5 31.5ZM14.5 30C13 18.5 18 11.8 26 11.2C34.5 11 39 17.5 38.8 25L39 28.5L35 29.5L34.5 26C31 25.8 28.5 27 27.5 29.5C29.5 31.5 31 32.2 33.5 32.5C33 36.5 32.5 40 30.5 44.5C27 43.5 24 41 23 37.5C22 40.5 21.2 42 20 43.5L15.5 42C16.5 38 15.2 34 14.5 30Z') + `<path fill="var(--cut)" d="M27.5 22.5C29.5 20 34 20.2 36.3 22.8C33.5 25 30 25 27.5 22.5Z"/>`,
  Aphrodite: fill('M4.5 27C10.5 27.5 14 25 17.5 20.8C20.5 17 24.5 15.5 28 16.2C28.8 12 32.5 10.2 36 11.8C37.7 12.6 38.6 13.9 38.8 15.3L43.5 17L39 18.5C39.2 24.5 36.5 30.5 30.5 33.5C27.5 35 23.5 35 20.5 33.7L6.5 38.5C9.5 35.5 12.3 32.8 13.8 30.3C10.5 30.5 7 29.3 4.5 27Z') + line('M24.5 34L23.5 41M21.5 41H26M29 33.5L29.5 41M27.3 41H32', 1.5) + cut('M15.5 28.5C22 31 29 28 32.5 20M18.5 24.8C23 26.3 27.5 24 30 19.5') + dot(35, 15.6, 1),
  Hephaistos: fill('M9.5 32H38.5C36.5 36.7 32 37.3 29.5 37.8L28.5 41H33.5V45H14.5V41H19.5L18.5 37.8C13.5 37.3 10 36 9.5 32ZM28.3 2.7L41.9 11.3L38.7 16.3L25.1 7.7Z') + fill('M34.8 10.3L32.2 8.7L20.5 27.3L23.1 28.9Z'),
  Hermes: line('M24 23.4V45M24 23.4A5.8 5.8 0 1 1 24 11.8A5.8 5.8 0 1 1 24 23.4ZM16.8 3.5C16.8 9 19.5 11.8 24 11.8C28.5 11.8 31.2 9 31.2 3.5', 2.7) + dot(16.8, 3.6, 2.1, 'currentColor') + dot(31.2, 3.6, 2.1, 'currentColor'),
  Hestia: fill('M12.5 30.5H35.5V33.8H33.5V41H36.5V45H11.5V41H14.5V33.8H12.5ZM24 3C27 9.5 33.5 13.5 32.5 21C32 25.8 28.3 28.5 24 28.5C19.7 28.5 16 25.8 15.5 21C15.1 17 17.7 14.3 19.2 11C20.2 13.5 21 14.8 22 15.8C23.5 11.5 23.2 7 24 3Z') + `<path fill="var(--cut)" d="M24.2 26.5C21 24.8 21 21.5 23.4 18.5C24 21 27.5 22.5 24.2 26.5Z"/>`,
  Dionysos: fill('M12.5 13H35.5C35.8 22.5 32.8 28.8 26 30.8V38.5H31.5V43H16.5V38.5H22V30.8C15.2 28.8 12.2 22.5 12.5 13Z') + line('M13.5 14C7 6 3.5 12 5.5 20C7.3 27 12.5 29.3 17 28M34.5 14C41 6 44.5 12 42.5 20C40.7 27 35.5 29.3 31 28', 2.6) + cut('M15 18H33M16 21.5H32'),
  Kronos: fill(`M${teeth}L${f(28 + 16.6 * Math.cos((-196 * Math.PI) / 180))} ${f(23 + 16.6 * Math.sin((-196 * Math.PI) / 180))}A19 19 0 0 1 43.5 11.5Z`) + fill('M10.5 25L15.8 23.2L22.5 41.5L17.5 44.5Z'),
  Rhea: fill('M24 5C33 5 38 14 37.5 25C37 36 31.5 44 24 44C16.5 44 11 36 10.5 25C10 14 15 5 24 5Z') + cut('M14 12.5L37.3 25M11 20L35.5 34M12.5 30.5L30 41.5M34 12.5L10.9 25M37 20L12.5 34M35.5 30.5L18 41.5', 1.3),
  Alpheios: line('M5 15Q10 8.5 15 15T25 15T35 15T44 13.5M4 25Q9 18.5 14 25T24 25T34 25T44 24M5 35Q10 28.5 15 35T25 35T35 35T43 34', 3),
  Graces: [10.5, 24, 37.5].map((x) => `<path fill="currentColor" transform="translate(${x} 42) scale(.84)" d="${dancer}"/>`).join(''),
} as const;
export type Emblem = keyof typeof emblems;
