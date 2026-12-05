// Pembuat gambar Open Graph (PNG 1200x630) per snippet, tanpa dependency.
// Teks digambar dari atlas glyph (api/_lib/og-fonts.json, dibuat sekali lewat tools/atlas.js),
// lalu di-encode ke PNG dengan zlib bawaan Node. Jalan di serverless Vercel tanpa browser/canvas.
const zlib = require('zlib');
const FONTS = require('./og-fonts.json');

const W = 1200;
const H = 630;

const C = {
  bg: [11, 11, 11],
  grid: [22, 22, 22],
  win: [20, 20, 20],
  winLine: [44, 44, 44],
  dot: [52, 52, 52],
  tx: [236, 236, 236],
  mu: [133, 133, 133],
  dim: [78, 78, 78],
  code: [196, 196, 196],
  kw: [255, 255, 255],
  str: [160, 200, 160],
  num: [216, 184, 122],
  com: [104, 104, 104],
};

// ---------- kanvas ----------
function canvas() {
  const px = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    px[i * 3] = C.bg[0];
    px[i * 3 + 1] = C.bg[1];
    px[i * 3 + 2] = C.bg[2];
  }
  return px;
}

function blend(px, x, y, col, a) {
  if (x < 0 || y < 0 || x >= W || y >= H || a <= 0) return;
  const i = (y * W + x) * 3;
  if (a >= 1) {
    px[i] = col[0]; px[i + 1] = col[1]; px[i + 2] = col[2];
    return;
  }
  px[i] = px[i] + (col[0] - px[i]) * a;
  px[i + 1] = px[i + 1] + (col[1] - px[i + 1]) * a;
  px[i + 2] = px[i + 2] + (col[2] - px[i + 2]) * a;
}

function rect(px, x, y, w, h, col, a = 1) {
  for (let yy = Math.max(0, y); yy < Math.min(H, y + h); yy++)
    for (let xx = Math.max(0, x); xx < Math.min(W, x + w); xx++) blend(px, xx, yy, col, a);
}

// Persegi bersudut bulat dengan tepi halus. stroke>0 -> hanya garis tepi.
function roundRect(px, x, y, w, h, r, col, stroke = 0) {
  const cx = x + w / 2, cy = y + h / 2;
  for (let yy = Math.floor(y) - 1; yy <= y + h + 1; yy++) {
    for (let xx = Math.floor(x) - 1; xx <= x + w + 1; xx++) {
      const dx = Math.abs(xx + 0.5 - cx) - (w / 2 - r);
      const dy = Math.abs(yy + 0.5 - cy) - (h / 2 - r);
      const d = Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r; // jarak bertanda
      let cov = Math.min(1, Math.max(0, 0.5 - d));
      if (stroke) cov = Math.min(cov, Math.min(1, Math.max(0, 0.5 + d + stroke)));
      if (cov > 0) blend(px, xx, yy, col, cov);
    }
  }
}

function circle(px, cx, cy, r, col) {
  roundRect(px, cx - r, cy - r, r * 2, r * 2, r, col);
}

// ---------- teks ----------
const gcache = new Map();
function glyph(font, ch) {
  const f = FONTS[font];
  let g = f.glyphs[ch];
  if (!g) g = f.glyphs['?'];
  if (g && g.d && !g.buf) g.buf = Buffer.from(g.d, 'base64');
  return g;
}
function chars(s) {
  // per code point; karakter di luar atlas jadi '?'
  return Array.from(String(s)).map((c) => (FONTS.sub.glyphs[c] ? c : '?'));
}
function measure(font, s) {
  let w = 0;
  for (const c of chars(s)) w += glyph(font, c).a;
  return w;
}
function text(px, font, s, x, base, col, alpha = 1) {
  let pen = x;
  for (const c of chars(s)) {
    const g = glyph(font, c);
    if (g.buf) {
      const gx = Math.round(pen + g.x), gy = Math.round(base + g.y);
      for (let yy = 0; yy < g.h; yy++)
        for (let xx = 0; xx < g.w; xx++) {
          const a = g.buf[yy * g.w + xx];
          if (a) blend(px, gx + xx, gy + yy, col, (a / 255) * alpha);
        }
    }
    pen += g.a;
  }
  return pen - x;
}
function fit(font, s, maxW) {
  if (measure(font, s) <= maxW) return s;
  let t = String(s);
  while (t.length > 1 && measure(font, t + '…') > maxW) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}
function wrap(font, s, maxW, maxLines) {
  const words = String(s).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (let w of words) {
    while (measure(font, w) > maxW) { // kata sangat panjang dipotong
      let i = w.length;
      while (i > 1 && measure(font, w.slice(0, i)) > maxW) i--;
      if (cur) { lines.push(cur); cur = ''; }
      lines.push(w.slice(0, i));
      w = w.slice(i);
    }
    const t = cur ? cur + ' ' + w : w;
    if (measure(font, t) <= maxW) cur = t;
    else { lines.push(cur); cur = w; }
  }
  if (cur) lines.push(cur);
  if (lines.length > maxLines) {
    const cut = lines.slice(0, maxLines);
    cut[maxLines - 1] = fit(font, cut[maxLines - 1] + ' …', maxW);
    if (!cut[maxLines - 1].endsWith('…')) cut[maxLines - 1] += '…';
    return cut;
  }
  return lines;
}

// ---------- highlight sederhana ----------
const KW = new Set(('import export from default const let var function async await return if else for while do switch case break continue new class extends try catch finally throw typeof instanceof in of this null undefined true false ' +
  'def lambda pass with as is not and or elif None True False self print ' +
  'public private protected static void int string bool float double struct interface enum package fn mut use impl pub match echo').split(' '));

function tokenize(line, lang) {
  const out = [];
  const re = /(\/\/.*$|#.*$|\/\*.*?\*\/)|("(?:[^"\\]|\\.)*"?|'(?:[^'\\]|\\.)*'?|`(?:[^`\\]|\\.)*`?)|(\b\d[\d._]*\b)|([A-Za-z_$][\w$]*)|(\s+|.)/g;
  let m;
  while ((m = re.exec(line))) {
    if (m[1] !== undefined) {
      // '#' hanya komentar untuk bahasa bergaya skrip
      if (m[1][0] === '#' && /javascript|typescript|js|ts|css|html|json|java|c#|go/i.test(lang || '')) out.push([m[1], C.code]);
      else out.push([m[1], C.com]);
    } else if (m[2] !== undefined) out.push([m[2], C.str]);
    else if (m[3] !== undefined) out.push([m[3], C.num]);
    else if (m[4] !== undefined) out.push([m[4], KW.has(m[4]) ? C.kw : C.code]);
    else out.push([m[5], C.code]);
  }
  return out;
}

function codeLines(s, maxLines) {
  let src = '';
  if (typeof s.code === 'string') src = s.code;
  else if (Array.isArray(s.files) && s.files[0]) src = String(s.files[0].c || '');
  const all = src.replace(/\r/g, '').replace(/\t/g, '  ').split('\n').map((l) => l.replace(/\s+$/, ''));
  while (all.length && !all[0].trim()) all.shift();
  while (all.length && !all[all.length - 1].trim()) all.pop();
  const slice = all.slice(0, maxLines + 1);
  const ind = Math.min(...slice.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length), 1e9);
  const cut = ind === 1e9 ? 0 : ind;
  return { lines: slice.map((l) => l.slice(cut)), more: all.length > maxLines };
}

// ---------- PNG ----------
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(px) {
  const raw = Buffer.alloc((W * 3 + 1) * H);
  for (let y = 0; y < H; y++) {
    raw[y * (W * 3 + 1)] = 0;
    px.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------- komposisi ----------
function render(s) {
  const px = canvas();

  // grid halus
  for (let x = 0; x < W; x += 60) rect(px, x, 0, 1, H, C.grid);
  for (let y = 0; y < H; y += 60) rect(px, 0, y, W, 1, C.grid);

  // kolom kiri
  const LX = 56, LW = 380;
  roundRect(px, LX, 56, 52, 52, 14, C.tx);
  text(px, 'small', '</>', LX + 26 - measure('small', '</>') / 2, 90, C.bg);
  text(px, 'sub', 'Neyhra', LX + 68, 91, C.tx);
  text(px, 'sub', 'Snippet', LX + 68 + measure('sub', 'Neyhra '), 91, C.mu);

  const tl = wrap('title', s.t || 'Snippet', LW, 4);
  let y = 190;
  for (const l of tl) { text(px, 'title', l, LX, y, C.tx); y += 62; }

  // bahasa + tag
  let px0 = LX;
  const pills = [s.l || 'Code'].concat(Array.isArray(s.tg) ? s.tg.slice(0, 2) : []);
  const pillY = 440;
  for (const p of pills) {
    const lab = fit('small', p, 150);
    const w = measure('small', lab) + 32;
    if (px0 + w > LX + LW) break;
    roundRect(px, px0, pillY, w, 40, 20, C.winLine, 2);
    text(px, 'small', lab, px0 + 16, pillY + 27, C.mu);
    px0 += w + 10;
  }

  // pembuat
  text(px, 'small', 'oleh', LX, 520, C.dim);
  const by = fit('sub', s.by || 'Anonim', LW - 60);
  text(px, 'sub', by, LX, 556, C.tx);

  // jendela kode
  const WX = 476, WY = 56, WW = 668, WH = 518;
  roundRect(px, WX, WY, WW, WH, 22, C.win);
  roundRect(px, WX, WY, WW, WH, 22, C.winLine, 2);
  circle(px, WX + 30, WY + 30, 7, C.dot);
  circle(px, WX + 54, WY + 30, 7, C.dot);
  circle(px, WX + 78, WY + 30, 7, C.dot);
  const fname = fit('small', (String(s.g || '').split('/').pop() || 'snippet') + (s.e && !s.files ? s.e : ''), WW - 200);
  text(px, 'small', fname, WX + WW - 28 - measure('small', fname), WY + 37, C.dim);
  rect(px, WX + 2, WY + 60, WW - 4, 2, C.winLine);

  const LH = 31, top = WY + 62 + 40, GUT = 40;
  const maxRows = Math.floor((WY + WH - 18 - top) / LH) + 1;
  const { lines, more } = codeLines(s, maxRows);
  const cw = FONTS.code.glyphs['a'].a;
  const cols = Math.floor((WW - 28 - GUT - 24) / cw);
  for (let i = 0; i < Math.min(lines.length, maxRows); i++) {
    const base = top + i * LH;
    const num = String(i + 1);
    text(px, 'code', num, WX + 28 + GUT - 14 - measure('code', num), base, C.dim);
    let pen = WX + 28 + GUT;
    let used = 0;
    for (const [tok, col] of tokenize(lines[i], s.l)) {
      let t = tok;
      if (used + t.length > cols) t = t.slice(0, Math.max(0, cols - used - 1)) + '…';
      pen += text(px, 'code', t, pen, base, col);
      used += t.length;
      if (used >= cols) break;
    }
  }
  // pudar di bawah bila kode lebih panjang dari jendela
  if (more || lines.length > maxRows) {
    const fh = 90;
    for (let k = 0; k < fh; k++) {
      const a = Math.pow(k / fh, 1.4);
      for (let x = WX + 6; x < WX + WW - 6; x++) blend(px, x, WY + WH - fh + k - 4, C.win, a);
    }
  }
  return png(px);
}

module.exports = { render, W, H };
