# Cek Perangkat

Website statis + 2 Netlify Functions yang membaca spesifikasi browser & perangkat pengunjung:
layar, CPU, RAM (perkiraan), GPU (WebGL), jaringan, bahasa, dan — hanya setelah pengguna menekan
tombol dan memberi izin — lokasi, kamera, dan mikrofon. Semua pembacaan berjalan di browser;
tidak ada data yang dikirim sebelum pengguna menekan **Kirim laporan**.

## Struktur

```
cekperangkat/
├── public/
│   ├── index.html        # UI (Bahasa Indonesia)
│   ├── styles.css        # tema gelap, responsif
│   └── app.js            # logika pembacaan perangkat & sensor
├── netlify/functions/
│   ├── report.mjs        # GET/POST /api/report  (simpan laporan di Netlify Blobs)
│   └── location.mjs      # GET /api/location     (reverse geocoding Nominatim)
├── lib/report-store.mjs  # logika fungsi, bisa diuji tanpa runtime Netlify
├── test/server.test.mjs  # 10 test unit (node test, tanpa dependency)
├── scripts/dev-server.mjs# server lokal pengganti `netlify dev`
├── scripts/deploy.sh     # deploy otomatis
└── netlify.toml
```

## Yang dibaca halaman

| Kartu | Isi |
|---|---|
| Ringkasan | perangkat, layar, CPU, RAM, GPU, browser, bahasa, koneksi |
| Layar & tampilan | resolusi, DPR, resolusi fisik, orientasi, touch, dark mode, reduced-motion |
| Perangkat & sistem | jenis, platform, bahasa, zona waktu, status jaringan, pointer |
| CPU & memori | `hardwareConcurrency`, `deviceMemory` (perkiraan), heap JS |
| GPU & media | vendor/renderer WebGL, WebGL2, WebGPU, kamera, getDisplayMedia |
| Jaringan | tipe koneksi, downlink, RTT, saveData, online |
| Sensors & izin | lokasi, kamera, mikrofon (status izin), sensor lain yang didukung |
| Browser & bahasa | User-Agent, brand, vendor, languages, cookie, DNT, referrer, URL |
| Data tersimpan | jumlah item localStorage/sessionStorage/cookie + tombol hapus |

Lokasi ditampilkan sebagai koordinat + akurasi; kamera menampilkan pratinjau live dan bisa
menjepret foto ke canvas; mikrofon hanya membuka stream sebentar lalu langsung menutupnya.

## Menjalankan lokal

Butuh Node 18+.

```bash
cd cekperangkat
node scripts/dev-server.mjs        # http://localhost:8888
npm test                            # 10 test untuk /api/report & /api/location
```

Atau pakai Netlify CLI (devDependency sudah disiapkan):

```bash
npm install
npm run dev        # netlify dev
```

## Deploy ke Netlify

1. Install Netlify CLI (sudah ada di `devDependencies`):
   ```bash
   npm install
   npx netlify login          # atau set NETLIFY_AUTH_TOKEN
   ```
2. Inisialisasi & hubungkan site (sekali saja):
   ```bash
   npx netlify init
   ```
3. Deploy preview:
   ```bash
   npx netlify deploy
   ```
4. Deploy produksi:
   ```bash
   npx netlify deploy --prod
   ```

Atau satu perintah:

```bash
NETLIFY_AUTH_TOKEN=xxxx ./scripts/deploy.sh --prod
```

### Deploy lewat GitHub

Repo ini punya workflow `.github/workflows/deploy.yml`: setiap push ke `main` menjalankan
`npm test` lalu deploy produksi ke Netlify. Tambahkan dua secret di GitHub repo
(Settings → Secrets and variables → Actions):

| Secret | Isi |
|---|---|
| `NETLIFY_AUTH_TOKEN` | Personal access token Netlify (User settings → Applications → New access token) |
| `NETLIFY_SITE_ID` | Site ID Netlify (Site settings → General → Site details → Site ID) |

Untuk push project ke GitHub sekaligus:

```bash
gh auth login
./scripts/deploy-github.sh cek-perangkat          # buat repo + push
NETLIFY_AUTH_TOKEN=xxxx NETLIFY_SITE_ID=yyyy ./scripts/deploy-github.sh cek-perangkat --deploy
```

Konfigurasi `netlify.toml` sudah mengatur:
- publish directory `public`
- functions directory `netlify/functions` (bundler esbuild)
- rute `/api/report` dan `/api/location` lewat `export const config = { path: ... }` di masing-masing file function
- header keamanan (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`)

Tidak butuh build step dan tidak butuh database eksternal — laporan disimpan di
[Netlify Blobs](https://docs.netlify.com/blobs/overview/) store `cek-perangkat` yang tersedia
otomatis di semua site Netlify.

## API

| Method | Path | Keterangan |
|---|---|---|
| `POST` | `/api/report` | simpan laporan JSON (maks 200 KB, field asing dibuang), balas `{ ok, id }` |
| `GET` | `/api/report` | daftar laporan tersimpan `{ count, reports: [{id, etag}] }` |
| `GET` | `/api/report?id=...` | ambil satu laporan lengkap |
| `POST` | `/api/send-report` | kirim laporan ke email admin lewat Resend → `{ ok, id, to }` |
| `GET` | `/api/location?lat=..&lon=..` | reverse geocoding (Nominatim OSM) → `display_name`, `address` |

### Kirim laporan ke email

Tambahkan environment variable di Netlify (Site configuration → Environment variables):

| Variable | Wajib | Isi |
|---|---|---|
| `RESEND_API_KEY` | ya | API key dari https://resend.com/api-keys |
| `REPORT_TO` | tidak | default `malvynloser@gmail.com` |
| `REPORT_FROM` | tidak | default `Cek Perangkat <onboarding@resend.dev>` — untuk kirim ke email selain pemilik akun Resend, verifikasi domain di Resend dulu |
| `REPORT_SUBJECT` | tidak | default `Laporan Cek Perangkat` |

Tanpa `RESEND_API_KEY`, tombol **Kirim laporan** tetap menyimpan laporan ke Netlify Blobs dan hanya bagian email yang gagal (dengan pesan jelas di UI).

## Catatan

- Kamera/mikrofon/lokasi hanya jalan di HTTPS atau `localhost` (persyaratan browser).
- Halaman meminta izin lewat dialog standar browser (`getUserMedia`, `getCurrentPosition`);
  tidak ada permintaan izin yang disembunyikan.
- Data yang tersimpan di Netlify Blobs bisa dihapus lewat Netlify dashboard (tab Blobs).
