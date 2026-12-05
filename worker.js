/* Cosmo — the small server behind cosmolee.work.
   Every page and picture is served as it is; only /api/guestbook is handled here.
   Messages live in a Cloudflare D1 database (binding "DB").
   New messages are hidden until you approve them at /guestbook.html#admin
   with the secret ADMIN_TOKEN you set in Cloudflare (Settings → Variables and Secrets). */

const MAX = { name: 60, place: 60, text: 1200 };
const PER_HOUR = 5; // messages one visitor may send in an hour

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // pictures may only be shown on this site: another website embedding them gets a refusal
    if (url.pathname.startsWith('/images/') && !fromHere(request, url)) {
      return new Response('Images on this site are © Li Yihong.', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    if (url.pathname === '/api/guestbook' || url.pathname === '/api/guestbook/admin') {
      try {
        return await guestbook(request, env, url);
      } catch (err) {
        return json({ error: 'server' }, 500);
      }
    }
    return env.ASSETS.fetch(request);
  }
};

// no Referer (opened directly, or a privacy-minded browser) is allowed; a Referer from another site is not
function fromHere(request, url) {
  const ref = request.headers.get('Referer');
  if (!ref) return true;
  let host;
  try { host = new URL(ref).hostname; } catch (e) { return true; }
  return host === url.hostname || host === 'cosmolee.work' || host.endsWith('.cosmolee.work') ||
    host.endsWith('.workers.dev') || host === 'localhost' || host === '127.0.0.1';
}

let ready = false;
async function setup(env) {
  if (ready) return;
  await env.DB.prepare(
    `CREATE TABLE IF NOT EXISTS messages (
       id INTEGER PRIMARY KEY AUTOINCREMENT,
       name TEXT, place TEXT, text TEXT NOT NULL,
       lang TEXT, created INTEGER NOT NULL,
       approved INTEGER NOT NULL DEFAULT 0,
       who TEXT)`
  ).run();
  ready = true;
}

async function guestbook(request, env, url) {
  if (!env.DB) return json({ error: 'no database' }, 503);
  await setup(env);
  const admin = url.pathname.endsWith('/admin');

  if (admin) {
    if (!(await isAdmin(request, env))) return json({ error: 'not allowed' }, 401);
    if (request.method === 'GET') {
      const { results } = await env.DB.prepare(
        'SELECT id, name, place, text, lang, created, approved FROM messages ORDER BY created DESC LIMIT 500'
      ).all();
      return json({ messages: results });
    }
    if (request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const id = parseInt(body.id, 10);
      if (!id) return json({ error: 'no id' }, 400);
      if (body.action === 'approve') await env.DB.prepare('UPDATE messages SET approved = 1 WHERE id = ?').bind(id).run();
      else if (body.action === 'hide') await env.DB.prepare('UPDATE messages SET approved = 0 WHERE id = ?').bind(id).run();
      else if (body.action === 'delete') await env.DB.prepare('DELETE FROM messages WHERE id = ?').bind(id).run();
      else return json({ error: 'unknown action' }, 400);
      return json({ ok: true });
    }
    return json({ error: 'method' }, 405);
  }

  if (request.method === 'GET') {
    const { results } = await env.DB.prepare(
      'SELECT id, name, place, text, created FROM messages WHERE approved = 1 ORDER BY created DESC LIMIT 300'
    ).all();
    return json({ messages: results }, 200, { 'Cache-Control': 'no-store' });
  }

  if (request.method === 'POST') {
    const body = await request.json().catch(() => null);
    if (!body) return json({ error: 'bad request' }, 400);
    if (body.website) return json({ ok: true }); // a field only robots fill in
    const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').trim().slice(0, n);
    const text = clean(body.text, MAX.text);
    if (!text) return json({ error: 'empty' }, 400);
    const name = clean(body.name, MAX.name);
    const place = clean(body.place, MAX.place);
    const lang = ['en', 'ru', 'zh'].includes(body.lang) ? body.lang : 'en';

    const ip = request.headers.get('CF-Connecting-IP') || '';
    const who = await hash(ip + '|' + (env.ADMIN_TOKEN || 'cosmo'));
    const since = Date.now() - 3600 * 1000;
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM messages WHERE who = ? AND created > ?').bind(who, since).first();
    if (row && row.n >= PER_HOUR) return json({ error: 'too many' }, 429);

    await env.DB.prepare('INSERT INTO messages (name, place, text, lang, created, approved, who) VALUES (?, ?, ?, ?, ?, 0, ?)')
      .bind(name, place, text, lang, Date.now(), who).run();
    return json({ ok: true });
  }
  return json({ error: 'method' }, 405);
}

async function isAdmin(request, env) {
  const want = env.ADMIN_TOKEN || '';
  const got = (request.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  if (!want || !got) return false;
  const [a, b] = await Promise.all([hash(want), hash(got)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hash(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
  });
}
