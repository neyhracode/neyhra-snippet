# NeyhraSnippet

Frontend statis + 1 serverless function. Snippet baru → di-commit ke GitHub → Vercel redeploy otomatis.

```
public/index.html      frontend
api/publish.js         POST /api/publish  (wajib login, validasi + commit ke GitHub)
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

## Alur

Login → Publish → `/api/publish` (cek cookie sesi) → commit `data/snippets/<id>-<slug>.json` → Vercel build (`scripts/build.js`) → snippet muncul untuk semua orang (±30-60 detik).

## Dev lokal

```
npm i -g vercel
cp .env.example .env.local   # isi nilainya
vercel dev
```
