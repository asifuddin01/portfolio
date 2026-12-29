/**
 * The training log's coach: a small language model that says in words what
 * the page has worked out.
 *
 * POST /artifacts/private/api/arete/coach  { system, user, n }
 *   → { text, model }
 *
 * Reached only through the archive's gate, so it is always the owner who asks.
 * That is why the page may send the instructions along with the facts, which
 * the public tutor (tutor.js) never lets it do. `n` picks one of the models
 * below, so that the page can ask another where one is gone or fails, or gave
 * a number that is not in the log (src/lib/arete/coach.ts).
 *
 * Workers AI runs in the account the log is kept in. Nothing is stored here,
 * and an error is logged without what was asked.
 */
const MODELS = ['@cf/google/gemma-4-26b-a4b-it', '@cf/zai-org/glm-4.7-flash', '@cf/ibm-granite/granite-4.0-h-micro'];
/** The whole log in short is a third of it. */
const MAX_CHARS = 40_000;

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });

export async function coach(request, env) {
  if (request.method !== 'POST') return json({ error: 'method', message: 'POST only.' }, 405);
  const origin = request.headers.get('Origin');
  if (origin && origin !== new URL(request.url).origin) return json({ error: 'cross-origin', message: 'The coach answers this site only.' }, 403);
  if (!env.AI) return json({ error: 'unavailable', message: 'The coach is not switched on for this deployment.' }, 503);

  const { system, user, n = 0 } = (await request.json().catch(() => null)) ?? {};
  if (![system, user].every((s) => typeof s === 'string' && s.trim()) || !Number.isInteger(n) || !MODELS[n]) {
    return json({ error: 'bad-request', message: 'Send { system, user } and which model, from 0.' }, 400);
  }
  if (system.length + user.length > MAX_CHARS) return json({ error: 'too-long', message: 'That is more than the coach reads at once.' }, 413);

  try {
    const out = await env.AI.run(MODELS[n], {
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      max_tokens: 3000, // some think first, and that counts
      temperature: 0.2,
    });
    // One family answers in `response`, the others as OpenAI does; and one leaves its thoughts in the answer.
    const text = String(out?.choices?.[0]?.message?.content ?? out?.response ?? '').replace(/^[\s\S]*<\/think>/, '').trim();
    if (!text) throw new Error('no answer');
    return json({ text, model: MODELS[n].split('/').at(-1) });
  } catch (err) {
    // Most often the account's free allowance for the day is spent, or a model was taken out of service.
    console.error('coach:', MODELS[n], err?.message);
    return json({ error: 'model', message: 'The coach could not answer just now.' }, 503);
  }
}
