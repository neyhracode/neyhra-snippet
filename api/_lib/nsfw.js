// Snippet NSFW: hanya boleh dilihat user yang sudah login.
//
// Penyimpanan:
//   - scripts/build.js memisahkan snippet saat build:
//       SFW  -> public/snippets.json   (statis, publik)
//       NSFW -> api/_lib/nsfw.json     (TIDAK dilayani statis; hanya dibaca fungsi server)
//   - Semua akses data lewat modul ini / api/snippets.js, yang mengecek sesi login.
//
// Sebuah snippet dianggap NSFW kalau field `nsfw === true` ATAU salah satu tag-nya "nsfw".
const fs = require('fs');
const path = require('path');

const PUBLIC_FILE = path.join(__dirname, '..', '..', 'public', 'snippets.json');
const HIDDEN_FILE = path.join(__dirname, 'nsfw.json');

const isNsfwTag = (t) => /^#?\s*nsfw$/i.test(String(t == null ? '' : t).trim());
const isNsfw = (s) => !!s && (s.nsfw === true || (Array.isArray(s.tg) && s.tg.some(isNsfwTag)));

let cache = null;
function readJson(file) {
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(j) ? j : [];
  } catch (_) {
    return [];
  }
}

// { pub: [...SFW], hidden: [...NSFW] } — dibaca sekali per instance function.
// pub di-filter lagi sebagai pengaman kalau ada NSFW yang ikut masuk file publik.
function load() {
  if (cache) return cache;
  const pub = [];
  const hidden = readJson(HIDDEN_FILE);
  for (const s of readJson(PUBLIC_FILE)) (isNsfw(s) ? hidden : pub).push(s);
  cache = { pub, hidden };
  return cache;
}

// Hanya izinkan redirect balik ke halaman detail snippet (cegah open redirect).
const safeNext = (n) => (typeof n === 'string' && /^\/snippets\/\d{1,16}$/.test(n) ? n : '');

module.exports = { isNsfw, isNsfwTag, load, safeNext };
