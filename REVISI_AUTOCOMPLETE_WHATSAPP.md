# Revisi autocomplete lokasi dan WhatsApp

## Perubahan
- Setelah customer memilih rekomendasi Geoapify, dropdown langsung ditutup dan pencarian autocomplete tidak dijalankan ulang untuk teks pilihan yang sama.
- Jika customer mengedit teks lokasi setelah memilih rekomendasi, pilihan koordinat lama tetap dibersihkan melalui handler form yang sudah ada.
- Tab WhatsApp kosong dibuka langsung dari interaksi submit, sebelum request booking asynchronous, untuk mengurangi risiko diblokir browser. Setelah booking berhasil, tab diarahkan ke chat owner dengan pesan berisi detail booking. Jika penyimpanan gagal, tab kosong ditutup.
- Tombol submit menampilkan status yang lebih jelas dan tetap menunggu estimasi rute valid karena backend mewajibkan data jarak dan tarif yang tervalidasi.

## Catatan konfigurasi
Pastikan `VITE_OWNER_WHATSAPP` di `client/.env` dan Environment Variables Vercel diisi nomor WhatsApp owner format internasional tanpa `+`, spasi, atau tanda baca, misalnya `62812xxxxxxx`. Setelah mengubah variabel Vite, jalankan ulang dev server atau redeploy Vercel.

Pastikan `GEOAPIFY_API_KEY` dan `OPENROUTESERVICE_API_KEY` tersedia pada `server/.env` dan Render Environment. Jika pesan "Rute jalan tidak ditemukan" tetap muncul, periksa kedua API key dan log Render; tombol booking memang belum dapat digunakan sebelum rute valid didapatkan.

## Pemeriksaan
Perubahan kode sudah ditinjau. Build Vite belum dapat dijalankan di lingkungan pemeriksaan karena `npm ci` mengalami timeout saat mengunduh dependensi. Jalankan `npm install` lalu `npm run build` di folder `client` sebelum deploy.
