import { HttpError } from '../utils/response.js';

const TIMEOUT_MS = Number(
  process.env.AI_SERVICE_TIMEOUT_MS || 30000
);

export const getAiStatus = () => ({
  mode: process.env.AI_SERVICE_URL ? 'service' : 'stub',
  connected: Boolean(process.env.AI_SERVICE_URL),
});

export async function askAssistant({ message, history, user }) {
  const baseUrl = (process.env.AI_SERVICE_URL || '')
    .replace(/\/+$/, '');

  // Mode stub apabila API AE belum dikonfigurasi
  if (!baseUrl) {
    return {
      mode: 'stub',
      reply:
        'Asisten AI belum tersambung. ' +
        'Silakan konfigurasi AI_SERVICE_URL pada server/.env.',
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    TIMEOUT_MS
  );

  try {
    // Mengirim pertanyaan sesuai kontrak API AE
    const res = await fetch(`${baseUrl}/ai/ask`, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.AI_SERVICE_KEY
          ? {
              'x-service-key': process.env.AI_SERVICE_KEY,
            }
          : {}),
      },
      body: JSON.stringify({
        question: message,
      }),
    });

    if (!res.ok) {
      console.error('AE API Error:', res.status);

      throw new HttpError(
        502,
        'Layanan AI menolak permintaan. Coba lagi nanti.'
      );
    }

    const json = await res.json().catch(() => null);

    // Validasi format response AE
    if (
      !json ||
      !Array.isArray(json.answer_paragraphs) ||
      !json.answer_paragraphs.every(
        (paragraph) => typeof paragraph === 'string'
      )
    ) {
      throw new HttpError(
        502,
        'Layanan AI mengirim balasan yang tidak sesuai format.'
      );
    }

    // Mengubah array jawaban AE menjadi string untuk frontend FS
    const paragraphs = [...json.answer_paragraphs];

    if (json.period_resolution_note) {
      paragraphs.push(json.period_resolution_note);
    }

    if (json.data_disclaimer) {
      paragraphs.push(json.data_disclaimer);
    }

    const reply = paragraphs.join('\n\n');

    return {
      mode: 'service',
      reply,
    };

  } catch (err) {
    if (err instanceof HttpError) throw err;

    if (err?.name === 'AbortError') {
      throw new HttpError(
        504,
        'Layanan AI terlalu lama menjawab. Coba lagi.'
      );
    }

    console.error('AE Connection Error:', err.message);

    throw new HttpError(
      502,
      'Tidak dapat terhubung ke layanan AI.'
    );

  } finally {
    clearTimeout(timer);
  }
}
