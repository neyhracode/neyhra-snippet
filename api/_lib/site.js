const { handleFor } = require('./handle');

// Ambil origin produksi dari APP_URL (jika diset) atau header request.
function siteOf(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  if (!host) return '';
  const defaultProto = /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host) ? 'http' : 'https';
  const proto = String(req.headers['x-forwarded-proto'] || defaultProto).split(',')[0].trim();
  return `${proto}://${host}`;
}

function handleOf(s) {
  if (s && s.u && /^[a-z0-9_-]{1,60}$/.test(s.u)) return s.u;
  return handleFor(s && s.prov, s && s.by, s && s.uid);
}

module.exports = { siteOf, handleOf };
