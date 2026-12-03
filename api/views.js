// Counter views (Upstash Redis via REST, tanpa dependency).
//   GET  /api/views?ids=1,2,3   -> { enabled, counts: { "1": 10, ... } }
//   POST /api/views?id=123      -> { enabled, views }   (+1, maks 1x per pengunjung per snippet per 6 jam)
// Env (otomatis ada kalau Upstash Redis di-connect dari Vercel Storage):
//   SNIPPETRADISH_KV_REST_API_URL + SNIPPETRADISH_KV_REST_API_TOKEN  (prefix custom dari Vercel/Upstash)
//   atau KV_REST_API_URL + KV_REST_API_TOKEN, atau UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
const crypto = require('crypto');

const DEDUP_TTL = 6 * 3600;
const MAX_IDS = 100;

function cfg() {
  const url = process.env.SNIPPETRADISH_KV_REST_API_URL || process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.SNIPPETRADISH_KV_REST_API_TOKEN || process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  return url && token ? { url: url.replace(/\/+$/, ''), token } : null;
}

async function redis(c, cmd) {
  const r = await fetch(c.url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cmd),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error('redis ' + r.status + ' ' + (j.error || ''));
  return j.result;
}

const validId = (x) => /^\d{1,16}$/.test(String(x)) && Number(x) > 0 && Number(x) <= Date.now() + 86400000;

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const c = cfg();

  try {
    if (req.method === 'GET') {
      if (!c) return res.status(200).json({ enabled: false, counts: {} });
      const ids = String(req.query.ids || '')
        .split(',')
        .filter(validId)
        .slice(0, MAX_IDS);
      if (!ids.length) return res.status(200).json({ enabled: true, counts: {} });
      const vals = await redis(c, ['MGET', ...ids.map((i) => 'views:' + i)]);
      const counts = {};
      ids.forEach((i, k) => (counts[i] = Number(vals[k]) || 0));
      return res.status(200).json({ enabled: true, counts });
    }

    if (req.method === 'POST') {
      if (!c) return res.status(200).json({ enabled: false });
      const id = String(req.query.id || '');
      if (!validId(id)) return res.status(400).json({ error: 'Invalid id' });

      const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown').split(',')[0].trim();
      const ua = String(req.headers['user-agent'] || '');
      const visitor = crypto
        .createHash('sha256')
        .update(ip + '|' + ua + '|' + (process.env.SESSION_SECRET || 'ns'))
        .digest('hex')
        .slice(0, 24);

      const first = await redis(c, ['SET', `vd:${id}:${visitor}`, '1', 'NX', 'EX', String(DEDUP_TTL)]);
      const views = first === 'OK' ? await redis(c, ['INCR', 'views:' + id]) : await redis(c, ['GET', 'views:' + id]);
      return res.status(200).json({ enabled: true, views: Number(views) || 0 });
    }

    res.setHeader('Allow', 'GET, POST');
    return res.status(405).json({ error: 'Method not allowed' });
  } catch (e) {
    console.error('[views]', e.message);
    return res.status(502).json({ error: 'Views unavailable' });
  }
};
