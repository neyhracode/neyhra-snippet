// ============================================================
//  "Jelaskan dengan AI" — versi server.
//  public/ai.js memanggil POST /api/explain (lihat api/explain.js),
//  yang memakai lib ChatGPT di server. Tidak ada API key di frontend.
// ============================================================
//
//  explain(ctx, opts) dipanggil saat tombol "Jelaskan dengan AI" diklik.
//  ctx  = { id, title, lang, locale, isProject, file, code, files }
//  opts = { signal, onToken }
//
//  Return: string teks penjelasan. Error -> throw Error('pesan untuk user').
//  Catatan: output dirender sebagai markdown ringan oleh index.html (aiMd): heading, list, tabel,
//  blok kode, **bold**, `inline`. Semua teks di-escape dulu, jadi HTML mentah dari AI tidak dieksekusi.

window.NeyhraAI = {
  requireLogin: false,

  async explain(ctx, opts) {
    const r = await fetch('/api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: ctx.id, file: ctx.file, lang: ctx.lang, code: ctx.code }),
      signal: opts.signal,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Gagal menjelaskan kode.');
    return j.text;
  },
};
