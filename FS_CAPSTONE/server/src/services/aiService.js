import { HttpError } from '../utils/response.js';

const TIMEOUT_MS = Number(
  process.env.AI_SERVICE_TIMEOUT_MS || 30000
);

function getBaseUrl() {
  return (process.env.AI_SERVICE_URL || '').replace(/\/+$/, '');
}

async function fetchAeJson(path, { method = 'GET', body, timeoutMs = TIMEOUT_MS } = {}) {
  const baseUrl = getBaseUrl();
  if (!baseUrl) {
    throw new HttpError(503, 'Layanan AI belum dikonfigurasi.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${baseUrl}${path}`, {
      method,
      signal: controller.signal,
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(process.env.AI_SERVICE_KEY
          ? { 'x-service-key': process.env.AI_SERVICE_KEY }
          : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });

    const json = await res.json().catch(() => null);

    if (!res.ok) {
      console.error('AE API Error:', res.status, path);
      if ((res.status === 404 || res.status === 422) && typeof json?.detail === 'string') {
        throw new HttpError(res.status, json.detail);
      }
      throw new HttpError(
        res.status === 503 ? 503 : 502,
        'Layanan AI menolak permintaan. Coba lagi nanti.'
      );
    }

    return json;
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

export async function getAiStatus() {
  const baseUrl = getBaseUrl();
  if (!baseUrl) {
    return {
      mode: 'stub',
      connected: false,
      model_loaded: false,
      model_mode: null,
    };
  }

  try {
    const health = await fetchAeJson('/health', {
      timeoutMs: Math.min(TIMEOUT_MS, 5000),
    });
    return {
      mode: 'service',
      connected: health?.status === 'ok',
      model_loaded: Boolean(health?.model_loaded),
      model_mode: health?.model_mode ?? null,
    };
  } catch {
    return {
      mode: 'service',
      connected: false,
      model_loaded: false,
      model_mode: null,
    };
  }
}

export async function askAssistant({ message, skill = null }) {
  const baseUrl = getBaseUrl();

  // Mode stub apabila API AE belum dikonfigurasi
  if (!baseUrl) {
    const stubText =
      'Asisten AI belum tersambung. ' +
      'Silakan konfigurasi AI_SERVICE_URL pada server/.env.';
    return {
      mode: 'stub',
      reply: stubText,
      status: 'answered',
      intent: skill === 'saran_promo' ? 'saran_promo' : 'ringkasan_tren',
      period: null,
      period_resolution_note: '',
      answer_paragraphs: [stubText],
      source_label: 'Mode contoh',
      data_disclaimer: '',
      fallback_reason: 'AI_SERVICE_URL belum dikonfigurasi',
      is_synthetic: true,
      generation_mode: 'stub',
    };
  }

  const json = await fetchAeJson('/ai/ask', {
    method: 'POST',
    body: {
      question: message,
      ...(skill ? { skill } : {}),
    },
  });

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

  // Tetap sediakan reply teks gabungan untuk kompatibilitas mundur
  const paragraphs = [...json.answer_paragraphs];
  if (json.period_resolution_note) {
    paragraphs.push(json.period_resolution_note);
  }
  if (json.data_disclaimer) {
    paragraphs.push(json.data_disclaimer);
  }

  return {
    mode: 'service',
    reply: paragraphs.join('\n\n'),
    status: json.status ?? 'answered',
    intent: json.intent ?? 'ringkasan_tren',
    period: json.period ?? null,
    period_resolution_note: json.period_resolution_note ?? '',
    answer_paragraphs: json.answer_paragraphs,
    source_label: json.source_label ?? '',
    data_disclaimer: json.data_disclaimer ?? '',
    fallback_reason: json.fallback_reason ?? null,
    is_synthetic: Boolean(json.is_synthetic),
    generation_mode: json.generation_mode ?? 'llm_gemini',
  };
}

export async function getAiForecast({ horizonDays = 5, menuId } = {}) {
  const params = new URLSearchParams({
    horizon_days: String(horizonDays),
  });
  if (menuId !== undefined && menuId !== null) {
    params.set('menu_id', String(menuId));
  }

  const json = await fetchAeJson(`/ai/forecast?${params.toString()}`);

  if (
    !json ||
    !json.model_meta ||
    !Array.isArray(json.menu_forecasts)
  ) {
    throw new HttpError(
      502,
      'Layanan AI mengirim data prediksi yang tidak sesuai format.'
    );
  }

  return json;
}
