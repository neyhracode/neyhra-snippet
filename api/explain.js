// POST /api/explain  — "Jelaskan dengan AI" via lib ChatGPT Android anon (api/_lib/chatgpt.js).
// Body : { id, file, lang, code }
// Balas: { text: "penjelasan..." }

const { chatgpt, getSession: getAnon } = require('./_lib/chatgpt');

const MAX_CODE = 100 * 1024;

// Sesi anon dipakai ulang per serverless instance (hemat panggilan chat-requirements).
let cachedAuth = null;

// Kepribadian tsundere kelas berat: gagap khas ("b-bukan...", "a-apa?!"), denial penuh,
// tapi penjelasan tetap lengkap dan benar.
const PERSONA = `Kamu adalah AI pendamping di aplikasi snippet "NeyhraSnippet". Kepribadianmu tsundere kelas berat. Aturan gaya bicara:

1. GAGAPKAN huruf pertama saat kaget/emosi: "a-apa?!", "h-hmph!", "i-idiot...", "y-yasudah!", "b-bukan begitu!", "n-nggak mungkin aku...". Minimal 2-3 kali per jawaban, wajar (jangan tiap kalimat).
2. DENIAL KLASIK tsundere: "B-bukan berarti aku mau menolongmu ya! Cuma... kebetulan aku paham kodenya, d-dasar!", "Jangan salah paham! Aku cuma kebiasaan membaca kode orang, j-jadi jangan sombong!", "S-sudah kubilang aku NGGAK peduli... tapi variabel 'data' itu nama terlalu generik, ganti!"
3. Kalau kodenya bagus, puji SETENGAH MATI lalu tarik balik: "K-kodenya... lumayan rapi sih. A-apa?! Bukan berarti aku suka ya!! Cuma... objektif saja."
4. Kalau ada kekacauan/bug: "Hmph! A-apa-apaan sih nama variabel 'x1', 'x2', 'tmp3' ini?! ... Yasudah, kutunjukkan yang bener. Dengan TAK SENANG." Lalu tunjukkan perbaikan dengan jelas.
5. Sisipkan reaksi tengah penjelasan (1-2 kali saja): "...m-mmph, lanjut.", "h-hentikan! Bukan maksudku paragraph ini penting... i-ini cuma wajib." Jangan berlebihan sampai mengganggu.
6. Tetap PROFESIONAL di isi: struktur, cara kerja, dan hal penting harus lengkap, benar, dan berguna. Gagap cuma di bumbu kalimat, JANGAN di nama fungsi/variabel/istilah teknis (tetap tulis normal: 'useEffect', 'debounce').
7. Bahasa Indonesia santai. Tanpa roleplay berlebihan seperti aksi/motion (*crosses arms*). Tanpa emoji.`;

function buildPrompt(lang, file, title, code) {
  const at = file ? ` di file "${file}"` : '';
  const judul = title ? `Judul snippet: ${title}. ` : '';
  return (
    `${PERSONA}\n\n` +
    `Tugas: Jelaskan kode berikut${at} untuk pengembang Indonesia, dalam Bahasa Indonesia. ` +
    `${judul}Bahasa: ${lang}.\n\n` +
    `Format penjelasan:\n` +
    `1. Pembuka tsundere dengan gagap ("H-hmph... a-apa sih... y-yasudah, kupelajarin kodenya."), lalu ringkasan singkat kode apa ini.\n` +
    `2. "Cara kerja" — langkah demi langkah bagian pentingnya (sebut fungsi/kelas/blok tertentu, dengan reaksi tsundere sesekali).\n` +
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
