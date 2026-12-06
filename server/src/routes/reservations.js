import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, fail, ok, HttpError } from '../utils/response.js';
import { idParam, validate } from '../middleware/validate.js';
import * as v from '../validators/schemas.js';

const router = Router();
router.param('id', idParam('ID reservasi'));

router.use(requireAuth, requireRole('owner', 'cashier'));

const isValidDate = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00Z`);

  return (
    !Number.isNaN(date.getTime()) &&
    date.toISOString().slice(0, 10) === value
  );
};

const isValidTime = (value) =>
  typeof value === 'string' &&
  /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(value);

const createReservationNumber = () =>
  `RSV-${Date.now()}-${randomBytes(3).toString('hex').toUpperCase()}`;


// GET /api/reservations
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const [reservations] = await pool.query(
      `SELECT
        r.id,
        r.reservation_number,
        r.customer_name,
        r.customer_phone,
        r.reservation_date,
        r.reservation_time,
        r.service_type,
        r.table_number,
        r.note,
        r.total,
        r.status,
        r.created_by,
        u.name AS created_by_name,
        r.created_at,
        r.updated_at,
        COALESCE(t.paid, 0) AS total_paid,
        COALESCE(t.refunded, 0) AS total_refunded
      FROM reservations r
      LEFT JOIN users u ON u.id = r.created_by
      LEFT JOIN (
        SELECT
          reservation_id,
          SUM(CASE WHEN transaction_type = 'payment' THEN amount ELSE 0 END) AS paid,
          SUM(CASE WHEN transaction_type = 'refund' THEN amount ELSE 0 END) AS refunded
        FROM reservation_transactions
        GROUP BY reservation_id
      ) t ON t.reservation_id = r.id
      ORDER BY r.reservation_date DESC, r.reservation_time DESC, r.created_at DESC`
    );

    if (reservations.length === 0) {
      return ok(res, []);
    }

    const reservationIds = reservations.map(
      (reservation) => reservation.id
    );

    const placeholders = reservationIds.map(() => '?').join(', ');

    const [items] = await pool.query(
      `SELECT
        reservation_id,
        menu_id,
        menu_name,
        quantity,
        unit_price,
        subtotal
      FROM reservation_items
      WHERE reservation_id IN (${placeholders})`,
      reservationIds
    );

    const itemsMap = new Map();

    for (const item of items) {
      if (!itemsMap.has(item.reservation_id)) {
        itemsMap.set(item.reservation_id, []);
      }

      itemsMap.get(item.reservation_id).push({
        menu_id: item.menu_id,
        menu_name: item.menu_name,
        quantity: item.quantity,
        unit_price: item.unit_price,
        subtotal: item.subtotal,
      });
    }

    const result = reservations.map((reservation) => ({
      ...reservation,
      items: itemsMap.get(reservation.id) || [],
    }));

    return ok(res, result);
  })
);


 // GET /api/reservations/transactions?from=YYYY-MM-DD&to=YYYY-MM-DD
// Riwayat semua DP / pelunasan / pembayaran penuh / refund reservasi.
// Owner: semua (from/to opsional, berdasarkan tanggal transaksi WIB).
// Kasir: hanya transaksi pada shift yang sedang terbuka.
router.get(
  '/transactions',
  validate({ query: v.dateRangeQuery }),
  asyncHandler(async (req, res) => {
    const where = [];
    const params = [];

    if (req.user.role !== 'owner') {
      where.push(`(
        rt.shift_id IN (SELECT id FROM shifts WHERE status = 'open')
        OR (rt.shift_id IS NULL AND rt.transaction_at >=
            COALESCE((SELECT MAX(started_at) FROM shifts WHERE status = 'open'), '9999-12-31'))
      )`);
    } else {
      const dateRe = /^\d{4}-\d{2}-\d{2}$/;
      if (typeof req.query.from === 'string' && dateRe.test(req.query.from)) {
        where.push('DATE(rt.transaction_at) >= ?');
        params.push(req.query.from);
      }
      if (typeof req.query.to === 'string' && dateRe.test(req.query.to)) {
        where.push('DATE(rt.transaction_at) <= ?');
        params.push(req.query.to);
      }
    }

    const [rows] = await pool.query(
      `SELECT
         rt.id, rt.reservation_id, r.reservation_number, r.customer_name,
         r.reservation_date, r.reservation_time, r.service_type,
         r.status AS reservation_status, r.total AS reservation_total,
         rt.transaction_type, rt.payment_stage, rt.method, rt.amount,
         rt.amount_received, rt.change_amount,
         rt.qris_account_number, rt.qris_account_name,
         rt.shift_id, rt.processed_by, u.name AS processed_by_name,
         rt.transaction_at, rt.note
       FROM reservation_transactions rt
       JOIN reservations r ON r.id = rt.reservation_id
       JOIN users u ON u.id = rt.processed_by
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY rt.transaction_at DESC, rt.id DESC`,
      params
    );

    // Kasir tidak boleh melihat data rekening QRIS yang tersimpan.
    const result =
      req.user.role === 'owner'
        ? rows
        : rows.map((row) => ({
            ...row,
            qris_account_number: null,
            qris_account_name: null,
          }));
    return ok(res, result);
  })
);

// GET /api/reservations/:id
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const reservationId = Number(req.params.id);

    if (!Number.isSafeInteger(reservationId) || reservationId <= 0) {
      return fail(res, 400, 'ID reservasi tidak valid.');
    }

    const [reservations] = await pool.query(
      `SELECT
        id,
        reservation_number,
        customer_name,
        customer_phone,
        reservation_date,
        reservation_time,
        service_type,
        table_number,
        note,
        total,
        status,
        created_by,
        updated_by,
        cancelled_by,
        cancelled_at,
        created_at,
        updated_at
      FROM reservations
      WHERE id = ?
      LIMIT 1`,
      [reservationId]
    );

    if (reservations.length === 0) {
      return fail(res, 404, 'Reservasi tidak ditemukan.');
    }

    const reservation = reservations[0];

    const [items] = await pool.query(
      `SELECT
        menu_id,
        menu_name,
        quantity,
        unit_price,
        subtotal
      FROM reservation_items
      WHERE reservation_id = ?`,
      [reservationId]
    );

    const [transactions] = await pool.query(
      `SELECT
        id,
        transaction_type,
        payment_stage,
        method,
        amount,
        amount_received,
        change_amount,
        qris_account_number,
        qris_account_name,
        shift_id,
        processed_by,
        transaction_at,
        note
      FROM reservation_transactions
      WHERE reservation_id = ?
      ORDER BY transaction_at ASC, id ASC`,
      [reservationId]
    );

    const [statusHistory] = await pool.query(
      `SELECT
        id,
        old_status,
        new_status,
        changed_by,
        changed_at,
        note
      FROM reservation_status_history
      WHERE reservation_id = ?
      ORDER BY changed_at ASC, id ASC`,
      [reservationId]
    );

    return ok(res, {
      ...reservation,
      items,
      transactions,
      status_history: statusHistory,
    });
  })
);


// PATCH /api/reservations/:id/status
router.patch(
  '/:id/status',
  validate({ body: v.reservationStatus }),
  asyncHandler(async (req, res) => {
    const reservationId = Number(req.params.id);
    const targetStatus = req.body?.status;
    const note = String(req.body?.note ?? '').trim();
    const overrideReason = String(
      req.body?.override_reason ?? ''
    ).trim();

    const allowedStatuses = [
      'confirmed',
      'arrived',
      'no_show',
      'cancelled',
      'completed',
    ];

    if (!Number.isSafeInteger(reservationId) || reservationId <= 0) {
      return fail(res, 400, 'ID reservasi tidak valid.');
    }

    if (!allowedStatuses.includes(targetStatus)) {
      return fail(res, 400, 'Status reservasi tidak valid.');
    }

    if (note.length > 65535 || overrideReason.length > 65535) {
      return fail(res, 400, 'Catatan terlalu panjang.');
    }

    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      const [reservations] = await connection.query(
        `SELECT
          id,
          reservation_number,
          reservation_date,
          reservation_time,
          total,
          status,
          TIMESTAMPDIFF(
            MINUTE,
            NOW(),
            TIMESTAMP(reservation_date, reservation_time)
          ) AS minutes_until
        FROM reservations
        WHERE id = ?
        LIMIT 1
        FOR UPDATE`,
        [reservationId]
      );

      if (reservations.length === 0) {
        throw new HttpError(404, 'Reservasi tidak ditemukan.');
      }

      const reservation = reservations[0];
      const currentStatus = reservation.status;
      const minutesUntil = Number(reservation.minutes_until);

      const allowedTransitions = {
        pending_confirmation: ['confirmed', 'cancelled'],
        confirmed: ['arrived', 'no_show', 'cancelled'],
        arrived: ['completed'],
        no_show: [],
        cancelled: [],
        completed: [],
      };

      if (!allowedTransitions[currentStatus]?.includes(targetStatus)) {
        throw new HttpError(
          400,
          `Perubahan status dari ${currentStatus} ke ${targetStatus} tidak diperbolehkan.`
        );
      }

      // No-show hanya boleh ditandai setelah waktu reservasi terlewati.
      if (targetStatus === 'no_show' && minutesUntil > 0) {
        throw new HttpError(
          400,
          'Reservasi belum melewati waktu yang dijadwalkan.'
        );
      }

      // Pembatalan setelah cutoff hanya boleh dilakukan Owner
      // dengan alasan override.
      if (targetStatus === 'cancelled' && minutesUntil <= 60) {
        if (req.user.role !== 'owner') {
          throw new HttpError(
            403,
            'Pembatalan setelah batas waktu hanya dapat dilakukan Owner.'
          );
        }

        if (!overrideReason) {
          throw new HttpError(
            400,
            'Alasan override wajib diisi untuk pembatalan setelah cutoff.'
          );
        }
      }

      let finalStatus = targetStatus;
      let historyNote = note || null;

      // Periksa pembayaran ketika pelanggan datang atau
      // ketika reservasi akan diselesaikan.
      if (targetStatus === 'arrived' || targetStatus === 'completed') {
        const [paymentRows] = await connection.query(
          `SELECT
            COALESCE(
              SUM(
                CASE
                  WHEN transaction_type = 'payment' THEN amount
                  WHEN transaction_type = 'refund' THEN -amount
                  ELSE 0
                END
              ),
              0
            ) AS net_paid
          FROM reservation_transactions
          WHERE reservation_id = ?`,
          [reservationId]
        );

        const netPaid = Number(paymentRows[0].net_paid);
        const total = Number(reservation.total);
        const isFullyPaid = netPaid >= total;

        if (targetStatus === 'completed' && !isFullyPaid) {
          throw new HttpError(
            400,
            'Reservasi belum dapat diselesaikan karena pembayaran belum lunas.'
          );
        }

        // Jika pembayaran sudah lunas sebelum pelanggan datang,
        // status langsung menjadi completed ketika pelanggan datang.
        if (targetStatus === 'arrived' && isFullyPaid) {
          finalStatus = 'completed';
          historyNote =
            note || 'Pelanggan datang dan pembayaran sudah lunas.';
        }
      }

      if (targetStatus === 'cancelled') {
        if (overrideReason) {
          historyNote = note
            ? `${note} | Alasan override: ${overrideReason}`
            : `Alasan override: ${overrideReason}`;
        } else {
          historyNote = note || 'Reservasi dibatalkan.';
        }

        await connection.query(
          `UPDATE reservations
           SET
             status = ?,
             updated_by = ?,
             cancelled_by = ?,
             cancelled_at = NOW()
           WHERE id = ?`,
          [finalStatus, req.user.id, req.user.id, reservationId]
        );
      } else {
        if (finalStatus === 'arrived' && !historyNote) {
          historyNote = 'Pelanggan telah datang.';
        }

        if (finalStatus === 'no_show' && !historyNote) {
          historyNote = 'Pelanggan tidak datang.';
        }

        await connection.query(
          `UPDATE reservations
           SET
             status = ?,
             updated_by = ?
           WHERE id = ?`,
          [finalStatus, req.user.id, reservationId]
        );
      }

      await connection.query(
        `INSERT INTO reservation_status_history (
          reservation_id,
          old_status,
          new_status,
          changed_by,
          note
        ) VALUES (?, ?, ?, ?, ?)`,
        [
          reservationId,
          currentStatus,
          finalStatus,
          req.user.id,
          historyNote,
        ]
      );

      await connection.commit();

      return ok(res, {
        id: reservationId,
        reservation_number: reservation.reservation_number,
        previous_status: currentStatus,
        status: finalStatus,
        updated_by: req.user.id,
        note: historyNote,
      });
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  })
);


// POST /api/reservations
router.post(
  '/',
  validate({ body: v.reservationCreate }),
  asyncHandler(async (req, res) => {
    const customerName = String(req.body?.customer_name ?? '').trim();
    const customerPhone = String(req.body?.customer_phone ?? '').trim();
    const reservationDate = req.body?.reservation_date;
    const reservationTime = req.body?.reservation_time;
    const serviceType = req.body?.service_type;
    const note = String(req.body?.note ?? '').trim();
    const items = req.body?.items;

    if (!customerName || !customerPhone) {
      return fail(res, 400, 'Nama dan nomor telepon pelanggan wajib diisi.');
    }

    if (customerName.length > 120 || customerPhone.length > 30) {
      return fail(res, 400, 'Nama atau nomor telepon terlalu panjang.');
    }

    if (!isValidDate(reservationDate)) {
      return fail(res, 400, 'Tanggal reservasi tidak valid.');
    }

    if (!isValidTime(reservationTime)) {
      return fail(res, 400, 'Waktu reservasi tidak valid.');
    }

    if (!['dine_in', 'takeaway'].includes(serviceType)) {
      return fail(res, 400, 'Jenis layanan tidak valid.');
    }

    if (note.length > 65535) {
      return fail(res, 400, 'Catatan reservasi terlalu panjang.');
    }

    if (!Array.isArray(items) || items.length === 0) {
      return fail(res, 400, 'Pilih minimal satu menu untuk reservasi.');
    }

    // Validasi dan gabungkan menu yang memiliki ID sama.
    const itemMap = new Map();

    for (const item of items) {
      const menuId = Number(item?.menu_id);
      const quantity = Number(item?.quantity);

      if (
        !Number.isSafeInteger(menuId) ||
        menuId <= 0 ||
        !Number.isSafeInteger(quantity) ||
        quantity <= 0 ||
        quantity > 99
      ) {
        return fail(res, 400, 'Data menu atau jumlah pesanan tidak valid.');
      }

      const currentQuantity = (itemMap.get(menuId) || 0) + quantity;

      if (currentQuantity > 99) {
        return fail(res, 400, 'Jumlah setiap menu maksimal 99.');
      }

      itemMap.set(menuId, currentQuantity);
    }

    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      const menuIds = [...itemMap.keys()];
      const placeholders = menuIds.map(() => '?').join(', ');

      const [menus] = await connection.query(
        `SELECT id, name, price
         FROM menus
         WHERE id IN (${placeholders})
           AND is_available = TRUE
           AND is_active = TRUE`,
        menuIds
      );

      if (menus.length !== menuIds.length) {
        throw new HttpError(
          400,
          'Ada menu yang tidak ditemukan atau sedang tidak tersedia.'
        );
      }

      const menuMap = new Map(menus.map((menu) => [menu.id, menu]));

      const reservationItems = menuIds.map((menuId) => {
        const menu = menuMap.get(menuId);
        const quantity = itemMap.get(menuId);
        const unitPrice = Number(menu.price);

        return {
          menu_id: menu.id,
          menu_name: menu.name,
          quantity,
          unit_price: unitPrice,
          subtotal: unitPrice * quantity,
        };
      });

      const total = reservationItems.reduce(
        (sum, item) => sum + item.subtotal,
        0
      );

      if (!Number.isSafeInteger(total)) {
        throw new HttpError(400, 'Total reservasi tidak valid.');
      }

      const reservationNumber = createReservationNumber();

      const [reservationResult] = await connection.query(
        `INSERT INTO reservations (
          reservation_number,
          customer_name,
          customer_phone,
          reservation_date,
          reservation_time,
          service_type,
          note,
          total,
          status,
          created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending_confirmation', ?)`,
        [
          reservationNumber,
          customerName,
          customerPhone,
          reservationDate,
          reservationTime,
          serviceType,
          note || null,
          total,
          req.user.id,
        ]
      );

      const reservationId = reservationResult.insertId;

      for (const item of reservationItems) {
        await connection.query(
          `INSERT INTO reservation_items (
            reservation_id,
            menu_id,
            menu_name,
            quantity,
            unit_price,
            subtotal
          ) VALUES (?, ?, ?, ?, ?, ?)`,
          [
            reservationId,
            item.menu_id,
            item.menu_name,
            item.quantity,
            item.unit_price,
            item.subtotal,
          ]
        );
      }

      await connection.query(
        `INSERT INTO reservation_status_history (
          reservation_id,
          old_status,
          new_status,
          changed_by,
          note
        ) VALUES (?, NULL, 'pending_confirmation', ?, ?)`,
        [
          reservationId,
          req.user.id,
          'Reservasi dibuat.',
        ]
      );

      await connection.commit();

      return ok(
        res,
        {
          id: reservationId,
          reservation_number: reservationNumber,
          customer_name: customerName,
          customer_phone: customerPhone,
          reservation_date: reservationDate,
          reservation_time: reservationTime,
          service_type: serviceType,
          note: note || null,
          items: reservationItems,
          total,
          status: 'pending_confirmation',
          created_by: req.user.id,
        },
        201
      );
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  })
);


// POST /api/reservations/:id/transactions
router.post(
  '/:id/transactions',
  validate({ body: v.reservationPayment }),
  asyncHandler(async (req, res) => {
    const reservationId = Number(req.params.id);
    const amount = Number(req.body?.amount);
    const method = req.body?.method;
    const amountReceived =
      req.body?.amount_received === undefined ||
      req.body?.amount_received === null ||
      req.body?.amount_received === ''
        ? null
        : Number(req.body.amount_received);
    const qrisAccountNumber = String(
      req.body?.qris_account_number ?? ''
    ).trim();
    const qrisAccountName = String(
      req.body?.qris_account_name ?? ''
    ).trim();
    const note = String(req.body?.note ?? '').trim();

    if (!Number.isSafeInteger(reservationId) || reservationId <= 0) {
      return fail(res, 400, 'ID reservasi tidak valid.');
    }

    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      Math.round(amount * 100) !== amount * 100
    ) {
      return fail(res, 400, 'Nominal pembayaran tidak valid.');
    }

    if (!['cash', 'qris'].includes(method)) {
      return fail(res, 400, 'Metode pembayaran tidak valid.');
    }

    if (method === 'cash') {
      if (
        !Number.isFinite(amountReceived) ||
        amountReceived < amount ||
        Math.round(amountReceived * 100) !== amountReceived * 100
      ) {
        return fail(
          res,
          400,
          'Uang yang diterima harus valid dan tidak kurang dari nominal pembayaran.'
        );
      }
    }

    if (method === 'qris' && amountReceived !== null) {
      return fail(
        res,
        400,
        'Pembayaran QRIS tidak menggunakan nominal uang diterima.'
      );
    }

    if (
      note.length > 65535 ||
      qrisAccountNumber.length > 100 ||
      qrisAccountName.length > 120
    ) {
      return fail(res, 400, 'Data transaksi terlalu panjang.');
    }

    const changeAmount =
      method === 'cash'
        ? Math.round((amountReceived - amount) * 100) / 100
        : 0;

    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      const [reservations] = await connection.query(
        `SELECT id, reservation_number, total, status
         FROM reservations
         WHERE id = ?
         LIMIT 1
         FOR UPDATE`,
        [reservationId]
      );

      if (reservations.length === 0) {
        throw new HttpError(404, 'Reservasi tidak ditemukan.');
      }

      const reservation = reservations[0];

      if (!['confirmed', 'arrived'].includes(reservation.status)) {
        throw new HttpError(
          400,
          'Pembayaran hanya dapat dicatat untuk reservasi yang sudah dikonfirmasi atau pelanggan yang sudah datang.'
        );
      }

      const [paymentRows] = await connection.query(
        `SELECT
          COALESCE(
            SUM(
              CASE
                WHEN transaction_type = 'payment' THEN amount
                WHEN transaction_type = 'refund' THEN -amount
                ELSE 0
              END
            ),
            0
          ) AS net_paid
         FROM reservation_transactions
         WHERE reservation_id = ?`,
        [reservationId]
      );

      const totalCents = Math.round(Number(reservation.total) * 100);
      const netPaidCents = Math.round(
        Number(paymentRows[0].net_paid) * 100
      );
      const amountCents = Math.round(amount * 100);
      const outstandingCents = totalCents - netPaidCents;

      if (outstandingCents <= 0) {
        throw new HttpError(400, 'Reservasi sudah lunas.');
      }

      if (amountCents > outstandingCents) {
        throw new HttpError(
          400,
          'Nominal pembayaran melebihi sisa tagihan.'
        );
      }

      let paymentStage;

      if (netPaidCents === 0 && amountCents === totalCents) {
        paymentStage = 'full_payment';
      } else if (netPaidCents === 0) {
        paymentStage = 'deposit';
      } else {
        paymentStage = 'settlement';
      }

      // Transaksi dicatat ke shift yang sedang terbuka. Tunai wajib punya shift;
      // QRIS boleh tanpa shift (shift_id kosong).
      const [openShifts] = await connection.query(
        `SELECT id FROM shifts WHERE status = 'open' ORDER BY started_at DESC LIMIT 1`
      );
      if (method === 'cash' && openShifts.length === 0) {
        throw new HttpError(
          400,
          'Pembayaran tunai hanya bisa dicatat saat ada shift aktif. Buka shift terlebih dahulu atau gunakan QRIS.'
        );
      }
      const shiftId = openShifts.length > 0 ? openShifts[0].id : null;

      await connection.query(
        `INSERT INTO reservation_transactions (
          reservation_id,
          transaction_type,
          payment_stage,
          method,
          amount,
          amount_received,
          change_amount,
          qris_account_number,
          qris_account_name,
          shift_id,
          processed_by,
          note
        ) VALUES (?, 'payment', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          reservationId,
          paymentStage,
          method,
          amount,
          amountReceived,
          changeAmount,
          method === 'qris' ? qrisAccountNumber || null : null,
          method === 'qris' ? qrisAccountName || null : null,
          shiftId,
          req.user.id,
          note || null,
        ]
      );

      const newPaidCents = netPaidCents + amountCents;
      const remainingCents = totalCents - newPaidCents;
      let finalStatus = reservation.status;

      if (
        reservation.status === 'arrived' &&
        remainingCents === 0
      ) {
        finalStatus = 'completed';

        await connection.query(
          `UPDATE reservations
           SET status = 'completed', updated_by = ?
           WHERE id = ?`,
          [req.user.id, reservationId]
        );

        await connection.query(
          `INSERT INTO reservation_status_history (
            reservation_id,
            old_status,
            new_status,
            changed_by,
            note
          ) VALUES (?, 'arrived', 'completed', ?, ?)`,
          [
            reservationId,
            req.user.id,
            'Pembayaran telah lunas.',
          ]
        );
      }

      await connection.commit();

      return ok(
        res,
        {
          reservation_id: reservationId,
          reservation_number: reservation.reservation_number,
          transaction_type: 'payment',
          payment_stage: paymentStage,
          method,
          amount,
          amount_received: amountReceived,
          change_amount: changeAmount,
          total: totalCents / 100,
          total_paid: newPaidCents / 100,
          remaining: remainingCents / 100,
          reservation_status: finalStatus,
          processed_by: req.user.id,
        },
        201
      );
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  })
);


// POST /api/reservations/:id/refunds
router.post(
  '/:id/refunds',
  validate({ body: v.reservationRefund }),
  asyncHandler(async (req, res) => {
    const reservationId = Number(req.params.id);
    const amount = Number(req.body?.amount);
    const method = req.body?.method;
    const reason = String(req.body?.reason ?? '').trim();

    if (!Number.isSafeInteger(reservationId) || reservationId <= 0) {
      return fail(res, 400, 'ID reservasi tidak valid.');
    }

    if (
      !Number.isFinite(amount) ||
      amount <= 0 ||
      Math.round(amount * 100) !== amount * 100
    ) {
      return fail(res, 400, 'Nominal refund tidak valid.');
    }

    if (!['cash', 'qris'].includes(method)) {
      return fail(res, 400, 'Metode refund tidak valid.');
    }

    if (!reason) {
      return fail(res, 400, 'Alasan refund wajib diisi.');
    }

    if (reason.length > 65535) {
      return fail(res, 400, 'Alasan refund terlalu panjang.');
    }

    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();

      const [reservations] = await connection.query(
        `SELECT id, reservation_number, total, status
         FROM reservations
         WHERE id = ?
         LIMIT 1
         FOR UPDATE`,
        [reservationId]
      );

      if (reservations.length === 0) {
        throw new HttpError(404, 'Reservasi tidak ditemukan.');
      }

      const reservation = reservations[0];

      if (!['cancelled', 'completed'].includes(reservation.status)) {
        throw new HttpError(
          400,
          'Refund hanya dapat dicatat untuk reservasi yang dibatalkan atau selesai.'
        );
      }

      const [transactionRows] = await connection.query(
        `SELECT
          COALESCE(
            SUM(
              CASE
                WHEN transaction_type = 'payment' THEN amount
                WHEN transaction_type = 'refund' THEN -amount
                ELSE 0
              END
            ),
            0
          ) AS net_paid
         FROM reservation_transactions
         WHERE reservation_id = ?`,
        [reservationId]
      );

      const netPaidCents = Math.round(
        Number(transactionRows[0].net_paid) * 100
      );
      const refundCents = Math.round(amount * 100);

      if (netPaidCents <= 0) {
        throw new HttpError(
          400,
          'Tidak ada pembayaran yang dapat dikembalikan.'
        );
      }

      if (refundCents > netPaidCents) {
        throw new HttpError(
          400,
          'Nominal refund melebihi total pembayaran bersih.'
        );
      }

      const [openShifts] = await connection.query(
        `SELECT id FROM shifts WHERE status = 'open' ORDER BY started_at DESC LIMIT 1`
      );
      if (method === 'cash' && openShifts.length === 0) {
        throw new HttpError(
          400,
          'Refund tunai hanya bisa dicatat saat ada shift aktif. Buka shift terlebih dahulu atau gunakan QRIS.'
        );
      }
      const shiftId = openShifts.length > 0 ? openShifts[0].id : null;

      await connection.query(
        `INSERT INTO reservation_transactions (
          reservation_id,
          transaction_type,
          payment_stage,
          method,
          amount,
          amount_received,
          change_amount,
          qris_account_number,
          qris_account_name,
          shift_id,
          processed_by,
          note
        ) VALUES (?, 'refund', NULL, ?, ?, NULL, 0, NULL, NULL, ?, ?, ?)`,
        [
          reservationId,
          method,
          amount,
          shiftId,
          req.user.id,
          reason,
        ]
      );

      const remainingPaidCents = netPaidCents - refundCents;

      await connection.commit();

      return ok(
        res,
        {
          reservation_id: reservationId,
          reservation_number: reservation.reservation_number,
          transaction_type: 'refund',
          method,
          amount,
          total_paid_before_refund: netPaidCents / 100,
          total_paid_after_refund: remainingPaidCents / 100,
          reservation_status: reservation.status,
          processed_by: req.user.id,
          reason,
        },
        201
      );
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  })
);


export default router;