// GET /robots.txt (via rewrite di vercel.json -> /api/robots)
// Selalu menyertakan URL Sitemap absolut sesuai domain request (atau APP_URL).
const { siteOf } = require('./_lib/site');

module.exports = async function handler(req, res) {
  const site = siteOf(req);
  const lines = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /api/',
    'Disallow: /embed/',
    'Disallow: /snippets/new',
  ];
  if (site) {
    lines.push('', `Sitemap: ${site}/sitemap.xml`);
  }

  res.statusCode = 200;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');
  res.end(lines.join('\n') + '\n');
};
