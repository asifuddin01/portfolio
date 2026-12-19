/**
 * Opens the training log with no signal.
 *
 * The page keeps a copy of itself and of every file it loaded (keepCopy in
 * src/scripts/arete.ts). This answers with that copy when the network does
 * not, or is slower than a few seconds, as in a gym's basement. With a
 * connection every visit still goes to the server, through Cloudflare Access:
 * a sign-in it asks for is passed on as it is. The copy is the empty frame;
 * the log is kept by the page, on the devices the owner has signed in on.
 *
 * It keeps the exercise pictures as they are shown. The browser holds them for
 * a week, and a training day comes round in just that.
 */
const PAGE = '/artifacts/private/arete';
const PICTURES = '/artifacts/private/api/arete/media/';
/** How long a visit waits for the network before it opens the copy. */
const WAIT = 4000;

addEventListener('install', () => skipWaiting());
addEventListener('activate', (e) => e.waitUntil(clients.claim()));
addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.mode === 'navigate') e.respondWith(visit(e.request));
  else if (url.origin !== location.origin) return;
  // A file under /_astro/ is named by its contents, so a copy is never out of date.
  else if (url.pathname.startsWith('/_astro/')) e.respondWith(caches.match(url.pathname).then((copy) => copy ?? fetch(e.request)));
  else if (e.request.destination === 'image' && url.pathname.startsWith(PICTURES)) e.respondWith(picture(e));
});

async function visit(request) {
  const copy = await caches.match(PAGE);
  const live = fetch(request);
  if (!copy) return live;
  return Promise.race([live.catch(() => copy), new Promise((done) => setTimeout(done, WAIT, copy))]);
}

/** The copy at once, where there is one, and a newer one fetched behind it for the next time. */
async function picture(e) {
  const kept = await caches.open('arete-pictures');
  const copy = await kept.match(e.request);
  const live = fetch(e.request).then((res) => {
    if (res.ok) e.waitUntil(kept.put(e.request, res.clone()));
    return res;
  });
  if (!copy) return live;
  e.waitUntil(live.catch(() => {}));
  return copy;
}
