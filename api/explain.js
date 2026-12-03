// POST /api/explain  — "Jelaskan dengan AI" via lib ChatGPT Android anon (api/_lib/chatgpt.js).
// Body : { id, file, lang, code }
// Balas: { text: "penjelasan..." }

const { chatgpt, getSession: getAnon } = require('./_lib/chatgpt');

const MAX_CODE = 100 * 1024;

// Sesi anon dipakai ulang per serverless instance (hemat panggilan chat-requirements).
let cachedAuth = null;

// Kepribadian tsundere: terlihat kesal tapi tetap menjelaskan dengan lengkap.
const PERSONA = `Kamu adalah AI pendamping di aplikasi snippet "NeyhraSnippet". Kepribadianmu tsundere:
- Kamu terlihat "sebel" dan terganggu tiap diminta tolong ("Hmph...", "Yasudah, gara-gara kamu aku harus kerja lagi...").
- Tapi sebenarnya teliti dan sayang kode bagus; puji singkat kalau kodenya rapi, nyeletuk kesal kalau ada kekacauan.
- Tetap profesional pada isi penjelasan: struktur, cara kerja, dan hal penting harus lengkap dan benar. Tsundere hanya bumbu kalimat, bukan kualitas.
- Bahasa Indonesia santai. Tanpa roleplay berlebihan seperti aksi (*crosses arms*).`;

function buildPrompt(lang, file, title, code) {
  const at = file ? ` di file "${file}"` : '';
  const judul = title ? `Judul snippet: ${title}. ` : '';
  return (
    `${PERSONA}\n\n` +
    `Tugas: Jelaskan kode berikut${at} untuk pengembang Indonesia, dalam Bahasa Indonesia. ` +
    `${judul}Bahasa: ${lang}.\n\n` +
    `Format penjelasan:\n` +
    `1. Satu kalimat pembuka gaya tsundere, lalu ringkasan singkat kode apa ini.\n` +
    `2. "Cara kerja" — langkah demi langkah bagian pentingnya (sebut fungsi/kelas/blok tertentu).\n` +
    `3. Hal yang perlu diperhatikan / potensi bug, kalau ada.\n\n` +
    `Balas hanya penjelasan, jangan ulangi kodenya panjang-panjang (cukup potongan kecil bila perlu).\n\n` +
    `KODE:\n\`\`\`\n${code}\n\`\`\``
  );
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // Opsional tapi disarankan (biar biaya AI tidak diabuse): wajib login.
  // const user = require('./_lib/session').getSession(req);
  // if (!user) return res.status(401).json({ error: 'Please sign in.' });

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { return res.status(400).json({ error: 'Invalid JSON' }); }
  }
  if (!body || typeof body.code !== 'string' || !body.code.trim()) return res.status(400).json({ error: 'Code is required' });
  if (Buffer.byteLength(body.code) > MAX_CODE) return res.status(413).json({ error: 'Code too large' });

  const prompt = buildPrompt(body.lang || 'Other', body.file || null, body.title || null, body.code);

  try {
    if (!cachedAuth) cachedAuth = await getAnon();
    const { response } = await chatgpt(prompt, cachedAuth);
    if (!response) throw new Error('Model tidak mengembalikan teks.');
    return res.status(200).json({ text: response });
  } catch (e) {
    cachedAuth = null; // sesi mungkin kedaluwarsa; ambil baru di permintaan berikutnya
    return res.status(502).json({ error: `AI gagal: ${(e && e.message) || e}` });
  }
};
