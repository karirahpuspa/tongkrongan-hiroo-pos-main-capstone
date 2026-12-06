-- Migrasi untuk database yang SUDAH berisi data (mis. reservasi yang sudah dibuat).
-- Jalankan SEKALI saja. Database baru cukup memakai schema.sql terbaru.
USE tongkrongan_hiroo_pos;

ALTER TABLE menus
  ADD COLUMN badge_text VARCHAR(60) NULL AFTER serving_label,
  ADD COLUMN illustration_key VARCHAR(40) NULL AFTER badge_text,
  MODIFY COLUMN image_url MEDIUMTEXT NULL;

ALTER TABLE orders
  ADD COLUMN service_type ENUM('dine_in', 'takeaway') NOT NULL DEFAULT 'dine_in' AFTER customer_name,
  ADD COLUMN table_number VARCHAR(30) NULL AFTER service_type;

ALTER TABLE order_items
  ADD COLUMN menu_name VARCHAR(120) NOT NULL DEFAULT '' AFTER menu_id;

UPDATE order_items oi JOIN menus m ON m.id = oi.menu_id
   SET oi.menu_name = m.name WHERE oi.menu_name = '';

-- Isi ilustrasi & badge untuk 13 menu awal
UPDATE menus SET illustration_key = CASE code
  WHEN 'KOP-01' THEN 'kopi_susu'   WHEN 'KOP-02' THEN 'americano'
  WHEN 'KOP-03' THEN 'cafe_latte'  WHEN 'KOP-04' THEN 'kopi_tubruk'
  WHEN 'NON-01' THEN 'matcha'      WHEN 'NON-02' THEN 'lemon_tea'
  WHEN 'NON-03' THEN 'teh_manis'   WHEN 'NON-04' THEN 'air_mineral'
  WHEN 'CEM-01' THEN 'pisang_goreng' WHEN 'CEM-02' THEN 'kentang_goreng'
  WHEN 'CEM-03' THEN 'roti_bakar'  WHEN 'MAK-01' THEN 'mie_goreng'
  WHEN 'MAK-02' THEN 'chicken_katsu' ELSE illustration_key END
WHERE illustration_key IS NULL;

UPDATE menus SET badge_text = CASE code
  WHEN 'KOP-01' THEN 'Favorit'  WHEN 'NON-01' THEN 'Best Seller'
  WHEN 'CEM-01' THEN 'Hangat'   WHEN 'MAK-02' THEN 'Mengenyangkan' ELSE badge_text END
WHERE badge_text IS NULL;
