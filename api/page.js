// GET /api/page — menyajikan public/index.html dengan meta/Open Graph khusus per halaman.
// Dipanggil lewat rewrite di vercel.json (/snippets/:id, /u/:username, /snippets, /contact, ...).
// Penting: crawler (WhatsApp, Facebook, Discord, Telegram, X) tidak menjalankan JavaScript,
// jadi meta harus sudah ada di HTML yang dikirim server — bukan diisi lewat JS di browser.
const fs = require('fs');
const path = require('path');
const meta = require('./_lib/meta');

const PUBLIC = path.join(__dirname, '..', 'public');
let cache = null; // { html, snippets } — dibaca sekali per instance function

function load() {
  if (cache) return cache;
  const html = fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8');
  let snippets = [];
  try {
    const j = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'snippets.json'), 'utf8'));
    if (Array.isArray(j)) snippets = j;
  } catch (_) {}
  cache = { html, snippets };
  return cache;
}

function siteOf(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  return host ? `${proto}://${host}` : '';
}

// Sama dengan slugH/handleOf di public/index.html & api/_lib/handle.js
function slugH(t, max) {
  return String(t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, max).replace(/-+$/, '');
}
function handleOf(s) {
  if (s.u && /^[a-z0-9_-]{1,60}$/.test(s.u)) return s.u;
  if (s.prov === 'github') {
    const h = slugH(s.by, 39);
    if (h) return h;
  }
  return (slugH(s.by, 30) || 'user') + '_' + String(s.uid || '').slice(0, 4);
}

module.exports = async function handler(req, res) {
  let html, snippets;
  try {
    ({ html, snippets } = load());
  } catch (e) {
    res.statusCode = 500;
    return res.end('index.html tidak ditemukan');
  }

  const site = siteOf(req);
  const q = req.query || {};
  const r = String(q.r || 'home');
  let block;
  let status = 200;

  if (r === 'snippet') {
    const s = snippets.find((x) => String(x.id) === String(q.id));
    if (s) block = meta.snippet(site, s);
    else {
      status = 404; // bukan soft-404: Google akan mengeluarkan URL ini dari indeks
      block = meta.page(site, '/snippets', 'Snippet tidak ditemukan', 'Snippet ini tidak ada atau sudah dihapus.').replace('index, follow', 'noindex, follow');
    }
  } else if (r === 'user') {
    const h = String(q.u || '').toLowerCase();
    const list = snippets.filter((x) => x.uid && handleOf(x) === h).sort((a, b) => b.id - a.id);
    block = meta.user(site, h, list);
  } else if (r === 'explore') {
    block = meta.page(site, '/snippets', 'Jelajahi Snippet', 'Jelajahi dan cari snippet kode dari para developer: JavaScript, bot WhatsApp, plugin, dan lainnya.');
  } else if (r === 'new') {
    block = meta.page(site, '/snippets/new', 'Bagikan Snippet', 'Bagikan potongan kodemu ke developer lain di NeyhraSnippet.');
  } else if (r === 'contact') {
    block = meta.page(site, '/contact', 'Kontak', 'Hubungi tim NeyhraSnippet lewat email, WhatsApp, atau GitHub.');
  } else {
    block = meta.home(site);
  }

  res.statusCode = status;
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  // Snippet baru muncul setelah redeploy; cache edge singkat cukup.
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  res.end(meta.inject(html, block));
};
