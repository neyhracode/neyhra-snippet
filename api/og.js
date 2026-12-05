// GET /og/:id.png  (rewrite -> /api/og?id=:id)
// Gambar Open Graph 1200x630 per snippet: judul, bahasa, tag, pembuat, dan cuplikan kode.
const fs = require('fs');
const path = require('path');
const { render } = require('./_lib/ogimage');

const PUBLIC = path.join(__dirname, '..', 'public');

function sendDefault(res) {
  try {
    const buf = fs.readFileSync(path.join(PUBLIC, 'og-image.png'));
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, s-maxage=600');
    return res.end(buf);
  } catch (_) {
    res.statusCode = 404;
    return res.end('not found');
  }
}

module.exports = async function handler(req, res) {
  const id = String((req.query && req.query.id) || '').replace(/\D/g, '');
  let s = null;
  try {
    const list = JSON.parse(fs.readFileSync(path.join(PUBLIC, 'snippets.json'), 'utf8'));
    s = Array.isArray(list) ? list.find((x) => String(x.id) === id) : null;
  } catch (_) {}
  if (!s) return sendDefault(res);

  try {
    const buf = render(s);
    res.statusCode = 200;
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'public, s-maxage=86400, stale-while-revalidate=604800');
    res.end(buf);
  } catch (e) {
    sendDefault(res);
  }
};
