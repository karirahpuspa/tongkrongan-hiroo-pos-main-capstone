
import { Router } from 'express';
import authRoutes from './auth.js';
import reservationRoutes from './reservations.js';
import menuRoutes from './menus.js';
import shiftRoutes from './shifts.js';
import userRoutes from './users.js';
import orderRoutes from './orders.js';
import aiRoutes from './ai.js';
import analyticsRoutes from './analytics.js'; // Tambahan DS
import { checkDb } from '../config/db.js';
import { asyncHandler, ok } from '../utils/response.js';

const router = Router();

router.get(
  '/health',
  asyncHandler(async (_req, res) =>
    ok(res, {
      server: 'ok',
      database: (await checkDb()) ? 'ok' : 'error',
    })
  )
);

router.use('/auth', authRoutes);
router.use('/reservations', reservationRoutes);
router.use('/menus', menuRoutes);
router.use('/shifts', shiftRoutes);
router.use('/users', userRoutes);
router.use('/orders', orderRoutes);
router.use('/ai', aiRoutes);
router.use('/analytics', analyticsRoutes); // Tambahan DS

export default router;
