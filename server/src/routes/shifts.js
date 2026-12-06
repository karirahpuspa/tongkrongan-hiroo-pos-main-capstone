import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, fail, ok } from '../utils/response.js';
import { idParam, validate } from '../middleware/validate.js';
import * as v from '../validators/schemas.js';

const router = Router();
router.param('id', idParam('ID shift'));

router.use(requireAuth, requireRole('owner', 'cashier'));

const getBusinessDate = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());

const isValidTime = (value) =>
  typeof value === 'string' &&
  /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

const createShiftCode = () => {
  const date = getBusinessDate().replaceAll('-', '');
  const random = randomBytes(3).toString('hex').toUpperCase();
  return `SH-${date}-${random}`;
};

const shiftSelect = `
  SELECT
    s.id,
    s.shift_code,
    s.cashier_id,
    cashier.name AS cashier_name,
    s.business_date,
    s.started_at,
    s.ended_at,
    s.opening_cash,
    s.expected_cash,
    s.actual_cash,
    s.difference,
    s.status,
    s.closed_by,
    closer.name AS closed_by_name,
    s.note,
    COALESCE((
      SELECT SUM(o.total) FROM orders o
      JOIN payments p ON p.order_id = o.id
      WHERE o.shift_id = s.id AND p.method = 'cash' AND p.status = 'paid'
    ), 0) AS cash_sales,
    COALESCE((
      SELECT SUM(o.total) FROM orders o
      JOIN payments p ON p.order_id = o.id
      WHERE o.shift_id = s.id AND p.method = 'qris' AND p.status = 'paid'
    ), 0) AS qris_sales,
    COALESCE((
      SELECT SUM(CASE
        WHEN rt.transaction_type = 'payment' AND rt.method = 'cash' THEN rt.amount
        WHEN rt.transaction_type = 'refund' AND rt.method = 'cash' THEN -rt.amount
        ELSE 0 END)
      FROM reservation_transactions rt WHERE rt.shift_id = s.id
    ), 0) AS reservation_cash,
    COALESCE((
      SELECT SUM(CASE WHEN rt.transaction_type = 'payment' THEN rt.amount ELSE -rt.amount END)
      FROM reservation_transactions rt
      WHERE rt.method = 'qris'
        AND (rt.shift_id = s.id
             OR (rt.shift_id IS NULL
                 AND rt.transaction_at >= s.started_at
                 AND rt.transaction_at < COALESCE(s.ended_at, NOW() + INTERVAL 1 DAY)))
    ), 0) AS reservation_qris,
    (
      SELECT COUNT(DISTINCT o.id) FROM orders o
      JOIN payments p ON p.order_id = o.id
      WHERE o.shift_id = s.id AND p.status = 'paid'
    ) AS paid_orders_count,
    (
      SELECT COUNT(*) FROM orders o
      WHERE o.shift_id = s.id AND o.status = 'cancelled'
    ) AS cancelled_count
  FROM shifts s
  JOIN users cashier ON cashier.id = s.cashier_id
  LEFT JOIN users closer ON closer.id = s.closed_by
`;

// GET /api/shifts
// Mengambil seluruh riwayat shift
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const [shifts] = await pool.query(
      `${shiftSelect} ORDER BY s.started_at DESC, s.id DESC`
    );

    return ok(res, shifts);
  })
);

// GET /api/shifts/active
// Mengambil shift yang sedang terbuka
router.get(
  '/active',
  asyncHandler(async (_req, res) => {
    const [shifts] = await pool.query(
      `${shiftSelect}
       WHERE s.status = 'open'
       ORDER BY s.started_at DESC
       LIMIT 1`
    );

    return ok(res, shifts[0] ?? null);
  })
);

// POST /api/shifts
// Body: { startTimeHHMM, openingCash }
router.post(
  '/',
  validate({ body: v.shiftOpen }),
  asyncHandler(async (req, res) => {
    const startTime = String(req.body?.startTimeHHMM ?? '');
    const openingCash = Number(req.body?.openingCash);

    if (!isValidTime(startTime)) {
      return fail(res, 400, 'Format jam mulai tidak valid (JJ:MM).');
    }

    if (!Number.isFinite(openingCash) || openingCash < 0) {
      return fail(res, 400, 'Modal awal kas minimal Rp 0.');
    }

    const connection = await pool.getConnection();
    let lockAcquired = false;
    let transactionStarted = false;

    try {
      const [lockRows] = await connection.query(
        "SELECT GET_LOCK('hiroo_open_shift', 5) AS acquired"
      );

      lockAcquired = lockRows[0]?.acquired === 1;

      if (!lockAcquired) {
        return fail(
          res,
          503,
          'Sistem sedang memproses pembukaan shift lain. Silakan coba kembali.'
        );
      }

      await connection.beginTransaction();
      transactionStarted = true;

      const [existing] = await connection.query(
        `SELECT id, shift_code
         FROM shifts
         WHERE status = 'open'
         LIMIT 1
         FOR UPDATE`
      );

      if (existing.length > 0) {
        await connection.rollback();
        transactionStarted = false;

        return fail(
          res,
          409,
          `Masih ada shift aktif (${existing[0].shift_code}). Tutup shift terlebih dahulu.`
        );
      }

      const businessDate = getBusinessDate();
      const startedAt = `${businessDate} ${startTime}:00`;
      const shiftCode = createShiftCode();

      const [result] = await connection.query(
        `INSERT INTO shifts (
          shift_code,
          cashier_id,
          business_date,
          started_at,
          opening_cash,
          status
        ) VALUES (?, ?, ?, ?, ?, 'open')`,
        [
          shiftCode,
          req.user.id,
          businessDate,
          startedAt,
          openingCash,
        ]
      );

      const [rows] = await connection.query(
        `${shiftSelect} WHERE s.id = ? LIMIT 1`,
        [result.insertId]
      );

      await connection.commit();
      transactionStarted = false;

      return ok(res, rows[0], 201);
    } finally {
      if (transactionStarted) {
        await connection.rollback();
      }

      if (lockAcquired) {
        await connection.query(
          "SELECT RELEASE_LOCK('hiroo_open_shift')"
        );
      }

      connection.release();
    }
  })
);

// PATCH /api/shifts/:id/close
// Body: { actualCash, note }
router.patch(
  '/:id/close',
  validate({ body: v.shiftClose }),
  asyncHandler(async (req, res) => {
    const shiftId = Number(req.params.id);
    const actualCash = Number(req.body?.actualCash);
    const note = String(req.body?.note ?? '').trim();

    if (!Number.isSafeInteger(shiftId) || shiftId <= 0) {
      return fail(res, 400, 'ID shift tidak valid.');
    }

    if (!Number.isFinite(actualCash) || actualCash < 0) {
      return fail(res, 400, 'Uang fisik kas wajib diisi (minimal Rp 0).');
    }

    const connection = await pool.getConnection();
    let transactionStarted = false;

    try {
      await connection.beginTransaction();
      transactionStarted = true;

      const [shifts] = await connection.query(
        `SELECT *
         FROM shifts
         WHERE id = ?
         LIMIT 1
         FOR UPDATE`,
        [shiftId]
      );

      if (shifts.length === 0) {
        await connection.rollback();
        transactionStarted = false;
        return fail(res, 404, 'Shift tidak ditemukan.');
      }

      const target = shifts[0];

      if (target.status === 'closed') {
        await connection.rollback();
        transactionStarted = false;
        return fail(res, 409, 'Shift ini sudah ditutup sebelumnya.');
      }

      const isClosingOtherShift =
        Number(target.cashier_id) !== Number(req.user.id);

      if (isClosingOtherShift && req.user.role !== 'owner') {
        await connection.rollback();
        transactionStarted = false;

        return fail(
          res,
          403,
          'Hanya Owner yang dapat menutup paksa shift milik kasir lain.'
        );
      }

      if (isClosingOtherShift && !note) {
        await connection.rollback();
        transactionStarted = false;

        return fail(
          res,
          400,
          'Catatan wajib diisi saat Owner menutup paksa shift kasir lain.'
        );
      }

      // Tutup shift = semua kegiatan shift ikut selesai:
      // pesanan Diproses -> Selesai, pesanan belum dibayar -> Dibatalkan.
      await connection.query(
        `UPDATE orders SET status = 'completed'
         WHERE shift_id = ? AND status = 'processing'`,
        [shiftId]
      );
      await connection.query(
        `UPDATE orders SET status = 'cancelled',
                cancel_reason = 'Shift ditutup sebelum pembayaran.',
                cancelled_by = ?, cancelled_at = NOW()
         WHERE shift_id = ? AND status = 'pending_payment'`,
        [req.user.id, shiftId]
      );

      const [summaryRows] = await connection.query(
        `SELECT
          COALESCE(SUM(
            CASE
              WHEN p.method = 'cash' AND p.status = 'paid'
              THEN o.total ELSE 0
            END
          ), 0) AS cash_sales,

          COALESCE(SUM(
            CASE
              WHEN p.method = 'qris' AND p.status = 'paid'
              THEN o.total ELSE 0
            END
          ), 0) AS qris_sales,

          COUNT(
            DISTINCT CASE
              WHEN p.status = 'paid' THEN o.id
            END
          ) AS paid_orders_count,

          COUNT(
            DISTINCT CASE
              WHEN o.status = 'cancelled' THEN o.id
            END
          ) AS cancelled_count

         FROM orders o
         LEFT JOIN payments p ON p.order_id = o.id
         WHERE o.shift_id = ?`,
        [shiftId]
      );

      const summary = summaryRows[0];
      const openingCash = Number(target.opening_cash);
      const cashSales = Number(summary.cash_sales);
      const [reservationRows] = await connection.query(
        `SELECT COALESCE(SUM(CASE
            WHEN transaction_type = 'payment' AND method = 'cash' THEN amount
            WHEN transaction_type = 'refund' AND method = 'cash' THEN -amount
            ELSE 0 END), 0) AS reservation_cash
         FROM reservation_transactions
         WHERE shift_id = ?`,
        [shiftId]
      );
      const reservationCash = Number(reservationRows[0].reservation_cash);
      const expectedCash = openingCash + cashSales + reservationCash;
      const roundedActual = Math.round(actualCash);
      const difference = roundedActual - expectedCash;

      await connection.query(
        `UPDATE shifts
         SET
           ended_at = NOW(),
           expected_cash = ?,
           actual_cash = ?,
           difference = ?,
           status = 'closed',
           closed_by = ?,
           note = ?
         WHERE id = ?`,
        [
          expectedCash,
          roundedActual,
          difference,
          req.user.id,
          note,
          shiftId,
        ]
      );

      const [updatedRows] = await connection.query(
        `${shiftSelect} WHERE s.id = ? LIMIT 1`,
        [shiftId]
      );

      await connection.commit();
      transactionStarted = false;

      return ok(res, {
        ...updatedRows[0],
        summary: {
          opening_cash: openingCash,
          cash_sales: cashSales,
          qris_sales: Number(summary.qris_sales),
          expected_cash: expectedCash,
          actual_cash: roundedActual,
          difference,
          paid_orders_count: Number(summary.paid_orders_count),
          cancelled_count: Number(summary.cancelled_count),
        },
      });
    } finally {
      if (transactionStarted) {
        await connection.rollback();
      }

      connection.release();
    }
  })
);

export default router;