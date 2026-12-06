import { Joi } from '../middleware/validate.js';

// Skema validasi seluruh endpoint. Aturan bisnis yang butuh database (stok, status, harga)
// tetap diperiksa di route masing-masing; di sini hanya bentuk dan tipe data.

const text = (label, max, { required = false } = {}) => {
  let s = Joi.string().trim().max(max).label(label);
  s = required ? s.required() : s.allow('', null);
  return s;
};

const money = (label, { min = 0, max = 1_000_000_000 } = {}) =>
  Joi.number().min(min).max(max).label(label);

const date = (label) =>
  Joi.string().pattern(/^\d{4}-\d{2}-\d{2}$/).label(label);

const time = (label) =>
  Joi.string().pattern(/^([01]\d|2[0-3]):[0-5]\d$/).label(label);

const methodField = (label) => Joi.string().valid('cash', 'qris').label(label);

const orderItems = Joi.array()
  .items(
    Joi.object({
      menu_id: Joi.number().integer().positive().required().label('Menu'),
      quantity: Joi.number().integer().min(1).max(99).required().label('Jumlah item'),
    })
  )
  .min(1)
  .required()
  .label('Keranjang pesanan')
  .messages({
    'array.min': 'Keranjang pesanan masih kosong.',
    'any.required': 'Keranjang pesanan masih kosong.',
  });

/* ---------------- Auth ---------------- */
export const login = Joi.object({
  username: Joi.string().trim().max(60).required().label('Username').messages({
    'any.required': 'Username dan kata sandi wajib diisi.',
    'string.empty': 'Username dan kata sandi wajib diisi.',
  }),
  password: Joi.string().max(200).required().label('Kata sandi').messages({
    'any.required': 'Username dan kata sandi wajib diisi.',
    'string.empty': 'Username dan kata sandi wajib diisi.',
  }),
});

/* ---------------- Akun ---------------- */
const profile = {
  name: text('Nama lengkap', 120, { required: true }),
  username: Joi.string()
    .trim()
    .lowercase()
    .pattern(/^[a-z0-9._-]{3,60}$/)
    .required()
    .label('Username')
    .messages({
      'string.pattern.base':
        'Username 3-60 karakter, hanya huruf, angka, titik, garis bawah, atau strip.',
    }),
  role: Joi.string().valid('owner', 'cashier').required().label('Peran').messages({
    'any.only': 'Peran tidak valid.',
  }),
};
const password = Joi.string().min(4).max(72).required().label('Kata sandi').messages({
  'string.min': 'Kata sandi minimal 4 karakter.',
  'string.max': 'Kata sandi terlalu panjang (maks. 72 karakter).',
  'any.required': 'Kata sandi minimal 4 karakter.',
  'string.empty': 'Kata sandi minimal 4 karakter.',
});
export const userCreate = Joi.object({ ...profile, password });
export const userUpdate = Joi.object(profile);
export const userActive = Joi.object({
  is_active: Joi.boolean().strict().required().label('Status aktif'),
});
export const userPassword = Joi.object({ password });

/* ---------------- Menu ---------------- */
export const menuBody = Joi.object({
  name: text('Nama menu', 120, { required: true }),
  category: Joi.string()
    .valid('Kopi', 'Non-Kopi', 'Makanan', 'Cemilan')
    .required()
    .label('Kategori menu')
    .messages({ 'any.only': 'Kategori menu tidak valid.' }),
  price: Joi.number().greater(0).max(100_000_000).required().label('Harga menu').messages({
    'number.greater': 'Harga menu harus lebih besar dari Rp 0.',
    'number.max': 'Harga menu tidak wajar.',
  }),
  serving_label: text('Keterangan porsi', 120),
  badge_text: text('Label badge', 60),
  code: text('Kode menu', 24),
  image_url: Joi.string().max(3_200_000).allow('', null).label('Foto menu'),
});
export const menuAvailability = Joi.object({
  is_available: Joi.boolean().strict().required().label('Status ketersediaan'),
});
export const menuActive = Joi.object({
  is_active: Joi.boolean().strict().required().label('Status aktif'),
});

/* ---------------- Shift ---------------- */
export const shiftOpen = Joi.object({
  startTimeHHMM: time('Jam mulai').required().messages({
    'string.pattern.base': 'Format jam mulai tidak valid (JJ:MM).',
    'any.required': 'Format jam mulai tidak valid (JJ:MM).',
  }),
  openingCash: money('Modal awal kas').required().messages({
    'number.min': 'Modal awal kas minimal Rp 0.',
  }),
});
export const shiftClose = Joi.object({
  actualCash: money('Uang fisik kas').required().messages({
    'any.required': 'Uang fisik kas wajib diisi (minimal Rp 0).',
    'number.min': 'Uang fisik kas wajib diisi (minimal Rp 0).',
  }),
  note: text('Catatan shift', 2000),
});

/* ---------------- Pesanan ---------------- */
const orderService = {
  service_type: Joi.string().valid('dine_in', 'takeaway').required().label('Jenis layanan').messages({
    'any.only': 'Jenis layanan tidak valid.',
    'any.required': 'Jenis layanan tidak valid.',
  }),
  table_number: Joi.when('service_type', {
    is: 'dine_in',
    then: Joi.string().trim().max(30).required().label('Nomor meja').messages({
      'any.required': 'Nomor meja wajib diisi untuk makan di sini.',
      'string.empty': 'Nomor meja wajib diisi untuk makan di sini.',
    }),
    otherwise: Joi.string().trim().max(30).allow('', null).label('Nomor meja'),
  }),
};
const orderBase = {
  customer_name: text('Nama pelanggan', 120, { required: true }),
  note: text('Catatan pesanan', 65535),
  items: orderItems,
};
export const orderCreate = Joi.object({
  idempotency_key: Joi.string().trim().max(64).required().label('Kunci idempotensi').messages({
    'any.required': 'Kunci idempotensi tidak valid.',
    'string.empty': 'Kunci idempotensi tidak valid.',
    'string.max': 'Kunci idempotensi tidak valid.',
  }),
  ...orderBase,
  ...orderService,
});
export const orderUpdate = Joi.object({ ...orderBase, ...orderService });
export const orderCorrect = Joi.object(orderBase);
export const orderPayment = Joi.object({
  method: methodField('Metode pembayaran').required().messages({
    'any.required': 'Metode pembayaran wajib dipilih.',
    'any.only': 'Metode pembayaran wajib dipilih.',
  }),
  amount_paid: Joi.when('method', {
    is: 'cash',
    then: money('Uang diterima').required().messages({
      'any.required': 'Uang tunai yang diterima kurang dari total pembayaran.',
    }),
    otherwise: Joi.any(),
  }),
  qris_account_number: text('Referensi QRIS', 100),
  qris_account_name: text('Nama referensi QRIS', 120),
});
export const orderCancel = Joi.object({
  reason: text('Alasan pembatalan', 255, { required: true }),
});
export const dateRangeQuery = Joi.object({
  from: date('Tanggal awal'),
  to: date('Tanggal akhir'),
});

/* ---------------- Reservasi ---------------- */
export const reservationCreate = Joi.object({
  customer_name: text('Nama pelanggan', 120, { required: true }),
  customer_phone: text('Nomor telepon pelanggan', 30, { required: true }),
  reservation_date: date('Tanggal reservasi').required(),
  reservation_time: time('Waktu reservasi').required(),
  service_type: Joi.string().valid('dine_in', 'takeaway').required().label('Jenis layanan').messages({
    'any.only': 'Jenis layanan tidak valid.',
  }),
  note: text('Catatan reservasi', 65535),
  items: Joi.array()
    .items(
      Joi.object({
        menu_id: Joi.number().integer().positive().required().label('Menu'),
        quantity: Joi.number().integer().min(1).max(99).required().label('Jumlah menu'),
      })
    )
    .min(1)
    .required()
    .label('Menu reservasi')
    .messages({
      'array.min': 'Pilih minimal satu menu untuk reservasi.',
      'any.required': 'Pilih minimal satu menu untuk reservasi.',
    }),
});
export const reservationStatus = Joi.object({
  status: Joi.string()
    .valid('confirmed', 'arrived', 'no_show', 'cancelled', 'completed')
    .required()
    .label('Status reservasi')
    .messages({ 'any.only': 'Status reservasi tidak valid.' }),
  note: text('Catatan', 65535),
  override_reason: text('Alasan pengecualian', 65535),
});
export const reservationPayment = Joi.object({
  amount: Joi.number().greater(0).max(1_000_000_000).required().label('Nominal pembayaran'),
  method: methodField('Metode pembayaran').required(),
  amount_received: Joi.when('method', {
    is: 'cash',
    then: money('Uang yang diterima').required().messages({
      'any.required': 'Uang yang diterima harus valid dan tidak kurang dari nominal pembayaran.',
    }),
    otherwise: Joi.number().min(0).allow(null, '').label('Uang yang diterima'),
  }),
  qris_account_number: text('Referensi QRIS', 100),
  qris_account_name: text('Nama referensi QRIS', 120),
  note: text('Catatan', 65535),
});
export const reservationRefund = Joi.object({
  amount: Joi.number().greater(0).max(1_000_000_000).required().label('Nominal refund'),
  method: methodField('Metode refund').required(),
  reason: text('Alasan refund', 65535, { required: true }).messages({
    'any.required': 'Alasan refund wajib diisi.',
    'string.empty': 'Alasan refund wajib diisi.',
  }),
});
