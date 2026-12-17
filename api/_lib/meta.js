// Pembuat blok <head> SEO: meta tag, Open Graph, Twitter Card, canonical, JSON-LD.
// Dipakai oleh:
//   - scripts/build.js  -> blok default untuk halaman beranda ("/", file statis)
//   - api/page.js       -> blok per-route (detail snippet, profil, dll) saat request
// Blok selalu berada di antara penanda START/END di public/index.html, jadi aman dijalankan berulang.

const START = '<!--META:START-->';
const END = '<!--META:END-->';

const SITE_NAME = 'NeyhraSnippet';
const OG_IMAGE_PATH = '/og-image.png'; // 1200x630
const OG_W = 1200;
const OG_H = 630;

const DEFAULT_TITLE = 'NeyhraSnippet — Kumpulan Snippet Kode untuk Developer';
const DEFAULT_DESC =
  'NeyhraSnippet: tempat berbagi dan mencari potongan kode (snippet) siap pakai. ' +
  'Lihat kode, salin, unduh, dan bagikan karyamu bersama developer lain.';
const KEYWORDS = 'snippet, code snippet, potongan kode, kode siap pakai, javascript, bot whatsapp, plugin, developer indonesia, NeyhraSnippet';

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// JSON di dalam <script>: cegah penutupan tag lewat "<" dan pemisah baris unicode.
function jsonLd(obj) {
  return JSON.stringify(obj)
    .replace(/</g, '\\u003c')
    .replace(new RegExp(String.fromCharCode(0x2028), 'g'), '\\u2028')
    .replace(new RegExp(String.fromCharCode(0x2029), 'g'), '\\u2029');
}

function clip(s, n) {
  s = String(s || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s;
}

// Ambil potongan kode (beberapa baris pertama yang bermakna) dari snippet satu-file / multi-file.
function codeOf(s) {
  if (typeof s.code === 'string') return s.code;
  if (Array.isArray(s.files) && s.files[0] && typeof s.files[0].c === 'string') return s.files[0].c;
  return '';
}

function codeExcerpt(s, maxChars, maxLines) {
  const lines = codeOf(s).replace(/\r/g, '').split('\n').map((l) => l.replace(/\s+$/, ''));
  const out = [];
  let len = 0;
  for (const l of lines) {
    if (!l.trim()) continue;
    const t = l.replace(/\t/g, '  ');
    if (out.length >= maxLines || len + t.length > maxChars) break;
    out.push(t);
    len += t.length + 1;
  }
  if (!out.length) return '';
  const more = lines.filter((l) => l.trim()).length > out.length;
  return out.join('\n') + (more ? '\n…' : '');
}

function tag(name, content) {
  return content ? `<meta name="${name}" content="${esc(content)}">` : '';
}
function og(prop, content) {
  return content || content === 0 ? `<meta property="${prop}" content="${esc(content)}">` : '';
}

/**
 * @param {object} o
 * @param {string} o.site      origin tanpa slash akhir, mis. https://neyhrasnippet.vercel.app
 * @param {string} o.path      path kanonik, mis. /snippets/123
 * @param {string} o.title
 * @param {string} o.desc      deskripsi singkat (meta description, <=160)
 * @param {string} [o.ogDesc]  deskripsi OG/Twitter (boleh lebih panjang, berisi potongan kode)
 * @param {string} [o.type]    website | article | profile
 * @param {string} [o.author]
 * @param {string[]} [o.tags]
 * @param {string} [o.published] ISO date
 * @param {string} [o.image]   path/URL gambar OG
 * @param {string} [o.imageAlt]
 * @param {boolean}[o.noindex]
 * @param {object} [o.ld]      objek JSON-LD
 */
function render(o) {
  const site = (o.site || '').replace(/\/+$/, '');
  const url = site + (o.path || '/');
  const img = /^https?:\/\//i.test(o.image || '') ? o.image : site + (o.image || OG_IMAGE_PATH);
  const type = o.type || 'website';
  const ogDesc = o.ogDesc || o.desc;
  const L = [];

  L.push(START);
  L.push(`<title>${esc(o.title)}</title>`);
  L.push(tag('description', o.desc));
  L.push(tag('keywords', (o.tags && o.tags.length ? o.tags.join(', ') + ', ' : '') + KEYWORDS));
  L.push(tag('author', o.author || SITE_NAME));
  L.push(tag('google-site-verification', process.env.GOOGLE_SITE_VERIFICATION));
  L.push(tag('robots', o.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large, max-snippet:-1'));
  L.push(tag('application-name', SITE_NAME));
  L.push(tag('generator', SITE_NAME));
  L.push(tag('referrer', 'strict-origin-when-cross-origin'));
  L.push(tag('format-detection', 'telephone=no'));
  L.push('<meta name="color-scheme" content="light dark">');
  L.push('<meta name="theme-color" content="#111111">');
  L.push('<meta name="apple-mobile-web-app-capable" content="yes">');
  L.push('<meta name="mobile-web-app-capable" content="yes">');
  L.push(tag('apple-mobile-web-app-title', SITE_NAME));
  L.push(tag('apple-mobile-web-app-status-bar-style', 'black-translucent'));
  if (site) L.push(`<link rel="canonical" href="${esc(url)}">`);

  // Open Graph (Facebook, WhatsApp, Telegram, Discord, LinkedIn, dll)
  L.push(og('og:site_name', SITE_NAME));
  L.push(og('og:type', type));
  L.push(og('og:locale', 'id_ID'));
  L.push(og('og:title', o.title));
  L.push(og('og:description', ogDesc));
  if (site) L.push(og('og:url', url));
  L.push(og('og:image', img));
  if (img.startsWith('https://')) L.push(og('og:image:secure_url', img));
  L.push(og('og:image:type', 'image/png'));
  L.push(og('og:image:width', OG_W));
  L.push(og('og:image:height', OG_H));
  L.push(og('og:image:alt', o.imageAlt || `Pratinjau ${SITE_NAME}`));
  if (type === 'article') {
    if (o.author) L.push(og('article:author', o.author));
    if (o.published) L.push(og('article:published_time', o.published));
    (o.tags || []).forEach((t) => L.push(og('article:tag', t)));
  }
  if (type === 'profile' && o.author) L.push(og('profile:username', o.author));

  // Twitter / X Card
  L.push(tag('twitter:card', 'summary_large_image'));
  L.push(tag('twitter:title', o.title));
  L.push(tag('twitter:description', ogDesc));
  L.push(tag('twitter:image', img));
  L.push(tag('twitter:image:alt', o.imageAlt || `Pratinjau ${SITE_NAME}`));

  if (o.ld) L.push(`<script type="application/ld+json">${jsonLd(o.ld)}</script>`);
  L.push(END);
  return L.filter(Boolean).join('\n');
}

// ---------- Preset per halaman ----------

function home(site) {
  return render({
    site,
    path: '/',
    title: DEFAULT_TITLE,
    desc: DEFAULT_DESC,
    ld: {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: SITE_NAME,
      url: site + '/',
      description: DEFAULT_DESC,
      inLanguage: 'id-ID',
    },
  });
}

function page(site, path, title, desc) {
  return render({ site, path, title: `${title} · ${SITE_NAME}`, desc });
}

function snippet(site, s) {
  const by = s.by || 'Anonim';
  const lang = s.l || 'Code';
  const excerpt = codeExcerpt(s, 260, 8);
  const note = clip(s.desc, 140);
  const tail = ` — ${lang} oleh ${by} | ${SITE_NAME}`;
  const title = clip(s.t, Math.max(20, 62 - tail.length)) + tail;
  const desc = clip(`${s.t} (${lang}) oleh ${by}.${note ? ' ' + note : ''}`, 160);
  const ogDesc =
    `${s.t} · ${lang} · oleh ${by}` +
    (note ? `\n${note}` : '') +
    (excerpt ? `\n\n${excerpt}` : '');
  const path = '/snippets/' + s.id;
  return render({
    site,
    path,
    title,
    desc,
    ogDesc,
    type: 'article',
    image: '/og/' + s.id + '.png',
    author: by,
    tags: Array.isArray(s.tg) ? s.tg : [],
    published: s.d || '',
    imageAlt: `${s.t} — ${lang} snippet oleh ${by}`,
    ld: {
      '@context': 'https://schema.org',
      '@type': 'SoftwareSourceCode',
      name: s.t,
      description: note || desc,
      programmingLanguage: lang,
      author: { '@type': 'Person', name: by, ...(s.u ? { url: `${site}/u/${encodeURIComponent(s.u)}` } : {}) },
      datePublished: s.d || undefined,
      keywords: Array.isArray(s.tg) ? s.tg.join(', ') : undefined,
      url: site + path,
      codeSampleType: 'snippet',
      text: codeExcerpt(s, 600, 20) || undefined,
      isPartOf: { '@type': 'WebSite', name: SITE_NAME, url: site + '/' },
    },
  });
}

function user(site, handle, list) {
  const last = list && list[0];
  const name = last ? last.by : '@' + handle;
  const n = list ? list.length : 0;
  const desc = last
    ? `Profil ${name} di ${SITE_NAME}: ${n} snippet kode. ${list.slice(0, 3).map((x) => x.t).join(', ')}.`
    : `Profil @${handle} di ${SITE_NAME}.`;
  return render({
    site,
    path: '/u/' + encodeURIComponent(handle),
    title: `${name} (@${handle}) · ${SITE_NAME}`,
    desc: clip(desc, 160),
    type: 'profile',
    author: handle,
    noindex: !last,
    ld: last && {
      '@context': 'https://schema.org',
      '@type': 'ProfilePage',
      mainEntity: { '@type': 'Person', name, alternateName: handle, url: `${site}/u/${encodeURIComponent(handle)}` },
    },
  });
}

// Ganti blok di antara penanda (atau sisipkan sebelum </head> bila penanda belum ada).
function inject(html, block) {
  const re = new RegExp(START.replace(/[!<>-]/g, '\\$&') + '[\\s\\S]*?' + END.replace(/[!<>-]/g, '\\$&'));
  if (re.test(html)) return html.replace(re, () => block);
  return html.replace('</head>', () => block + '\n</head>');
}

module.exports = { home, page, snippet, user, inject, esc, START, END };
