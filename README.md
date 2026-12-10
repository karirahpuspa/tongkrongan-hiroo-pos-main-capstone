# Tongkrongan Hiroo POS

Aplikasi Point of Sale untuk kafe Tongkrongan Hiroo, dengan pengelolaan kasir, pesanan, reservasi, shift, menu, akun, laporan analitik dan Asisten AI.

## Teknologi dan arsitektur

| Bagian | Teknologi | Port lokal |
| --- | --- | --- |
| FS Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, Axios | 3000 |
| FS Backend | Node.js, Express 4, mysql2, Joi, JWT dan bcrypt | 4000 |
| DS | Python, FastAPI, Pandas, analitik penjualan | 8000 |
| AE | Python, FastAPI, Machine Learning, Google Gemini | 8001 |
| Database | MySQL / MariaDB | 3306 |

Frontend mengakses REST API FS. Backend mengakses database, DS dan AE. AE juga menggunakan DS sebagai sumber analitik. Kunci layanan disimpan di server, bukan frontend.

## Struktur folder

```text
tongkrongan-hiroo-pos-main-capstone/
├── AE_CAPSTONE/
│   ├── ae_api/
│   ├── models/
│   ├── training/
│   └── README.md
├── DS_CAPSTONE/
│   ├── ds_api/
│   ├── data/
│   ├── notebooks/
│   ├── outputs/
│   ├── src/
│   └── README.md
├── FS_CAPSTONE/
│   ├── client/
│   ├── server/
│   ├── database/
│   └── docs/
├── .gitignore
├── DATA_MENU_HIROO.md
├── PRD_AE.md
├── SRS.md
└── README.md
```

## Prasyarat

- Git, Node.js 22 (lingkungan yang telah diuji), npm dan Python 3.12.
- MySQL/MariaDB berjalan pada port yang dikonfigurasi.
- Database dengan skema pada `FS_CAPSTONE/database/schema.sql`.
- Akun database aplikasi dengan izin baca/tulis yang diperlukan dan akun DS dengan izin SELECT.
- API key Gemini untuk fitur generatif.

## Cara menjalankan (lokal, Windows PowerShell)

Clone repository utama, lalu buka folder root di VS Code.

```powershell
git clone https://github.com/karirahpuspa/tongkrongan-hiroo-pos-main-capstone.git
cd tongkrongan-hiroo-pos-main-capstone
```

### Persiapan database dan environment

Gunakan database yang sudah tersedia atau siapkan database baru secara terpisah mengikuti skema dan dokumentasi. Jangan menjalankan seed pada database berisi data yang ingin dipertahankan.

Buat `.env` dari `.env.example` hanya jika `.env` belum ada. Isi kredensial masing-masing secara lokal. Jangan menyalin kredensial ke Git.

- FS Backend: `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `JWT_SECRET`, `CORS_ORIGIN`.
- FS Frontend: `VITE_API_URL=http://localhost:4000` (tanpa `/api/v1`).
- DS: `DS_DATA_SOURCE=demo_db` untuk pengujian database demo, `DB_ENGINE=mysql`, konfigurasi database dan `DS_API_KEY`.
- AE: `AE_RUNTIME_MODE=demo_db`, `AE_API_KEY`, `DS_API_URL=http://127.0.0.1:8000`, `DS_API_KEY`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_TIMEOUT_SEC`.
- FS Backend: `AI_SERVICE_URL=http://127.0.0.1:8001`, `AI_SERVICE_KEY` sama dengan `AE_API_KEY`; `DS_API_URL=http://127.0.0.1:8000`, `DS_API_KEY` sama dengan DS.
- Gunakan database yang sama untuk FS dan DS pada pengujian integrasi. Mode demo tidak boleh dianggap sebagai data penjualan produksi.

Buat JWT secret unik menggunakan:

```powershell
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

### Terminal 1 — Data Science

Dari root repository:

```powershell
cd DS_CAPSTONE
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m uvicorn ds_api.main:app --host 127.0.0.1 --port 8000
```

Lihat [README DS](DS_CAPSTONE/README.md) untuk pilihan sumber data dan dependensi. Jika lingkungan baru tidak memiliki data zona waktu, pasang `tzdata`.

### Terminal 2 — AI Engineering

Dari root repository:

```powershell
cd AE_CAPSTONE
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe -m pip install -r requirements-ml.txt
.\.venv\Scripts\python.exe -m pip check
.\.venv\Scripts\python.exe -m uvicorn ae_api.main:app --host 127.0.0.1 --port 8001 --reload
```

Lihat [README AE](AE_CAPSTONE/README.md) untuk konfigurasi model, dependensi, dan Gemini. Jika diperlukan, pasang `tzdata` pada lingkungan Windows.

### Terminal 3 — Full Stack Backend

Dari root repository:

```powershell
cd FS_CAPSTONE/server
npm ci
npm run dev
```

### Terminal 4 — Full Stack Frontend

Dari root repository:

```powershell
cd FS_CAPSTONE/client
npm ci
npm run dev
```

Buka http://localhost:3000. Untuk instalasi yang sudah selesai, tidak perlu mengulang pembuatan virtual environment atau instalasi dependensi setiap kali menjalankan server.

### Cek cepat

- FS: `http://localhost:4000/api/v1/health`
- AE: `http://127.0.0.1:8001/health`
- DS: `http://127.0.0.1:8000/openapi.json` untuk memeriksa layanan dan daftar endpoint.
- Uji login, transaksi, reservasi, shift, laporan DS dan Asisten AI.

## Akun awal (seed)

`npm run seed` bersifat destruktif: menghapus dan membuat ulang database beserta data awal. Hanya gunakan pada database pengembangan baru yang memang boleh dihapus, setelah memeriksa nama database dan membuat backup. Kata sandi akun awal dikonfigurasi melalui `SEED_OWNER_PASSWORD` dan `SEED_CASHIER_PASSWORD`. Gunakan kata sandi unik dan kuat. Untuk database yang sudah memiliki akun, gunakan akun yang tersedia tanpa seed ulang.

## Build dan deployment

Dari `FS_CAPSTONE/client`:

```powershell
npx --no-install tsc --noEmit
npm run build
```

Output Vite berada di `FS_CAPSTONE/client/dist`. Dari `FS_CAPSTONE/server`, gunakan `npm start` untuk menjalankan backend tanpa nodemon.

Deployment membutuhkan database persisten, konfigurasi URL layanan dan environment production, HTTPS, pengaturan cookie/CORS yang sesuai, serta penyimpanan foto menu yang persisten. Jangan gunakan URL localhost laptop untuk komunikasi antar layanan yang di-host terpisah. Jangan gunakan data demo, akun bawaan, atau kredensial yang pernah terekspos untuk operasional Owner.

---

## Peran Pengguna

| Peran | Hak akses |
| --- | --- |
| **owner** | Semua fitur: laporan, kelola menu, kelola akun, Asisten AI, melihat semua pesanan, koreksi pesanan, menutup paksa shift milik orang lain (wajib catatan) |
| **cashier** | Kasir, pesanan aktif, riwayat shift berjalan, reservasi, tutup kasir milik sendiri |

Aturan shift: hanya ada **satu shift terbuka** pada satu waktu. Shift hanya bisa ditutup oleh pemiliknya atau owner.

---

## Dokumentasi API

Semua endpoint berada di bawah awalan **`/api/v1`**. Alamat lengkap contoh: `http://localhost:4000/api/v1/menus`.

### Format respons

Berhasil:

```json
{ "success": true, "data": { } }
```

Gagal:

```json
{ "success": false, "message": "Keterangan error dalam Bahasa Indonesia." }
```

| Kode | Arti |
| --- | --- |
| 200 / 201 | Berhasil |
| 400 | Data tidak valid (gagal validasi Joi) |
| 401 | Belum login atau sesi tidak berlaku |
| 403 | Peran tidak diizinkan |
| 404 | Data atau endpoint tidak ditemukan |
| 409 | Konflik (misalnya sudah ada shift terbuka) |
| 500 | Kesalahan server |

### Autentikasi

Login mengirim cookie `httpOnly` berisi JWT. Klien harus mengirim cookie itu pada setiap permintaan (Axios: `withCredentials: true`; Postman mengelola cookie otomatis). Akun yang dinonaktifkan atau diubah perannya langsung berlaku pada permintaan berikutnya, karena status akun dicek ulang ke database.

| Method | Endpoint | Akses | Fungsi |
| --- | --- | --- | --- |
| GET | `/health` | Publik | Cek server dan database |
| POST | `/auth/login` | Publik | Login (`username`, `password`) |
| POST | `/auth/logout` | Publik | Hapus cookie sesi |
| GET | `/auth/me` | Login | Data pengguna yang sedang login |

### Menu

| Method | Endpoint | Akses | Fungsi |
| --- | --- | --- | --- |
| GET | `/menus` | owner, cashier | Daftar menu |
| POST | `/menus` | owner | Tambah menu |
| PUT | `/menus/:id` | owner | Ubah menu |
| PATCH | `/menus/:id/availability` | owner, cashier | Tandai tersedia atau habis |
| PATCH | `/menus/:id/active` | owner | Aktifkan atau nonaktifkan menu |

Foto menu dikirim sebagai data URL (maks. 2 MB, divalidasi isi filenya), lalu disimpan sebagai file di `FS_CAPSTONE/server/uploads/menus` dan diakses lewat `/uploads/...`.

### Pesanan

| Method | Endpoint | Akses | Fungsi |
| --- | --- | --- | --- |
| GET | `/orders` | owner, cashier | Daftar pesanan (filter `from`, `to`) |
| GET | `/orders/:id` | owner, cashier | Detail pesanan |
| POST | `/orders` | owner, cashier | Buat pesanan (butuh shift terbuka, memakai `idempotency_key`) |
| PATCH | `/orders/:id` | owner, cashier | Ubah pesanan yang belum dibayar |
| POST | `/orders/:id/payment` | owner, cashier | Bayar tunai atau QRIS |
| PATCH | `/orders/:id/complete` | owner, cashier | Tandai selesai |
| PATCH | `/orders/:id/cancel` | owner, cashier | Batalkan (alasan wajib) |
| PATCH | `/orders/:id/correct` | owner | Koreksi pesanan |

### Shift (Kasir)

| Method | Endpoint | Akses | Fungsi |
| --- | --- | --- | --- |
| GET | `/shifts` | owner, cashier | Riwayat shift |
| GET | `/shifts/active` | owner, cashier | Shift yang sedang terbuka |
| POST | `/shifts` | owner, cashier | Buka shift (`startTimeHHMM`, `openingCash`) |
| PATCH | `/shifts/:id/close` | owner, cashier | Tutup shift (`actualCash`, `note`) |

### Reservasi

| Method | Endpoint | Akses | Fungsi |
| --- | --- | --- | --- |
| GET | `/reservations` | owner, cashier | Daftar reservasi |
| GET | `/reservations/transactions` | owner, cashier | Riwayat uang reservasi (DP, pelunasan, refund) |
| GET | `/reservations/:id` | owner, cashier | Detail reservasi |
| POST | `/reservations` | owner, cashier | Buat reservasi |
| PATCH | `/reservations/:id/status` | owner, cashier | Ubah status |
| POST | `/reservations/:id/transactions` | owner, cashier | Catat pembayaran (DP, pelunasan) |
| POST | `/reservations/:id/refunds` | owner, cashier | Catat refund |

### Akun (khusus owner)

| Method | Endpoint | Fungsi |
| --- | --- | --- |
| GET | `/users` | Daftar akun |
| POST | `/users` | Buat akun |
| PATCH | `/users/:id` | Ubah data akun |
| PATCH | `/users/:id/active` | Aktifkan atau nonaktifkan akun |
| PATCH | `/users/:id/password` | Ganti kata sandi |

### Asisten AI (khusus owner)

| Method | Endpoint | Fungsi |
| --- | --- | --- |
| GET | `/ai/status` | Status koneksi: `stub` (belum tersambung) atau `service` (tersambung ke layanan AI) |
| POST | `/ai/chat` | Kirim pertanyaan (`message`, `history`) dan terima jawaban (`reply`) |

Backend meneruskan pertanyaan ke layanan AI di alamat `AI_SERVICE_URL`. Selama alamat itu kosong, server membalas teks contoh. Format permintaan dan balasan layanan AI ada di [`FS_CAPSTONE/docs/AI_API.md`](FS_CAPSTONE/docs/AI_API.md).

### Analitik Data Science (khusus owner)

| Method | Endpoint | Fungsi |
| --- | --- | --- |
| GET | `/analytics/dashboard` | Ringkasan KPI, penjualan, menu, pembayaran dan reservasi |

Gunakan parameter `start_date` dan `end_date` dalam format `YYYY-MM-DD`.
Backend meneruskan permintaan ke DS melalui `DS_API_URL` dan header `x-service-key`.
Lihat [dokumentasi DS](DS_CAPSTONE/README.md) untuk kontrak layanan internal.

### Contoh permintaan

Login:

```http
POST /api/v1/auth/login
Content-Type: application/json

{ "username": "siti", "password": "<password-akun>" }
```

Buat pesanan:

```http
POST /api/v1/orders
Content-Type: application/json

{
  "idempotency_key": "ord-20261206-001",
  "customer_name": "Ani",
  "service_type": "dine_in",
  "table_number": "5",
  "items": [ { "menu_id": 1, "quantity": 2 } ]
}
```

---

## Validasi Data (Joi)

Setiap permintaan (body, query, dan parameter `:id`) divalidasi sebelum diproses. Skemanya ada di `FS_CAPSTONE/server/src/validators/schemas.js`, dijalankan oleh `FS_CAPSTONE/server/src/middleware/validate.js`. Jika tidak valid, server membalas **400** dengan pesan Bahasa Indonesia, misalnya:

```json
{ "success": false, "message": "Harga menu harus berupa angka." }
```

Contoh aturan: harga menu harus lebih dari 0, makan di tempat wajib nomor meja, pembayaran tunai wajib nominal uang diterima, ID di URL harus bilangan bulat positif.

---

## Model Data

Tabel utama (lihat `FS_CAPSTONE/database/schema.sql`):

`roles`, `users`, `menus`, `shifts`, `orders`, `order_items`, `payments`, `reservations`, `reservation_items`, `reservation_transactions`, `reservation_status_history`.

Perhitungan kas shift: **kas yang seharusnya = modal awal + tunai dari pesanan + tunai bersih reservasi (pembayaran dikurangi refund)**. QRIS dihitung terpisah dan otomatis.

---

## Perintah yang Tersedia

Backend (`FS_CAPSTONE/server`):

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Jalankan server dengan nodemon |
| `npm start` | Jalankan server tanpa nodemon |
| `npm run seed` | **Hapus dan buat ulang** database beserta data awal |
| `npm run reset:transactions` | Kosongkan **riwayat transaksi saja** (pesanan, reservasi, shift). Akun dan menu tetap. Meminta konfirmasi nama database |
| `npm run check` | Cek sintaks `server.js` |

---

## Catatan Keamanan

- Jangan commit `.env`, folder `uploads`, atau hasil ekspor database yang berisi nama dan nomor HP pelanggan.
- Gunakan `JWT_SECRET` yang acak dan berbeda untuk setiap lingkungan.
- `npm run seed` menghapus seluruh data dan tidak akan berjalan saat `NODE_ENV=production`.
- `npm run reset:transactions` menghapus riwayat transaksi secara permanen. Buat cadangan lebih dulu dan jalankan hanya saat serah terima.
- Simpan `AI_SERVICE_KEY` hanya di `.env` atau pengaturan environment server, jangan di repo.

---

Tongkrongan Hiroo · UPNVJT
