#!/usr/bin/env node
/**
 * Arete's private side: the program and the exercise library it draws
 * its demonstrations from. Both live in private/arete/ (gitignored) and
 * reach the page only through KV, behind Cloudflare Access.
 *
 *   npm run arete -- library       download the library, rebuild its index
 *   npm run arete -- index         rebuild the index from what is on disk
 *   npm run arete -- find lat row  search the library by name
 *   npm run arete -- push          upload program.json and its media to KV
 *   npm run arete -- push --dry-run
 *
 * The library is every exercise in four open sources, with its pictures,
 * videos and muscles, so adding an exercise to the program means naming a
 * library entry: its media is already here.
 *
 *   wger (wger.de)         986 exercises: line drawings and 3D renders (CC BY-SA
 *                          3.0/4.0, CC0) and its animated videos (CC BY-SA 4.0),
 *                          re-encoded to 480p. Photos and filmed videos are left
 *                          out: the page shows no real people (drawn() below).
 *   Everkinetic (GitHub)   293 exercises: line drawings, start and end (CC BY-SA 4.0)
 *   RepDB, free tier       708 exercises: colour drawings, start and peak. Free to
 *                          use inside an app with a credit; never to be republished
 *                          as a dataset, which is one reason none of this is committed.
 *   Open Exercises Dataset 1,157 exercises, each a drawn animation of the whole rep with
 *                          the working muscles coloured (CC BY 4.0, by Laurent Wu)
 *
 * `library` skips whatever is already on disk, so running it again picks up
 * only what the sources have added. The videos need ffmpeg; `push` needs
 * wrangler signed in with access to KV (npx wrangler login).
 *
 * In development, areteDev() (astro.config.mjs) answers the page's API
 * from these files, so the page runs locally with the real program.
 */
import { access, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';

const run = promisify(execFile);
const REPO = path.resolve(import.meta.dirname, '..');
const PRIVATE = path.join(REPO, 'private', 'arete');
const PROGRAM = path.join(PRIVATE, 'program.json');
const ROOT = path.join(PRIVATE, 'library');
const HEADERS = { 'User-Agent': 'arete-library/1 (a personal training log)' };

const exists = (p) => access(p).then(() => true, () => false);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const writeJson = async (file, data) => {
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data, null, 1));
};
const readJson = async (file) => JSON.parse(await readFile(file, 'utf8'));

/** A response, null on 404, three tries on anything else. */
async function get(url) {
  for (let i = 1; ; i++) {
    const r = await fetch(url, { headers: HEADERS }).catch((e) => ({ ok: false, status: 0, e }));
    if (r.ok) return r;
    if (r.status === 404) return null;
    if (i === 3) throw new Error(`${url}: ${r.status || r.e?.message}`);
    await sleep(1500 * i);
  }
}
async function getJson(url) {
  const r = await get(url);
  if (!r) throw new Error(`${url}: not found`);
  return r.json();
}
/** Every page of a wger list. */
async function pages(url) {
  const out = [];
  for (let next = url; next; ) {
    const d = await getJson(next);
    out.push(...d.results);
    next = d.next;
  }
  return out;
}
/** Downloads to `file` unless it is there; false when the source has no such file. */
async function save(url, file) {
  if (await exists(file)) return true;
  const r = await get(url);
  if (!r) return false;
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(`${file}.part`, Buffer.from(await r.arrayBuffer()));
  await rename(`${file}.part`, file);
  return true;
}
async function pool(items, n, fn) {
  let i = 0;
  let done = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < items.length) {
      await fn(items[i++]);
      if (++done % 50 === 0) process.stdout.write(`  ${done}/${items.length}\n`);
    }
  }));
}

/* ------------------------------------------------------------ sources ---- */

/**
 * No real people on the page. wger pictures only if drawn (style 1 line art,
 * 2 3D, 3 low-poly; never 4 photo or 5 other) and not made by AI; videos only
 * if animated. wger does not mark which videos are filmed: so far all are,
 * except gustavo5's 3D animations.
 * ponytail: an author allowlist; look at a new author's videos before adding them.
 */
const drawn = (im) => ['1', '2', '3'].includes(String(im.style)) && !im.is_ai_generated;
const animated = (v) => ['gustavo5'].includes(v.license_author);

async function wger() {
  const dir = path.join(ROOT, 'wger');
  console.log('wger: exercises and videos');
  const exercises = await pages('https://wger.de/api/v2/exerciseinfo/?limit=200');
  const videos = await pages('https://wger.de/api/v2/video/?limit=200');
  await writeJson(path.join(dir, 'exercises.json'), exercises);
  await writeJson(path.join(dir, 'videos.json'), videos);

  const images = exercises.flatMap((e) => e.images ?? []).filter(drawn);
  console.log(`wger: ${images.length} pictures`);
  await pool(images, 6, (im) => save(im.image, path.join(dir, 'img', path.basename(new URL(im.image).pathname))));

  console.log(`wger: ${videos.filter(animated).length} animated videos, re-encoded to 480p`);
  await pool(videos.filter(animated), 2, async (v) => {
    const out = path.join(dir, 'video', `${v.uuid}.mp4`);
    const poster = path.join(dir, 'video', `${v.uuid}.jpg`);
    if ((await exists(out)) && (await exists(poster))) return;
    const tmp = path.join(ROOT, 'tmp', `${v.uuid}${path.extname(new URL(v.video).pathname).toLowerCase()}`);
    if (!(await save(v.video, tmp))) return;
    await mkdir(path.dirname(out), { recursive: true });
    // The short side to 480, no sound, the index at the front so it starts at once.
    await run('ffmpeg', ['-loglevel', 'error', '-y', '-i', tmp, '-an',
      '-vf', "scale='if(gt(iw,ih),-2,480)':'if(gt(iw,ih),480,-2)',fps=30",
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '30', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      `${out}.part.mp4`]);
    await rename(`${out}.part.mp4`, out);
    const at = Math.max(0.5, Number(v.duration || 3) * 0.3).toFixed(2);
    await run('ffmpeg', ['-loglevel', 'error', '-y', '-ss', at, '-i', out, '-frames:v', '1', '-q:v', '5', poster]);
    await rm(tmp);
  });
}

async function everkinetic() {
  const dir = path.join(ROOT, 'everkinetic');
  const base = 'https://raw.githubusercontent.com/everkinetic/data/main';
  console.log('everkinetic: exercises and drawings');
  const list = await getJson(`${base}/exercises.json`);
  await writeJson(path.join(dir, 'exercises.json'), list);
  const files = list.flatMap((e) => [`${e.id_num}-relaxation.svg`, `${e.id_num}-tension.svg`]);
  await pool(files, 8, (f) => save(`${base}/dist/svg/${f}`, path.join(dir, 'svg', f)));
}

async function repdb() {
  const dir = path.join(ROOT, 'repdb');
  if (await exists(path.join(dir, 'exercises.json'))) return;
  console.log('repdb: the free tier');
  const tgz = path.join(ROOT, 'tmp', 'repdb.tgz');
  await save('https://codeload.github.com/RepDB/exercise-dataset/tar.gz/refs/heads/main', tgz);
  await mkdir(dir, { recursive: true });
  // The data, the licence and the free images. Not premium-samples/: those
  // previews are for evaluation only and may not be used on a site.
  const top = 'exercise-dataset-main';
  await run('tar', ['-xzf', tgz, '-C', dir, '--strip-components=1',
    `${top}/exercises.json`, `${top}/LICENSE-DATA.md`, `${top}/ATTRIBUTION.md`, `${top}/images`]);
  await rm(tgz);
}

/** The animations as published, not re-encoded: an animated WebP plays in any browser, a phone saving power too. */
async function openExercises() {
  const dir = path.join(ROOT, 'oed');
  const base = 'https://laurentwu.github.io/open-exercises-dataset';
  console.log('open exercises: the data and an animation each');
  const data = await getJson(`${base}/data/en.json`);
  const list = Array.isArray(data) ? data : (data.exercises ?? Object.values(data));
  await writeJson(path.join(dir, 'exercises.json'), list);
  await pool(list.filter((e) => e.media?.webp), 8, (e) => save(`${base}/${e.media.webp}`, path.join(dir, 'media', path.basename(e.media.webp))));
}

/* -------------------------------------------------------------- index ---- */

/** Each source's muscle names, in the program's terms (src/lib/arete/moves.ts). */
const WGER_MUSCLE = {
  1: 'biceps', 2: 'front-delt', 4: 'chest', 5: 'triceps', 6: 'abs', 7: 'calves', 8: 'glutes', 9: 'traps',
  10: 'quads', 11: 'hamstrings', 12: 'lats', 13: 'biceps', 14: 'obliques', 15: 'calves',
};
const NAMED_MUSCLE = {
  // RepDB
  abductors: 'abductors', adductors: 'adductors', anterior_deltoid: 'front-delt', biceps_brachii: 'biceps',
  brachialis: 'biceps', brachioradialis: 'forearms', erector_spinae: 'lower-back', forearm_extensors: 'forearms',
  forearm_flexors: 'forearms', forearms: 'forearms', gastrocnemius: 'calves', gluteus_maximus: 'glutes',
  gluteus_medius: 'abductors', hamstrings: 'hamstrings', infraspinatus_teres_minor: 'rear-delt',
  lateral_deltoid: 'side-delt', latissimus_dorsi: 'lats', obliques: 'obliques', pectoralis_major: 'chest',
  posterior_deltoid: 'rear-delt', quadratus_lumborum: 'lower-back', quadriceps: 'quads', rectus_abdominis: 'abs',
  rhomboids: 'upper-back', soleus: 'calves', supraspinatus: 'side-delt', transverse_abdominis: 'abs',
  trapezius: 'traps', triceps_brachii: 'triceps',
  // Everkinetic, typos included
  chest: 'chest', triceps: 'triceps', shoulders: 'front-delt', should: 'front-delt', forearm: 'forearms',
  forerm: 'forearms', biceps: 'biceps', bicpes: 'biceps', 'upper back': 'upper-back', 'middle back': 'upper-back',
  back: 'upper-back', 'lateral deltoid': 'side-delt', 'rear deltoid': 'rear-delt', 'posterior deltoid': 'rear-delt',
  'lower back': 'lower-back', abdominals: 'abs', 'lower abdominals': 'abs', core: 'abs', lats: 'lats',
  hamstring: 'hamstrings', calves: 'calves', gluts: 'glutes', glutes: 'glutes', 'hip abductors': 'abductors',
};
/** The Open Exercises Dataset's names are the program's, but for the plurals. */
const OED_MUSCLE = (names) => names.map((n) => ({ 'front-delts': 'front-delt', 'side-delts': 'side-delt', 'rear-delts': 'rear-delt' })[n] ?? n);
const ours = (names) => [...new Set(names.flatMap((n) => String(n ?? '').split(',')).map((n) => NAMED_MUSCLE[n.trim().toLowerCase()]).filter(Boolean))];
const unsafeSvg = (text) => /<script|<foreignObject|\son[a-z]+\s*=|javascript:/i.test(text);
const rel = (...p) => path.join(...p).split(path.sep).join('/');

const LICENCE = { 1: 'CC BY-SA 3.0', 2: 'CC BY-SA 4.0', 3: 'CC0', 4: 'CC BY 4.0', 5: 'ODbL' };

async function index() {
  const out = [];

  const wx = await readJson(path.join(ROOT, 'wger', 'exercises.json'));
  const wv = await readJson(path.join(ROOT, 'wger', 'videos.json'));
  for (const e of wx) {
    const t = e.translations.find((x) => x.language === 2) ?? e.translations[0];
    if (!t) continue;
    const vids = [];
    for (const v of wv.filter((x) => x.exercise === e.id && animated(x))) {
      if (await exists(path.join(ROOT, 'wger', 'video', `${v.uuid}.mp4`))) {
        vids.push({ file: rel('wger', 'video', `${v.uuid}.mp4`), poster: rel('wger', 'video', `${v.uuid}.jpg`), credit: `${v.license_author || 'wger'}, ${LICENCE[v.license] ?? 'CC BY-SA 4.0'}` });
      }
    }
    const pics = [];
    for (const im of (e.images ?? []).filter(drawn)) {
      const f = rel('wger', 'img', path.basename(new URL(im.image).pathname));
      if (await exists(path.join(ROOT, f))) pics.push({ file: f, main: im.is_main, credit: `${im.license_author || e.license_author || 'wger'}, ${LICENCE[im.license] ?? ''}` });
    }
    out.push({
      id: `wger:${e.id}`, name: t.name.trim(), cat: e.category?.name, gear: e.equipment.map((x) => x.name),
      p: [...new Set(e.muscles.map((m) => WGER_MUSCLE[m.id]).filter(Boolean))],
      s: [...new Set(e.muscles_secondary.map((m) => WGER_MUSCLE[m.id]).filter(Boolean))],
      video: vids, images: pics, url: `https://wger.de/en/exercise/${e.id}/view/`,
    });
  }

  const ek = await readJson(path.join(ROOT, 'everkinetic', 'exercises.json'));
  for (const e of ek) {
    const frames = [];
    for (const k of ['relaxation', 'tension']) {
      const f = rel('everkinetic', 'svg', `${e.id_num}-${k}.svg`);
      if ((await exists(path.join(ROOT, f))) && !unsafeSvg(await readFile(path.join(ROOT, f), 'utf8'))) frames.push(f);
    }
    out.push({
      id: `ek:${e.id_num}`, name: e.title, cat: e.type, gear: e.equipment ?? [],
      p: ours([e.primary]), s: ours(e.secondary ?? []),
      frames: frames.length === 2 ? frames : [], credit: 'Everkinetic, CC BY-SA 4.0', steps: e.steps,
    });
  }

  const rd = (await readJson(path.join(ROOT, 'repdb', 'exercises.json'))).exercises;
  for (const e of rd) {
    const flat = Object.values(e.images?.flat ?? {}).map(String);
    const pick = (end) => flat.find((f) => f.endsWith(end));
    const frames = [pick('-start.webp'), pick('-peak.webp')].every(Boolean) ? [pick('-start.webp'), pick('-peak.webp')] : flat.slice(0, 1);
    out.push({
      id: `rd:${e.id}`, name: e.name_en, cat: e.category, gear: e.equipment ?? [],
      p: ours(e.primary_muscles ?? []), s: ours(e.secondary_muscles ?? []),
      frames: frames.map((f) => rel('repdb', f)), credit: 'RepDB (repdb.co)', steps: e.instructions_en,
    });
  }

  for (const e of await readJson(path.join(ROOT, 'oed', 'exercises.json'))) {
    const f = rel('oed', 'media', path.basename(e.media?.webp ?? ''));
    out.push({
      id: `oe:${e.id}`, name: e.name, cat: e.category, gear: e.equipment,
      p: OED_MUSCLE(e.muscles.primary), s: OED_MUSCLE(e.muscles.secondary),
      frames: e.media?.webp && (await exists(path.join(ROOT, f))) ? [f] : [], moving: true,
      credit: 'Open Exercises Dataset by Laurent Wu, CC BY 4.0', steps: e.steps,
    });
  }

  await writeJson(path.join(ROOT, 'index.json'), out);
  const n = (f) => out.filter(f).length;
  console.log(`index.json: ${out.length} exercises; ${n((x) => x.moving && x.frames.length)} drawn animations, ${n((x) => x.video?.length)} with video, ${n((x) => x.frames?.length === 2)} with start and end drawings, ${n((x) => x.images?.length)} with wger pictures`);
}

function find(words) {
  return readJson(path.join(ROOT, 'index.json')).then((all) => {
    const q = words.join(' ').toLowerCase().split(/\s+/).filter(Boolean);
    for (const x of all.filter((e) => q.every((w) => e.name.toLowerCase().includes(w)))) {
      const media = [x.moving && x.frames.length && 'animation', x.video?.length && `${x.video.length} video`, x.frames?.length === 2 && 'drawings', x.images?.length && `${x.images.length} pictures`].filter(Boolean).join(', ') || 'no media';
      console.log(`${x.id.padEnd(34)} ${x.name.padEnd(42)} ${media.padEnd(22)} ${x.p.join(', ')}${x.s.length ? ` | ${x.s.join(', ')}` : ''}`);
    }
  });
}

/* -------------------------------------------------------------- media ---- */

/**
 * What a library file is served as, and back. The names say where a file came
 * from, oe- the Open Exercises Dataset, rd- RepDB, ek- Everkinetic, wg- wger
 * pictures, wv- wger videos and their posters, and are what edge/arete.js
 * accepts (MEDIA_NAME). An oe- picture moves: the page can hold it still.
 */
const DIRS = { oe: 'oed/media', rd: 'repdb/images/flat', ek: 'everkinetic/svg', wg: 'wger/img', wv: 'wger/video' };
export function servedName(file) {
  for (const [k, dir] of Object.entries(DIRS)) if (file.startsWith(`${dir}/`)) return `${k}-${file.slice(dir.length + 1)}`;
  return null;
}
export function mediaFile(name) {
  const m = /^(oe|rd|ek|wg|wv)-([A-Za-z0-9][A-Za-z0-9._-]{0,120}\.(?:mp4|jpg|webp|png|svg|gif))$/.exec(name);
  return m ? path.join(ROOT, DIRS[m[1]], m[2]) : null;
}
const TYPES = { mp4: 'video/mp4', jpg: 'image/jpeg', webp: 'image/webp', png: 'image/png', svg: 'image/svg+xml', gif: 'image/gif' };

/**
 * The program as the page gets it. In program.json a movement or a drill names the
 * library entries it is shown with, `"use": ["rd:db-bench-press", "wger:75"]`
 * (ids from `find`); here each becomes the movement's media: the video of the
 * first wger entry that has one, and the drawings of the first other entry
 * (a RepDB or Everkinetic start and end, or a wger picture), each credited.
 */
const wgerCredit = (c) => c.replace(/, (?=[^,]*$)/, ', wger.de, '); // 'author, licence'
async function resolve(program) {
  const lib = new Map((await readJson(path.join(ROOT, 'index.json'))).map((x) => [x.id, x]));
  const dressed = ([key, { use = [], ...move }]) => {
    const media = {};
    const credit = [];
    for (const id of use) {
      const x = lib.get(id);
      if (!x) throw new Error(`${key}: ${id} is not in the library (npm run arete -- find <words>)`);
      const video = x.video?.[0];
      const pictures = x.frames ?? x.images?.slice(0, 1).map((i) => i.file);
      if (video && !media.video) {
        media.video = servedName(video.file);
        media.poster = servedName(video.poster);
        credit.push(`Animation: ${wgerCredit(video.credit)}, re-encoded`);
      } else if (!video && pictures?.length && !media.frames) {
        media.frames = pictures.map(servedName);
        const by = x.credit ?? wgerCredit(x.images.find((i) => i.file === pictures[0]).credit);
        credit.push(`${x.moving ? 'Animation' : pictures.length > 1 ? 'Drawings' : 'Picture'}: ${by}`);
      } else throw new Error(`${key}: ${id} adds nothing (already has its ${video ? 'video' : 'drawings'}, or the entry has no media)`);
    }
    return [key, use.length ? { ...move, media: { ...media, credit: credit.join(' · ') } } : move];
  };
  const all = (of) => Object.fromEntries(Object.entries(of ?? {}).map(dressed));
  return { ...program, moves: all(program.moves), drills: all(program.drills) };
}

/** Every media name the program uses. */
const mediaOf = (program) =>
  [...new Set([...Object.values(program.moves), ...Object.values(program.drills)].flatMap(({ media: m }) => (m ? [m.video, m.poster, ...(m.frames ?? [])].filter(Boolean) : [])))];

/* --------------------------------------------------------------- push ---- */

async function push(dry) {
  const program = await resolve(await readJson(PROGRAM));
  const names = mediaOf(program);
  const missing = [];
  for (const n of names) if (!mediaFile(n) || !(await exists(mediaFile(n)))) missing.push(n);
  if (missing.length) throw new Error(`Not in the library: ${missing.join(', ')}. Run: npm run arete -- library`);

  const wrangler = async (...args) => (await run('npx', ['wrangler', ...args], { cwd: REPO, maxBuffer: 256 << 20 })).stdout;
  const listed = await wrangler('kv', 'key', 'list', '--binding', 'ARTIFACTS', '--remote', '--prefix', 'arete-media:');
  const have = new Set(JSON.parse(listed.slice(listed.indexOf('['))).map((k) => k.name.slice('arete-media:'.length)));
  const fresh = names.filter((n) => !have.has(n));
  let bytes = 0;
  for (const n of fresh) bytes += (await stat(mediaFile(n))).size;
  console.log(`${names.length} media files in the program, ${fresh.length} to upload (${(bytes / 1e6).toFixed(1)} MB)`);
  if (dry) return fresh.forEach((n) => console.log(`  ${n}`));

  // Media first, so the program never names a file that is not there yet.
  // A bulk upload is capped at 100 MB, base64 included: batches of ~40 MB.
  const batches = [[]];
  let size = 0;
  for (const n of fresh) {
    const value = (await readFile(mediaFile(n))).toString('base64');
    if (size + value.length > 55e6 && batches.at(-1).length) batches.push([]), (size = 0);
    batches.at(-1).push({ key: `arete-media:${n}`, value, base64: true });
    size += value.length;
  }
  batches.push([{ key: 'arete:program', value: JSON.stringify({ ...program, u: new Date().toISOString() }) }]);
  for (const [i, batch] of batches.entries()) {
    if (!batch.length) continue;
    const file = path.join(tmpdir(), `arete-push-${process.pid}-${i}.json`);
    await writeFile(file, JSON.stringify(batch));
    try {
      await wrangler('kv', 'bulk', 'put', file, '--binding', 'ARTIFACTS', '--remote');
    } finally {
      await rm(file, { force: true });
    }
    console.log(`  uploaded ${batch.length} key${batch.length === 1 ? '' : 's'}`);
  }
  console.log('Done: reload the page to see it.');
}

/* ---------------------------------------------------------------- dev ---- */

/**
 * The page's API in `astro dev`, from private/arete/: the program as
 * program.json stands (edit it and reload), the media from the library, and
 * the log kept in memory for the life of the dev server. Never in a build.
 */
export function areteDev() {
  const docs = new Map();
  return {
    name: 'arete-dev',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/artifacts/private/api/arete', async (req, res) => {
        const send = (status, body, type = 'application/json; charset=utf-8') => {
          res.statusCode = status;
          res.setHeader('Content-Type', type);
          res.setHeader('Cache-Control', 'no-store');
          res.end(body);
        };
        try {
          const url = new URL(req.url ?? '/', 'http://dev');
          if (url.pathname === '/' && req.method === 'GET') {
            const out = Object.fromEntries(docs);
            if (await exists(PROGRAM)) out.program = { ...(await resolve(await readJson(PROGRAM))), u: (await stat(PROGRAM)).mtime.toISOString() };
            return send(200, JSON.stringify({ docs: out }));
          }
          const media = /^\/media\/([^/]+)$/.exec(url.pathname);
          if (media && req.method === 'GET') {
            const file = mediaFile(decodeURIComponent(media[1]));
            const body = file && (await readFile(file).catch(() => null));
            return body ? send(200, body, TYPES[file.split('.').pop()]) : send(404, 'Not found', 'text/plain');
          }
          const doc = /^\/doc\/([^/]+)$/.exec(url.pathname);
          if (doc && req.method === 'PUT') {
            let body = '';
            for await (const chunk of req) body += chunk;
            docs.set(decodeURIComponent(doc[1]), JSON.parse(body));
            return send(200, JSON.stringify({ ok: true }));
          }
          send(404, JSON.stringify({ error: 'not-found', message: 'No such endpoint.' }));
        } catch (err) {
          send(500, JSON.stringify({ error: 'dev', message: String(err) }));
        }
      });
    },
  };
}

/* ---------------------------------------------------------------- cli ---- */

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'find') await find(rest);
  else if (cmd === 'index') await index();
  // Any other word after it is a mistake, and a mistake must not upload.
  else if (cmd === 'push' && rest.every((a) => a === '--dry-run')) await push(rest.length > 0);
  else if (cmd === 'library') {
    await mkdir(path.join(ROOT, 'tmp'), { recursive: true });
    await openExercises();
    await repdb();
    await everkinetic();
    await wger();
    await rm(path.join(ROOT, 'tmp'), { recursive: true, force: true });
    await index();
  } else {
    console.error('usage: npm run arete -- library | index | find <words> | push [--dry-run]');
    process.exit(1);
  }
}
