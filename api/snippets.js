// GET /api/snippets            -> daftar snippet. NSFW hanya ikut kalau request membawa sesi login.
// GET /api/snippets?id=123     -> satu snippet. NSFW tanpa login -> 401 { error: "login_required" }.
// Dipakai frontend (beranda, explore, profil, detail) dan halaman /embed.
// Respons bergantung pada cookie, jadi tidak boleh di-cache bersama.
const { getSession } = require('./_lib/session');
const { load } = require('./_lib/nsfw');

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Vary', 'Cookie');
  res.setHeader('X-Robots-Tag', 'noindex');

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { pub, hidden } = load();
  const user = getSession(req);
  const id = req.query && req.query.id != null ? String(req.query.id) : '';

  const send = (s) => {
    if (!req.query.raw) return res.status(200).json(s);
    const f = s.files && (req.query.file ? s.files.find((x) => x.p === req.query.file) : s.files[0]);
    if (s.files && !f) return res.status(404).json({ error: 'File not found' });
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    return res.status(200).send(f ? f.c : s.code);
  };

  if (id) {
    if (!/^\d{1,16}$/.test(id)) return res.status(400).json({ error: 'Invalid id' });
    const open = pub.find((x) => String(x.id) === id);
    if (open) return send(open);
    const locked = hidden.find((x) => String(x.id) === id);
    if (locked) {
      if (!user) return res.status(401).json({ error: 'login_required', nsfw: true });
      return send(locked);
    }
    return res.status(404).json({ error: 'Not found' });
  }

  const list = user ? pub.concat(hidden).sort((a, b) => b.id - a.id) : pub;
  return res.status(200).json(list);
};
