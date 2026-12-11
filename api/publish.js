// POST /api/publish
// Menerima snippet dari frontend -> validasi -> commit file JSON ke GitHub.
// Push ke GitHub otomatis memicu redeploy di Vercel.
// Wajib login (Google/GitHub) -> lihat api/auth.js

const { getSession } = require('./_lib/session');
const { handleFor, isAdmin } = require('./_lib/handle');
const { isNsfwTag } = require('./_lib/nsfw');

const LANGS = {
  JavaScript: ['javascript', '.js'],
  Python: ['python', '.py'],
  TypeScript: ['typescript', '.ts'],
  CSS: ['css', '.css'],
  HTML: ['html', '.html'],
  Other: ['other', '.txt'],
};

const LIMITS = {
  title: 100,
  desc: 500,
  tags: 8,
  tag: 30,
  code: 200 * 1024, // 200 KB (single file)
  files: 60,
  fileSize: 200 * 1024, // per file
  total: 500 * 1024, // total project
  path: 200,
};

// Rate limit sederhana (best effort, per instance serverless).
// Untuk proteksi serius, aktifkan Vercel Firewall / rate limiting.
const hits = new Map();
function limited(ip, max = 10) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const arr = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  if (arr.length >= max) {
    hits.set(ip, arr);
    return true;
  }
  arr.push(now);
  hits.set(ip, arr);
  return false;
}

const clean = (s) => String(s).replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
const fmtSize = (bytes) => (bytes / 1024).toFixed(1) + ' KB';

function cleanPath(p) {
  if (typeof p !== 'string') return null;
  p = p.trim().replace(/^\/+/, '');
  if (!p || p.length > LIMITS.path || p.includes('\\')) return null;
  if (p.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')) return null;
  return p;
}

function validate(body) {
  if (!body || typeof body !== 'object') return { error: 'Invalid body' };
  if (body.website) return { error: 'Rejected' }; // honeypot

  const t = typeof body.t === 'string' ? clean(body.t) : '';
  if (!t || t.length > LIMITS.title) return { error: 'Title is required (max ' + LIMITS.title + ' chars)' };

  const l = body.l;
  if (typeof l !== 'string' || !Object.prototype.hasOwnProperty.call(LANGS, l)) return { error: 'Invalid language' };

  let tg = Array.isArray(body.tg) ? body.tg : [];
  tg = tg
    .filter((x) => typeof x === 'string')
    .map((x) => clean(x).replace(/^#/, '').slice(0, LIMITS.tag))
    .filter(Boolean)
    .slice(0, LIMITS.tags);

  const desc = typeof body.desc === 'string' ? clean(body.desc).slice(0, LIMITS.desc) : '';

  // NSFW: dicentang eksplisit ATAU diberi tag "nsfw". Selalu sinkron: kalau salah satu, keduanya.
  const nsfw = body.nsfw === true || tg.some(isNsfwTag);
  if (nsfw && !tg.some(isNsfwTag)) tg = tg.length >= LIMITS.tags ? tg.slice(0, LIMITS.tags - 1).concat('NSFW') : tg.concat('NSFW');

  const out = { t, l, tg, desc, nsfw };
  if (/^\d{1,16}$/.test(String(body.fk || ''))) out.fk = Number(body.fk);

  if (Array.isArray(body.files)) {
    if (!body.files.length || body.files.length > LIMITS.files) return { error: 'Project must have 1-' + LIMITS.files + ' files' };
    const seen = new Set();
    let total = 0;
    const files = [];
    for (const f of body.files) {
      const p = cleanPath(f && f.p);
      if (!p) return { error: 'Invalid file path' };
      if (seen.has(p)) return { error: 'Duplicate file path: ' + p };
      if (typeof f.c !== 'string' || !f.c.trim()) return { error: 'File is empty: ' + p };
      if (f.c.indexOf('\u0000') > -1) return { error: 'Binary file not allowed: ' + p };
      const size = Buffer.byteLength(f.c);
      if (size > LIMITS.fileSize) return { error: 'File too large: ' + p };
      total += size;
      seen.add(p);
      files.push({ p, c: f.c });
    }
    if (total > LIMITS.total) return { error: 'Project too large' };
    out.files = files;
    out.bytes = total;
  } else {
    if (typeof body.code !== 'string' || !body.code.trim()) return { error: 'Code is required' };
    if (body.code.indexOf('\u0000') > -1) return { error: 'Binary content not allowed' };
    const size = Buffer.byteLength(body.code);
    if (size > LIMITS.code) return { error: 'Code too large (max 200 KB)' };
    out.code = body.code;
    out.bytes = size;
  }
  return { value: out };
}

const slugify = (t) =>
  t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'untitled';

function buildSnippet(v, user) {
  const id = Date.now();
  const slug = slugify(v.t);
  const [k, ext] = LANGS[v.l];
  const s = {
    id,
    t: v.t,
    by: user.name,
    uid: user.uid,
    u: handleFor(user.prov, user.name, user.uid), // handle URL profil: /u/<u>
    prov: user.prov,
    d: new Date().toISOString().slice(0, 10),
    v: '0',
    s: fmtSize(v.bytes),
    tg: v.tg,
    l: v.l,
    k,
    e: v.files ? 'folder' : ext,
    g: '/snippets/' + slug,
  };
  if (user.av) s.av = user.av;
  if (v.desc) s.desc = v.desc;
  if (v.fk) s.fk = v.fk;
  if (v.nsfw) s.nsfw = true;
  if (v.files) {
    s.files = v.files;
    s.open = [firstOpen(v.files)];
  } else {
    s.code = v.code;
  }
  return { snippet: s, file: `${id}-${slug}.json` };
}

const firstOpen = (files) =>
  (
    files.find((f) => f.p === 'index.html') ||
    files.find((f) => /(^|\/)index\.(js|ts|py)$/.test(f.p)) ||
    files[0]
  ).p;

// Terapkan hasil edit ke snippet lama. Field identitas/statistik (id, by, uid, u, prov, av, d, v) tetap.
function applyEdit(old, v) {
  const [k, ext] = LANGS[v.l];
  const s = {
    ...old,
    t: v.t,
    l: v.l,
    k,
    tg: v.tg,
    s: fmtSize(v.bytes),
    e: v.files ? 'folder' : ext,
    g: '/snippets/' + slugify(v.t),
    ed: new Date().toISOString().slice(0, 10), // tanggal terakhir diedit
  };
  delete s.desc;
  delete s.code;
  delete s.files;
  delete s.open;
  delete s.nsfw;
  if (v.nsfw) s.nsfw = true;
  if (v.desc) s.desc = v.desc;
  if (v.files) {
    s.files = v.files;
    s.open = [firstOpen(v.files)];
  } else {
    s.code = v.code;
  }
  return s;
}

function ghConf() {
  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  const branch = process.env.GITHUB_BRANCH || 'main';
  if (!token || !owner || !repo) throw new Error('Server is missing GitHub env vars');
  return {
    branch,
    base: `https://api.github.com/repos/${owner}/${repo}/contents`,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'neyhrasnippet-bot',
      'Content-Type': 'application/json',
    },
  };
}

// Cari file data/snippets/<id>-*.json lalu kembalikan { path, sha, data }.
async function loadSnippetFile(id) {
  const c = ghConf();
  const lr = await fetch(`${c.base}/data/snippets?ref=${encodeURIComponent(c.branch)}`, { headers: c.headers });
  if (!lr.ok) throw new Error(`GitHub list ${lr.status}`);
  const list = await lr.json();
  const hit = Array.isArray(list) && list.find((f) => f.name.startsWith(id + '-') && f.name.endsWith('.json'));
  if (!hit) return null;
  const fr = await fetch(`${c.base}/${hit.path}?ref=${encodeURIComponent(c.branch)}`, { headers: c.headers });
  if (!fr.ok) throw new Error(`GitHub get ${fr.status}`);
  const f = await fr.json();
  const data = JSON.parse(Buffer.from(f.content, 'base64').toString('utf8'));
  return { path: hit.path, sha: f.sha, data };
}

async function updateOnGitHub({ path, sha, content, message }) {
  const c = ghConf();
  const r = await fetch(`${c.base}/${path}`, {
    method: 'PUT',
    headers: c.headers,
    body: JSON.stringify({ message, sha, content: Buffer.from(content, 'utf8').toString('base64'), branch: c.branch }),
  });
  if (!r.ok) {
    const text = await r.text().catch(() => '');
    throw new Error(`GitHub ${r.status}: ${text.slice(0, 300)}`);
  }
  return r.json();
}

async function commitToGitHub({ path, content, message }) {
  const token = process.env.GITHUB_TOKEN;
  const owner = process.env.GITHUB_OWNER;
  const repo = process.env.GITHUB_REPO;
  const branch = process.env.GITHUB_BRANCH || 'main';
  if (!token || !owner || !repo) throw new Error('Server is missing GitHub env vars');

  const url = `https://api.github.com/repos/${owner}/${repo}/contents/${path}`;
  const r = await fetch(url, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'neyhrasnippet-bot',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message,
      content: Buffer.from(content, 'utf8').toString('base64'),
      branch,
    }),
  });
  if (!r.ok) {
    const text = await r.text().catch(() => '');
    throw new Error(`GitHub ${r.status}: ${text.slice(0, 300)}`);
  }
  return r.json();
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method === 'DELETE') return remove(req, res);

  if (req.method !== 'POST' && req.method !== 'PUT') {
    res.setHeader('Allow', 'POST, PUT, DELETE');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const isEdit = req.method === 'PUT';

  const user = getSession(req);
  if (!user) return res.status(401).json({ error: isEdit ? 'Please sign in to edit.' : 'Please sign in to publish.' });

  if (isEdit ? limited('e:' + user.uid, 30) : limited('u:' + user.uid)) {
    return res.status(429).json({ error: 'Too many requests. Try again later.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({ error: 'Invalid JSON' });
    }
  }

  const { value, error } = validate(body);
  if (error) return res.status(400).json({ error });

  if (isEdit) {
    const id = String(body.id || '');
    if (!/^\d{1,16}$/.test(id)) return res.status(400).json({ error: 'Invalid snippet id' });
    try {
      const found = await loadSnippetFile(id);
      if (!found) return res.status(404).json({ error: 'Snippet not found' });
      // hanya pemilik (uid dari sesi bertanda tangan) yang boleh mengedit
      if (!found.data.uid || found.data.uid !== user.uid) {
        return res.status(403).json({ error: 'You can only edit your own snippets.' });
      }
      const updated = applyEdit(found.data, value);
      await updateOnGitHub({
        path: found.path,
        sha: found.sha,
        content: JSON.stringify(updated, null, 2) + '\n',
        message: `chore: edit snippet "${updated.t.slice(0, 60)}"`,
      });
      return res.status(200).json({ ok: true, snippet: updated });
    } catch (err) {
      console.error('[publish] edit failed:', err.message);
      return res.status(502).json({ error: 'Could not save changes. Please try again.' });
    }
  }

  const { snippet, file } = buildSnippet(value, user);

  try {
    await commitToGitHub({
      path: `data/snippets/${file}`,
      content: JSON.stringify(snippet, null, 2) + '\n',
      message: `feat: add snippet "${snippet.t.slice(0, 60)}"`,
    });
  } catch (err) {
    console.error('[publish] commit failed:', err.message);
    return res.status(502).json({ error: 'Could not save snippet. Please try again.' });
  }

  return res.status(200).json({ ok: true, snippet });
};

// Hapus snippet: hanya pemilik atau admin (env ADMIN_USERS).
async function remove(req, res) {
  const user = getSession(req);
  if (!user) return res.status(401).json({ error: 'Please sign in.' });
  const id = String((req.body && req.body.id) || '');
  if (!/^\d{1,16}$/.test(id)) return res.status(400).json({ error: 'Invalid snippet id' });
  try {
    const found = await loadSnippetFile(id);
    if (!found) return res.status(404).json({ error: 'Snippet not found' });
    if (found.data.uid !== user.uid && !isAdmin(user)) return res.status(403).json({ error: 'Not allowed.' });
    const c = ghConf();
    const r = await fetch(`${c.base}/${found.path}`, {
      method: 'DELETE',
      headers: c.headers,
      body: JSON.stringify({ message: `chore: delete snippet ${id} by ${user.name}`, sha: found.sha, branch: c.branch }),
    });
    if (!r.ok) throw new Error('GitHub ' + r.status);
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('[publish] delete failed:', err.message);
    return res.status(502).json({ error: 'Could not delete. Please try again.' });
  }
}

module.exports.ghConf = ghConf;
module.exports.loadSnippetFile = loadSnippetFile;
