/**
 * Small figures in the manner of Geometric vase painting, the pottery of about
 * 760 to 700 BCE, when the Greek epics were taking shape: triangle torsos, thin
 * waists, long legs, and no faces. Each is one path, feet at the origin, facing
 * right, about forty units tall, so a drawing can place it with a transform. All
 * the pieces wind the same way, so that overlaps fill instead of cancelling.
 */
const dot = (x: number, y: number, r: number) => `M${x - r} ${y}a${r} ${r} 0 1 1 ${2 * r} 0a${r} ${r} 0 1 1 ${-2 * r} 0Z`;
/** A limb: a thin stroke drawn as a filled strip, so one fill colours the lot. */
const limb = (w: number, ...p: [number, number][]) =>
  p.slice(1).map((b, i) => {
    const a = p[i]!;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const nx = (-(b[1] - a[1]) / l) * (w / 2), ny = ((b[0] - a[0]) / l) * (w / 2);
    const f = (v: number) => +v.toFixed(2);
    return `M${f(a[0] - nx)} ${f(a[1] - ny)}L${f(b[0] - nx)} ${f(b[1] - ny)}L${f(b[0] + nx)} ${f(b[1] + ny)}L${f(a[0] + nx)} ${f(a[1] + ny)}Z`;
  }).join('');

const leg = (x: number, lean = 0) =>
  `M${x} -19C${x + 4.6 + lean} -16.5 ${x + 4.4 + lean} -11.5 ${x + 2.6 + lean} -9C${x + 5 + lean} -6.8 ${x + 3.6 + lean} -3 ${x + 2.8 + lean} -1.3H${x + 6.6 + lean}V0H${x + 0.8 + lean}C${x + 1.6 + lean} -3 ${x + 1 + lean} -6.4 ${x + 0.8 + lean} -9C${x - 1.4 + lean} -12 ${x - 1.6} -16 ${x} -19Z`;
const torso = 'M-8.4 -32L8.4 -32L0.9 -17H-0.9Z';
const head = `${dot(0.4, -37.4, 3.1)}M1.4 -36.2L4.8 -35.2L1.6 -34.4Z${limb(2, [0, -35], [0, -31])}`;
const legs = leg(-1.6, -2.6) + leg(0.6, 1.4);

export const man = torso + head + legs + limb(1.7, [-8, -31.6], [-12, -24.5], [-6.5, -19.5]) + limb(1.7, [8, -31.6], [12, -24.5], [6.5, -19.5]);
/** Both arms thrown up. */
export const cheer = torso + head + legs + limb(1.7, [-8, -31.4], [-12.6, -37], [-9.6, -44]) + limb(1.7, [8, -31.4], [12.6, -37], [9.6, -44]);
/** One arm out in front, to carry or to point. */
export const reach = torso + head + legs + limb(1.7, [-8, -31.6], [-12, -24.5], [-6.5, -19.5]) + limb(1.7, [8, -31.6], [13, -27.5], [20, -30]);
/** A long hatched skirt in place of the legs. */
export const woman = torso + head + 'M-1.6 -17.6H1.6L7.4 0H-7.4Z' + limb(1.7, [-8, -31.6], [-12, -24.5], [-6.5, -19.5]) + limb(1.7, [8, -31.6], [13, -27.5], [19, -29]);
/** Hands up and out, to be joined with the next dancer's: set them 17 apart. */
export const dancer = torso + head + 'M-1.6 -17.6H1.6L7.4 0H-7.4Z' + limb(1.6, [-8, -31.6], [-10.8, -36.5], [-8.6, -42]) + limb(1.6, [8, -31.6], [10.8, -36.5], [8.6, -42]);
/** Both hands on a rope in front. Tip the figure backwards to make it haul. */
const haulArms = limb(1.7, [8, -31.6], [13, -27.4], [20, -28.6]) + limb(1.7, [-8, -31.6], [3, -26.4], [15, -28.6]);
export const haul = torso + head + legs + haulArms;
export const haulWoman = torso + head + 'M-1.6 -17.6H1.6L7.4 0H-7.4Z' + haulArms;
/** Horned and heavy: the ox. */
export const ox =
  'M-18 -24C-12 -26.4 -4 -25 2 -24.4C6 -24.8 9 -27.4 11.6 -29.6C13 -31.4 15.6 -32 17.6 -31C20.6 -29.4 23.4 -25.6 25 -22.4L22.8 -20.4C20.4 -21.8 18.4 -22.4 16.6 -22.2C15.8 -19 14.6 -16.6 13 -15.2' +
  'L13.8 -8.4L12.8 -1.3H16V0H10.6L11.2 -8.6L9.2 -13.8L8 -8.6L6.8 -1.3H10V0H4.6L5.2 -8.6L3.6 -14.2C-2 -13.4 -7 -13.6 -10.8 -14.4L-10 -8.8L-12 -5.4L-11.6 -1.3H-8.4V0H-13.8L-14.2 -5.8L-13.4 -9.4L-15 -13.6L-17 -8.8L-18.8 -5.4L-18.2 -1.3H-15V0H-20.4L-21 -5.8L-19.4 -10.2L-19.4 -18Z' +
  limb(1.5, [-18, -24], [-22.4, -18], [-22.6, -7]) + 'M12.6 -29.4C10.4 -32 10 -36 12.4 -39.6C12.6 -36.2 13.8 -33.6 16.2 -31.6ZM16.8 -31C18.6 -33.4 21.6 -34.4 25.2 -33.2C22.4 -32.6 20.4 -31.2 19 -29.4Z';
/** Mane, open jaws, and a tail over the back. */
export const lion =
  'M-17 -21.4C-11 -23.4 -5 -21.6 0 -21.2C3 -24.6 5.6 -29.2 9.6 -31.6C12.6 -33.4 17 -33.4 19.4 -31.4L24.6 -29.8L25.2 -27.4L20.8 -27.2L24.4 -24.4L22.8 -22.8C20.4 -22.4 18.6 -22 17.2 -20.6C16.8 -17.6 15.2 -15.6 13.4 -14.4' +
  'L15 -7.6L14.2 -1.6L18 -1.3V0H11.6L12 -7.6L9.4 -13.4L8.6 -7.4L8 -1.6L11.6 -1.3V0H5.4L5.6 -7.6L3.2 -13.4C-2 -12.8 -7 -13.4 -10.4 -14.4L-9.2 -9L-11.8 -5L-11.2 -1.6L-7.6 -1.3V0H-13.6L-14.2 -5.4L-13 -9.4L-14.8 -13.6L-16.6 -9L-18.8 -5L-18.2 -1.6L-14.6 -1.3V0H-20.6L-21.2 -5.4L-19.2 -10.4L-19 -16.6Z' +
  limb(1.4, [-17, -21], [-21.6, -24], [-23, -31], [-18.6, -36], [-13.6, -34]) + dot(-12.6, -34.4, 2);
/** One round eye, for the Cyclopes. Draw the eye itself on top. */
export const cyclops = torso + dot(0.4, -38.6, 4.6) + limb(2.2, [0, -35], [0, -31]) + legs + limb(1.9, [-8, -31.4], [-12.6, -37], [-9.6, -44]) + limb(1.9, [8, -31.4], [12.6, -37], [9.6, -44]);
/** A Hundred-Hander, with the hands it has room for. */
export const hundredHands =
  torso + legs + [-2.8, 0.4, 3.6].map((x, i) => dot(x, -37.4 - (i === 1 ? 2.4 : 0), 2)).join('') +
  Array.from({ length: 7 }, (_, i) => limb(1.1, [-7.6, -31 + i * 0.4], [-13.5 + i * 0.5, -42 + i * 4.6], [-17 + i * 0.6, -45 + i * 6])).join('') +
  Array.from({ length: 7 }, (_, i) => limb(1.1, [7.6, -31 + i * 0.4], [13.5 - i * 0.5, -42 + i * 4.6], [17 - i * 0.6, -45 + i * 6])).join('');
/** The notched "Dipylon" shield, two spears and a crest. */
export const warrior =
  head + legs + 'M0.4 -40.6C-3 -45.4 -8.6 -44 -10 -39.4C-7 -41.6 -3.4 -41.2 -1.8 -38.8Z' +
  'M-10 -33C-6 -35.2 6 -35.2 10 -33C10 -29.4 3.4 -27.4 3.4 -25C3.4 -22.6 10 -20.6 10 -17C6 -14.8 -6 -14.8 -10 -17C-10 -20.6 -3.4 -22.6 -3.4 -25C-3.4 -27.4 -10 -29.4 -10 -33Z' +
  limb(0.9, [-14.5, 0], [-11, -50]) + 'M-12.3 -49L-10.9 -56L-9.7 -49Z';
/** Long-legged, thin-waisted, the way Geometric painters drew them. */
export const horse =
  'M-17 -22C-14 -25.6 -8 -24 -4 -23.2C1 -22.4 6 -23.6 9 -27L13.4 -36.6L14.4 -40.4L16.4 -37.6C19 -36.6 22.4 -32.6 24 -29.4L22.2 -27.8C19.6 -29.8 17.6 -30.4 16 -30.4C15.4 -26 14.6 -22 12.4 -19.6' +
  'L13.6 -11.4L12.4 -1.3H15.6V0H10.4L11.2 -11L8 -18.4L7.4 -11L6 -1.3H9.2V0H4L5 -11L3.4 -18.2C-2 -17.6 -7 -18 -10.4 -18.6L-9.6 -12L-12 -7L-11.6 -1.3H-8.4V0H-13.4L-14 -7.4L-13 -12.4L-14.8 -17.4L-17 -11.8L-18.8 -7L-18.2 -1.3H-15V0H-20L-20.8 -7.4L-19 -13L-18.6 -19.4Z' +
  limb(1.6, [-17, -22], [-21, -17], [-22, -5]);
/** An oared ship with a ram and a high curved stern, some sixty units long. */
export const ship =
  'M-28 -9C-32 -13 -33.4 -19 -29.6 -24C-30.4 -18.6 -28 -14.4 -24 -12.4H20C22 -15 22.6 -19 21.4 -23C25 -20 26 -15.4 25 -11L34 -7.6L25 -6.6C22 -3.4 18 -3 14 -3H-18C-23 -3 -26 -5.4 -28 -9Z' +
  Array.from({ length: 10 }, (_, i) => limb(0.8, [-18 + i * 4, -8], [-21 + i * 4, 3])).join('');
export const mast = limb(1.4, [2, -12], [2, -40]) + 'M-13 -38.6H17C15 -32 15.4 -24 18 -17.6H-14C-11.4 -24 -11 -32 -13 -38.6Z';
