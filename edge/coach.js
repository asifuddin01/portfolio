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
/** The words are all that is asked for: a model that thinks first takes a minute over them, and can spend its whole answer on it. */
const still = { chat_template_kwargs: { enable_thinking: false } };
const MODELS = [
  ['@cf/google/gemma-4-26b-a4b-it', still],
  ['@cf/zai-org/glm-4.7-flash', still],
  ['@cf/mistralai/mistral-small-3.1-24b-instruct'],
  ['@cf/openai/gpt-oss-20b', { reasoning_effort: 'low' }],
  ['@cf/deepseek-ai/deepseek-v4.1-flash-1214', { reasoning_effort: 'none' }],
  ['@cf/meta/llama-3.3-70b-instruct-fp8-fast'],
];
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

  const [model, own] = MODELS[n];
  try {
    const out = await env.AI.run(model, {
      messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      max_tokens: 1500,
      temperature: 0.2,
      ...own,
    });
    // One family answers in `response`, the others as OpenAI does; and one leaves its thoughts in the answer.
    const text = String(out?.choices?.[0]?.message?.content ?? out?.response ?? '').replace(/^[\s\S]*<\/think>/, '').trim();
    if (!text) throw new Error(`no answer (${out?.choices?.[0]?.finish_reason ?? 'empty'})`);
    return json({ text, model: model.split('/').at(-1) });
  } catch (err) {
    // Most often the account's free allowance for the day is spent, or a model was taken out of service.
    console.error('coach:', model, err?.message);
    return json({ error: 'model', message: 'The coach could not answer just now.', why: String(err?.message ?? err) }, 503);
  }
}
