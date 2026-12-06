USE tongkrongan_hiroo_pos;

INSERT INTO roles (name) VALUES ('owner'), ('cashier');

INSERT INTO menus (code, name, category, price, serving_label, badge_text, illustration_key, is_available, is_active) VALUES
  ('KOP-01', 'Es Kopi Susu Hiroo', 'Kopi', 18000, 'Gelas 250 ml · Gula Aren', 'Favorit', 'kopi_susu', TRUE, TRUE),
  ('KOP-02', 'Americano Dingin', 'Kopi', 15000, 'Gelas 12 oz · Double Shot', NULL, 'americano', TRUE, TRUE),
  ('KOP-03', 'Cafe Latte Hangat', 'Kopi', 20000, 'Cangkir 8 oz · Susu Segar', NULL, 'cafe_latte', TRUE, TRUE),
  ('KOP-04', 'Kopi Tubruk Gula Aren', 'Kopi', 12000, 'Cangkir Klasik · Robusta', NULL, 'kopi_tubruk', TRUE, TRUE),
  ('NON-01', 'Matcha Latte Hijau', 'Non-Kopi', 22000, 'Gelas 12 oz · Matcha Susu', 'Best Seller', 'matcha', TRUE, TRUE),
  ('NON-02', 'Es Lemon Tea Segar', 'Non-Kopi', 12000, 'Gelas 12 oz · Irisan Lemon', NULL, 'lemon_tea', TRUE, TRUE),
  ('NON-03', 'Es Teh Manis', 'Non-Kopi', 8000, 'Gelas 12 oz · Teh Melati', NULL, 'teh_manis', TRUE, TRUE),
  ('NON-04', 'Air Mineral 600ml', 'Non-Kopi', 5000, 'Botol Dingin / Biasa', NULL, 'air_mineral', TRUE, TRUE),
  ('CEM-01', 'Pisang Goreng Aren', 'Cemilan', 15000, 'Isi 4 Pcs · Wijen & Aren', 'Hangat', 'pisang_goreng', TRUE, TRUE),
  ('CEM-02', 'Kentang Goreng', 'Cemilan', 16000, 'Porsi Sharing · Saus Sambal', NULL, 'kentang_goreng', TRUE, TRUE),
  ('CEM-03', 'Roti Bakar Cokelat Keju', 'Cemilan', 18000, '2 Tangkup · Cokelat & Keju', NULL, 'roti_bakar', TRUE, TRUE),
  ('MAK-01', 'Mie Goreng Spesial Hiroo', 'Makanan', 22000, 'Porsi Pas · Telur Mata Sapi', NULL, 'mie_goreng', TRUE, TRUE),
  ('MAK-02', 'Nasi Ayam Katsu Sambal', 'Makanan', 25000, 'Nasi Hangat · Sambal Matah', 'Mengenyangkan', 'chicken_katsu', TRUE, TRUE);