// Dijalankan Vercel saat build: gabungkan semua data/snippets/*.json -> public/snippets.json
const fs = require('fs');
const path = require('path');
const meta = require('../api/_lib/meta');
const { isNsfw } = require('../api/_lib/nsfw');

const dir = path.join(__dirname, '..', 'data', 'snippets');
const out = path.join(__dirname, '..', 'public', 'snippets.json');
// Snippet NSFW sengaja TIDAK ditaruh di public/ (file statis bisa dibuka siapa saja).
// Disimpan di api/_lib/nsfw.json dan hanya dilayani lewat /api/snippets setelah cek login.
const outHidden = path.join(__dirname, '..', 'api', '_lib', 'nsfw.json');

const list = [];
for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
  if (!f.endsWith('.json')) continue;
  try {
    const s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (s && typeof s === 'object' && s.id && s.t && (s.code || Array.isArray(s.files))) list.push(s);
    else console.warn('skip (invalid shape):', f);
  } catch (e) {
    console.warn('skip (bad json):', f);
  }
}
list.sort((a, b) => b.id - a.id); // terbaru dulu

const hidden = [];
const visible = [];
for (const s of list) {
  if (isNsfw(s)) {
    s.nsfw = true;
    hidden.push(s);
  } else visible.push(s);
}

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(visible));
fs.writeFileSync(outHidden, JSON.stringify(hidden));
console.log('built public/snippets.json with ' + visible.length + ' snippet(s), api/_lib/nsfw.json with ' + hidden.length + ' NSFW snippet(s)');

// Meta/Open Graph default (template di api/_lib/index.html; per-request tetap diisi api/page.js).
(function () {
  const raw = process.env.APP_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '';
  const site = raw ? (/^https?:\/\//i.test(raw) ? raw : 'https://' + raw).replace(/\/+$/, '') : '';
  const file = path.join(__dirname, '..', 'api', '_lib', 'index.html');
  try {
    const html = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, meta.inject(html, meta.home(site)));
    console.log('meta/OG template ditulis' + (site ? ' untuk ' + site : ' (domain dinamis via api/page.js)'));
  } catch (e) {
    console.warn('skip meta template:', e.message);
  }
})();

// robots.txt & sitemap.xml dilayani dinamis oleh /api/robots & /api/sitemap (vercel.json),
// jadi pastikan file statisnya tidak ada di public/ agar tidak menimpa rewrite Vercel.
(function () {
  const pub = path.join(__dirname, '..', 'public');
  for (const name of ['robots.txt', 'sitemap.xml']) {
    const p = path.join(pub, name);
    if (fs.existsSync(p)) fs.unlinkSync(p);
  }
})();
