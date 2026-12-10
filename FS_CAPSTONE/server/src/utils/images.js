import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { HttpError } from './response.js';

// Foto menu disimpan sebagai file di server/uploads/menus, database hanya menyimpan alamatnya.
export const MENU_IMAGE_DIR = path.resolve('uploads', 'menus');
export const MENU_IMAGE_PREFIX = '/uploads/menus/';
export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;

const DATA_URL_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const PATH_RE = /\/uploads\/menus\/([A-Za-z0-9._-]+)$/;
const EXT = { jpeg: 'jpg', png: 'png', webp: 'webp' };

// Cek isi file sebenarnya (bukan hanya klaim tipe) agar file palsu ditolak
function matchesMagic(type, buf) {
  if (type === 'jpeg') return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  if (type === 'png') return buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (type === 'webp') return buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP';
  return false;
}

const BAD_IMAGE = 'Foto harus berformat JPG, PNG, atau WEBP dan maksimal 2 MB.';

/** Simpan data-URL gambar menjadi file; kembalikan alamat '/uploads/menus/xxx.jpg'. */
export function saveDataUrlImage(dataUrl) {
  if (typeof dataUrl !== 'string' || dataUrl.length > 3_200_000) throw new HttpError(400, BAD_IMAGE);
  const m = DATA_URL_RE.exec(dataUrl);
  if (!m) throw new HttpError(400, BAD_IMAGE);
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length === 0 || buf.length > MAX_IMAGE_BYTES || !matchesMagic(m[1], buf)) {
    throw new HttpError(400, BAD_IMAGE);
  }
  fs.mkdirSync(MENU_IMAGE_DIR, { recursive: true });
  const name = `menu-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${EXT[m[1]]}`;
  fs.writeFileSync(path.join(MENU_IMAGE_DIR, name), buf);
  return MENU_IMAGE_PREFIX + name;
}

/**
 * Ubah masukan image_url dari klien menjadi alamat file:
 *  - null            -> null (foto dihapus)
 *  - data-URL baru   -> disimpan sebagai file baru
 *  - alamat file lama (boleh berupa URL penuh) -> dipertahankan bila filenya ada
 * Mengembalikan { path, created } ; created=true bila file baru dibuat (untuk rollback).
 */
export function resolveMenuImage(input) {
  if (input === null || input === undefined || input === '') return { path: null, created: false };
  if (typeof input !== 'string') throw new HttpError(400, BAD_IMAGE);
  if (input.startsWith('data:')) return { path: saveDataUrlImage(input), created: true };
  const m = PATH_RE.exec(input.split('?')[0]);
  if (!m || !fs.existsSync(path.join(MENU_IMAGE_DIR, m[1]))) throw new HttpError(400, BAD_IMAGE);
  return { path: MENU_IMAGE_PREFIX + m[1], created: false };
}

/** Hapus file foto lama (abaikan bila bukan file kita / sudah hilang). */
export function deleteMenuImage(imagePath) {
  const m = typeof imagePath === 'string' ? PATH_RE.exec(imagePath) : null;
  if (!m) return;
  try {
    fs.unlinkSync(path.join(MENU_IMAGE_DIR, m[1]));
  } catch {
    // sudah tidak ada
  }
}
