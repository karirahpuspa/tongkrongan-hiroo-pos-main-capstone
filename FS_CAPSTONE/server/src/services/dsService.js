
import 'dotenv/config';
import { HttpError } from '../utils/response.js';

const allowedEndpoints = [
  'dashboard',
  'daily-report',
  'menu-daily',
];

export async function getAnalytics(endpoint, params) {
  if (!allowedEndpoints.includes(endpoint)) {
    throw new HttpError(400, 'Endpoint analitik tidak valid.');
  }

  const baseUrl = process.env.DS_API_URL;
  const apiKey = process.env.DS_API_KEY;
  const timeout = Number(
    process.env.DS_API_TIMEOUT_MS || 10000
  );

  if (!baseUrl || !apiKey) {
    throw new HttpError(
      503,
      'Konfigurasi layanan Data Science belum tersedia.'
    );
  }

  try {
    const url = new URL(
      `/analytics/${endpoint}`,
      baseUrl
    );

    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, String(value));
    }

    const response = await fetch(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        'x-service-key': apiKey,
      },
      signal: AbortSignal.timeout(timeout),
    });

    if (!response.ok) {
      console.error(
        '[DS API] HTTP status:',
        response.status
      );

      throw new HttpError(
        response.status === 422 ? 422 : 502,
        'Layanan analitik gagal memproses permintaan.'
      );
    }

    return await response.json();
  } catch (error) {
    if (error instanceof HttpError) {
      throw error;
    }

    console.error('[DS API]', error.message);

    throw new HttpError(
      503,
      'Layanan Data Science tidak dapat dihubungi.'
    );
  }
}
