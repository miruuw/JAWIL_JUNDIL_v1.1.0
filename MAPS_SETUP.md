# Konfigurasi pencarian lokasi dan rute JAWIL JUNDIL

Aplikasi memakai Geoapify untuk autocomplete alamat dan openrouteservice untuk menghitung jarak jalan. Kedua API key hanya disimpan di backend. Jangan menaruh key pada `client/.env` atau mengunggah file `.env` ke GitHub.

## 1. Geoapify
1. Buka https://myprojects.geoapify.com/ dan buat akun/proyek.
2. Salin API key dari bagian API Keys.
3. Simpan sebagai `GEOAPIFY_API_KEY` di `server/.env` dan Environment Render.
4. API yang dipakai: Address Autocomplete (`/v1/geocode/autocomplete`), dibatasi ke Indonesia (`countrycode:id`).

## 2. openrouteservice
1. Buka https://openrouteservice.org/dev/#/signup dan buat akun.
2. Buat/salin API key dari dashboard developer.
3. Simpan sebagai `OPENROUTESERVICE_API_KEY` di `server/.env` dan Environment Render.
4. API yang dipakai: Directions API profil `driving-car`.

## 3. Environment backend
Tambahkan dua variable berikut pada `server/.env` lokal dan Render → Environment:

```env
GEOAPIFY_API_KEY=isi_api_key_geoapify
OPENROUTESERVICE_API_KEY=isi_api_key_openrouteservice
```

Jangan menambahkan kedua key ini ke Vercel karena permintaan provider dilakukan dari server. Setelah mengubah Environment Render, lakukan redeploy/restart service.

## 4. Cara kerja
1. Pelanggan mengetik minimal 3 karakter lalu memilih salah satu rekomendasi.
2. Aplikasi menyimpan label dan koordinat lokasi terpilih. Jika teks diedit lagi, koordinat lama dihapus sampai pelanggan memilih rekomendasi baru.
3. Backend mengirim koordinat `[longitude, latitude]` ke openrouteservice untuk menghitung rute kendaraan.
4. Estimasi satu arah dan pergi-pulang dihitung menggunakan tarif per kilometer dan tarif minimum armada dari database.
5. Booking menyimpan label lokasi, koordinat, jarak, tarif, dan estimasi saat transaksi dibuat.

## 5. Catatan kuota dan atribusi
Paket gratis kedua layanan memiliki batas penggunaan dan dapat berubah. Pantau dashboard masing-masing penyedia. Antarmuka menampilkan atribusi Geoapify, OpenStreetMap, dan openrouteservice. Untuk informasi terbaru, lihat dokumentasi resmi:
- https://apidocs.geoapify.com/docs/geocoding/address-autocomplete/
- https://giscience.github.io/openrouteservice/api-reference/endpoints/directions/requests-and-return-types
