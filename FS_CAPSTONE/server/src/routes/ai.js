import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { Joi, validate } from '../middleware/validate.js';
import { asyncHandler, ok } from '../utils/response.js';
import { askAssistant, getAiForecast, getAiStatus } from '../services/aiService.js';

const router = Router();

// Fitur Asisten AI hanya untuk owner.
router.use(requireAuth, requireRole('owner'));

const chatBody = Joi.object({
  message: Joi.string().trim().allow('').max(2000).default('').label('Pesan'),
  skill: Joi.string()
    .valid('ringkasan_tren', 'saran_promo')
    .allow(null)
    .default(null)
    .label('Skill AI'),
  history: Joi.array()
    .items(
      Joi.object({
        role: Joi.string().valid('user', 'assistant').required().label('Peran pesan'),
        content: Joi.string().max(4000).allow('').required().label('Isi pesan'),
      })
    )
    .max(20)
    .default([])
    .label('Riwayat percakapan'),
}).custom((value, helpers) => {
  if (!value.message && !value.skill) {
    return helpers.message('Isi pertanyaan atau pilih salah satu skill AI terlebih dahulu.');
  }
  return value;
});

const forecastQuery = Joi.object({
  horizon_days: Joi.number().integer().min(1).max(14).default(5).label('Horizon prediksi'),
  menu_id: Joi.number().integer().positive().optional().label('ID menu'),
});

// Status koneksi: 'stub' (belum tersambung) atau 'service' (tersambung ke layanan AI).
router.get(
  '/status',
  asyncHandler(async (_req, res) => ok(res, await getAiStatus()))
);

// Prediksi kebutuhan stok menu harian (AE-1).
router.get(
  '/forecast',
  validate({ query: forecastQuery }),
  asyncHandler(async (req, res) => {
    const data = await getAiForecast({
      horizonDays: Number(req.query.horizon_days ?? 5),
      menuId: req.query.menu_id !== undefined ? Number(req.query.menu_id) : undefined,
    });
    return ok(res, data);
  })
);

// Kirim pertanyaan ke Asisten AI.
router.post(
  '/chat',
  validate({ body: chatBody }),
  asyncHandler(async (req, res) => {
    const data = await askAssistant({
      message: String(req.body.message ?? '').trim(),
      skill: req.body.skill ?? null,
    });
    return ok(res, data);
  })
);

export default router;
