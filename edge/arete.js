/**
 * The training log's storage: /artifacts/private/api/arete.
 *
 * Reached only through the archive's gate in index.js, so every request here
 * has already passed Cloudflare Access and had its signed token verified.
 *
 * One KV key per document, in the archive's namespace under `arete:`:
 *
 *   arete:s:c<cycle>-w<week>-d<day>   one session's sets
 *   arete:b:<YYYY-MM-DD>              one body check-in
 *   arete:lifts                       the numbers that set the start weights
 *   arete:program                     the program itself, read only: written
 *                                         by `npm run arete -- push`, never here
 *   arete-media:<name>                its videos and drawings, a prefix apart so
 *                                         the documents' listing never reads them
 *
 * A key per session rather than one log, because KV has no transactions: two
 * saves of one document could lose one, but a save of Tuesday's session can
 * never overwrite Monday's. Nothing is deleted. Clearing a session saves it
 * empty, so a stale copy on another device cannot bring it back: every
 * document carries `u`, when it last changed, and the page keeps the newer.
 */

const PREFIX = 'arete:';
const MEDIA_PREFIX = 'arete-media:';
/** A library file's served name (scripts/arete.mjs): source, then its own name. */
const MEDIA_NAME = /^(?:rd|ek|wg|wv)-[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(mp4|jpg|webp|png|svg|gif)$/;
const TYPES = { mp4: 'video/mp4', jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml', gif: 'image/gif' };
const KEY = /^(s:c[1-9]-w(?:[1-9]|1[0-2])-d[1-5]|b:\d{4}-\d{2}-\d{2}|lifts)$/;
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
  if (key.startsWith('s:')) {
    if (doc.x != null && (typeof doc.x !== 'object' || Array.isArray(doc.x))) return 'A session keeps its exercises in `x`.';
    for (const [id, e] of Object.entries(doc.x ?? {})) {
      if (!/^[AB][1-5]-\d{1,2}$/.test(id)) return `No exercise is called ${id}.`;
      if (!e || typeof e !== 'object' || !num(e.kg) || !Array.isArray(e.r) || e.r.length > 8 || !e.r.every(num)) {
        return `${id} needs a weight and a list of reps.`;
      }
    }
  } else if (key.startsWith('b:')) {
    if (!num(doc.bw) || !num(doc.wa)) return 'A check-in is a bodyweight and a waist, in numbers.';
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
