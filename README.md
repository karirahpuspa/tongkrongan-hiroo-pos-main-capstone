# Tongkrongan Hiroo POS

Aplikasi kasir (Point of Sale) untuk kafe **Tongkrongan Hiroo**: kasir, pesanan aktif, riwayat, reservasi, tutup kasir (shift), serta laporan dan pengelolaan menu dan akun untuk owner.

Proyek ini memisahkan **frontend** dan **backend** yang berkomunikasi lewat REST API.

| Bagian | Teknologi |
| --- | --- |
| Frontend (`client`) | React 19, TypeScript, Vite, Tailwind CSS 4, Axios |
| Backend (`server`) | Node.js (ES Modules), Express 4, MySQL (`mysql2`), Joi |
| Autentikasi | JWT di cookie `httpOnly`, kata sandi di-hash dengan bcrypt |
| Database | MySQL / MariaDB |

---

## Struktur Folder

```
tongkrongan-hiroo-pos/
├── client/                  # Frontend (React + Vite)
│   ├── src/
│   │   ├── components/      # Layar dan komponen UI
│   │   ├── store/           # State aplikasi (posStore)
│   │   ├── lib/api.ts       # Klien Axios + fungsi pemanggil API
│   │   └── types/           # Tipe TypeScript
│   └── .env.example
├── server/                  # Backend (Express)
│   ├── src/
│   │   ├── config/          # Koneksi database dan env
│   │   ├── middleware/      # auth (JWT + peran), validate (Joi)
│   │   ├── routes/          # auth, users, menus, shifts, orders, reservations, ai
│   │   ├── validators/      # Skema Joi
│   │   ├── services/        # Google Sheets (opsional), aiService (penghubung layanan AI)
│   │   ├── utils/           # response (ok/fail), images
│   │   ├── app.js
│   │   └── server.js
│   ├── scripts/             # seed.js, reset-transactions.js, migrate-menu-images.js
│   ├── uploads/             # Foto menu (tidak di-commit)
│   └── .env.example
├── database/
│   ├── schema.sql           # Struktur tabel
│   ├── seed.sql             # Menu dan peran awal
│   └── migration_orders.sql # Migrasi untuk database lama
└── docs/
    └── AI_API.md            # Kontrak API untuk tim AI
```

---

## Prasyarat

- Node.js 20 atau lebih baru
- MySQL atau MariaDB yang sedang berjalan (misalnya lewat XAMPP)

---

## Cara Menjalankan (Lokal)

### 1. Backend

```bash
cd server
npm install
cp .env.example .env        # Windows PowerShell: copy .env.example .env
```

Edit `server/.env`:

```dotenv
PORT=4000
CORS_ORIGIN=http://localhost:3000
NODE_ENV=development
JWT_SECRET=<string acak minimal 32 karakter>
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=tongkrongan_hiroo_pos
SEED_OWNER_PASSWORD=owner123
SEED_CASHIER_PASSWORD=kasir123

# Opsional: layanan Asisten AI (kosongkan jika belum ada)
AI_SERVICE_URL=
AI_SERVICE_KEY=
```

Buat `JWT_SECRET` dengan:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Siapkan database, lalu jalankan server:

```bash
npm run seed    # PERINGATAN: menghapus dan membuat ulang seluruh database
npm run dev     # http://localhost:4000
```

Saat berhasil, terminal menampilkan `Koneksi MySQL berhasil.` dan `Server Hiroo POS berjalan di http://localhost:4000`.

### 2. Frontend

```bash
cd client
npm install
cp .env.example .env
```

Isi `client/.env`:

```dotenv
VITE_API_URL=http://localhost:4000
```

> Isi dengan alamat server **tanpa** `/api`. Awalan `/api/v1` ditambahkan otomatis oleh `src/lib/api.ts`.

```bash
npm run dev     # buka alamat yang tampil di terminal (umumnya http://localhost:3000)
```

### 3. Cek cepat

Buka `http://localhost:4000/api/v1/health`. Hasil yang benar:

```json
{ "success": true, "data": { "server": "ok", "database": "ok" } }
```

---

## Akun Awal (Seed)

`npm run seed` membuat akun owner dan kasir awal. Kata sandinya diambil dari `SEED_OWNER_PASSWORD` dan `SEED_CASHIER_PASSWORD` di `.env` (bawaan: `owner123` dan `kasir123`). Daftar akun lengkap ada di `server/scripts/seed.js`.

> Akun dan kata sandi bawaan ini hanya untuk pengembangan lokal. Seed otomatis dinonaktifkan saat `NODE_ENV=production`.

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

Foto menu dikirim sebagai data URL (maks. 2 MB, divalidasi isi filenya), lalu disimpan sebagai file di `server/uploads/menus` dan diakses lewat `/uploads/...`.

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

Backend meneruskan pertanyaan ke layanan AI di alamat `AI_SERVICE_URL`. Selama alamat itu kosong, server membalas teks contoh. Format permintaan dan balasan layanan AI ada di [`docs/AI_API.md`](docs/AI_API.md).

### Contoh permintaan

Login:

```http
POST /api/v1/auth/login
Content-Type: application/json

{ "username": "siti", "password": "kasir123" }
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

Setiap permintaan (body, query, dan parameter `:id`) divalidasi sebelum diproses. Skemanya ada di `server/src/validators/schemas.js`, dijalankan oleh `server/src/middleware/validate.js`. Jika tidak valid, server membalas **400** dengan pesan Bahasa Indonesia, misalnya:

```json
{ "success": false, "message": "Harga menu harus berupa angka." }
```

Contoh aturan: harga menu harus lebih dari 0, makan di tempat wajib nomor meja, pembayaran tunai wajib nominal uang diterima, ID di URL harus bilangan bulat positif.

---

## Model Data

Tabel utama (lihat `database/schema.sql`):

`roles`, `users`, `menus`, `shifts`, `orders`, `order_items`, `payments`, `reservations`, `reservation_items`, `reservation_transactions`, `reservation_status_history`.

Perhitungan kas shift: **kas yang seharusnya = modal awal + tunai dari pesanan + tunai bersih reservasi (pembayaran dikurangi refund)**. QRIS dihitung terpisah dan otomatis.

---

## Perintah yang Tersedia

Backend (`server`):

| Perintah | Fungsi |
| --- | --- |
| `npm run dev` | Jalankan server dengan nodemon |
| `npm start` | Jalankan server tanpa nodemon |
| `npm run seed` | **Hapus dan buat ulang** database beserta data awal |
| `npm run reset:transactions` | Kosongkan **riwayat transaksi saja** (pesanan, reservasi, shift). Akun dan menu tetap. Meminta konfirmasi nama database |
| `npm run migrate:images` | Pindahkan foto menu lama (base64) menjadi file |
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