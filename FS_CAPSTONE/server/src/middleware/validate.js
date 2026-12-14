import Joi from 'joi';
import { HttpError } from '../utils/response.js';

// Pesan error bahasa Indonesia. {#label} diisi nama field yang ramah pembaca (.label('...')).
const MESSAGES = {
  'any.required': '{#label} wajib diisi.',
  'any.only': '{#label} tidak valid.',
  'any.invalid': '{#label} tidak valid.',
  'string.base': '{#label} harus berupa teks.',
  'string.empty': '{#label} wajib diisi.',
  'string.max': '{#label} maksimal {#limit} karakter.',
  'string.min': '{#label} minimal {#limit} karakter.',
  'string.pattern.base': '{#label} formatnya tidak valid.',
  'number.base': '{#label} harus berupa angka.',
  'number.min': '{#label} minimal {#limit}.',
  'number.max': '{#label} terlalu besar (maksimal {#limit}).',
  'number.greater': '{#label} harus lebih besar dari {#limit}.',
  'number.integer': '{#label} harus berupa bilangan bulat.',
  'number.unsafe': '{#label} tidak valid.',
  'boolean.base': '{#label} harus berupa true atau false.',
  'array.base': '{#label} harus berupa daftar.',
  'array.min': '{#label} minimal {#limit} item.',
  'object.base': 'Data yang dikirim tidak valid.',
};

const OPTIONS = {
  abortEarly: true, // hentikan di kesalahan pertama agar pesannya singkat
  convert: true, // "5" boleh dianggap angka 5 (klien kadang mengirim teks)
  allowUnknown: true, // field tambahan diabaikan
  messages: MESSAGES,
  errors: { wrap: { label: false } },
};

/**
 * Middleware validasi berdasarkan skema Joi.
 *   validate({ body: skema, query: skema })
 * Data asli tidak diubah (route tetap memakai pembersihan miliknya), middleware ini hanya
 * menolak permintaan yang salah dengan HTTP 400 dan pesan yang jelas.
 */
export const validate = (schemas) => (req, _res, next) => {
  for (const part of ['body', 'query']) {
    if (!schemas[part]) continue;
    const { error } = schemas[part].validate(req[part] ?? {}, OPTIONS);
    if (error) return next(new HttpError(400, error.details[0].message));
  }
  return next();
};

/** Validasi parameter :id di alamat, dipakai lewat router.param('id', idParam('ID pesanan')). */
export const idParam = (label) => (_req, _res, next, value) => {
  const { error } = Joi.number()
    .integer()
    .positive()
    .required()
    .label(label)
    .validate(value, OPTIONS);
  if (error) return next(new HttpError(400, `${label} tidak valid.`));
  return next();
};

export { Joi };
