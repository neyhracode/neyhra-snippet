// Bintang + komentar (Upstash Redis) dan riwayat versi (GitHub).
//   GET  /api/social?id=1                 -> { enabled, stars, starred, comments }
//   GET  /api/social?id=1&history=1       -> { versions }
//   GET  /api/social?id=1&history=1&sha=x -> { snippet }
//   POST /api/social { id, act: 'star'|'comment'|'uncomment', text?, cid? }
const { getSession } = require('./_lib/session');
const { handleFor, isAdmin } = require('./_lib/handle');
const { load, isNsfw } = require('./_lib/nsfw');
const { ghConf, loadSnippetFile } = require('./publish');

async function redis(cmd) {
  const e = process.env;
  const url = e.SNIPPETRADISH_KV_REST_API_URL || e.KV_REST_API_URL || e.UPSTASH_REDIS_REST_URL;
  const token = e.SNIPPETRADISH_KV_REST_API_TOKEN || e.KV_REST_API_TOKEN || e.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) throw Object.assign(new Error('no redis'), { off: true });
  const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  const user = getSession(req);
  const body = req.method === 'POST' ? req.body || {} : req.query;
  const id = String(body.id || '');
  const { pub, hidden } = load();
  const s = pub.concat(hidden).find((x) => String(x.id) === id);
  if (!s) return res.status(404).json({ error: 'Not found' });
  if (isNsfw(s) && !user) return res.status(401).json({ error: 'login_required' });

  try {
    if (req.method === 'GET' && body.history) {
      const found = await loadSnippetFile(id);
      if (!found) return res.status(404).json({ error: 'Not found' });
      if (isNsfw(found.data) && !user) return res.status(401).json({ error: 'login_required' });
      const c = ghConf();
      const api = c.base.replace(/\/contents$/, '');
      const r = await fetch(`${api}/commits?path=${encodeURIComponent(found.path)}&sha=${encodeURIComponent(c.branch)}&per_page=30`, { headers: c.headers });
      if (!r.ok) throw new Error('GitHub ' + r.status);
      const versions = (await r.json()).map((x) => ({ sha: x.sha, date: x.commit.author.date }));
      if (!body.sha) return res.status(200).json({ versions });
      // hanya sha yang memang ada di riwayat file ini
      if (!versions.some((v) => v.sha === body.sha)) return res.status(404).json({ error: 'Version not found' });
      const f = await fetch(`${c.base}/${found.path}?ref=${body.sha}`, { headers: c.headers });
      if (!f.ok) throw new Error('GitHub ' + f.status);
      const old = JSON.parse(Buffer.from((await f.json()).content, 'base64').toString('utf8'));
      if (isNsfw(old) && !user) return res.status(401).json({ error: 'login_required' });
      return res.status(200).json({ snippet: old });
    }

    const ck = 'cm:' + id;
    const sk = 'star:' + id;
    if (req.method === 'POST') {
      if (!user) return res.status(401).json({ error: 'Please sign in first.' });
      if (body.act === 'star') {
        if (!(await redis(['SADD', sk, user.uid]))) await redis(['SREM', sk, user.uid]);
      } else if (body.act === 'comment') {
        const text = String(body.text || '').trim().slice(0, 1000);
        if (!text) return res.status(400).json({ error: 'Comment is empty.' });
        if ((await redis(['SET', 'cmrl:' + user.uid, '1', 'NX', 'EX', '15'])) !== 'OK') {
          return res.status(429).json({ error: 'Tunggu sebentar sebelum komentar lagi.' });
        }
        const c = { cid: Date.now() + '-' + user.uid.slice(0, 4), uid: user.uid, by: user.name, u: handleFor(user.prov, user.name, user.uid), text, d: new Date().toISOString().slice(0, 10) };
        await redis(['LPUSH', ck, JSON.stringify(c)]);
        await redis(['LTRIM', ck, '0', '199']);
      } else if (body.act === 'uncomment') {
        const raw = (await redis(['LRANGE', ck, '0', '199'])).find((x) => JSON.parse(x).cid === body.cid);
        if (raw) {
          if (JSON.parse(raw).uid !== user.uid && s.uid !== user.uid && !isAdmin(user)) return res.status(403).json({ error: 'Not allowed.' });
          await redis(['LREM', ck, '1', raw]);
        }
      } else return res.status(400).json({ error: 'Unknown action' });
    } else if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

    const comments = (await redis(['LRANGE', ck, '0', '199'])).map((x) => {
      const { uid, ...c } = JSON.parse(x);
      return { ...c, canDelete: !!user && (uid === user.uid || s.uid === user.uid || isAdmin(user)) };
    });
    return res.status(200).json({
      enabled: true,
      stars: Number(await redis(['SCARD', sk])),
      starred: !!user && !!(await redis(['SISMEMBER', sk, user.uid])),
      comments,
    });
  } catch (e) {
    if (e.off) return res.status(200).json({ enabled: false });
    console.error('[social]', e.message);
    return res.status(502).json({ error: 'Unavailable. Try again.' });
  }
};
