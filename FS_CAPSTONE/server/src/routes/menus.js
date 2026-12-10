import { Router } from 'express';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, fail, ok, HttpError } from '../utils/response.js';
import { deleteMenuImage, resolveMenuImage } from '../utils/images.js';
import { idParam, validate } from '../middleware/validate.js';
import * as v from '../validators/schemas.js';

const router = Router();
router.param('id', idParam('ID menu'));

router.use(requireAuth, requireRole('owner', 'cashier'));

const CATEGORIES = ['Kopi', 'Non-Kopi', 'Makanan', 'Cemilan'];
const CODE_PREFIX = { Kopi: 'KOP', 'Non-Kopi': 'NON', Makanan: 'MAK', Cemilan: 'CEM' };
const DEFAULT_ILLUSTRATION = {
  Kopi: 'kopi_susu',
  'Non-Kopi': 'lemon_tea',
  Cemilan: 'pisang_goreng',
  Makanan: 'mie_goreng',
};

const menuColumns = `
  id, code, name, category, price, serving_label, badge_text, illustration_key,
  image_url, is_available, is_active, created_at, updated_at
`;

const toPublic = (m) => ({
  ...m,
  serving_label: m.serving_label ?? '',
  badge_text: m.badge_text ?? null,
  is_available: Boolean(m.is_available),
  is_active: Boolean(m.is_active),
});

async function findMenu(executor, id) {
  const [rows] = await executor.query(`SELECT ${menuColumns} FROM menus WHERE id = ? LIMIT 1`, [id]);
  if (rows.length === 0) throw new HttpError(404, 'Menu tidak ditemukan.');
  return rows[0];
}

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(400, 'ID menu tidak valid.');
  return id;
};

function readMenuBody(body) {
  const name = String(body?.name ?? '').trim();
  const category = body?.category;
  const price = Number(body?.price);
  const servingLabel = String(body?.serving_label ?? '').trim();
  const badgeText = String(body?.badge_text ?? '').trim();
  const code = String(body?.code ?? '').trim().toUpperCase();
  const imageUrl = body?.image_url ?? null;

  if (!name) throw new HttpError(400, 'Nama menu wajib diisi.');
  if (name.length > 120) throw new HttpError(400, 'Nama menu terlalu panjang.');
  if (!CATEGORIES.includes(category)) throw new HttpError(400, 'Kategori menu tidak valid.');
  if (!Number.isFinite(price) || price <= 0) {
    throw new HttpError(400, 'Harga menu harus lebih besar dari Rp 0.');
  }
  if (price > 100_000_000) throw new HttpError(400, 'Harga menu tidak wajar.');
  if (servingLabel.length > 120) throw new HttpError(400, 'Keterangan porsi terlalu panjang.');
  if (badgeText.length > 60) throw new HttpError(400, 'Label badge maksimal 60 karakter.');
  if (code.length > 24) throw new HttpError(400, 'Kode menu maksimal 24 karakter.');

  return {
    name,
    category,
    price: Math.round(price),
    servingLabel,
    badgeText: badgeText || null,
    code,
    imageInput: imageUrl, // diproses terpisah oleh resolveMenuImage (disimpan sebagai file)
  };
}

async function nextCode(executor, category) {
  const prefix = CODE_PREFIX[category];
  const [rows] = await executor.query(
    'SELECT code FROM menus WHERE code LIKE ? ORDER BY code DESC LIMIT 1',
    [`${prefix}-%`]
  );
  const last = rows.length ? Number(rows[0].code.slice(prefix.length + 1)) : 0;
  return `${prefix}-${String((Number.isFinite(last) ? last : 0) + 1).padStart(2, '0')}`;
}

const isDuplicate = (err) => err?.code === 'ER_DUP_ENTRY';

// GET /api/menus
// Default: hanya menu aktif & tersedia (dipakai form reservasi).
// ?all=true: semua menu termasuk yang habis/nonaktif (dipakai Kasir & Kelola Menu).
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const all = req.query.all === 'true';
    const [menus] = await pool.query(
      `SELECT ${menuColumns} FROM menus
       ${all ? '' : 'WHERE is_active = TRUE AND is_available = TRUE'}
       ORDER BY category ASC, name ASC`
    );
    return ok(res, menus.map(toPublic));
  })
);

// POST /api/menus  (Owner)
router.post(
  '/',
  requireRole('owner'),
  validate({ body: v.menuBody }),
  asyncHandler(async (req, res) => {
    const m = readMenuBody(req.body);
    const image = resolveMenuImage(m.imageInput);
    try {
      const code = m.code || (await nextCode(pool, m.category));
      const [result] = await pool.query(
        `INSERT INTO menus (code, name, category, price, serving_label, badge_text,
                            illustration_key, image_url, is_available, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, TRUE, TRUE)`,
        [
          code,
          m.name,
          m.category,
          m.price,
          m.servingLabel || 'Porsi Reguler',
          m.badgeText,
          DEFAULT_ILLUSTRATION[m.category],
          image.path,
        ]
      );
      return ok(res, toPublic(await findMenu(pool, result.insertId)), 201);
    } catch (error) {
      if (image.created) deleteMenuImage(image.path); // batal: jangan tinggalkan file yatim
      if (isDuplicate(error)) throw new HttpError(409, 'Kode menu sudah dipakai menu lain.');
      throw error;
    }
  })
);

// PUT /api/menus/:id  (Owner)
router.put(
  '/:id',
  requireRole('owner'),
  validate({ body: v.menuBody }),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const m = readMenuBody(req.body);
    const current = await findMenu(pool, id);
    const image = resolveMenuImage(m.imageInput);
    try {
      await pool.query(
        `UPDATE menus SET code = ?, name = ?, category = ?, price = ?, serving_label = ?,
                          badge_text = ?, image_url = ? WHERE id = ?`,
        [
          m.code || current.code,
          m.name,
          m.category,
          m.price,
          m.servingLabel || current.serving_label || 'Porsi Reguler',
          m.badgeText,
          image.path,
          id,
        ]
      );
      if (current.image_url && current.image_url !== image.path) deleteMenuImage(current.image_url);
      return ok(res, toPublic(await findMenu(pool, id)));
    } catch (error) {
      if (image.created) deleteMenuImage(image.path);
      if (isDuplicate(error)) throw new HttpError(409, 'Kode menu sudah dipakai menu lain.');
      throw error;
    }
  })
);

// PATCH /api/menus/:id/availability  { is_available }  (Owner & Kasir: tandai habis/tersedia)
router.patch(
  '/:id/availability',
  validate({ body: v.menuAvailability }),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    if (typeof req.body?.is_available !== 'boolean') {
      return fail(res, 400, 'Status ketersediaan harus berupa true atau false.');
    }
    await findMenu(pool, id);
    await pool.query('UPDATE menus SET is_available = ? WHERE id = ?', [req.body.is_available, id]);
    return ok(res, toPublic(await findMenu(pool, id)));
  })
);

// PATCH /api/menus/:id/active  { is_active }  (Owner)
router.patch(
  '/:id/active',
  requireRole('owner'),
  validate({ body: v.menuActive }),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    if (typeof req.body?.is_active !== 'boolean') {
      return fail(res, 400, 'Status aktif harus berupa true atau false.');
    }
    await findMenu(pool, id);
    await pool.query('UPDATE menus SET is_active = ? WHERE id = ?', [req.body.is_active, id]);
    return ok(res, toPublic(await findMenu(pool, id)));
  })
);

export default router;
