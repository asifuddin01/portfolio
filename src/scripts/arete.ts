/**
 * The training log (src/pages/artifacts/private/arete.astro).
 *
 * Local first: every change is written to this device at once and then sent to
 * /artifacts/private/api/arete, one document per session, so a set logged
 * with no signal is never lost and two devices never overwrite each other's
 * sessions. A document carries `u`, when it last changed; the newer one wins.
 *
 * The program itself arrives the same way, as the document `program`, which
 * only the private side writes (scripts/arete.mjs): this script fills the page
 * with it (applyProgram) and keeps it on the device beside the log. The numbers
 * come from src/lib/arete/engine.ts; each movement is shown by its animation or
 * drawings from the exercise library, or a figure from figure.ts where the
 * library had none that fit, beside the muscles it works (anatomy.ts).
 */
import {
  DAYS, DRILLS, KINDS, LIFTS, AIMS, PHASES, WEEKS, MAX_CYCLE, EX, CYCLES, cycleOf, phaseOf, programDay, dayList, wholeDay, isOn, idFor, sessionKey, blockStart, versionOf,
  loadProgram, applyEdits, exercise, grouped, numbered, insertAfter, pairWith, unpaired, placeOf, alone, changeDay, MAX_ROW, type Exercise, type Kind, type Lifts, type Own, type Program,
} from '../lib/arete/program.ts';
import { MOVES, GROUPS, TOOLS, MUSCLE_NAMES, isOwn, altsOf, swapsFor, restOf, restText, tempoOf, groupsOf, musclesOf, type Muscle } from '../lib/arete/moves.ts';
import { bodyMap, TAGS, TAPES, type Part, type View } from '../lib/arete/anatomy.ts';
import { Player, timing, phase, type Timing } from '../lib/arete/figure.ts';
import {
  targetFor, tgtText, lastLog, cell, fmt, kgText, rng, unitOf, got, history, metricOf, volume, plannedVolume,
  tonnage, daysDone, sessionSets, setsTyped, clock, going, lasted, recoveryFlag, nextUp, dayInfo, e1rm, logText, lower, logged, kgAt, repsAt, fromHere, afterSets, afterName, askAfter, askedAfter, AFTER, dropTo, warmUp,
  weekOrder, weekWords, dayMinutes, lastTime, MEASURES, TAPE, TAPE_DAYS, bodyweightAt, readings, trend, still, leaner, tapeDay, tapeSteps, cardioWeek, liftTrend, verdict, stranded,
  fit, strength, daily, sinceLast, plannedAt, nextSet, upNow, lastDone, setText, wasText, dropsAfter, goesBy, tiredAt, against, ahead, blockGoal, record, liftGoal, inGym, advice, measure, openAt, comesBack, next, taught, tenth, offBy, holds,
  type Ctx, type Session, type Entry, type Drop, type Check, type Measure, type Docs, type Point, type Ahead, type Aims, type LiftGoal, type Row,
} from '../lib/arete/engine.ts';

import {
  aheadFacts, brief, changeOf, comesNext, cue, invented, keepsAll, lastOfDay, lastOver, lastTrained, noteAt, noteFacts, noteLines, recordFacts, review, sessionFacts, slower, TASKS, viewLines,
  type Change, type Place, type Said,
} from '../lib/arete/coach.ts';

const API = '/artifacts/private/api/arete';
const MEDIA = `${API}/media/`;
const CACHE = 'arete-cache-v1';
/** The program's copy on this device, apart from the log: it is many times the size, and the log is written at every set. */
const PROGRAM = 'arete-program';
/** Sets an exercise can hold in one session, and exercises a day; the Worker refuses more. */
const MAX_SETS = 8;
/** Drops on one card, after all its sets together: as many as the log keeps. */
const MAX_DROPS = 24;
const MAX_DAY = 20;
const UI_KEY = 'arete-ui';
const REST_KEY = 'arete-rest';

/* ------------------------------------------------------------- DOM ---- */

type Kid = Node | string | number | null | undefined | false;
type Attrs = Record<string, string | number | boolean | null | undefined | EventListener>;

function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') (el as HTMLInputElement).value = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of kids) if (c != null && c !== false) el.append(typeof c === 'number' ? String(c) : c);
  return el;
}
const NS = 'http://www.w3.org/2000/svg';
function s<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, ...kids: (Node | string)[]): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  el.append(...kids);
  return el;
}
const $ = <T extends Element>(sel: string, root: ParentNode = document) => root.querySelector<T>(sel);
const $$ = <T extends Element>(sel: string, root: ParentNode = document) => [...root.querySelectorAll<T>(sel)];

/* ----------------------------------------------------------- state ---- */

let docs: Docs = {};
let dirty = new Set<string>();
/** The program has arrived and is loaded: until then there is nothing to draw. */
let ready = false;
type Mode = 'loading' | 'live' | 'saving' | 'local' | 'offline' | 'expired' | 'error';
let mode: Mode = 'loading';
const ui = { c: 1, w: 1, d: 1, view: 'session', mv: '' };
const ctx = (): Ctx => ({ docs, lifts: ((docs.lifts as Lifts | undefined) ?? {}) as Lifts });
/** The program's rest days, read from its week table: after which day each falls. */
let programRest: number[] = [];
/** Where the owner rests: their own choice once made, the program's until then. */
const restAfter = (): number[] => (docs.week as { rest?: number[] } | undefined)?.rest ?? programRest;

const today = (): string => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** A day in words, with its year once that is ten months ago. */
const nice = (iso?: string): string =>
  iso ? new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', ...(Date.now() - Date.parse(iso) > 300 * 864e5 ? { year: 'numeric' } : {}) }) : '';
const where = (c: number, w: number, d: number): string => `C${c} · W${w} · D${d}`;

/** Reads the log kept on this device. Until December 2026 the program was among its documents: it is handed back. */
function loadCache(): Program | undefined {
  try {
    const j = JSON.parse(localStorage.getItem(CACHE) ?? 'null');
    if (j && typeof j === 'object') {
      const { program, ...log } = j.docs ?? {};
      docs = log;
      dirty = new Set(j.dirty ?? []);
      return program;
    }
  } catch {
    /* a broken cache is replaced by the server's copy */
  }
}
/** The program kept on this device, if one is. */
function keptProgram(): Program | undefined {
  try {
    return JSON.parse(localStorage.getItem(PROGRAM) ?? 'null') ?? undefined;
  } catch {
    return undefined;
  }
}
function saveCache(): void {
  try {
    localStorage.setItem(CACHE, JSON.stringify({ docs, dirty: [...dirty] }));
  } catch {
    /* storage full or blocked: the server copy still works */
  }
}
/** The day last looked at, for as long as a workout lasts: later the page opens on the one there is to do. */
function loadUI(): boolean {
  try {
    const j = JSON.parse(localStorage.getItem(UI_KEY) ?? 'null');
    if (!j || !(Date.now() - j.at < 3 * 3600_000)) return false;
    ui.c = clamp(+j.c || 1, 1, MAX_CYCLE);
    ui.w = clamp(+j.w || 1, 1, WEEKS);
    ui.d = clamp(+j.d || 1, 1, 5);
    return true;
  } catch {
    return false;
  }
}
function saveUI(): void {
  try {
    localStorage.setItem(UI_KEY, JSON.stringify({ c: ui.c, w: ui.w, d: ui.d, at: Date.now() }));
  } catch {
    /* ignore */
  }
}
const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));
/** What a cycle trains, the owner's changes to it included, as each version ends. */
const trains = (c: number): Exercise[] => [6, 12].flatMap((w) => [1, 2, 3, 4, 5].flatMap((d) => [...wholeDay(w, d, c)]));
/** The numbers of the cycles this time round: 1–9, then 10–18. */
const round = (): number[] => CYCLES.map((_, i) => ui.c - ((ui.c - 1) % CYCLES.length) + i);
/** A cycle by number and name: "3 · Its name". */
const cycleName = (c: number): string => [c, cycleOf(c).name].filter(Boolean).join(' · ');
/** Where in a cycle, in words: A4 and B4 are "Day 4", B4 alone "Day 4, weeks 7–12". */
const whenIn = (at: readonly Exercise[]): string =>
  DAYS.flatMap((_, i) => {
    const vs = new Set(at.filter((x) => x.day === i + 1).map((x) => x.v));
    return vs.size ? [`Day ${i + 1}${vs.size > 1 ? '' : vs.has('A') ? ', weeks 1–6' : ', weeks 7–12'}`] : [];
  }).join(' · ');

/* ------------------------------------------------------------ sync ---- */

async function call(path = '', init: RequestInit = {}): Promise<Response> {
  const res = await fetch(API + path, {
    ...init,
    redirect: 'manual',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
  });
  if (res.type === 'opaqueredirect' || res.status === 0) throw Object.assign(new Error('expired'), { expired: true });
  return res;
}
const stamp = (d: unknown): number => {
  const u = d && typeof d === 'object' ? (d as { u?: unknown }).u : undefined;
  return typeof u === 'string' ? Date.parse(u) || 0 : 0;
};

async function pull(): Promise<void> {
  try {
    const res = await call();
    const json = (res.headers.get('content-type') ?? '').includes('json');
    if (!json) return setMode('local');
    const body = await res.json().catch(() => ({}));
    if (!res.ok) return setMode('error', body.message ?? `The log server answered ${res.status}.`);
    const { program, ...server } = (body.docs ?? {}) as Docs;
    // Coming back to the page reads the log again: with nothing new in it, the page is left as it stands.
    let news = mode === 'loading';
    for (const [k, v] of Object.entries(server)) {
      if (stamp(docs[k]) > stamp(v)) dirty.add(k);
      else if (stamp(docs[k]) < stamp(v) || !(k in docs)) {
        docs[k] = v;
        news = true;
        if (/^[pm]:/.test(k)) libraryOf = '';
        dirty.delete(k);
      }
    }
    for (const k of Object.keys(docs)) if (!(k in server)) dirty.add(k);
    saveCache();
    const was = applied;
    applyProgram(program as Program | undefined);
    try {
      localStorage.setItem('codex-owner', '1');
      document.documentElement.dataset.owner = '';
    } catch {
      /* the menu entry stays hidden, nothing else changes */
    }
    readAt = Date.now();
    setMode('live');
    if (follow) Object.assign(ui, openAt(ctx(), today())); // another device may have trained since
    if (news || applied !== was) render(true);
    toSet();
    void flush();
  } catch (err) {
    setMode((err as { expired?: boolean }).expired ? 'expired' : 'offline');
  }
}

let flushing = false;
let flushTimer = 0;
function save(key: string, doc: object): void {
  docs[key] = { ...doc, u: new Date().toISOString() };
  dirty.add(key);
  saveCache();
  clearTimeout(flushTimer);
  setMode(mode === 'live' || mode === 'error' ? 'saving' : mode); // where it cannot be sent, how much waits
  if (mode !== 'local' && mode !== 'loading') flushTimer = window.setTimeout(again, 700);
}
async function flush(): Promise<void> {
  if (flushing || !dirty.size) return;
  flushing = true;
  let refused = '';
  try {
    for (const key of [...dirty]) {
      const doc = docs[key];
      const res = await call(`/doc/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify(doc) });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        refused ||= `Not saved: ${body.message ?? `HTTP ${res.status}`}`;
        // One the server will not take stays here and must not hold up the sets behind it. A server in trouble takes none.
        if (res.status < 500 && res.status !== 429) continue;
        break;
      }
      if (docs[key] === doc) dirty.delete(key);
    }
    saveCache();
    setMode(refused ? 'error' : 'live', refused);
  } catch (err) {
    setMode((err as { expired?: boolean }).expired ? 'expired' : 'offline');
  } finally {
    flushing = false;
    if (dirty.size && mode === 'live') flushTimer = window.setTimeout(() => void flush(), 700);
  }
}
/** When the server's copy was last read. */
let readAt = 0;
/** Sends what waits here; after a lost connection, or a while away, once the server's copy has been read: another device may have saved since. */
const again = (): void => void (mode === 'offline' || (mode === 'live' && Date.now() - readAt > 300_000) ? pull() : flush());
addEventListener('online', again);
const SCRIPT = 'script[src*="arete.astro"]';
/**
 * A page left open stays the version it was opened as, on a phone's home screen for days. Coming back to it brings the new one,
 * but not while something is typed or waits here to be saved.
 */
async function renew(): Promise<void> {
  const html = await fetch(location.pathname, { cache: 'no-cache' }).then((r) => r.text()).catch(() => '');
  const src = new DOMParser().parseFromString(html, 'text/html').querySelector(SCRIPT)?.getAttribute('src');
  const busy = dirty.size || document.querySelector('dialog[open]') || document.activeElement?.matches('input, textarea, select');
  if (src && src !== document.querySelector(SCRIPT)?.getAttribute('src') && !busy) location.reload();
}
// A poor signal comes back with no event to say so: typing a set tries again, and so does returning to the page.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  if (Date.now() - readAt > 300_000) void renew();
  again();
  askAgain();
});
let lastWidth = innerWidth;
let resizeTimer = 0;
addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = window.setTimeout(() => {
    if (innerWidth === lastWidth) return;
    lastWidth = innerWidth;
    if (ui.view === 'progress') renderProgress();
  }, 200);
});
// Another tab saved: take its copy, so two open tabs never undo each other.
addEventListener('storage', (e) => {
  if (e.key !== CACHE) return;
  loadCache();
  render(true);
});

function setMode(m: Mode, msg = ''): void {
  mode = m;
  const el = $<HTMLElement>('#pl-sync');
  $('#pl')?.setAttribute('data-state', m === 'loading' ? 'loading' : 'ready');
  if (!el) return;
  const wait = dirty.size ? ` ${dirty.size === 1 ? 'One change waits' : `${dirty.size} changes wait`} on this device.` : '';
  const text: Record<Mode, string> = {
    loading: 'Opening your log…',
    live: 'Saved',
    saving: 'Saving…',
    local: 'Saved on this device only: the log server is not reachable here.',
    offline: `Offline.${wait || ' Everything is on this device.'}`,
    expired: `Your sign-in has expired.${wait}`,
    error: msg + wait,
  };
  el.textContent = text[m];
  el.dataset.tone = m === 'expired' || m === 'error' || m === 'offline' ? 'warn' : '';
  if (m === 'expired') el.append(' ', h('a', { href: location.href }, 'Sign in again'));
  if (!ready) waiting();
}

/* --------------------------------------------------------- program ---- */

let applied: Program | undefined;
/** The program arrived, or changed: load it, keep it on this device, and fill what is only its words. */
function applyProgram(p: Program | undefined, kept = false): void {
  if (!p || (p.u && p.u === applied?.u)) return;
  applied = p;
  try {
    if (!kept) localStorage.setItem(PROGRAM, JSON.stringify(p));
  } catch {
    /* storage full or blocked: the server's copy still works */
  }
  loadProgram(p);
  applyEdits(docs);
  ready = true;
  const lede = $<HTMLElement>('#pl-lede');
  if (lede) lede.textContent = p.lede;
  // The owner's own text, written by the private side only: the API refuses
  // to take a `program` from the page.
  const manual = $<HTMLElement>('#pl-manual-text');
  if (manual) {
    manual.innerHTML = p.manual;
    // Twenty screens long on a phone: its headings again at the top, to jump to.
    const jump = (x: HTMLElement) => h('button', { type: 'button', onclick: () => x.scrollIntoView({ behavior: reduced.matches ? 'auto' : 'smooth' }) }, x.textContent);
    manual.prepend(h('nav', { class: 'pl-chips', 'aria-label': 'In the manual' }, ...$$<HTMLElement>('#v-manual h3').map(jump)));
  }
  // Read before the owner's own rest days are put in the table.
  const t = weekTable();
  programRest = t ? t.order.flatMap((d, i) => (d ? [] : [t.order.slice(0, i).filter(Boolean).pop() ?? 5])) : [];
  libraryOf = '';
  buildLifts();
}

/**
 * The rule the targets follow, where the manual has its example of it. It is the engine's, so it is said here and worked out
 * by the engine: the manual's own words are older, and would go on saying what is no longer done.
 */
function sayRule(): void {
  const list = $<HTMLElement>('#pl-manual-text .pl-example');
  const text = list?.previousElementSibling;
  if (!list || text?.tagName !== 'P') return;
  text.textContent = 'Log every working set: the next target comes from what you did. It is one more rep a set, and more weight as soon as every set would still be in its range with it, even before your sets are at the top. How many reps more weight costs you, and how many a superset takes, is learned from your own log: Progress shows what it says. Where your first sets are at the top and the last ones far behind, the first go up alone. With light dumbbells one step can be a fifth of the weight: then the card sends you past the top of the range first. When not even your best set gets near the range, the weight is too heavy, and the card works out a lighter one.';
  const x: Exercise = { ...Object.values(EX)[0], k: 'bb', s: 3, lo: 6, hi: 8 };
  const weeks = [{ kg: 60, r: [8, 7, 6] } as ReturnType<typeof next>];
  while (weeks.length < 4) weeks.push(next(x, weeks.at(-1)!, 0, taught(ctx()).R));
  list.setAttribute('aria-label', 'Example: 3 × 6–8, from 60 kg');
  list.replaceChildren(...weeks.map((t, i) => h('li', {}, h('span', {}, `Week ${i + 2}`), h('b', {}, `${fmt(t.kg)} kg`), ` ${t.r.join(' · ')}`)));
}

/** Before the program has arrived, the views say why they are empty. */
function waiting(): void {
  const say = mode === 'loading'
    ? 'Opening the program…'
    : mode === 'expired'
      ? 'Your sign-in has expired: sign in again to open the program.'
      : 'The program could not be loaded. It comes from your archive, behind your sign-in; once it has loaded here, it stays on this device.';
  for (const id of ['session', 'weeks', 'progress']) $(`#v-${id}`)?.replaceChildren(h('p', { class: 'pl-empty' }, say));
}

/* ---------------------------------------------------------- render ---- */

const VIEWS = ['session', 'weeks', 'progress', 'exercises', 'manual'];

function showView(v: string): void {
  ui.view = VIEWS.includes(v) ? v : 'session';
  for (const id of VIEWS) {
    const sec = $<HTMLElement>(`#v-${id}`);
    if (sec) sec.hidden = id !== ui.view;
  }
  for (const a of $$<HTMLAnchorElement>('.pl-tabs a')) {
    if (a.dataset.view === ui.view) {
      a.setAttribute('aria-current', 'page');
      // On a phone the tabs scroll sideways: keep the open one in sight.
      a.parentElement?.scrollTo({ left: a.offsetLeft - 16 });
    } else a.removeAttribute('aria-current');
  }
  const bar = $<HTMLElement>('#pl-bar');
  if (bar) bar.hidden = !$(`#v-${ui.view}`)?.hasAttribute('data-bar');
  render();
}

/** Re-render what is on screen. `fromServer` leaves a field being typed in alone. */
function render(fromServer = false): void {
  if (!ready) return waiting();
  applyEdits(docs);
  renderFigs();
  renderBar();
  const typing = fromServer && !!document.activeElement?.matches('.pl-view :is(input, textarea)');
  if (ui.view === 'session' && !typing) renderSession();
  if (ui.view === 'weeks') renderWeeks();
  if (ui.view === 'progress' && !typing) renderProgress();
  if (ui.view === 'exercises') buildLibrary();
  if (ui.view === 'manual') {
    fillLifts();
    placeRests();
    sayRule();
  }
}

/** Until the owner chooses a day, the page shows the one there is to do, and in the middle of it the set there is to do. */
let follow = false;
function toSet(): void {
  if (!follow || ui.view !== 'session' || !ready) return;
  follow = mode === 'loading';
  const { c, w, d } = ui;
  const last = lastDone(ctx(), c, w, d);
  const n = last && upNow(ctx(), c, w, d, last);
  if (n) $(`#v-session [data-id="${n.x.id}"]`)?.scrollIntoView({ block: 'start', behavior: 'instant' });
}

function go(c: number, w: number, d: number, view?: string): void {
  follow = false;
  if (c !== ui.c || w !== ui.w || d !== ui.d) draft = null;
  ui.c = c;
  ui.w = w;
  ui.d = d;
  saveUI();
  if (view && view !== ui.view) location.hash = view;
  else render();
  if (view) scrollTo({ top: ($('.pl-tabs') as HTMLElement | null)?.offsetTop ?? 0, behavior: 'smooth' });
}

/* ---- figures at a glance ---- */

function renderFigs(): void {
  const k = ctx();
  const nx = nextUp(k);
  const fig = (name: string, main: Node | string | number, small?: string) => {
    const dd = $<HTMLElement>(`[data-fig="${name}"]`);
    if (dd) dd.replaceChildren(typeof main === 'number' ? String(main) : main, small ? h('small', {}, small) : '');
  };
  fig('next', h('button', { type: 'button', class: 'pl-link', onclick: () => go(nx.c, nx.w, nx.d, 'session') }, `W${nx.w} · Day ${nx.d}`), `${DAYS[nx.d - 1].name}${nx.c > 1 ? ` · cycle ${cycleName(nx.c)}` : ''}`);
  let done = 0;
  let planned = 0;
  for (let d = 1; d <= 5; d++) {
    const x = sessionSets(k, ui.c, ui.w, d);
    done += x.done;
    planned += x.planned;
  }
  fig('week', `${done} / ${planned}`, `sets in week ${ui.w} · ${PHASES[phaseOf(ui.w)].label.toLowerCase()}`);
  const trained = trainedIn();
  const first = trained.map((sx) => sx.t).filter(Boolean).sort()[0];
  fig('count', trained.length, first ? `since ${nice(first)}` : 'none yet');
  const recs = records().filter((p) => p.c === ui.c);
  fig('prs', recs.length, `new bests in cycle ${ui.c}`);
}

function sessions(): [string, Session][] {
  return Object.entries(docs).filter(([k]) => k.startsWith('s:')) as [string, Session][];
}

/** The sessions with anything logged or marked complete, in one cycle or in all of them. */
const trainedIn = (c?: number): Session[] =>
  sessions().filter(([key, sx]) => (!c || key.startsWith(`s:c${c}-`)) && (sx.f || Object.values(sx.x ?? {}).some((L) => logged(L)))).map(([, sx]) => sx);

/** Every session of a movement that beat its best before. */
function records(): Point[] {
  const best = new Map<string, number>();
  return daily(ctx(), history(ctx())).filter((p) => {
    const was = best.get(p.x.mv) ?? 0;
    if (p.m > was) best.set(p.x.mv, p.m);
    return was > 0 && p.m > was;
  });
}

/* ---- the bar ---- */

function renderBar(): void {
  // Nine cycles, more as they are used, and always the next one to start.
  const sel = $<HTMLSelectElement>('#pl-cycle');
  const top = Math.min(MAX_CYCLE - 1, Math.max(9, ui.c, ...sessions().map(([key]) => parseInt(key.slice(3), 10) || 1)));
  const names = Array.from({ length: top + 1 }, (_, i) => cycleName(i + 1));
  if (sel && names.join() !== [...sel.options].map((o) => o.text).join()) {
    sel.replaceChildren(...names.map((name, i) => h('option', { value: i + 1 }, name)));
  }
  if (sel) sel.value = String(ui.c);
  const k = ctx();
  const weeks = $<HTMLElement>('#pl-weeks');
  weeks?.replaceChildren(
    ...Array.from({ length: WEEKS }, (_, i) => {
      const w = i + 1;
      const done = daysDone(k, ui.c, w);
      return h(
        'button',
        {
          type: 'button', class: 'pl-wk', 'data-phase': phaseOf(w), 'aria-pressed': String(w === ui.w),
          title: `Week ${w} · Version ${versionOf(w)} · ${PHASES[phaseOf(w)].label}`, onclick: () => go(ui.c, w, ui.d),
        },
        w,
        h('i', { 'aria-hidden': 'true' }, ...done.map((on) => h('b', { class: on ? 'on' : '' }))),
      );
    }),
  );
  const days = $<HTMLElement>('#pl-days');
  const done = daysDone(k, ui.c, ui.w);
  const rest = restAfter();
  days?.replaceChildren(
    ...DAYS.flatMap((d, i) => [
      h(
        'button',
        { type: 'button', class: `pl-day${done[i] ? ' done' : ''}`, 'aria-pressed': String(ui.d === i + 1), title: d.name, onclick: () => go(ui.c, ui.w, i + 1) },
        `Day ${i + 1}`,
        h('span', {}, d.name),
      ),
      ...rest.flatMap((r, j) => (r === i + 1 ? [restChip(rest, j)] : [])),
    ]),
  );
}

/* ---- rest days ---- */

/** A rest day in the row of days: choosing a day in it moves the rest to after that day. */
function restChip(rest: number[], j: number): HTMLElement {
  return h(
    'label',
    { class: 'pl-restday', title: 'Rest day: choose the day it comes after' },
    h('span', { 'aria-hidden': 'true' }, 'Rest'),
    h(
      'select',
      { 'aria-label': `Rest day, after Day ${rest[j]}: move it`, onchange: (e: Event) => moveRest(j, Number((e.target as HTMLSelectElement).value)) },
      ...DAYS.map((_, i) => h('option', { value: i + 1, selected: i + 1 === rest[j] }, `After Day ${i + 1}`)),
    ),
  );
}

function moveRest(j: number, after: number): void {
  const rest = restAfter().map((r, k) => (k === j ? after : r)).sort((a, b) => a - b);
  save('week', { rest });
  render();
  // A keyboard keeps its place; on a phone, focus would open the picker again.
  if (!matchMedia('(pointer: coarse)').matches) $$<HTMLSelectElement>('#pl-days select')[rest.indexOf(after)]?.focus();
  toast(weekWords(weekOrder(rest)));
}

/** The manual's week table: its day rows by number, its rest rows, and the order they stand in (0 a rest). */
function weekTable() {
  const body = $('#pl-manual-text tr.pl-rest')?.closest('tbody');
  if (!body) return null;
  const days: HTMLTableRowElement[] = [];
  const rests: HTMLTableRowElement[] = [];
  const order: number[] = [];
  for (const tr of body.rows) {
    const d = Number(/^Day ([1-5])$/.exec(tr.cells[0]?.textContent?.trim() ?? '')?.[1] ?? 0);
    if (d) days[d - 1] = tr;
    else if (tr.classList.contains('pl-rest')) rests.push(tr);
    order.push(d);
  }
  return days.filter(Boolean).length === 5 && order.length === 5 + rests.length ? { body, days, rests, order } : null;
}

/** The manual's week, set out the way the owner rests: its table, and the line that says it. */
function placeRests(): void {
  const t = weekTable();
  if (!t) return;
  const order = weekOrder(restAfter());
  let i = 0;
  t.body.replaceChildren(...order.map((d) => (d ? t.days[d - 1] : t.rests[i++])).filter((tr) => tr !== undefined));
  const line = t.body.closest('.pl-tablewrap')?.previousElementSibling;
  if (line?.matches('p') && /^Train \d/.test(line.textContent ?? '')) line.textContent = `${weekWords(order)}, then repeat.`;
}

/* -------------------------------------------------------- session ---- */

const sessOf = (c: number, w: number, d: number): Session => (docs[sessionKey(c, w, d)] as Session | undefined) ?? {};

function renderSession(): void {
  const root = $<HTMLElement>('#v-session');
  if (!root) return;
  const { c, w, d } = ui;
  const k = ctx();
  const info = dayInfo(c, w, d);
  const { name, goal } = cycleOf(c);
  const ph = phaseOf(w);
  const sx = sessOf(c, w, d);
  const list = dayList(w, d, c);
  const flag = recoveryFlag(k, c, w, d);
  const { warm, cool, cardio } = DAYS[d - 1];
  const besides = (warm?.min ?? 0) + (cool?.min ?? 0) - (cool?.inside ?? 0);

  const head = h(
    'div',
    { class: 'pl-sess-head' },
    h(
      'div',
      {},
      // The dot stays with the word before it, so no line starts on one.
      h('p', { class: 'pl-kicker' }, `Cycle ${cycleName(c)} · Week ${w} · Day ${d}`.replaceAll(' ·', '\u00a0·')),
      h('h2', { class: 'pl-h2' }, DAYS[d - 1].name),
      h('p', { class: 'pl-note' }, [
        `Version ${info.v}`, info.focus, list.length ? setsByGroup(list) : 'No exercises: add one below',
        `about ${dayMinutes(list, w) + besides} min${besides ? ' with the warm-up and stretches' : ''}${cardio ? `, then ${cardio} min of cardio` : ''}`,
      ].filter(Boolean).join(' · ')),
    ),
    h(
      'div',
      { class: 'pl-sess-meta' },
      h('span', { class: 'pl-ph', 'data-phase': ph }, PHASES[ph].label),
      sx.f ? h('span', { class: 'pl-ph', 'data-phase': 'done' }, '✓ Complete') : '',
      h(
        'label',
        {},
        'Trained',
        h('input', {
          type: 'date', value: sx.t ?? '', max: today(),
          onchange: (e: Event) => save(sessionKey(c, w, d), { ...sessOf(c, w, d), t: (e.target as HTMLInputElement).value || undefined }),
        }),
      ),
      draft ? '' : h('button', { type: 'button', class: 'pl-btn pl-btn-quiet', onclick: () => editDay(true) }, 'Edit day'),
    ),
  );
  if (draft) {
    detachFigures(root);
    root.replaceChildren(head, editor());
    return;
  }
  const notes = h(
    'details',
    { class: 'pl-about', open: unfolded.get('about') ?? !matchMedia('(max-width: 40rem)').matches, ontoggle: (e: Event) => unfolded.set('about', (e.target as HTMLDetailsElement).open) },
    h('summary', {}, 'How to train today'),
    h('div', { class: 'pl-lines' },
    goal && ph === 'intro' ? h('p', {}, h('b', {}, name), goal) : null,
    h('p', {}, h('b', {}, PHASES[ph].label), PHASES[ph].how),
    h('p', {}, h('b', {}, 'Today'), DAYS[d - 1].note),
    list.some((x) => targetFor(k, x, c, w).up) ? h('p', {}, h('b', {}, '8+'), 'At least 8, then keep going until no clean rep is left.') : null),
  );
  const flagBox = flag && list.length
    ? h('div', { class: 'pl-flag', role: 'note' }, h('p', {}, h('strong', {}, 'Recovery check. '), `Your first lift, ${list[0].name.toLowerCase()}, went down two sessions in a row: do one set less of everything after it this week, and eat enough to hold your weight.`))
    : null;

  // A superset (3A + 3B) shares a frame, as the program pairs them. A deload has none.
  const items = grouped(list).flatMap((g) =>
    g.length === 1 || ph === 'deload'
      ? g.map((x) => h('li', {}, card(x)))
      : [
          h(
            'li',
            { class: 'pl-group' },
            h(
              'div',
              { class: 'pl-tie' },
              h('p', { class: 'pl-note' }, `${['Superset', 'Tri-set'][g.length - 2] ?? 'Giant set'} ${g.map((x) => x.n).join(' + ')}: ${g.map((x) => x.name.toLowerCase()).join(', then ')} with no rest between. Rest after the last.`),
              h('button', { type: 'button', class: 'pl-link', 'aria-label': `Split ${g.map((x) => x.n).join(' + ')}: each on its own`, onclick: (e: Event) => split(g[0], e.currentTarget as HTMLElement) }, 'Split'),
            ),
            ...g.map((x, i) => card(x, g[i + 1]?.n ?? '')),
          ),
        ],
  );

  const out = wholeDay(w, d, c).filter((x) => !isOn(x, w));
  const back = w + 1 < blockStart(w) + 6 && out.some((x) => isOn(x, w + 1));

  const end = h('div', { class: 'pl-end' });
  detachFigures(root);
  root.replaceChildren(
    head, restBlock() ?? '', briefBox() ?? '', notes, flagBox ?? '', warmBlock(list, sx) ?? '', h('ol', { class: 'pl-cards', style: 'margin-top:1.2rem' }, ...items),
    out.length ? h('p', { class: 'pl-note pl-out' }, `Every second week, and not in this one: ${out.map((x) => lower(x.name)).join(', ')}.${back ? ` Next in week ${w + 1}.` : ''}`) : '',
    h('button', { type: 'button', class: 'pl-btn pl-btn-quiet pl-more', onclick: () => openAdd() }, '+ Add an exercise'), coolBlock(sx) ?? '', end,
  );
  renderEnd(end);
  attachFigures(root);
  $$<HTMLTextAreaElement>('textarea', root).forEach(grow);
}

/** Shows all of a note, however long, where the browser does not by itself (`field-sizing`). */
function grow(t: HTMLTextAreaElement): void {
  if (CSS.supports('field-sizing', 'content')) return;
  t.style.height = 'auto';
  t.style.height = `${t.scrollHeight + t.offsetHeight - t.clientHeight}px`;
}
addEventListener('input', (e) => {
  if (e.target instanceof HTMLTextAreaElement) grow(e.target);
});

/* ---- warm-up and stretches ---- */

/** The blocks opened or folded by hand: they stay so while the page is open, however often the session is drawn again. */
const unfolded = new Map<string, boolean>();

/** What a day opens or closes with: its drills in order, how much of each and how, and a button for the timer on those that run by the clock. */
function routine(part: 'warm' | 'cool', name: string, open: boolean, before: Kid, after?: Kid): HTMLElement | null {
  const r = DAYS[ui.d - 1][part];
  const steps = r?.steps.filter((y) => DRILLS[y.d]) ?? [];
  if (!steps.length) return null;
  const key = `${sessionKey(ui.c, ui.w, ui.d)} ${part}`;
  const el: HTMLDetailsElement = h(
    'details',
    { class: 'pl-routine', open: unfolded.get(key) ?? open },
    h('summary', { onclick: () => unfolded.set(key, !el.open) }, h('h3', {}, name), h('small', {}, `${r!.min} min · ${steps.length} ${part === 'warm' ? 'drills' : 'stretches'}`)),
    before ? h('p', { class: 'pl-note' }, before) : '',
    r!.note ? h('p', { class: 'pl-note' }, r!.note) : '',
    h('ol', { class: 'pl-altcs' }, ...steps.map((y) => {
      const { name, aim, how, media } = DRILLS[y.d];
      const min = (y.sec ?? 0) / 60;
      return h(
        'li',
        { class: 'pl-altc pl-drill' },
        media?.frames ? plateOf(media.frames) : '',
        h(
          'div',
          {},
          h('b', {}, name),
          h('span', { class: 'pl-tech' }, y.dose),
          h('small', { onclick: (e: Event) => (e.currentTarget as HTMLElement).classList.toggle('open') }, `${aim} ${how}`),
          y.sec ? h('button', { type: 'button', class: 'pl-btn pl-btn-quiet', 'aria-label': `Start the timer: ${name}`, onclick: () => startRest(y.sec!, name, true) }, `Start ${min >= 1 ? `${min} min` : `${y.sec} s`}`) : '',
        ),
      );
    })),
    after ? h('p', { class: 'pl-note' }, after) : '',
  );
  return el;
}
/** Before the first exercise, open until a set is logged. */
const warmBlock = (list: readonly Exercise[], sx: Session): HTMLElement | null =>
  routine('warm', 'Warm-up', !Object.values(sx.x ?? {}).some(logged), null, list[0]?.w ? `Then the ${list[0].w.replace(/^\D*[\d–-]+ /, '')} sets of the first exercise: ${list[0].name}.` : null);
/** After the last one, open until the day is marked complete. */
const coolBlock = (sx: Session): HTMLElement | null =>
  routine('cool', 'Stretches', !sx.f, 'After your last set, or after the walk. Pull until it is strong, never until it hurts, and breathe out slowly. Out of time? Do them at home tonight, and never skip a set for them.');

/** A day's sets per muscle group: "Sets: 4 of one group, 3 of another". */
function setsByGroup(list: readonly Exercise[]): string {
  const sets = GROUPS.map((g) => [g.name.toLowerCase(), list.filter((x) => groupsOf(x.mv).includes(g.key)).reduce((n, x) => n + x.s, 0)] as const);
  return `Sets: ${sets.filter(([, n]) => n).map(([name, n]) => `${n} ${name}`).join(', ')}`;
}

/** A number as typed: whole for reps, with a comma or a point for a weight; null for anything else. */
const typedNum = (v: string, whole = false): number | null => {
  const n = whole ? parseInt(v, 10) : parseFloat(v.replace(',', '.'));
  return Number.isFinite(n) && n >= 0 && n < 10000 ? n : null;
};

/**
 * One exercise: what to do, what you did last time, and the fields to log it.
 * In a superset `into` is the number of the one that follows with no rest, ''
 * for the last of them.
 */
function card(x: Exercise, into?: string): HTMLElement {
  const { c, w, d } = ui;
  const k = KINDS[x.k];
  const t = targetFor(ctx(), x, c, w);
  /** With the weights its machine has, for working one out. */
  const own = fit(ctx(), x);
  const goal = blockGoal(ctx(), x, c, w);
  const ph = phaseOf(w);
  const planned = t.n ?? x.s;
  const L = sessOf(c, w, d).x?.[x.id];
  const tempo = tempoOf(x.mv);
  const rest = into ? `no rest, straight into ${into}` : `${restText(restOf(x))}${into === '' ? ' after the superset' : ''}`;
  const last = lastLog(ctx(), x, c, w);
  const lift = x.ref ? LIFTS.find((l) => l.key === x.ref) : null;
  const ref = x.ref ? ctx().lifts[x.ref] : null;

  const el = h('article', { class: 'pl-card', 'data-id': x.id });
  const warm = h('p', { hidden: true });
  const fig = h(
    'button',
    { type: 'button', class: 'pl-card-fig', 'aria-label': `How to do ${x.name.toLowerCase()}`, onclick: () => openMove(x.mv, x) },
    demoFor(x.mv),
    h('span', {}, 'Form guide'),
  );
  const tech = ph === 'deload' ? h('s', { class: 'pl-tech', title: 'Not in a deload week' }, x.t) : h('span', { class: 'pl-tech' }, x.t);
  const top = h(
    'div',
    {},
    h(
      'div',
      { class: 'pl-card-top' },
      h('span', { class: 'pl-num' }, x.n),
      h('h3', {}, x.name),
      h(
        'span',
        { class: 'pl-rx' },
        `${planned} × ${rng(x)}${x.each ? ` ${x.each}` : ''}${x.w ? ` · ${x.w}` : ''}${x.t ? ' · ' : ''}`,
        x.t ? tech : '',
      ),
    ),
    h(
      'div',
      { class: 'pl-lines' },
      h('p', {}, h('b', {}, 'Target'), tgtText(x, t), ' ', h('span', { class: 'pl-why' }, `· ${t.why}`)),
      last ? h('p', {}, h('b', {}, 'Last'), last) : null,
      goal && (goal.t.kg != null || ((k.bw || k.sec) && goal.t.r.some((v) => v != null))) ? h('p', {}, h('b', {}, 'Goal'), `week ${goal.w}: ${lower(tgtText(x, goal.t))}`) : null,
      warm,
      h('p', { class: 'pl-why' }, [tempo, rest, x.wk != null && 'every second week'].filter(Boolean).join(' · ')),
      x.hint ? h('p', { class: 'pl-why' }, x.hint) : null,
      lift && ref?.note ? h('p', { class: 'pl-why' }, `A rough guide: your ${lift.name.toLowerCase()}, ${ref.note}.`) : null,
    ),
  );

  // The fields: one weight for every set, then a box a set. Placeholders hold the target.
  const log = h('div', { class: 'pl-log' });
  /** How much a machine helps is typed as its stack says it, and kept as a weight under none. */
  const sign = x.k === 'as' ? -1 : 1;
  const kgOf = (inp: HTMLInputElement | null | undefined): number | null => {
    const v = typedNum(inp?.value ?? '');
    return v == null ? null : v * sign || 0;
  };
  const kgSay = (kg: number | null | undefined, unit = ''): string => (kg == null ? '' : fmt(kg * sign || 0) + unit);
  /** A number's box. A click selects what is in it, so that typing replaces it. */
  const box = (name: string, value: string | number | null | undefined, attrs: Attrs): HTMLInputElement =>
    h('input', {
      type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': `${x.name}: ${name}`, value: value ?? '',
      onclick: (e: Event) => (e.currentTarget as HTMLInputElement).select(),
      ...attrs,
    });
  const kgIn = (k.bw && !holds(x)) || k.sec
    ? null
    : box(sign < 0 ? 'help from the machine' : 'weight', kgSay(L?.kg), {
        inputmode: 'decimal', placeholder: kgSay(t.kg),
        oninput: (e: Event) => edited(e.currentTarget as HTMLInputElement),
        onchange: () => {
          settle();
          commit();
        },
      });
  if (kgIn) log.append(h('label', { class: 'pl-field kg' }, h('span', {}, x.k === 'bx' || k.bw ? 'Added kg' : sign < 0 ? 'kg of help' : x.k === 'st' || x.hint?.includes('per dumbbell') ? 'kg each' : 'kg'), kgIn));
  /** The weight the sets are at: the one typed, else the one asked for. */
  const working = () => (kgIn ? (kgOf(kgIn) ?? t.kg) : null);
  /** The reps typed of each set, and what followed it. */
  const typedIn = () => ({ r: sets.map((q) => typedNum(q.r.value, true)), dr: drops.map((q) => ({ kg: kgOf(q.kg), r: typedNum(q.r.value, true), i: q.at })) });
  /** The weight asked of a set where that is one of its own, as long as the weight box is left as asked. */
  const askedKg = (i: number): number | null => (working() === t.kg ? t.k?.[goesBy(x, t, typedIn(), i)] : null) ?? null;
  /** The card as it stands: a set's own weight is the one typed, else the one asked of it. */
  const now = () => ({ kg: working(), k: sets.map((q, i) => kgOf(q.kg) ?? askedKg(i)), ...typedIn() });
  // A target with no number (max reps) is done as planned without one: the sets are ticked, a count is optional.
  const numeric = t.r.slice(0, planned).some((v) => v != null) || t.kg != null;
  let ticked = !!L?.d;

  /** A set, or what follows one: its reps, and under them its weight, in grey until it has one of its own. */
  interface Col {
    el: HTMLElement;
    r: HTMLInputElement;
    kg: HTMLInputElement | null;
    /** Its name over the box, and in full for a screen reader. */
    call: (name: string, say: string) => void;
  }
  /** What follows a set with no rest: a drop or a rest-pause, and the place of that set. */
  interface After extends Col {
    kind: string;
    at: number;
  }
  const sets: Col[] = [];
  /** What follows the sets, in the order it was put there: what the technique asks for after the last, and any drop the owner added. */
  const drops: After[] = [];
  const after = (i: number) => drops.filter((q) => q.at === i);
  const empty = (q: Col) => typedNum(q.r.value, true) == null && kgOf(q.kg) == null;
  /** The sets asked for today: the planned ones, less any taken off. */
  const asked = () => Math.min(planned, sets.length);
  const want = (i: number) => repsAt(ctx(), own, t, now(), i);
  const hold = (i: number) => {
    const n = want(i);
    return n != null ? `${n}${t.up && i >= asked() - 1 ? '+' : ''}` : ticked && i < planned ? '✓' : k.bw ? 'max' : '';
  };
  const column = (reps: number | null | undefined, kg: number | null | undefined, weighted: boolean, hint = ''): Col => {
    const name = h('span', {});
    const r = box('', reps, {
      placeholder: hint,
      oninput: () => edited(r),
      onchange: () => {
        // Straight into the next of the superset, or a set done before and only typed now: no rest.
        if (r.value.trim() === '' || into || !going(sessOf(c, w, d), Date.now())) return;
        // With the minute more that the coach asks for, where the reps fell.
        startRest(restOf(x) + (row.some((y) => slower(ctx(), y, c, w)) ? 60 : 0), nextWords(x));
      },
      // Tab goes from set to set, over the weights: the arrows reach those.
      onkeydown: (e: Event) => {
        if ((e as KeyboardEvent).key !== 'ArrowDown' || !weight) return;
        e.preventDefault();
        weight.focus();
        weight.select();
      },
    });
    const weight = !weighted
      ? null
      : box('', kgSay(kg, ' kg'), {
          class: 'pl-own', inputmode: 'decimal', tabindex: -1,
          oninput: (e: Event) => edited(e.currentTarget as HTMLInputElement),
          onchange: (e: Event) => {
            const inp = e.currentTarget as HTMLInputElement;
            const v = kgOf(inp);
            // What was asked of it is not a weight of its own.
            const i = sets.findIndex((q) => q.kg === inp);
            inp.value = i >= 0 && v === (askedKg(i) ?? working()) ? '' : kgSay(v, ' kg');
            settle();
            commit();
          },
          onkeydown: (e: Event) => {
            if ((e as KeyboardEvent).key !== 'ArrowUp') return;
            e.preventDefault();
            r.focus();
            r.select();
          },
        });
    const call = (over: string, say: string) => {
      name.textContent = over + unitOf(x);
      r.setAttribute('aria-label', `${x.name}: ${say}, ${k.sec ? 'seconds' : x.k === 'st' ? 'steps' : 'reps'}`);
      weight?.setAttribute('aria-label', `${x.name}: ${say}, ${sign < 0 ? 'help' : 'weight'}`);
      if (weight) weight.title = `The ${sign < 0 ? 'help in' : 'weight of'} ${say} alone`;
    };
    return { el: h('div', { class: 'pl-set' }, h('label', { class: 'pl-field' }, name, r), weight), r, kg: weight, call };
  };
  /** Sets and drops taken off, kept as they were typed: the button that adds one brings it back. */
  const undone: { set: Col; its: After[] }[] = [];
  const undropped: After[] = [];
  const addSet = () => {
    const i = sets.length;
    // Done at the weight box's where another was asked of it: said, or it would read as done at that.
    const kg = L?.k?.[i] ?? (t.k?.[i] != null && L?.r?.[i] != null ? L.kg : null);
    const { set, its } = undone.pop() ?? { set: column(L?.r?.[i], kg, !!kgIn), its: [] };
    sets.push(set);
    drops.push(...its);
  };
  const then = afterSets(x, w);
  /** How many of those the technique asks for were taken off today. */
  let off = Math.min(L?.o ?? 0, then?.n ?? 0);
  const due = () => (then?.n ?? 0) - off;
  /** What the technique puts straight after the last set, whichever that is. Any drop the owner added there comes after it. */
  const dues = () => after(sets.length - 1).slice(0, due());
  const addDrop = (at: number, was?: Drop) => {
    const kind = then && ((at === sets.length - 1 && dues().length < due()) || (was?.r != null && was.kg == null)) ? then.label : 'Drop';
    drops.push({ ...column(was?.r, was?.kg, !!kgIn && kind === 'Drop', 'max'), kind, at });
  };
  const drop = (q: After) => {
    drops.splice(drops.indexOf(q), 1);
    q.el.remove();
  };
  /** Every box in its place: a set, then what followed it, numbered where there are more of a kind. */
  const lay = () => {
    while (dues().length < due()) addDrop(sets.length - 1);
    sets.forEach((q, i) => {
      q.call(`Set ${i + 1}`, `set ${i + 1}`);
      const its = after(i);
      for (const o of its) {
        const like = its.filter((y) => y.kind === o.kind);
        const name = o.kind + (like.length > 1 ? ` ${like.indexOf(o) + 1}` : '');
        o.call(name, `${name.toLowerCase()} after set ${i + 1}`);
      }
      log.append(q.el, ...its.map((o) => o.el));
    });
  };
  // The planned sets, or as many as the log's `r` holds: those added or taken off are kept there, done or not.
  for (let n = L?.r?.length || planned; n > 0; n--) addSet();
  for (const s of L?.dr ?? []) addDrop(Math.min(s.i ?? Infinity, sets.length - 1), s);

  const acts = h('div', { class: 'pl-acts' });
  const sizer = (text: string, label: string, title: string, onclick: () => void) =>
    h('button', { type: 'button', class: 'pl-btn pl-btn-quiet pl-fill', 'aria-label': `${label} ${x.name}`, title, onclick }, text);
  const more = sizer('+ Set', 'Add a set to', 'Add a set', () => resize(1));
  const less = sizer('− Set', 'Take a set off', 'Take a set off, today only', () => resize(-1));
  /** Two rows of the sets by number: one puts a drop after the set tapped, the other takes the last one after it off, also one the technique asks for. */
  const plus = h('div', { class: 'pl-after', role: 'group', 'aria-label': `Add a drop set to ${x.name}`, hidden: !!k.sec }, '+ Drop after set'); // a hold has no weight to take down
  const minus = h('div', { class: 'pl-after', role: 'group', 'aria-label': `Take a drop set off ${x.name}` }, `− ${then?.label ?? 'Drop'} after set`);
  const nth = (i: number, name: string, title: string, act: () => void) =>
    h('button', {
      type: 'button', class: 'pl-btn pl-btn-quiet pl-fill', 'aria-label': `${name} after set ${i + 1}`, title,
      onclick: () => {
        act();
        count();
        commit();
        if ((minus.children[i] as HTMLElement).hidden) (plus.children[i] as HTMLElement).focus();
      },
    }, i + 1);
  const putOn = (i: number) => {
    if (off && i === sets.length - 1) off--;
    const was = undropped.findLastIndex((q) => q.at === i);
    if (was < 0) addDrop(i);
    else drops.push(...undropped.splice(was, 1));
  };
  const takeOff = (i: number) => {
    const q = after(i).at(-1)!;
    if (dues().includes(q)) off++;
    drop(q);
    undropped.push(q);
  };
  /** A set more or a set less. What is done stays with the set it was done after; what the technique asks for goes on to the new last one. */
  const resize = (by: 1 | -1) => {
    for (const q of dues()) if (empty(q)) drop(q);
    if (by > 0) addSet();
    else {
      const set = sets.pop()!;
      set.el.remove();
      // A drop typed after a set that was not done followed the one before it.
      if (!set.r.value.trim()) for (const q of after(sets.length)) if (!empty(q)) q.at--;
      const its = after(sets.length);
      its.forEach(drop);
      undone.push({ set, its });
    }
    count();
    if (less.disabled) more.focus();
    else if (more.disabled) less.focus();
    commit();
  };
  const count = () => {
    lay();
    more.disabled = sets.length >= MAX_SETS;
    less.disabled = sets.length <= 1;
    for (let i = plus.children.length; i < sets.length; i++) {
      plus.append(nth(i, 'Drop', `Add a drop straight after set ${i + 1}, today only`, () => putOn(i)));
      minus.append(nth(i, 'Take off the last drop', `Take the last drop after set ${i + 1} off, today only`, () => takeOff(i)));
    }
    [...plus.children].forEach((b, i) => {
      (b as HTMLButtonElement).hidden = i >= sets.length;
      (b as HTMLButtonElement).disabled = drops.length >= MAX_DROPS;
    });
  };
  count();
  const fillBtn = h('button', { type: 'button', class: 'pl-btn pl-btn-quiet pl-fill', 'aria-pressed': numeric ? null : String(ticked) });
  const noteBtn = h('button', { type: 'button', class: 'pl-link' }, L?.n ? 'Note' : 'Add a note');
  // Another exercise goes after this one, and never between the two of a superset.
  const row = grouped(dayList(w, d, c)).find((g) => g.some((y) => y.id === x.id)) ?? [x];
  const below = (superset: boolean) => () => openAdd(row.at(-1)!.id, superset);
  acts.append(fillBtn, noteBtn, h('details', { class: 'pl-extra' }, h('summary', {}, 'More'), h(
    'div',
    { class: 'pl-acts' },
    more, less, plus, minus,
    ph === 'deload' || row.length >= MAX_ROW
      ? ''
      : h('button', { type: 'button', class: 'pl-link', 'aria-label': `Add an exercise to do straight after ${x.name}, as a superset`, onclick: below(true) }, row.length > 1 ? 'Add to superset' : 'Add superset'),
    h('button', { type: 'button', class: 'pl-link', 'aria-label': `Add an exercise below ${x.name}`, onclick: below(false) }, 'Add exercise below'),
    h('button', { type: 'button', class: 'pl-link pl-del', 'aria-label': `Delete ${x.name}`, onclick: (e: Event) => remove(x, e.currentTarget as HTMLElement) }, 'Delete'),
  )));
  const note = h('div', { class: 'pl-cnote', hidden: !L?.n }, h('textarea', { 'aria-label': `${x.name}: note`, rows: 2, placeholder: 'Seat on 4, grip a little wider…' }, L?.n ?? ''));
  const pr = h('p', { class: 'pl-pr', hidden: true });
  const vs = h('p', { class: 'pl-next', hidden: true });
  const coming = h('p', { class: 'pl-next', hidden: true });
  const up = h('p', { class: 'pl-next pl-up', role: 'status' });
  const tip = h('p', { class: 'pl-next pl-cue' });
  let soon = 0;
  /** The coach, before the first set and after every one. */
  const speak = () => {
    const say = cue(ctx(), x, c, w);
    tip.hidden = !say;
    tip.replaceChildren(h('b', {}, 'Coach'), say);
  };
  /** All there is of a finished exercise once the owner has gone on to another: what was done, and what that earns. */
  const result = h('button', { type: 'button', class: 'pl-result', 'aria-label': `${x.name}: open again`, onclick: () => fold(false) });
  const fold = (on: boolean) => {
    // A drop not logged keeps it open until the day is complete.
    if (on && (el.dataset.done !== 'true' || (!sessOf(c, w, d).f && drops.some((q) => !q.el.hidden && q.r.value.trim() === '')))) return;
    el.toggleAttribute('data-fold', on);
    if (!on) return;
    const e = read();
    result.replaceChildren(
      h('span', { class: 'pl-card-top' }, h('span', { class: 'pl-num' }, x.n), h('b', {}, x.name)),
      h('span', {}, e ? logText(x, e) : '', vs.hidden ? '' : h('i', { 'data-d': vs.dataset.d }, vs.dataset.say)),
      coming.hidden ? '' : h('small', {}, `${coming.firstChild?.textContent}: ${coming.childNodes[1]?.textContent}`),
      e?.n ? h('small', {}, `“${e.n}”`) : '',
    );
  };
  folds.set(el, fold);

  /** What is in grey: the reps asked of each set, its weight, and each drop's, worked out from the weight before it. */
  const hints = () => {
    sets.forEach((q, i) => (q.r.placeholder = hold(i)));
    const grey = (inp: HTMLInputElement, v: number | null) => {
      inp.placeholder = kgSay(v, ' kg') || 'kg';
      // Nothing to show until a weight is known; its place is kept, so nothing moves.
      inp.style.visibility = v == null && !inp.value ? 'hidden' : '';
    };
    sets.forEach((q, i) => q.kg && grey(q.kg, askedKg(i) ?? working()));
    const asks = dues();
    sets.forEach((_, i) => {
      let from = kgAt(now(), i);
      for (const q of after(i)) {
        if (!q.kg) continue;
        // A pull-up with no weight on has none to drop: only a box the owner added stays.
        q.el.hidden = asks.includes(q) && x.k === 'bx' && !from && q.r.value.trim() === '';
        const to = from ? dropTo(own, from) : from; // the body alone has nothing to take off
        grey(q.kg, to);
        from = kgOf(q.kg) ?? to;
      }
    });
    [...minus.children].forEach((b, i) => ((b as HTMLElement).hidden = !after(i).some((q) => !q.el.hidden)));
    minus.hidden = [...minus.children].every((b) => (b as HTMLElement).hidden);
    if (then) tech.textContent = due() < afterSets(x)!.n ? askAfter(x.t, AFTER[due() - 1]?.[0] ?? '') : x.t;
    const top = kgAt(now(), 0); // the warm-up leads to the first set
    const ramp = top ? warmUp(own, top) : '';
    warm.hidden = !ramp;
    warm.replaceChildren(h('b', {}, 'Warm-up'), ramp);
  };
  /** Weights the page wrote in, not the owner. */
  const wrote = new Set<HTMLInputElement>();
  /**
   * Reps whose weight was left in grey were done at it: it is written in, or
   * the log would hold reps at no weight. It goes again if the reps do.
   */
  const settle = () => {
    const put = (inp: HTMLInputElement | null, done: boolean) => {
      if (!inp) return;
      if (done && !inp.value.trim() && typedNum(inp.placeholder) != null) {
        inp.value = inp.placeholder;
        wrote.add(inp);
      } else if (!done && wrote.delete(inp)) inp.value = '';
    };
    put(kgIn, sets.some((q) => q.r.value.trim() !== ''));
    // A set's own weight only where one was asked of it; once written it stays, whatever the weight box says after.
    sets.forEach((q, i) => {
      const done = q.r.value.trim() !== '';
      if (!done || askedKg(i) != null) put(q.kg, done);
    });
    for (const q of drops) put(q.kg, q.r.value.trim() !== '');
  };
  /** The boxes "As planned" filled, until something is typed: a second tap empties them. */
  let filled: HTMLInputElement[] = [];
  const edited = (inp: HTMLInputElement) => {
    filled = [];
    wrote.delete(inp);
    if (inp !== kgIn && !inp.classList.contains('pl-own')) settle();
    commit();
  };

  const read = (): Entry | null => {
    const r = sets.map((q) => typedNum(q.r.value, true));
    const kgs = sets.map((q) => kgOf(q.kg));
    // What the technique asks for is there anyway. A drop the owner added stays, done or not, as an added set does.
    const end = after(sets.length - 1);
    while (end.length && end.length <= due() && empty(end.at(-1)!)) end.pop();
    const dr = sets.flatMap((_, i, { length }) => (i < length - 1 ? after(i) : end).map((q) => ({ kg: kgOf(q.kg), r: typedNum(q.r.value, true), ...(i < length - 1 ? { i } : {}) })));
    const kg = kgOf(kgIn);
    const n = $<HTMLTextAreaElement>('textarea', note)?.value.trim() ?? '';
    const blank = [kg, ...r, ...kgs].every((v) => v == null) && !dr.length && !n && !ticked && !off && r.length === planned;
    if (blank) return null;
    return { kg, r, ...(kgs.some((v) => v != null) ? { k: kgs } : {}), ...(dr.length ? { dr } : {}), ...(off ? { o: off } : {}), ...(n ? { n } : {}), ...(ticked ? { d: true } : {}) };
  };
  const mark = () => {
    hints();
    // Not at the first digit of a number that is being typed.
    clearTimeout(soon);
    if (el.isConnected) soon = window.setTimeout(speak, 400);
    else speak();
    sets.forEach((q, i) => {
      const v = typedNum(q.r.value, true);
      const goal = i < planned ? want(i) : null;
      q.r.classList.toggle('met', v != null && goal != null && v >= goal);
      const plan = i < planned ? plannedAt(ctx(), own, t, now(), i) : null;
      // Fewer after a drop is no miss.
      q.r.classList.toggle('miss', v != null && plan != null && x.lo != null && !k.sec && v < Math.min(x.lo, plan) && ph !== 'deload' && !tiredAt(typedIn(), i));
    });
    // Out of the range with sets still to do: the rest go heavier, or lighter.
    const { r } = now();
    const last = r.findLastIndex((v) => v != null);
    const kg = ph === 'deload' || last === r.length - 1 ? null : fromHere(ctx(), own, now());
    const over = kg != null && r[last]! > x.hi!;
    const k2 = ctx();
    const all = history(k2, x.mv);
    const here = all.find((p) => p.c === c && p.w === w && p.day === d && p.x.id === x.id);
    const than = here ? sinceLast(k2, here) : null;
    const nx = kg == null && last >= 0 ? nextSet(k2, x, c, w) : null;
    up.replaceChildren(
      ...(kg == null
        ? nx ? [h('b', {}, 'Next'), [setText(nx), wasText(nx), than && `${than.say} so far`].filter(Boolean).join(' · ')] : []
        : [
            h('b', {}, over ? 'Too light' : 'Too heavy'),
            `${r[last]} ${r[last] === 1 ? 'rep' : 'reps'} is ${over ? `past ${x.hi}` : `under ${x.lo}`}. `,
            h('button', { type: 'button', class: 'pl-btn', onclick: () => take(kg) }, `Take ${kgText(x, kg)} from here`),
          ]),
    );
    if (numeric) {
      fillBtn.textContent = filled.length ? '↺ Undo' : '✓ As planned';
      fillBtn.title = filled.length ? 'Empty the fields it filled' : 'Fill the empty fields with the target';
    } else {
      fillBtn.textContent = '✓ As planned';
      fillBtn.title = 'Mark the sets done: type the reps too, if you counted them';
    }
    // A new best, against all there was of the movement before this, a first go at it today among it.
    const best = here ? Math.max(0, ...all.slice(0, all.indexOf(here)).map((p) => p.m)) : 0;
    const { label, unit } = metricOf(x.mv, k2);
    pr.hidden = !(here && best > 0 && here.m > best);
    if (!pr.hidden && here) pr.textContent = `New best: ${label.toLowerCase()} ${fmt(here.m)}${unit === 'reps' ? '' : ` ${unit}`}, up from ${fmt(best)}.`;
    const done = ticked || sets.filter((q) => q.r.value.trim() !== '').length >= asked();
    el.dataset.done = String(done);
    // Every set in: how it went against the last time, and what it earns the next, where that week is in the same six.
    vs.hidden = !(done && than);
    if (than) {
      Object.assign(vs.dataset, { d: than.d, say: than.say });
      vs.replaceChildren(h('b', {}, 'Against last time'), [than.say, than.max].filter(Boolean).join(', '));
    }
    const then = w + (x.wk == null ? 1 : 2);
    const y = done && then < blockStart(w) + 6 ? dayList(then, d, c).find((o) => o.id === x.id) : undefined;
    coming.hidden = !y;
    if (y) {
      const t2 = targetFor(k2, y, c, then);
      coming.replaceChildren(h('b', {}, then > w + 1 ? `In week ${then}` : 'Next week'), tgtText(y, t2), ' ', h('span', { class: 'pl-why' }, `· ${t2.why}`));
    }
  };
  /** The sets still to do take another weight, and those done keep the one they were done at. */
  const take = (kg: number) => {
    const was = working();
    for (const q of sets) if (q.kg && !q.kg.value && was != null && q.r.value.trim()) q.kg.value = kgSay(was, ' kg');
    kgIn!.value = kgSay(kg);
    wrote.delete(kgIn!);
    commit();
    sets.find((q) => q.r.value.trim() === '')?.r.focus();
  };
  /** The most sets this card has held since it was drawn: one cleared and typed again is no set more. */
  let most = setsTyped(L);
  const commit = () => {
    const key = sessionKey(c, w, d);
    const cur = sessOf(c, w, d);
    const xs = { ...(cur.x ?? {}) };
    const e = read();
    if (e) xs[x.id] = e;
    else delete xs[x.id];
    const n = setsTyped(e);
    save(key, { ...cur, x: xs, t: cur.t ?? (logged(e) ? today() : undefined), ...(n > most ? clock(cur, Date.now()) : {}) });
    most = Math.max(most, n);
    mark();
    renderFigs();
    renderBar();
    const end = $<HTMLElement>('.pl-end');
    if (end) renderEnd(end);
  };
  $<HTMLTextAreaElement>('textarea', note)?.addEventListener('input', commit);
  $<HTMLTextAreaElement>('textarea', note)?.addEventListener('change', () => readNote({ c, w, d }, x.id, true));
  noteBtn.addEventListener('click', () => {
    note.hidden = !note.hidden;
    const t = $<HTMLTextAreaElement>('textarea', note);
    if (note.hidden || !t) return;
    grow(t);
    t.focus();
  });
  fillBtn.addEventListener('click', () => {
    if (!numeric) {
      ticked = !ticked;
      fillBtn.setAttribute('aria-pressed', String(ticked));
      return commit();
    }
    if (filled.length) {
      for (const inp of filled) inp.value = '';
      filled = [];
    } else {
      const put = (inp: HTMLInputElement | null, v: string) => {
        if (!inp || inp.value || !v) return;
        inp.value = v;
        filled.push(inp);
      };
      // What each is asked for now, before the boxes are filled one after the other.
      const asks = sets.map((_, i) => [kgSay(askedKg(i), ' kg'), i < planned ? fmt(want(i)) : '']);
      put(kgIn, kgSay(t.kg));
      sets.forEach((q, i) => {
        put(q.kg, asks[i][0]);
        put(q.r, asks[i][1]);
      });
    }
    commit();
  });

  const before = lastTime(history(ctx(), x.mv), x, c, w);
  el.append(
    result, fig, top, log, tip, before?.e.n ? noteBox({ ...before, d: before.day }, before.x.id, true) : '', up, vs, pr, coming, acts, note, noteBox(ui, x.id), altFold(x) ?? '',
  );
  mark();
  fold(true);
  return el;
}

/** Folds a card to its result, where every set of it is in, or opens it again. */
const folds = new WeakMap<Element, (on: boolean) => void>();
/** Going on to another exercise folds those that are finished, and the one gone on to stays where it is on the screen. */
function foldDone(e: Event): void {
  const at = (e.target as Element).closest?.('.pl-card');
  if (!at || !(e.target as Element).matches('input, textarea')) return;
  const y = at.getBoundingClientRect().top;
  for (const el of $$('.pl-card[data-done="true"]:not([data-fold])', $('#v-session')!)) if (el !== at) folds.get(el)?.(true);
  scrollBy({ top: at.getBoundingClientRect().top - y, behavior: 'instant' });
}

/** What comes after a set just done, for the rest timer: the next one, of this exercise or another. */
function nextWords(x: Exercise): string {
  const n = upNow(ctx(), ui.c, ui.w, ui.d, x.id);
  return n ? [`${n.x.id === x.id ? '' : `${n.x.n} ${n.x.name}, `}${n.x.id === x.id ? setText(n) : lower(setText(n))}`, wasText(n)].filter(Boolean).join(' · ') : 'Every set is done';
}

/* ---- alternatives ---- */

/** What the program itself has in an exercise's place: nothing, for one the owner added. */
const ownOf = (x: Exercise, w = ui.w): Exercise | undefined => programDay(w, ui.d, ui.c).find((y) => y.id === (x.of ?? x.id));

/** Where a day has a movement already: "7A in this day", '' where it has not. */
const inDay = (list: readonly Exercise[], mv: string): string => {
  const at = list.filter((y) => y.mv === mv).map((y) => y.n);
  return at.length ? `${at.join(' and ')} in this day` : '';
};

/**
 * What can take an exercise's place, the closest first, and before them the program's own where another stands in for it.
 * What the day has already comes last, and what stands in the same superset not at all.
 */
function standIns(x: Exercise): string[] {
  const list = dayList(ui.w, ui.d, ui.c);
  const row = grouped(list).find((g) => g.some((y) => y.id === x.id)) ?? [x];
  return [...new Set([ownOf(x)?.mv ?? '', ...swapsFor(x.mv)])]
    .filter((mv) => MOVES[mv] && !inDay(row, mv))
    .sort((a, b) => Number(!!inDay(list, a)) - Number(!!inDay(list, b)));
}

/** Movements by what they are done with, each kind under its name; all under '' in a program that does not say. */
const byTool = (mvs: readonly string[]): (readonly [name: string, mvs: string[]])[] =>
  [...TOOLS, [undefined, ''] as const].map(([t, name]) => [name, mvs.filter((mv) => MOVES[mv].tool === t)] as const).filter(([, some]) => some.length);
/** The choices of an equipment menu; none in a program that does not say. */
const toolOptions = (): HTMLElement[] => {
  const kinds = TOOLS.filter(([t]) => Object.values(MOVES).some((m) => m.tool === t));
  return kinds.length ? [h('option', { value: '' }, 'Any equipment'), ...kinds.map(([t, name]) => h('option', { value: t }, name))] : [];
};

/** How many alternatives show before "Show all". */
const FEW = 6;
/** A long list of alternatives, the closest first: a few of them and a button for the rest, under buttons for what each is done with. */
function swapList(mvs: string[], item: (mv: string) => HTMLElement): Kid[] {
  const ul = h('ul', { class: 'pl-altcs' });
  const show = (some: string[], all: boolean) => {
    detachFigures(ul);
    ul.replaceChildren(...(all ? some : some.slice(0, FEW)).map(item));
    attachFigures(ul);
    more.hidden = all || some.length <= FEW;
  };
  const more = h('button', {
    type: 'button', class: 'pl-btn pl-btn-quiet pl-more',
    onclick: () => {
      show(mvs, true);
      $<HTMLElement>('button', ul.children[FEW])?.focus({ preventScroll: true });
    },
  }, `Show all ${mvs.length}`);
  const kinds = byTool(mvs);
  const chip = (name: string, some: string[]) => {
    const b: HTMLElement = h('button', {
      type: 'button', 'aria-pressed': String(some === mvs),
      onclick: () => {
        for (const x of $$('button', chips)) x.setAttribute('aria-pressed', String(x === b));
        show(some, some !== mvs);
      },
    }, `${name} ${some.length}`);
    return b;
  };
  const chips = h('div', { class: 'pl-chips', role: 'group', 'aria-label': 'Choose by equipment' }, chip('All', mvs), ...kinds.map(([name, some]) => chip(name, some)));
  show(mvs, false);
  return [kinds.length > 1 && mvs.length > FEW ? chips : '', ul, more];
}

/** An alternative: how it is done, its name and what it takes, where the day has it already, and a button of your choice. */
const altCard = (mv: string, from?: Exercise, action?: HTMLElement, day: readonly Exercise[] = []): HTMLElement =>
  h(
    'li',
    { class: 'pl-altc' },
    h(
      'button',
      { type: 'button', class: 'pl-altc-open', onclick: () => openMove(mv, from) },
      demoFor(mv),
      h('span', {}, h('b', {}, MOVES[mv].name), h('small', {}, [MOVES[mv].gear, inDay(day, mv)].filter(Boolean).join(' · '))),
    ),
    action ?? '',
  );

/** The alternatives folded under a card. Drawn when it is first opened: most never are. */
function altFold(x: Exercise): HTMLElement | null {
  const keys = standIns(x);
  if (!keys.length) return null;
  const fold: HTMLDetailsElement = h(
    'details',
    {
      class: 'pl-fold',
      ontoggle: () => {
        if (!fold.open || fold.childElementCount > 1) return;
        const button = (mv: string) =>
          h('button', { type: 'button', class: 'pl-btn pl-btn-quiet', onclick: (e: Event) => takePlace(x, mv, e.currentTarget as HTMLElement) }, mv === ownOf(x)?.mv ? 'Put back' : 'Do this instead');
        for (const kid of swapList(keys, (mv) => altCard(mv, x, button(mv), dayList(ui.w, ui.d, ui.c)))) if (kid) fold.append(kid as Node);
        fold.append(ownButton(() => openOwn({ p: MOVES[x.mv].p[0], what: 'Swap', use: (mv, once) => swapped(x, mv, once) })));
      },
    },
    h('summary', {}, `Alternatives: ${keys.length}`, h('small', {}, [...keys.slice(0, 3).map((mv) => MOVES[mv].name), keys.length > 3 && `${keys.length - 3} more`].filter(Boolean).join(' · '))),
  );
  return fold;
}

/** Puts a movement in an exercise's place, and says why where it cannot. */
const swapped = (x: Exercise, mv: string, once: boolean, w = ui.w): string => {
  const twice = inDay(dayList(w, ui.d, ui.c), mv);
  return change((list) => {
    const i = list.findIndex((y) => y.id === x.id);
    // A day changed in a later week may have the movement already, where this one does not.
    if (i >= 0 && !twice && inDay(list, mv)) list.splice(i, 1);
    else if (i >= 0) swapIn(list, i, mv, w);
    return list;
  }, once, `${MOVES[mv].name} in`, mv, w);
};
const takePlace = (x: Exercise, mv: string, button: HTMLElement): void => ask(button, 'Swap', (once) => swapped(x, mv, once));

/** The bottom of a session: totals, the day's closing note, a note of your own. */
function renderEnd(end: HTMLElement): void {
  const { c, w, d } = ui;
  const k = ctx();
  const sx = sessOf(c, w, d);
  const ss = sessionSets(k, c, w, d);
  const tons = tonnage(k, c, w, d);
  const mins = lasted(sx);
  const recs = records().filter((p) => p.c === c && p.w === w && p.day === d).length;
  if (end.contains(document.activeElement) && document.activeElement?.matches('input, textarea')) {
    // Keep what is being typed; only the totals move.
    end.querySelector('.pl-summary')?.replaceWith(summary());
    return;
  }
  function summary() {
    return h(
      'div',
      { class: 'pl-summary' },
      h('div', {}, h('strong', {}, `${ss.done} / ${ss.planned}`), `working sets${ss.extra ? `, ${ss.extra} extra` : ''}`),
      h('div', {}, h('strong', {}, tons ? `${tons.toLocaleString()} kg` : '—'), 'lifted, weight × reps'),
      h('div', {}, h('strong', {}, mins ? `${Math.floor(mins / 60) ? `${Math.floor(mins / 60)} h ` : ''}${mins % 60} min` : '—'), 'first set to last'),
      h('div', {}, h('strong', {}, recs || '—'), recs === 1 ? 'new best' : 'new bests'),
    );
  }
  const endNote = DAYS[d - 1].end;
  const went = against(k, c, w, d);
  const rests = restAfter().filter((r) => r === d).length;
  const restFirst = rests ? `${rests === 1 ? 'rest day' : `${rests} rest days`}, then ` : '';
  // What the coach sees in the workout, from its first set on, and once it is complete what the model says of the whole log.
  const at = lastTrained(k);
  const said = at && at.c === c && at.w === w && at.d === d ? review(k, at, ahead(k, restAfter(), today())) : [];
  end.replaceChildren(
    endNote ? h('p', { class: 'pl-lines' }, h('span', {}, h('b', {}, 'To finish'), endNote)) : '',
    dayChecks(sx.t ?? today(), DAYS[d - 1].cardio ?? 0),
    summary(),
    went.length
      ? h('details', { class: 'pl-fold pl-went', open: unfolded.get('went'), ontoggle: (e: Event) => unfolded.set('went', (e.target as HTMLDetailsElement).open) },
          h('summary', {}, 'Against last time', h('small', {}, tally(went))),
          h('ul', { class: 'pl-prs' }, ...went.map((v) => h('li', {}, h('span', {}, v.x.name), h('i', { 'data-d': v.d }, [v.say, v.max].filter(Boolean).join(', '))))))
      : '',
    said.length ? h('section', { class: 'pl-panel pl-coach' }, h('h3', {}, 'Your coach'), saidList(said), sx.f ? modelBox(true) : '') : '',
    h(
      'label',
      { class: 'pl-field' },
      h('span', {}, 'Session note'),
      h('textarea', {
        rows: 2, placeholder: 'How it felt, sleep, anything to change next time',
        oninput: (e: Event) => save(sessionKey(c, w, d), { ...sessOf(c, w, d), n: (e.target as HTMLTextAreaElement).value || undefined }),
        onchange: () => readNote({ c, w, d }, '', true),
      }, sx.n ?? ''),
    ),
    noteBox(ui, ''),
    h(
      'div',
      { class: 'pl-actions' },
      h('button', { type: 'button', class: 'pl-btn', 'aria-pressed': String(!!sx.f), onclick: () => complete(c, w, d) }, sx.f ? '✓ Day complete' : 'Complete day'),
      d < 5 || w < WEEKS
        ? h('button', { type: 'button', class: 'pl-btn pl-btn-quiet', onclick: () => (d < 5 ? go(c, w, d + 1, 'session') : go(c, w + 1, 1, 'session')) }, `Next: ${restFirst}${d < 5 ? `Day ${d + 1}` : `week ${w + 1}`} →`)
        : '',
      h('button', { type: 'button', class: 'pl-btn pl-btn-quiet', onclick: () => copy(sessionText(c, w, d), 'Session copied') }, 'Copy as text'),
    ),
  );
}

/** How many went up, stayed and went down, in words. */
const tally = (all: readonly { d: number }[]): string =>
  ([[1, 'up'], [0, 'the same'], [-1, 'down']] as const).map(([d, word]) => [all.filter((v) => v.d === d).length, word] as const).filter(([n]) => n).map(([n, word]) => `${n} ${word}`).join(' · ');

/** Days since a measure was last checked in; many where it never was. */
const since = (key: Measure): number => {
  const last = readings(ctx(), key).at(-1)?.[0];
  return last ? Math.round((Date.parse(today()) - Date.parse(last)) / 864e5) : 99;
};

/** What a day has besides its sets: the walk, in one tap for the minutes asked for, and the weigh-in and the waist where they are due; with `rested`, the tape too, which a worked muscle would mislead. */
function dayChecks(day: string, min: number, rested = false): HTMLElement {
  const key = `b:${day}`;
  const has = (): Check => (docs[key] as Check | undefined) ?? {};
  const put = (part: Check): void => {
    save(key, { ...has(), ...part });
    fill();
  };
  const field = (name: string, k: Measure, unit: string) => {
    const inp: HTMLInputElement = h('input', {
      type: 'text', inputmode: k === 'ca' ? 'numeric' : 'decimal', autocomplete: 'off', placeholder: k === 'ca' ? min || '' : unit,
      onchange: () => put({ [k]: typedNum(inp.value, k === 'ca') || null }),
    });
    return { k, inp, el: h('label', { class: 'pl-field' }, h('span', {}, name), inp) };
  };
  const all = [
    field('Cardio, minutes', 'ca', 'min'),
    ...(has().bw || since('bw') > 2 ? [field('Weight, kg', 'bw', 'kg')] : []),
    ...(has().wa || since('wa') > 6 ? [field('Waist, cm', 'wa', 'cm')] : []),
    ...MEASURES.filter(([m]) => rested && TAPE.includes(m) && (has()[m] || since(m) >= TAPE_DAYS)).map(([m, name, unit]) => field(`${name}, ${unit}`, m, unit)),
  ];
  const walk = h('button', { type: 'button', class: 'pl-btn pl-btn-quiet pl-fill', onclick: () => put({ ca: has().ca ? null : min }) });
  const fill = (): void => {
    for (const { k, inp } of all) if (inp !== document.activeElement) inp.value = fmt(has()[k]);
    walk.setAttribute('aria-pressed', String(!!has().ca));
    walk.textContent = has().ca ? `✓ ${has().ca} min done` : `✓ ${min} min done`;
  };
  fill();
  return h('div', { class: 'pl-checks' }, all[0].el, min ? walk : '', ...all.slice(1).map((f) => f.el));
}

/** Before a workout that is not today's: when it is, and on a day of rest the walk and the weigh-in. */
function restBlock(): HTMLElement | null {
  const next = ahead(ctx(), restAfter(), today(), 1)[0];
  if (next.c !== ui.c || next.w !== ui.w || next.d !== ui.d || next.t <= today()) return null;
  const trained = sessions().some(([, sx]) => sx.t === today() && (sx.f || Object.values(sx.x ?? {}).some(logged)));
  const min = trained ? 0 : applied?.restCardio ?? 0;
  return h('section', { class: 'pl-panel pl-restcard' },
    h('h3', {}, trained ? 'Done for today' : 'Rest day'),
    h('p', { class: 'pl-note' }, `Your next workout is ${dayWords(next.t)}: this one.${min ? ` Today, walk ${min} minutes.` : ''}`),
    trained ? '' : dayChecks(today(), min, true),
    trained || TAPE.every((m) => since(m) < TAPE_DAYS) ? '' : h('details', { class: 'pl-fold' }, h('summary', {}, 'Where the tape goes'), h('p', { class: 'pl-note' }, TAPE_HOW), tapeFigure(ctx())));
}
/** A day ahead in words: "today", "tomorrow", "Thu 31 Dec". */
function dayWords(iso: string): string {
  const n = Math.round((Date.parse(iso) - Date.parse(today())) / 864e5);
  return n === 0 ? 'today' : n === 1 ? 'tomorrow' : new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, { ...(n < 7 && n > 0 ? { weekday: 'short' } : {}), day: 'numeric', month: 'short', ...(n > 300 ? { year: 'numeric' } : {}) });
}

/** Marks a session complete, or open again: its square in the twelve weeks follows. */
function complete(c: number, w: number, d: number): void {
  const cur = sessOf(c, w, d);
  const f = !cur.f;
  save(sessionKey(c, w, d), { ...cur, f: f || undefined, t: cur.t ?? (f ? today() : undefined) });
  if (f && !rest.drill && going(cur, Date.now())) stopRest(); // the workout it was a rest of is over; a stretch goes on
  render();
  toast(f ? `Week ${w}, day ${d}: complete` : `Week ${w}, day ${d}: open again`);
}

/* ---- changing a day ---- */

/**
 * Changes the day on screen, from this week (or a later one, `w`) until the
 * version ends or in that week alone, and shows `mv` where that was put in.
 * Says why where it cannot: no exercise with sets logged leaves its day. Asked for in a week it sits out, `mv` is on
 * from then on in every week.
 */
function change(op: (list: Exercise[]) => Exercise[], once: boolean, said: string, mv?: string, w = ui.w): string {
  const { c, d } = ui;
  const made = changeDay(w, d, c, (list) => op(list.map((y) => (y.mv === mv && !isOn(y, w) ? { ...y, wk: undefined } : y))), once);
  const lost = stranded(ctx(), c, w, d, Object.fromEntries(made));
  if (lost) return `${lost.x.name} has sets logged in week ${lost.w}: clear them first.`;
  const was = dayList(w, d, c);
  for (const [key, doc] of made) save(key, doc);
  applyEdits(docs);
  // What was noted on a card goes along with its place when another exercise takes it: nothing would show it again.
  const { x: xs = {}, ...sx } = sessOf(c, w, d);
  const to = Object.fromEntries(was.map((x) => [x.id, placeOf(dayList(w, d, c), x)?.id]));
  if (was.some((x) => xs[x.id] && to[x.id] && to[x.id] !== x.id)) {
    save(sessionKey(c, w, d), { ...sx, x: Object.fromEntries(Object.entries(xs).map(([id, L]) => [to[id] ?? id, L])) });
  }
  draft = null;
  libraryOf = '';
  for (const dlg of $$<HTMLDialogElement>('#pl dialog[open]')) dlg.close();
  render();
  const end = blockStart(w) + 5;
  toast(`${said}, ${once || w === end ? `week ${w}` : `weeks ${w}–${end}`}`);
  if (mv && w === ui.w) show(mv, was);
  return '';
}

/** Asks how long a change is for, from week `w` on; `no` is what turning it down does. */
function howLong(what: string, act: (once: boolean) => string, not: string, no: () => void, w = ui.w): HTMLElement {
  const end = blockStart(w) + 5;
  const say = h('span', { class: 'pl-note', role: 'status' }, `${what} for`);
  const pick = (label: string, once: boolean) => h('button', { type: 'button', class: 'pl-btn', onclick: () => (say.textContent = act(once) || say.textContent) }, label);
  return h(
    'div',
    { class: 'pl-ask', role: 'group', 'aria-label': `${what} for how long?` },
    say,
    w < end ? pick(`Weeks ${w}–${end}`, false) : '',
    pick(w === ui.w ? 'This week only' : `Week ${w} only`, true),
    h('button', { type: 'button', class: 'pl-link', onclick: no }, not),
  );
}
/** Asks that in the place of the button pressed; Cancel puts the button back. */
function ask(button: HTMLElement, what: string, act: (once: boolean) => string): void {
  const box = howLong(what, act, 'Cancel', () => { box.replaceWith(button); button.focus(); });
  button.replaceWith(box);
  $<HTMLElement>('button', box)?.focus({ preventScroll: true });
}

/** Brings an exercise of the day into sight: the one with this movement, of two the one that was not there before. */
function show(mv: string, was: readonly Exercise[]): void {
  const all = (draft ?? dayList(ui.w, ui.d, ui.c)).filter((y) => y.mv === mv);
  const x = all.find((y) => !was.some((z) => z.id === y.id)) ?? all[0];
  const el = $<HTMLElement>(`#v-session [data-id="${x?.id}"]`);
  el?.scrollIntoView({ block: 'nearest', behavior: reduced.matches ? 'auto' : 'smooth' });
  if (el) $<HTMLElement>('button, input', el)?.focus({ preventScroll: true });
}

/** Takes the superset of an exercise apart. */
const split = (x: Exercise, button: HTMLElement): void =>
  ask(button, 'Split', (once) => change((list) => unpaired(list, placeOf(list, x)?.id ?? ''), once, 'Superset split'));

const remove = (x: Exercise, button: HTMLElement): void =>
  ask(button, 'Delete', (once) => change((list) => list.filter((y) => y.id !== x.id), once, `${x.name} deleted`));

/**
 * The window that adds an exercise: where in the day it goes, after the one
 * with the id `after` or else last, on its own or as a superset with it, how
 * many sets of it, and every movement to choose from, the muscles of that one
 * first. One the day has already can be done again, or moved into a superset.
 */
function openAdd(after?: string, superset = false): void {
  const { c, w, d } = ui;
  const list = draft ?? dayList(w, d, c);
  if (list.length >= MAX_DAY) return toast(`A day holds ${MAX_DAY} exercises.`);
  const groups = grouped(list);
  const names = (g: readonly Exercise[]) => g.map((x) => `${x.n} · ${x.name}`).join(' + ');
  // A superset has no rest between its exercises, and a deload week has none of them.
  const open = phaseOf(w) === 'deload' ? [] : groups.filter((g) => g.length < MAX_ROW);
  const place = h(
    'select',
    { onchange: () => moved() },
    h(
      'optgroup',
      { label: 'On its own' },
      h('option', { value: '' }, `First${list.length ? `, before ${list[0].n} · ${list[0].name}` : ''}`),
      ...groups.map((g, i) => h('option', { value: g.at(-1)!.id }, `${i < groups.length - 1 ? 'After' : 'Last, after'} ${names(g)}`)),
    ),
    open.length ? h('optgroup', { label: 'As a superset, no rest between' }, ...open.map((g) => h('option', { value: `+${g.at(-1)!.id}` }, `With ${names(g)}`))) : '',
  );
  place.value = (superset ? '+' : '') + (after ?? list.at(-1)?.id ?? '');
  const sets = h('select', {}, h('option', { value: '' }, 'As usual'), ...Array.from({ length: MAX_SETS }, (_, i) => h('option', { value: i + 1 }, i + 1)));
  /** The exercise it goes after, by id, and whether it goes straight on from that one. */
  const where = () => ({ id: place.value.replace('+', ''), pair: place.value.startsWith('+') });

  /** Puts a movement there: a new one, `again` also where the day has it, or the one of the day with the id `own` moved. */
  const put = (mv: string, again = false, own = '') => (to: Exercise[]): Exercise[] => {
    const { id: after, pair } = where();
    // A day changed in a later week may have another exercise in the place of the one it goes after.
    const before = list.find((y) => y.id === after);
    const at = (before && placeOf(to, before)?.id) ?? after;
    // It may be full there, or have the movement already: that one can still join a superset.
    const has = again ? undefined : (to.find((y) => y.id === own) ?? to.find((y) => y.mv === mv));
    if (has) return pair && has.id !== at ? pairWith(to, { ...has, s: Number(sets.value) || has.s }, at) : to;
    if (to.length >= MAX_DAY) return to;
    // The program's own, once deleted, comes back as the program has it.
    const back = programDay(w, d, c).find((y) => y.mv === mv && !to.some((z) => z.id === y.id));
    const id = back?.id ?? idFor(w, d, mv, to, docs);
    if (!id) return to;
    const x = list.find((y) => y.mv === mv) ?? template(mv);
    // Only a day's first lift needs its warm-up sets, a superset is done in rounds, as many sets as the one before it,
    // and a drop set is asked for once a day: the one that was there keeps it.
    const made = back
      ? { ...back, n: '', s: Number(sets.value) || back.s, wk: isOn(back, w) ? back.wk : undefined }
      : { ...x, id, of: '', n: '', t: again ? askAfter(alone(x.t), '') : alone(x.t), s: Number(sets.value) || (pair && to.find((y) => y.id === at)?.s) || x.s, w: at ? undefined : x.w, rest: undefined, v: versionOf(w), day: d };
    return pair ? pairWith(to, made, at) : insertAfter(to, made, at);
  };
  /** Puts it in, and says why where it cannot. A day being changed is asked for how long when it is saved. */
  const added = (mv: string, once: boolean, again = false, own = ''): string => {
    const { name } = MOVES[mv];
    if (!draft) return change(put(mv, again, own), once, where().pair ? `Superset with ${name.toLowerCase()}` : `${name} added`, mv);
    dlg.close();
    const was = draft;
    redraft(put(mv, again, own)(draft));
    show(mv, was);
    return '';
  };
  const what = () => (draft ? undefined : where().pair ? 'Superset' : 'Add');
  /** What stands beside a movement: a button that puts it in, again where the day has it, and for a superset one that moves it there. */
  const beside = (mv: string): HTMLElement => {
    const { id, pair } = where();
    const row = pair ? (groups.find((g) => g.some((y) => y.id === id)) ?? []) : [];
    if (inDay(row, mv)) return h('span', { class: 'pl-note' }, row.length > 1 ? 'In this superset' : 'This one');
    const has = list.filter((y) => y.mv === mv);
    const button = (text: string, label: string, again = false, own = '') => h('button', {
      type: 'button', class: `pl-btn${again && pair ? ' pl-btn-quiet' : ''}`, 'aria-label': label,
      onclick: (e: Event) => {
        const w2 = what();
        if (w2) ask(e.currentTarget as HTMLElement, w2, (once) => added(mv, once, again, own));
        else added(mv, false, again, own);
      },
    }, text);
    if (!has.length) return button('Add', `Add ${MOVES[mv].name}`);
    return h('span', { class: 'pl-has' },
      ...(pair ? has.map((x) => button(`Pair ${x.n}`, `Pair ${x.n} · ${x.name} with it`, false, x.id)) : []),
      button('Add again', `Add ${MOVES[mv].name} again`, true));
  };

  const here = new Set(list.map((x) => x.mv));
  const near = (): string => groupsOf((list.find((x) => x.id === where().id) ?? list[0])?.mv ?? '')[0] ?? GROUPS[0].key;
  let group = near();
  const order = movesInOrder(new Set(Object.values(EX).map((x) => x.mv)));
  // What the day has already is the first to look at for a superset, as it stands in the day.
  if (superset) order.sort((a, b) => Number(here.has(b)) - Number(here.has(a)) || [...here].indexOf(a) - [...here].indexOf(b));
  const ul = h(
    'ul',
    { class: 'pl-altcs' },
    ...order.map((mv) => {
      const li = altCard(mv, undefined, beside(mv), list);
      li.dataset.move = mv;
      li.toggleAttribute('data-now', here.has(mv));
      return li;
    }),
  );
  const count = h('span', { class: 'pl-note', role: 'status' });
  // A search looks through every muscle; the chips are for looking around.
  const sift = () => {
    const words = q.value.trim();
    for (const b of $$<HTMLElement>('button', chips)) b.setAttribute('aria-pressed', String(!words && b.dataset.g === group));
    count.textContent = narrowed(ul, words ? '' : group, words, tool.value);
  };
  const tool = h('select', { 'aria-label': 'Equipment', onchange: () => sift() }, ...toolOptions());
  tool.hidden = !tool.length;
  const q = h('input', { type: 'search', 'aria-label': 'Search the exercises', placeholder: 'Search: row, cable, glutes…', autocomplete: 'off', oninput: () => sift() });
  const chip = (g: string, name: string) => h('button', { type: 'button', 'data-g': g, onclick: () => { group = g; q.value = ''; sift(); } }, name);
  const chips = h('div', { class: 'pl-chips', role: 'group', 'aria-label': 'Choose a muscle' }, chip('now', 'This day'), ...GROUPS.map((g) => chip(g.key, g.name)));
  const title = h('h2', { class: 'pl-h2', id: 'pl-add-h' });
  /** Another place was chosen: the window says so, and what the day has can be moved into a superset. */
  const moved = () => {
    const { id, pair } = where();
    title.textContent = pair ? `Superset with ${groups.find((g) => g.some((x) => x.id === id))!.map((x) => x.name).join(' and ')}` : `Add to day ${d}`;
    for (const li of $$<HTMLElement>(':scope > [data-now]', ul)) li.lastElementChild!.replaceWith(beside(li.dataset.move!));
    sift();
  };
  const dlg: HTMLDialogElement = h(
    'dialog',
    {
      class: 'pl-dialog pl-add', 'aria-labelledby': 'pl-add-h',
      onclick: (e: Event) => { if (e.target === dlg) dlg.close(); },
      onclose: () => { detachFigures(dlg); dlg.remove(); },
    },
    h(
      'div',
      { class: 'pl-add-in' },
      h('button', { type: 'button', class: 'pl-x', 'aria-label': 'Close', onclick: () => dlg.close() }, '×'),
      title,
      h('div', { class: 'pl-where' }, h('label', { class: 'pl-field' }, h('span', {}, 'Where'), place), h('label', { class: 'pl-field' }, h('span', {}, 'Sets'), sets)),
      h('p', { class: 'pl-search' }, q, tool, count, ownButton(() => openOwn({ name: q.value, tool: tool.value, p: GROUPS.find((g) => g.key === group)?.muscles[0], what: what(), use: added }))),
      chips,
      ul,
    ),
  );
  moved();
  $('#pl')?.append(dlg);
  dlg.showModal();
  attachFigures(ul);
}

/* ---- an exercise of the owner's own ---- */

/** What its sets are counted in; kilos go up by the step of what they are lifted with. */
const COUNTED: readonly (readonly [Kind | 'kg', string])[] = [
  ['kg', 'Kilos and reps'], ['bw', 'Reps only'], ['bx', 'Added kilos and reps'], ['as', 'Kilos of help and reps'], ['sec', 'Seconds'], ['st', 'Kilos and steps'],
];
const KILOS: Partial<Record<string, Kind>> = { dumbbell: 'db', barbell: 'bb', smith: 'bb' };

const ownButton = (open: () => void): HTMLElement => h('button', { type: 'button', class: 'pl-link pl-mine', onclick: open }, 'Not here? Add your own');

/**
 * The window that makes an exercise the list does not have, or changes one made
 * there (`mv`). `use` is what is done with it once it is kept, and says why
 * where it cannot be; `what` names that, where it is asked for how many weeks.
 */
function openOwn(o: { mv?: string; name?: string; tool?: string; p?: Muscle; what?: string; use: (mv: string, once: boolean) => string | void }): void {
  const mv = o.mv ?? `own-${Date.now().toString(36)}`;
  const was = docs[`m:${mv}`] as Own | undefined;
  const menu = (value: string | undefined, choices: readonly (readonly [string, string])[], attrs: Attrs = {}) => {
    const el = h('select', attrs, attrs.required ? h('option', { value: '' }, 'Choose…') : '', ...choices.map(([v, say]) => h('option', { value: v }, say)));
    el.value = value ?? '';
    return el;
  };
  const muscles = GROUPS.flatMap((g) => g.muscles);
  const typed = (o.name ?? '').trim();
  const name = h('input', { type: 'text', required: true, maxlength: 120, autocomplete: 'off', autofocus: !was && !typed, placeholder: 'What you call it', value: was?.name ?? typed.charAt(0).toUpperCase() + typed.slice(1) });
  // Bodyweight is counted in reps, unless the owner says otherwise.
  const tool = menu(was?.tool ?? o.tool, TOOLS, {
    required: true,
    onchange: () => {
      if (['kg', 'bw'].includes(counted.value)) counted.value = tool.value === 'body' ? 'bw' : 'kg';
    },
  });
  const counted = menu(was ? (COUNTED.some(([k]) => k === was.k) ? was.k : 'kg') : o.tool === 'body' ? 'bw' : 'kg', COUNTED);
  const main = menu(was?.p[0] ?? o.p, muscles.map((m) => [m, MUSCLE_NAMES[m]] as const), { required: true, onchange: () => notMain() });
  const also = new Set(was?.s);
  const said = h('small');
  const sayAlso = () => (said.textContent = [...also].map((m) => MUSCLE_NAMES[m]).join(', ') || 'optional');
  sayAlso();
  const chips = muscles.map((m) => {
    const b: HTMLElement = h('button', {
      type: 'button', 'aria-pressed': String(also.has(m)),
      onclick: () => {
        if (!also.delete(m) && also.size < 8) also.add(m);
        b.setAttribute('aria-pressed', String(also.has(m)));
        sayAlso();
      },
    }, MUSCLE_NAMES[m]);
    return b;
  });
  /** The muscle its sets count toward is not one that helps. */
  const notMain = () => chips.forEach((b, i) => (b.hidden = muscles[i] === main.value));
  notMain();
  const how = h('textarea', { rows: 3, maxlength: 2000, placeholder: 'Seat, grip, and how you move' }, was?.setup ?? '');
  const field = (label: string, el: HTMLElement, cls = '') => h('label', { class: `pl-field ${cls}` }, h('span', {}, label), el);

  const keep = () => {
    const title = name.value.trim();
    const before = [...(was?.was ?? []), ...(was && was.name !== title ? [was.name] : [])].slice(-8);
    save(`m:${mv}`, {
      name: title, tool: tool.value, k: counted.value === 'kg' ? (KILOS[tool.value] ?? 'mc') : counted.value,
      p: [main.value], s: [...also].filter((m) => m !== main.value),
      ...(how.value.trim() ? { setup: how.value.trim() } : {}), ...(before.length ? { was: before } : {}),
    });
    applyEdits(docs);
    libraryOf = '';
  };
  const act = (once: boolean): string => {
    if (!form.reportValidity()) return '';
    keep();
    const no = o.use(mv, once) || '';
    if (!no) dlg.close();
    return no;
  };
  const form: HTMLFormElement = h(
    'form',
    {
      class: 'pl-ownform',
      onsubmit: (e: Event) => {
        e.preventDefault();
        name.value = name.value.trim();
        if (!form.reportValidity()) return;
        if (o.what && button.isConnected) ask(button, o.what, act);
        else if (!o.what) act(false);
      },
    },
    field('Name', name, 'pl-ename'),
    field('Equipment', tool),
    field('Main muscle', main),
    field('Counted in', counted),
    h('details', { class: 'pl-fold' }, h('summary', {}, 'Also works', said), h('div', { class: 'pl-chips', role: 'group', 'aria-label': 'Also works' }, ...chips)),
    field('How you do it', how, 'pl-ownhow'),
  );
  const button = h('button', { type: 'submit', class: 'pl-btn' }, o.what ? 'Save and put it in' : 'Save');
  form.append(button);
  const dlg: HTMLDialogElement = h(
    'dialog',
    {
      class: 'pl-dialog pl-add pl-owndlg', 'aria-labelledby': 'pl-own-h',
      onclick: (e: Event) => { if (e.target === dlg) dlg.close(); },
      onclose: () => dlg.remove(),
    },
    h(
      'div',
      { class: 'pl-add-in' },
      h('button', { type: 'button', class: 'pl-x', 'aria-label': 'Close', onclick: () => dlg.close() }, '×'),
      h('h2', { class: 'pl-h2', id: 'pl-own-h' }, was ? 'Change your exercise' : 'Your own exercise'),
      was ? '' : h('p', { class: 'pl-note' }, 'It is counted, gets a target every week, and stands in the list like any other.'),
      form,
    ),
  );
  $('#pl')?.append(dlg);
  dlg.showModal();
  grow(how);
}

/** Takes an exercise of the owner's own out of the list, or says why it stays: a day has it. */
function dropOwn(mv: string): string {
  const [on] = Object.entries(docs).flatMap(([key, doc]) => ((doc as { list?: Exercise[] | null } | null)?.list?.some((x) => x.mv === mv) ? [/^p:.(\d)-c(\d+)-w(\d+)/.exec(key)!] : []));
  if (on) return `Day ${on[1]} has it, from week ${on[3]} of cycle ${on[2]}: take it out there first.`;
  const { name } = MOVES[mv];
  save(`m:${mv}`, { ...(docs[`m:${mv}`] as Own), gone: true });
  libraryOf = '';
  $<HTMLDialogElement>('#pl-move')?.close();
  render();
  toast(`${name} deleted`);
  return '';
}

/** The day being changed, a copy until it is saved; null when none is. */
let draft: Exercise[] | null = null;
/** The day being changed, with a change made to it. */
function redraft(list: Exercise[]): void {
  draft = numbered(list);
  $('.pl-edit')?.replaceWith(editor());
}

function editDay(on: boolean): void {
  draft = on ? wholeDay(ui.w, ui.d, ui.c).map((x) => ({ ...x })) : null;
  renderSession();
  $('#v-session')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
}

/**
 * A movement as an exercise: as the program has it in the cycle nearest this
 * one, as a last cycle's heavy doubles are not what a first one asks for. Else
 * three sets of 8–12, of 30–45 seconds or of 30–40 steps.
 */
function template(mv: string): Exercise {
  const near = round().sort((a, b) => Math.abs(a - ui.c) - Math.abs(b - ui.c));
  const k = MOVES[mv].k ?? 'mc';
  const [lo, hi] = KINDS[k].sec ? [30, 45] : k === 'st' ? [30, 40] : [8, 12];
  const use = near.flatMap(trains).find((x) => x.mv === mv);
  return use ? { ...use, t: alone(use.t), wk: undefined } : exercise({ id: '', n: '', s: 3, lo, hi, t: '', mv });
}
/** Weight and reps, bodyweight reps, seconds or steps: a swap keeps the rep range only within one. */
const counted = (k: Kind): string => (KINDS[k].sec ? 'sec' : KINDS[k].bw ? 'bw' : k === 'st' ? 'steps' : 'kg');

function swapIn(list: Exercise[], i: number, mv: string, w = ui.w): void {
  const old = list[i];
  // The program's own movement goes back as the program has it, unless it is in the day again already.
  const own = ownOf(old, w);
  if (own?.mv === mv && !list.some((y) => y.id === own.id)) return void (list[i] = { ...own, n: old.n });
  const id = idFor(w, ui.d, mv, list, docs);
  if (!id) return toast('This day has no room for another exercise.');
  const tpl = template(mv);
  const keep = counted(tpl.k) === counted(old.k);
  list[i] = {
    ...tpl, id, of: old.of ?? old.id, n: old.n, v: old.v, day: old.day, w: old.w, s: old.s, rest: old.rest, wk: old.wk,
    lo: keep ? old.lo : tpl.lo, hi: keep ? old.hi : tpl.hi, t: keep ? old.t : tpl.t,
  };
}

/** The day's exercises as fields: name, sets, range and note; move, swap, remove, add. */
function editor(): HTMLElement {
  const list = draft!;
  const { c, w, d } = ui;
  const groups = grouped(list);
  const options = (mvs: string[]) => mvs.map((mv) => h('option', { value: mv }, MOVES[mv].name));
  const int = (e: Event) => {
    const n = parseInt((e.target as HTMLInputElement).value, 10);
    return Number.isFinite(n) ? n : null;
  };
  const field = (label: string, input: HTMLInputElement | HTMLSelectElement, cls = '') => h('label', { class: `pl-field ${cls}` }, h('span', {}, label), input);

  const rows = list.map((x, i) => {
    const m = MOVES[x.mv];
    const unit = KINDS[x.k].sec ? 'Seconds' : x.k === 'st' ? 'Steps' : 'Reps';
    // Bodyweight sets may go to failure: no range. Everything else keeps one.
    const range = (end: 'lo' | 'hi') => (e: Event) => {
      const n = int(e);
      if (n != null) x[end] = clamp(n, 1, 999);
      else if (KINDS[x.k].bw) x[end] = null;
    };
    const alts = altsOf(x.mv);
    const others = byTool(swapsFor(x.mv).filter((mv) => !alts.includes(mv)));
    // What follows the last set is asked for in the note: the menu writes it there, and reads it from there.
    const note = h('input', { type: 'text', value: x.t, maxlength: 120, oninput: () => { x.t = note.value.trim(); after.value = askedAfter(x); } });
    const after: HTMLSelectElement = h('select', {
      onchange: () => {
        const t = askAfter(x.t, after.value);
        if (t.length <= 120) note.value = x.t = t;
        else toast('No room in the note for that: shorten it first.');
        after.value = askedAfter(x);
      },
    }, h('option', { value: '' }, 'Nothing more'), ...AFTER.map(([words, name]) => h('option', { value: words }, name)));
    after.value = askedAfter(x);
    /** Every week, or every second one: which of these six those are. None is in the light week. */
    const weeks = h('select', { onchange: () => (x.wk = weeks.value ? (Number(weeks.value) as 0 | 1) : undefined) },
      h('option', { value: '' }, 'Every week'),
      ...([1, 0] as const).map((wk) => h('option', { value: String(wk) }, `Weeks ${[0, 1, 2, 3, 4].map((n) => blockStart(w) + n).filter((v) => isOn({ wk }, v)).join(', ')}`)));
    weeks.value = String(x.wk ?? '');
    // A superset moves together.
    const at = groups.findIndex((g) => g.includes(x));
    const [row, next] = [groups[at], groups[at + 1]];
    /** Joins or parts exercises, and keeps the place on the page. */
    const tie = (label: string, name: string, to: () => Exercise[]) =>
      h('button', {
        type: 'button', class: 'pl-link', 'aria-label': name,
        onclick: () => {
          redraft(to());
          $<HTMLElement>(`.pl-edit [data-id="${x.id}"] .pl-eacts button:enabled`)?.focus({ preventScroll: true });
        },
      }, label);
    const mover = (by: 1 | -1, arrow: string, word: string) =>
      h('button', {
        type: 'button', class: 'pl-btn pl-btn-quiet', 'aria-label': `Move ${x.name} ${word}`, title: `Move ${word}`, 'data-by': by, disabled: !groups[at + by],
        onclick: () => {
          const to = [...groups];
          [to[at], to[at + by]] = [to[at + by], to[at]];
          redraft(to.flat());
          const row = $<HTMLElement>(`.pl-edit [data-id="${x.id}"]`);
          row?.scrollIntoView({ block: 'nearest' });
          $<HTMLElement>(`[data-by="${by}"]:enabled, [data-by]:enabled`, row!)?.focus({ preventScroll: true });
        },
      }, arrow);
    return h(
      'li',
      { class: 'pl-erow', 'data-id': x.id, 'data-tied': x !== row[0] },
      h('span', { class: 'pl-num' }, x.n),
      h(
        'div',
        {},
        field('Name', h('input', { type: 'text', value: x.name, maxlength: 120, oninput: (e: Event) => { x.name = (e.target as HTMLInputElement).value.trim() || m.name; } }), 'pl-ename'),
        h('p', { class: 'pl-why' }, `Form guide and muscles: ${m.name.toLowerCase()}`),
        h(
          'div',
          { class: 'pl-log' },
          field('Sets', h('input', { type: 'text', inputmode: 'numeric', value: x.s, oninput: (e: Event) => { const n = int(e); if (n != null) x.s = clamp(n, 1, MAX_SETS); } })),
          field(`${unit} from`, h('input', { type: 'text', inputmode: 'numeric', value: x.lo ?? '', placeholder: KINDS[x.k].bw ? 'max' : '', oninput: range('lo') })),
          field('to', h('input', { type: 'text', inputmode: 'numeric', value: x.hi ?? '', placeholder: KINDS[x.k].bw ? 'max' : '', oninput: range('hi') })),
          KINDS[x.k].sec ? '' : field('After the last set', after, 'pl-eafter'),
          field('How often', weeks, 'pl-eafter'),
          field('Note', note, 'pl-enote'),
        ),
        h(
          'div',
          { class: 'pl-eacts' },
          mover(-1, '↑', 'up'),
          mover(1, '↓', 'down'),
          h(
            'select',
            {
              'aria-label': `Swap ${x.name.toLowerCase()} for another exercise`,
              onchange: (e: Event) => {
                swapIn(list, i, (e.target as HTMLSelectElement).value);
                redraft(list);
              },
            },
            h('option', { value: '' }, 'Swap for…'),
            alts.length ? h('optgroup', { label: 'The closest' }, ...options(alts)) : '',
            ...others.map(([name, mvs]) => h('optgroup', { label: name || 'Same muscles' }, ...options(mvs))),
          ),
          x === row.at(-1) && next && row.length + next.length <= MAX_ROW && phaseOf(w) !== 'deload'
            ? tie(`Superset with ${next.map((y) => y.n).join(' + ')}`, `Make ${x.name} and ${next.map((y) => y.name).join(' and ')} a superset`, () => next.reduce<Exercise[]>((l, y) => pairWith(l, y, x.id), list))
            : '',
          row.length > 1 ? tie('Split superset', `Split ${row.map((y) => y.n).join(' + ')}: each on its own`, () => unpaired(list, x.id)) : '',
          h('button', { type: 'button', class: 'pl-link', 'aria-label': `Add an exercise below ${x.name}`, onclick: () => openAdd(row.at(-1)!.id) }, 'Add exercise below'),
          h('button', { type: 'button', class: 'pl-link pl-del', 'aria-label': `Remove ${x.name}`, onclick: () => redraft(list.filter((y) => y !== x)) }, 'Remove'),
        ),
      ),
    );
  });

  const asking = (what: string, op: () => Exercise[], said: string) => (e: Event) => ask(e.currentTarget as HTMLElement, what, (once) => change(op, once, said));
  return h(
    'div',
    { class: 'pl-edit' },
    h('p', { class: 'pl-note' }, `Cycle ${cycleName(c)}, version ${versionOf(w)}, day ${d}, from week ${w} on. The weeks before it keep what they had, and the other cycles stay as they are.`),
    h('ol', { class: 'pl-cards' }, ...rows),
    h('button', { type: 'button', class: 'pl-btn pl-btn-quiet pl-more', onclick: () => openAdd() }, '+ Add an exercise'),
    h(
      'div',
      { class: 'pl-actions' },
      h('button', { type: 'button', class: 'pl-btn', onclick: asking('Save', () => draft!, `Day ${d} changed`) }, 'Save changes'),
      h('button', { type: 'button', class: 'pl-btn pl-btn-quiet', onclick: () => editDay(false) }, 'Cancel'),
      wholeDay(w, d, c) !== programDay(w, d, c)
        ? h('button', { type: 'button', class: 'pl-link', onclick: asking('Put the program’s day back', () => [...programDay(w, d, c)], `Day ${d} is the program’s`) }, 'Put the program’s day back')
        : '',
    ),
  );
}

function sessionText(c: number, w: number, d: number): string {
  const k = ctx();
  const sx = sessOf(c, w, d);
  const lines = [`${DAYS[d - 1].name} — cycle ${c}, week ${w}, day ${d}${sx.t ? `, ${sx.t}` : ''}`];
  for (const x of dayList(w, d, c)) {
    const L = got(k, c, x, w);
    if (L) lines.push(`${x.n}. ${x.name}: ${logText(x, L)}${L.n ? ` (${L.n})` : ''}`);
  }
  if (sx.n) lines.push('', sx.n);
  return lines.join('\n');
}

async function copy(text: string, said: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    toast(said);
  } catch {
    toast('Copying was blocked by the browser.');
  }
}
function toast(msg: string): void {
  const el = $<HTMLElement>('#pl-sync');
  if (!el) return;
  el.textContent = msg;
  setTimeout(() => {
    if (el.textContent === msg) setMode(mode);
  }, 2200);
}

/* ---------------------------------------------------- rest timer ---- */

/** Counts down a rest, or a drill of the warm-up and the stretches, which ends when it is done and has no next set to be late for. */
const rest = { end: 0, total: 0, label: '', drill: false, fired: false, loud: !('vibrate' in navigator) };
let restTick = 0;
let lock: { release(): Promise<void> } | null = null;
const baseTitle = document.title;

function startRest(sec: number, label: string, drill = false): void {
  Object.assign(rest, { end: Date.now() + sec * 1000, total: sec, label, drill, fired: false });
  persistRest();
  const box = $<HTMLElement>('#pl-timer');
  if (box) {
    box.hidden = false;
    box.removeAttribute('data-over');
  }
  void (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<{ release(): Promise<void> }> } }).wakeLock
    ?.request('screen')
    .then((l) => (lock = l))
    .catch(() => {});
  tickRest();
}
function stopRest(): void {
  rest.end = 0;
  persistRest();
  clearTimeout(restTick);
  const box = $<HTMLElement>('#pl-timer');
  if (box) {
    box.hidden = true;
    box.removeAttribute('data-over');
  }
  document.title = baseTitle;
  void lock?.release().catch(() => {});
  lock = null;
}
function persistRest(): void {
  try {
    localStorage.setItem(REST_KEY, JSON.stringify(rest));
  } catch {
    /* ignore */
  }
}
function tickRest(): void {
  clearTimeout(restTick);
  if (!rest.end) return;
  const left = Math.round((rest.end - Date.now()) / 1000);
  const box = $<HTMLElement>('#pl-timer');
  const mmss = (n: number) => `${Math.floor(Math.abs(n) / 60)}:${String(Math.abs(n) % 60).padStart(2, '0')}`;
  const time = $<HTMLElement>('#pl-timer-time');
  const lbl = $<HTMLElement>('#pl-timer-label');
  const fill = $<HTMLElement>('#pl-timer-fill');
  const then = $<HTMLElement>('#pl-timer-next');
  if (then) then.textContent = rest.drill ? '' : rest.label;
  if (left > 0) {
    if (time) time.textContent = mmss(left);
    if (lbl) lbl.textContent = rest.drill ? rest.label : 'Rest';
    if (fill) fill.style.transform = `scaleX(${Math.max(0, left / rest.total)})`;
    document.title = `${mmss(left)} ${rest.drill ? rest.label.toLowerCase() : 'rest'} · Arete`;
  } else {
    if (!rest.fired) {
      rest.fired = true;
      persistRest();
      navigator.vibrate?.([220, 120, 220]);
      if (rest.loud) void beep();
    }
    box?.setAttribute('data-over', '');
    if (time) time.textContent = rest.drill ? 'done' : mmss(left);
    if (lbl) lbl.textContent = rest.drill ? rest.label : 'Go · over by';
    if (fill) fill.style.transform = 'scaleX(0)';
    document.title = `${rest.drill ? 'Done' : 'Next set'} · Arete`;
    if (left < (rest.drill ? -8 : -90)) return stopRest();
  }
  restTick = window.setTimeout(tickRest, 250);
}
/** One for the page, opened by a tap: an iPhone plays nothing no tap has opened, and nothing at all while it is locked or its switch is on silent. */
let audio: AudioContext | undefined;
function openSound(): void {
  if (audio || !rest.loud) return;
  try {
    // Over the owner's music, which goes on.
    const nav = navigator as Navigator & { audioSession?: { type: string } };
    if (nav.audioSession) nav.audioSession.type = 'transient';
    audio = new AudioContext();
    void audio.resume().then(() => audio?.suspend());
  } catch {
    /* no audio */
  }
}
async function beep(): Promise<void> {
  try {
    if (!audio) return;
    await audio.resume();
    const [o, g, t] = [audio.createOscillator(), audio.createGain(), audio.currentTime];
    o.frequency.value = 880;
    g.gain.setValueAtTime(0, t);
    // Two, as a phone rings: one is lost in a gym.
    for (const at of [0, 0.35]) {
      g.gain.linearRampToValueAtTime(0.5, t + at + 0.02);
      g.gain.setValueAtTime(0.5, t + at + 0.16);
      g.gain.linearRampToValueAtTime(0, t + at + 0.25);
    }
    o.connect(g).connect(audio.destination);
    o.onended = () => void audio?.suspend();
    o.start();
    o.stop(t + 0.7);
  } catch {
    /* no audio */
  }
}
function initTimer(): void {
  try {
    Object.assign(rest, JSON.parse(localStorage.getItem(REST_KEY) ?? '{}'));
  } catch {
    /* ignore */
  }
  const snd = $<HTMLElement>('[data-timer="sound"]');
  snd?.setAttribute('aria-pressed', String(rest.loud));
  addEventListener('click', openSound, true);
  $('#pl-timer')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[data-timer]');
    if (!b) return;
    const a = b.dataset.timer!;
    if (a === 'stop') return stopRest();
    if (a === 'sound') {
      rest.loud = !rest.loud;
      b.setAttribute('aria-pressed', String(rest.loud));
      persistRest();
      openSound();
      return rest.loud ? void beep() : undefined; // how it sounds
    }
    rest.end = Math.max(Date.now(), rest.end) + Number(a) * 1000;
    rest.total = Math.max(rest.total, Math.round((rest.end - Date.now()) / 1000));
    rest.fired = rest.end <= Date.now();
    $('#pl-timer')?.removeAttribute('data-over');
    persistRest();
    tickRest();
  });
  if (rest.end && rest.end > Date.now() - 60000) {
    const box = $<HTMLElement>('#pl-timer');
    if (box) box.hidden = false;
    tickRest();
  } else rest.end = 0;
}

/* --------------------------------------------------- twelve weeks ---- */

/** The program's cycles side by side: what each is for, and the sessions of it trained. Choosing one opens its weeks. */
function cycleCards(): HTMLElement {
  return h(
    'ol',
    { class: 'pl-cycles' },
    ...round().map((c) => {
      const n = trainedIn(c).length;
      return h(
        'li',
        {},
        h(
          'button',
          { type: 'button', 'aria-current': String(c === ui.c), onclick: () => go(c, ui.w, ui.d) },
          h('span', { class: 'pl-num' }, c),
          h('b', {}, cycleOf(c).name),
          h('span', {}, cycleOf(c).goal),
          h('small', {}, n ? `${n}/${WEEKS * DAYS.length} done` : ''),
        ),
      );
    }),
  );
}

/** What each day of a cycle is about, in both versions. */
function focusTable(c: number): HTMLElement {
  return h(
    'div',
    { class: 'pl-tablewrap' },
    h(
      'table',
      { class: 'pl-table pl-focus' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Day'), h('th', { scope: 'col' }, 'Version A, weeks 1–6'), h('th', { scope: 'col' }, 'Version B, weeks 7–12'))),
      h(
        'tbody',
        {},
        ...DAYS.map((dd, i) => h('tr', {}, h('th', { scope: 'row' }, `${i + 1} · ${dd.name}`), ...[1, 7].map((w) => h('td', {}, dayInfo(c, w, i + 1).focus)))),
      ),
    ),
  );
}

function renderWeeks(): void {
  const root = $<HTMLElement>('#v-weeks');
  if (!root) return;
  const k = ctx();
  const { c } = ui;
  const cal = h('div', { class: 'pl-cal', role: 'group', 'aria-label': `Cycle ${c}, week by week` });
  cal.append(h('span', {}), ...DAYS.map((dd, i) => h('span', { class: 'hd', title: dd.name }, `Day ${i + 1}`)));
  for (let w = 1; w <= WEEKS; w++) {
    cal.append(h('span', { title: PHASES[phaseOf(w)].label }, `W${w} · ${versionOf(w)} `, phaseOf(w) === 'beast' ? '' : h('small', {}, phaseOf(w))));
    for (let d = 1; d <= 5; d++) {
      const ss = sessionSets(k, c, w, d);
      const { t, f } = sessOf(c, w, d);
      cal.append(
        h(
          'button',
          {
            type: 'button', 'data-phase': phaseOf(w), 'aria-current': String(w === ui.w && d === ui.d), 'data-done': String(!!f),
            'aria-label': `Week ${w}, day ${d}: ${ss.done} of ${ss.planned} sets${f ? ', complete' : ''}`, onclick: () => go(c, w, d, 'session'),
          },
          f ? h('b', { class: 'ok', 'aria-hidden': 'true' }, '✓') : '',
          ss.done ? `${ss.done}/${ss.planned}` : '',
          t && (ss.done || f) ? h('small', {}, nice(t)) : '',
          h('span', { class: 'bar', style: `width:${Math.min(100, (ss.done / (ss.planned || 1)) * 100)}%` }),
        ),
      );
    }
  }

  // The block table, as the original log had it: every exercise of the day
  // across the six weeks of its version, logged where logged, target where not.
  const w0 = blockStart(ui.w);
  const list = wholeDay(ui.w, ui.d, c);
  const rows = list.map((x) => {
    const plan = Array.from({ length: 6 }, (_, i) => targetFor(k, x, c, w0 + i));
    return h(
      'tr',
      {},
      h('th', { scope: 'row' }, `${x.n} · ${x.name}`, h('br'), h('span', { class: 'pl-why' }, `${x.s} × ${rng(x)}`)),
      ...plan.map((t, i) => {
        const L = got(k, c, x, w0 + i);
        return h('td', { class: `n${L ? '' : ' sug'}${w0 + i === ui.w ? ' cur' : ''}` }, L ? cell(x, L) : isOn(x, w0 + i) ? cell(x, t, true) : '–');
      }),
    );
  });
  const table = h(
    'table',
    { class: 'pl-table' },
    h('caption', { class: 'pl-note', style: 'text-align:left;padding:0.6rem 0.75rem;caption-side:top' }, `Day ${ui.d}, ${DAYS[ui.d - 1].name}, weeks ${w0}–${w0 + 5}. Grey italics are targets, ink is what you logged.`),
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Exercise'), ...Array.from({ length: 6 }, (_, i) => h('th', { scope: 'col' }, `W${w0 + i}${phaseOf(w0 + i) === 'beast' ? '' : ` ${phaseOf(w0 + i)}`}`)))),
    h('tbody', {}, ...rows),
  );
  const { goal } = cycleOf(c);
  root.replaceChildren(
    ...(CYCLES.length > 1
      ? [h('h2', { class: 'pl-h2' }, 'The cycles'), h('p', { class: 'pl-note' }, 'Twelve weeks each, with a plan of its own. Choose one to see its weeks and plan it.'), cycleCards()]
      : []),
    h('h2', { class: 'pl-h2' }, `Cycle ${cycleName(c)}, twelve weeks`),
    ...(goal ? [h('p', { class: 'pl-note' }, goal), focusTable(c)] : []),
    h('p', { class: 'pl-note' }, 'Each square is a session: sets logged against the sets planned. Open one to log it.'),
    cal,
    h('h2', { class: 'pl-h2' }, `Day ${ui.d} across Version ${versionOf(ui.w)}`),
    h('div', { class: 'pl-tablewrap' }, table),
    h(
      'div',
      { class: 'pl-actions' },
      h('button', { type: 'button', class: 'pl-btn pl-btn-quiet', onclick: () => copy(tableText(table), 'Table copied') }, 'Copy this table'),
      h('button', { type: 'button', class: 'pl-btn pl-btn-quiet', onclick: downloadCSV }, 'Download the whole log (CSV)'),
    ),
  );
}

function tableText(t: HTMLTableElement): string {
  return [...t.rows].map((r) => [...r.cells].map((c) => (c.textContent ?? '').replace(/\s+/g, ' ').trim()).join('\t')).join('\n');
}

function downloadCSV(): void {
  const q = (v: unknown) => {
    const s2 = v == null ? '' : String(v);
    return /[",\n]/.test(s2) ? `"${s2.replace(/"/g, '""')}"` : s2;
  };
  const out = [['cycle', 'week', 'day', 'date', 'exercise', 'name', 'set', 'kg', 'reps', 'note'].join(',')];
  const keyed = sessions()
    .map(([key, sx]) => {
      const m = /^s:c(\d+)-w(\d+)-d(\d)$/.exec(key)!;
      return { c: +m[1], w: +m[2], d: +m[3], sx };
    })
    .sort((a, b) => a.c - b.c || a.w - b.w || a.d - b.d);
  for (const { c, w, d, sx } of keyed) {
    for (const x of dayList(w, d, c)) {
      const L = sx.x?.[x.id];
      if (!L) continue;
      const row = (set: string | number, kg: number | null, r: number | null, n?: string) => {
        if (r != null) out.push([c, w, d, sx.t, x.id, x.name, set, kg, r, n].map(q).join(','));
      };
      (L.r ?? []).forEach((r, i, all) => {
        row(i + 1, kgAt(L, i), r, i === 0 ? L.n : '');
        const which = i < all.length - 1 ? ` after set ${i + 1}` : '';
        dropsAfter(L, i).forEach((s2, j) => row((s2.kg == null ? afterName(x) : `drop ${j + 1}`) + which, s2.kg ?? kgAt(L, i), s2.r));
      });
    }
  }
  const url = URL.createObjectURL(new Blob([out.join('\n')], { type: 'text/csv' }));
  h('a', { href: url, download: `arete-log-${today()}.csv` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* -------------------------------------------------------- progress ---- */

interface Pt {
  x: string;
  y: number;
  tip: string;
  /** Still to come: what the plan asks for there. */
  plan?: boolean;
}

function ticks(lo: number, hi: number, n: number): number[] {
  const raw = (hi - lo) / n;
  const mag = 10 ** Math.floor(Math.log10(raw || 1));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((v) => v >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(+v.toFixed(6));
  return out;
}

/** How a chart is drawn; `least` is the least its scale covers, so that a wobble looks like one. */
interface Look { unit: string; label: string; bars?: boolean; small?: boolean; best?: boolean; least?: number }
/** A line or bar chart with a hover readout; the same numbers are in a table under it. */
function chart(pts: Pt[], o: Look): HTMLElement {
  const wrap = h('div', { class: 'pl-chart' });
  if (!pts.length) {
    wrap.append(h('p', { class: 'pl-empty' }, 'Nothing logged yet.'));
    return wrap;
  }
  const plot = h('div', { style: 'position:relative' });
  wrap.append(plot);
  // Drawn once the chart is on the page, at its real width, so the labels
  // are true pixel sizes in a narrow panel as in a wide one.
  requestAnimationFrame(() => plot.replaceChildren(...drawChart(pts, o, Math.round(plot.clientWidth) || (o.small ? 280 : 640))));
  if (!o.small) {
    wrap.append(
      h(
        'details',
        {},
        h('summary', {}, 'Show the numbers'),
        h(
          'div',
          { class: 'pl-tablewrap' },
          h('table', { class: 'pl-table' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'When'), h('th', { scope: 'col' }, o.label))), h('tbody', {}, ...pts.map((p) => h('tr', {}, h('th', { scope: 'row' }, p.tip), h('td', { class: 'n' }, `${fmt(p.y)} ${o.unit}`))))),
        ),
      ),
    );
  }
  return wrap;
}

function drawChart(pts: Pt[], o: Look, W: number): Node[] {
  const H = o.small ? 120 : Math.round(Math.min(260, Math.max(180, W * 0.34)));
  const m = { l: o.small ? 30 : 42, r: 12, t: 14, b: o.small ? 18 : 26 };
  const ys = pts.map((p) => p.y);
  const done = pts.filter((p) => !p.plan);
  const top = Math.max(...done.map((p) => p.y));
  let lo = o.bars ? 0 : Math.min(...ys);
  let hi = Math.max(...ys);
  const spare = Math.max(0, (o.least ?? (hi === lo ? 2 : 0)) - (hi - lo)) / 2;
  hi += spare;
  if (!o.bars) lo -= spare;
  if (!o.bars) lo -= (hi - lo) * 0.15;
  hi += (hi - lo) * 0.12;
  const tk = ticks(lo, hi, o.small ? 2 : 4);
  const iw = W - m.l - m.r;
  const X = (i: number) => (o.bars ? m.l + ((i + 0.5) * iw) / pts.length : m.l + (pts.length === 1 ? iw / 2 : (i * iw) / (pts.length - 1)));
  const Y = (v: number) => m.t + (1 - (v - lo) / (hi - lo)) * (H - m.t - m.b);
  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': `${o.label}: ${[[done, 'logged'] as const, [pts.filter((p) => p.plan), 'planned'] as const].filter(([ps]) => ps.length).map(([ps, what]) => `${ps.length} ${what}, from ${fmt(ps[0].y)} to ${fmt(ps.at(-1)!.y)} ${o.unit}`).join('; ')}` });
  for (const v of tk) {
    svg.append(s('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }), s('text', { class: 'axis', x: m.l - 6, y: Y(v) + 3, 'text-anchor': 'end' }, fmt(v)));
  }
  // Dates along the bottom: the last always, the others only where they
  // clear their neighbour (11px mono glyphs are 6.6px wide).
  const anchor = (i: number): string => (o.bars ? 'middle' : i === 0 ? 'start' : i === pts.length - 1 ? 'end' : 'middle');
  const span = (i: number): [number, number] => {
    const w = pts[i].x.length * 6.6 + 10;
    const a = anchor(i);
    return a === 'start' ? [X(i), X(i) + w] : a === 'end' ? [X(i) - w, X(i)] : [X(i) - w / 2, X(i) + w / 2];
  };
  const shown: number[] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    if (!shown.length || span(i)[1] <= span(shown[0])[0]) shown.unshift(i);
  }
  for (const i of shown) svg.append(s('text', { class: 'axis', x: X(i), y: H - 6, 'text-anchor': anchor(i) }, pts[i].x));
  if (o.bars) {
    const bw = Math.min(24, (iw / pts.length) * 0.62);
    pts.forEach((p, i) => {
      if (!p.y) return;
      const x0 = X(i) - bw / 2;
      const y = Y(p.y);
      const base = Y(0);
      const r = Math.min(4, (base - y) / 2, bw / 2);
      svg.append(s('path', { class: 'bar', d: `M${x0} ${base}V${y + r}Q${x0} ${y} ${x0 + r} ${y}H${x0 + bw - r}Q${x0 + bw} ${y} ${x0 + bw} ${y + r}V${base}Z` }));
    });
  } else {
    if (o.best && done.length > 1) {
      svg.append(s('line', { class: 'ref', x1: m.l, x2: W - m.r, y1: Y(top), y2: Y(top) }));
      if (!o.small) svg.append(s('text', { class: 'reflbl', x: m.l + 4, y: Y(top) - 6 }, `Best ${fmt(top)} ${o.unit}`));
    }
    // What was lifted in a line, and from there on what is planned in a dashed one.
    const line = (cls: string, from: number, to: number) => s('path', { class: cls, d: pts.slice(from, to).map((p, i) => `${i ? 'L' : 'M'}${X(from + i).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('') });
    if (done.length) svg.append(line('line', 0, done.length));
    if (done.length < pts.length) svg.append(line('line plan', Math.max(0, done.length - 1), pts.length));
    pts.forEach((p, i) => svg.append(s('circle', { class: `dot${p.plan ? ' plan' : p.y === top && o.best ? ' best' : ''}`, cx: X(i), cy: Y(p.y), r: o.small ? 3.5 : 4.5 })));
  }
  const cross = s('line', { class: 'cross', y1: m.t, y2: H - m.b, visibility: 'hidden' });
  svg.append(cross, s('rect', { class: 'hit', x: m.l - 8, y: 0, width: iw + 16, height: H }));
  const tip = h('div', { class: 'pl-tip', hidden: true });
  svg.addEventListener('pointermove', (e) => {
    const box = svg.getBoundingClientRect();
    const vx = ((e.clientX - box.left) / box.width) * W;
    let i = 0;
    for (let j = 1; j < pts.length; j++) if (Math.abs(X(j) - vx) < Math.abs(X(i) - vx)) i = j;
    cross.setAttribute('x1', String(X(i)));
    cross.setAttribute('x2', String(X(i)));
    cross.setAttribute('visibility', 'visible');
    tip.hidden = false;
    tip.replaceChildren(h('b', {}, `${fmt(pts[i].y)} ${o.unit}`), h('br'), pts[i].tip);
    tip.style.left = `${(X(i) / W) * 100}%`;
    tip.style.top = `${(Y(pts[i].y) / H) * 100}%`;
  });
  svg.addEventListener('pointerleave', () => {
    tip.hidden = true;
    cross.setAttribute('visibility', 'hidden');
  });
  return [svg, tip];
}

function liftPts(mv: string): Pt[] {
  const all = history(ctx(), mv);
  return daily(ctx(), all)
    .filter((p) => p.m > 0)
    .map((p) => ({
      x: p.t ? nice(p.t) : `W${p.w}`,
      y: p.m,
      tip: `${where(p.c, p.w, p.day)}${p.t ? ` · ${nice(p.t)}` : ''} · ${all.filter((q) => q.c === p.c && q.w === p.w && q.day === p.day).map((q) => logText(q.x, q.e)).join(', and ')}`,
    }));
}

/** What the plan asks of a movement from its next session to the last full week of those six. */
function planPts(mv: string, days: readonly Ahead[]): Pt[] {
  const k = ctx();
  const back = comesBack(days).get(mv);
  if (!back) return [];
  const { c, w, d } = back;
  return days.filter((a) => a.c === c && a.d === d && a.w >= w && a.w < blockStart(w) + 5).flatMap((a) => {
    const x = dayList(a.w, d, c).find((y) => y.mv === mv);
    const t = x && targetFor(k, x, c, a.w);
    const y = x && t ? measure(k, x, t) : 0;
    return y ? [{ x: nice(a.t), y, tip: `${where(c, a.w, d)} · about ${nice(a.t)} · planned: ${tgtText(x!, t!)}`, plan: true }] : [];
  });
}

/** Minutes of cardio the program asks for in a week, the owner's rest days among them. */
const cardioPlan = (): number => DAYS.reduce((n, d) => n + (d.cardio ?? 0), 0) + restAfter().length * (applied?.restCardio ?? 0);

/** The next workout, and what the log says to do. */
function nextPanel(k: Ctx, days: readonly Ahead[]): HTMLElement {
  const { c, w, d, t } = days[0];
  const when = dayWords(t);
  return h('section', { class: 'pl-panel' },
    h('div', { class: 'pl-row' },
      h('div', {}, h('h2', {}, 'What to do next'),
        h('p', { class: 'pl-note' }, `${when.charAt(0).toUpperCase()}${when.slice(1)}: week ${w}, Day ${d}, ${DAYS[d - 1].name.toLowerCase()}, about ${dayMinutes(dayList(w, d, c), w)} min of lifting.`)),
      h('button', { type: 'button', class: 'pl-btn', onclick: () => go(c, w, d, 'session') }, 'Open it')),
    h('ul', { class: 'pl-tips' }, ...advice(k, today(), days, cardioPlan()).slice(0, 6).map((a) =>
      h('li', {}, h('b', {}, a.head), h('span', {}, a.say, a.mv ? ' ' : '', a.mv ? h('button', { type: 'button', class: 'pl-link', onclick: () => pickLift(a.mv!) }, 'Its record') : '')))));
}

/* ---- the coach ---- */

const VIEW = 'arete-coach-v2';
/** After a refusal the model is asked again by itself, but not sooner than this. */
const AGAIN = 600_000;
/**
 * What the model says of the whole log, kept on this device so that it is asked once after each workout: the workout it was
 * written after, its lines, which model wrote them and when. With it what the model is busy with, why and when it last gave
 * no answer, and the last question with its answer.
 */
const coach: { view: { key: string; lines: Said; model: string; at: number } | null; busy: '' | 'view' | 'ask'; failed: string; since: number; q: string; a: string } =
  { view: null, busy: '', failed: '', since: 0, q: '', a: '' };
try {
  coach.view = JSON.parse(localStorage.getItem(VIEW) ?? 'null');
  localStorage.removeItem('arete-note-v1'); // what it wrote before it read the whole log
} catch {
  /* it is written again */
}

/** What a model says to these facts, with no number of its own, and its name: the answer to a question or on a note, or the lines on the log that hold. Three tries, each told what was `wrong` with the one before. */
async function askModel(task: keyof typeof TASKS, facts: string, wrong = (_: string): string => ''): Promise<{ text: string; lines: Said; model: string }> {
  let why = new Error('The AI could not answer just now.');
  let told = '';
  for (let n = 0; n < 3; n++) {
    let answer: { text?: string; model?: string; why?: string } = {};
    try {
      const res = await call('/coach', { method: 'POST', body: JSON.stringify({ system: TASKS[task], user: facts + told }), signal: AbortSignal.timeout(20_000) });
      answer = (await res.json()) as typeof answer;
    } catch (e) {
      if ((e as { expired?: boolean }).expired || !navigator.onLine) throw e;
      // Slow, as a model is that was not asked for hours, or cut off: a phone that goes from one network to another drops what is on its way.
      if (e instanceof TypeError) {
        why = e;
        await new Promise((ok) => setTimeout(ok, 1500));
      }
    }
    const { text, model = 'the AI' } = answer;
    if (/free allocation/i.test(answer.why ?? '')) throw new Error('Cloudflare gives the AI a free allowance a day, and it is used up.');
    if (!text) continue;
    const lines = viewLines(text).filter(([, say]) => !invented(say, facts).length);
    const all = task === 'note' ? noteLines(text)?.say : text;
    told = wrong(text);
    if (task === 'view' ? lines.length > 1 : all && !invented(all, facts).length && !told) return { text, lines, model };
    why = new RangeError('The AI used numbers that are not in your log, so its answer is left out.');
  }
  throw why;
}

const whyNot = (e: unknown): string =>
  !navigator.onLine ? 'The AI needs the internet.'
    : (e as { expired?: boolean }).expired ? 'You are signed out: open the page again.'
    : e instanceof TypeError ? 'The AI could not be reached.' : (e as Error).message;

/** Every place on the page that shows the model's words, as they stand now. */
const showCoach = (): void => {
  for (const el of $$('.pl-model')) el.replaceChildren(...modelParts());
  for (const el of $$('.pl-model-by')) el.textContent = modelBy();
  $('#pl-answer')?.replaceChildren(...answerParts());
};

/** Asks the model again for what it has not read yet: the log where that is shown, and the notes. */
const askAgain = (): void => {
  if ($('.pl-model')) void readLog();
  void readNotes();
};
/** The model gave no answer: why not, and another try later. */
const refused = (e: unknown): void => {
  Object.assign(coach, { failed: whyNot(e), since: Date.now() });
  setTimeout(askAgain, AGAIN + 1000);
};

/** The workout the model reads the log after: the last one that is over. None in a light week: a model told the lifter not to hold back in it. */
const readAfter = (k: Ctx): string => {
  const at = lastOver(k, today());
  return at && phaseOf(at.w) !== 'deload' ? sessionKey(at.c, at.w, at.d) : '';
};

/** Has the whole log read, once after each workout. */
async function readLog(again = false): Promise<void> {
  const k = ctx();
  const key = readAfter(k);
  if (!key || coach.busy || (!again && (coach.view?.key === key || Date.now() - coach.since < AGAIN))) return;
  Object.assign(coach, { busy: 'view', failed: '' });
  showCoach();
  try {
    const days = ahead(k, restAfter(), today());
    const { lines, model } = await askModel('view', [recordFacts(k, days, today(), cardioPlan()), aheadFacts(k, days, today(), aims())].join('\n\n'));
    Object.assign(coach, { view: { key, lines, model, at: Date.now() }, since: 0 }); // the next workout is read at once again
    localStorage.setItem(VIEW, JSON.stringify(coach.view));
    void readNotes();
  } catch (e) {
    refused(e);
  }
  coach.busy = '';
  showCoach();
}

/** Answers a question from the whole log. */
async function askCoach(q: string): Promise<void> {
  const k = ctx();
  const at = lastTrained(k);
  if (!q.trim() || !at || coach.busy) return;
  Object.assign(coach, { busy: 'ask', q: q.trim(), a: '' });
  showCoach();
  try {
    const days = ahead(k, restAfter(), today());
    coach.a = (await askModel('ask', [recordFacts(k, days, today(), cardioPlan()), sessionFacts(k, at, days), aheadFacts(k, days, today(), aims()), `QUESTION: ${coach.q}`].join('\n\n'))).text;
  } catch (e) {
    coach.a = whyNot(e);
  }
  coach.busy = '';
  showCoach();
}

const saidList = (said: Said): HTMLElement => h('ul', { class: 'pl-tips' }, ...said.map(([head, say]) => h('li', {}, h('b', {}, head), h('span', {}, say))));

/** The coach on top of the workout that is up next or under way. */
function briefBox(): HTMLElement | null {
  const k = ctx();
  const { c, w, d } = openAt(k, today());
  if (c !== ui.c || w !== ui.w || d !== ui.d) return null;
  const said = brief(k, { c, w, d }, ahead(k, restAfter(), today()), today(), aims());
  const last = lastOfDay(k, { c, w, d });
  return said.length ? h('section', { class: 'pl-panel pl-coach' }, h('h3', {}, 'Your coach'), saidList(said), last ? noteBox(last, '', true) : '', modelBox(false)) : null;
}

/* ---- the notes, read by the model ---- */

const NOTES = 'arete-notes-v2';
/** What the model said of a note, `n` as it was then, and the change that calls for: once it is made or turned down, the words for that. */
interface Reading {
  n: string;
  say: string;
  ch: Change | string | null;
}
/** One for each note, by its session and exercise, kept on this device so that a note is read once. */
let heard: Record<string, Reading> = {};
try {
  heard = JSON.parse(localStorage.getItem(NOTES) ?? '{}');
} catch {
  /* they are read again */
}
/** The notes still to be read, the one being read, and what a log had before the model's change to it. */
const unread = new Set<string>();
let reading = '';
const undo = new Map<string, { id: string; e: Entry }>();

const noteKey = (at: Place, id: string): string => `${sessionKey(at.c, at.w, at.d)}/${id}`;
const noteIn = (key: string): { at: Place; id: string } => {
  const [, c, w, d, id] = /^s:c(\d+)-w(\d+)-d(\d)\/(.*)$/.exec(key)!;
  return { at: { c: +c, w: +w, d: +d }, id };
};
const showNotes = (): void => {
  for (const el of $$<HTMLElement>('[data-note]')) el.replaceChildren(...noteParts(el.dataset.note!, 'last' in el.dataset));
};
const keepNotes = (): void => {
  try {
    localStorage.setItem(NOTES, JSON.stringify(heard));
  } catch {
    /* no room: they are read again the next time */
  }
  showNotes();
};

/** Has a note read: at once where the owner has just written it (`now`), and where it is only drawn not too soon after a refusal. */
function readNote(at: Place, id: string, now = false): void {
  unread.add(noteKey(at, id));
  queueMicrotask(() => void readNotes(now));
}
/** Has the notes read that wait for it, one after another. */
async function readNotes(now = false): Promise<void> {
  if (now) showNotes(); // one taken out has nothing said of it any more
  if (reading || (!now && Date.now() - coach.since < AGAIN)) return;
  for (const key of unread) {
    unread.delete(key); // one written anew while it is read comes back in, and is read again
    const { at, id } = noteIn(key);
    const k = ctx();
    const n = noteAt(k, at, id);
    if (n && heard[key]?.n !== n) {
      reading = key;
      showNotes();
      try {
        // A change to the log that cannot be shows that it misread the sets: then what it says of them is wrong too.
        const wrong = (text: string): string => {
          const { change = '' } = noteLines(text) ?? {};
          return /^log\b/i.test(change) && !changeOf(k, at, id, change)
            ? `\nYou answered “${change}”, which goes against the log or the note. The log is changed only where the note names a set that is not in it yet.` : '';
        };
        const said = noteLines((await askModel('note', noteFacts(k, at, id, ahead(k, restAfter(), today())), wrong)).text)!;
        heard[key] = { n, say: said.say, ch: changeOf(ctx(), at, id, said.change) };
        Object.assign(coach, { failed: '', since: 0 });
      } catch (e) {
        if (!(e instanceof RangeError)) {
          unread.add(key);
          refused(e);
          break;
        }
        heard[key] = { n, say: '', ch: null }; // three times nothing of use: it would be so again
      }
    }
  }
  if (reading) {
    reading = '';
    keepNotes();
  }
}

/** What the model says of a note, under it, or of the `last` one on the exercise or the day that comes back. Drawing it is what has the note read. */
function noteBox(at: Place, id: string, last = false): HTMLElement {
  const key = noteKey(at, id);
  if (noteAt(ctx(), at, id)) readNote(at, id);
  return h('div', { class: 'pl-next pl-ai', role: 'status', 'data-note': key, 'data-last': last && '' }, ...noteParts(key, last));
}
function noteParts(key: string, last: boolean): Node[] {
  const { at, id } = noteIn(key);
  const n = noteAt(ctx(), at, id);
  const r = heard[key];
  const head = h('b', {}, last ? 'AI on your last note' : 'AI on your note');
  if (!n) return [];
  if (r?.n === n) return r.say ? [h('p', {}, head, r.say), ...noteChange(key, r)] : [];
  if (key === reading) return [h('p', {}, head, 'Reading it…')];
  return coach.failed && !last ? [h('p', {}, head, `Not read yet. ${coach.failed} The page asks again by itself.`)] : [];
}

/** The change a note calls for, made with one tap: to the log it belongs to, or to the day on the screen for some weeks or one. None where it is so already, or cannot be. */
function noteChange(key: string, r: Reading): Node[] {
  const { at } = noteIn(key);
  const { c, w, d } = ui;
  const link = (text: string, onclick: () => void) => h('button', { type: 'button', class: 'pl-link', onclick }, text);
  /** It was made, or turned down: it is not asked again. */
  const settle = (how: string) => {
    r.ch = how;
    keepNotes();
  };
  const no = () => settle('Left as it is.');
  const inLog = (id: string, e: Entry, said: string) => {
    const s = sessOf(at.c, at.w, at.d);
    save(sessionKey(at.c, at.w, at.d), { ...s, x: { ...s.x, [id]: e } });
    render();
    toast(said);
  };
  const was = undo.get(key);
  if (was) return [h('p', {}, 'It is in your log. ', link('Undo', () => { undo.delete(key); no(); inLog(was.id, was.e, 'As it was before'); }))];
  const { ch } = r;
  if (!ch) return [];
  if (typeof ch === 'string') return [h('p', { class: 'pl-note' }, ch)];

  const then = dayList(at.w, at.d, at.c);
  if (ch.do === 'log') {
    const x = then.find((y) => y.id === ch.x);
    const { k, dr, o, ...L } = sessOf(at.c, at.w, at.d).x?.[ch.x!] ?? { kg: null, r: [] };
    // A drop the card asks for was taken off, or not: with one after the last set now, it was not.
    const e: Entry = { ...L, ...ch.e!, ...(o && !ch.e!.dr?.some((q) => q.i == null) ? { o } : {}) };
    const now: Entry = { ...L, ...(k ? { k } : {}), ...(dr ? { dr } : {}) };
    // More may have been typed since the note was read.
    if (!x || !keepsAll(now, e) || logText(x, now) === logText(x, e)) return [];
    return [h('div', { class: 'pl-ask' }, h('span', { class: 'pl-note' }, `Your log, then: ${logText(x, e)}`),
      h('button', { type: 'button', class: 'pl-btn', onclick: () => { undo.set(key, { id: x.id, e: { ...now, ...(o ? { o } : {}) } }); settle('Done.'); inLog(x.id, e, `${x.name}: in your log`); } }, 'Put it in'), link('No', no))];
  }

  // The same six weeks have the same exercises, by id; others may have the movement.
  const same = at.c === c && blockStart(at.w) === blockStart(w);
  const here = (list: readonly Exercise[], of?: string): Exercise | undefined => {
    const y = then.find((z) => z.id === of);
    return y && ((same && placeOf(list, y)) || list.find((z) => z.mv === y.mv));
  };
  // Sets logged stay where they are: another exercise, or another number of sets, comes in the week after.
  const on = here(dayList(w, d, c), ch.x);
  const from = on && ['swap', 'remove', 'sets'].includes(ch.do) && got(ctx(), c, on, w) ? w + 1 : w;
  if (phaseOf(from) === 'deload') return []; // light on purpose, and the last of its weeks
  const list = dayList(from, d, c);
  const x = here(list, ch.x);
  const after = here(list, ch.after);
  const rowOf = (y?: Exercise) => grouped(list).find((g) => g.some((z) => z === y)) ?? [];
  const row = rowOf(x);
  if (ch.do !== 'add' && !x) return [];
  const { mv = '', name = '', s = 0 } = ch;
  const add = (own: string, once: boolean): string => change((to) => {
    const id = !inDay(to, own) && to.length < MAX_DAY && idFor(from, d, own, to, docs);
    return id ? insertAfter(to, { ...template(own), id, of: '', n: '', s, w: undefined, rest: undefined, v: versionOf(from), day: d }, to.at(-1)?.id ?? '') : to;
  }, once, `${MOVES[own].name} added`, own, from);
  const [what, so, act] = ({
    superset: () => [`Superset of ${after?.n} + ${x!.n}`, !after || row.includes(after) || rowOf(after).length >= MAX_ROW, (once) => change((to) => pairWith(to, placeOf(to, x!) ?? x!, placeOf(to, after!)?.id ?? ''), once, `Superset with ${after!.name.toLowerCase()}`, x!.mv, from)],
    split: () => [`Rest between ${row.map((y) => y.n).join(' and ')}`, row.length < 2, (once) => change((to) => unpaired(to, placeOf(to, x!)?.id ?? ''), once, 'Superset split', undefined, from)],
    swap: () => [`${name} in place of ${x!.name}`, !!inDay(list, mv), (once) => swapped(x!, mv, once, from)],
    add: () => [`${name}, ${s === 1 ? '1 set' : `${s} sets`},`, !!inDay(list, mv), (once) => add(mv, once)],
    remove: () => [`Delete ${x!.name}`, false, (once) => change((to) => to.filter((y) => y.id !== x!.id), once, `${x!.name} deleted`, undefined, from)],
    sets: () => [`${s === 1 ? '1 set' : `${s} sets`} of ${x!.name}`, x!.s === s, (once) => change((to) => to.map((y) => (y.id === x!.id ? { ...y, s } : y)), once, `${x!.name}: ${s} sets`, undefined, from)],
  } satisfies Record<Exclude<Change['do'], 'log'>, () => [what: string, so: boolean, act: (once: boolean) => string]>)[ch.do]();
  if (so) return [];
  /** Settled once it is made; else it says why it cannot be. */
  const make = (why: string): string => {
    if (!why) settle('Done.');
    return why;
  };
  if (name && !mv) {
    // Not in the library: it is made there first, by the owner.
    const own = () => openOwn({ name, p: x && MOVES[x.mv].p[0], what: x ? 'Swap' : 'Add', use: (made, once) => make(x ? swapped(x, made, once, from) : add(made, once)) });
    return [h('div', { class: 'pl-ask' }, h('button', { type: 'button', class: 'pl-btn', onclick: own }, `Add ${name} to your exercises`), link('No', no))];
  }
  return [howLong(what, (once) => make(act(once)), 'No', no, from)];
}

const writtenAt = (at: number): string => new Date(at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
/** Beside the name of the model's part, where it is folded: whether there is something in it, and from when. */
const modelBy = (): string =>
  coach.busy === 'view' ? 'reading…' : coach.view ? writtenAt(coach.view.at) : coach.failed ? 'no answer yet' : '';

/** What the model says of the whole log, or why it does not: which one it is, and when it wrote that. */
function modelParts(): Node[] {
  const { view, busy, failed } = coach;
  const key = readAfter(ctx());
  const old = !!view && view.key !== key;
  const foot = busy === 'view' ? 'Reading your whole log…'
    : failed ? `${failed} The page asks again by itself.`
    : view ? '' : 'It reads your whole log after your next workout.';
  return [
    ...(view && key ? [
      saidList(view.lines),
      h('p', { class: 'pl-note' }, `Written by ${view.model}, ${writtenAt(view.at)}${old ? ', before your last workout' : ''}. It can be wrong: the cards decide your weights. `),
    ] : []),
    h('p', { class: 'pl-note' }, key ? foot && `${foot} ` : 'The light week: less weight and fewer sets on purpose, so that your body can catch up. Hold back until it is over.',
      key && busy !== 'view' && h('button', { type: 'button', class: 'pl-link', onclick: () => void readLog(true) }, failed ? 'Ask now' : 'Write it again')),
  ];
}
/** The model's part under the coach's own lines. Drawing it is what has the log read. */
function modelBox(open: boolean): HTMLElement {
  queueMicrotask(() => void readLog());
  const key = `model ${open}`;
  return h('details', { class: 'pl-fold', open: unfolded.get(key) ?? open, ontoggle: (e: Event) => unfolded.set(key, (e.target as HTMLDetailsElement).open) },
    h('summary', {}, 'The AI on your whole log', h('small', { class: 'pl-model-by' }, modelBy())),
    h('div', { class: 'pl-model', role: 'status' }, ...modelParts()));
}
const answerParts = (): Node[] =>
  coach.busy === 'ask' ? [h('p', { class: 'pl-note' }, 'Reading your log…')] : coach.a ? [h('p', {}, h('b', {}, coach.q)), h('p', {}, coach.a)] : [];

/** The coach: what it sees in the last workout, what comes next, what the model says of the whole log, and a question to it. */
function coachPanel(k: Ctx, days: readonly Ahead[]): HTMLElement | null {
  const at = lastTrained(k);
  if (!at) return null;
  const q = h('input', { type: 'text', maxlength: 300, required: true, autocomplete: 'off', enterkeyhint: 'send', placeholder: 'Which lift is stuck?' });
  return h('section', { class: 'pl-panel pl-coach' },
    h('h2', {}, 'Your coach'),
    saidList([...review(k, at, days), ['What comes next', comesNext(k, days, today(), aims())]]),
    modelBox(true),
    h('form', { class: 'pl-check', onsubmit: (e: Event) => { e.preventDefault(); void askCoach(q.value); q.value = ''; } },
      h('label', { class: 'pl-field pl-enote' }, h('span', {}, 'Ask the AI about your training'), q),
      h('button', { type: 'submit', class: 'pl-btn' }, 'Ask')),
    h('div', { id: 'pl-answer', class: 'pl-answer', role: 'status' }, ...answerParts()));
}

/** What the log has taught the targets, once there is enough in it to say so. */
function taughtPanel(k: Ctx): HTMLElement | null {
  const me = taught(k);
  if (me.n < 30) return null;
  const [mine, usual] = tenth(me).map((v) => fmt(+v.toFixed(1)));
  const by = offBy(k);
  const tips = [
    [`10% more weight costs you about ${mine} reps`, `In a set of ten, that is. The usual formula says ${usual}. ${me.R < 24 ? 'So the card goes up in weight sooner, and asks for fewer extra reps first.' : me.R > 36 ? 'So the card stays longer at a weight, and gets more reps out of it first.' : 'So the card can go by it.'}`],
    [`A superset takes about ${fmt(+me.cost.toFixed(1))} reps`, `From the second exercise, when both work the same muscle: its target is that much lower. ${me.sure < 0.5 ? 'This is still mostly a first guess, until your log has more exercises done both ways.' : 'Your own sets say so.'}`],
    ...(by ? [[`The targets are ${fmt(+by.off.toFixed(1))} reps off`, `That is between the reps asked and the reps you did, in your last five workouts. Two of your sets in a row at the same weight are ${fmt(+by.apart.toFixed(1))} apart themselves, so about that is as close as it gets.`]] : []),
  ];
  return h('section', { class: 'pl-panel' },
    h('h2', {}, 'What your log has taught the page'),
    h('p', { class: 'pl-note' }, `Learned from ${me.n} of your sets, on this device, and a little better with every one you log.`),
    h('ul', { class: 'pl-tips' }, ...tips.map(([head, say]) => h('li', {}, h('b', {}, head), h('span', {}, say)))));
}

/** Shows a movement in One lift over time, and brings that into sight. */
function pickLift(mv: string): void {
  ui.mv = mv;
  renderProgress();
  $('#pl-lift-over')?.scrollIntoView({ block: 'nearest', behavior: reduced.matches ? 'auto' : 'smooth' });
}

const aims = (): Aims => (docs.goals ?? {}) as Aims;
/** A goal: where it stands, the steps ahead with their days, what it takes, and a form for the owner's own. */
function goalRow(key: string, name: string, road: readonly (readonly [main: string, small: string])[], says: string, own: { label: string; step: string }): HTMLElement {
  const aim = aims()[key];
  const num = h('input', { type: 'number', inputmode: 'decimal', step: own.step, min: 1, max: 999, required: true, value: aim?.v ?? '' });
  const by = h('input', { type: 'date', min: today(), value: aim?.by ?? '' });
  const put = (a?: { v: number; by?: string }): void => {
    const { u: _, ...rest } = aims() as Aims & { u?: unknown };
    if (a) rest[key] = a;
    else delete rest[key];
    save('goals', rest);
    renderProgress();
    toast(a ? 'Goal saved' : 'Back to the suggested ones');
  };
  const form = h('form', { class: 'pl-check', hidden: true, onsubmit: (e: Event) => { e.preventDefault(); put({ v: Number(num.value), ...(by.value ? { by: by.value } : {}) }); } },
    h('label', { class: 'pl-field' }, h('span', {}, own.label), num),
    h('label', { class: 'pl-field' }, h('span', {}, 'By, if you like'), by),
    h('button', { type: 'submit', class: 'pl-btn' }, 'Save'),
    aim ? h('button', { type: 'button', class: 'pl-link', onclick: () => put() }, 'Take it off') : '');
  const set = h('button', { type: 'button', class: 'pl-link', 'aria-label': `${name}: ${aim ? 'change' : 'set'} your goal`, onclick: () => { form.hidden = !form.hidden; if (!form.hidden) num.focus(); } }, aim ? 'Change your goal' : 'Set your own');
  return h('li', { class: 'pl-goal' },
    h('div', { class: 'pl-row' }, h('h3', {}, name), set),
    h('ol', { class: 'pl-road' }, ...road.map(([main, small], i) => h('li', { class: i ? '' : 'now' }, h('b', {}, main), h('small', {}, small)))),
    h('p', { class: 'pl-why' }, says), form);
}

/** Where the big lifts stand and where they are going. */
function goalPanel(k: Ctx, days: readonly Ahead[]): HTMLElement | null {
  const bw = bodyweightAt(k, today());
  const mvs = [...new Set([...AIMS, ...Object.keys(aims())])].filter((mv) => MOVES[mv]);
  const all = mvs.flatMap((mv) => liftGoal(k, mv, today(), days, aims()[mv]) ?? []);
  if (!all.length) return null;
  const rows = all.map((g) => {
    const aim = aims()[g.mv];
    const [m, body] = [MOVES[g.mv], ['bx', 'as'].includes(MOVES[g.mv].k ?? '')];
    const to = g.steps[0];
    const gym = inGym(k, g.mv, to.e);
    const late = g.need == null ? '' : g.need === Infinity ? 'That day has passed. ' : g.need <= 1.05 ? 'On pace. ' : `It takes ${fmt(+g.need.toFixed(1))} times your pace: about ${dayWords(to.t)} is more likely. `;
    return goalRow(g.mv, m.name, [
      [g.say, 'now'],
      ...g.steps.map((st) => [st.say, aim?.by ? `by ${dayWords(aim.by)}` : dayWords(st.t)] as const),
    ], [
      late,
      bw && m.heavy && m.tool === 'barbell' && `${fmt(+(g.e / bw).toFixed(2))} times your weight. `,
      grown(k, g),
      gym && `You are at ${to.say} when you lift ${gym}. `,
      g.pace.own && `You gain ${fmt(+(g.pace.by * 100).toFixed(1))}% a month. `,
      g.by.x.mv !== g.mv && `Worked out from your ${lower(g.by.x.name)}${g.by.t ? ` on ${nice(g.by.t)}` : ''}. `,
      g.next && `Next ${dayWords(g.next.t)}: ${g.next.x.mv === g.mv ? '' : `${lower(g.next.x.name)}, `}${lower(tgtText(g.next.x, g.next.to)).replaceAll(' ', '\u00a0')}.`,
    ].filter(Boolean).join(''), body ? { label: 'Clean reps', step: '1' } : { label: 'Max, kg', step: '0.5' });
  });
  return h('section', { class: 'pl-panel' },
    h('h2', {}, 'Goals for your lifts'),
    h('p', { class: 'pl-note' }, `Each is the most you could lift once, worked out from your latest sets, and the next round numbers ahead.${all.some((g) => !g.pace.own) ? ' The days are for a gain of 2% a month, about what trained lifters make; after three weeks of a lift its own pace is used.' : ''}`),
    h('ul', { class: 'pl-goals' }, ...rows));
}

/** What a lift has gained since it was first logged. */
function grown(k: Ctx, g: LiftGoal): string {
  const pts = daily(k, history(k, g.mv)).filter((p) => p.m > 0);
  const by = pts.length > 1 ? +(pts.at(-1)!.m - pts[0].m).toFixed(1) : 0;
  return by && pts[0].t ? `${by > 0 ? '+' : '−'}${fmt(Math.abs(by))} kg since ${nice(pts[0].t)}. ` : '';
}

/** A change with its sign. */
const signed = (n: number, digits = 1): string => {
  const v = +n.toFixed(digits);
  return `${v < 0 ? '−' : v > 0 ? '+' : ''}${fmt(Math.abs(v))}`;
};

/** What is measured on the body: where it stands, how fast it moves, the owner's goal for it and what that takes, or a muscle's next round numbers, and from the second time on its line. */
function bodyGoals(k: Ctx, keys: readonly Measure[]): HTMLElement[] {
  const now = today();
  return MEASURES.filter(([key]) => keys.includes(key)).flatMap(([key, name, unit]) => {
    const all = readings(k, key);
    const last = all.at(-1);
    if (!last) return [];
    const [tape, aim, rate] = [TAPE.includes(key), aims()[key], trend(k, key, now)];
    const by = last[1] - all[0][1];
    const gap = aim ? aim.v - last[1] : 0;
    const there = tape && !!aim && gap <= 0;
    // The day the goal is reached: a muscle's at the pace of its next numbers, the others' at their own.
    const weeks = rate ? gap / rate : 0;
    const eta = !aim || there ? '' : tape ? tapeDay(k, key, now, aim.v) : weeks > 0 && weeks < 150 ? new Date(Date.now() + weeks * 6048e5).toISOString().slice(0, 10) : '';
    const about = eta && `about ${dayWords(eta)} at this pace`;
    const left = aim?.by ? (Date.parse(aim.by) - Date.parse(now)) / 6048e5 : 0;
    const again = new Date(Date.parse(last[0]) + TAPE_DAYS * 864e5).toISOString().slice(0, 10);
    const says = [
      !tape && (rate == null ? 'Three check-ins over two weeks show how fast it moves.' : `${signed(rate, 2)} ${unit} a week over the last four weeks.`),
      tape && all.length > 1 && `${+by.toFixed(1) ? `${signed(by)} ${unit}` : 'No change'} since ${nice(all[0][0])}${rate == null || still(k, key, now) ? '' : `, ${signed(rate * 4.35)} ${unit} a month`}.`,
      tape && still(k, key, now) && leaner(k, now) && (by > -0.3 ? 'It holds while fat comes off, so the muscle stays.' : 'Fat comes off here too: as long as your lifts go up, the muscle stays.'),
      there && 'You are at your goal: set the next one.',
      !there && left > 0 && `Your goal takes ${signed((gap / left) * (tape ? 4.35 : 1), 2)} ${unit} a ${tape ? 'month' : 'week'}.`,
      aim && !there && !eta && rate != null && Math.abs(gap) > 0.4 && 'It is not moving towards your goal yet.',
      aim?.by && eta && `You get there ${about}.`,
      tape && (again > now ? `Take it again about ${dayWords(again).replaceAll(' ', '\u00a0')}.` : 'It is time to take it again.'),
    ].filter(Boolean).join(' ');
    const row = goalRow(key, name, [
      [`${fmt(last[1])} ${unit}`, nice(last[0])],
      ...(aim ? [[`${fmt(aim.v)} ${unit}`, aim.by ? `by ${dayWords(aim.by)}` : about || 'your goal'] as const]
        : tape ? tapeSteps(k, key, now).map((st) => [`${fmt(st.v)} ${unit}`, st.t ? dayWords(st.t) : 'not at this pace'] as const) : []),
    ], says, { label: `Goal, ${unit}`, step: '0.5' });
    if (all.length > 1) row.append(chart(all.map(([t, y]) => ({ x: nice(t), y, tip: nice(t) })), { unit, label: name, least: 2 }));
    return [row];
  });
}

/** A day's check-in to fill in: the date and these measures. What else that day holds stays as it is. */
function checkForm(keys: readonly Measure[]): HTMLElement {
  const dateIn = h('input', { type: 'date', value: today(), max: today(), 'aria-label': 'Date' });
  const boxes = MEASURES.filter(([key]) => keys.includes(key)).map(([key, name, unit]) => ({ key, name, inp: h('input', { type: 'text', inputmode: 'decimal', placeholder: unit, 'aria-label': `${name}, ${unit}` }) }));
  const has = () => docs[`b:${dateIn.value}`] as Check | undefined;
  const fill = () => boxes.forEach(({ key, inp }) => (inp.value = fmt(has()?.[key])));
  dateIn.addEventListener('change', fill);
  fill();
  return h(
    'form',
    {
      class: 'pl-check',
      onsubmit: (e: Event) => {
        e.preventDefault();
        const read = boxes.map(({ key, inp }) => [key, typedNum(inp.value) || null] as const);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIn.value) || read.every(([key, v]) => v == null && !has()?.[key])) return;
        save(`b:${dateIn.value}`, { ...has(), ...Object.fromEntries(read) });
        renderProgress();
        toast('Check-in saved');
      },
    },
    h('label', { class: 'pl-field' }, h('span', {}, 'Date'), dateIn),
    ...boxes.map(({ name, inp }) => h('label', { class: 'pl-field' }, h('span', {}, name), inp)),
    h('button', { type: 'submit', class: 'pl-btn' }, 'Save'),
  );
}

const TAPE_HOW = 'Once a month, in the morning before you train: a muscle you have worked stays swollen for a day or two. Stand relaxed with your arms hanging, breathe out, and lay the tape flat and snug without pressing it in. Always on the same side.';
/** Where the tape goes: the body down to the knees with the tape round it, and what each measure last was. */
function tapeFigure(k: Ctx): SVGSVGElement {
  const fig = bodySvg('front', (m) => MUSCLE_NAMES[m]);
  const nameOf = (key: Measure) => MEASURES.find(([m]) => m === key)![1];
  fig.setAttribute('viewBox', '-170 0 340 360');
  fig.setAttribute('aria-label', `Where the tape goes: ${TAPES.map((t) => `${nameOf(t.key).toLowerCase()} ${t.where}`).join(', ')}`);
  fig.classList.add('pl-tapefig');
  for (const t of TAPES) {
    const [out, near] = t.x < 0 ? [-1, t.from] : [1, t.to];
    const round = `M${t.from} ${t.y}Q${(t.from + t.to) / 2} ${t.y + 5 + (t.to - t.from) / 25} ${t.to} ${t.y}`;
    const last = readings(k, t.key).at(-1)?.[1];
    const text = (dy: number, cls: string, words: string) => s('text', { x: t.x, y: t.at + dy, class: cls, 'text-anchor': out < 0 ? 'end' : 'start' }, words);
    fig.append(
      ...['halo', 'lead'].map((c) => s('path', { class: c, d: `M${near} ${t.y}L${near + (t.at === t.y ? 0 : out * 16)} ${t.at}H${t.x - out * 5}` })),
      ...['edge', 'band', 'marks'].map((c) => s('path', { class: c, d: round })),
      text(last ? -14 : -3, 'name', nameOf(t.key)),
      ...(last ? [text(6, 'value', `${fmt(last)} cm`)] : []),
      text(last ? 21 : 13, 'where', t.where),
    );
  }
  return fig;
}
/** Arm, chest and thigh, once a month: where the tape goes, what it said, and what is ahead. */
function tapePanel(k: Ctx): HTMLElement {
  const theirs = TAPE.some((key) => readings(k, key).length && trend(k, key, today()) == null);
  return h('section', { class: 'pl-panel' },
    h('h2', {}, 'Tape measure'),
    h('p', { class: 'pl-note' }, TAPE_HOW),
    checkForm(TAPE),
    h('ul', { class: 'pl-goals pl-tapes' }, h('li', {}, tapeFigure(k)), ...bodyGoals(k, TAPE)),
    theirs && h('p', { class: 'pl-note', style: 'margin-top:1.2rem' }, 'The days ahead are for a gain of 0.5% a month, a good pace for a trained lifter. After three times over two months your own pace is used.'));
}

/** Which of the record is shown: those that went up, stayed or went down the last time, or all; and whether every one of them. */
const recs = { d: null as number | null, all: false };
/** Every exercise trained: how it has gone, how the last time was against the one before, and what comes next. */
function recordPanel(k: Ctx, days: readonly Ahead[]): HTMLElement {
  const rows = record(k, days);
  const again = rows.filter((r) => r.was);
  const list = h('ul', { class: 'pl-recs' });
  const chips = h('div', { class: 'pl-chips', role: 'group', 'aria-label': 'Which exercises' });
  const draw = (): void => {
    const some = rows.filter((r) => recs.d == null || r.was?.d === recs.d);
    list.replaceChildren(
      ...some.slice(0, recs.all ? undefined : 8).map((r) => recordRow(k, r, days)),
      some.length > 8 ? h('li', { class: 'pl-recs-all' }, h('button', { type: 'button', class: 'pl-btn pl-btn-quiet', onclick: () => { recs.all = !recs.all; draw(); } }, recs.all ? 'Show fewer' : `Show all ${some.length}`)) : '',
    );
    chips.replaceChildren(...([[null, 'All', rows.length], ...([[1, '▲ Up'], [0, '= The same'], [-1, '▼ Down']] as const).map(([d, name]) => [d, name, again.filter((r) => r.was!.d === d).length] as const)] as const)
      .filter(([, , n]) => n).map(([d, name, n]) => h('button', { type: 'button', 'aria-pressed': String(recs.d === d), onclick: () => { recs.d = d; draw(); } }, `${name} ${n}`)));
  };
  draw();
  return h('section', { class: 'pl-panel' },
    h('h2', {}, 'Your record'),
    h('p', { class: 'pl-note' }, `Every exercise you have trained: from its first session to its last, the last against the one before, and what comes next. The number is its estimated max, or its reps or seconds where no weight is counted.${again.length ? ` The last time round, ${tally(again.map((r) => r.was!))}.` : ''}`),
    rows.length ? chips : '', rows.length ? list : h('p', { class: 'pl-empty' }, 'Your record starts with the first set you log.'));
}
function recordRow(k: Ctx, r: Row, days: readonly Ahead[]): HTMLElement {
  const { unit } = metricOf(r.mv, k);
  const [first, last] = [r.pts[0], r.pts.at(-1)!];
  const best = r.pts.reduce((a, p) => (p.m > a.m ? p : a));
  const pct = Math.round((last.m / first.m - 1) * 100);
  const at = r.goal && r.back && days.find((a) => a.c === r.back!.c && a.w === r.goal!.w && a.d === r.back!.d);
  return h('li', {},
    h('button', { type: 'button', class: 'pl-rec-name', title: 'Show it over time', onclick: () => pickLift(r.mv) }, MOVES[r.mv].name),
    h('span', { class: 'pl-rec-was' }, r.was ? h('i', { 'data-d': r.was.d }, r.was.say) : h('small', {}, 'once so far')),
    spark(r.pts.map((p) => p.m)),
    h('span', { class: 'pl-rec-now' }, h('b', {}, `${fmt(last.m)} ${unit}`),
      h('small', {}, pct ? ` from ${fmt(first.m)}, ${pct < 0 ? '−' : '+'}${Math.abs(pct)}%${best.m > last.m ? ` · best ${fmt(best.m)}` : ''}` : ` ${nice(last.t)}`)),
    r.back ? h('span', { class: 'pl-rec-next' },
      h('span', {}, h('b', {}, `Next ${dayWords(r.back.t)}`), tgtText(r.back.x, r.back.to)),
      r.goal && (r.goal.t.kg != null || unit !== 'kg') ? h('span', {}, h('b', {}, `Goal ${at ? dayWords(at.t) : `week ${r.goal.w}`}`), tgtText(r.back.x, r.goal.t)) : '') : '');
}
/** A movement's sessions as a small line, the last of them marked. */
function spark(ms: readonly number[]): SVGSVGElement {
  const [lo, hi] = [Math.min(...ms), Math.max(...ms)];
  const X = (i: number) => (ms.length > 1 ? 4 + (i * 72) / (ms.length - 1) : 40);
  const Y = (v: number) => (hi > lo ? 22 - ((v - lo) / (hi - lo)) * 18 : 13);
  return s('svg', { class: 'pl-spark', viewBox: '0 0 80 26', 'aria-hidden': 'true' },
    s('path', { d: ms.map((v, i) => `${i ? 'L' : 'M'}${X(i).toFixed(1)} ${Y(v).toFixed(1)}`).join('') }), s('circle', { cx: X(ms.length - 1), cy: Y(ms.at(-1)!), r: 3 }));
}

function renderProgress(): void {
  const root = $<HTMLElement>('#v-progress');
  if (!root) return;
  const k = ctx();
  const days = ahead(k, restAfter(), today());
  const known = new Set(history(k).filter((p) => p.m > 0).map((p) => p.x.mv));
  const byName = (a: string, b: string) => MOVES[a].name.localeCompare(MOVES[b].name);
  const done = [...known].sort(byName);
  const todo = [...new Set(trains(ui.c).map((x) => x.mv))].filter((mv) => !known.has(mv)).sort(byName);
  const firstOfDay = dayList(ui.w, ui.d, ui.c)[0]?.mv ?? Object.keys(MOVES)[0];
  if (![...done, ...todo].includes(ui.mv)) ui.mv = known.has(firstOfDay) ? firstOfDay : (done[0] ?? firstOfDay);

  // One lift over time, and where the plan takes it.
  const pick = h(
    'select',
    { 'aria-label': 'Exercise', onchange: (e: Event) => { ui.mv = (e.target as HTMLSelectElement).value; renderProgress(); } },
    ...([['Logged', done], [`Cycle ${ui.c}, not logged yet`, todo]] as const)
      .filter(([, mvs]) => mvs.length)
      .map(([label, mvs]) => h('optgroup', { label }, ...mvs.map((mv) => h('option', { value: mv, selected: mv === ui.mv }, MOVES[mv].name)))),
  );
  const met = metricOf(ui.mv, k);
  const plan = planPts(ui.mv, days);
  const lift = h(
    'section',
    { class: 'pl-panel', id: 'pl-lift-over' },
    h('div', { class: 'pl-row' }, h('div', {}, h('h2', {}, 'One lift over time'), h('p', { class: 'pl-note' }, `${met.how}${plan.length ? ' Dashed: what the plan asks for next.' : ''}`)), pick),
    chart([...liftPts(ui.mv), ...plan], { unit: met.unit, label: met.label, best: true }),
  );

  // Tonnage, week by week.
  const tons = Array.from({ length: WEEKS }, (_, i) => ({ x: `W${i + 1}`, y: tonnage(k, ui.c, i + 1), tip: `Week ${i + 1}, cycle ${ui.c}` }));
  const tonPanel = h('section', { class: 'pl-panel' }, h('h2', {}, `Weight lifted, cycle ${ui.c}`), h('p', { class: 'pl-note' }, 'Weight × reps over every working set of the week. The deloads should dip.'), tons.some((t) => t.y) ? chart(tons, { unit: 'kg', label: 'Weight lifted', bars: true }) : h('p', { class: 'pl-empty' }, 'Nothing logged in this cycle yet.'));

  // The body: what is checked in, and once a month the tape.
  const body = h('section', { class: 'pl-panel' },
    h('h2', {}, 'Check in'),
    h('p', { class: 'pl-note' }, 'Weigh in the morning before eating, two or three times a week. Waist at the navel, once a week. Cardio on the days you do it: a walk on a rest day counts.'),
    checkForm(['bw', 'wa', 'ca']),
    h('ul', { class: 'pl-goals' }, ...bodyGoals(k, ['bw', 'wa'])));

  root.replaceChildren(nextPanel(k, days), coachPanel(k, days) ?? '', taughtPanel(k) ?? '', goalPanel(k, days) ?? '', recordPanel(k, days), lift, goals(k), body, tapePanel(k), musclePanel(k), tonPanel);
}

/** The goals: what shows each of them, what the numbers say together, and what to do about it. */
function goals(k: Ctx): HTMLElement {
  const now = today();
  const bw = bodyweightAt(k, now);
  const [strong, grown] = [liftTrend(k, true), liftTrend(k, false)];
  const [kg, cm] = [trend(k, 'bw', now), trend(k, 'wa', now)];
  const arm = readings(k, 'ar');
  const share = kg != null && bw ? (kg / bw) * 100 : null;
  const tile = (name: string, main: string | null, small: string) => h('div', {}, h('dt', {}, name), h('dd', {}, main ?? '—', h('small', {}, small)));
  const lifts = (t: ReturnType<typeof liftTrend>, what: string) => (t ? `on ${t.lifts} ${what}, cycle ${t.c}${t.v}` : 'shows from week 3 of a version');
  const { head, say } = verdict(share, cm, strong?.pct ?? null);
  const plan = cardioPlan();
  const five = (n: number) => Math.round(n / 5) * 5;
  return h(
    'section',
    { class: 'pl-panel' },
    h('h2', {}, 'Your four goals'),
    h(
      'dl',
      { class: 'pl-figs' },
      tile('Strength', strong && `${signed(strong.pct)}%`, lifts(strong, 'heavy lifts')),
      tile('Muscle', grown && `${signed(grown.pct)}%`, `${lifts(grown, 'other lifts')}${arm.length > 1 ? `. Arm ${signed(arm.at(-1)![1] - arm[0][1])} cm since ${nice(arm[0][0])}` : ''}`),
      tile('Fat loss', kg != null ? `${signed(kg)} kg` : null, share != null ? `a week, ${fmt(Math.abs(+share.toFixed(1)))}% of your weight` : 'needs three weigh-ins over two weeks'),
      tile('Definition', cm != null ? `${signed(cm * 4)} cm` : null, cm != null ? 'at the waist, in four weeks' : 'needs three waist readings over two weeks'),
    ),
    h('p', { class: 'pl-say' }, h('b', {}, `${head}. `), say),
    h('p', { class: 'pl-note' }, [
      `Cardio in the last seven days: ${cardioWeek(k, now)}${plan ? ` of ${plan}` : ''} min.`,
      bw && `Protein at ${fmt(bw)} kg: ${five(bw * 1.6)}–${five(bw * 2.2)} g a day, and up to ${five(bw * 2.4)} while you lose weight.`,
    ].filter(Boolean).join(' ')),
  );
}

/* ------------------------------------------------------- the body ---- */

const groupOf = (m: Muscle) => GROUPS.find((g) => g.muscles.includes(m))!;
const MUSCLES = Object.keys(MUSCLE_NAMES) as Muscle[];
/** Both sides of a drawing of which one is written down. */
const halves = (...kids: SVGElement[]): SVGElement[] => [...kids, s('g', { transform: 'scale(-1 1)' }, ...kids.map((x) => x.cloneNode(true)))];
/** How many bodies have been drawn: a gradient is found by its id, and the page can hold several. */
let bodies = 0;

/**
 * The body from the front or from behind, each muscle a group named by
 * `data-m`. With `count`, which says how many of its sets are done, a muscle
 * is a vessel in the colour of its part of the body, for fillTo to fill, and is
 * named beside it where there is room; without it, one flat colour.
 */
function bodySvg(view: View, says: (m: Muscle) => string, count?: (m: Muscle) => string): SVGSVGElement {
  const { head, side, creases, parts } = bodyMap(view);
  const id = `pl-body-${++bodies}`;
  const lit = `url(#${id})`;
  const here = MUSCLES.filter((m) => parts.some((p) => p.m === m));
  const path = (d: string, cls: string, more: Record<string, string> = {}) => s('path', { d, class: cls, ...more });
  const drawn = (list: Part[], fill?: string) =>
    halves(...list.flatMap((p) => [path(p.d, 'mu', fill ? { fill } : {}), path(p.d, 'lit', { fill: lit }), ...(p.f ? [path(p.f, 'fib')] : [])]));
  const under = () => [...halves(...side.map((d) => path(d, 'bod'))), path(head, 'bod')];
  const vessel = (m: Muscle) => {
    const ys = parts.filter((p) => p.m === m).flatMap((p) => p.y);
    return s('linearGradient', { id: `${id}-${m}`, gradientUnits: 'userSpaceOnUse', x1: 0, x2: 0, y1: Math.max(...ys) + 1.5, y2: Math.min(...ys) - 1.5, 'data-m': m, 'data-a': groupOf(m).area },
      ...['deep', 'hue', 'top', 'top', 'rest', 'rest'].map((c) => s('stop', { class: c, offset: 0 })));
  };
  const tag = ([m, at, x, y]: (typeof TAGS)[View][number]) => {
    const out = view === 'front' ? -1 : 1;
    const bend = Math.max(x + 4, 104 - Math.abs(at - y));
    return s('g', { class: 'tag', 'data-m': m, 'data-a': groupOf(m).area },
      ...['halo', 'lead'].map((c) => path(`M${out * 110} ${at}H${out * bend}L${out * x} ${y}`, c)),
      s('circle', { cx: out * x, cy: y, r: 1.9 }),
      s('text', { x: out * 114, y: at + 3.6, 'text-anchor': out < 0 ? 'end' : 'start' }, MUSCLE_NAMES[m], s('tspan', { dx: 5 }, count!(m))));
  };
  return s('svg', { class: 'pl-body', viewBox: '-100 0 200 464', role: 'img', 'aria-label': `The muscles from ${view === 'front' ? 'the front' : 'behind'}` },
    s('defs', {},
      s('radialGradient', { id, cx: 0.38, cy: 0.3, r: 0.8 }, ...[['#fff', 0.16, 0], ['#fff', 0, 0.45], ['#000', 0.26, 1]].map(([c, o, at]) => s('stop', { 'stop-color': c, 'stop-opacity': o, offset: at }))),
      ...(count ? here.map(vessel) : [])),
    s('g', { class: 'rim' }, ...under()),
    s('g', { class: 'skin' }, ...under(), path(head, 'lit', { fill: lit }), ...halves(path(creases, 'crease'))),
    s('g', {}, ...drawn(parts.filter((p) => !p.m))),
    ...here.map((m) => s('g', { 'data-m': m, 'data-a': groupOf(m).area }, ...(count ? [] : [s('title', {}, says(m))]), ...drawn(parts.filter((p) => p.m === m), count && `url(#${id}-${m})`))),
    ...(count ? TAGS[view].map(tag) : []));
}

/** The muscles a movement works, front and back: the main ones strong, the helpers light. */
function targetMap(mv: string): HTMLElement {
  const m = MOVES[mv];
  const role = (x: Muscle) => (m.p.includes(x) ? 'main' : m.s?.includes(x) ? 'help' : '');
  const says = (x: Muscle) => MUSCLE_NAMES[x] + { main: ': worked', help: ': helps', '': '' }[role(x)];
  const map = h('div', { class: 'pl-map' }, bodySvg('front', says), bodySvg('back', says));
  for (const g of $$<SVGGElement>('g[data-m]', map)) if (role(g.dataset.m as Muscle)) g.classList.add(role(g.dataset.m as Muscle));
  return map;
}

/** How full each muscle is, 0 to 1 or beyond, and each group of them under `g ` and its key. */
type Levels = Record<string, number>;
/** Fills each muscle from the bottom to its level, and each bar. The line a muscle has reached is lighter; with `flash`, one just filled lights up. */
function fillTo(root: Element, v: Levels, flash = false): void {
  for (const g of $$<SVGGradientElement>('linearGradient', root)) {
    const to = Math.min(1, v[g.dataset.m!] ?? 0);
    const top = to + (to > 0 && to < 1 ? 0.016 : 0);
    [0, to, to, top, top, 1].forEach((at, i) => g.children[i].setAttribute('offset', at.toFixed(4)));
  }
  for (const g of $$<SVGGElement>('g[data-m]', root)) {
    const full = v[g.dataset.m!] >= 1;
    g.classList.toggle('flash', full && (g.classList.contains('flash') || (flash && !g.classList.contains('full'))));
    g.classList.toggle('full', full);
  }
  for (const b of $$<HTMLElement>('[data-g]', root)) $<HTMLElement>('.fill', b)!.style.width = `${Math.min(1, v[`g ${b.dataset.g}`] ?? 0) * 100}%`;
}

/** The week the body on the page was last filled for, and how full it was: a redraw moves only what has changed since. */
let filled: { week: string; v: Levels } = { week: '', v: {} };
let fillRun = 0;
/** Takes the body and its bars through these states, `ms` for each, saying which one it is on, and 0 at the end. */
function runFill(root: Element, states: Levels[], ms: number, on: (i: number) => void): void {
  const run = ++fillRun;
  const last = states.length - 1;
  let t0 = 0;
  let step = -1;
  const frame = (now: number) => {
    if (run !== fillRun || !root.isConnected) return;
    t0 ||= now;
    const at = Math.min(last, (now - t0) / ms);
    const i = Math.min(last - 1, Math.floor(at));
    const t = 1 - (1 - (at - i)) ** 3;
    for (const m in states[last]) filled.v[m] = (states[i][m] ?? 0) + ((states[i + 1][m] ?? 0) - (states[i][m] ?? 0)) * t;
    fillTo(root, filled.v, true);
    if (i !== step) on((step = i) + 1);
    if (at < last) requestAnimationFrame(frame);
    else on(0);
  };
  requestAnimationFrame(frame);
}

/**
 * Sets per muscle this week against the plan: the body, whose muscles fill up
 * in the order the week was trained, and beside it the exact numbers, a bar for
 * each group. A muscle, its name or its bar shows which is which.
 */
function musclePanel(k: Ctx): HTMLElement {
  const { c, w } = ui;
  const [done, plan] = [volume(k, c, w), plannedVolume(w, c)];
  const [did, asked] = [volume(k, c, w, musclesOf), plannedVolume(w, c, musclesOf)];
  // How full each muscle, and each group of them, is after each day something was logged on.
  const goal: Levels = { ...Object.fromEntries(MUSCLES.map((m) => [m, asked[m] ?? 0])), ...Object.fromEntries(GROUPS.map((g) => [`g ${g.key}`, plan[g.key]])) };
  const states: Levels[] = [{}];
  const names: string[] = [''];
  const sum: Levels = {};
  for (const d of [1, 2, 3, 4, 5]) {
    const day = volume(k, c, w, (mv) => [...musclesOf(mv), ...groupsOf(mv).map((g) => `g ${g}`)], d);
    if (!MUSCLES.some((m) => day[m])) continue;
    for (const m in goal) sum[m] = (sum[m] ?? 0) + (day[m] ?? 0);
    states.push(Object.fromEntries(Object.keys(goal).map((m) => [m, goal[m] ? sum[m] / goal[m] : 0])));
    names.push(`Day ${d}: ${DAYS[d - 1].name.toLowerCase()}`);
  }
  const all = [1, 2, 3, 4, 5].map((d) => sessionSets(k, c, w, d)).reduce((a, x) => ({ done: a.done + x.done, planned: a.planned + x.planned, extra: a.extra + x.extra }));

  const now = h('p', { class: 'pl-now' });
  const rest = () => now.replaceChildren(h('b', {}, `${all.done} of ${all.planned} sets`), ` done this week${all.extra ? `, and ${all.extra} extra` : ''}. Tap a muscle for its own.`);
  const left = (a: number, b: number) => (b ? `${a} of ${b} sets${a < b ? `, ${b - a} to go` : ', the plan is met'}` : a ? `${a} ${a === 1 ? 'set' : 'sets'}, none planned` : 'none planned this week');
  const figures = h('div', { class: 'pl-map' }, ...(['front', 'back'] as const).map((v) => bodySvg(v, () => '', (m) => (asked[m] ? `${did[m] ?? 0}/${asked[m]}${(did[m] ?? 0) >= asked[m] ? ' ✓' : ''}` : '–'))));
  const bars = h('ul', { class: 'pl-bars' }, ...GROUPS.filter((g) => plan[g.key]).map((g) => {
    const [a, b] = [done[g.key], plan[g.key]];
    return h('li', { 'data-a': g.area }, h('button', { type: 'button', 'data-g': g.key, 'aria-pressed': 'false' },
      h('span', {}, g.name), h('span', { class: 'track' }, h('span', { class: 'fill' })), h('span', { class: 'n' }, a >= b && h('i', { title: 'The plan is met' }, '✓ '), `${a}/${b}`)));
  }));
  const again = states.length > 1 && !reduced.matches && h('button', { type: 'button', class: 'pl-btn pl-btn-quiet', onclick: (e: Event) => { e.stopPropagation(); play(states, 900); } }, 'Play the week');
  const box = h('div', { class: 'pl-vol' }, h('div', { class: 'pl-stage' }, figures, now, again), bars);

  // What is pointed at, or stays picked after a tap: a muscle on the body, or a group on its bar.
  let picked: string | null = null;
  const show = (key: string | null) => {
    const m = MUSCLES.find((x) => x === key?.slice(2) && key[0] === 'm');
    const g = key ? (m ? groupOf(m) : GROUPS.find((x) => x.key === key.slice(2))!) : null;
    const on = m ? [m] : (g?.muscles ?? []);
    now.ariaLive = key ? 'polite' : 'off';
    figures.classList.toggle('picked', !!key);
    for (const el of $$<SVGGElement>('g[data-m]', figures)) el.classList.toggle('on', on.includes(el.dataset.m as Muscle));
    for (const el of $$<HTMLElement>('[data-g]', bars)) el.setAttribute('aria-pressed', String(el.dataset.g === g?.key));
    if (!g) return rest();
    if (m) now.replaceChildren(h('b', {}, MUSCLE_NAMES[m]), ` (${latin(m)}): ${left(did[m] ?? 0, asked[m] ?? 0)}.`);
    else now.replaceChildren(h('b', {}, g.name), `: ${left(done[g.key], plan[g.key])}.${g.muscles.length > 1 ? ` ${g.muscles.filter((x) => asked[x]).map((x) => `${MUSCLE_NAMES[x]} ${did[x] ?? 0}/${asked[x]}`).join(', ')}.` : ''}`);
  };
  const at = (e: Event): string | null => {
    const el = (e.target as Element).closest<HTMLElement | SVGElement>('[data-m], [data-g]');
    return el ? (el.dataset.m ? `m ${el.dataset.m}` : `g ${el.dataset.g}`) : null;
  };
  box.addEventListener('click', (e) => show((picked = at(e) === picked ? null : at(e))));
  box.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') show(at(e) ?? picked); });
  box.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') show(picked); });

  const end = states.at(-1)!;
  const play = (from: Levels[], ms: number) => {
    show((picked = null));
    if (from.length > 1 && !reduced.matches) return runFill(box, from, ms, (i) => (i && from.length > 2 ? now.replaceChildren(h('b', {}, names[i])) : rest()));
    fillRun++;
    fillTo(box, (filled.v = { ...end }));
  };
  const week = `${c}-${w}`;
  if (filled.week === week) {
    const was = { ...filled.v };
    fillTo(box, was);
    play(Object.keys(goal).some((m) => (was[m] ?? 0) !== (end[m] ?? 0)) ? [was, end] : [end], 700);
  } else {
    rest();
    whenSeen(figures, () => { filled = { week, v: {} }; play(states, 900); });
  }
  return h('section', { class: 'pl-panel' },
    h('h2', {}, `Sets per muscle, week ${w}`),
    h('p', { class: 'pl-note' }, `Each muscle fills from the bottom up as its ${phaseOf(w) === 'deload' ? 'halved deload' : 'planned'} sets are logged. Full means the plan is met.`),
    h('div', { class: 'pl-volbox' }, box));
}

/** Once, when this first comes well into view. */
function whenSeen(el: Element, go: () => void): void {
  if (!('IntersectionObserver' in window)) return go();
  const eye = new IntersectionObserver((e) => {
    if (!e.some((x) => x.isIntersecting)) return;
    eye.disconnect();
    go();
  }, { rootMargin: '-30% 0px' });
  eye.observe(el);
}

/* ------------------------------------------------- demonstrations ---- */

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const players = new WeakMap<SVGSVGElement, Player>();
const live = new Map<SVGSVGElement, { p: Player; tm: Timing; t0: number }>();
let raf = 0;
let last = 0;

/**
 * How a movement is shown: its animation from the library on a plate, or its
 * drawings, a start and an end in turn over the length of one rep; in the
 * dialog, its video if the library has one. Where the library had nothing that
 * fit, the figure from figure.ts, and failing that the muscles it works, as
 * where a picture cannot be had for want of a signal. In the dialog that last
 * case is null: the muscle map is there already.
 */
function demoFor(mv: string, big = false): Element | null {
  const m = MOVES[mv];
  const md = m?.media;
  const muscles = () => (big || !m ? null : h('div', { class: 'pl-mapthumb', 'aria-hidden': 'true' }, targetMap(mv)));
  if (big && md?.video) {
    const v = h('video', { src: MEDIA + md.video, poster: md.poster ? MEDIA + md.poster : null, loop: true, playsinline: true, preload: 'auto', class: 'ink' });
    v.muted = true;
    return h('div', { class: 'pl-plate', 'aria-hidden': 'true' }, v);
  }
  if (md?.frames?.length) {
    const tm = timing(m);
    return plateOf(md.frames, tm.down + tm.pause + tm.up + tm.top, big, muscles);
  }
  if (m?.demo) {
    const svg = svgFor(mv);
    if (big) svg.classList.add('pl-fig-big');
    return svg;
  }
  return muscles();
}

/** Pictures on a plate: an animation, or drawings in turn over a rep's seconds. `instead` takes its place where they cannot be had. */
function plateOf(frames: readonly string[], rep = 4, big = false, instead: () => Node | null = () => null): HTMLElement {
  const plate = h(
    'div',
    { class: `pl-plate${frames.length > 1 ? ' pl-flip' : ''}`, style: `--rep:${rep.toFixed(1)}s`, 'data-moves': moving(frames), 'aria-hidden': 'true' },
    // Line drawings and renders are on white: multiplied, the white takes the plate's colour.
    ...frames.map((f) => h('img', {
      src: MEDIA + f, alt: '', loading: big ? null : 'lazy', decoding: 'async', class: /^(rd|oe)-/.test(f) ? null : 'ink',
      onload: (e: Event) => {
        if (moving(frames) && (reduced.matches || (e.currentTarget as HTMLElement).hidden)) freeze(plate, true);
      },
      onerror: () => plate.replaceWith(instead() ?? ''),
    })),
  );
  return plate;
}

/** Whether a picture moves by itself: an animation from the Open Exercises Dataset. */
const moving = (frames?: readonly string[]): boolean => !!frames?.[0].startsWith('oe-');
const animated = (mv: string): boolean => moving(MOVES[mv]?.media?.frames);
/** Holds such a picture at its first frame, or lets it run again. */
function freeze(plate: HTMLElement, on: boolean): void {
  const img = $<HTMLImageElement>('img', plate);
  if (!img) return;
  $('canvas', plate)?.remove();
  img.hidden = on;
  if (!on || !img.naturalWidth) return;
  const width = Math.min(img.naturalWidth, 2 * plate.clientWidth || img.naturalWidth);
  const still = h('canvas', { width, height: Math.round((width * img.naturalHeight) / img.naturalWidth) });
  still.getContext('2d')?.drawImage(img, 0, 0, still.width, still.height);
  plate.append(still);
}

function svgFor(mv: string): SVGSVGElement {
  return s('svg', { class: 'pl-fig', 'data-demo': mv, 'aria-hidden': 'true' });
}
function playerFor(svg: SVGSVGElement): Player | null {
  const demo = MOVES[svg.dataset.demo ?? '']?.demo;
  if (!demo) return null;
  let p = players.get(svg);
  if (!p) {
    p = new Player(svg, demo);
    players.set(svg, p);
  }
  return p;
}
function play(svg: SVGSVGElement): void {
  const p = playerFor(svg);
  if (!p) return;
  if (reduced.matches) return p.still();
  const m = MOVES[svg.dataset.demo!];
  // Offsets, so a page of figures does not move in lockstep.
  live.set(svg, { p, tm: timing(m), t0: performance.now() - Math.random() * 4000 });
  p.draw(0);
  if (!raf) raf = requestAnimationFrame(tick);
}
function tick(now: number): void {
  raf = 0;
  if (document.hidden) return;
  if (now - last > 33) {
    last = now;
    for (const v of live.values()) v.p.draw(phase(v.tm, (now - v.t0) / 1000));
  }
  if (live.size) raf = requestAnimationFrame(tick);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && live.size && !raf) raf = requestAnimationFrame(tick);
});
const seen = 'IntersectionObserver' in window
  ? new IntersectionObserver((entries) => {
      for (const e of entries) {
        const svg = e.target as SVGSVGElement;
        if (e.isIntersecting) play(svg);
        else live.delete(svg);
      }
    }, { rootMargin: '80px' })
  : null;
function detachFigures(root: ParentNode): void {
  for (const svg of $$<SVGSVGElement>('svg[data-demo]', root)) {
    seen?.unobserve(svg);
    live.delete(svg);
  }
}
function attachFigures(root: ParentNode): void {
  for (const svg of $$<SVGSVGElement>('svg[data-demo]', root)) {
    if (seen) seen.observe(svg);
    else play(svg);
  }
}

/* ---- the movement dialog ---- */

let bigPlaying = true;
/** Play or pause what moves in the dialog: the animation, the drawings in turn, or the figure. */
function playBig(on: boolean): void {
  const box = $<HTMLElement>('#pl-move-media');
  if (!box) return;
  const video = $<HTMLVideoElement>('video', box);
  if (video && on) void video.play().catch(() => {});
  else video?.pause();
  $<HTMLElement>('.pl-flip', box)?.toggleAttribute('data-paused', !on);
  const plate = $<HTMLElement>('[data-moves]', box);
  if (plate) freeze(plate, !on);
  const svg = $<SVGSVGElement>('svg[data-demo]', box);
  if (svg && on) play(svg);
  else if (svg) {
    live.delete(svg);
    playerFor(svg)?.still();
  }
}

/** What can be done with an exercise of the owner's own, under its guide. */
function yours(mv: string, from?: Exercise): HTMLElement {
  const say = h('p', { class: 'pl-note', role: 'status' });
  const changed = () => {
    render();
    openMove(mv, from);
  };
  return h(
    'div',
    {},
    h(
      'div',
      { class: 'pl-acts' },
      h('button', { type: 'button', class: 'pl-btn pl-btn-quiet', onclick: () => openOwn({ mv, use: changed }) }, 'Change it'),
      h('button', { type: 'button', class: 'pl-link pl-del', onclick: () => (say.textContent = dropOwn(mv)) }, 'Delete it'),
    ),
    say,
  );
}

/** A movement's guide. `from` is the exercise on the session's card it was opened from, which another can replace. */
function openMove(mv: string, from?: Exercise): void {
  const m = MOVES[mv];
  const dlg = $<HTMLDialogElement>('#pl-move');
  const box = $<HTMLElement>('#pl-move-media');
  if (!m || !dlg || !box) return;
  const set = (id: string, text: string) => {
    const el = $<HTMLElement>(id);
    if (el) el.textContent = text;
  };
  set('#pl-move-h', m.name);
  set('#pl-move-gear', m.gear);
  set('#pl-move-tempo', [tempoOf(mv), restText(restOf({ mv, hi: from?.hi, rest: from?.rest }))].filter(Boolean).join(' · '));

  const part = (title: string, ...kids: Kid[]) => (kids.some(Boolean) ? h('section', {}, h('h3', { class: 'pl-h4' }, title), ...kids) : '');
  const list = (muscles?: readonly Muscle[]) => muscles?.map((x, i) => (i ? MUSCLE_NAMES[x].toLowerCase() : MUSCLE_NAMES[x])).join(', ');
  const table = (cls: string, rows: readonly (readonly [string, string | undefined])[]) =>
    h('dl', { class: cls }, ...rows.flatMap(([a, b]) => (b ? [h('dt', {}, a), h('dd', {}, b)] : [])));
  const alts = swapsFor(mv);
  // In the older program an alternative may be a name with no guide.
  const named = (m.alt ?? []).filter((a) => !alts.some((k) => k === a || MOVES[k].name.toLowerCase() === a.toLowerCase()));
  const uses = round().flatMap((c) => trains(c).filter((x) => x.mv === mv).map((x) => [`${CYCLES.length > 1 ? `Cycle ${cycleName(c)}, ` : ''}${whenIn([x])}`, `${x.s} × ${rng(x)}${x.t ? ` · ${x.t}` : ''}`] as const));
  const pts = liftPts(mv);
  $('#pl-move-guide')?.replaceChildren(
    from && from.mv !== mv && standIns(from).includes(mv)
      ? h('button', { type: 'button', class: 'pl-btn', onclick: (e: Event) => takePlace(from, mv, e.currentTarget as HTMLElement) }, `Do this instead of ${from.name.toLowerCase()}`)
      : '',
    part('Muscles', table('pl-facts', [
      ['Primary', list(m.p) || 'The deep core'], ['Secondary', list(m.s)], ['Emphasis', m.aim], ['What you feel', m.feel], ['Also working', m.also],
    ])),
    m.setup ? part('Set up', h('p', {}, m.setup)) : '',
    m.hold ? part(m.hold.of, h('p', {}, m.hold.use), m.hold.or?.length ? table('pl-facts', m.hold.or) : '') : '',
    m.cues || m.steps ? part('The rep', h('ol', { class: m.cues ? 'pl-rep' : null }, ...(m.cues?.map(([a, b]) => h('li', {}, h('b', {}, a), b)) ?? m.steps!.map((x) => h('li', {}, x))))) : '',
    m.avoid.length ? part('Avoid', h('ul', {}, ...m.avoid.map((x) => h('li', {}, x)))) : '',
    part('Alternatives', ...(alts.length ? swapList(alts, (a) => altCard(a, from)) : []), named.length ? h('p', { class: 'pl-note' }, named.join(' · ')) : ''),
    part('In the program', uses.length ? table('pl-facts', uses) : h('p', { class: 'pl-note' }, isOwn(mv) ? 'On no day of this round yet.' : 'On no day as the program stands: here as an alternative.')),
    part('Your log', pts.length ? chart(pts, { ...metricOf(mv, ctx()), small: true, best: true }) : ''),
    isOwn(mv) ? part('Yours', yours(mv, from)) : '',
  );

  playBig(false);
  const demo = demoFor(mv, true);
  box.replaceChildren(demo ?? '');
  box.hidden = !demo;
  $('#pl-move-map')?.replaceChildren(
    targetMap(mv),
    h('figcaption', { class: 'pl-key' }, h('i', { class: 'main' }), 'Worked', h('i', { class: 'help' }), 'Helps'),
  );
  const credit = $<HTMLElement>('#pl-move-credit');
  if (credit) {
    // The drawings of the open database all colour the muscles the same way.
    credit.textContent = `${m.media?.credit?.includes('Open Exercises') ? 'In the drawing, red is the muscle that works most and orange those that help. ' : ''}${m.media?.credit ?? ''}`;
    credit.hidden = !m.media?.credit;
  }
  // The drawings in turn stand still, side by side, for reduced motion.
  const moves = !!m.media?.video || animated(mv) || (!m.media && !!m.demo) || ((m.media?.frames?.length ?? 0) > 1 && !reduced.matches);
  bigPlaying = moves && !reduced.matches;
  const btn = $<HTMLButtonElement>('#pl-move-play');
  if (btn) {
    btn.hidden = !moves;
    btn.textContent = bigPlaying ? 'Pause' : 'Play';
    btn.setAttribute('aria-pressed', String(!bigPlaying));
  }
  const guide = $<HTMLElement>('#pl-move-guide');
  if (guide) attachFigures(guide);
  if (!dlg.open) dlg.showModal();
  // Opened from an alternative, the dialog is already open: start the new movement at its top.
  for (const el of [dlg, $('.pl-dlg-text', dlg)]) el?.scrollTo(0, 0);
  playBig(bigPlaying);
}
function initDialog(): void {
  const dlg = $<HTMLDialogElement>('#pl-move');
  if (!dlg) return;
  $('#pl-move-close')?.addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) dlg.close();
  });
  // `close` arrives a task later: by then the dialog may be open on another movement.
  dlg.addEventListener('close', () => {
    if (!dlg.open) playBig(false);
  });
  $('#pl-move-play')?.addEventListener('click', (e) => {
    bigPlaying = !bigPlaying;
    const b = e.currentTarget as HTMLButtonElement;
    b.textContent = bigPlaying ? 'Pause' : 'Play';
    b.setAttribute('aria-pressed', String(!bigPlaying));
    playBig(bigPlaying);
  });
}

/* ------------------------------------------------------- library ---- */

/** Where a movement sits in GROUPS: the first group its main muscles fall in, else after them all. */
function groupAt(mv: string): number {
  const i = GROUPS.findIndex((g) => MOVES[mv].p.some((m) => g.muscles.includes(m)));
  return i < 0 ? GROUPS.length : i;
}
const byGroup = (a: string, b: string): number => groupAt(a) - groupAt(b) || MOVES[a].name.localeCompare(MOVES[b].name);
/** Every movement by muscle group, the ones you train and the ones you made before the rest. */
const movesInOrder = (trained: { has(mv: string): boolean }): string[] => {
  const late = (mv: string) => Number(!trained.has(mv) && !isOwn(mv));
  return Object.keys(MOVES).sort((a, b) => late(a) - late(b) || byGroup(a, b));
};

/** The cycle the list below was built for; '' when the program or a day has changed since. */
let libraryOf = '';
/** What it is narrowed to: a muscle group, 'now' for the cycle on screen, or '' for all. */
let libraryGroup = '';

/** Every movement in the program's library, the trained ones first, by the muscle group each works most, with where it is trained. */
function buildLibrary(): void {
  const ul = $<HTMLElement>('#pl-lib');
  if (!ul || libraryOf === String(ui.c)) return;
  libraryOf = String(ui.c);
  const now = new Map<string, Exercise[]>();
  const ever = new Map<string, number[]>();
  const put = (x: Exercise) => now.set(x.mv, [...(now.get(x.mv) ?? []), x]);
  trains(ui.c).forEach(put);
  for (const c of round()) for (const mv of new Set(trains(c).map((x) => x.mv))) ever.set(mv, [...(ever.get(mv) ?? []), c]);
  const at = (mv: string) =>
    now.has(mv) ? `${CYCLES.length > 1 ? `Cycle ${ui.c}: ` : ''}${whenIn(now.get(mv)!)}` : ever.has(mv) ? `Cycle ${ever.get(mv)!.join(', ')}` : isOwn(mv) ? 'Your own' : 'Alternative';

  const lib = movesInOrder(ever);
  const chip = (g: string, name: string) => h('button', { type: 'button', 'aria-pressed': String(g === libraryGroup), 'data-g': g }, name);
  $('#pl-lib-filter')?.replaceChildren(
    chip('', 'All'),
    CYCLES.length > 1 ? chip('now', `Cycle ${ui.c}`) : '',
    ...GROUPS.filter((g) => lib.some((mv) => groupsOf(mv).includes(g.key))).map((g) => chip(g.key, g.name)),
  );
  const menu = $<HTMLSelectElement>('#pl-lib-tool');
  if (menu) {
    const was = menu.value;
    menu.replaceChildren(...toolOptions());
    menu.value = was;
    menu.hidden = !menu.length;
  }
  detachFigures(ul);
  ul.replaceChildren(
    ...lib.map((mv) =>
      h(
        'li',
        { 'data-now': now.has(mv), 'data-move': mv },
        h(
          'button',
          { type: 'button', class: 'pl-mv' },
          demoFor(mv),
          h('span', { class: 'pl-mv-name' }, MOVES[mv].name),
          h('span', { class: 'pl-mv-meta' }, MOVES[mv].p.map((x) => MUSCLE_NAMES[x]).join(', ') || 'Core'),
          h('span', { class: 'pl-mv-where' }, at(mv)),
        ),
      ),
    ),
  );
  attachFigures(ul);
  narrow();
}

const latins: Partial<Record<Muscle, string>> = {};
/** A muscle's names in anatomy, as the drawing has them: the gastrocnemius and the soleus for the calves. */
const latin = (m: Muscle): string => (latins[m] ??= [...new Set([...bodyMap('front').parts, ...bodyMap('back').parts].filter((p) => p.m === m).map((p) => p.n.split(',')[0].toLowerCase()))].join(', '));

/** A text as a search reads it: a hyphen may be typed as a space, as it is, or left out. */
const spelt = (...text: (string | undefined)[]): string => [' ', '-', ''].map((x) => ` ${text.join(' ').toLowerCase().replaceAll('-', x)}`).join('');

/**
 * Shows the movements of a list that are of a group, done with one kind of
 * equipment, and whose name, equipment, grip or muscles hold every word
 * searched for, those whose name says it first, and says how many they are.
 * The muscles by their Latin names too, but who looks for biceps does not
 * want the biceps femoris.
 */
function narrowed(list: Element, group: string, search: string, tool: string): string {
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  let n = 0;
  for (const li of $$<HTMLElement>(':scope > li', list)) {
    const mv = li.dataset.move!;
    const m = MOVES[mv];
    const text = spelt(m.name, ...(m.was ?? []), m.gear, m.hold?.use, TOOLS.find(([t]) => t === m.tool)?.[1], ...[...m.p, ...(m.s ?? [])].flatMap((x) => [MUSCLE_NAMES[x], x === 'hamstrings' ? '' : latin(x)]));
    const name = spelt(m.name);
    const inGroup = !group || (group === 'now' ? 'now' in li.dataset : groupsOf(mv).includes(group));
    li.hidden = !inGroup || (!!tool && m.tool !== tool) || !words.every((w) => text.includes(w));
    li.style.order = words.every((w) => name.includes(` ${w}`)) ? '' : '1';
    if (!li.hidden) n++;
  }
  return n === 1 ? '1 exercise' : `${n || 'No'} exercises`;
}
function narrow(): void {
  const [ul, say] = [$('#pl-lib'), $('#pl-lib-n')];
  if (ul && say) say.textContent = narrowed(ul, libraryGroup, $<HTMLInputElement>('#pl-lib-q')?.value ?? '', $<HTMLSelectElement>('#pl-lib-tool')?.value ?? '');
}

function initLibrary(): void {
  $('#pl-lib')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest('.pl-mv')?.closest<HTMLElement>('[data-move]');
    if (b) openMove(b.dataset.move!);
  });
  $('#pl-lib-filter')?.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('button[data-g]');
    if (!b) return;
    libraryGroup = b.dataset.g!;
    for (const x of $$<HTMLButtonElement>('#pl-lib-filter button')) x.setAttribute('aria-pressed', String(x === b));
    narrow();
  });
  const [q, tool] = [$<HTMLInputElement>('#pl-lib-q'), $<HTMLSelectElement>('#pl-lib-tool')];
  q?.addEventListener('input', narrow);
  tool?.addEventListener('change', narrow);
  q?.closest('p')?.append(ownButton(() => openOwn({
    name: q.value, tool: tool?.value, p: GROUPS.find((g) => g.key === libraryGroup)?.muscles[0],
    use: (mv) => {
      render();
      openMove(mv);
    },
  })));
}

/* -------------------------------------------------------- numbers ---- */

/** The rows of "Your numbers", one per lift the program starts from. */
function buildLifts(): void {
  $('#pl-lift-rows')?.replaceChildren(
    ...LIFTS.map((l) =>
      h(
        'div',
        { class: 'pl-lift' },
        h('label', { for: `lift-${l.key}` }, l.name, l.per ? h('small', {}, ` · ${l.per}`) : null),
        h('input', { id: `lift-${l.key}`, name: `${l.key}.e`, type: 'number', inputmode: 'decimal', step: '0.5', min: '0', max: '1000', placeholder: 'max, kg' }),
        h('input', { name: `${l.key}.note`, type: 'text', maxlength: '80', 'aria-label': `${l.name}: where the number came from`, placeholder: 'from, e.g. 100 kg × 5' }),
        h('small', { 'data-log': l.key, hidden: true }),
      ),
    ),
  );
  fillLifts();
}

function fillLifts(): void {
  const form = $<HTMLFormElement>('#pl-lifts');
  if (!form || form.contains(document.activeElement)) return;
  const lifts = ctx().lifts;
  for (const l of LIFTS) {
    const e = form.elements.namedItem(`${l.key}.e`) as HTMLInputElement | null;
    const n = form.elements.namedItem(`${l.key}.note`) as HTMLInputElement | null;
    if (e) e.value = lifts[l.key]?.e != null ? fmt(lifts[l.key]!.e) : '';
    if (n) n.value = lifts[l.key]?.note ?? '';
    const log = $<HTMLElement>(`[data-log="${l.key}"]`, form);
    const mv = Object.keys(MOVES).find((y) => MOVES[y].base?.lift === l.key && MOVES[y].base?.ratio === 1);
    const now = mv ? strength(ctx(), mv) : null;
    if (log) {
      log.hidden = !now;
      if (now) log.textContent = `Your log says ${fmt(Math.round(now.e * 2) / 2)} kg, from your ${lower(now.by.x.name)}${now.by.t ? ` on ${nice(now.by.t)}` : ''}, so that is used.`;
    }
  }
}
function initLifts(): void {
  const form = $<HTMLFormElement>('#pl-lifts');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const out: Record<string, { e: number | null; note?: string }> = {};
    for (const l of LIFTS) {
      const ev = parseFloat(((form.elements.namedItem(`${l.key}.e`) as HTMLInputElement).value || '').replace(',', '.'));
      const note = (form.elements.namedItem(`${l.key}.note`) as HTMLInputElement).value.trim();
      out[l.key] = { e: Number.isFinite(ev) && ev > 0 ? ev : null, ...(note ? { note } : {}) };
    }
    save('lifts', out);
    toast('Numbers saved: the intro weeks follow them');
  });
  const kg = $<HTMLInputElement>('#pl-calc-kg');
  const r = $<HTMLInputElement>('#pl-calc-r');
  const out = $<HTMLOutputElement>('#pl-calc-out');
  const calc = () => {
    const a = parseFloat(kg?.value ?? '');
    const b = parseInt(r?.value ?? '', 10);
    if (out) out.textContent = a > 0 && b > 0 ? `${fmt(Math.round(e1rm(a, b) * 10) / 10)} kg` : '—';
  };
  kg?.addEventListener('input', calc);
  r?.addEventListener('input', calc);
}

/* --------------------------------------------------------- offline ---- */

/**
 * Keeps this page and every file it loaded, for the service worker to answer
 * with when there is no signal. Only the empty frame is in it: the program and
 * the log are on the device already (saveCache). A file of an older version goes.
 */
async function keepCopy(): Promise<void> {
  const page = '/artifacts/private/arete';
  try {
    await navigator.serviceWorker.register(`${page}-sw.js`, { scope: page });
    const files = performance.getEntriesByType('resource')
      .map((r) => new URL(r.name))
      .filter((u) => u.origin === location.origin && u.pathname.startsWith('/_astro/'))
      .map((u) => u.pathname);
    const wanted = new Set([page, ...files]);
    const copy = await caches.open('arete-page');
    await copy.addAll([...wanted]);
    for (const r of await copy.keys()) if (!wanted.has(new URL(r.url).pathname)) await copy.delete(r);
  } catch {
    /* no signal, signed out, or blocked: the last copy stays as it was */
  }
}

/**
 * Signs out, and takes the log and the page's copy off this device. Never with
 * a change still to send, which would be the only copy of it, nor with the log
 * still on its way here, which would be written back.
 */
async function forget(): Promise<void> {
  await flush();
  const no = dirty.size
    ? 'some of your log is only on this device so far. Let it save, then try again.'
    : !navigator.onLine || (mode !== 'live' && mode !== 'expired') ? 'signing out needs a connection.' : '';
  const say = $<HTMLElement>('#pl-forget-say');
  if (no && say) say.textContent = `Not done: ${no}`;
  if (no) return;
  $('#pl')?.remove(); // an app on a Home Screen can keep this page open behind the next
  for (const key of [CACHE, PROGRAM, UI_KEY, REST_KEY, VIEW, NOTES, 'codex-owner']) localStorage.removeItem(key);
  try {
    await Promise.all(['arete-page', 'arete-pictures'].map((name) => caches.delete(name)));
    await (await navigator.serviceWorker.getRegistration('/artifacts/private/arete'))?.unregister();
  } finally {
    location.assign('/cdn-cgi/access/logout');
  }
}

/* ----------------------------------------------------------- start ---- */

function start(): void {
  const old = loadCache();
  const kept = keptProgram();
  applyProgram(kept ?? old, !!kept);
  follow = !loadUI();
  if (follow) Object.assign(ui, openAt(ctx(), today()));
  setMode('loading');
  $('#pl-cycle')?.addEventListener('change', (e) => go(+(e.target as HTMLSelectElement).value, ui.w, ui.d));
  addEventListener('hashchange', () => showView(location.hash.slice(1)));
  initTimer();
  initDialog();
  initLibrary();
  initLifts();
  $('#pl-forget')?.addEventListener('click', () => void forget());
  $('#v-session')?.addEventListener('focusin', foldDone);
  for (const by of ['pointerdown', 'wheel']) addEventListener(by, () => (follow = false), { once: true, capture: true });
  showView(location.hash.slice(1) || 'session');
  toSet();
  void pull();
  // Once the page has everything it needs, its late fonts too. Not in `astro dev`, whose files change.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) addEventListener('load', () => setTimeout(() => void keepCopy(), 2000));
}

start();
