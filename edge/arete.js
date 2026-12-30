/**
 * The training log's storage: /artifacts/private/api/arete.
 *
 * Reached only through the archive's gate in index.js, so every request here
 * has already passed Cloudflare Access and had its signed token verified.
 *
 * One KV key per document, in the archive's namespace under `arete:`:
 *
 *   arete:s:c<cycle>-w<week>-d<day>   one session's sets
 *   arete:b:<YYYY-MM-DD>              one body check-in, and the day's cardio
 *   arete:lifts                       the numbers that set the start weights
 *   arete:goals                       the numbers the owner aims for, by lift
 *                                         or measure, each with a day if it has one
 *   arete:week                        where the owner rests: the training day
 *                                         each of the two rest days follows
 *   arete:p:<A|B><day>-c<cycle>-w<week>  the owner's change to a day: from that
 *                                         week of that cycle on, these exercises
 *   arete:m:own-<when>                an exercise the owner made, for one the
 *                                         program does not have
 *   arete:program                     the program itself, read only: written
 *                                         by `npm run arete -- push`, never here
 *   arete-media:<name>                its videos and drawings, a prefix apart so
 *                                         the documents' listing never reads them
 *
 * Next to it, /coach asks a small language model to put what the page worked
 * out into words (coach.js).
 *
 * A key per session rather than one log, because KV has no transactions: two
 * saves of one document could lose one, but a save of Tuesday's session can
 * never overwrite Monday's. Nothing is deleted. Clearing a session saves it
 * empty, so a stale copy on another device cannot bring it back: every
 * document carries `u`, when it last changed, and the page keeps the newer.
 */

import { coach } from './coach.js';

const PREFIX = 'arete:';
const MEDIA_PREFIX = 'arete-media:';
/** A library file's served name (scripts/arete.mjs): source, then its own name. */
const MEDIA_NAME = /^(?:oe|rd|ek|wg|wv)-[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(mp4|jpg|webp|png|svg|gif)$/;
const TYPES = { mp4: 'video/mp4', jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml', gif: 'image/gif' };
const WEEK = '(?:[1-9]|1[0-2])';
const KEY = new RegExp(`^(s:c[1-9]\\d?-w${WEEK}-d[1-5]|p:[AB][1-5]-c[1-9]\\d?-w${WEEK}|m:own-[a-z0-9]{1,12}|b:\\d{4}-\\d{2}-\\d{2}|lifts|goals|week)$`);
/** An exercise's id: its version and day, and a number. */
const ID = /^[AB][1-5]-\d{1,3}$/;
const KINDS = new Set(['bb', 'bl', 'dl', 'db', 'ds', 'mc', 'm5', 'bw', 'bx', 'as', 'sec', 'st']);
/** Far more than a session needs; a cap so nothing unbounded is stored. */
const MAX_BYTES = 32 * 1024;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
const oops = (status, error, message) => json({ error, message }, status);

/**
 * @param {Request} request
 * @param {{ARTIFACTS: KVNamespace}} env
 * @param {string[]} rest  the path after /arete/, split on '/'
 */
export async function arete(request, env, rest) {
  if (!rest.length || (rest.length === 1 && rest[0] === '')) {
    if (request.method !== 'GET') return oops(405, 'method', 'GET only.');
    return json({ docs: await all(env) });
  }
  if (rest[0] === 'coach' && rest.length === 1) return coach(request, env);
  if (rest[0] === 'media' && rest.length === 2) return media(request, env, decodeURIComponent(rest[1]));
  if (rest[0] !== 'doc' || rest.length !== 2) return oops(404, 'not-found', 'No such endpoint.');

  const key = decodeURIComponent(rest[1]);
  if (!KEY.test(key)) return oops(404, 'not-found', 'No such document.');
  if (request.method !== 'PUT') return oops(405, 'method', 'PUT only.');

  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BYTES) return oops(413, 'too-large', 'That is too much for one document.');
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    return oops(400, 'bad-json', 'The body is not JSON.');
  }
  const why = invalid(key, doc);
  if (why) return oops(400, 'bad-doc', why);

  await env.ARTIFACTS.put(PREFIX + key, JSON.stringify(doc));
  return json({ ok: true, key, u: doc.u });
}

/**
 * A video or drawing. Byte ranges, which Safari needs to play a video, are
 * answered by index.js (withByteRanges) around this response. Cached a week
 * on the owner's device only; an SVG opened on its own runs nothing.
 */
async function media(request, env, name) {
  if (request.method !== 'GET' && request.method !== 'HEAD') return oops(405, 'method', 'GET only.');
  const m = MEDIA_NAME.exec(name);
  const body = m && (await env.ARTIFACTS.get(MEDIA_PREFIX + name, 'arrayBuffer'));
  if (!body) return new Response('Not found', { status: 404 });
  return new Response(request.method === 'HEAD' ? null : body, {
    headers: {
      'Content-Type': TYPES[m[1]],
      'Content-Length': String(body.byteLength),
      'Cache-Control': 'private, max-age=604800',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
    },
  });
}

/** Why a document cannot be stored, or '' when it can. */
function invalid(key, doc) {
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) return 'A document is a JSON object.';
  if (typeof doc.u !== 'string' || Number.isNaN(Date.parse(doc.u))) return 'A document says when it changed, as `u`.';
  const num = (v) => v == null || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 10000);
  // What a machine takes off the body, as help with a pull-up, is a weight under none.
  const kilos = (v) => num(typeof v === 'number' ? Math.abs(v) : v);
  const flag = (v) => v == null || typeof v === 'boolean';
  const list = (v, ok, most = 8) => Array.isArray(v) && v.length <= most && v.every(ok);
  if (key.startsWith('s:')) {
    if (doc.x != null && (typeof doc.x !== 'object' || Array.isArray(doc.x))) return 'A session keeps its exercises in `x`.';
    if (!flag(doc.f)) return 'Complete or not, `f` is true or false.';
    for (const [id, e] of Object.entries(doc.x ?? {})) {
      if (!ID.test(id)) return `No exercise is called ${id}.`;
      if (!e || typeof e !== 'object' || !kilos(e.kg) || !list(e.r, num) || !flag(e.d)) {
        return `${id} needs a weight and a list of reps.`;
      }
      // A set's own weight, by its place in `r`; what followed a set: the last, or the one at the place it names; and how many of the drops the card asks for were taken off.
      const place = (i) => i == null || (Number.isInteger(i) && i >= 0 && i < 8);
      if (!place(e.o) || (e.k != null && !list(e.k, kilos)) || (e.dr != null && !list(e.dr, (s) => s && typeof s === 'object' && kilos(s.kg) && num(s.r) && place(s.i), 24))) {
        return `${id}: a set's own weight is a number, and a drop is a weight and reps, after one of the sets.`;
      }
    }
  } else if (key.startsWith('p:')) {
    return doc.list === null ? '' : badDay(key, doc.list);
  } else if (key.startsWith('m:')) {
    const text = (v, n) => typeof v === 'string' && v.length <= n;
    const word = (v) => typeof v === 'string' && /^[a-z-]{1,20}$/.test(v);
    if (!text(doc.name, 120) || !doc.name.trim() || !word(doc.tool) || !KINDS.has(doc.k) || !list(doc.p, word) || !doc.p.length) {
      return 'An exercise has a name, what it is done with, a kind and the muscle it works.';
    }
    if ((doc.s != null && !list(doc.s, word)) || (doc.setup != null && !text(doc.setup, 2000)) || (doc.was != null && !list(doc.was, (v) => text(v, 120))) || !flag(doc.gone)) {
      return 'Up to 8 muscles that help, up to 2,000 characters on how it is done, and up to 8 names it had.';
    }
  } else if (key.startsWith('b:')) {
    if (!['bw', 'wa', 'ca', 'ar', 'ch', 'th'].every((k) => num(doc[k]))) return 'A check-in is numbers: a bodyweight, minutes of cardio, and the waist, an arm, the chest and a thigh in centimetres.';
  } else if (key === 'goals') {
    const all = Object.entries(doc).filter(([k]) => k !== 'u');
    if (all.length > 40 || !all.every(([k, g]) => /^[a-z0-9-]{1,60}$/.test(k) && g && typeof g === 'object' && g.v > 0 && num(g.v) && (g.by == null || /^\d{4}-\d{2}-\d{2}$/.test(g.by)))) {
      return 'A goal is a lift or a measure, a number, and a day or none; up to 40 of them.';
    }
  } else if (key === 'week') {
    const r = doc.rest;
    if (!Array.isArray(r) || r.length !== 2 || !r.every((d) => Number.isInteger(d) && d >= 1 && d <= 5)) {
      return 'Two rest days, each after a training day from 1 to 5, as `rest`.';
    }
  }
  return '';
}

/** Why a day's exercises, as the page changed them, cannot be stored. */
function badDay(key, list) {
  const day = key.slice(2, 4);
  const week = Number(key.split('-w')[1]);
  if ((day[0] === 'A') !== (week <= 6)) return `Version ${day[0]} is not trained in week ${week}.`;
  if (!Array.isArray(list) || list.length > 20) return 'A day is a list of up to 20 exercises, or null for the program\'s.';
  const text = (v, n) => typeof v === 'string' && v.length <= n;
  const int = (v, a, b) => Number.isInteger(v) && v >= a && v <= b;
  const ids = new Set();
  for (const x of list) {
    if (!x || typeof x !== 'object' || !text(x.id, 6) || !ID.test(x.id) || !x.id.startsWith(`${day}-`) || ids.has(x.id)) {
      return `Every exercise has an id of its own on ${day}.`;
    }
    ids.add(x.id);
    if (!text(x.n, 4) || !text(x.name, 120) || !text(x.t, 120) || !/^[a-z0-9-]{1,60}$/.test(x.mv ?? '') || !KINDS.has(x.k)) {
      return `${x.id} needs a number, a name, a note, a movement and a kind.`;
    }
    const range = x.lo === null ? x.hi === null : int(x.lo, 1, 999) && int(x.hi, x.lo, 999);
    if (!int(x.s, 1, 8) || !range) return `${x.id}: 1 to 8 sets, and a rep range or none.`;
    if (['w', 'hint', 'each', 'ref'].some((f) => x[f] != null && !text(x[f], 200)) || (x.rir != null && !int(x.rir, 0, 20))) {
      return `${x.id}: a note field is too long, or the reps in reserve are not 0 to 20.`;
    }
    if (x.wk != null && x.wk !== 0 && x.wk !== 1) return `${x.id}: an exercise of every second week is in the odd weeks (1) or the even ones (0).`;
    // Its rest in seconds; and whose place it took, by id, '' where the owner added it.
    if ((x.rest != null && !int(x.rest, 0, 900)) || (x.of != null && !text(x.of, 6))) {
      return `${x.id}: rest is up to 900 seconds, and what it stands in for is an id.`;
    }
    const b = x.base;
    if (b != null && (typeof b !== 'object' || !text(b.lift, 40) || !(b.ratio > 0 && b.ratio <= 3) || (b.why != null && !text(b.why, 200)))) {
      return `${x.id}: a start weight is a lift and a share of it.`;
    }
  }
  return '';
}

/** Every document, keyed without the prefix. */
async function all(env) {
  const keys = [];
  let cursor;
  do {
    const page = await env.ARTIFACTS.list({ prefix: PREFIX, cursor });
    for (const k of page.keys) keys.push(k.name);
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);

  const docs = {};
  // Bulk reads take up to 100 keys each, so a year of sessions costs a
  // handful of KV operations rather than one per session.
  for (let i = 0; i < keys.length; i += 100) {
    const found = await env.ARTIFACTS.get(keys.slice(i, i + 100), 'json');
    for (const [k, v] of found) if (v != null) docs[k.slice(PREFIX.length)] = v;
  }
  return docs;
}
