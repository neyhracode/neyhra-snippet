// Handle publik untuk URL profil: /u/<handle>
// - GitHub : login GitHub (huruf kecil, unik di GitHub)
// - Google : slug nama + "_" + 4 char hash id (underscore tidak boleh ada di login GitHub,
//            jadi handle Google tidak mungkin bentrok / ditiru oleh akun GitHub)
// Algoritma yang sama dipakai di public/index.html (handleOf) supaya snippet lama
// (yang belum punya field "u") tetap bisa dipetakan ke halaman profil.
const slug = (t, max) =>
  String(t || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/, '');

function handleFor(prov, name, uid) {
  if (prov === 'github') {
    const h = slug(name, 39);
    if (h) return h;
  }
  return (slug(name, 30) || 'user') + '_' + String(uid || '').slice(0, 4);
}

// ADMIN_USERS="loginGithub,lainnya" -> boleh menghapus snippet & komentar siapa pun.
function isAdmin(user) {
  const list = String(process.env.ADMIN_USERS || '').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);
  return !!user && list.includes(handleFor(user.prov, user.name, user.uid));
}

module.exports = { handleFor, isAdmin };
