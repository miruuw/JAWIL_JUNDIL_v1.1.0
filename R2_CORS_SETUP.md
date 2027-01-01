# Cloudflare R2 — konfigurasi foto armada

Upload foto armada sekarang dilakukan melalui backend Express (`PUT /api/owner/uploads/direct`). Browser tidak lagi mengirim PUT langsung ke bucket R2, sehingga kegagalan preflight CORS bucket tidak lagi menghalangi proses upload. Backend menyimpan file ke bucket menggunakan kredensial R2 yang hanya berada di environment backend.

## Yang wajib aktif di Cloudflare

1. Buka Cloudflare Dashboard → **R2 Object Storage** → bucket `jawil-jondil`.
2. Buka **Settings** → **Public access**.
3. Aktifkan **Public Development URL** (atau gunakan custom domain publik yang sudah dikonfigurasi).
4. Pastikan nilai `R2_PUBLIC_URL` pada backend lokal dan Render sama dengan base URL publik yang ditampilkan Cloudflare, tanpa slash di akhir.

CORS bucket tidak diperlukan untuk upload langsung browser karena proses upload sekarang melewati API. Untuk menampilkan gambar dengan elemen `<img>`, URL bucket harus dapat diakses secara publik.

## CORS backend API

CORS API diatur pada `server/src/index.js` untuk localhost, IP LAN `192.168.101.x:5173`, domain utama Vercel, dan preview Vercel proyek ini. Jika memakai domain frontend baru, tambahkan origin tersebut di `allowedOrigins` dan deploy ulang backend.

## Batas upload

Format yang diterima: JPG/JPEG, PNG, WebP. Ukuran maksimal 8 MB.
