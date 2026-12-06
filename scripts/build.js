// Dijalankan Vercel saat build: gabungkan semua data/snippets/*.json -> public/snippets.json
const fs = require('fs');
const path = require('path');
const meta = require('../api/_lib/meta');

const dir = path.join(__dirname, '..', 'data', 'snippets');
const out = path.join(__dirname, '..', 'public', 'snippets.json');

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

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(list));
console.log('built public/snippets.json with ' + list.length + ' snippet(s)');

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
