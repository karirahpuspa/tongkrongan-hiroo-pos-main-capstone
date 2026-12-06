// Mengosongkan RIWAYAT TRANSAKSI saja (untuk serah terima ke pemilik kedai).
//
// DIHAPUS : pesanan, item pesanan, pembayaran, reservasi (beserta item, uang
//           reservasi, dan riwayat status), serta semua shift.
// DIPERTAHANKAN : akun (users), peran (roles), dan menu (menus).
//
// Pakai:  npm run reset:transactions
// Script meminta konfirmasi: ketik nama database persis sama.
// Lewati konfirmasi (hanya untuk otomasi): npm run reset:transactions -- --yes
import 'dotenv/config';
import readline from 'readline/promises';
import mysql from 'mysql2/promise';

const DB_NAME = process.env.DB_NAME || 'tongkrongan_hiroo_pos';
const skipConfirm = process.argv.includes('--yes');

// Urutan: tabel anak dulu, baru tabel induk.
const TABLES = [
  'payments',
  'order_items',
  'orders',
  'reservation_status_history',
  'reservation_transactions',
  'reservation_items',
  'reservations',
  'shifts',
];
const KEPT = ['users', 'roles', 'menus'];

const conn = await mysql.createConnection({
  host: process.env.DB_HOST || '127.0.0.1',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: DB_NAME,
});

const count = async (table) => {
  const [[row]] = await conn.query(`SELECT COUNT(*) AS n FROM \`${table}\``);
  return Number(row.n);
};

try {
  console.log(`Database: ${DB_NAME} @ ${process.env.DB_HOST || '127.0.0.1'}\n`);
  console.log('Akan DIHAPUS:');
  const before = {};
  for (const t of TABLES) {
    before[t] = await count(t);
    console.log(`  - ${t.padEnd(28)} ${before[t]} baris`);
  }
  console.log('\nAkan DIPERTAHANKAN:');
  for (const t of KEPT) console.log(`  - ${t.padEnd(28)} ${await count(t)} baris`);

  if (!skipConfirm) {
    console.log('\nTindakan ini TIDAK bisa dibatalkan. Buat cadangan dulu bila perlu (mysqldump).');
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = (await rl.question(`Ketik nama database "${DB_NAME}" untuk melanjutkan: `)).trim();
    rl.close();
    if (answer !== DB_NAME) {
      console.log('Dibatalkan. Tidak ada data yang diubah.');
      process.exit(0);
    }
  }

  await conn.query('SET FOREIGN_KEY_CHECKS = 0');
  try {
    for (const t of TABLES) await conn.query(`TRUNCATE TABLE \`${t}\``);
  } finally {
    await conn.query('SET FOREIGN_KEY_CHECKS = 1');
  }

  console.log('\nSelesai. Riwayat transaksi dikosongkan:');
  for (const t of TABLES) console.log(`  - ${t.padEnd(28)} ${await count(t)} baris`);
  console.log('\nAkun, peran, dan menu tidak diubah.');
} catch (err) {
  console.error('Gagal:', err.message);
  process.exitCode = 1;
} finally {
  await conn.end();
}