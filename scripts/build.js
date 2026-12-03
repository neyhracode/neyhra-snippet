// Dijalankan Vercel saat build: gabungkan semua data/snippets/*.json -> public/snippets.json
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', 'data', 'snippets');
const out = path.join(__dirname, '..', 'public', 'snippets.json');

const list = [];
for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
  if (!f.endsWith('.json')) continue;
  try {
    const s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (s && typeof s === 'object' && s.id && s.t && (s.code || Array.isArray(s.files))) list.push(s);
    else console.warn('skip (invalid shape):', f);
  } catch (e) {
    console.warn('skip (bad json):', f);
  }
}
list.sort((a, b) => b.id - a.id); // terbaru dulu

fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, JSON.stringify(list));
console.log('built public/snippets.json with ' + list.length + ' snippet(s)');
