/* Cosmo — the small server behind cosmolee.work.
   Pages and the pictures in /images are served as they are. Handled here:
   · /api/guestbook — messages, kept in a Cloudflare D1 database (binding "DB"); approve them at /guestbook.html#admin
   · /admin — your own editor. Pictures you upload there and the texts you change are kept in
     Cloudflare R2 (binding "MEDIA", bucket "cosmo-media") — or in Workers KV (binding "KV") if you use that instead —
     so a change shows on the site at once, with no new deploy.
   · /content/*.json — the newest version saved from /admin; until the first save, the files in GitHub.
   · /media/* — pictures uploaded from /admin.
   Everything behind /admin needs the secret ADMIN_TOKEN you set in Cloudflare (Settings → Variables and Secrets). */

const MAX = { name: 60, place: 60, text: 1200 };
const PER_HOUR = 5; // messages one visitor may send in an hour

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/orbit-letter') return orbitReader(request,env);
    // pictures may only be shown on this site: another website embedding them gets a refusal
    if ((url.pathname.startsWith('/images/') || url.pathname.startsWith('/media/')) && !fromHere(request, url)) {
      return new Response('Images on this site are © Li Yihong.', { status: 403, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
    try {
      if (url.pathname.startsWith('/media/')) return await media(request, env, url);
      if (/^\/content\/(site|projects|postcards)\.json$/.test(url.pathname)) return await content(request, env, url);
      if (url.pathname.startsWith('/api/admin/')) return await adminApi(request, env, url);
    } catch (err) {
      return json({ error: 'server', detail: String(err && err.message || err).slice(0, 200) }, 500);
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

/* ---------------- storage for /admin: R2 if it is bound, otherwise KV ---------------- */
function store(env) {
  if (env.MEDIA) return {
    kind: 'r2',
    async get(key) { const o = await env.MEDIA.get(key); return o ? { body: o.body, type: (o.httpMetadata && o.httpMetadata.contentType) || '' } : null; },
    put(key, value, type) { return env.MEDIA.put(key, value, { httpMetadata: { contentType: type } }); },
    async keep(key, value, type) { return env.MEDIA.put(key, value, { httpMetadata: { contentType: type } }); },
    async list(prefix) { const r = await env.MEDIA.list({ prefix, limit: 1000 }); return r.objects.map((o) => o.key); }
  };
  if (env.KV) return {
    kind: 'kv',
    async get(key) {
      const r = await env.KV.getWithMetadata(key, { type: 'stream' });
      return r && r.value ? { body: r.value, type: (r.metadata && r.metadata.type) || '' } : null;
    },
    put(key, value, type) { return env.KV.put(key, value, { metadata: { type } }); },
    keep(key, value, type) { return env.KV.put(key, value, { metadata: { type }, expirationTtl: 60 * 60 * 24 * 120 }); },
    async list(prefix) { const r = await env.KV.list({ prefix, limit: 1000 }); return r.keys.map((k) => k.name); }
  };
  return null;
}

// /content/site.json etc.: what /admin saved last; before the first save, the file in the repository
async function content(request, env, url) {
  const st = store(env);
  if (st && request.method === 'GET') {
    const name = url.pathname.slice(1);
    const got = await st.get(name);
    if (got) return new Response(got.body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-cache' } });
  }
  return env.ASSETS.fetch(request);
}

// pictures uploaded from /admin; they never change once uploaded, so browsers may keep them
async function media(request, env, url) {
  const st = store(env);
  if (!st) return new Response('Not found', { status: 404 });
  const cache = caches.default;
  const key = new Request(url.origin + url.pathname);
  let res = await cache.match(key);
  if (res) return res;
  const got = await st.get(decodeURIComponent(url.pathname.slice(1)));
  if (!got) return new Response('Not found', { status: 404 });
  res = new Response(got.body, { headers: { 'Content-Type': got.type || 'application/octet-stream', 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff' } });
  await cache.put(key, res.clone());
  return res;
}

const NAMES = ['site', 'projects', 'postcards'];
const TYPES = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/avif': 'avif' };
async function adminApi(request, env, url) {
  if (!(await isAdmin(request, env))) return json({ error: 'not allowed' }, 401);
  const st = store(env);
  const path = url.pathname.replace(/^\/api\/admin\//, '');
  if (path === 'ping') return json({ ok: true, storage: st ? st.kind : null });
  if (!st) return json({ error: 'no storage — bind an R2 bucket as MEDIA (or a KV namespace as KV) in wrangler.jsonc' }, 503);

  // save one of the three content files (and keep a dated copy, in case you want an old version back)
  const m = /^content\/([a-z]+)$/.exec(path);
  if (m && NAMES.includes(m[1])) {
    if (request.method !== 'PUT') return json({ error: 'method' }, 405);
    const text = await request.text();
    if (text.length > 2_000_000) return json({ error: 'too big' }, 413);
    let data;
    try { data = JSON.parse(text); } catch (e) { return json({ error: 'not json' }, 400); }
    if (!data || typeof data !== 'object') return json({ error: 'not json' }, 400);
    const body = JSON.stringify(data, null, 2);
    await st.put('content/' + m[1] + '.json', body, 'application/json');
    await st.keep('history/' + m[1] + '/' + new Date().toISOString().replace(/[:.]/g, '-') + '.json', body, 'application/json');
    return json({ ok: true, saved: Date.now() });
  }
  // the dated copies of a content file: GET history/site → list, GET history/site/<file> → that copy
  const h = /^history\/([a-z]+)(?:\/([\w.-]+))?$/.exec(path);
  if (h && NAMES.includes(h[1]) && request.method === 'GET') {
    if (!h[2]) return json({ versions: (await st.list('history/' + h[1] + '/')).map((k) => k.split('/').pop()).sort().reverse().slice(0, 60) });
    const got = await st.get('history/' + h[1] + '/' + h[2]);
    return got ? new Response(got.body, { headers: { 'Content-Type': 'application/json; charset=utf-8' } }) : json({ error: 'not found' }, 404);
  }
  // one picture, already made smaller by the browser
  if (path === 'upload') {
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    const type = (request.headers.get('Content-Type') || '').split(';')[0].trim();
    if (!TYPES[type]) return json({ error: 'only pictures (webp, jpg, png, gif, avif)' }, 415);
    const buf = await request.arrayBuffer();
    if (!buf.byteLength) return json({ error: 'empty' }, 400);
    if (buf.byteLength > 24 * 1024 * 1024) return json({ error: 'too big (max 24 MB)' }, 413);
    const base = (url.searchParams.get('name') || 'image').replace(/\.[^.]*$/, '').normalize('NFKD')
      .replace(/[^\w-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40).toLowerCase() || 'image';
    const d = new Date(), rand = [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('');
    const key = 'media/' + d.getUTCFullYear() + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + rand + '-' + base + '.' + TYPES[type];
    await st.put(key, buf, type);
    return json({ ok: true, url: '/' + key, bytes: buf.byteLength });
  }
  return json({ error: 'unknown' }, 404);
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

async function orbitReader(request, env) {
  const send = (body,status=200) => new Response(body,{status,headers:{'Content-Type':'text/plain;charset=UTF-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
  if (!env.KV) return send('',503);
  if (request.method !== 'POST') return send('',405);
  if (request.headers.get('Origin') && request.headers.get('Origin') !== new URL(request.url).origin) return send('',403);
  const expected='2729fe200144701552cd9a964b709ac4419bad2e675b8533d6fa966e36a867b9';
  const key='private:orbit:'+expected;
  try {
    const len=Number(request.headers.get('Content-Length'));
    if (!len || len>4096) return send('',413);
    const body=await request.text();
    if (len>128) {
      // Only the one precommitted, randomly salted ciphertext package is accepted.
      if (await hash(body)!==expected) return send('',403);
      const {verifier,data}=JSON.parse(body);
      if (!await env.KV.get(key)) await env.KV.put(key,JSON.stringify({verifier,data}));
      return send('ready');
    }
    if(!/^[a-f0-9]{64}$/.test(body)) return send('',400);
    const saved=await env.KV.get(key,'json');
    if (!saved) return send('',503);
    if(await hash(body)!==saved.verifier) return send('',403);
    return send(saved.data);
  } catch {return send('',503)}
}
