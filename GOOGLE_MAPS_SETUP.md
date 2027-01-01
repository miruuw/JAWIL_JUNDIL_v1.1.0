# Aktivasi Google Maps untuk JAWIL JUNDIL

Autocomplete lokasi dan estimasi jarak membutuhkan Google Maps Platform. Kode aplikasi sudah memanggil Places API (New) dan Routes API dari backend agar API key tidak dikirim ke browser.

## 1. Pilih project Google Cloud

Gunakan project yang sama untuk kedua API dan API key. Pastikan project memiliki Billing Account aktif. Jika Google Cloud menampilkan permintaan prepayment atau billing belum aktif, selesaikan proses billing langsung di Google Cloud Console. Aktivasi API saja tidak dapat melewati persyaratan billing.

## 2. Aktifkan API

Buka APIs & Services → Library, lalu cari dan aktifkan:

- Places API (New)
- Routes API

Pastikan keduanya muncul pada APIs & Services → Enabled APIs & services.

## 3. Buat API key khusus backend

Buka APIs & Services → Credentials → Create credentials → API key.

Untuk key ini:

- API restrictions: Restrict key, pilih Places API (New) dan Routes API.
- Application restrictions: jangan pilih HTTP referrer karena request dilakukan oleh backend Render, bukan browser. Gunakan IP restriction hanya jika alamat egress server benar-benar tetap dan sudah diketahui.
- Simpan key sebagai rahasia. Jangan commit ke GitHub dan jangan menaruhnya di `client/.env`.

## 4. Isi environment backend

Di `server/.env` lokal dan Render → Environment, isi:

```env
GOOGLE_MAPS_API_KEY=PASTE_API_KEY_DI_SINI
```

Restart backend lokal dan lakukan redeploy/restart service Render setelah menambahkan variable.

## 5. URL API frontend

Untuk Vercel, pastikan Project Settings → Environment Variables berisi:

```env
VITE_API_URL=https://jawil-jundil-api.onrender.com/api
```

Untuk pengembangan di komputer yang sama:

```env
VITE_API_URL=http://localhost:5000/api
```

Jika frontend dibuka dari perangkat lain di jaringan lokal, gunakan IP LAN komputer server, misalnya `http://192.168.101.13:5000/api`.

## 6. Uji fitur

Buka halaman booking, ketik minimal tiga karakter di kolom Penjemputan atau Tujuan, lalu tunggu rekomendasi. Pilih salah satu hasil. Isi kedua lokasi dan pilih armada yang tarif per kilometernya sudah diatur owner. Sistem kemudian meminta estimasi rute jalan.

## Pemecahan masalah

- `Google Maps Places API belum dikonfigurasi di backend`: variable `GOOGLE_MAPS_API_KEY` belum ada pada backend yang sedang digunakan.
- `Google menolak akses Places API`: periksa Places API (New), billing, API restrictions, dan apakah key dipasang pada project yang sama.
- `Google menolak Routes API`: periksa Routes API, billing, serta API restrictions.
- `Tidak bisa menghubungi server`: periksa `VITE_API_URL`, status Render, dan CORS.
- Setelah mengubah environment Vercel, lakukan redeploy frontend. Setelah mengubah environment Render, restart/redeploy backend.
