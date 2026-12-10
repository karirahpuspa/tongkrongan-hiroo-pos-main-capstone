// Memindahkan foto menu lama (base64 di database) menjadi file di uploads/menus.
// Aman dijalankan berulang kali. Jalankan dari folder server:  npm run migrate:images
import 'dotenv/config';
import { pool } from '../src/config/db.js';
import { saveDataUrlImage } from '../src/utils/images.js';

const [rows] = await pool.query("SELECT id, name, image_url FROM menus WHERE image_url LIKE 'data:%'");
let done = 0;
let failed = 0;
for (const row of rows) {
  try {
    const filePath = saveDataUrlImage(row.image_url);
    await pool.query('UPDATE menus SET image_url = ? WHERE id = ?', [filePath, row.id]);
    done += 1;
    console.log(`OK    ${row.name} -> ${filePath}`);
  } catch (err) {
    failed += 1;
    console.log(`GAGAL ${row.name}: ${err.message}`);
  }
}
console.log(`Selesai: ${done} dipindah, ${failed} gagal, dari ${rows.length} foto base64.`);
await pool.end();
