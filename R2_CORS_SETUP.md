# Konfigurasi CORS Cloudflare R2 untuk upload foto armada

Backend membuat presigned PUT URL, lalu browser mengunggah file langsung ke bucket R2. Karena upload PUT berasal dari browser, bucket R2 harus mengizinkan origin frontend.

Di Cloudflare Dashboard:
1. Buka **R2 Object Storage**.
2. Pilih bucket `jawil-jondil`.
3. Buka **Settings** → **CORS Policy**.
4. Pilih **Add CORS policy** dan masukkan aturan berikut.
5. Simpan perubahan.

```json
[
  {
    "AllowedOrigins": [
      "https://jawilnjondil.vercel.app",
      "https://jawilnjondil-kh7mxgdp1-miruuws-projects.vercel.app",
      "http://localhost:5173"
    ],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type", "Authorization", "*"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

Catatan:
- Origin preview di atas adalah domain deployment yang muncul pada error saat perbaikan dibuat. URL preview Vercel dapat berubah pada deployment berikutnya. Untuk pengujian paling stabil, buka domain utama `https://jawilnjondil.vercel.app`.
- Jika menggunakan URL preview lain, tambahkan URL preview tersebut secara persis ke `AllowedOrigins`.
- Jangan memasukkan garis miring di akhir origin.
- `R2_PUBLIC_URL` harus berupa domain publik bucket yang aktif, tanpa nama folder/key di belakangnya.
- CORS bucket diperlukan untuk akses browser ke R2. CORS backend API diatur terpisah pada `server/src/index.js`.
