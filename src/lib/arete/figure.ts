/**
 * The demonstrations: a figure in ink, doing each movement at the tempo the
 * program asks for.
 *
 * Drawn here rather than borrowed. A pictogram figure lives in three
 * dimensions: a pelvis, a torso leaning by an angle, arms and legs placed
 * either by direction or by reaching for a point (two-bone inverse kinematics),
 * so a bar can travel in a straight line and the elbows follow it. Each frame
 * is projected to the page through a camera chosen per movement, the parts are
 * drawn far to near, and the muscle that works is inked in red.
 *
 * A pattern is a function of t: 0 is the contraction, 1 the stretch. The
 * timeline (`timing`) runs 0 → 1 → 0 with the program's tempo: three seconds
 * down on isolation work, the pauses and squeezes the program writes.
 */
import type { Demo } from './moves.ts';

type V = [number, number, number];
const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V, k: number): V => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V): number => Math.hypot(a[0], a[1], a[2]);
const norm = (a: V): V => {
  const l = len(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const mix = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const rad = (d: number): number => (d * Math.PI) / 180;
const Y: V = [0, 1, 0];

/** Segment lengths, in metres, for a figure about 1.78 m tall. */
const L = { torso: 0.5, ua: 0.3, fa: 0.27, hand: 0.075, th: 0.44, sh: 0.42, foot: 0.17, ankle: 0.075, sw: 0.185, hw: 0.095 };
const STAND = L.ankle + L.sh + L.th - 0.004;

type Side = 1 | -1;
const S = (s: Side) => (s === 1 ? 'R' : 'L');

/** What is drawn: capsules, convex shapes, discs, all in world space until projected. */
type Prim =
  | { k: 'cap'; a: V; b: V; w: number; c: string; z?: number }
  | { k: 'hull'; pts: V[]; c: string; z?: number; w?: number }
  | { k: 'disc'; o: V; n: V; r: number; c: string; z?: number }
  | { k: 'ball'; o: V; r: number; c: string; z?: number };

/** Figure under construction. */
class Fig {
  j: Record<string, V> = {};
  P: V = [0, 0, 0];
  U: V = Y;
  F: V = [1, 0, 0];
  R: V = [0, 0, 1];
  gear: Prim[] = [];
  /** Body parts drawn in the working colour. */
  work = new Set<string>();
  /** How far the belly is drawn in, for the vacuum. */
  belly = 0;
  /** A camera of its own, for the rare variant that reads better from elsewhere. */
  cam?: Cam;

  /**
   * Place the torso: pelvis centre, lean in degrees from upright (positive
   * tips the head toward +x, so -90 lies face-up with the head at -x and +90
   * face-down with the head at +x), and an optional twist and shrug.
   */
  body(P: V, lean: number, o: { twist?: number; shrug?: number; nod?: number } = {}): this {
    const a = rad(lean);
    this.U = [Math.sin(a), Math.cos(a), 0];
    let F: V = [Math.cos(a), -Math.sin(a), 0];
    if (o.twist) {
      const t = rad(o.twist);
      const side = norm(cross(F, this.U));
      F = norm(add(mul(F, Math.cos(t)), mul(side, Math.sin(t))));
    }
    this.F = F;
    this.R = norm(cross(F, this.U));
    this.P = P;
    const neck = add(P, mul(this.U, L.torso));
    const nod = rad(o.nod ?? 0);
    const headDir = norm(add(mul(this.U, Math.cos(nod)), mul(F, Math.sin(nod) + 0.12)));
    this.j.neck = neck;
    this.j.head = add(neck, mul(headDir, 0.13));
    const sh = o.shrug ?? 0;
    for (const s of [1, -1] as Side[]) {
      this.j[`sh${S(s)}`] = add(add(neck, mul(this.R, L.sw * s)), mul(this.U, -0.035 + sh));
      this.j[`hip${S(s)}`] = add(P, mul(this.R, L.hw * s));
    }
    return this;
  }

  /** A direction in the body's frame: outward (mirrored per side), up the torso, forward of the chest. */
  d(s: Side, out: number, up: number, fwd: number): V {
    return norm(add(add(mul(this.R, out * s), mul(this.U, up)), mul(this.F, fwd)));
  }

  arm(s: Side, ua: V, fa: V, hand?: V): this {
    const n = S(s);
    const el = add(this.j[`sh${n}`], mul(norm(ua), L.ua));
    const wr = add(el, mul(norm(fa), L.fa));
    this.j[`el${n}`] = el;
    this.j[`wr${n}`] = wr;
    this.j[`ha${n}`] = add(wr, mul(norm(hand ?? fa), L.hand));
    return this;
  }

  /** Reach: the hand's grip point to `to`, the elbow bending toward `pole`. */
  armTo(s: Side, to: V, pole: V): this {
    const n = S(s);
    const sh = this.j[`sh${n}`];
    const wr = ik(sh, sub(to, mul(norm(sub(to, sh)), L.hand * 0.5)), L.ua, L.fa, pole);
    this.j[`el${n}`] = wr[0];
    this.j[`wr${n}`] = wr[1];
    this.j[`ha${n}`] = add(wr[1], mul(norm(sub(wr[1], wr[0])), L.hand));
    return this;
  }

  leg(s: Side, th: V, sh: V, foot?: V): this {
    const n = S(s);
    const kn = add(this.j[`hip${n}`], mul(norm(th), L.th));
    const an = add(kn, mul(norm(sh), L.sh));
    this.j[`kn${n}`] = kn;
    this.j[`an${n}`] = an;
    this.j[`to${n}`] = add(an, mul(norm(foot ?? [1, -0.25, 0]), L.foot));
    return this;
  }

  legTo(s: Side, ankle: V, pole: V, foot: V = [1, -0.35, 0]): this {
    const n = S(s);
    const [kn, an] = ik(this.j[`hip${n}`], ankle, L.th, L.sh, pole);
    this.j[`kn${n}`] = kn;
    this.j[`an${n}`] = an;
    this.j[`to${n}`] = add(an, mul(norm(foot), L.foot));
    return this;
  }

  /** Standing on both feet at `ankles` (half-width), pelvis placed, knees bending forward. */
  stand(P: V, lean: number, o: { stance?: number; toe?: number; pole?: V; twist?: number; shrug?: number; nod?: number; ax?: number } = {}): this {
    this.body(P, lean, o);
    const w = o.stance ?? 0.13;
    for (const s of [1, -1] as Side[]) {
      const toe = rad((o.toe ?? 8) * s);
      this.legTo(s, [o.ax ?? 0, L.ankle, w * s], o.pole ?? add([1, 0, 0], [0, 0, 0.25 * s]), [Math.cos(toe), -0.3, Math.sin(toe)]);
    }
    return this;
  }

  /** The grip point of a hand: where a bar or handle sits. */
  grip(s: Side): V {
    const n = S(s);
    return mix(this.j[`wr${n}`], this.j[`ha${n}`], 0.45);
  }
}

/** Two-bone IK: from `a` toward `t`, lengths l1 and l2, the middle joint bending toward `pole`. */
function ik(a: V, t: V, l1: number, l2: number, pole: V): [V, V] {
  let dv = sub(t, a);
  let d = len(dv) || 1e-6;
  const dir = mul(dv, 1 / d);
  d = Math.min(Math.max(d, Math.abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let q = sub(pole, mul(dir, dot(pole, dir)));
  if (len(q) < 1e-6) q = Math.abs(dir[1]) < 0.9 ? sub(Y, mul(dir, dir[1])) : [1, 0, 0];
  q = norm(q);
  const mid = add(add(a, mul(dir, x)), mul(q, h));
  return [mid, add(a, mul(dir, d))];
}

/* ------------------------------------------------------------ gear ---- */

const cap = (a: V, b: V, w: number, c: string, z = 0): Prim => ({ k: 'cap', a, b, w, c, z });
const disc = (o: V, n: V, r: number, c = 'fg-plate', z = 0): Prim => ({ k: 'disc', o, n: norm(n), r, c, z });
const ball = (o: V, r: number, c: string, z = 0): Prim => ({ k: 'ball', o, r, c, z });

/** A box: centre, half sizes along its own x (length), y (height), z (width), turned `rz` degrees about z. */
function box(c: V, h: V, rz = 0, cls = 'fg-frame', z = -2): Prim {
  const a = rad(rz);
  const ax: V = [Math.cos(a), Math.sin(a), 0];
  const ay: V = [-Math.sin(a), Math.cos(a), 0];
  const az: V = [0, 0, 1];
  const pts: V[] = [];
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) {
    pts.push(add(add(add(c, mul(ax, h[0] * i)), mul(ay, h[1] * j)), mul(az, h[2] * k)));
  }
  return { k: 'hull', pts, c: cls, z };
}

/** A barbell through two grip points, plates at the ends. */
function barbell(f: Fig, o: { half?: number; plate?: number; ez?: boolean } = {}): Prim[] {
  const a = f.grip(-1);
  const b = f.grip(1);
  const mid = mix(a, b, 0.5);
  const ax = norm(sub(b, a));
  const half = o.half ?? 0.78;
  const r = o.plate ?? 0.2;
  const out: Prim[] = [cap(add(mid, mul(ax, -half)), add(mid, mul(ax, half)), o.ez ? 0.026 : 0.03, 'fg-bar', 0.01)];
  for (const s of [-1, 1]) {
    out.push(disc(add(mid, mul(ax, s * (half - 0.2))), ax, r));
    out.push(disc(add(mid, mul(ax, s * (half - 0.14))), ax, r * 0.72));
  }
  return out;
}

/** A dumbbell held at a hand, its handle along `axis`. */
function dumbbell(f: Fig, s: Side, axis: V, r = 0.07): Prim[] {
  const g = f.grip(s);
  const ax = norm(axis);
  return [
    cap(add(g, mul(ax, -0.09)), add(g, mul(ax, 0.09)), 0.025, 'fg-bar', 0.02),
    disc(add(g, mul(ax, -0.085)), ax, r, 'fg-plate', 0.02),
    disc(add(g, mul(ax, 0.085)), ax, r, 'fg-plate', 0.02),
  ];
}

/** A cable from a pulley to a point, with the pulley drawn. */
const cable = (from: V, to: V): Prim[] => [cap(from, to, 0.012, 'fg-cable', -1), ball(from, 0.035, 'fg-pulley', -1)];

/** A rope attachment: the cable to where it splits, two tails to the hands. */
function rope(f: Fig, from: V, back = 0.12): Prim[] {
  const a = f.grip(-1);
  const b = f.grip(1);
  const mid = mix(a, b, 0.5);
  const knot = add(mid, mul(norm(sub(from, mid)), back));
  return [...cable(from, knot), cap(knot, a, 0.03, 'fg-rope', 0.01), cap(knot, b, 0.03, 'fg-rope', 0.01)];
}

/** A short bar or handle between the hands, for cable work. */
function handle(f: Fig, from: V | null, over = 0.08): Prim[] {
  const a = f.grip(-1);
  const b = f.grip(1);
  const ax = norm(sub(b, a));
  const mid = mix(a, b, 0.5);
  const out: Prim[] = [cap(sub(a, mul(ax, over)), add(b, mul(ax, over)), 0.028, 'fg-bar', 0.01)];
  if (from) out.push(...cable(from, mid));
  return out;
}

/** A flat bench, its top at `top`, from x0 to x1. */
const bench = (x0: number, x1: number, top = 0.44, w = 0.15): Prim[] => [
  box([(x0 + x1) / 2, top - 0.04, 0], [(x1 - x0) / 2, 0.045, w], 0, 'fg-pad'),
  box([(x0 + x1) / 2, (top - 0.08) / 2, 0], [(x1 - x0) / 2 - 0.12, (top - 0.08) / 2, 0.03]),
];

/** A back pad behind the torso, following it. */
function backPad(f: Fig, from = 0.05, to = 0.52, gap = 0.12): Prim {
  const a = add(add(f.P, mul(f.U, from)), mul(f.F, -gap));
  const b = add(add(f.P, mul(f.U, to)), mul(f.F, -gap));
  const c = mix(a, b, 0.5);
  const ang = (Math.atan2(f.U[1], f.U[0]) * 180) / Math.PI;
  return box(c, [(to - from) / 2, 0.04, 0.16], ang, 'fg-pad');
}

/** A seat under the pelvis. */
const seat = (f: Fig, h = 0.06): Prim[] => {
  const top = f.P[1] - 0.09;
  return [box([f.P[0] + 0.05, top - h / 2, 0], [0.2, h / 2, 0.17], 0, 'fg-pad'), box([f.P[0] + 0.05, (top - h) / 2, 0], [0.05, (top - h) / 2, 0.05])];
};

/* -------------------------------------------------------- patterns ---- */

type Cam = { az: number; el: number };
interface Pattern {
  cam: Cam;
  pose: (t: number, o: Demo) => Fig;
}

const PATTERNS: Record<string, Pattern> = {
  /* Lying presses: flat or incline, barbell, dumbbells or Smith machine. */
  press: {
    cam: { az: 22, el: 18 },
    pose(t, o) {
      const inc = Number(o.bench ?? 0);
      const f = new Fig();
      const P: V = inc ? [0.12, 0.56, 0] : [0.18, 0.56, 0];
      f.body(P, inc - 90);
      for (const s of [1, -1] as Side[]) f.legTo(s, [P[0] + 0.5, L.ankle, 0.24 * s], [0.4, 1, 0.2 * s], [1, -0.2, 0]);
      const close = o.grip === 'close';
      const gear = String(o.gear);
      const touch = add(add(f.j.neck, mul(f.U, inc ? -0.1 : -0.19)), mul(f.F, 0.15));
      const top = add(touch, [inc ? -0.04 : -0.06, 0.47, 0]);
      const bar = mix(top, touch, t);
      const w = gear === 'db' ? lerp(0.13, 0.27, t) : close ? 0.17 : 0.4;
      for (const s of [1, -1] as Side[]) {
        f.armTo(s, add(bar, [0, 0.02, w * s]), add([close ? 0.5 : 0.15, -1, 0], mul(f.R, (close ? 0.25 : 0.8) * s)));
      }
      f.work.add('chest');
      if (close) f.work.add('ua');
      // The bench: a flat top, or a seat and a back pad at the incline.
      if (inc) {
        f.gear.push(...seat(f, 0.08), backPad(f, -0.05, 0.62, 0.13));
      } else {
        f.gear.push(...bench(P[0] - 0.95, P[0] + 0.25, 0.47));
      }
      if (gear === 'db') for (const s of [1, -1] as Side[]) f.gear.push(...dumbbell(f, s, [0, 0, 1]));
      else f.gear.push(...barbell(f, { plate: 0.18 }));
      if (gear === 'smith') {
        for (const s of [-1, 1]) f.gear.push(cap([bar[0], 0, 0.62 * s], [bar[0], 1.95, 0.62 * s], 0.035, 'fg-rail', -1.5));
      }
      return f;
    },
  },

  'machine-press': {
    cam: { az: 28, el: 12 },
    pose(t, o) {
      const f = new Fig();
      f.body([0, 0.56, 0], -10);
      for (const s of [1, -1] as Side[]) f.legTo(s, [0.5, L.ankle, 0.17 * s], [1, 0.4, 0.15 * s]);
      const down = rad(Number(o.angle ?? 0));
      const reach: V = [Math.cos(down), Math.sin(down), 0];
      for (const s of [1, -1] as Side[]) {
        const sh = f.j[`sh${S(s)}`];
        const near = add(add(sh, [0.05, -0.07, 0]), mul(f.R, 0.05 * s));
        const far = add(add(sh, mul(reach, 0.53)), mul(f.R, -0.04 * s));
        f.armTo(s, mix(far, near, t), add([-0.5, -0.6, 0], mul(f.R, 0.8 * s)));
        const g = f.grip(s);
        f.gear.push(cap(add(g, [0, -0.07, 0]), add(g, [0, 0.07, 0]), 0.03, 'fg-bar', 0.02));
        f.gear.push(cap(g, [-0.15, 1.55, 0.38 * s], 0.035, 'fg-rail', -1));
      }
      f.work.add('chest');
      f.gear.push(...seat(f), backPad(f, 0, 0.72));
      return f;
    },
  },

  'cable-fly': {
    cam: { az: 58, el: 16 },
    pose(t, o) {
      const from = String(o.from);
      const f = new Fig();
      f.stand([0, STAND - 0.02, 0], from === 'high' ? 14 : 4, { stance: 0.16 });
      const anchors: Record<string, V> = { high: [-0.15, 2.05, 0.95], low: [-0.05, 0.15, 0.95], mid: [-0.2, 1.42, 0.95] };
      const a = anchors[from];
      const ends: Record<string, [number, number, number]> = { high: [0.08, -0.6, 0.8], low: [0.05, 0.35, 0.94], mid: [0.02, 0.0, 1] };
      for (const s of [1, -1] as Side[]) {
        const anchor: V = [a[0], a[1], a[2] * s];
        const sh = f.j[`sh${S(s)}`];
        const open = norm(sub(anchor, sh));
        const shut = f.d(s, ...ends[from]);
        const ua = norm(mix(shut, open, t));
        const fa = norm(add(ua, mul(f.d(-s as Side, 0.3, 0, 0.5), 0.45)));
        f.arm(s, ua, fa);
        f.gear.push(...cable(anchor, f.grip(s)));
        f.gear.push(cap(add(f.grip(s), [0, -0.05, 0]), add(f.grip(s), [0, 0.05, 0]), 0.03, 'fg-bar', 0.02));
      }
      f.work.add('chest');
      return f;
    },
  },

  'pec-deck': {
    cam: { az: 62, el: 26 },
    pose(t, o) {
      const rev = Boolean(o.reverse);
      const f = new Fig();
      f.body([0, 0.56, 0], rev ? 12 : -6);
      for (const s of [1, -1] as Side[]) f.legTo(s, [0.48, L.ankle, 0.17 * s], [1, 0.4, 0.15 * s]);
      // Pec deck: open (stretch) to closed. Reverse: closed (stretch) to open.
      const k = rev ? 1 - t : t;
      for (const s of [1, -1] as Side[]) {
        const shut = f.d(s, 0.12, -0.05, 1);
        const open = f.d(s, 1, -0.05, rev ? -0.25 : -0.32);
        const ua = norm(mix(shut, open, k));
        const fa = norm(add(ua, mul(f.d(-s as Side, 0.2, 0, 0.7), 0.35)));
        f.arm(s, ua, fa);
        const g = f.grip(s);
        f.gear.push(cap(add(g, [0, -0.08, 0]), add(g, [0, 0.08, 0]), 0.03, 'fg-bar', 0.02));
        f.gear.push(cap(g, add(f.j.neck, [rev ? 0.35 : -0.25, 0.35, 0.05 * s]), 0.03, 'fg-rail', -1));
      }
      f.work.add(rev ? 'delt' : 'chest');
      if (rev) f.work.add('back');
      f.gear.push(...seat(f));
      f.gear.push(rev ? box(add(f.P, [0.24, 0.4, 0]), [0.04, 0.22, 0.14], 0, 'fg-pad') : backPad(f, 0, 0.7));
      return f;
    },
  },

  'db-fly': {
    cam: { az: 46, el: 34 },
    pose(t, o) {
      const inc = Number(o.bench ?? 30);
      const f = new Fig();
      const P: V = [0.12, 0.56, 0];
      f.body(P, inc - 90);
      for (const s of [1, -1] as Side[]) f.legTo(s, [P[0] + 0.5, L.ankle, 0.24 * s], [0.4, 1, 0.2 * s], [1, -0.2, 0]);
      for (const s of [1, -1] as Side[]) {
        const shut = norm(add(Y, mul(f.R, -0.12 * s)));
        const open = norm(add(mul(f.R, s), [0, -0.3, 0]));
        const ua = norm(mix(shut, open, t));
        const fa = norm(add(ua, mul(add(mul(f.R, -s), Y), 0.3)));
        f.arm(s, ua, fa);
        f.gear.push(...dumbbell(f, s, f.U));
      }
      f.work.add('chest');
      f.gear.push(...seat(f, 0.08), backPad(f, -0.05, 0.62, 0.13));
      return f;
    },
  },

  'push-up': {
    cam: { az: 26, el: 14 },
    pose(t, o) {
      const hands = String(o.hands ?? 'normal');
      const f = new Fig();
      const hy = hands === 'deficit' ? 0.09 : 0.02;
      const w = hands === 'close' ? 0.14 : hands === 'diamond' ? 0.05 : 0.25;
      const ankle: V = [-1.32, 0.15, 0];
      const shoulderC: V = [lerp(0.0, 0.07, t), lerp(hy + 0.56, hy + (hands === 'deficit' ? 0.1 : 0.17), t), 0];
      const U = norm(sub(shoulderC, ankle));
      const lean = (Math.atan2(U[0], U[1]) * 180) / Math.PI;
      const P = sub(add(shoulderC, mul(U, 0.035)), mul(U, L.torso));
      f.body(P, lean, { nod: -10 });
      for (const s of [1, -1] as Side[]) f.legTo(s, [ankle[0], ankle[1], 0.11 * s], [0, -1, 0], [0.35, -0.94, 0]);
      const tuck = hands === 'close' || hands === 'diamond';
      for (const s of [1, -1] as Side[]) {
        f.armTo(s, [0.04, hy + 0.03, w * s], [-0.6, 0.8, (tuck ? 0.15 : 0.7) * s]);
        if (hands === 'deficit') f.gear.push(disc([0.04, hy / 2, w * s], Y, 0.11, 'fg-plate', -1));
      }
      f.work.add(tuck ? 'ua' : 'chest');
      return f;
    },
  },

  curl: {
    cam: { az: 30, el: 8 },
    pose(t, o) {
      const gear = String(o.gear);
      const neutral = o.grip === 'neutral';
      const across = Boolean(o.cross);
      const f = new Fig();
      f.stand([0, STAND, 0], 0, { stance: 0.13 });
      const th = lerp(150, 8, t);
      for (const s of [1, -1] as Side[]) {
        const active = !across || s === 1;
        const ang = active ? th : 8;
        const fwd = active ? lerp(0.22, 0.05, t) : 0.03;
        const ua = f.d(s, 0.1, -1, fwd);
        let fa = f.d(s, 0.08, -Math.cos(rad(ang)), Math.sin(rad(ang)));
        if (across && active) fa = norm(mix(fa, f.d(s, -0.75, 0.25, 0.6), 1 - t));
        f.arm(s, ua, fa);
      }
      f.work.add('ua');
      if (gear === 'barbell' || gear === 'cable') {
        if (gear === 'barbell') f.gear.push(...barbell(f, { half: 0.62, plate: 0.15 }));
        else f.gear.push(...handle(f, [0.55, 0.12, 0]));
      } else if (gear === 'rope') {
        f.gear.push(...rope(f, [0.55, 0.12, 0]));
      } else {
        for (const s of [1, -1] as Side[]) {
          const fa = norm(sub(f.j[`wr${S(s)}`], f.j[`el${S(s)}`]));
          f.gear.push(...dumbbell(f, s, neutral ? norm(cross(fa, f.R)) : f.R));
        }
      }
      return f;
    },
  },

  preacher: {
    cam: { az: 24, el: 10 },
    pose(t, o) {
      const db = o.gear === 'db';
      const f = new Fig();
      f.body([0, 0.6, 0], 16);
      for (const s of [1, -1] as Side[]) f.legTo(s, [0.42, L.ankle, 0.17 * s], [1, 0.4, 0.15 * s]);
      const ua: V = norm([0.74, -0.62, 0]);
      for (const s of [1, -1] as Side[]) {
        const active = !db || s === 1;
        const k = active ? t : 0.9;
        const fa = norm(mix([0.12, 1, 0], [0.82, -0.57, 0], k));
        f.arm(s, add(ua, [0, 0, 0.08 * s]), active ? fa : [0.75, -0.45, -0.1]);
      }
      f.work.add('ua');
      // The pad under the upper arms, angled with them.
      const mid = mix(f.j.shR, f.j.elR, 0.55);
      f.gear.push(box(add([mid[0], mid[1], 0], [0.03, -0.07, 0]), [0.2, 0.04, 0.27], -40, 'fg-pad', 0));
      f.gear.push(box([mid[0] + 0.1, (mid[1] - 0.2) / 2, 0], [0.04, (mid[1] - 0.2) / 2, 0.04]));
      f.gear.push(...seat(f));
      if (db) f.gear.push(...dumbbell(f, 1, f.R));
      else f.gear.push(...barbell(f, { half: 0.48, plate: 0.13, ez: true }));
      return f;
    },
  },

  'incline-curl': {
    cam: { az: 22, el: 10 },
    pose(t) {
      const f = new Fig();
      f.body([0.06, 0.58, 0], -36);
      for (const s of [1, -1] as Side[]) f.legTo(s, [0.55, L.ankle, 0.2 * s], [1, 0.4, 0.15 * s]);
      const ang = lerp(135, 4, t);
      for (const s of [1, -1] as Side[]) {
        f.arm(s, norm([-0.04, -1, 0.06 * s]), norm([Math.sin(rad(ang)), -Math.cos(rad(ang)), 0.05 * s]));
        f.gear.push(...dumbbell(f, s, [0, 0, 1]));
      }
      f.work.add('ua');
      f.gear.push(...seat(f, 0.08), backPad(f, -0.05, 0.62, 0.13));
      return f;
    },
  },

  concentration: {
    cam: { az: 48, el: 16 },
    pose(t) {
      const f = new Fig();
      f.body([-0.05, 0.56, 0], 38);
      for (const s of [1, -1] as Side[]) f.legTo(s, [0.4, L.ankle, 0.3 * s], [1, 0.4, 0.3 * s]);
      const ang = lerp(140, 6, t);
      const knee = f.j.knR;
      const elbow = add(mix(f.j.hipR, knee, 0.82), [0, 0.07, -0.08]);
      const ua = norm(sub(elbow, f.j.shR));
      const fa = norm(add(mul([0, -1, 0], Math.cos(rad(ang))), mul(norm([0.45, 0, -0.9]), Math.sin(rad(ang)))));
      f.arm(1, ua, fa);
      f.arm(-1, f.d(-1, 0.1, -0.8, 0.6), f.d(-1, 0.3, -0.5, 0.8));
      f.gear.push(...dumbbell(f, 1, [1, 0, 0.2]), ...seat(f));
      f.work.add('uaR');
      return f;
    },
  },

  bayesian: {
    cam: { az: 14, el: 8 },
    pose(t) {
      const f = new Fig();
      f.body([0, STAND - 0.03, 0], 8);
      f.legTo(1, [-0.3, L.ankle, 0.12], [1, 0, 0.1], [1, -0.6, 0]);
      f.legTo(-1, [0.3, L.ankle, -0.12], [1, 0, -0.1]);
      const ua = f.d(1, 0.08, -0.82, -0.55);
      const ang = lerp(150, 10, t);
      const fa = norm(add(mul(ua, Math.cos(rad(ang))), mul(f.d(1, 0, 0.55, 0.85), Math.sin(rad(ang)))));
      f.arm(1, ua, fa);
      f.arm(-1, f.d(-1, 0.1, -1, 0.05), f.d(-1, 0.05, -1, 0.1));
      f.gear.push(...cable([-0.85, 0.15, 0.25], f.grip(1)));
      f.gear.push(cap(add(f.grip(1), [0, 0, -0.05]), add(f.grip(1), [0, 0, 0.05]), 0.03, 'fg-bar', 0.02));
      f.work.add('uaR');
      return f;
    },
  },

  /* Hinges: the bar travels close to the legs, over the middle of the foot. */
  hinge: {
    cam: { az: 30, el: 9 },
    pose(t, o) {
      const style = String(o.style);
      const f = new Fig();
      const sumo = style === 'sumo';
      const bottoms: Record<string, { P: V; lean: number; bar: number }> = {
        deadlift: { P: [-0.27, 0.62, 0], lean: 58, bar: 0.2 },
        rdl: { P: [-0.26, 0.86, 0], lean: 74, bar: 0.42 },
        rack: { P: [-0.16, 0.8, 0], lean: 42, bar: 0.48 },
        sumo: { P: [-0.12, 0.56, 0], lean: 34, bar: 0.2 },
      };
      const b = bottoms[style];
      const standY = sumo ? 0.86 : STAND;
      const P = mix([0, standY, 0], b.P, t);
      const lean = lerp(-2, b.lean, t);
      f.stand(P, lean, { stance: sumo ? 0.42 : 0.13, toe: sumo ? 35 : 8, pole: sumo ? [0.8, 0, 0] : [1, 0, 0] });
      if (sumo) for (const s of [1, -1] as Side[]) f.legTo(s, [0, L.ankle, 0.42 * s], [0.6, 0, 0.8 * s], [Math.cos(rad(35)), -0.3, Math.sin(rad(35)) * s]);
      const shY = f.j.shR[1];
      const barY = Math.max(b.bar, lerp(shY - 0.6, b.bar, t));
      const barX = lerp(0.06, sumo ? 0.08 : 0.12, t);
      const w = sumo ? 0.17 : 0.25;
      for (const s of [1, -1] as Side[]) f.armTo(s, [barX, barY, w * s], [-1, 0, 0.2 * s]);
      f.gear.push(...barbell(f, { plate: 0.2 }));
      if (style === 'rack') {
        for (const s of [-1, 1]) {
          f.gear.push(cap([0.12, 0, 0.62 * s], [0.12, 1.6, 0.62 * s], 0.035, 'fg-rail', -1.5));
          f.gear.push(cap([-0.05, 0.27, 0.62 * s], [0.3, 0.27, 0.62 * s], 0.03, 'fg-rail', -1.5));
        }
      }
      if (style === 'rdl') f.work.add('th');
      else if (style === 'rack') f.work.add('back').add('traps');
      else f.work.add('lowback').add('glutes').add('th');
      if (sumo) f.work.add('glutes');
      return f;
    },
  },

  'pull-up': {
    cam: { az: 45, el: 6 },
    pose(t) {
      const f = new Fig();
      const bar = 2.25;
      const sc: V = [lerp(-0.05, -0.02, t), lerp(bar - 0.12, bar - 0.62, t), 0];
      const lean = lerp(-12, -3, t);
      const a = rad(lean);
      const U: V = [Math.sin(a), Math.cos(a), 0];
      f.body(sub(add(sc, mul(U, 0.035)), mul(U, L.torso)), lean);
      for (const s of [1, -1] as Side[]) {
        f.armTo(s, [0.02, bar, 0.38 * s], [-0.25, -1, 0.9 * s]);
        f.leg(s, f.d(s, 0.02, -1, 0.15), [-0.3, -1, 0.02 * s], [0.5, -1, 0]);
      }
      f.gear.push(cap([0.02, bar, -0.75], [0.02, bar, 0.75], 0.035, 'fg-bar', -1));
      f.gear.push(cap(f.P, add(add(f.P, mul(f.F, 0.06)), mul(f.U, -0.26)), 0.012, 'fg-cable', 0.5));
      f.gear.push(disc(add(add(f.P, mul(f.F, 0.08)), mul(f.U, -0.33)), f.F, 0.12, 'fg-plate', 0.5));
      f.work.add('back');
      return f;
    },
  },

  pulldown: {
    cam: { az: 50, el: 8 },
    pose(t) {
      const f = new Fig();
      f.body([0, 0.55, 0], lerp(-16, -6, t));
      for (const s of [1, -1] as Side[]) f.legTo(s, [0.45, L.ankle, 0.17 * s], [1, 0.4, 0.15 * s]);
      const barY = lerp(f.j.neck[1] - 0.02, f.j.neck[1] + 0.6, t);
      const barX = lerp(0.12, 0.08, t);
      for (const s of [1, -1] as Side[]) f.armTo(s, [barX, barY, 0.44 * s], [-0.3, -1, 0.8 * s]);
      f.gear.push(...handle(f, [0.05, 2.35, 0], 0.14));
      f.gear.push(box([0.32, 0.72, 0], [0.05, 0.04, 0.2], 0, 'fg-pad'));
      f.gear.push(...seat(f));
      f.work.add('back');
      return f;
    },
  },

  'straight-arm': {
    cam: { az: 20, el: 8 },
    pose(t) {
      const f = new Fig();
      f.stand([-0.08, STAND - 0.05, 0], 24, { stance: 0.13 });
      const anchor: V = [0.95, 2.0, 0];
      for (const s of [1, -1] as Side[]) {
        const sh = f.j[`sh${S(s)}`];
        const up = norm(sub(anchor, sh));
        const down = norm([-0.12, -1, 0.05 * s]);
        const ua = norm(mix(down, up, t));
        f.arm(s, ua, norm(add(ua, [0.05, 0.03, 0])));
      }
      f.gear.push(...handle(f, anchor, 0.08));
      f.work.add('back');
      return f;
    },
  },

  pullover: {
    cam: { az: 24, el: 8 },
    pose(t) {
      const f = new Fig();
      f.body([0, 0.56, 0], -6);
      for (const s of [1, -1] as Side[]) f.legTo(s, [0.45, L.ankle, 0.17 * s], [1, 0.4, 0.15 * s]);
      const ang = lerp(-15, 150, t);
      for (const s of [1, -1] as Side[]) {
        const ua = f.d(s, 0.12, -Math.cos(rad(ang)), Math.sin(rad(ang)));
        const fa = norm(add(ua, mul(f.d(s, 0, Math.sin(rad(ang)) * 0.9, Math.cos(rad(ang)) * 0.9), 0.9)));
        f.arm(s, ua, fa);
        const el = f.j[`el${S(s)}`];
        f.gear.push(box(el, [0.06, 0.06, 0.05], 0, 'fg-pad', 0.05));
        f.gear.push(cap(add(f.j[`sh${S(s)}`], mul(f.R, 0.18 * s)), add(el, mul(f.R, 0.08 * s)), 0.03, 'fg-rail', -0.5));
      }
      f.gear.push(...seat(f), backPad(f, 0, 0.7));
      f.work.add('back');
      return f;
    },
  },

  row: {
    cam: { az: 36, el: 12 },
    pose(t, o) {
      const style = String(o.style);
      const f = new Fig();
      if (style === 'tbar') {
        f.stand([-0.22, 0.84, 0], 46, { stance: 0.2 });
        const hang = add(f.j.neck, [0.04, -0.66, 0]);
        const pulled = add(add(f.j.neck, mul(f.U, -0.32)), mul(f.F, 0.12));
        const h = mix(pulled, hang, t);
        for (const s of [1, -1] as Side[]) f.armTo(s, add(h, [0, 0, 0.07 * s]), [-1, 0.3, 0.4 * s]);
        const mid = mix(f.grip(1), f.grip(-1), 0.5);
        const pivot: V = [-1.25, 0.05, 0];
        const dir = norm(sub(mid, pivot));
        f.gear.push(cap(pivot, add(mid, mul(dir, 0.22)), 0.03, 'fg-bar', -0.2));
        f.gear.push(cap(add(mid, [0, 0, -0.1]), add(mid, [0, 0, 0.1]), 0.03, 'fg-bar', 0.05));
        f.gear.push(disc(add(mid, mul(dir, 0.16)), dir, 0.2, 'fg-plate', -0.1));
        f.work.add('back');
      } else if (style === 'db') {
        f.body([-0.28, 0.82, 0], 82);
        f.legTo(1, [-0.15, L.ankle, 0.3], [1, 0, 0.2]);
        f.leg(-1, [0.05, -1, -0.05], [-1, -0.08, 0], [-1, 0.2, 0]);
        f.armTo(-1, add(f.j.shL, [0.08, -0.36, 0]), [-1, 0, -0.3]);
        const hang = add(f.j.shR, [0.04, -0.62, 0.02]);
        const pulled = add(f.j.hipR, [0.18, 0.05, 0.08]);
        f.armTo(1, mix(pulled, hang, t), [-1, 1, 0.3]);
        f.gear.push(...dumbbell(f, 1, [1, 0, 0]));
        f.gear.push(...bench(-0.7, 0.45, 0.45));
        f.work.add('back');
      } else if (style === 'meadows') {
        f.body([-0.2, 0.86, 0], 60, { twist: -12 });
        f.legTo(1, [-0.3, L.ankle, 0.26], [1, 0, 0.2]);
        f.legTo(-1, [0.32, L.ankle, -0.2], [1, 0, -0.1]);
        f.armTo(-1, add(f.j.knL, [0.0, 0.08, 0.02]), [-0.5, 0.5, -1]);
        const hang = add(f.j.shR, [0.02, -0.64, 0.05]);
        const pulled = add(f.j.shR, [-0.18, -0.3, 0.12]);
        f.armTo(1, mix(pulled, hang, t), [-0.6, 1, 0.6]);
        const g = f.grip(1);
        const pivot: V = [0.2, 0.05, -1.4];
        const dir = norm(sub(g, pivot));
        f.gear.push(cap(pivot, add(g, mul(dir, 0.2)), 0.03, 'fg-bar', -0.2));
        f.gear.push(disc(add(g, mul(dir, -0.12)), dir, 0.18, 'fg-plate', -0.1));
        f.work.add('back');
      } else if (style === 'machine') {
        f.body([0, 0.56, 0], 8);
        for (const s of [1, -1] as Side[]) f.legTo(s, [0.42, L.ankle, 0.17 * s], [1, 0.4, 0.15 * s]);
        for (const s of [1, -1] as Side[]) {
          const sh = f.j[`sh${S(s)}`];
          const far = add(sh, [0.6, -0.08, 0.2 * s]);
          const near = add(sh, [0.08, -0.06, 0.16 * s]);
          f.armTo(s, mix(near, far, t), [-0.8, 0.2, 0.9 * s]);
          const g = f.grip(s);
          f.gear.push(cap(add(g, [0, -0.07, 0]), add(g, [0, 0.07, 0]), 0.03, 'fg-bar', 0.02));
          f.gear.push(cap(g, [0.95, 1.5, 0.3 * s], 0.035, 'fg-rail', -1));
        }
        f.gear.push(...seat(f), box(add(f.j.neck, [0.22, -0.25, 0]), [0.04, 0.2, 0.15], 0, 'fg-pad'));
        f.work.add('back');
      } else if (style === 'cable') {
        f.body([0, 0.5, 0], lerp(-4, 12, t));
        for (const s of [1, -1] as Side[]) f.legTo(s, [0.72, 0.22, 0.14 * s], [0.5, 1, 0.1 * s], [0.2, 1, 0]);
        const far = add(f.j.neck, [0.62, -0.22, 0]);
        const near = add(add(f.P, mul(f.U, 0.18)), mul(f.F, 0.16));
        for (const s of [1, -1] as Side[]) f.armTo(s, add(mix(near, far, t), [0, 0, 0.06 * s]), [-1, -0.1, 0.4 * s]);
        f.gear.push(...handle(f, [1.05, 0.35, 0], 0.05));
        f.gear.push(box([0.78, 0.18, 0], [0.04, 0.16, 0.2], 0, 'fg-frame'));
        f.gear.push(box([0, 0.36, 0], [0.4, 0.03, 0.15], 0, 'fg-pad'));
        f.work.add('back');
      } else {
        // Rear-delt row: elbows high and wide.
        f.stand([-0.05, STAND - 0.03, 0], 6, { stance: 0.15 });
        const anchor: V = [1.0, 1.32, 0];
        for (const s of [1, -1] as Side[]) {
          const sh = f.j[`sh${S(s)}`];
          const far = add(sh, [0.55, -0.06, -0.05 * s]);
          const near = add(sh, [0.05, 0.08, 0.1 * s]);
          f.armTo(s, mix(near, far, t), [-0.5, 0.1, 1.2 * s]);
        }
        f.gear.push(...rope(f, anchor, 0.1));
        f.work.add('delt');
      }
      return f;
    },
  },

  /* A cable from above to the lower ribs: hands together, or on a long bar with the elbows wide. */
  'high-low-row': {
    cam: { az: 34, el: 8 },
    pose(t, o) {
      const f = new Fig();
      f.body([0, 0.56, 0], lerp(-6, 6, t));
      for (const s of [1, -1] as Side[]) f.legTo(s, [0.45, L.ankle, 0.17 * s], [1, 0.4, 0.15 * s]);
      const anchor: V = [0.75, 2.05, 0];
      const out = o.wide ? 0.34 : 0;
      for (const s of [1, -1] as Side[]) {
        const sh = f.j[`sh${S(s)}`];
        const far = add(sh, mul(norm(sub(add(anchor, [0, 0, out * s]), sh)), 0.58));
        const near = add(add(f.P, mul(f.U, o.wide ? 0.3 : 0.2)), [0.12, 0, (out || 0.15) * s]);
        f.armTo(s, mix(near, far, t), o.wide ? [-0.7, -0.6, s] : [-1, -0.4, 0.5 * s]);
      }
      f.gear.push(...handle(f, anchor, 0.05), ...seat(f));
      f.gear.push(box([0.32, 0.72, 0], [0.05, 0.04, 0.2], 0, 'fg-pad'));
      f.work.add('back');
      return f;
    },
  },

  shrug: {
    cam: { az: 40, el: 8 },
    pose(t) {
      const f = new Fig();
      f.stand([0, STAND, 0], 0, { stance: 0.14, shrug: lerp(0.07, 0, t) });
      for (const s of [1, -1] as Side[]) f.arm(s, f.d(s, 0.15, -1, 0.1), f.d(s, 0.08, -1, 0.14));
      f.gear.push(...barbell(f, { plate: 0.2 }));
      f.work.add('traps');
      return f;
    },
  },

  'y-raise': {
    cam: { az: 48, el: 18 },
    pose(t, o) {
      const f = new Fig();
      if (o.gear === 'bench') {
        f.body([-0.25, 0.78, 0], 48);
        for (const s of [1, -1] as Side[]) f.legTo(s, [-0.8, L.ankle, 0.15 * s], [1, 0, 0.1 * s], [1, -0.7, 0]);
        for (const s of [1, -1] as Side[]) {
          const up = norm(add(f.U, mul(f.R, 0.62 * s)));
          const down: V = [0.05, -1, 0.06 * s];
          const ua = norm(mix(up, down, t));
          f.arm(s, ua, ua);
          f.gear.push(...dumbbell(f, s, f.F, 0.05));
        }
        // A chest pad: the back pad's shape, on the other side of the torso.
        f.gear.push(backPad(f, -0.05, 0.5, -0.14), box([f.P[0] + 0.22, 0.33, 0], [0.04, 0.33, 0.04]));
      } else {
        f.stand([0, STAND, 0], 4, { stance: 0.16 });
        for (const s of [1, -1] as Side[]) {
          const up = f.d(s, 0.58, 0.8, 0.15);
          const down = f.d(s, -0.25, -0.95, 0.25);
          const ua = norm(mix(up, down, t));
          f.arm(s, ua, ua);
          f.gear.push(...cable([0.05, 0.12, -0.75 * s], f.grip(s)));
        }
        f.cam = { az: 72, el: 8 };
      }
      f.work.add('traps').add('delt');
      return f;
    },
  },

  ohp: {
    cam: { az: 38, el: 8 },
    pose(t, o) {
      const db = o.gear === 'db';
      const f = new Fig();
      if (db) {
        f.body([0, 0.56, 0], -4);
        for (const s of [1, -1] as Side[]) f.legTo(s, [0.45, L.ankle, 0.2 * s], [1, 0.4, 0.15 * s]);
        f.gear.push(...seat(f), backPad(f, 0, 0.75));
      } else {
        f.stand([0, STAND, 0], -2, { stance: 0.15, nod: lerp(0, -14, t) });
      }
      for (const s of [1, -1] as Side[]) {
        const sh = f.j[`sh${S(s)}`];
        const top = add(add(f.j.neck, [db ? 0 : -0.02, 0.62, 0]), mul(f.R, (db ? 0.13 : 0.27) * s));
        const bottom = db
          ? add(add(sh, [0.02, 0.1, 0]), mul(f.R, 0.13 * s))
          : add(add(f.j.neck, [0.16, -0.02, 0]), mul(f.R, 0.26 * s));
        f.armTo(s, mix(top, bottom, t), db ? [0.1, -1, 1 * s] : [0.8, -1, 0.35 * s]);
        if (db) f.gear.push(...dumbbell(f, s, [0, 0, 1]));
      }
      if (!db) f.gear.push(...barbell(f, { plate: 0.18 }));
      f.work.add('delt');
      return f;
    },
  },

  lateral: {
    cam: { az: 72, el: 6 },
    pose(t, o) {
      const gear = String(o.gear);
      const lu = Boolean(o.lu);
      const seated = Boolean(o.seated) || gear === 'machine';
      const f = new Fig();
      if (seated) {
        f.body([0, 0.56, 0], 4);
        for (const s of [1, -1] as Side[]) f.legTo(s, [0.45, L.ankle, 0.2 * s], [1, 0.4, 0.15 * s]);
        f.gear.push(...seat(f));
      } else {
        f.stand([0, STAND, 0], 6, { stance: 0.14 });
      }
      const top = lu ? 168 : 88;
      for (const s of [1, -1] as Side[]) {
        const cableArm = gear === 'cable';
        const active = !cableArm || s === 1;
        const ang = active ? lerp(top, cableArm ? -22 : 8, t) : 8;
        const fwd = lu ? 0.08 : 0.25;
        const ua = f.d(s, Math.sin(rad(ang)), -Math.cos(rad(ang)), fwd);
        const fa = gear === 'machine' ? f.F : norm(add(ua, mul(f.F, 0.22)));
        f.arm(s, ua, fa);
        if (gear === 'db') f.gear.push(...dumbbell(f, s, lu ? f.F : f.F, 0.055));
        if (gear === 'machine') {
          const el = f.j[`el${S(s)}`];
          f.gear.push(box(add(el, mul(f.R, 0.05 * s)), [0.07, 0.05, 0.03], 0, 'fg-pad', 0.05));
          f.gear.push(cap(add(f.j[`sh${S(s)}`], [-0.12, 0, 0]), add(add(el, [-0.1, 0, 0]), mul(f.R, 0.05 * s)), 0.03, 'fg-rail', -0.5));
        }
      }
      if (gear === 'cable') {
        f.arm(-1, f.d(-1, 0.3, -0.85, 0.25), f.d(-1, -0.2, 0.2, 1));
        f.gear.push(...cable([0.05, 0.12, -0.45], f.grip(1)));
        f.gear.push(cap([0.05, 0, -0.55], [0.05, 1.9, -0.55], 0.035, 'fg-rail', -1.5));
      }
      f.work.add('delt');
      return f;
    },
  },

  'rear-fly': {
    // From behind and above: the back the movement works, the arms out across the frame.
    cam: { az: -118, el: 34 },
    pose(t) {
      const f = new Fig();
      f.stand([-0.2, 0.86, 0], 72, { stance: 0.16 });
      for (const s of [1, -1] as Side[]) {
        const up: V = norm([0.12, -0.08, 1 * s]);
        const down: V = [0.06, -1, 0.07 * s];
        const ua = norm(mix(up, down, t));
        f.arm(s, ua, norm(add(ua, [0.12, -0.12, 0])));
        f.gear.push(...dumbbell(f, s, [1, 0, 0], 0.05));
      }
      f.work.add('delt');
      return f;
    },
  },

  'face-pull': {
    cam: { az: 52, el: 10 },
    pose(t) {
      const f = new Fig();
      f.stand([-0.05, STAND - 0.03, 0], 2, { stance: 0.15 });
      const anchor: V = [0.95, 1.8, 0];
      for (const s of [1, -1] as Side[]) {
        const sh = f.j[`sh${S(s)}`];
        const far = add(sh, mul(norm(sub(anchor, sh)), 0.56));
        const near = add(add(f.j.head, [0.0, -0.02, 0]), mul(f.R, 0.24 * s));
        f.armTo(s, mix(near, far, t), [-0.6, 0.3, 1.2 * s]);
      }
      f.gear.push(...rope(f, anchor, 0.12));
      f.work.add('delt');
      return f;
    },
  },

  'reverse-crossover': {
    cam: { az: 64, el: 14 },
    pose(t) {
      const f = new Fig();
      f.stand([0, STAND, 0], 4, { stance: 0.15 });
      for (const s of [1, -1] as Side[]) {
        const open = f.d(s, 1, 0.02, -0.15);
        const shut = f.d(s, -0.32, -0.08, 1);
        const ua = norm(mix(open, shut, t));
        f.arm(s, ua, norm(add(ua, mul(f.F, 0.08))));
        f.gear.push(...cable([0.5, 1.45, -0.95 * s], f.grip(s)));
      }
      f.work.add('delt');
      return f;
    },
  },

  'overhead-ext': {
    cam: { az: 30, el: 8 },
    pose(t, o) {
      const gear = String(o.gear);
      const f = new Fig();
      if (gear === 'ez' || gear === 'db') {
        f.body([0, 0.56, 0], -2);
        for (const s of [1, -1] as Side[]) f.legTo(s, [0.45, L.ankle, 0.2 * s], [1, 0.4, 0.15 * s]);
        f.gear.push(...seat(f), backPad(f, 0, 0.5));
      } else {
        f.body([0.02, STAND - 0.04, 0], 28);
        f.legTo(1, [-0.32, L.ankle, 0.13], [1, 0, 0.1], [1, -0.6, 0]);
        f.legTo(-1, [0.3, L.ankle, -0.13], [1, 0, -0.1]);
      }
      const ang = lerp(0, 140, t);
      for (const s of [1, -1] as Side[]) {
        const ua = gear === 'db' ? f.d(s, 0.02, 0.96, 0.18) : f.d(s, 0.07, 0.95, 0.2);
        const back = f.d(s, 0, -0.25, -1);
        const fa = norm(add(mul(ua, Math.cos(rad(ang))), mul(back, Math.sin(rad(ang)))));
        f.arm(s, ua, fa);
      }
      if (gear === 'ez') f.gear.push(...barbell(f, { half: 0.42, plate: 0.12, ez: true }));
      else if (gear === 'db') {
        const g = mix(f.grip(1), f.grip(-1), 0.5);
        const fa = norm(sub(f.j.wrR, f.j.elR));
        f.gear.push(cap(add(g, mul(fa, -0.06)), add(g, mul(fa, 0.12)), 0.03, 'fg-bar', 0.02), disc(add(g, mul(fa, 0.12)), fa, 0.09, 'fg-plate', 0.02), disc(add(g, mul(fa, -0.06)), fa, 0.09, 'fg-plate', 0.02));
      } else if (gear === 'rope') f.gear.push(...rope(f, [-0.75, 0.45, 0], 0.15));
      else f.gear.push(...handle(f, [-0.75, 0.45, 0], 0.05));
      f.work.add('ua');
      return f;
    },
  },

  pushdown: {
    cam: { az: 30, el: 8 },
    pose(t, o) {
      const gear = String(o.gear);
      const f = new Fig();
      f.stand([-0.02, STAND - 0.02, 0], 10, { stance: 0.14 });
      const ang = lerp(178, 70, t);
      const w = gear === 'v' ? 0.06 : gear === 'rope' ? 0.08 : 0.15;
      for (const s of [1, -1] as Side[]) {
        const ua = f.d(s, 0.1, -0.96, 0.18);
        const fa = norm(add(mul([0, -1, 0], -Math.cos(rad(ang))), mul([1, 0, -0.18 * s * (0.2 - w)], Math.sin(rad(ang)))));
        f.arm(s, ua, add(fa, [0, 0, w * s * 0.4]));
      }
      const anchor: V = [0.42, 2.1, 0];
      if (gear === 'rope') f.gear.push(...rope(f, anchor, 0.14));
      else f.gear.push(...handle(f, anchor, gear === 'v' ? 0.03 : 0.12));
      f.work.add('ua');
      return f;
    },
  },

  kickback: {
    cam: { az: 16, el: 8 },
    pose(t) {
      const f = new Fig();
      f.stand([-0.14, 0.86, 0], 58, { stance: 0.15 });
      const ua = norm(add(mul(f.U, -1), mul(f.F, 0.12)));
      const down: V = [0.02, -1, 0];
      f.arm(1, add(ua, [0, 0, 0.12]), norm(mix(ua, down, t)));
      f.armTo(-1, add(f.j.knL, [0.05, 0.06, 0.02]), [-1, 0.5, -0.3]);
      f.gear.push(...cable([0.75, 0.2, 0.2], f.grip(1)));
      f.gear.push(cap(add(f.grip(1), [0, 0, -0.05]), add(f.grip(1), [0, 0, 0.05]), 0.03, 'fg-bar', 0.02));
      f.work.add('uaR');
      return f;
    },
  },

  skull: {
    cam: { az: 22, el: 16 },
    pose(t) {
      const f = new Fig();
      const P: V = [0.18, 0.56, 0];
      f.body(P, -90);
      for (const s of [1, -1] as Side[]) f.legTo(s, [P[0] + 0.5, L.ankle, 0.24 * s], [0.4, 1, 0.2 * s], [1, -0.2, 0]);
      const ang = lerp(0, 125, t);
      for (const s of [1, -1] as Side[]) {
        const ua = norm([-0.3, 0.95, 0.05 * s]);
        const back: V = [-0.95, -0.3, 0];
        const fa = norm(add(mul(ua, Math.cos(rad(ang))), mul(back, Math.sin(rad(ang)))));
        f.arm(s, ua, fa);
      }
      f.gear.push(...barbell(f, { half: 0.46, plate: 0.13, ez: true }), ...bench(P[0] - 0.95, P[0] + 0.25, 0.47));
      f.work.add('ua');
      return f;
    },
  },

  squat: {
    cam: { az: 32, el: 9 },
    pose(t, o) {
      const front = o.style === 'front';
      const f = new Fig();
      const P = mix([0, STAND - 0.02, 0], front ? [-0.08, 0.5, 0] : [-0.19, 0.52, 0], t);
      const lean = lerp(front ? 2 : 6, front ? 18 : 40, t);
      f.stand(P, lean, { stance: 0.17, toe: 18, pole: [1, 0, 0.35] });
      const bar = front
        ? add(add(f.j.neck, mul(f.U, -0.05)), mul(f.F, 0.12))
        : add(add(f.j.neck, mul(f.U, -0.04)), mul(f.F, -0.1));
      for (const s of [1, -1] as Side[]) {
        f.armTo(s, add(bar, mul(f.R, (front ? 0.2 : 0.42) * s)), front ? add(mul(f.F, 1), [0, 0.2, 0.3 * s]) : add(mul(f.F, -0.4), [0, -1, 0.3 * s]));
      }
      f.gear.push(...barbell(f, { plate: 0.2 }));
      f.work.add('th');
      return f;
    },
  },

  hack: {
    cam: { az: 30, el: 9 },
    pose(t) {
      const f = new Fig();
      const P = mix([0.06, STAND - 0.02, 0], [-0.3, 0.52, 0], t);
      f.body(P, -22);
      for (const s of [1, -1] as Side[]) f.legTo(s, [0.28, 0.16, 0.16 * s], [1, 0.1, 0.25 * s], [1, 0.05, 0]);
      for (const s of [1, -1] as Side[]) f.armTo(s, add(f.j[`sh${S(s)}`], [0.06, 0.12, 0.05 * s]), [0, -1, 0.6 * s]);
      f.gear.push(backPad(f, -0.05, 0.62, 0.12));
      for (const s of [1, -1]) f.gear.push(box(add(f.j[`sh${s === 1 ? 'R' : 'L'}`], [-0.04, 0.08, 0]), [0.08, 0.04, 0.05], -22, 'fg-pad', 0.1));
      f.gear.push(cap([-0.85, 0.05, 0], [0.45, 1.75, 0], 0.035, 'fg-rail', -2));
      f.gear.push(box([0.33, 0.08, 0], [0.2, 0.03, 0.25], 18, 'fg-frame'));
      f.work.add('th');
      return f;
    },
  },

  'leg-press': {
    cam: { az: 16, el: 10 },
    pose(t, o) {
      const calf = Boolean(o.calf);
      const f = new Fig();
      const P: V = [0, 0.42, 0];
      f.body(P, -62);
      const sled = norm([0.72, 0.69, 0]);
      let feet: V;
      let footDir: V;
      if (calf) {
        feet = add(P, mul(sled, 0.83));
        const a = lerp(-40, 30, t);
        footDir = norm(add(mul(sled, -Math.sin(rad(a))), mul([-sled[1], sled[0], 0], Math.cos(rad(a)))));
      } else {
        feet = add(P, mix(mul(sled, 0.84), add(mul(sled, 0.36), [0.06, 0.14, 0]), t));
        footDir = norm([-sled[1], sled[0], 0]);
      }
      for (const s of [1, -1] as Side[]) f.legTo(s, add(feet, [0, 0, 0.12 * s]), [-0.4, 1, 0.25 * s], footDir);
      for (const s of [1, -1] as Side[]) f.armTo(s, add(f.P, [0.05, -0.04, 0.3 * s]), [0, 1, 0.3 * s]);
      // The platform rides on the balls of the feet.
      const toe = mix(f.j.toR, f.j.toL, 0.5);
      const ang = (Math.atan2(sled[1], sled[0]) * 180) / Math.PI;
      const plate = add(toe, mul(sled, calf ? 0.03 : 0.04));
      f.gear.push(box(add(plate, mul([-sled[1], sled[0], 0], -0.06)), [0.03, 0.26, 0.3], ang, 'fg-frame', 0.2));
      f.gear.push(cap(add(P, mul(sled, 0.1)), add(P, mul(sled, 1.55)), 0.035, 'fg-rail', -2));
      f.gear.push(backPad(f, -0.08, 0.6, 0.12), box([0.05, 0.25, 0], [0.22, 0.04, 0.18], 0, 'fg-pad'));
      f.work.add(calf ? 'sh' : 'th');
      return f;
    },
  },

  lunge: {
    cam: { az: 22, el: 8 },
    pose(t) {
      const f = new Fig();
      const P = mix([0.02, STAND - 0.06, 0], [0.02, 0.52, 0], t);
      f.body(P, 4);
      f.legTo(1, [0.45, L.ankle, 0.13], [1, 0, 0.1]);
      f.legTo(-1, [-0.5, 0.11, -0.13], [0.6, -1, 0], [0.55, -0.83, 0]);
      for (const s of [1, -1] as Side[]) {
        f.arm(s, f.d(s, 0.12, -1, 0.02), f.d(s, 0.05, -1, 0.02));
        f.gear.push(...dumbbell(f, s, [1, 0, 0], 0.06));
      }
      f.work.add('th');
      return f;
    },
  },

  'leg-ext': {
    cam: { az: 16, el: 8 },
    pose(t) {
      const f = new Fig();
      f.body([0, 0.6, 0], -12);
      const ang = lerp(2, 95, t);
      for (const s of [1, -1] as Side[]) {
        f.leg(s, [1, 0.03, 0.03 * s], [Math.cos(rad(ang)), -Math.sin(rad(ang)) - 0.02, 0], [Math.cos(rad(ang - 70)), -Math.sin(rad(ang - 70)), 0]);
        f.armTo(s, add(f.P, [0.05, -0.04, 0.27 * s]), [0, 1, 0.3 * s]);
      }
      const an = mix(f.j.anR, f.j.anL, 0.5);
      const shin = norm(sub(f.j.anR, f.j.knR));
      const pad = add(an, mul(norm([shin[1], -shin[0], 0]), -0.06));
      f.gear.push(cap(add(pad, [0, 0, -0.22]), add(pad, [0, 0, 0.22]), 0.08, 'fg-padroll', 0.3));
      const knee = mix(f.j.knR, f.j.knL, 0.5);
      f.gear.push(cap(add(knee, [0, 0, 0.3]), add(pad, [0, 0, 0.3]), 0.03, 'fg-rail', 0.4));
      f.gear.push(...seat(f, 0.08), backPad(f, 0, 0.6));
      f.work.add('th');
      return f;
    },
  },

  'leg-curl': {
    cam: { az: 18, el: 12 },
    pose(t) {
      const f = new Fig();
      f.body([0, 0.62, 0], 92);
      const ang = lerp(105, 4, t);
      for (const s of [1, -1] as Side[]) {
        f.leg(s, [-1, -0.04, 0.02 * s], [-Math.cos(rad(ang)), Math.sin(rad(ang)), 0], [-0.2, -1, 0]);
        f.armTo(s, add(f.j.neck, [0.32, -0.18, 0.2 * s]), [0, 1, 0.5 * s]);
      }
      const an = mix(f.j.anR, f.j.anL, 0.5);
      const shin = norm(sub(f.j.anR, f.j.knR));
      const pad = add(an, mul(norm([-shin[1], shin[0], 0]), -0.06));
      f.gear.push(cap(add(pad, [0, 0, -0.22]), add(pad, [0, 0, 0.22]), 0.08, 'fg-padroll', 0.3));
      f.gear.push(box([-0.05, 0.5, 0], [0.62, 0.05, 0.17], 0, 'fg-pad'), box([-0.05, 0.24, 0], [0.4, 0.22, 0.04]));
      f.work.add('th');
      return f;
    },
  },

  hip: {
    cam: { az: 84, el: 24 },
    pose(t, o) {
      const out = Boolean(o.out);
      const f = new Fig();
      f.body([0, 0.58, 0], -14);
      const k = out ? t : 1 - t;
      const spread = lerp(0.8, 0.02, k);
      for (const s of [1, -1] as Side[]) {
        f.leg(s, f.d(s, spread, -0.2, 1), [0.05, -1, 0.1 * s], [1, -0.3, 0.15 * s]);
        f.armTo(s, add(f.P, [0.08, -0.02, 0.3 * s]), [0, 1, 0.4 * s]);
        const kn = f.j[`kn${S(s)}`];
        f.gear.push(box(add(kn, mul(f.R, (out ? 0.09 : -0.09) * s)), [0.08, 0.08, 0.025], 0, 'fg-pad', 0.1));
      }
      f.gear.push(...seat(f, 0.08), backPad(f, 0, 0.6));
      f.work.add('th');
      return f;
    },
  },

  calf: {
    cam: { az: 16, el: 6 },
    pose(t, o) {
      const seated = o.style === 'seated';
      const f = new Fig();
      const a = lerp(42, -24, t);
      const foot: V = [Math.cos(rad(a)), -Math.sin(rad(a)), 0];
      const toe: V = [0.14, 0.14, 0];
      const ankle = sub(toe, mul(foot, L.foot));
      if (seated) {
        f.body([-0.42, 0.56 + (ankle[1] - 0.06), 0], -4);
        for (const s of [1, -1] as Side[]) f.legTo(s, add(ankle, [0, 0, 0.14 * s]), [1, 0.3, 0.1 * s], foot);
        const knee = mix(f.j.knR, f.j.knL, 0.5);
        f.gear.push(box(add(knee, [-0.08, 0.07, 0]), [0.12, 0.035, 0.2], 0, 'fg-pad', 0.2));
        f.gear.push(box([-0.4, 0.27 + (ankle[1] - 0.06), 0], [0.2, 0.03, 0.17], 0, 'fg-pad'));
        for (const s of [1, -1] as Side[]) f.armTo(s, add(knee, [-0.08, 0.1, 0.22 * s]), [0, 1, 0.4 * s]);
      } else {
        f.body(add(ankle, [-0.02, L.sh + L.th - 0.01, 0]), 1);
        for (const s of [1, -1] as Side[]) f.legTo(s, add(ankle, [0, 0, 0.13 * s]), [1, 0, 0.1 * s], foot);
        for (const s of [1, -1] as Side[]) {
          f.armTo(s, add(f.j[`sh${S(s)}`], [0.08, 0.1, 0.12 * s]), [0, -1, 0.5 * s]);
          f.gear.push(box(add(f.j[`sh${S(s)}`], [0, 0.07, 0]), [0.08, 0.035, 0.06], 0, 'fg-pad', 0.1));
        }
      }
      f.gear.push(box([0.15, 0.06, 0], [0.18, 0.06, 0.25], 0, 'fg-frame'));
      f.work.add('sh');
      return f;
    },
  },

  'hanging-raise': {
    cam: { az: 32, el: 6 },
    pose(t) {
      const f = new Fig();
      const bar = 2.25;
      const lean = lerp(-24, -3, t);
      const a = rad(lean);
      const U: V = [Math.sin(a), Math.cos(a), 0];
      const sc: V = [lerp(-0.08, -0.02, t), bar - 0.6, 0];
      f.body(sub(add(sc, mul(U, 0.035)), mul(U, L.torso)), lean);
      const ang = lerp(100, 4, t);
      for (const s of [1, -1] as Side[]) {
        f.armTo(s, [0.02, bar, 0.3 * s], [0, -1, 0.5 * s]);
        const d: V = [Math.sin(rad(ang)), -Math.cos(rad(ang)), 0.02 * s];
        f.leg(s, d, d, [0.4, -1, 0]);
      }
      f.gear.push(cap([0.02, bar, -0.7], [0.02, bar, 0.7], 0.035, 'fg-bar', -1));
      f.work.add('abs');
      return f;
    },
  },

  'cable-crunch': {
    cam: { az: 26, el: 8 },
    pose(t) {
      const f = new Fig();
      const lean = lerp(88, 18, t);
      f.body([lerp(-0.12, -0.02, t), 0.52, 0], lean, { nod: lerp(30, 5, t) });
      for (const s of [1, -1] as Side[]) {
        f.legTo(s, [-0.42, 0.06, 0.13 * s], [0, -1, 0], [-1, -0.2, 0]);
        const side = add(f.j.head, mul(f.R, 0.11 * s));
        f.armTo(s, add(side, mul(f.U, -0.05)), add(f.F, [0, 0, 0.3 * s]));
      }
      f.gear.push(...rope(f, [0.35, 2.15, 0], 0.15));
      f.work.add('abs');
      return f;
    },
  },

  'ab-wheel': {
    cam: { az: 22, el: 8 },
    pose(t) {
      const f = new Fig();
      const knee: V = [-0.32, 0.06, 0];
      const hipAng = lerp(30, 70, t);
      const P: V = add(knee, [Math.sin(rad(hipAng)) * L.th, Math.cos(rad(hipAng)) * L.th, 0]);
      f.body(P, lerp(52, 82, t), { nod: -6 });
      for (const s of [1, -1] as Side[]) f.legTo(s, [knee[0] - L.sh, 0.08, 0.12 * s], [0, -1, 0], [-0.5, -1, 0]);
      const wheel: V = [lerp(0.38, 0.95, t), 0.09, 0];
      for (const s of [1, -1] as Side[]) f.armTo(s, add(wheel, [0, 0.02, 0.07 * s]), [-1, 0, 0]);
      f.gear.push(disc(wheel, [0, 0, 1], 0.09, 'fg-plate', 0.3), cap(add(wheel, [0, 0, -0.12]), add(wheel, [0, 0, 0.12]), 0.025, 'fg-bar', 0.3));
      f.work.add('abs');
      return f;
    },
  },

  'reverse-crunch': {
    cam: { az: 22, el: 12 },
    pose(t) {
      const f = new Fig();
      const lift = lerp(0.12, 0, t);
      f.body([0.05, 0.13 + lift, 0], lerp(-74, -90, t));
      const ang = lerp(150, 60, t);
      for (const s of [1, -1] as Side[]) {
        f.leg(s, norm([-Math.cos(rad(ang)), Math.sin(rad(ang)), 0.03 * s]), norm([1, -0.4 + t * 0.2, 0]), [0.4, 1, 0]);
        f.armTo(s, add(f.P, [0.1, -0.1 - lift, 0.28 * s]), [0, 1, 0.5 * s]);
      }
      f.work.add('abs');
      return f;
    },
  },

  vacuum: {
    cam: { az: 22, el: 5 },
    pose(t) {
      const f = new Fig();
      f.stand([0, STAND, 0], 0, { stance: 0.13 });
      for (const s of [1, -1] as Side[]) f.armTo(s, add(f.P, [0.02, 0.08, 0.2 * s]), [-1, 0, 1 * s]);
      f.belly = 1 - t;
      f.work.add('abs');
      return f;
    },
  },
};


/* ------------------------------------------------------ projection ---- */

/**
 * One path of a frame. `c` holds two kinds of class: its geometry (l, a
 * stroked line; p, a filled shape; e, an ellipse; h, the gap drawn round a
 * limb in the card's own colour) and its ink (fb body, fw working muscle,
 * far for the side turned away, fg-* for the equipment).
 */
export interface Shape {
  d: string;
  c: string;
  w?: number;
}

function camera(c: Cam) {
  const az = rad(c.az);
  const el = rad(c.el);
  const back: V = [Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)];
  const right = norm(cross(Y, back));
  const up = cross(back, right);
  return {
    back,
    p: (v: V): [number, number] => [dot(v, right), -dot(v, up)],
    z: (v: V): number => dot(v, back),
  };
}
type Camera = ReturnType<typeof camera>;

const r3 = (n: number) => Math.round(n * 1000) / 1000;

function hull2(pts: [number, number][]): [number, number][] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const turn = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo: [number, number][] = [];
  for (const q of p) {
    while (lo.length >= 2 && turn(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop();
    lo.push(q);
  }
  const hi: [number, number][] = [];
  for (const q of [...p].reverse()) {
    while (hi.length >= 2 && turn(hi[hi.length - 2], hi[hi.length - 1], q) <= 0) hi.pop();
    hi.push(q);
  }
  return [...lo.slice(0, -1), ...hi.slice(0, -1)];
}

const polyD = (pts: [number, number][]) => `M${pts.map((q) => `${r3(q[0])} ${r3(q[1])}`).join('L')}Z`;

function ellD(cx: number, cy: number, rx: number, ry: number, rot: number): string {
  const a = rad(rot);
  const dx = rx * Math.cos(a);
  const dy = rx * Math.sin(a);
  const r = `${r3(rx)} ${r3(Math.max(ry, 0.004))} ${r3(rot)}`;
  return `M${r3(cx + dx)} ${r3(cy + dy)}A${r} 1 0 ${r3(cx - dx)} ${r3(cy - dy)}A${r} 1 0 ${r3(cx + dx)} ${r3(cy + dy)}Z`;
}

/** A disc in space, seen by the camera: an ellipse. */
function discD(cam: Camera, o: V, n: V, r: number): string {
  const [x, y] = cam.p(o);
  const [nx, ny] = cam.p(add(o, n));
  const flat = Math.abs(dot(n, cam.back));
  const rot = Math.hypot(nx - x, ny - y) < 1e-6 ? 0 : (Math.atan2(ny - y, nx - x) * 180) / Math.PI + 90;
  return ellD(x, y, r, r * Math.max(flat, 0.08), rot);
}

/** Points on the torso's surface, for its outline and the parts inked as working. */
function torsoPts(f: Fig, part: string): V[] {
  const { P, U, F, R } = f;
  const at = (up: number, out: number, fwd: number): V => add(add(add(P, mul(U, up)), mul(R, out)), mul(F, fwd));
  const belly = 0.1 - 0.065 * f.belly;
  // [height up the torso, half width, depth in front, depth behind]
  const rows: Record<string, [number, number, number, number][]> = {
    all: [[0.46, 0.17, 0.08, 0.09], [0.32, 0.165, 0.12, 0.1], [0.16, 0.13, belly, 0.08], [0.0, 0.15, 0.09, 0.1]],
    chest: [[0.42, 0.15, 0.1, -0.01], [0.27, 0.15, 0.12, -0.01]],
    back: [[0.44, 0.165, 0.01, 0.1], [0.3, 0.16, 0.01, 0.1], [0.14, 0.12, 0.01, 0.08]],
    traps: [[0.5, 0.09, 0.0, 0.06], [0.36, 0.12, -0.02, 0.09], [0.3, 0.05, -0.02, 0.09]],
    abs: [[0.3, 0.11, 0.12, -0.02], [0.04, 0.11, belly, -0.02]],
    lowback: [[0.24, 0.1, -0.03, 0.09], [0.02, 0.12, -0.03, 0.1]],
    glutes: [[0.06, 0.15, -0.04, 0.11], [-0.1, 0.14, -0.04, 0.12]],
  };
  const out: V[] = [];
  for (const [u, w, fr, bk] of rows[part]) for (const s of [1, -1]) out.push(at(u, w * s, fr), at(u, w * s, -bk));
  if (part === 'all') out.push(f.j.shR, f.j.shL);
  return out;
}

const W = { ua: 0.1, fa: 0.082, hand: 0.06, th: 0.15, sh: 0.11, foot: 0.07, head: 0.095 };
/** The gap round a limb, so one in front of the body reads against it. */
const GAP = 0.035;

/** Every path of a figure at one instant, far to near. */
function frameOf(f: Fig, cam: Camera): Shape[] {
  const units: { z: number; s: Shape[] }[] = [];
  const pt = (v: V) => {
    const [x, y] = cam.p(v);
    return `${r3(x)} ${r3(y)}`;
  };
  const line = (a: V, b: V, w: number, c: string): Shape => ({ d: `M${pt(a)}L${pt(b)}`, c: `l ${c}`, w });
  const gap = (a: V, b: V, w: number): Shape => line(a, b, w + GAP, 'h');
  const zOf = (pts: V[]) => pts.reduce((a, v) => a + cam.z(v), 0) / pts.length;

  const centre = cam.z(add(f.P, mul(f.U, 0.25)));
  const far = (s: Side) => cam.z(f.j[`sh${S(s)}`]) < centre - 0.02 && cam.z(f.j[`hip${S(s)}`]) < centre - 0.02;
  const ink = (part: string, s: Side) =>
    (f.work.has(part) || f.work.has(part + S(s)) ? 'fw' : 'fb') + (far(s) ? ' far' : '');

  const torso: Shape[] = [{ d: polyD(hull2(torsoPts(f, 'all').map(cam.p))), c: 'p fb', w: 0.03 }];
  for (const part of ['back', 'traps', 'lowback', 'glutes', 'chest', 'abs']) {
    if (!f.work.has(part)) continue;
    const front = part === 'chest' || part === 'abs';
    if (dot(f.F, cam.back) * (front ? 1 : -1) < -0.2) continue;
    torso.push({ d: polyD(hull2(torsoPts(f, part).map(cam.p))), c: 'p fw', w: 0.02 });
  }
  if (f.work.has('delt')) {
    for (const s of [1, -1] as Side[]) {
      if (far(s)) continue;
      const [x, y] = cam.p(add(f.j[`sh${S(s)}`], mul(f.U, -0.03)));
      torso.push({ d: ellD(x, y, 0.066, 0.066, 0), c: 'e fw' });
    }
  }
  units.push({ z: centre, s: torso });

  const [hx, hy] = cam.p(f.j.head);
  units.push({ z: cam.z(f.j.head), s: [{ d: ellD(hx, hy, W.head + GAP / 2, W.head + GAP / 2, 0), c: 'e h' }, { d: ellD(hx, hy, W.head, W.head, 0), c: 'e fb' }] });

  for (const s of [1, -1] as Side[]) {
    const n = S(s);
    const [sh, el, wr, ha] = [f.j[`sh${n}`], f.j[`el${n}`], f.j[`wr${n}`], f.j[`ha${n}`]];
    units.push({
      z: zOf([el, wr, ha]),
      s: [
        gap(sh, el, W.ua), gap(el, wr, W.fa), gap(wr, ha, W.hand),
        line(sh, el, W.ua, ink('ua', s)), line(el, wr, W.fa, ink('fa', s)), line(wr, ha, W.hand, ink('hand', s)),
      ],
    });
    const [hip, kn, an, to] = [f.j[`hip${n}`], f.j[`kn${n}`], f.j[`an${n}`], f.j[`to${n}`]];
    const heel = add(an, mul(norm(sub(an, to)), 0.04));
    units.push({
      z: zOf([hip, kn, an]),
      s: [
        gap(hip, kn, W.th), gap(kn, an, W.sh), gap(heel, to, W.foot),
        line(hip, kn, W.th, ink('th', s)), line(kn, an, W.sh, ink('sh', s)), line(heel, to, W.foot, ink('foot', s)),
      ],
    });
  }

  for (const p of f.gear) {
    const bias = (p.z ?? 0) * 0.5;
    if (p.k === 'cap') {
      const solid = p.c !== 'fg-cable';
      units.push({ z: zOf([p.a, p.b]) + bias, s: solid ? [gap(p.a, p.b, p.w), line(p.a, p.b, p.w, p.c)] : [line(p.a, p.b, p.w, p.c)] });
    } else if (p.k === 'hull') {
      units.push({ z: zOf(p.pts) + bias, s: [{ d: polyD(hull2(p.pts.map(cam.p))), c: `g ${p.c}`, w: p.w ?? 0.012 }] });
    } else if (p.k === 'ball') {
      const [x, y] = cam.p(p.o);
      units.push({ z: cam.z(p.o) + bias, s: [{ d: ellD(x, y, p.r, p.r, 0), c: `e ${p.c}` }] });
    } else {
      units.push({ z: cam.z(p.o) + bias, s: [{ d: discD(cam, p.o, p.n, p.r), c: `e ${p.c}` }] });
    }
  }
  units.sort((a, b) => a.z - b.z);
  return units.flatMap((u) => u.s);
}

/* ---------------------------------------------------------- layout ---- */

export interface Layout {
  /** A 5:4 frame that holds the whole rep, so the picture does not breathe as it plays. */
  viewBox: string;
  /** The paths at t: 0 is the contraction, 1 the stretch. */
  frame(t: number): Shape[];
}

export function layout(demo: Demo): Layout {
  const pat = PATTERNS[demo.p] ?? PATTERNS.vacuum;
  const rest = pat.pose(0, demo);
  const cam = camera(rest.cam ?? pat.cam);
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  const put = (v: V, r: number) => {
    const [x, y] = cam.p(v);
    b[0] = Math.min(b[0], x - r);
    b[1] = Math.min(b[1], y - r);
    b[2] = Math.max(b[2], x + r);
    b[3] = Math.max(b[3], y + r);
  };
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const f = pat.pose(t, demo);
    for (const v of Object.values(f.j)) put(v, 0.11);
    for (const p of f.gear) {
      if (p.k === 'cap') {
        put(p.a, p.w);
        put(p.b, p.w);
      } else if (p.k === 'hull') for (const q of p.pts) put(q, 0.01);
      else put(p.o, p.r);
    }
  }
  // The floor: a disc under the figure at rest, seen at the camera's angle.
  const js = Object.values(rest.j);
  const xs = js.map((v) => v[0]);
  const zs = js.map((v) => v[2]);
  const fc: V = [(Math.min(...xs) + Math.max(...xs)) / 2, 0, (Math.min(...zs) + Math.max(...zs)) / 2];
  const fr = Math.max(0.55, (Math.max(...xs) - Math.min(...xs)) / 2 + 0.35);
  const floor: Shape = { d: discD(cam, fc, Y, fr), c: 'e fg-floor' };
  b[3] = Math.max(b[3], cam.p(fc)[1] + fr * Math.abs(cam.back[1]) * 0.6);

  let w = (b[2] - b[0]) * 1.08;
  let h = (b[3] - b[1]) * 1.08;
  if (w / h > 1.25) h = w / 1.25;
  else w = h * 1.25;
  const cx = (b[0] + b[2]) / 2;
  const cy = (b[1] + b[3]) / 2;
  return {
    viewBox: [cx - w / 2, cy - h / 2, w, h].map(r3).join(' '),
    frame: (t) => [floor, ...frameOf(pat.pose(t, demo), cam)],
  };
}

export const hasPattern = (p: string): boolean => p in PATTERNS;

/* ----------------------------------------------------------- tempo ---- */

export interface Timing {
  /** Seconds lowering into the stretch, paused there, lifting, held at the top. */
  down: number;
  pause: number;
  up: number;
  top: number;
}

/** The program's tempo for a movement. */
export function timing(m: { iso?: boolean; heavy?: boolean; down?: number; squeeze?: number; pause?: number; demo?: Demo }): Timing {
  if (m.demo?.p === 'vacuum') return { down: 1.4, pause: 0.8, up: 1.2, top: 3 };
  if (m.iso) return { down: 3, pause: m.pause ?? 1, up: 1, top: m.squeeze ?? 0.3 };
  return { down: m.down ?? (m.heavy ? 2 : 1.8), pause: m.pause ?? 0.3, up: 1, top: m.squeeze ?? 0.4 };
}

const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

/** Where in the rep the figure is, `s` seconds into the loop. */
export function phase(tm: Timing, s: number): number {
  const total = tm.down + tm.pause + tm.up + tm.top;
  let x = s % total;
  if (x < tm.down) return ease(x / tm.down);
  x -= tm.down;
  if (x < tm.pause) return 1;
  x -= tm.pause;
  if (x < tm.up) return 1 - ease(x / tm.up);
  return 0;
}

/* ---------------------------------------------------------- player ---- */

const NS = 'http://www.w3.org/2000/svg';

/**
 * A demonstration in an <svg>. The paths are a pool reused frame to frame, so
 * playing allocates almost nothing. `still()` is for reduced motion: the
 * contraction, with the stretch faint behind it.
 */
export class Player {
  private lay: Layout;
  private ghost: SVGGElement;
  private main: SVGGElement;
  private pools = new Map<SVGGElement, SVGPathElement[]>();

  constructor(svg: SVGSVGElement, demo: Demo) {
    this.lay = layout(demo);
    svg.setAttribute('viewBox', this.lay.viewBox);
    this.ghost = document.createElementNS(NS, 'g');
    this.ghost.setAttribute('class', 'ghost');
    this.main = document.createElementNS(NS, 'g');
    svg.replaceChildren(this.ghost, this.main);
  }

  private paint(g: SVGGElement, list: Shape[]): void {
    const pool = this.pools.get(g) ?? [];
    this.pools.set(g, pool);
    while (pool.length < list.length) pool.push(g.appendChild(document.createElementNS(NS, 'path')));
    list.forEach((sh, i) => {
      const p = pool[i];
      p.setAttribute('d', sh.d);
      p.setAttribute('class', sh.c);
      if (sh.w != null) p.setAttribute('stroke-width', String(sh.w));
      else p.removeAttribute('stroke-width');
    });
    for (let i = list.length; i < pool.length; i++) pool[i].setAttribute('d', '');
  }

  draw(t: number): void {
    this.paint(this.ghost, []);
    this.paint(this.main, this.lay.frame(t));
  }

  still(): void {
    this.paint(this.ghost, this.lay.frame(1).slice(1));
    this.paint(this.main, this.lay.frame(0));
  }
}

/* ------------------------------------------------------ muscle map ---- */

/** A region of the muscle map: `g` names the group from moves.ts it stands for. */
export interface MapShape extends Shape {
  g?: string;
}

/**
 * The same figure standing, seen from the front or from behind, with each
 * muscle group a region the page can colour. Groups only one view can show
 * (biceps in front, hamstrings behind) appear in that view only.
 */
export function muscleMap(view: 'front' | 'back'): { viewBox: string; shapes: MapShape[] } {
  const f = new Fig().body([0, STAND, 0], 0);
  for (const s of [1, -1] as Side[]) {
    f.arm(s, f.d(s, 0.36, -1, 0), f.d(s, 0.28, -1, 0.02));
    f.legTo(s, [0, L.ankle, 0.17 * s], [1, 0, 0.1 * s], [0.6, -0.35, 0.2 * s]);
  }
  const front = view === 'front';
  const cam = camera({ az: front ? 90 : -90, el: 0 });
  const pt = (v: V) => cam.p(v).map(r3).join(' ');
  const line = (a: V, b: V, w: number, g?: string): MapShape[] => [
    { d: `M${pt(a)}L${pt(b)}`, c: 'l h', w: w + GAP },
    { d: `M${pt(a)}L${pt(b)}`, c: g ? 'l mg' : 'l mb', w, g },
  ];
  const patch = (part: string, g: string): MapShape => ({ d: polyD(hull2(torsoPts(f, part).map(cam.p))), c: 'p mg', w: 0.02, g });
  const ball = (o: V, r: number, g: string): MapShape[] => {
    const [x, y] = cam.p(o);
    return [{ d: ellD(x, y, r + GAP / 2, r + GAP / 2, 0), c: 'e h' }, { d: ellD(x, y, r, r, 0), c: 'e mg', g }];
  };

  const out: MapShape[] = [{ d: polyD(hull2(torsoPts(f, 'all').map(cam.p))), c: 'p mb', w: 0.03 }];
  if (front) out.push(patch('chest', 'chest'), patch('abs', 'abs'));
  else out.push(patch('back', 'back'), patch('lowback', 'back'), patch('traps', 'traps'));
  const [hx, hy] = cam.p(f.j.head);
  out.push({ d: ellD(hx, hy, W.head, W.head, 0), c: 'e mb' });
  for (const s of [1, -1] as Side[]) {
    const n = S(s);
    const heel = add(f.j[`an${n}`], mul(norm(sub(f.j[`an${n}`], f.j[`to${n}`])), 0.04));
    out.push(
      ...line(f.j[`hip${n}`], f.j[`kn${n}`], W.th, front ? 'quads' : 'hamstrings'),
      ...line(f.j[`kn${n}`], f.j[`an${n}`], W.sh, front ? undefined : 'calves'),
      ...line(heel, f.j[`to${n}`], W.foot),
      ...line(f.j[`sh${n}`], f.j[`el${n}`], W.ua, front ? 'biceps' : 'triceps'),
      ...line(f.j[`el${n}`], f.j[`wr${n}`], W.fa, 'forearms'),
      ...line(f.j[`wr${n}`], f.j[`ha${n}`], W.hand),
    );
  }
  // On top of the limbs: the glutes over the hamstrings, the delts over the arms.
  if (!front) out.push({ ...patch('glutes', 'hips'), w: 0.05 });
  for (const s of [1, -1] as Side[]) {
    const sh = f.j[`sh${S(s)}`];
    out.push(...ball(add(sh, mul(f.U, -0.025)), 0.062, front ? 'front-delt' : 'rear-delt'));
    out.push(...ball(add(add(sh, mul(f.R, 0.06 * s)), mul(f.U, -0.05)), 0.048, 'side-delt'));
  }
  const xs: number[] = [];
  const ys: number[] = [];
  for (const v of Object.values(f.j)) {
    const [x, y] = cam.p(v);
    xs.push(x);
    ys.push(y);
  }
  const pad = 0.14;
  const x0 = Math.min(...xs) - pad;
  const y0 = Math.min(...ys) - pad;
  return { viewBox: [x0, y0, Math.max(...xs) + pad - x0, Math.max(...ys) + pad - y0].map(r3).join(' '), shapes: out };
}
