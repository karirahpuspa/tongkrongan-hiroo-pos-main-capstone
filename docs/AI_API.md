# Kontrak API Asisten AI

Dokumen untuk tim AI. Fitur Asisten AI (tab khusus owner di aplikasi kasir) memanggil backend Express, lalu backend meneruskan pertanyaan ke **layanan AI milik tim AI**.

```
Browser (React)  ->  Backend Express  ->  Layanan AI (tim AI)
 aiApi.chat()        POST /api/v1/ai/chat   POST {AI_SERVICE_URL}/chat
```

Selama `AI_SERVICE_URL` belum diisi, backend membalas dengan teks contoh (mode `stub`), jadi aplikasi tetap bisa dites.

---

## Bagian 1: Yang disediakan backend (sudah jadi)

Awalan semua alamat: `/api/v1`. Hanya **owner** yang bisa mengakses. Wajib login (cookie sesi).

### GET `/ai/status`

```json
{ "success": true, "data": { "mode": "stub", "connected": false } }
```
`mode` bernilai `stub` (belum tersambung) atau `service` (tersambung ke layanan AI).

### POST `/ai/chat`

Permintaan:

```json
{
  "message": "Menu apa yang paling laku minggu ini?",
  "history": [
    { "role": "user", "content": "Halo" },
    { "role": "assistant", "content": "Halo! Ada yang bisa dibantu?" }
  ]
}
```

| Field | Aturan |
| --- | --- |
| `message` | Wajib, teks, maksimal 2000 karakter |
| `history` | Opsional, maksimal 20 pesan. `role` hanya `user` atau `assistant`, `content` maksimal 4000 karakter |

Balasan sukses (200):

```json
{ "success": true, "data": { "reply": "Teks jawaban", "mode": "service" } }
```

Balasan gagal: `{ "success": false, "message": "..." }`

| Kode | Arti |
| --- | --- |
| 400 | Pesan kosong, terlalu panjang, atau format riwayat salah |
| 401 | Belum login |
| 403 | Bukan owner |
| 502 | Layanan AI tidak bisa dihubungi atau balasannya tidak sesuai format |
| 504 | Layanan AI terlalu lama menjawab (batas bawaan 30 detik) |

---

## Bagian 2: Yang harus disediakan tim AI

Satu endpoint HTTP di layanan mereka (bahasa dan framework bebas, misalnya Python FastAPI).

### POST `{AI_SERVICE_URL}/chat`

Header dari backend:

```
Content-Type: application/json
Authorization: Bearer <AI_SERVICE_KEY>   (hanya dikirim jika AI_SERVICE_KEY diisi)
```

Body dari backend:

```json
{
  "message": "Menu apa yang paling laku minggu ini?",
  "history": [ { "role": "user", "content": "Halo" } ],
  "user": { "id": 1, "role": "owner" }
}
```

Balasan yang diharapkan (200, JSON):

```json
{ "reply": "Teks jawaban untuk ditampilkan ke owner." }
```

Aturan:
- `reply` wajib berupa teks (string). Selain itu backend menganggap balasan rusak (502).
- Jawab dalam maksimal 30 detik.
- Layanan AI **tidak** perlu mengurus login pengguna. Backend sudah memastikan hanya owner yang sampai ke sini.

---

## Cara menyambungkan

Di `server/.env`:

```dotenv
AI_SERVICE_URL=http://localhost:8000
AI_SERVICE_KEY=rahasia-bersama-opsional
AI_SERVICE_TIMEOUT_MS=30000
```

Restart backend, lalu cek `GET /api/v1/ai/status`. Nilai `mode` harus berubah menjadi `service`.

## Data untuk model

Tabel yang relevan untuk analisis: `orders`, `order_items`, `payments`, `menus`, `reservations`. Strukturnya ada di `database/schema.sql`. Jangan memakai data pelanggan asli (nama dan nomor HP) untuk pelatihan tanpa anonimisasi.

## Sisi frontend

`client/src/lib/aiApi.ts` menyediakan `aiApi.status()` dan `aiApi.chat(message, history)`. Halaman `client/src/components/AiAssistantView.tsx` saat ini masih kosong, dan tim AI atau Full-Stack bisa mengisinya dengan tampilan chat.
