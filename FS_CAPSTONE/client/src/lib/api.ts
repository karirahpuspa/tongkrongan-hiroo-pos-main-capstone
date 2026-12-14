import axios from 'axios';
import type {
  Reservation,
  ReservationStatus,
  ReservationTransactionRow,
} from '../types/pos';

const BASE_URL: string = (import.meta.env.VITE_API_URL as string | undefined) ?? '';

export interface ApiResult<T = unknown> {
  success: boolean;
  message: string;
  data?: T;
  status: number;
}

export interface ApiUser {
  id: number;
  name: string;
  username: string;
  role: 'owner' | 'cashier';
}

let unauthorizedHandler: (() => void) | null = null;

/** Dipanggil saat server membalas 401 (sesi habis) pada request selain login/me. */
export function setUnauthorizedHandler(fn: (() => void) | null) {
  unauthorizedHandler = fn;
}

/** Semua alamat API diawali versi, misalnya GET /api/v1/orders. */
export const API_PREFIX = '/api/v1';

/**
 * Satu instance Axios untuk seluruh aplikasi.
 * - withCredentials: cookie login (httpOnly) ikut terkirim ke backend
 * - validateStatus: semua status HTTP dikembalikan sebagai hasil, lalu ditangani di request()
 */
export const http = axios.create({
  baseURL: `${BASE_URL}${API_PREFIX}`,
  withCredentials: true,
  timeout: 20000,
  validateStatus: () => true,
});

export async function request<T = unknown>(
  method: string,
  path: string,
  body?: unknown,
  options: { silent401?: boolean } = {}
): Promise<ApiResult<T>> {
  try {
    const res = await http.request<{ success?: boolean; data?: T; message?: string }>({
      method,
      url: path,
      data: body,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    });
    const json = res.data && typeof res.data === 'object' ? res.data : {};
    const httpOk = res.status >= 200 && res.status < 300;
    if (res.status === 401 && !options.silent401) unauthorizedHandler?.();
    return {
      success: httpOk && json.success !== false,
      message: json.message ?? (httpOk ? '' : `Permintaan gagal (${res.status}).`),
      data: json.data,
      status: res.status,
    };
  } catch {
    return {
      success: false,
      message: 'Tidak dapat terhubung ke server. Pastikan backend berjalan.',
      status: 0,
    };
  }
}

export const api = {
  get: <T = unknown>(path: string) => request<T>('GET', path),
  post: <T = unknown>(path: string, body?: unknown) => request<T>('POST', path, body ?? {}),
  put: <T = unknown>(path: string, body?: unknown) => request<T>('PUT', path, body ?? {}),
  patch: <T = unknown>(path: string, body?: unknown) => request<T>('PATCH', path, body ?? {}),
  delete: <T = unknown>(path: string) => request<T>('DELETE', path),
};

// ---- Auth ----
export const authApi = {
  login: (username: string, password: string) =>
    request<ApiUser>('POST', '/auth/login', { username, password }, { silent401: true }),
  logout: () => request('POST', '/auth/logout', {}, { silent401: true }),
  me: () => request<ApiUser>('GET', '/auth/me', undefined, { silent401: true }),
};

// ---- Menu ----
export interface ApiMenu {
  id: number;
  code: string;
  name: string;
  category: 'Kopi' | 'Non-Kopi' | 'Makanan' | 'Cemilan';
  price: number;
  serving_label: string | null;
  badge_text?: string | null;
  illustration_key?: string | null;
  image_url: string | null;
  is_available: boolean;
  is_active: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface ApiMenuInput {
  code: string;
  name: string;
  category: ApiMenu['category'];
  price: number;
  serving_label: string;
  badge_text: string;
  image_url: string | null;
}

/**
 * Foto menu disimpan server sebagai file ('/uploads/menus/xxx.jpg'). Browser perlu
 * alamat lengkap bila backend ada di alamat lain (VITE_API_URL), jadi kita tambahkan awalannya.
 * Server tetap menerima alamat lengkap ini kembali saat menu diedit.
 */
export const resolveImageUrl = (url: string | null): string | null =>
  url && url.startsWith('/uploads/') ? `${BASE_URL}${url}` : url;

function withImage<T extends ApiMenu | ApiMenu[]>(res: ApiResult<T>): ApiResult<T> {
  if (!res.success || !res.data) return res;
  const fix = (m: ApiMenu): ApiMenu => ({ ...m, image_url: resolveImageUrl(m.image_url) });
  return { ...res, data: (Array.isArray(res.data) ? res.data.map(fix) : fix(res.data)) as T };
}

export const menuApi = {
  /** Hanya menu aktif & tersedia (form reservasi). */
  list: async () => withImage(await api.get<ApiMenu[]>('/menus')),
  /** Semua menu, termasuk yang habis/nonaktif (Kasir & Kelola Menu). */
  listAll: async () => withImage(await api.get<ApiMenu[]>('/menus?all=true')),
  create: async (payload: ApiMenuInput) =>
    withImage(await api.post<ApiMenu>('/menus', payload)),
  update: async (id: number | string, payload: ApiMenuInput) =>
    withImage(await api.put<ApiMenu>(`/menus/${id}`, payload)),
  setAvailability: async (id: number | string, isAvailable: boolean) =>
    withImage(await api.patch<ApiMenu>(`/menus/${id}/availability`, { is_available: isAvailable })),
  setActive: async (id: number | string, isActive: boolean) =>
    withImage(await api.patch<ApiMenu>(`/menus/${id}/active`, { is_active: isActive })),
};

// ---- Pesanan & pembayaran kasir ----
export interface ApiOrderItem {
  id: number;
  menu_id: number;
  menu_code: string;
  menu_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface ApiPayment {
  id: number;
  method: 'cash' | 'qris';
  status: 'pending' | 'paid' | 'failed';
  amount_paid: number;
  change_amount: number;
  qris_account_number: string | null;
  qris_account_name: string | null;
  paid_at: string;
  sheet_synced_at: string | null;
}

export interface ApiOrder {
  id: number;
  order_number: string;
  idempotency_key: string;
  shift_id: number;
  business_date: string;
  cashier_id: number;
  cashier_name: string;
  customer_name: string;
  service_type: 'dine_in' | 'takeaway';
  table_number: string | null;
  note: string;
  total: number;
  status: 'pending_payment' | 'processing' | 'completed' | 'cancelled';
  cancel_reason: string | null;
  cancelled_by: number | null;
  cancelled_by_name: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  items: ApiOrderItem[];
  payment: ApiPayment | null;
}

export interface ApiOrderFields {
  customer_name: string;
  note: string;
  service_type: 'dine_in' | 'takeaway';
  table_number: string;
  items: { menu_id: string; quantity: number }[];
}

export const orderApi = {
  list: () => api.get<ApiOrder[]>('/orders'),
  create: (payload: ApiOrderFields & { idempotency_key: string }) =>
    api.post<ApiOrder>('/orders', payload),
  update: (id: number | string, payload: ApiOrderFields) =>
    api.patch<ApiOrder>(`/orders/${id}`, payload),
  pay: (
    id: number | string,
    payload: {
      method: 'cash' | 'qris';
      amount_paid?: number;
      qris_account_number?: string;
      qris_account_name?: string;
    }
  ) => api.post<ApiOrder>(`/orders/${id}/payment`, payload),
  complete: (id: number | string) => api.patch<ApiOrder>(`/orders/${id}/complete`),
  cancel: (id: number | string, reason: string) =>
    api.patch<ApiOrder>(`/orders/${id}/cancel`, { reason }),
  correct: (
    id: number | string,
    payload: {
      customer_name: string;
      note: string;
      items: { menu_id: string; quantity: number }[];
    }
  ) => api.patch<ApiOrder>(`/orders/${id}/correct`, payload),
};

// ---- Akun (khusus Owner) ----
export interface ApiAccount {
  id: number;
  name: string;
  username: string;
  role: 'owner' | 'cashier';
  is_active: boolean;
  created_at: string;
}

export const userApi = {
  list: () => api.get<ApiAccount[]>('/users'),
  create: (payload: {
    name: string;
    username: string;
    role: 'owner' | 'cashier';
    password: string;
  }) => api.post<ApiAccount>('/users', payload),
  update: (
    id: number,
    payload: { name: string; username: string; role: 'owner' | 'cashier' }
  ) => api.patch<ApiAccount>(`/users/${id}`, payload),
  setActive: (id: number, isActive: boolean) =>
    api.patch<ApiAccount>(`/users/${id}/active`, { is_active: isActive }),
  resetPassword: (id: number, password: string) =>
    api.patch(`/users/${id}/password`, { password }),
};

// ---- Reservation ----
export const reservationApi = {
  list: () => api.get<Reservation[]>('/reservations'),
  detail: (id: number) => api.get<Reservation>(`/reservations/${id}`),
  create: (payload: unknown) => api.post<Reservation>('/reservations', payload),
  updateStatus: (
    id: number,
    status: ReservationStatus,
    note = '',
    overrideReason = ''
  ) =>
    api.patch(`/reservations/${id}/status`, {
      status,
      note,
      override_reason: overrideReason,
    }),
  pay: (
    id: number,
    payload: {
      amount: number;
      method: 'cash' | 'qris';
      amount_received?: number;
      note?: string;
    }
  ) => api.post(`/reservations/${id}/transactions`, payload),
  refund: (
    id: number,
    payload: { amount: number; method: 'cash' | 'qris'; reason: string }
  ) => api.post(`/reservations/${id}/refunds`, payload),
  /**
   * Semua transaksi uang reservasi (DP, pelunasan, bayar penuh, refund).
   * Kasir: otomatis hanya shift yang sedang berjalan.
   * Owner: semua, boleh difilter from/to (YYYY-MM-DD, tanggal WIB).
   */
  transactions: (params?: { from?: string; to?: string }) => {
    const q = new URLSearchParams();
    if (params?.from) q.set('from', params.from);
    if (params?.to) q.set('to', params.to);
    const qs = q.toString();
    return api.get<ReservationTransactionRow[]>(
      `/reservations/transactions${qs ? `?${qs}` : ''}`
    );
  },
};

// ---- Shift ----
export interface ApiShift {
  id: number;
  shift_code: string;
  cashier_id: number;
  cashier_name: string;
  business_date: string;
  started_at: string;
  ended_at: string | null;
  opening_cash: number;
  expected_cash: number | null;
  actual_cash: number | null;
  difference: number | null;
  status: 'open' | 'closed';
  closed_by: number | null;
  closed_by_name: string | null;
  note: string | null;
  cash_sales: number;
  qris_sales: number;
  reservation_cash: number;
  reservation_qris: number;
  paid_orders_count: number;
  cancelled_count: number;
}

export const shiftApi = {
  list: () => api.get<ApiShift[]>('/shifts'),

  active: () => api.get<ApiShift | null>('/shifts/active'),

  start: (payload: {
    startTimeHHMM: string;
    openingCash: number;
  }) => api.post<ApiShift>('/shifts', payload),

  close: (
    shiftId: string,
    payload: {
      actualCash: number;
      note?: string;
    }
  ) => api.patch<ApiShift>(`/shifts/${shiftId}/close`, payload),
};