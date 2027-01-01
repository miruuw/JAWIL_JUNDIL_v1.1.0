# JAWIL JUNDIL v1.1.0 — Travel & Rental

Pembaruan dari v1.0.1:
- Pembayaran Midtrans dihapus dari alur pemesanan. Pemesanan disimpan di MongoDB, kemudian browser membuka tautan WhatsApp langsung ke owner.
- Pesan WhatsApp berisi kode booking, identitas pelanggan, nomor WhatsApp aktif, armada, tanggal, rute, jumlah penumpang/kursi, estimasi harga, dan catatan.
- Dashboard owner memiliki penjelasan setiap kolom armada, CRUD (tambah, edit, nonaktifkan), unggah foto ke Cloudflare R2, dan pencatatan status/nominal/catatan pembayaran manual.
- Akun customer, owner, sopir, riwayat pesanan, jadwal dan pemeriksaan bentrok tetap tersedia.

## Kebutuhan
- Node.js 20 LTS atau lebih baru
- MongoDB Atlas / MongoDB
- Cloudflare R2 (opsional, khusus foto armada)
- Geoapify dan openrouteservice (untuk autocomplete lokasi dan rute jalan)
- Nomor WhatsApp owner

## 1. Backend
```bash
cd server
copy .env.example .env
npm install
npm run dev
```
Isi `server/.env`:
- `MONGO_URI`: connection string MongoDB.
- `JWT_SECRET`: string acak panjang, jangan dibagikan.
- `OWNER_NAME`, `OWNER_EMAIL`, `OWNER_PASSWORD`: akun owner awal.
- `CLIENT_URL`: alamat frontend lokal/deploy.

Backend berjalan di `http://localhost:5000`.

## 2. Frontend
Buka terminal kedua:
```bash
cd client
copy .env.example .env
npm install
npm run dev
```
Isi `client/.env`:
- `VITE_API_URL=http://localhost:5000/api`
- `VITE_OWNER_WHATSAPP=628xxxxxxxxxx` (format internasional, tanpa tanda +, spasi, atau strip).

Gunakan nomor WhatsApp bisnis/owner yang dapat menerima pesan pelanggan. Nomor ini merupakan konfigurasi publik di frontend.

## 3. Konfigurasi foto Cloudflare R2 (opsional)
1. Buat bucket di Cloudflare R2.
2. Buat R2 API token dengan izin Object Read & Write untuk bucket tersebut.
3. Masukkan ke `server/.env`: `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET`.
4. Atur `R2_PUBLIC_URL` ke domain publik bucket, misalnya domain R2.dev atau custom domain yang sudah diaktifkan. Jangan menaruh secret R2 di file frontend.
5. Atur CORS bucket R2 agar mengizinkan origin frontend (contoh lokal `http://localhost:5173`) untuk method `PUT`, header `Content-Type`, dan expose header yang diperlukan.
6. Restart backend. Owner kemudian dapat memilih foto JPG/PNG/WebP dari formulir armada. Maksimum dari antarmuka 8 MB.

Jika R2 belum dikonfigurasi, fitur lain tetap berjalan; unggah foto akan memberi pesan bahwa R2 belum dikonfigurasi.

## 4. Alur pemesanan WhatsApp
1. Pelanggan login/daftar lalu mengisi formulir.
2. Backend memvalidasi armada, harga, kapasitas, tanggal, dan bentrok jadwal.
3. Backend menyimpan booking di MongoDB dengan status `pending` dan `paymentMethod=whatsapp`.
4. Browser membuka WhatsApp dengan pesan yang sudah terisi. Pelanggan tetap harus menekan tombol **Kirim** di WhatsApp.
5. Owner mengonfirmasi ketersediaan, harga final, serta instruksi pembayaran secara manual. Setelah menerima pembayaran, owner dapat mencatat status, nominal diterima, dan catatan pembayaran pada dashboard.

Catatan: tautan WhatsApp tidak mengirim pesan secara otomatis. Pesan baru terkirim setelah pelanggan menekan tombol Kirim. Jika pelanggan menutup WhatsApp tanpa mengirim, data pesanan tetap tersimpan di dashboard owner.

## 5. Konfigurasi pencarian lokasi dan rute
Ikuti `MAPS_SETUP.md`. Tambahkan `GEOAPIFY_API_KEY` dan `OPENROUTESERVICE_API_KEY` pada `server/.env` lokal serta Environment Render. Keduanya tidak perlu dipasang di Vercel.

## 6. Deploy
- Frontend: Vercel, Root Directory `client`, Build `npm run build`, Output `dist`. Set `VITE_API_URL` dan `VITE_OWNER_WHATSAPP` pada environment Vercel.
- Backend: Render/Railway, Root Directory `server`, Start Command `npm start`. Set seluruh environment backend.
- MongoDB Atlas: atur network access secukupnya untuk backend hosting.

## Keamanan dan pemeriksaan
- Jangan unggah file `.env` ke GitHub atau membagikan isinya.
- Ganti password/secret yang pernah dibagikan atau ikut terunggah dalam arsip lama.
- Foto publik hanya boleh berisi gambar kendaraan yang memang boleh ditampilkan.
- Uji booking, bentrok tanggal, role akses, unggah R2, dan link WhatsApp di Sandbox/dev sebelum dipakai pelanggan.
- Sistem menyimpan booking sebelum membuka WhatsApp; status pembayaran tidak otomatis berubah hanya karena WhatsApp dibuka.
