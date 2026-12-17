// GET /api/config — kontak (GitHub/WhatsApp/Email) dari env var, dipakai halaman Contact.
// Env: CONTACT_EMAIL, CONTACT_WHATSAPP (format bebas: 62812…, +62 812…, atau 62812…),
//      CONTACT_GITHUB (username atau URL lengkap).
// Semua opsional: channel yang kosong disembunyikan dari halaman Contact & footer.
// Contoh .env ada di .env.example.

function waHref(raw) {
  const digits = String(raw).replace(/\D/g, ''); // +62 812-3456-789 -> 628123456789
  return digits ? `https://wa.me/${digits}` : '';
}

function ghHref(raw) {
  const v = String(raw).trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v)) return v;
  return `https://github.com/${v.replace(/^@/, '')}`;
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const email = String(process.env.CONTACT_EMAIL || '').trim();
  const waRaw = String(process.env.CONTACT_WHATSAPP || '').trim();
  const ghRaw = String(process.env.CONTACT_GITHUB || '').trim();

  return res.status(200).json({
    email: email ? `mailto:${email}` : null,
    emailDisplay: email || null,
    whatsapp: waRaw ? waHref(waRaw) : null,
    whatsappDisplay: waRaw || null,
    github: ghRaw ? ghHref(ghRaw) : null,
    githubDisplay: ghRaw ? (ghRaw.replace(/^https?:\/\/github\.com\//i, '').replace(/^@/, '') || ghRaw) : null,
  });
};
