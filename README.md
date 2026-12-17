# NeyhraSnippet

Frontend statis + 1 serverless function. Snippet baru → di-commit ke GitHub → Vercel redeploy otomatis.

```
public/index.html      frontend
api/publish.js         POST /api/publish  (wajib login, validasi + commit ke GitHub)
api/views.js           counter views (Upstash Redis)
api/auth.js            login Google & GitHub (OAuth) + /api/auth/me + logout
api/_lib/session.js    cookie sesi bertanda tangan HMAC (tanpa database)
scripts/build.js       gabungkan data/snippets/*.json -> public/snippets.json saat build
data/snippets/         tempat snippet user tersimpan (1 file JSON per snippet)
```

## Setup

1. Buat repo GitHub, push seluruh isi folder ini.
2. GitHub → Settings → Developer settings → Fine-grained tokens → Generate:
   - Repository access: hanya repo ini
   - Permissions: **Contents → Read and write**
3. Vercel → Add New Project → import repo tadi (Framework: Other, biarkan setting lain; `vercel.json` sudah mengatur build).
4. Vercel → Settings → Environment Variables:
   - `GITHUB_TOKEN`  = token dari langkah 2
   - `GITHUB_OWNER`  = username/org GitHub
   - `GITHUB_REPO`   = nama repo
   - `GITHUB_BRANCH` = `main` (branch yang dipantau Vercel)
5. Setup login (lihat bagian **Login** di bawah), lalu redeploy sekali supaya env var terbaca. Selesai.

## Login (Google & GitHub)

Publish sekarang wajib login. Nama author di snippet diambil dari akun (GitHub: username, Google: nama).
Email tidak disimpan; ID user disimpan dalam bentuk hash.

Ganti `https://DOMAIN` di bawah dengan domain production kamu (sama persis dengan `APP_URL`).

**Google**
1. https://console.cloud.google.com/apis/credentials → Create credentials → OAuth client ID → Web application
2. Authorized redirect URI: `https://DOMAIN/api/auth/google/callback`
3. (OAuth consent screen: isi nama app, lalu Publish app supaya bisa dipakai semua orang)
4. Salin Client ID & Secret

**GitHub** (ini OAuth App, bukan token di langkah 2)
1. GitHub → Settings → Developer settings → OAuth Apps → New OAuth App
2. Homepage URL: `https://DOMAIN`
3. Authorization callback URL: `https://DOMAIN/api/auth/github/callback`
4. Generate a new client secret, salin Client ID & Secret

**Env var tambahan di Vercel**

```
SESSION_SECRET=<string acak >= 32 karakter>   # contoh: openssl rand -base64 48
APP_URL=https://DOMAIN
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
OAUTH_GITHUB_CLIENT_ID=...
OAUTH_GITHUB_CLIENT_SECRET=...
```

Catatan: nama env GitHub OAuth sengaja `OAUTH_GITHUB_*` supaya tidak tertukar dengan `GITHUB_TOKEN`/`GITHUB_OWNER` untuk commit.
Preview deployment (URL `*-xxx.vercel.app`) tidak akan bisa login karena redirect URI harus terdaftar persis; test login di domain production.

## Views counter

Views dihitung di Upstash Redis (gratis untuk skala kecil). Tanpa setup ini, angka views disembunyikan.

1. Vercel → project → **Storage** → Create / Connect → **Upstash for Redis** (Marketplace) → hubungkan ke project ini.
2. Env var `SNIPPETRADISH_KV_REST_API_URL` dan `SNIPPETRADISH_KV_REST_API_TOKEN` ditambahkan otomatis (sesuai prefix `SNIPPETRADISH_KV` yang dipilih saat connect). Nama default `KV_REST_API_*` dan `UPSTASH_REDIS_REST_*` tetap didukung sebagai cadangan.
3. Redeploy sekali.

Aturan hitung: 1 view per pengunjung (hash IP + user-agent) per snippet per 6 jam. Seed/contoh bawaan juga mulai dari 0.

## Jelaskan dengan AI (placeholder)

Tombol + panel hasil sudah jadi di halaman detail. Yang perlu kamu isi cuma `public/ai.js` (`window.NeyhraAI.explain(ctx, opts)`),
kontrak input/output dan contoh pemanggilan server ada di komentar file itu. `api/explain.js` adalah stub server (balas 501)
untuk tempat menaruh API key AI di env var. Set `requireLogin: true` di `ai.js` kalau mau fitur ini khusus user yang login.

## Halaman profil publik

Setiap developer punya halaman sendiri di `https://DOMAIN/u/<username>` (bisa dibuka siapa saja, tanpa login).

- Username: GitHub → login GitHub (`/u/neyhra-dev`). Google → nama + 4 karakter hash id (`/u/budi-santoso_9f3a`); tanda `_` memastikan handle Google tidak bisa ditiru akun GitHub.
- Dihitung oleh `api/_lib/handle.js` (server) dan `handleOf()` di `public/index.html` (client); algoritmanya harus tetap sama. Snippet baru menyimpan field `u`, snippet lama dihitung ulang dari `by/prov/uid`, jadi tidak perlu migrasi.
- `vercel.json` me-rewrite `/u/:username` ke `index.html`; render profil dilakukan di client dari `snippets.json`.
- Menu **Profile** di header tetap berupa kartu kecil, ditambah link + tombol "Lihat halaman" ke halaman publik. Nama author di halaman detail snippet juga mengarah ke profilnya.
- Batasan: tanpa database, jadi user yang belum punya snippet belum punya halaman publik (pemilik tetap bisa membuka halamannya sendiri).

## Edit snippet

Pemilik snippet melihat tombol **Edit** di halaman detail (user lain tidak). Form "Create" dipakai ulang dalam mode edit
(tipe single/project dikunci). Simpan → `PUT /api/publish` dengan `id`:

- Server mencari `data/snippets/<id>-*.json` di GitHub, memastikan `uid` snippet == `uid` di cookie sesi (kalau beda → 403), lalu commit ulang file yang sama.
- Yang diubah: judul, bahasa, tag, deskripsi, isi kode/file. Yang tetap: `id`, author, tanggal buat, views. Field `ed` mencatat tanggal edit terakhir.
- Tampilan langsung ter-update di tab yang sedang dibuka; user lain melihatnya setelah Vercel selesai redeploy (±30-60 detik).
- Snippet lama yang tidak punya field `uid` tidak bisa diedit (tidak ada bukti kepemilikan).

## Snippet NSFW (wajib login)

Snippet NSFW hanya bisa dilihat user yang sudah login. Ditandai dengan checkbox **Konten dewasa (NSFW)** di form publish/edit
(field `nsfw: true` + tag `NSFW` otomatis), atau cukup beri tag `nsfw` (huruf besar/kecil bebas). Snippet lama yang sudah bertag `Nsfw` otomatis ikut terkunci.

- **Data dipisah saat build** (`scripts/build.js`): SFW → `public/snippets.json` (statis, publik); NSFW → `api/_lib/nsfw.json` (tidak dilayani statis, hanya dibaca fungsi server). Jadi tidak ada cara membaca kodenya tanpa lewat cek login.
- `GET /api/snippets` → daftar snippet; NSFW hanya ikut kalau cookie sesi valid. Dipakai beranda, explore, profil, dan detail. `GET /api/snippets?id=` untuk satu snippet (NSFW tanpa login → 401).
- Buka langsung `/snippets/<id>` milik snippet NSFW tanpa login → `api/page.js` tetap membalas 200 dengan meta generik (`noindex`, tanpa judul/kode). Frontend cek `/api/snippets?id=`; kalau 401 tampil halaman peringatan **18+** dengan tombol *Sign in untuk melihat* (isi snippet tidak pernah dikirim). Setelah login (`api/auth.js` menyimpan `next` di cookie state) user dikembalikan ke snippet tadi. Hanya path `/snippets/<angka>` yang diterima sebagai `next`. Di beranda/explore/profil snippet NSFW tetap tidak muncul untuk yang belum login.
- Tidak muncul di `sitemap.xml`, `/og/<id>.png` (gambar default), meta/noscript crawler, maupun profil publik untuk pengunjung yang belum login. Respons yang bergantung login memakai `Cache-Control: private, no-store`.
- Logout membersihkan snippet NSFW dari tab yang sedang terbuka.
- `/embed/<id>` snippet NSFW menampilkan pesan "butuh login" (cookie sesi tidak ikut di iframe lintas-situs).

### Pengaturan tampilan NSFW (per perangkat)

- Di **Settings → Konten dewasa (NSFW)** ada switch untuk menampilkan/menyembunyikan snippet NSFW. Default **mati**. Disimpan di `localStorage` (`nh-nsfw`), jadi berlaku per browser.
- Menyalakannya butuh login, lalu muncul dialog konfirmasi: pengingat 18+ / tanggung jawab sendiri / jangan dibuka di tempat umum, dan tombol **Aktifkan** baru bisa ditekan setelah **10 detik** (`NS_WAIT` di `api/_lib/index.html`).
- Kalau mati, snippet NSFW disaring di sisi klien (beranda, explore, profil). Membuka URL snippet NSFW saat login tapi switch mati menampilkan halaman peringatan dengan tombol *Open settings*; setelah diaktifkan halaman langsung terbuka.
- Logout otomatis mematikan switch ini (aman untuk perangkat bersama). Cek login di server tetap jadi pengaman utama, switch ini hanya lapisan tambahan di sisi tampilan.
- Catatan: file di `data/snippets/` tetap ada di repo. Kalau repo GitHub-nya **public**, kodenya bisa dibaca di GitHub; jadikan repo **private** kalau ingin benar-benar tertutup.

## Alur

Login → Publish → `/api/publish` (cek cookie sesi) → commit `data/snippets/<id>-<slug>.json` → Vercel build (`scripts/build.js`) → snippet muncul untuk semua orang (±30-60 detik).

## Dev lokal

```
npm i -g vercel
cp .env.example .env.local   # isi nilainya
vercel dev
```

## Meta tag & Open Graph (preview link)

- `api/_lib/meta.js` membuat blok `<head>` (title, description, keywords, author, canonical, Open Graph, Twitter Card, JSON-LD) di antara penanda `<!--META:START-->` … `<!--META:END-->` di `public/index.html`.
- Beranda (`/`) ditulis saat build oleh `scripts/build.js`. Halaman lain (`/snippets/:id`, `/u/:username`, `/snippets`, `/contact`) disajikan `api/page.js` (lewat rewrite di `vercel.json`) supaya crawler WhatsApp/Discord/Telegram/Facebook/X yang tidak menjalankan JavaScript tetap melihat meta yang benar.
- Halaman detail snippet otomatis berisi **nama snippet, nama pembuat (`by`), bahasa, tag, dan potongan kode** (±8 baris pertama) di `og:description`, `twitter:description`, dan JSON-LD.
- Gambar preview: `public/og-image.png` (1200×630). Ganti file ini untuk mengubah gambar.
- Set env `APP_URL=https://DOMAIN` agar URL canonical/`og:image` memakai domain sendiri (tanpa itu dipakai domain production Vercel / host request).
- Cache preview di platform sosial bersifat lama; setelah deploy, paksa refresh lewat Facebook Sharing Debugger / Post Inspector.

### Gambar OG per snippet

`/og/<id>.png` (api/og.js + api/_lib/ogimage.js) menggambar 1200×630 PNG berisi judul, bahasa, tag, nama pembuat, dan cuplikan kode berwarna.
Tanpa dependency/browser: teks diambil dari atlas glyph `api/_lib/og-fonts.json` (dibuat dari font Inter + DejaVu Sans Mono), PNG di-encode dengan zlib bawaan Node.
Hasil di-cache CDN 1 hari. Karakter di luar ASCII (emoji, dll) tampil sebagai `?` di gambar.

## Google Search (SEO)

1. Set env di Vercel: `APP_URL=https://DOMAIN` (wajib; dipakai canonical, sitemap, robots, og:image). Pakai domain sendiri, bukan `*.vercel.app` preview.
2. Redeploy → `build.js` membuat `public/robots.txt` dan `public/sitemap.xml` (beranda, /snippets, /contact, tiap snippet, tiap profil) otomatis tiap build.
3. https://search.google.com/search-console → Add property → pilih **URL prefix** (`https://DOMAIN`) → metode verifikasi **HTML tag**. Salin isi `content` lalu set env `GOOGLE_SITE_VERIFICATION=<kode>` dan redeploy → klik Verify.
4. Search Console → Sitemaps → kirim `sitemap.xml`. Opsional: URL Inspection → Request indexing untuk beranda dan beberapa snippet.
5. Snippet yang tidak ada mengembalikan status 404 + noindex; `/api/*` dan `/embed/*` tidak diindeks.

Catatan: indeks Google butuh beberapa hari. Konten snippet dimuat via JavaScript (`/snippets.json`); Googlebot menjalankan JS, tapi title/description/canonical per snippet sudah dikirim server-side supaya aman.

## Halaman legal

`/privacy` (Kebijakan Privasi) dan `/terms` (Ketentuan Layanan) adalah section di `api/_lib/index.html`, dilayani lewat rewrite `vercel.json` → `api/page.js` (meta sendiri) dan masuk sitemap. Isinya singkat: tanggung jawab konten sepenuhnya di pengguna, situs hanya menyediakan alat dan tempat berbagi. Teks ini draf umum, bukan nasihat hukum; sesuaikan dengan kondisimu.

## Fitur tambahan

- `ADMIN_USERS` (env Vercel): username GitHub admin, dipisah koma. Admin bisa menghapus snippet & komentar siapa pun.
- Star & komentar memakai Upstash Redis yang sama dengan views. Tanpa Redis, keduanya disembunyikan.
- Bookmark disimpan di browser masing-masing.
- Raw: `/raw/<id>` (project: `?file=path`). Link baris: klik nomor baris.
