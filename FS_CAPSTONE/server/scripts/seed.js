
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import mysql from 'mysql2/promise';
import bcrypt from 'bcrypt';

const here = path.dirname(fileURLToPath(import.meta.url));
const dbDir = path.resolve(here, '../../database');
const DB_NAME = process.env.DB_NAME;

// Seed tidak boleh dijalankan di production.
if (process.env.NODE_ENV === 'production') {
  console.error('Seed dinonaktifkan saat NODE_ENV=production.');
  process.exit(1);
}

// Validasi konfigurasi database dan akun awal.
const requiredEnv = [
  'DB_HOST',
  'DB_USER',
  'DB_PASSWORD',
  'DB_NAME',
  'SEED_OWNER_PASSWORD',
  'SEED_CASHIER_PASSWORD',
];

const missingEnv = requiredEnv.filter(
  (key) => !process.env[key]?.trim()
);

if (missingEnv.length > 0) {
  console.error(
    `Environment belum lengkap: ${missingEnv.join(', ')}`
  );
  process.exit(1);
}

// Validasi nama database.
if (!/^[A-Za-z0-9_]+$/.test(DB_NAME)) {
  console.error('Nama database tidak valid.');
  process.exit(1);
}

// Password akun awal diambil dari .env.
const ownerPw = process.env.SEED_OWNER_PASSWORD;
const cashierPw = process.env.SEED_CASHIER_PASSWORD;

if (ownerPw.length < 12 || cashierPw.length < 12) {
  console.error(
    'Password awal owner dan kasir minimal 12 karakter.'
  );
  process.exit(1);
}

if (ownerPw === cashierPw) {
  console.error(
    'Password awal owner dan kasir harus berbeda.'
  );
  process.exit(1);
}

// Mencegah penghapusan database secara tidak sengaja.
if (!process.argv.includes(`--confirm=${DB_NAME}`)) {
  console.error(
    'Seed dibatalkan karena akan menghapus database target.'
  );
  process.exit(1);
}

// Baca file SQL sebelum melakukan perubahan database.
const schemaSql = fs.readFileSync(
  path.join(dbDir, 'schema.sql'),
  'utf8'
);

const seedSql = fs.readFileSync(
  path.join(dbDir, 'seed.sql'),
  'utf8'
);

// Pemeriksaan dasar kesesuaian nama database pada SQL.
for (const sql of [schemaSql, seedSql]) {
  const references = sql.matchAll(
    /\b(?:USE|(?:CREATE|DROP)\s+DATABASE(?:\s+IF\s+(?:NOT\s+)?EXISTS)?)\s+`?([A-Za-z0-9_]+)`?/gi
  );

  for (const match of references) {
    if (match[1] !== DB_NAME) {
      console.error(
        'Seed dibatalkan: database pada file SQL tidak sesuai DB_NAME.'
      );
      process.exit(1);
    }
  }
}

// Koneksi database tanpa fallback password atau akun root.
const conn = await mysql.createConnection({
  host: process.env.DB_HOST,
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  multipleStatements: true,
});

try {
  await conn.query(
    `DROP DATABASE IF EXISTS \`${DB_NAME}\``
  );

  await conn.query(schemaSql);
  await conn.query(`USE \`${DB_NAME}\``);
  await conn.query(seedSql);

  const [roles] = await conn.query(
    'SELECT id, name FROM roles'
  );

  const roleId = Object.fromEntries(
    roles.map((r) => [r.name, r.id])
  );

  const users = [
    ['owner', 'Faiz Alfianto', 'faiz', ownerPw],
    ['owner', 'Nadia Putri', 'nadia', ownerPw],
    ['cashier', 'Siti Rahma', 'siti', cashierPw],
    ['cashier', 'Budi Santoso', 'budi', cashierPw],
  ];

  for (const [role, name, username, pw] of users) {
    await conn.query(
      `INSERT INTO users
       (role_id, name, username, password_hash, is_active)
       VALUES (?, ?, ?, ?, TRUE)`,
      [
        roleId[role],
        name,
        username,
        await bcrypt.hash(pw, 10),
      ]
    );
  }

  console.log(
    `Seed selesai: database ${DB_NAME}, ${users.length} akun, menu awal terisi.`
  );
} finally {
  await conn.end();
}
