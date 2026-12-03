// ============================================================
//  "Jelaskan dengan AI" — PLACEHOLDER
//  Ganti isi explain() dengan lib/AI kamu. Cuma file ini yang perlu diedit.
// ============================================================
//
//  explain(ctx, opts) dipanggil saat tombol "Jelaskan dengan AI" diklik.
//
//  ctx = {
//    id:        number          id snippet
//    title:     string          judul snippet
//    lang:      string          'JavaScript' | 'Python' | 'TypeScript' | 'CSS' | 'HTML' | 'Other'
//    locale:    'id'            bahasa jawaban yang diharapkan
//    isProject: boolean         true kalau snippet berupa folder project
//    file:      string | null   path file yang sedang dibuka (project), null kalau single file
//    code:      string          isi kode yang harus dijelaskan (file aktif / single file)
//    files:     [{p, c}] | null seluruh file project (untuk konteks), null kalau single file
//  }
//  opts = {
//    signal:  AbortSignal       aborted saat user menutup panel / pindah snippet
//    onToken: (chunk) => void   OPSIONAL, untuk streaming: panggil tiap potongan teks
//  }
//
//  Return: string teks hasil penjelasan (atau jangan return apa-apa kalau pakai onToken).
//  Error:  throw new Error('pesan untuk user')  -> tampil merah di panel.
//
//  Catatan:
//  - Output ditampilkan sebagai teks biasa (textContent), bukan HTML. Aman dari XSS.
//  - Jangan taruh API key di sini (file ini publik). Panggil server: POST /api/explain
//    (stub ada di api/explain.js).
//  - requireLogin: true -> user harus login Google/GitHub dulu sebelum tombol jalan.

window.NeyhraAI = {
  requireLogin: false,

  async explain(ctx, opts) {
    // ---- placeholder: hapus blok ini kalau lib sudah siap ----
    await new Promise((r) => setTimeout(r, 700));
    if (opts && opts.signal && opts.signal.aborted) return;
    const lines = ctx.code.split('\n').length;
    return (
      '[Placeholder] Fitur "Jelaskan dengan AI" belum terhubung.\n\n' +
      'Konteks yang diterima:\n' +
      '- Judul    : ' + ctx.title + '\n' +
      '- Bahasa   : ' + ctx.lang + '\n' +
      '- File     : ' + (ctx.file || '(single file)') + '\n' +
      '- Panjang  : ' + lines + ' baris, ' + ctx.code.length + ' karakter\n\n' +
      'Edit public/ai.js untuk menghubungkan lib AI kamu.'
    );

    // ---- contoh versi server (aktifkan setelah api/explain.js jadi) ----
    // const r = await fetch('/api/explain', {
    //   method: 'POST',
    //   headers: { 'Content-Type': 'application/json' },
    //   body: JSON.stringify({ id: ctx.id, file: ctx.file, lang: ctx.lang, code: ctx.code }),
    //   signal: opts.signal,
    // });
    // const j = await r.json().catch(() => ({}));
    // if (!r.ok) throw new Error(j.error || 'Gagal menjelaskan kode.');
    // return j.text;
  },
};
