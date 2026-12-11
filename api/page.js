// GET /api/page — menyajikan public/index.html dengan meta/Open Graph khusus per halaman.
// Dipanggil lewat rewrite di vercel.json (/snippets/:id, /u/:username, /snippets, /contact, ...).
// Penting: crawler (WhatsApp, Facebook, Discord, Telegram, X) tidak menjalankan JavaScript,
// jadi meta harus sudah ada di HTML yang dikirim server — bukan diisi lewat JS di browser.
const fs = require('fs');
const path = require('path');
const meta = require('./_lib/meta');
const { siteOf, handleOf } = require('./_lib/site');
const nsfw = require('./_lib/nsfw');

const TEMPLATE = path.join(__dirname, '_lib', 'index.html');
let cache = null; // { html, snippets, hidden } — dibaca sekali per instance function

function load() {
  if (cache) return cache;
  const html = fs.readFileSync(TEMPLATE, 'utf8');
  // snippets = hanya SFW (aman untuk meta/noscript/crawler); hidden = NSFW (wajib login)
  const { pub, hidden } = nsfw.load();
  cache = { html, snippets: pub, hidden };
  return cache;
}

function escHtml(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function ssrNoscript(r, data) {
  if (r === 'snippet' && data.s) {
    const s = data.s;
    const h = handleOf(s);
    const code = typeof s.code === 'string'
      ? s.code
      : Array.isArray(s.files) && s.files[0] && typeof s.files[0].c === 'string'
        ? s.files[0].c
        : '';
    const tags = Array.isArray(s.tg) && s.tg.length
      ? `<p>Tag: ${s.tg.map(escHtml).join(', ')}</p>`
      : '';
    return `<noscript><article><h1>${escHtml(s.t)}</h1>` +
      `<p>Bahasa: ${escHtml(s.l || 'Code')} · Oleh: <a href="/u/${encodeURIComponent(h)}">${escHtml(s.by || 'Anonim')}</a>${s.d ? ' · ' + escHtml(s.d) : ''}</p>` +
      (s.desc ? `<p>${escHtml(s.desc)}</p>` : '') +
      tags +
      (code ? `<pre><code>${escHtml(code.slice(0, 4000))}</code></pre>` : '') +
      `<p><a href="/snippets">Lihat semua snippet</a></p></article></noscript>`;
  }
  if (r === 'user') {
    const { h, list } = data;
    const name = list[0] ? list[0].by : '@' + h;
    const items = list.slice(0, 100).map((s) => `<li><a href="/snippets/${s.id}">${escHtml(s.t)}</a> (${escHtml(s.l || 'Code')})</li>`).join('');
    return `<noscript><section><h1>${escHtml(name)} (@${escHtml(h)})</h1>` +
      `<p>${list.length} snippet kode di NeyhraSnippet.</p>` +
      (items ? `<ul>${items}</ul>` : '') +
      `<p><a href="/snippets">Jelajahi semua snippet</a></p></section></noscript>`;
  }
  if (r === 'home' || r === 'explore') {
    const list = data.snippets || [];
    const items = list.slice(0, 100).map((s) => `<li><a href="/snippets/${s.id}">${escHtml(s.t)}</a> — ${escHtml(s.l || 'Code')} oleh ${escHtml(s.by || 'Anonim')}</li>`).join('');
    return `<noscript><section><h2>Daftar Snippet Kode</h2>` +
      `<p>Kumpulan snippet kode siap pakai oleh developer di NeyhraSnippet.</p>` +
      (items ? `<ul>${items}</ul>` : '') +
      `<nav><a href="/">Beranda</a> · <a href="/snippets">Jelajahi</a> · <a href="/contact">Kontak</a></nav></section></noscript>`;
  }
  return '';
}

module.exports = async function handler(req, res) {
  let html, snippets, hidden;
  try {
    ({ html, snippets, hidden } = load());
  } catch (e) {
    res.statusCode = 500;
    return res.end('index.html tidak ditemukan');
  }

  const site = siteOf(req);
  const q = req.query || {};
  const r = String(q.r || 'home');
  let block;
  let status = 200;
  let noscript = '';

  let priv = false; // true -> jangan di-cache bersama (halaman bergantung pada login)

  if (r === 'snippet') {
    const s = snippets.find((x) => String(x.id) === String(q.id));
    const locked = !s && hidden.find((x) => String(x.id) === String(q.id));
    if (locked) {
      // Snippet NSFW: halaman tetap dibuka (tidak di-redirect). Isinya tidak pernah ikut di HTML ini;
      // frontend cek /api/snippets?id= -> kalau belum login (401) tampil peringatan 18+ + tombol Sign in,
      // kalau sudah login langsung tampil snippet-nya. Meta generik (tanpa judul/kode) dan tidak diindeks.
      priv = true;
      block = meta.page(site, '/snippets/' + locked.id, 'Snippet 18+', 'Konten ini hanya untuk pengguna yang sudah login.').replace('index, follow', 'noindex, nofollow');
    } else if (s) {
      block = meta.snippet(site, s);
      noscript = ssrNoscript('snippet', { s });
    } else {
      status = 404; // bukan soft-404: Google akan mengeluarkan URL ini dari indeks
      block = meta.page(site, '/snippets', 'Snippet tidak ditemukan', 'Snippet ini tidak ada atau sudah dihapus.').replace('index, follow', 'noindex, follow');
    }
  } else if (r === 'user') {
    const h = String(q.u || '').toLowerCase();
    const list = snippets.filter((x) => x.uid && handleOf(x) === h).sort((a, b) => b.id - a.id);
    block = meta.user(site, h, list);
    noscript = ssrNoscript('user', { h, list });
  } else if (r === 'explore') {
    block = meta.page(site, '/snippets', 'Jelajahi Snippet', 'Jelajahi dan cari snippet kode dari para developer: JavaScript, bot WhatsApp, plugin, dan lainnya.');
    noscript = ssrNoscript('explore', { snippets });
  } else if (r === 'new') {
    block = meta.page(site, '/snippets/new', 'Bagikan Snippet', 'Bagikan potongan kodemu ke developer lain di NeyhraSnippet.');
  } else if (r === 'contact') {
    block = meta.page(site, '/contact', 'Kontak', 'Hubungi tim NeyhraSnippet lewat email, WhatsApp, atau GitHub.');
  } else if (r === 'privacy') {
    block = meta.page(site, '/privacy', 'Kebijakan Privasi', 'Data apa yang dipakai NeyhraSnippet dan untuk apa.');
  } else if (r === 'terms') {
    block = meta.page(site, '/terms', 'Ketentuan Layanan', 'Ketentuan penggunaan NeyhraSnippet: tanggung jawab konten ada di pengguna.');
  } else {
    block = meta.home(site);
    noscript = ssrNoscript('home', { snippets });
  }

  let out = meta.inject(html, block);
  if (noscript) out = out.replace('</main>', () => noscript + '\n</main>');

  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  if (priv) {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  } else {
    // Snippet baru muncul setelah redeploy; cache edge singkat cukup.
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  }
  res.end(out);
};
