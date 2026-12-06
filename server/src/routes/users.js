import { Router } from 'express';
import bcrypt from 'bcrypt';
import { pool } from '../config/db.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { asyncHandler, fail, ok, HttpError } from '../utils/response.js';
import { idParam, validate } from '../middleware/validate.js';
import * as v from '../validators/schemas.js';

const router = Router();
router.param('id', idParam('ID akun'));

// Semua endpoint akun hanya boleh diakses Owner (dicek di server, bukan hanya di tampilan).
router.use(requireAuth, requireRole('owner'));

const ROLES = ['owner', 'cashier'];
const USERNAME_RE = /^[a-z0-9._-]{3,60}$/;
const MIN_PASSWORD = 4;

const userSelect = `
  SELECT u.id, u.name, u.username, u.is_active, u.created_at, r.name AS role
  FROM users u
  JOIN roles r ON r.id = u.role_id
`;

const toPublic = (u) => ({
  id: u.id,
  name: u.name,
  username: u.username,
  role: u.role,
  is_active: Boolean(u.is_active),
  created_at: u.created_at,
});

const parseId = (value) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new HttpError(400, 'ID akun tidak valid.');
  }
  return id;
};

function readProfile(body) {
  const name = String(body?.name ?? '').trim();
  const username = String(body?.username ?? '').trim().toLowerCase();
  const role = body?.role;

  if (!name) throw new HttpError(400, 'Nama lengkap wajib diisi.');
  if (name.length > 120) throw new HttpError(400, 'Nama terlalu panjang (maks. 120 karakter).');
  if (!USERNAME_RE.test(username)) {
    throw new HttpError(
      400,
      'Username 3-60 karakter, hanya huruf, angka, titik, garis bawah, atau strip.'
    );
  }
  if (!ROLES.includes(role)) throw new HttpError(400, 'Peran tidak valid.');
  return { name, username, role };
}

function readPassword(value) {
  const password = String(value ?? '');
  if (password.length < MIN_PASSWORD) {
    throw new HttpError(400, `Kata sandi minimal ${MIN_PASSWORD} karakter.`);
  }
  if (password.length > 72) {
    // bcrypt hanya membaca 72 byte pertama
    throw new HttpError(400, 'Kata sandi terlalu panjang (maks. 72 karakter).');
  }
  return password;
}

const isDuplicate = (err) => err?.code === 'ER_DUP_ENTRY';

// Menjaga agar selalu ada minimal satu Owner aktif (mencegah terkunci dari sistem).
async function countOtherActiveOwners(connection, excludedUserId) {
  const [rows] = await connection.query(
    `SELECT COUNT(*) AS total
     FROM users u JOIN roles r ON r.id = u.role_id
     WHERE r.name = 'owner' AND u.is_active = TRUE AND u.id <> ?`,
    [excludedUserId]
  );
  return Number(rows[0].total);
}

async function findUser(connection, id, lock = false) {
  const [rows] = await connection.query(
    `${userSelect} WHERE u.id = ? LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    [id]
  );
  if (rows.length === 0) throw new HttpError(404, 'Akun tidak ditemukan.');
  return rows[0];
}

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

// GET /api/users
router.get(
  '/',
  asyncHandler(async (_req, res) => {
    const [rows] = await pool.query(`${userSelect} ORDER BY u.created_at ASC, u.id ASC`);
    return ok(res, rows.map(toPublic));
  })
);

// POST /api/users  { name, username, role, password }
router.post(
  '/',
  validate({ body: v.userCreate }),
  asyncHandler(async (req, res) => {
    const { name, username, role } = readProfile(req.body);
    const password = readPassword(req.body?.password);
    const passwordHash = await bcrypt.hash(password, 10);

    try {
      const [result] = await pool.query(
        `INSERT INTO users (role_id, name, username, password_hash, is_active)
         SELECT id, ?, ?, ?, TRUE FROM roles WHERE name = ?`,
        [name, username, passwordHash, role]
      );
      if (result.affectedRows !== 1) throw new HttpError(400, 'Peran tidak valid.');
      const created = await findUser(pool, result.insertId);
      return ok(res, toPublic(created), 201);
    } catch (error) {
      if (isDuplicate(error)) throw new HttpError(409, 'Username sudah dipakai akun lain.');
      throw error;
    }
  })
);

// PATCH /api/users/:id  { name, username, role }
router.patch(
  '/:id',
  validate({ body: v.userUpdate }),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const { name, username, role } = readProfile(req.body);

    try {
      const updated = await withTransaction(async (connection) => {
        const target = await findUser(connection, id, true);

        if (target.role === 'owner' && role !== 'owner' && target.is_active) {
          if ((await countOtherActiveOwners(connection, id)) === 0) {
            throw new HttpError(400, 'Tidak bisa mengubah peran: harus ada minimal satu Owner aktif.');
          }
        }
        if (id === req.user.id && role !== 'owner') {
          throw new HttpError(400, 'Anda tidak bisa mengubah peran akun Anda sendiri.');
        }

        await connection.query(
          `UPDATE users SET name = ?, username = ?,
             role_id = (SELECT id FROM roles WHERE name = ?)
           WHERE id = ?`,
          [name, username, role, id]
        );
        return findUser(connection, id);
      });
      return ok(res, toPublic(updated));
    } catch (error) {
      if (isDuplicate(error)) throw new HttpError(409, 'Username sudah dipakai akun lain.');
      throw error;
    }
  })
);

// PATCH /api/users/:id/active  { is_active: true | false }
router.patch(
  '/:id/active',
  validate({ body: v.userActive }),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    if (typeof req.body?.is_active !== 'boolean') {
      return fail(res, 400, 'Status aktif harus berupa true atau false.');
    }
    const isActive = req.body.is_active;

    const updated = await withTransaction(async (connection) => {
      const target = await findUser(connection, id, true);

      if (!isActive) {
        if (id === req.user.id) {
          throw new HttpError(400, 'Anda tidak bisa menonaktifkan akun Anda sendiri.');
        }
        if (target.role === 'owner' && (await countOtherActiveOwners(connection, id)) === 0) {
          throw new HttpError(400, 'Harus ada minimal satu Owner aktif.');
        }
      }

      await connection.query('UPDATE users SET is_active = ? WHERE id = ?', [isActive, id]);
      return findUser(connection, id);
    });
    return ok(res, toPublic(updated));
  })
);

// PATCH /api/users/:id/password  { password }
router.patch(
  '/:id/password',
  validate({ body: v.userPassword }),
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const password = readPassword(req.body?.password);
    const passwordHash = await bcrypt.hash(password, 10);

    const [result] = await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [
      passwordHash,
      id,
    ]);
    if (result.affectedRows === 0) return fail(res, 404, 'Akun tidak ditemukan.');
    return ok(res, null);
  })
);

export default router;
