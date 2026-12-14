
import { Router } from 'express';
import {
  requireAuth,
  requireRole,
} from '../middleware/auth.js';
import {
  asyncHandler,
  ok,
  fail,
  HttpError,
} from '../utils/response.js';
import { getAnalytics } from '../services/dsService.js';

const router = Router();

router.use(requireAuth, requireRole('owner'));

function isValidDate(value) {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
}

for (const endpoint of [
  'dashboard',
  'daily-report',
  'menu-daily',
]) {
  router.get(
    `/${endpoint}`,
    asyncHandler(async (req, res) => {
      const keys =
        endpoint === 'daily-report'
          ? ['business_date']
          : ['start_date', 'end_date'];

      const params = {};

      for (const key of keys) {
        const value = req.query[key];

        if (!isValidDate(value)) {
          return fail(
            res,
            400,
            `Parameter ${key} tidak valid. Gunakan YYYY-MM-DD.`
          );
        }

        params[key] = value;
      }

      if (
        params.start_date &&
        params.end_date &&
        params.start_date > params.end_date
      ) {
        return fail(
          res,
          400,
          'Tanggal awal tidak boleh melebihi tanggal akhir.'
        );
      }

      try {
        const data = await getAnalytics(
          endpoint,
          params
        );

        return ok(res, data);
      } catch (error) {
        if (error instanceof HttpError) {
          return fail(
            res,
            error.status,
            error.message
          );
        }

        throw error;
      }
    })
  );
}

export default router;
