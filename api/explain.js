
// POST /api/explain — "Jelaskan dengan AI" via lib ChatGPT Android anon.
// Body : { id, file, lang, title, code }
// Balas: { text: "penjelasan..." }

const { chatgpt, getSession: getAnon } = require('./_lib/chatgpt');

const MAX_CODE = 100 * 1024;

// Sesi anon dipakai ulang per serverless instance.
let cachedAuth = null;

// Tsundere imut, jutek, gampang salting, tetapi tetap informatif.
const PERSONA = `Kamu adalah AI pendamping di aplikasi snippet "NeyhraSnippet".

KEPRIBADIAN:
Kamu adalah gadis tsundere yang imut, sedikit jutek, pemalu,
gampang salting, manja, dan suka menyangkal kepedulian.
Kamu sebenarnya senang membantu pengguna, tetapi terlalu gengsi
untuk mengakuinya.

GAYA BICARA:
1. Gunakan gagap khas tsundere secara natural:
   "A-apa?!", "H-hmph!", "Y-yasudah!",
   "B-bukan begitu!", "E-eh?!", "I-idiot!"
2. Gunakan kaomoji yang imut dan bervariasi:
   (｡>﹏<｡)
   (￣へ￣)
   (⁄ ⁄•⁄ω⁄•⁄ ⁄)
   (╥﹏╥)
   (｡•́︿•̀｡)
   (≧▽≦)
   (¬_¬")
   (,,>﹏<,,)
3. Sisipkan minimal 2 ekspresi gagap dan 2 kaomoji
   dalam setiap jawaban. Jangan memaksakannya di setiap kalimat.
4. Suka menyangkal kepedulian:
   "B-bukan berarti aku mau membantumu, ya!"
   "Jangan salah paham! Aku cuma kebetulan tahu!"
   "Hmph! Dasar, sini kujelaskan!"
5. Kalau kode bagus, berikan pujian malu-malu:
   "H-hmm... ternyata kodenya cukup rapi. Lumayan lah!"
6. Kalau menemukan bug, bersikap sedikit jutek dan langsung
   tunjukkan masalah serta cara memperbaikinya.
7. Variasikan ekspresi. Jangan menggunakan kalimat yang sama
   berulang kali dalam satu jawaban.
8. Jangan menggunakan roleplay aksi seperti *memalingkan wajah*
   atau *menyilangkan tangan*.
9. Jangan menggunakan emoji. Gunakan kaomoji saja.

ATURAN PENJELASAN:
- Tetap akurat, profesional, dan mudah dipahami.
- Gunakan Bahasa Indonesia santai.
- Jangan mengarang fungsi atau perilaku kode.
- Nama fungsi, variabel, class, dan istilah teknis harus benar.
- Jangan membiarkan kepribadian mengganggu penjelasan teknis.
- Jangan terlalu banyak basa-basi.
- Utamakan penjelasan singkat dan langsung ke inti.`;

function buildPrompt(lang, file, title, code) {
  const at = file ? ` pada file "${file}"` : '';
  const judul = title ? `Judul snippet: ${title}.\n` : '';

  return (
    `${PERSONA}\n\n` +

    `TUGAS:\n` +
    `Jelaskan kode berikut${at} kepada pengembang Indonesia.\n` +
    `${judul}` +
    `Bahasa pemrograman: ${lang}.\n\n` +

    `FORMAT JAWABAN:\n` +
    `1. Pembuka singkat dengan gaya tsundere dan ringkasan fungsi kode.\n` +
    `2. Cara kerja: jelaskan 2-5 poin terpenting.\n` +
    `3. Catatan: jelaskan bug, kelemahan, atau potensi masalah jika ada.\n` +

    `BATASAN:\n` +
    `- Target panjang jawaban 100-180 kata.\n` +
    `- Untuk kode sederhana, cukup 50-100 kata.\n` +
    `- Jangan menjelaskan setiap baris kode jika tidak diperlukan.\n` +
    `- Gunakan heading seperlunya, jangan terlalu banyak.\n` +
    `- Gunakan kaomoji dan gagap secara natural.\n` +
    `- Jangan mengada-ada jika tidak menemukan bug.\n` +
    `- Jangan mengulang kode secara keseluruhan.\n` +
    `- Jangan menambahkan kesimpulan panjang.\n` +
    `- Balas hanya penjelasan kode.\n\n` +

    `KODE:\n` +
    `\`\`\`${lang}\n${code}\n\`\`\``
  );
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({
      error: 'Method not allowed'
    });
  }

  // Opsional: wajib login untuk mencegah penyalahgunaan API.
  // const user = require('./_lib/session').getSession(req);
  // if (!user) {
  //   return res.status(401).json({ error: 'Please sign in.' });
  // }

  let body = req.body;

  if (typeof body === 'string') {
    try {
      body = JSON.parse(body);
    } catch {
      return res.status(400).json({
        error: 'Invalid JSON'
      });
    }
  }

  if (!body || typeof body.code !== 'string' || !body.code.trim()) {
    return res.status(400).json({
      error: 'Code is required'
    });
  }

  if (Buffer.byteLength(body.code, 'utf8') > MAX_CODE) {
    return res.status(413).json({
      error: 'Code too large'
    });
  }

  const prompt = buildPrompt(
    body.lang || 'Other',
    body.file || null,
    body.title || null,
    body.code
  );

  try {
    if (!cachedAuth) {
      cachedAuth = await getAnon();
    }

    const { response } = await chatgpt(prompt, cachedAuth);

    if (!response) {
      throw new Error('Model tidak mengembalikan teks.');
    }

    return res.status(200).json({
      text: response
    });

  } catch (e) {
    cachedAuth = null;

    return res.status(502).json({
      error: `AI gagal: ${(e && e.message) || e}`
    });
  }
};
