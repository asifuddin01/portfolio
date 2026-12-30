/**
 * The muscles of the body, from the front and from behind: what the Progress
 * page fills up as the week's sets are done, and what a movement's own page
 * shows it works.
 *
 * Drawn here rather than borrowed, by hand, on a figure eight heads tall. Only
 * its left side is written down, seen as the reader's right: `x` runs out from
 * the middle and `y` down from the crown, and the page turns it over for the
 * other. An outline is a list of points with a smooth line through them, and a
 * corner where a point ends in `!`. The fibres run from one edge of a muscle
 * to another, `[from, to, how many, how far they bow out]`, and stop where it
 * does.
 */
import type { Muscle } from './moves.ts';

export type View = 'front' | 'back';
type P = [number, number, boolean?];
type Fan = [from: string, to: string, n: number, bow?: number];
interface Piece {
  /** The muscle it counts as; without one, a part of the body no set is counted for. */
  m?: Muscle;
  /** Its name in anatomy. */
  n: string;
  d: string;
  f?: Fan[];
}
/** A piece as it is drawn: its outline, its fibres, and from where to where it reaches down the body. */
export interface Part {
  m?: Muscle;
  n: string;
  d: string;
  f: string;
  y: [top: number, bottom: number];
}
export interface Body {
  /** The head, and one side of what lies under the muscles. */
  head: string;
  side: string[];
  /** Between the fingers and the toes. */
  creases: string;
  parts: Part[];
}

const HEAD = '0,4 10,5.6 17.2,12 19.8,24 18.8,37 15.4,49 9.4,57.4 0,60.8 -9.4,57.4 -15.4,49 -18.8,37 -19.8,24 -17.2,12 -10,5.6';
const EAR = '18.6,28 21.8,27.4 22.6,32 21,38.6 18.2,41.4';
const TRUNK = '-0.8,50! 11.4,50 12,58 13,66 17,72.4 27,77.4 40,81.4 50,84.5! 54,100 51,118 50.4,128 51.2,138 49.4,150 45.2,164 40,178 36.8,190 36.4,200 38.6,212 42.6,224 46.8,238 49.8,254 51,272 49.6,292 45.8,312 41.2,328 38.8,340 38.4,350 40.8,362 43.4,376 42.8,392 39.2,408 34.8,422 32.8,432';
const LEG = '21.4,432 21.2,424 19.4,412 16.2,396 13.8,380 13.4,366 15.4,352 16,340 14,326 10.4,310 6.8,292 3.8,272 1.8,252 0.6,238 -0.8,236!';
const FOOT = { front: '33.4,440 37,446 41.4,452.6 41.8,456.4 39.6,458.4 36.4,459.4 32.8,460.2 28.6,460.8 22.4,460.8 18.6,457.6 18.6,452.6 20.2,446 21.4,438', back: '33.4,440 36.4,448 38.2,455 36.6,459.2 31.6,460.8 23.6,460.8 18.8,458.6 18.4,452 20.6,442' };
const ARM = '50,84.5! 60,87.4 68.6,94 73.7,104 75.2,116 73.9,128 73.7,140 76.6,152 77.8,164 76.4,175 76.4,184 79.8,193 84.8,204 87.2,217 86.2,231 83.8,245 82.2,256';
const HAND = '84.4,264.6 90.2,270.4 95.4,278.6 97,285.4 95,288 91.6,285 89,281.6 89.8,292 89.6,302 87.6,306 85.5,303.4! 85,309 82.8,312 80.9,308.6! 80.2,311 77.8,311.2 76.5,306.4! 75.4,305 73.2,301.6 71.8,292 70.6,280 69.8,267';
const INNER = '68.4,255 65.8,242 62.2,228 59.8,214 58.8,200 59.4,190 59.2,180 56.4,168 53.4,154 51.4,140 50.4,128 49.6,112!';

const FRONT: Piece[] = [
  { m: 'neck', n: 'Sternocleidomastoid', d: '11.6,55! 12.6,62 11.2,72 6.6,80.6 2,85! 4.2,76 7.6,65', f: [['10,60 12,60', '4,81 5.6,80', 2, 1]] },
  { m: 'traps', n: 'Upper trapezius', d: '13.8,64.6! 17.8,71.6 27,76.6 38,80.4 47.4,83.2! 36,83.6 25,83 17,79.8 13.4,73', f: [['14,68 15,76', '46,83 38,83', 3, -2]] },
  { m: 'chest', n: 'Pectoralis major, upper part', d: '1.6,89! 10,87 22,86.4 35,87 43,88.4! 49,95.6 53,105.4! 44,103.8 32,102.4 18,102.2 1.6,103.2!', f: [['3,90 3,102', '44,91 51,103', 4, -2]] },
  { m: 'chest', n: 'Pectoralis major', d: '1.6,105! 18,104 32,104.2 44,105.6 53,107.6! 52.2,114.4 49,121.4 42.6,128.2 32.8,133.2 21,134.8 10,133.2 1.6,128.6!', f: [['2.4,106 6,132', '52,108 48,120', 7, 5]] },
  { m: 'front-delt', n: 'Front deltoid', d: '44.8,87.2! 52,86.8 57.6,91.8 61,102 62,114 62.6,126 65.4,137.4! 59.4,128 56.2,117 54.4,106.4 50.8,96.8', f: [['47,88 56,91', '64,134 65,136', 4, -3]] },
  { m: 'side-delt', n: 'Side deltoid', d: '54.2,87! 61,88.6 68,94.2 72.6,104 74,116 72.4,127.4 67.2,137.2! 64.3,126 63.7,113 62.5,101 59.2,91.4', f: [['58,89 68,95', '66.6,134 68,134', 4, -4]] },
  { m: 'biceps', n: 'Biceps, short head', d: '54.2,122! 58.2,129 60.6,139 61.7,151 62.2,163 63.1,175 62.6,181.4! 59.2,173.6 56.2,163.4 54.2,152 52.8,139 52.6,129', f: [['54,125 58,130', '61.6,178 62.6,178', 3, 1]] },
  { m: 'biceps', n: 'Biceps, long head', d: '60.6,131! 64.8,137.8 68.8,146 70.7,156 70,166 67.2,175 64.7,181.6! 64.4,172 63.7,160 62.5,146', f: [['62,134 66,141', '64.8,178 65.8,176', 3, -2]] },
  { m: 'triceps', n: 'Triceps, outer head', d: '69.6,139.2! 73.4,144.4 76.2,153 76.9,164 75.4,173.6 72.8,179! 71.9,171 72.5,161 71.8,149.6', f: [['71,143 74,147', '73,175 74.4,172', 2, -1]] },
  { m: 'forearms', n: 'Brachioradialis', d: '73.6,180! 77.6,187.4 82.8,198 85.6,210 85.2,223 82.8,236 80.8,246! 79.8,232 78.2,217 75.2,203 71.6,190.4', f: [['74,184 77,189', '80.6,240 81.4,238', 3, -3]] },
  { m: 'forearms', n: 'Wrist flexors', d: '66.6,185.4! 70.4,191.8 74.2,204 77,218 78.5,232 79.2,246 77.8,253! 74.6,242 71.4,228 68.4,213 66.2,199', f: [['67,189 70,194', '77.4,248 78.6,246', 3, -2]] },
  { m: 'forearms', n: 'Flexor carpi ulnaris', d: '61.2,189! 64.6,190.8 66,203 68.4,217 71.4,231 74.8,245 75.6,253.6! 71.6,251.8 67.8,240.4 64.2,227 61.6,213 60.6,200', f: [['61.6,192 64.4,193', '73.6,250 75,250', 2, 1]] },
  { n: 'Serratus anterior', d: '49.4,124.4! 50.2,130.8 46,135 40.8,136.6! 43.4,130.4' },
  { n: 'Serratus anterior', d: '50,133.2! 49.8,140.4 45,144.8 39.4,146.2! 42.2,139.4' },
  { n: 'Serratus anterior', d: '49.2,143! 48.2,150 43.4,154.2 37.2,155.4! 40.4,148.8' },
  { m: 'obliques', n: 'External oblique', d: '25.4,140.4! 32,139.2 38.6,137.4! 38,146.6 35.2,157.4 45.2,156.4! 42.8,168 38.8,180 36.2,191 36.2,201.6 38.4,210.4! 31,214.4 25,216.6! 22.8,206 22.1,192 22.4,177 23.4,163 23.6,150', f: [['38,140 36,154', '24,146 24,164', 3, 1], ['44,158 37,208', '23,168 25,215', 7, 1.5]] },
  { m: 'abs', n: 'Rectus abdominis', d: '1.3,131.4! 9.6,135.8 18.4,137.4 21.9,141.6 21.4,148 18.6,152.6 10,153.5 2.8,153 1.3,149 1.3,140' },
  { m: 'abs', n: 'Rectus abdominis', d: '2.8,155.4 10,155.9 18,155.1 20.9,159.4 20.6,166.6 18,171.2 10,172 2.8,171.5 1.3,167 1.3,160' },
  { m: 'abs', n: 'Rectus abdominis', d: '2.8,173.8 10,174.3 17.6,173.7 20.2,178 19.9,185.4 17.4,189.8 10,190.5 2.8,190 1.3,186 1.3,178' },
  { m: 'abs', n: 'Rectus abdominis, lower part', d: '2.8,192.2 10,192.7 17.2,192.2 19.9,197 19.4,206 16.8,216 12.4,224.4 7,231 1.4,235! 1.3,215 1.3,197', f: [['4,195 17,195', '3,231 9,226', 3, 0]] },
  { m: 'abductors', n: 'Tensor fasciae latae', d: '39.8,213! 43.6,224.4 47.6,238 49.6,253! 44.2,247.4 40.2,236 37.4,223.4!', f: [['39,217 41,219', '48,250 49,250', 2, 0]] },
  { m: 'adductors', n: 'Adductors', d: '2.4,240! 12,234.4 23,226.4 30.6,221.6! 26.2,238 19.8,254.4 14.4,272 10.8,291 9.7,302.6! 6.6,288 4,270 2.4,254', f: [['4,241 28,225', '9.2,298 10,298', 6, 3]] },
  { m: 'quads', n: 'Sartorius', d: '35.4,217.6! 37.4,224.6 33.4,238 27.2,254 20.8,272 15.9,292 13.8,310 14.4,326! 11.4,311 12.4,293.4 17,273.6 22.8,255.6 28.6,239.4 32.4,226' },
  { m: 'quads', n: 'Rectus femoris', d: '36.6,232! 40.2,244 41.8,260 40.6,278 36.6,296 31.6,310 28.6,317.6! 25.6,306 24.2,290 25.4,272 29.2,254 33.2,240', f: [['36.4,235', '28.8,314', 1], ['34.6,240', '28,309', 1, 2.6], ['38,240', '29.8,310', 1, -2.6]] },
  { m: 'quads', n: 'Vastus lateralis', d: '42.6,250! 47.8,258 49.7,273 48.3,292 44.7,311 39.8,325 35.6,330! 33.8,321 36.8,308 40.8,292 43,274 43.2,260', f: [['43.8,256 47.6,262', '36,325 37,324', 3, -2.6]] },
  { m: 'quads', n: 'Vastus medialis', d: '22.6,284! 23.2,296 25.4,309 27.4,319 25,329 19.4,333.2 15.6,327.4! 15.2,312 17,297 19.8,287', f: [['21,290 23,300', '17,326 23,330', 4, 2]] },
  { n: 'Kneecap', d: '27.4,331.8 32.4,334 34,339.6 31.8,345.6 27.4,348 23,345.6 20.8,339.6 22.4,334' },
  { m: 'tibialis', n: 'Tibialis anterior', d: '30.8,353! 34.8,361 37.2,374 36.8,389 33.6,406 29.6,421 27.8,430! 27.2,414 27.6,396 28.2,376 29.2,364', f: [['30.4,358 34,362', '28.2,424 29,421', 3, -2]] },
  { m: 'calves', n: 'Calf, outer side', d: '37.6,351! 41.2,363 42.8,377 42,391 38.8,405 35.4,415.4! 37.2,400 39,386 39,372 37,360', f: [['38,355 41,364', '36,411 37,409', 2, -1]] },
  { m: 'calves', n: 'Gastrocnemius, inner head', d: '17.2,352! 21.6,358 24,370 23.8,384 21.6,396 19.4,401! 16.2,391 14.6,379 14.6,365', f: [['17,356 21,360', '18.8,396 20,396', 3, 1]] },
  { m: 'calves', n: 'Soleus', d: '24.4,388! 25,400 24.4,413 23,421! 21.1,411 20.2,403 22.6,397' },
];
const BACK: Piece[] = [
  { m: 'neck', n: 'Splenius capitis', d: '5.8,56.2! 11.4,53.6! 12.2,60 13,66 15.6,70.6! 12.2,67.6 8.6,63', f: [['7.4,57 10.6,55.6', '12.8,67 14,68.4', 2, 1]] },
  { m: 'traps', n: 'Upper trapezius', d: '1.2,56! 4.2,58 7.2,63.8 11.6,69.2 18,73.2 27,77.4 39,81.6 49.4,84.8! 41,89.6 30,92.8 18,94.4 8,95 1.2,95!', f: [['2,60 2,93', '46,85 40,89', 6, 5]] },
  { m: 'upper-back', n: 'Middle and lower trapezius', d: '1.2,97! 9,97 20,96.4 31,94.6 40.4,91.8! 34,98.6 26,107 19.6,119 14,133 8,147 1.2,161!', f: [['2,99 2,156', '38,93.6 21,115', 8, -2]] },
  { m: 'rear-delt', n: 'Rear deltoid', d: '43.6,90.4! 51,87.4 57.6,89.4 62.6,96 65.6,107 66.8,120 67.6,133.6! 62,124 56.4,112 50,100.6', f: [['46,91 58,91', '66,129 67.4,130', 5, -3]] },
  { m: 'side-delt', n: 'Side deltoid', d: '59.6,88.3! 67.6,93.8 72.8,103.6 74.3,116 72.8,128 69.2,136! 68.7,122 67.6,108 64.6,96', f: [['62,90 68,95', '69,132 70,132', 3, -3]] },
  { m: 'upper-back', n: 'Infraspinatus', d: '41.6,93.6! 48,101.4 53.6,110.6! 47.6,116 38,119.6 28,120 22,118.6! 27.6,108.6 34,100.4', f: [['40,96 25,117', '51,107 52,112', 5, -2]] },
  { m: 'upper-back', n: 'Teres major', d: '54.8,112.6! 57.4,121! 50,127.8 40,131 29.6,130.6 20.4,122.6! 30,121.8 40,121.2 48.6,117.6', f: [['26,124 32,130', '54,115 56,120', 3, 2]] },
  { m: 'lats', n: 'Latissimus dorsi', d: '18.8,124.6! 29,132.4 40,133 50,130 53,126.6! 52,138 49.8,150 45.4,164 39.8,178 33.4,190 26,200.6 20,207! 17.6,194 13.6,178 9.4,163 8,152! 13,138.6', f: [['12,146 19.6,203', '46,133 52,130', 9, -7]] },
  { m: 'lower-back', n: 'Erector spinae', d: '1.2,166! 6.6,155.4! 11.6,171 15.4,187 17.8,203 17,212.6 10,217.6 1.2,222!', f: [['3,166 9,166', '3,217 15,211', 4, 0]] },
  { m: 'obliques', n: 'External oblique', d: '40.4,180! 37.2,190.6 37,201 38.8,210.2! 31.4,210.6 22.4,211! 27.8,202.4 34.6,192', f: [['38.6,186 37,207', '30,200 25,210', 4, 0]] },
  { m: 'abductors', n: 'Gluteus medius', d: '22,213.4! 31,212.6 39.6,212.8! 43.6,222.4 47.2,235 48.8,246! 41.6,236.2 33,226.8 24.6,220.4', f: [['25,214.6 38,214', '44,238 48,241', 5, -1]] },
  { m: 'glutes', n: 'Gluteus maximus', d: '1.4,226! 8,220 17,217.4 24,222.4 32.6,229.6 41,239 47.8,250 47.8,262 41.6,271 31,276 19,277.2 8.6,274 1.4,266!', f: [['4,226 4,266', '44,247 42,268', 8, -3]] },
  { m: 'adductors', n: 'Adductor magnus and gracilis', d: '4.6,276.6! 11.8,279! 13.4,297 15,315 15.9,333! 12,317 8.2,299', f: [['7,280 11,281', '14.6,325 15.4,325', 2, 0]] },
  { m: 'hamstrings', n: 'Semitendinosus', d: '13.6,279.4! 21,280.8 27,280! 28.6,297 29.4,314 26.6,329 22,341 18,347! 17.6,331 16.6,313 14.8,296', f: [['16,282 25,282', '18.6,342 20.6,340', 4, 2]] },
  { m: 'hamstrings', n: 'Biceps femoris', d: '29,279.2! 38,275.8 44.8,270.2! 47,284 45.8,300 42.4,316 39.6,330 37.8,343! 33.6,333 31.4,317 30.4,298', f: [['32,280 43,275', '36.4,336 38,336', 5, -2]] },
  { m: 'quads', n: 'Vastus lateralis', d: '47.6,266! 50.2,280 48.9,296 45.7,312 42,326! 44.2,311 47.2,296 48.4,282' },
  { m: 'calves', n: 'Gastrocnemius, outer head', d: '28.4,351! 34.4,349 39.6,356 42.9,368 42.8,381 39,392.6 33,396.4 28.6,390! 28.2,376 28,363', f: [['30,353 38,356', '30,390 38,390', 4, -1]] },
  { m: 'calves', n: 'Gastrocnemius, inner head', d: '26.2,351! 20.6,349 16.4,356 13.9,368 14.1,382 17.4,394.6 22.4,399 26.6,392! 26.4,377 26.4,364', f: [['24.6,353 18,356', '24.6,394 18,392', 4, 1]] },
  { m: 'calves', n: 'Soleus', d: '33.8,400! 39.6,395.6! 37,408.6 32.8,421! 31.2,411' },
  { m: 'calves', n: 'Soleus', d: '17.8,399.4! 22.8,402.4 24.2,412 24.8,423! 21.3,412' },
  { m: 'triceps', n: 'Triceps, long head', d: '56.4,127.4! 61,134 64.4,145 65.4,157 63.4,168! 59.6,161.6 56,151 53.4,139', f: [['56,131 60,135', '62,164 63.4,162', 3, 0]] },
  { m: 'triceps', n: 'Triceps, outer head', d: '64,131.4! 69.2,138.4 73.6,144.4 76.2,154 75.6,165 71.6,171! 68.6,161 67,148', f: [['65.4,136 71,142', '70.8,167 73,167', 3, -2]] },
  { m: 'triceps', n: 'Triceps, inner head', d: '57.2,160! 62,168.2 64.6,177.4! 60.4,176' },
  { m: 'forearms', n: 'Brachioradialis', d: '74,176! 78,186.6 83.8,199 86.2,212 85,226 82.2,239! 80.8,224 78.8,209 75.6,194 72.6,184', f: [['75,181 78,188', '81.4,233 82.4,232', 3, -3]] },
  { m: 'forearms', n: 'Wrist extensors', d: '69,184! 73,191 76.6,205 79,220 80.7,236 80.5,250! 76.2,240 72.8,226 69.8,211 67.8,197', f: [['69,188 72,193', '79.4,246 80.4,244', 3, -2]] },
  { m: 'forearms', n: 'Extensor and flexor carpi ulnaris', d: '61.6,184.4! 65.6,189.8 67.4,205 70.2,221 74.2,238 77.6,251.8! 71.4,250.4 67,238 63,223 60.4,208 59.8,195', f: [['61,188 65,191', '74,249 76.4,249', 3, 1]] },
];

const points = (d: string): P[] => d.split(' ').map((t) => {
  const [x, y] = t.split(',').map(parseFloat);
  return [x, y, t.endsWith('!')];
});
const r1 = (n: number): number => Math.round(n * 10) / 10;

/** A closed line through these points: a Catmull-Rom curve, written as the Béziers it is made of. */
function smooth(p: P[]): string {
  const at = (i: number) => p[(i + p.length) % p.length];
  const off = (i: number, k: number): P => {
    const [a, b, c] = [at(i - 1), at(i), at(i + 1)];
    return b[2] ? b : [b[0] + ((c[0] - a[0]) / 6) * k, b[1] + ((c[1] - a[1]) / 6) * k];
  };
  const xy = ([x, y]: P) => `${r1(x)} ${r1(y)}`;
  return `M${xy(p[0])}${p.map((_, i) => `C${xy(off(i, 1))} ${xy(off(i + 1, -1))} ${xy(at(i + 1))}`).join('')}Z`;
}
const outline = (d: string): string => smooth(points(d));
/** Between the fingers and between the toes, and the tendon over the heel. */
const CREASES = { front: 'M85.5 303.4L84.6 286M80.9 308.6L80 287M76.5 306.4L75.4 287M26.6 460L27 453.4M31 460L30.8 453.8M34.8 459.4L34 454M38.2 458.4L36.8 453.6', back: 'M85.5 303.4L84.6 286M80.9 308.6L80 287M76.5 306.4L75.4 287M25 426Q26.4 438 25.4 450M30.4 425Q29 438 30.6 450' };

/** The fibres of a muscle, as far as they lie well inside it. */
function fibres(d: string, fans: Fan[] = []): string {
  const p = points(d);
  const inside = (x: number, y: number): boolean => p.reduce((odd, [a, b], i) => {
    const [c, e] = p.at(i - 1)!;
    return b > y !== e > y && x < a + ((c - a) * (y - b)) / (e - b) ? !odd : odd;
  }, false);
  const well = (x: number, y: number) => [[0, 0], [1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]].every(([u, v]) => inside(x + u, y + v));
  return fans.flatMap(([from, to, n, bow = 0]) => {
    const [[a, b], [c, e] = [a, b]] = points(from);
    const [[f, g], [h, i] = [f, g]] = points(to);
    return Array.from({ length: n }, (_, k) => {
      const t = n > 1 ? k / (n - 1) : 0.5;
      const [x0, y0, x1, y1] = [a + (c - a) * t, b + (e - b) * t, f + (h - f) * t, g + (i - g) * t];
      const l = Math.hypot(x1 - x0, y1 - y0) || 1;
      const [cx, cy] = [(x0 + x1) / 2 - ((y1 - y0) / l) * bow * 2, (y0 + y1) / 2 + ((x1 - x0) / l) * bow * 2];
      const on = Array.from({ length: 25 }, (_, j) => {
        const [v, u] = [j / 24, 1 - j / 24];
        return [u * u * x0 + 2 * u * v * cx + v * v * x1, u * u * y0 + 2 * u * v * cy + v * v * y1];
      }).filter(([x, y]) => well(x, y));
      return on.length > 3 ? `M${on.filter((_, j) => j % 4 === 0 || j === on.length - 1).map(([x, y]) => `${r1(x)} ${r1(y)}`).join('L')}` : '';
    });
  }).join('');
}

/**
 * Where each muscle is named, once, on the side that shows it best: the height
 * of the name beside the body, and the point on the muscle its line runs to.
 */
export const TAGS: Record<View, readonly [m: Muscle, at: number, x: number, y: number][]> = {
  front: [
    ['neck', 48, 9, 66], ['front-delt', 72, 55, 95], ['side-delt', 96, 71, 108], ['chest', 120, 30, 119], ['biceps', 146, 63, 150], ['obliques', 172, 31, 178], ['abs', 196, 11, 181],
    ['forearms', 222, 76, 217], ['adductors', 252, 15, 258], ['quads', 326, 38, 292], ['tibialis', 368, 33, 385],
  ],
  back: [
    ['traps', 58, 24, 84], ['rear-delt', 84, 59, 99], ['upper-back', 110, 38, 110], ['triceps', 136, 71, 153], ['lats', 162, 41, 156], ['lower-back', 188, 10, 194],
    ['abductors', 214, 40, 224], ['glutes', 246, 30, 250], ['hamstrings', 326, 38, 304], ['calves', 368, 37, 371],
  ],
};

/**
 * Where a tape goes round the body seen from the front: how far down, from
 * where to where, and where its name stands: beside it, or for the thigh under
 * the hand.
 */
export const TAPES = [
  { key: 'ch', y: 118, from: -51, to: 51, x: -86, at: 118, where: 'at the nipples' },
  { key: 'wa', y: 191, from: -37, to: 37, x: -88, at: 191, where: 'at the navel' },
  { key: 'ar', y: 150, from: 52.5, to: 77, x: 88, at: 150, where: 'at its widest' },
  { key: 'th', y: 284, from: 5.5, to: 50.4, x: 88, at: 334, where: 'halfway down' },
] as const;

const drawn: Partial<Record<View, Body>> = {};
const draw = (view: View): Body => ({
  head: outline(HEAD),
  side: [outline(EAR), outline(`${TRUNK} ${FOOT[view]} ${LEG}`), outline(`${ARM} ${HAND} ${INNER}`)],
  creases: CREASES[view],
  parts: (view === 'front' ? FRONT : BACK).map(({ m, n, d, f }) => {
    const ys = points(d).map(([, y]) => y);
    return { m, n, d: outline(d), f: fibres(d, f), y: [Math.min(...ys), Math.max(...ys)] };
  }),
});
/** The body seen from one side, worked out the first time it is asked for. */
export const bodyMap = (view: View): Body => (drawn[view] ??= draw(view));
