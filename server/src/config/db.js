import mysql from 'mysql2/promise';
import { env } from './env.js';

export const pool = mysql.createPool({
  ...env.db,
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true, // DATE/DATETIME dikembalikan sebagai string, bukan objek Date
  decimalNumbers: true, // DECIMAL dikembalikan sebagai angka
});

// Semua waktu (NOW(), CURRENT_TIMESTAMP) memakai WIB agar cocok dengan tanggal bisnis shift.
pool.pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+07:00'");
});

export async function checkDb() {
  const [rows] = await pool.query('SELECT 1 AS ok');
  return rows[0].ok === 1;
}