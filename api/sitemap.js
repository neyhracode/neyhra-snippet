// GET /sitemap.xml (via rewrite di vercel.json -> /api/sitemap)
// Menghasilkan sitemap XML secara dinamis memakai domain request saat ini
// (atau APP_URL jika diset), sehingga selalu terbaca oleh Google Search Console.
const fs = require('fs');
const path = require('path');
const { siteOf, handleOf } = require('./_lib/site');

const SNIPPETS_FILE = path.join(__dirname, '..', 'public', 'snippets.json');
let cache = null;

function loadSnippets() {
  if (cache) return cache;
  try {
    const j = JSON.parse(fs.readFileSync(SNIPPETS_FILE, 'utf8'));
    if (Array.isArray(j)) {
      cache = j;
      return cache;
    }
  } catch (_) {}
  return [];
}

function escXml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function validDate(d) {
  const s = String(d || '');
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : '';
}

module.exports = async function handler(req, res) {
  const site = siteOf(req);
  if (!site) {
    res.statusCode = 500;
    return res.end('Host tidak terdeteksi');
  }

  const list = loadSnippets();
  const latestDate = list.reduce((max, s) => {
    const d = validDate(s.ed || s.d);
    return d > max ? d : max;
  }, '');

  const urls = [
    { loc: '/', pr: '1.0', freq: 'daily', d: latestDate },
    { loc: '/snippets', pr: '0.8', freq: 'daily', d: latestDate },
    { loc: '/contact', pr: '0.3', freq: 'monthly', d: '' },
    { loc: '/privacy', pr: '0.2', freq: 'yearly', d: '' },
    { loc: '/terms', pr: '0.2', freq: 'yearly', d: '' },
  ];

  const userDates = new Map();
  for (const s of list) {
    if (!s || !s.id) continue;
    const d = validDate(s.ed || s.d);
    urls.push({ loc: '/snippets/' + s.id, pr: '0.7', freq: 'weekly', d });
    const h = handleOf(s);
    if (h) {
      const prev = userDates.get(h) || '';
      if (d >= prev) userDates.set(h, d);
    }
  }

  for (const [h, d] of userDates.entries()) {
    urls.push({ loc: '/u/' + encodeURIComponent(h), pr: '0.4', freq: 'weekly', d });
  }

  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    urls
      .map(
        (u) =>
          '  <url>' +
          '<loc>' + escXml(site + u.loc) + '</loc>' +
          (u.d ? '<lastmod>' + u.d + '</lastmod>' : '') +
          (u.freq ? '<changefreq>' + u.freq + '</changefreq>' : '') +
          '<priority>' + u.pr + '</priority>' +
          '</url>'
      )
      .join('\n') +
    '\n</urlset>\n';

  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  res.end(xml);
};
