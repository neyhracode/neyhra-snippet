// POST /api/explain  — STUB. Isi dengan lib/AI kamu (API key taruh di env, bukan di frontend).
// Body : { id, file, lang, code }
// Balas: { text: "penjelasan..." }
const { getSession } = require('./_lib/session');

const MAX_CODE = 100 * 1024;

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Opsional tapi disarankan (biar biaya AI tidak diabuse): wajib login.
  // const user = getSession(req);
  // if (!user) return res.status(401).json({ error: 'Please sign in.' });

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { return res.status(400).json({ error: 'Invalid JSON' }); }
  }
  if (!body || typeof body.code !== 'string' || !body.code.trim()) return res.status(400).json({ error: 'Code is required' });
  if (Buffer.byteLength(body.code) > MAX_CODE) return res.status(413).json({ error: 'Code too large' });

  // TODO: panggil lib AI kamu di sini, lalu:
  // return res.status(200).json({ text });
  return res.status(501).json({ error: 'AI belum diimplementasikan.' });
};
