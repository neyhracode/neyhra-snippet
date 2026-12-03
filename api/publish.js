// POST /api/publish
// Menerima snippet dari frontend -> validasi -> commit file JSON ke GitHub.
// Push ke GitHub otomatis memicu redeploy di Vercel.
// Wajib login (Google/GitHub) -> lihat api/auth.js

const { getSession } = require('./_lib/session');
const { handleFor } = require('./_lib/handle');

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
  code: 100 * 1024, // 100 KB (single file)
  files: 60,
  fileSize: 100 * 1024, // per file
  total: 500 * 1024, // total project
  path: 200,
};

// Rate limit sederhana (best effort, per instance serverless).
// Untuk proteksi serius, aktifkan Vercel Firewall / rate limiting.
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;
  const max = 10;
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

  const out = { t, l, tg, desc };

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
    if (size > LIMITS.code) return { error: 'Code too large (max 100 KB)' };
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
  if (v.files) {
    s.files = v.files;
    const first =
      v.files.find((f) => f.p === 'index.html') ||
      v.files.find((f) => /(^|\/)index\.(js|ts|py)$/.test(f.p)) ||
      v.files[0];
    s.open = [first.p];
  } else {
    s.code = v.code;
  }
  return { snippet: s, file: `${id}-${slug}.json` };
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

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const user = getSession(req);
  if (!user) return res.status(401).json({ error: 'Please sign in to publish.' });

  if (limited('u:' + user.uid)) return res.status(429).json({ error: 'Too many snippets. Try again later.' });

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
