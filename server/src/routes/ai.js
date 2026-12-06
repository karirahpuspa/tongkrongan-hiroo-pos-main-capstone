import { Router } from 'express';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { Joi, validate } from '../middleware/validate.js';
import { asyncHandler, ok } from '../utils/response.js';
import { askAssistant, getAiStatus } from '../services/aiService.js';

const router = Router();

// Fitur Asisten AI hanya untuk owner.
router.use(requireAuth, requireRole('owner'));

const chatBody = Joi.object({
  message: Joi.string().trim().max(2000).required().label('Pesan'),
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
});

// Status koneksi: 'stub' (belum tersambung) atau 'service' (tersambung ke layanan AI).
router.get(
  '/status',
  asyncHandler(async (_req, res) => ok(res, getAiStatus()))
);

// Kirim pertanyaan ke Asisten AI.
router.post(
  '/chat',
  validate({ body: chatBody }),
  asyncHandler(async (req, res) => {
    const { reply, mode } = await askAssistant({
      message: String(req.body.message).trim(),
      history: Array.isArray(req.body.history) ? req.body.history.slice(-20) : [],
      user: req.user,
    });
    return ok(res, { reply, mode });
  })
);

export default router;
