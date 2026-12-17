// Sesi tanpa database: cookie berisi payload JSON yang ditandatangani HMAC-SHA256.
const crypto = require('crypto');

const SESSION_COOKIE = 'ns_session';
const STATE_COOKIE = 'ns_oauth';
const SESSION_TTL = 30 * 24 * 3600; // 30 hari
const STATE_TTL = 10 * 60; // 10 menit

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET missing or too short (min 32 chars)');
  return s;
}

const b64 = (buf) => Buffer.from(buf).toString('base64url');
const sign = (data) => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

function seal(payload, ttl) {
  const body = b64(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttl }));
  return body + '.' + sign(body);
}

function unseal(token) {
  if (typeof token !== 'string') return null;
  const i = token.indexOf('.');
  if (i < 1) return null;
  const body = token.slice(0, i);
  const sig = token.slice(i + 1);
  const expected = sign(body);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!p || typeof p.exp !== 'number' || p.exp < Date.now() / 1000) return null;
    return p;
  } catch {
    return null;
  }
}

function parseCookies(req) {
  const out = {};
  String(req.headers.cookie || '')
    .split(';')
    .forEach((part) => {
      const i = part.indexOf('=');
      if (i < 0) return;
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    });
  return out;
}

function cookie(name, value, maxAge) {
  return [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
    `Max-Age=${maxAge}`,
  ].join('; ');
}

function appendCookie(res, c) {
  const prev = res.getHeader('Set-Cookie');
  res.setHeader('Set-Cookie', prev ? [].concat(prev, c) : [c]);
}

function setSession(res, user) {
  appendCookie(res, cookie(SESSION_COOKIE, seal(user, SESSION_TTL), SESSION_TTL));
}
function clearSession(res) {
  appendCookie(res, cookie(SESSION_COOKIE, '', 0));
}
function setState(res, data) {
  appendCookie(res, cookie(STATE_COOKIE, seal(data, STATE_TTL), STATE_TTL));
}
function clearState(res) {
  appendCookie(res, cookie(STATE_COOKIE, '', 0));
}

function getSession(req) {
  try {
    return unseal(parseCookies(req)[SESSION_COOKIE]);
  } catch {
    return null;
  }
}
function getState(req) {
  try {
    return unseal(parseCookies(req)[STATE_COOKIE]);
  } catch {
    return null;
  }
}

module.exports = { setSession, clearSession, getSession, setState, clearState, getState };
