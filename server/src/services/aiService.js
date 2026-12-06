// Penghubung ke layanan AI.
//
// Dua mode:
//   1. STUB (bawaan)  : AI_SERVICE_URL kosong -> balasan contoh, agar aplikasi bisa dites
//                       sebelum tim AI selesai.
//   2. LAYANAN AI     : AI_SERVICE_URL diisi (mis. http://localhost:8000) -> permintaan
//                       diteruskan ke layanan milik tim AI.
//
// Kontrak untuk layanan tim AI (lihat juga docs/AI_API.md):
//   POST {AI_SERVICE_URL}/chat
//   Header (opsional): Authorization: Bearer <AI_SERVICE_KEY>
//   Body  : { "message": "teks", "history": [{ "role": "user|assistant", "content": "..." }],
//             "user": { "id": 1, "role": "owner" } }
//   Balas : { "reply": "teks jawaban" }
import { HttpError } from '../utils/response.js';

const TIMEOUT_MS = Number(process.env.AI_SERVICE_TIMEOUT_MS || 30000);

export const getAiStatus = () => ({
  mode: process.env.AI_SERVICE_URL ? 'service' : 'stub',
  connected: Boolean(process.env.AI_SERVICE_URL),
});

export async function askAssistant({ message, history, user }) {
  const baseUrl = (process.env.AI_SERVICE_URL || '').replace(/\/+$/, '');

  if (!baseUrl) {
    return {
      mode: 'stub',
      reply:
        'Asisten AI belum tersambung. Ini balasan contoh dari server. ' +
        'Tim AI dapat mengisi AI_SERVICE_URL di server/.env agar pertanyaan ini dijawab oleh model.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${baseUrl}/chat`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.AI_SERVICE_KEY
          ? { Authorization: `Bearer ${process.env.AI_SERVICE_KEY}` }
          : {}),
      },
      body: JSON.stringify({
        message,
        history,
        user: { id: user.id, role: user.role },
      }),
    });
    if (!res.ok) throw new HttpError(502, 'Layanan AI menolak permintaan. Coba lagi nanti.');
    const json = await res.json().catch(() => null);
    if (!json || typeof json.reply !== 'string') {
      throw new HttpError(502, 'Layanan AI mengirim balasan yang tidak sesuai format.');
    }
    return { mode: 'service', reply: json.reply };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    if (err?.name === 'AbortError') {
      throw new HttpError(504, 'Layanan AI terlalu lama menjawab. Coba lagi.');
    }
    throw new HttpError(502, 'Tidak dapat terhubung ke layanan AI.');
  } finally {
    clearTimeout(timer);
  }
}
