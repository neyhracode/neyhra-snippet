// ============================================================
//  "Jelaskan dengan AI" — production
//  Frontend cuma nembak /api/explain. API key / engine ada di server.
// ============================================================

window.NeyhraAI = {
  requireLogin: false,

  async explain(ctx, opts) {
    const signal = opts && opts.signal;

    // abort sebelum mulai?
    if (signal && signal.aborted) return;

    const payload = {
      id: ctx.id,
      title: ctx.title,
      lang: ctx.lang,
      locale: ctx.locale || 'id',
      isProject: !!ctx.isProject,
      file: ctx.file || null,
      code: ctx.code || '',
      // project: kirim daftar file (path + ukuran) saja, isi dikirim terpisah kalau perlu
      files: Array.isArray(ctx.files)
        ? ctx.files.map((f) => ({ p: f.p, size: (f.c || '').length }))
        : null,
    };

    let r;
    try {
      r = await fetch('/api/explain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal,
      });
    } catch (err) {
      if (err && err.name === 'AbortError') return;
      throw new Error('Gagal menghubungi server. Cek koneksi lalu coba lagi.');
    }

    // abort setelah fetch?
    if (signal && signal.aborted) return;

    const j = await r.json().catch(() => ({}));

    if (!r.ok) {
      throw new Error(j.error || `Gagal menjelaskan kode (HTTP ${r.status}).`);
    }
    if (!j || typeof j.text !== 'string' || !j.text.trim()) {
      throw new Error('Server tidak mengembalikan penjelasan.');
    }

    // kalau nanti server support streaming, tinggal panggil opts.onToken di sini.
    // Sekarang: kirim sekaligus.
    if (opts && typeof opts.onToken === 'function') {
      opts.onToken(j.text);
    }
    return j.text;
  },
};
