import { Router } from 'express';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, fail, ok, HttpError } from '../utils/response.js';
import { idParam, validate } from '../middleware/validate.js';
import * as v from '../validators/schemas.js';

const router = Router();
router.param('id', idParam('ID pesanan'));

router.use(requireAuth, requireRole('owner', 'cashier'));

const SERVICE_TYPES = ['dine_in', 'takeaway'];
const PAYMENT_METHODS = ['cash', 'qris'];
const MAX_QTY = 99;

/* ------------------------------------------------------------------ */
/* Pembaca & penyusun data                                             */
/* ------------------------------------------------------------------ */

const orderSelect = `
  SELECT
    o.id, o.order_number, o.idempotency_key, o.shift_id, o.business_date,
    o.cashier_id, cashier.name AS cashier_name,
    o.customer_name, o.service_type, o.table_number, o.note, o.total, o.status,
    o.cancel_reason, o.cancelled_by, canceller.name AS cancelled_by_name,
    o.cancelled_at, o.created_at, o.updated_at
  FROM orders o
  JOIN users cashier ON cashier.id = o.cashier_id
  LEFT JOIN users canceller ON canceller.id = o.cancelled_by
`;

// Kasir tidak boleh melihat data rekening QRIS yang tersimpan (FR-34).
const maskPayment = (payment, role) =>
  role === 'owner' || !payment
    ? payment
    : { ...payment, qris_account_number: null, qris_account_name: null };

async function attachDetails(executor, orders, role) {
  if (orders.length === 0) return [];
  const ids = orders.map((o) => o.id);
  const placeholders = ids.map(() => '?').join(', ');

  const [items] = await executor.query(
    `SELECT oi.id, oi.order_id, oi.menu_id, m.code AS menu_code, oi.menu_name,
            oi.quantity, oi.unit_price, oi.subtotal
     FROM order_items oi
     JOIN menus m ON m.id = oi.menu_id
     WHERE oi.order_id IN (${placeholders})
     ORDER BY oi.id ASC`,
    ids
  );
  const [payments] = await executor.query(
    `SELECT id, order_id, method, status, amount_paid, change_amount,
            qris_account_number, qris_account_name, paid_at, sheet_synced_at
     FROM payments
     WHERE order_id IN (${placeholders})`,
    ids
  );

  const itemsByOrder = new Map();
  for (const { order_id, ...item } of items) {
    if (!itemsByOrder.has(order_id)) itemsByOrder.set(order_id, []);
    itemsByOrder.get(order_id).push(item);
  }
  const paymentByOrder = new Map();
  for (const { order_id, ...payment } of payments) {
    paymentByOrder.set(order_id, maskPayment(payment, role));
  }

  return orders.map((o) => ({
    ...o,
    note: o.note ?? '',
    items: itemsByOrder.get(o.id) ?? [],
    payment: paymentByOrder.get(o.id) ?? null,
  }));
}

async function loadOrder(executor, orderId, role) {
  const [rows] = await executor.query(`${orderSelect} WHERE o.id = ? LIMIT 1`, [orderId]);
  if (rows.length === 0) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  const [order] = await attachDetails(executor, rows, role);
  return order;
}

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new HttpError(400, 'ID pesanan tidak valid.');
  }
  return id;
};

async function withTransaction(fn) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await fn(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function lockOrder(connection, orderId) {
  const [rows] = await connection.query(
    'SELECT id, order_number, total, status FROM orders WHERE id = ? LIMIT 1 FOR UPDATE',
    [orderId]
  );
  if (rows.length === 0) throw new HttpError(404, 'Pesanan tidak ditemukan.');
  return rows[0];
}

/* ------------------------------------------------------------------ */
/* Validasi input                                                      */
/* ------------------------------------------------------------------ */

function readOrderFields(body, { requireService = true } = {}) {
  const customerName = String(body?.customer_name ?? '').trim();
  const note = String(body?.note ?? '').trim();
  if (!customerName) throw new HttpError(400, 'Nama pelanggan wajib diisi.');
  if (customerName.length > 120) throw new HttpError(400, 'Nama pelanggan terlalu panjang.');
  if (note.length > 65535) throw new HttpError(400, 'Catatan pesanan terlalu panjang.');

  const fields = { customerName, note };

  if (requireService) {
    const serviceType = body?.service_type;
    if (!SERVICE_TYPES.includes(serviceType)) {
      throw new HttpError(400, 'Jenis layanan tidak valid.');
    }
    const tableNumber = String(body?.table_number ?? '').trim();
    if (serviceType === 'dine_in' && !tableNumber) {
      throw new HttpError(400, 'Nomor meja wajib diisi untuk makan di sini.');
    }
    if (tableNumber.length > 30) throw new HttpError(400, 'Nomor meja terlalu panjang.');
    fields.serviceType = serviceType;
    fields.tableNumber = serviceType === 'dine_in' ? tableNumber : null;
  }
  return fields;
}

// Menggabungkan item ber-menu sama, lalu memakai HARGA DARI DATABASE (bukan dari klien).
async function resolveItems(connection, rawItems) {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    throw new HttpError(400, 'Keranjang pesanan masih kosong.');
  }
  const quantities = new Map();
  for (const raw of rawItems) {
    const menuId = Number(raw?.menu_id);
    const quantity = Number(raw?.quantity);
    if (!Number.isSafeInteger(menuId) || menuId <= 0) {
      throw new HttpError(400, 'Menu tidak ditemukan.');
    }
    if (!Number.isInteger(quantity) || quantity <= 0) {
      throw new HttpError(400, 'Jumlah item harus lebih dari 0.');
    }
    const merged = (quantities.get(menuId) ?? 0) + quantity;
    if (merged > MAX_QTY) throw new HttpError(400, `Jumlah setiap menu maksimal ${MAX_QTY}.`);
    quantities.set(menuId, merged);
  }

  const menuIds = [...quantities.keys()];
  const [menus] = await connection.query(
    `SELECT id, name, price, is_active, is_available
     FROM menus WHERE id IN (${menuIds.map(() => '?').join(', ')})`,
    menuIds
  );
  const byId = new Map(menus.map((m) => [m.id, m]));

  const items = menuIds.map((menuId) => {
    const menu = byId.get(menuId);
    if (!menu) throw new HttpError(400, 'Menu tidak ditemukan.');
    if (!menu.is_active || !menu.is_available) {
      throw new HttpError(400, `Menu "${menu.name}" sedang habis atau nonaktif.`);
    }
    const quantity = quantities.get(menuId);
    const unitPrice = Number(menu.price);
    return {
      menu_id: menuId,
      menu_name: menu.name,
      quantity,
      unit_price: unitPrice,
      subtotal: unitPrice * quantity,
    };
  });
  const total = items.reduce((sum, item) => sum + item.subtotal, 0);
  return { items, total };
}

async function replaceItems(connection, orderId, items) {
  await connection.query('DELETE FROM order_items WHERE order_id = ?', [orderId]);
  for (const item of items) {
    await connection.query(
      `INSERT INTO order_items (order_id, menu_id, menu_name, quantity, unit_price, subtotal)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [orderId, item.menu_id, item.menu_name, item.quantity, item.unit_price, item.subtotal]
    );
  }
}

/* ------------------------------------------------------------------ */
/* Sinkronisasi Google Sheets (non-blocking)                           */
/* ------------------------------------------------------------------ */

let sheetsModule;
let sheetsUnavailableLogged = false;

function syncToSheet(orderId) {
  // Lewati sinkronisasi jika konfigurasi Google Sheets belum lengkap.
  const sheetsConfigured = [
    'GOOGLE_SHEETS_ID',
    'GOOGLE_SERVICE_ACCOUNT_EMAIL',
    'GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY',
  ].every((key) => Boolean(process.env[key]?.trim()));

  if (!sheetsConfigured) return;

  (async () => {
    try {
      sheetsModule ??= await import('../services/googleSheetsService.js');
      await sheetsModule.appendTransactionToSheet(pool, orderId);
    } catch (error) {
      if (error?.code === 'ERR_MODULE_NOT_FOUND') {
        if (!sheetsUnavailableLogged) {
          sheetsUnavailableLogged = true;
          console.warn('Layanan Google Sheets tidak ditemukan, sinkronisasi dilewati.');
        }
        return;
      }
      console.error(`Sinkronisasi Google Sheets gagal (order ${orderId}):`, error.message);
    }
  })();
}

/* ------------------------------------------------------------------ */
/* Endpoint                                                            */
/* ------------------------------------------------------------------ */

// Cakupan data: Owner melihat semua. Kasir melihat pesanan shift yang sedang terbuka
// dan pesanan miliknya yang belum selesai dari shift sebelumnya.
const cashierScope = `(o.shift_id IN (SELECT id FROM shifts WHERE status = 'open')
  OR (o.cashier_id = ? AND o.status IN ('pending_payment', 'processing')))`;

// GET /api/orders?from=YYYY-MM-DD&to=YYYY-MM-DD  (from/to hanya berlaku untuk Owner)
router.get(
  '/',
  validate({ query: v.dateRangeQuery }),
  asyncHandler(async (req, res) => {
    const where = [];
    const params = [];

    if (req.user.role !== 'owner') {
      where.push(cashierScope);
      params.push(req.user.id);
    } else {
      const dateRe = /^\d{4}-\d{2}-\d{2}$/;
      if (typeof req.query.from === 'string' && dateRe.test(req.query.from)) {
        where.push('o.business_date >= ?');
        params.push(req.query.from);
      }
      if (typeof req.query.to === 'string' && dateRe.test(req.query.to)) {
        where.push('o.business_date <= ?');
        params.push(req.query.to);
      }
    }

    const [rows] = await pool.query(
      `${orderSelect} ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY o.created_at DESC, o.id DESC`,
      params
    );
    return ok(res, await attachDetails(pool, rows, req.user.role));
  })
);

// GET /api/orders/:id
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    if (req.user.role !== 'owner') {
      const [rows] = await pool.query(`${orderSelect} WHERE o.id = ? AND ${cashierScope} LIMIT 1`, [
        id,
        req.user.id,
      ]);
      if (rows.length === 0) return fail(res, 404, 'Pesanan tidak ditemukan.');
    }
    return ok(res, await loadOrder(pool, id, req.user.role));
  })
);

const businessDateCode = (businessDate) => {
  const [y, m, d] = String(businessDate).slice(0, 10).split('-');
  return `${y.slice(2)}${m}${d}`;
};

// POST /api/orders
// Body: { customer_name, note, service_type, table_number, items:[{menu_id, quantity}], idempotency_key }
router.post(
  '/',
  validate({ body: v.orderCreate }),
  asyncHandler(async (req, res) => {
    const key = String(req.body?.idempotency_key ?? '').trim();
    if (!key || key.length > 64) {
      return fail(res, 400, 'Kunci idempotensi tidak valid.');
    }
    const fields = readOrderFields(req.body);

    const connection = await pool.getConnection();
    let lockAcquired = false;
    let transactionStarted = false;
    try {
      // Nomor pesanan berurutan per hari: serialisasi pembuatan agar tidak bentrok.
      const [lockRows] = await connection.query(
        "SELECT GET_LOCK('hiroo_order_number', 5) AS acquired"
      );
      lockAcquired = lockRows[0]?.acquired === 1;
      if (!lockAcquired) {
        return fail(res, 503, 'Sistem sedang sibuk membuat pesanan lain. Coba lagi.');
      }

      // Kirim ulang dengan kunci sama (klik ganda / jaringan putus) = pesanan yang sama.
      const [existing] = await connection.query(
        'SELECT id FROM orders WHERE idempotency_key = ? LIMIT 1',
        [key]
      );
      if (existing.length > 0) {
        return ok(res, await loadOrder(connection, existing[0].id, req.user.role));
      }

      await connection.beginTransaction();
      transactionStarted = true;

      const [shifts] = await connection.query(
        `SELECT id, business_date FROM shifts
         WHERE status = 'open' ORDER BY started_at DESC LIMIT 1 FOR UPDATE`
      );
      if (shifts.length === 0) {
        throw new HttpError(
          400,
          'Tidak ada shift aktif. Mulai shift terlebih dahulu sebelum membuat pesanan.'
        );
      }
      const shift = shifts[0];

      const { items, total } = await resolveItems(connection, req.body?.items);

      const prefix = `HRO-${businessDateCode(shift.business_date)}-`;
      const [last] = await connection.query(
        `SELECT order_number FROM orders
         WHERE order_number LIKE ? ORDER BY order_number DESC LIMIT 1`,
        [`${prefix}%`]
      );
      const nextSeq = last.length ? Number(last[0].order_number.slice(prefix.length)) + 1 : 1;
      const orderNumber = `${prefix}${String(nextSeq).padStart(3, '0')}`;

      const [result] = await connection.query(
        `INSERT INTO orders (
           order_number, idempotency_key, shift_id, business_date, cashier_id,
           customer_name, service_type, table_number, note, total, status
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_payment')`,
        [
          orderNumber,
          key,
          shift.id,
          shift.business_date,
          req.user.id,
          fields.customerName,
          fields.serviceType,
          fields.tableNumber,
          fields.note || null,
          total,
        ]
      );
      await replaceItems(connection, result.insertId, items);

      await connection.commit();
      transactionStarted = false;
      // Baca hasil lewat koneksi yang sama: meminta koneksi baru dari pool saat antrean
      // pembuat pesanan lain menunggu kunci bisa membuat pool kehabisan koneksi.
      return ok(res, await loadOrder(connection, result.insertId, req.user.role), 201);
    } finally {
      if (transactionStarted) await connection.rollback();
      if (lockAcquired) await connection.query("SELECT RELEASE_LOCK('hiroo_order_number')");
      connection.release();
    }
  })
);

// PATCH /api/orders/:id  — ubah isi pesanan selama masih Menunggu Pembayaran
router.patch(
  '/:id',
  validate({ body: v.orderUpdate }),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const fields = readOrderFields(req.body);

    await withTransaction(async (connection) => {
      const order = await lockOrder(connection, id);
      if (order.status !== 'pending_payment') {
        throw new HttpError(
          400,
          'Isi pesanan hanya dapat diubah saat status masih Menunggu Pembayaran.'
        );
      }
      const { items, total } = await resolveItems(connection, req.body?.items);
      await replaceItems(connection, id, items);
      await connection.query(
        `UPDATE orders SET customer_name = ?, service_type = ?, table_number = ?,
                           note = ?, total = ? WHERE id = ?`,
        [fields.customerName, fields.serviceType, fields.tableNumber, fields.note || null, total, id]
      );
    });
    return ok(res, await loadOrder(pool, id, req.user.role));
  })
);

// POST /api/orders/:id/payment
// Body: { method: 'cash'|'qris', amount_paid?, qris_account_number?, qris_account_name? }
router.post(
  '/:id/payment',
  validate({ body: v.orderPayment }),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const method = req.body?.method;
    if (!PAYMENT_METHODS.includes(method)) {
      return fail(res, 400, 'Metode pembayaran wajib dipilih.');
    }
    const qrisNumber = String(req.body?.qris_account_number ?? '').trim();
    const qrisName = String(req.body?.qris_account_name ?? '').trim();
    if (qrisNumber.length > 100 || qrisName.length > 120) {
      return fail(res, 400, 'Data referensi QRIS terlalu panjang.');
    }

    await withTransaction(async (connection) => {
      const order = await lockOrder(connection, id);
      if (order.status !== 'pending_payment') {
        throw new HttpError(400, 'Pesanan ini sudah dibayar atau telah dibatalkan.');
      }
      const total = Number(order.total);

      let amountPaid = total;
      let change = 0;
      if (method === 'cash') {
        const cash = Number(req.body?.amount_paid);
        if (!Number.isFinite(cash) || cash < total) {
          throw new HttpError(400, 'Uang tunai yang diterima kurang dari total pembayaran.');
        }
        if (cash > 1_000_000_000) throw new HttpError(400, 'Nominal uang diterima tidak wajar.');
        amountPaid = Math.round(cash);
        change = amountPaid - total;
      }

      await connection.query(
        `INSERT INTO payments (
           order_id, method, status, amount_paid, change_amount,
           qris_account_number, qris_account_name, paid_at
         ) VALUES (?, ?, 'paid', ?, ?, ?, ?, NOW())`,
        [
          id,
          method,
          amountPaid,
          change,
          method === 'qris' ? qrisNumber || null : null,
          method === 'qris' ? qrisName || null : null,
        ]
      );
      await connection.query("UPDATE orders SET status = 'processing' WHERE id = ?", [id]);
    });

    syncToSheet(id);
    return ok(res, await loadOrder(pool, id, req.user.role), 201);
  })
);

// PATCH /api/orders/:id/complete
router.patch(
  '/:id/complete',
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    await withTransaction(async (connection) => {
      const order = await lockOrder(connection, id);
      if (order.status !== 'processing') {
        throw new HttpError(
          400,
          'Hanya pesanan berstatus Diproses yang dapat ditandai selesai.'
        );
      }
      await connection.query("UPDATE orders SET status = 'completed' WHERE id = ?", [id]);
    });
    return ok(res, await loadOrder(pool, id, req.user.role));
  })
);

// PATCH /api/orders/:id/cancel  { reason }
router.patch(
  '/:id/cancel',
  validate({ body: v.orderCancel }),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const reason = String(req.body?.reason ?? '').trim();
    if (!reason) return fail(res, 400, 'Alasan pembatalan wajib diisi.');
    if (reason.length > 255) return fail(res, 400, 'Alasan pembatalan maksimal 255 karakter.');

    await withTransaction(async (connection) => {
      const order = await lockOrder(connection, id);
      if (order.status !== 'pending_payment') {
        throw new HttpError(400, 'Pembatalan hanya dapat dilakukan saat pesanan belum dibayar.');
      }
      await connection.query(
        `UPDATE orders SET status = 'cancelled', cancel_reason = ?,
                           cancelled_by = ?, cancelled_at = NOW() WHERE id = ?`,
        [reason, req.user.id, id]
      );
    });
    return ok(res, await loadOrder(pool, id, req.user.role));
  })
);

// PATCH /api/orders/:id/correct  — koreksi Owner setelah pesanan dibayar
// Body: { customer_name, note, items:[{menu_id, quantity}] }
router.patch(
  '/:id/correct',
  requireRole('owner'),
  validate({ body: v.orderCorrect }),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const fields = readOrderFields(req.body, { requireService: false });

    await withTransaction(async (connection) => {
      const order = await lockOrder(connection, id);
      if (order.status === 'cancelled') {
        throw new HttpError(400, 'Pesanan yang dibatalkan tidak dapat dikoreksi.');
      }
      const { items, total } = await resolveItems(connection, req.body?.items);
      await replaceItems(connection, id, items);
      await connection.query('UPDATE orders SET customer_name = ?, note = ?, total = ? WHERE id = ?', [
        fields.customerName,
        fields.note || null,
        total,
        id,
      ]);

      // Sesuaikan catatan pembayaran dengan total baru.
      await connection.query(
        `UPDATE payments SET
           amount_paid = CASE WHEN method = 'qris' THEN ? ELSE GREATEST(amount_paid, ?) END,
           change_amount = CASE WHEN method = 'cash' THEN GREATEST(0, amount_paid - ?) ELSE 0 END
         WHERE order_id = ?`,
        [total, total, total, id]
      );
    });
    return ok(res, await loadOrder(pool, id, req.user.role));
  })
);

export default router;
