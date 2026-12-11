// Login Google & GitHub (OAuth 2.0 authorization code flow).
// Route (lihat rewrites di vercel.json):
//   GET /api/auth/google            -> redirect ke Google
//   GET /api/auth/github            -> redirect ke GitHub
//   GET /api/auth/:provider/callback
//   GET /api/auth/me                -> { user } atau { user: null }
//   POST /api/auth/logout
const crypto = require('crypto');
const S = require('./_lib/session');
const { handleFor, isAdmin } = require('./_lib/handle');
const { safeNext } = require('./_lib/nsfw');

const PROVIDERS = {
  google: {
    authUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    scope: 'openid profile',
    id: () => process.env.GOOGLE_CLIENT_ID,
    secret: () => process.env.GOOGLE_CLIENT_SECRET,
    extra: { response_type: 'code', prompt: 'select_account' },
    async profile(token) {
      const r = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!r.ok) throw new Error('google userinfo ' + r.status);
      const j = await r.json();
      if (!j.sub) throw new Error('google: no sub');
      return { id: String(j.sub), name: j.name || 'Google user', av: j.picture || '' };
    },
  },
  github: {
    authUrl: 'https://github.com/login/oauth/authorize',
    tokenUrl: 'https://github.com/login/oauth/access_token',
    scope: 'read:user',
    id: () => process.env.OAUTH_GITHUB_CLIENT_ID,
    secret: () => process.env.OAUTH_GITHUB_CLIENT_SECRET,
    extra: {},
    async profile(token) {
      const r = await fetch('https://api.github.com/user', {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/vnd.github+json',
          'User-Agent': 'neyhrasnippet-auth',
        },
      });
      if (!r.ok) throw new Error('github user ' + r.status);
      const j = await r.json();
      if (!j.id) throw new Error('github: no id');
      return { id: String(j.id), name: j.login || j.name || 'GitHub user', av: j.avatar_url || '' };
    },
  },
};

function baseUrl(req) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, '');
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  return `${proto}://${host}`;
}

const redirect = (res, url) => {
  res.statusCode = 302;
  res.setHeader('Location', url);
  res.end();
};
const fail = (res, code) => redirect(res, '/?login_error=' + encodeURIComponent(code) + '#new');

const hashId = (provider, id) =>
  crypto.createHash('sha256').update(provider + ':' + id).digest('hex').slice(0, 16);

async function login(req, res, provider) {
  const P = PROVIDERS[provider];
  if (!P.id() || !P.secret()) return fail(res, 'not_configured');
  const state = crypto.randomBytes(16).toString('hex');
  S.setState(res, { provider, state, next: safeNext(req.query && req.query.next) });
  const q = new URLSearchParams({
    client_id: P.id(),
    redirect_uri: `${baseUrl(req)}/api/auth/${provider}/callback`,
    scope: P.scope,
    state,
    ...P.extra,
  });
  return redirect(res, `${P.authUrl}?${q}`);
}

async function callback(req, res, provider) {
  const P = PROVIDERS[provider];
  const { code, state, error } = req.query || {};
  const saved = S.getState(req);
  S.clearState(res);

  if (error) return fail(res, 'denied');
  if (!code || !state || !saved || saved.provider !== provider || saved.state !== state) {
    return fail(res, 'bad_state');
  }

  try {
    const body = new URLSearchParams({
      client_id: P.id(),
      client_secret: P.secret(),
      code: String(code),
      redirect_uri: `${baseUrl(req)}/api/auth/${provider}/callback`,
      grant_type: 'authorization_code',
    });
    const tr = await fetch(P.tokenUrl, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const tj = await tr.json().catch(() => ({}));
    if (!tr.ok || !tj.access_token) throw new Error('token exchange failed: ' + (tj.error || tr.status));

    const p = await P.profile(tj.access_token);
    S.setSession(res, {
      uid: hashId(provider, p.id),
      prov: provider,
      name: String(p.name).slice(0, 60),
      av: p.av,
    });
    return redirect(res, safeNext(saved.next) || '/#new');
  } catch (e) {
    console.error('[auth] callback failed:', e.message);
    return fail(res, 'failed');
  }
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const { action, provider } = req.query || {};

  try {
    if (action === 'me') {
      const u = S.getSession(req);
      return res.status(200).json({ user: u ? { name: u.name, av: u.av, prov: u.prov, uid: u.uid, u: handleFor(u.prov, u.name, u.uid), admin: isAdmin(u) } : null });
    }
    if (action === 'logout') {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        return res.status(405).json({ error: 'Method not allowed' });
      }
      S.clearSession(res);
      return res.status(200).json({ ok: true });
    }
    if (!Object.prototype.hasOwnProperty.call(PROVIDERS, provider)) {
      return res.status(404).json({ error: 'Unknown provider' });
    }
    if (action === 'callback') return await callback(req, res, provider);
    if (action === 'login') return await login(req, res, provider);
    return res.status(404).json({ error: 'Not found' });
  } catch (e) {
    console.error('[auth]', e.message);
    if (/SESSION_SECRET/.test(e.message) && (action === 'login' || action === 'callback')) return fail(res, 'no_secret');
    return res.status(500).json({ error: 'Auth error' });
  }
};
