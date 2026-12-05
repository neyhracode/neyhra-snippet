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

// Meta/Open Graph beranda ("/" disajikan statis oleh Vercel, jadi ditulis saat build).
// URL absolut wajib untuk og:image. Urutan: APP_URL -> domain production Vercel -> URL deploy.
const SITE = (function () {
  const raw = process.env.APP_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || '';
  const site = raw ? (/^https?:\/\//i.test(raw) ? raw : 'https://' + raw).replace(/\/+$/, '') : '';
  const file = path.join(__dirname, '..', 'public', 'index.html');
  global.__SITE = site;
  try {
    const html = fs.readFileSync(file, 'utf8');
    fs.writeFileSync(file, meta.inject(html, meta.home(site)));
    console.log('meta/OG beranda ditulis' + (site ? ' untuk ' + site : ' (tanpa domain: set APP_URL)'));
  } catch (e) {
    console.warn('skip meta beranda:', e.message);
  }
})();

// robots.txt + sitemap.xml (butuh URL absolut -> set APP_URL). Sitemap berisi beranda, jelajah, kontak, tiap snippet & profil.
(function () {
  const site = global.__SITE || '';
  const pub = path.join(__dirname, '..', 'public');
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  fs.writeFileSync(
    path.join(pub, 'robots.txt'),
    'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /embed/\nDisallow: /snippets/new\n' + (site ? '\nSitemap: ' + site + '/sitemap.xml\n' : '')
  );
  const sm = path.join(pub, 'sitemap.xml');
  if (!site) {
    if (fs.existsSync(sm)) fs.unlinkSync(sm);
    console.warn('sitemap.xml dilewati: set APP_URL (mis. https://domainmu.com)');
    return;
  }
  const urls = [
    { loc: '/', pr: '1.0' },
    { loc: '/snippets', pr: '0.8' },
    { loc: '/contact', pr: '0.3' },
  ];
  const seenU = new Set();
  for (const s of list) {
    urls.push({ loc: '/snippets/' + s.id, pr: '0.7', d: s.d });
    const h = s.u && /^[a-z0-9_-]{1,60}$/.test(s.u) ? s.u : '';
    if (h && !seenU.has(h)) { seenU.add(h); urls.push({ loc: '/u/' + encodeURIComponent(h), pr: '0.4', d: s.d }); }
  }
  const xml = '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls.map((u) => '  <url><loc>' + esc(site + u.loc) + '</loc>' + (u.d && /^\d{4}-\d{2}-\d{2}/.test(u.d) ? '<lastmod>' + u.d.slice(0, 10) + '</lastmod>' : '') + '<priority>' + u.pr + '</priority></url>').join('\n') +
    '\n</urlset>\n';
  fs.writeFileSync(sm, xml);
  console.log('sitemap.xml: ' + urls.length + ' URL');
})();
