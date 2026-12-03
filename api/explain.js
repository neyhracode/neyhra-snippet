// POST /api/explain
// Body : { id, title, lang, locale, isProject, file, code, files? }
// Balas: { text: "penjelasan..." }
//
// Engine: lib chatgpt() (reverse-engineered) — TIDAK resmi, bisa tidak stabil.
// Kalau mau ganti provider resmi, cukup ubah blok "callEngine" di bawah.

const { getSession } = require('./_lib/session'); // opsional, lihat catatan auth
const { chatgpt } = require('./_lib/chatgpt');    // <- taruh lib lu di sini

const MAX_CODE = 100 * 1024;      // 100KB
const MAX_FILES_LIST = 200;       // batasi jumlah file project yang disebut

function buildPrompt(body) {
  const {
    title = '(tanpa judul)',
    lang = 'Other',
    locale = 'id',
    isProject = false,
    file = null,
    code = '',
    files = null,
  } = body;

  const langName = locale === 'id' ? 'Bahasa Indonesia' : locale;

  const fileList =
    isProject && Array.isArray(files) && files.length
      ? files
          .slice(0, MAX_FILES_LIST)
          .map((f) => `- ${f.p} (${f.size} char)`)
          .join('\n')
      : '(single file)';

  return [
    `Kamu adalah senior software engineer yang menjelaskan kode ke developer lain.`,
    `Jawab dalam ${langName}, jelas, ringkas, dan terstruktur.`,
    ``,
    `Konteks:`,
    `- Judul snippet : ${title}`,
    `- Bahasa        : ${lang}`,
    `- Tipe          : ${isProject ? 'project (multi-file)' : 'single file'}`,
    `- File aktif    : ${file || '(single file)'}`,
    isProject ? `- Daftar file project:\n${fileList}` : ``,
    ``,
    `Tugas:`,
    `1. Ringkas tujuan kode (1-3 kalimat).`,
    `2. Jelaskan alur / bagian penting (bullet).`,
    `3. Sebut potensi bug, edge case, atau risiko keamanan kalau ada.`,
    `4. Kalau ada, beri 1-3 saran perbaikan singkat.`,
    ``,
    `Kode (${file || 'single file'}):`,
    '```' + (lang || '').toLowerCase(),
    code,
    '```',
  ]
    .filter(Boolean)
    .join('\n');
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // ---- Auth (opsional). Uncomment kalau mau wajib login. ----
  // const user = getSession(req);
  // if (!user) return res.status(401).json({ error: 'Please sign in.' });

  // ---- Parse body ----
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { return res.status(400).json({ error: 'Invalid JSON' }); }
  }
  if (!body || typeof body.code !== 'string' || !body.code.trim()) {
    return res.status(400).json({ error: 'Code is required' });
  }
  if (Buffer.byteLength(body.code) > MAX_CODE) {
    return res.status(413).json({ error: 'Code too large' });
  }

  // ---- Guard nilai enum biar nggak disalahgunakan ----
  const ALLOWED_LANG = new Set(['JavaScript', 'Python', 'TypeScript', 'CSS', 'HTML', 'Other']);
  if (body.lang && !ALLOWED_LANG.has(body.lang)) body.lang = 'Other';
  if (body.locale && body.locale !== 'id') body.locale = 'id';

  // ---- Build prompt & panggil engine ----
  const prompt = buildPrompt(body);

  try {
    // callEngine: ganti blok ini kalau mau pakai provider resmi.
    const { response } = await chatgpt(prompt);

    const text = (response || '').trim();
    if (!text) {
      return res.status(502).json({ error: 'AI mengembalikan jawaban kosong. Coba lagi.' });
    }
    return res.status(200).json({ text });
  } catch (err) {
    // jangan bocorin detail internal ke client
    console.error('[explain] engine error:', err && err.message);
    return res.status(502).json({ error: 'Gagal memproses dengan AI. Coba lagi nanti.' });
  }
};
