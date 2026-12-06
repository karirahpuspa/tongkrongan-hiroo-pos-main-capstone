import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';
import { fail } from '../utils/response.js';

export const COOKIE_NAME = 'hiroo_token';

export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.nodeEnv === 'production',
    maxAge: 12 * 60 * 60 * 1000,
    path: '/',
  };
}

export function signToken(user) {
  return jwt.sign({ id: user.id, name: user.name, role: user.role }, env.jwtSecret, {
    expiresIn: '12h',
  });
}

// Wajib login. Mengisi req.user = { id, name, role }.
// Status akun & role dicek ulang ke database di setiap request, jadi akun yang
// dinonaktifkan (atau diganti rolenya) langsung berlaku tanpa menunggu token habis.
export async function requireAuth(req, res, next) {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) return fail(res, 401, 'Belum login.');
  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret);
  } catch {
    return fail(res, 401, 'Sesi berakhir. Silakan login kembali.');
  }
  try {
    const [rows] = await pool.query(
      `SELECT u.id, u.name, u.is_active, r.name AS role
       FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? LIMIT 1`,
      [payload.id]
    );
    const user = rows[0];
    if (!user || !user.is_active) {
      return fail(res, 401, 'Akun tidak aktif. Silakan hubungi Owner.');
    }
    req.user = { id: user.id, name: user.name, role: user.role };
    return next();
  } catch (err) {
    return next(err);
  }
}

// Pembatasan role di server (bukan hanya di tampilan). Contoh: requireRole('owner')
export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      return fail(res, 403, 'Akses ditolak.');
    }
    next();
  };
}