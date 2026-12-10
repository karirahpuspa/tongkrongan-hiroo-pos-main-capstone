
CREATE DATABASE IF NOT EXISTS tongkrongan_hiroo_pos
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE tongkrongan_hiroo_pos;

-- 1. roles
CREATE TABLE roles (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name ENUM('owner', 'cashier') NOT NULL UNIQUE
) ENGINE=InnoDB;

-- 2. users
CREATE TABLE users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  role_id INT UNSIGNED NOT NULL,
  name VARCHAR(120) NOT NULL,
  username VARCHAR(60) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_users_role
    FOREIGN KEY (role_id) REFERENCES roles(id)
) ENGINE=InnoDB;

-- 3. menus
CREATE TABLE menus (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(24) NOT NULL UNIQUE,
  name VARCHAR(120) NOT NULL,
  category ENUM('Kopi', 'Non-Kopi', 'Makanan', 'Cemilan') NOT NULL,
  price DECIMAL(12, 2) NOT NULL CHECK (price > 0),
  serving_label VARCHAR(120) NULL,
  badge_text VARCHAR(60) NULL,
  illustration_key VARCHAR(40) NULL,
  image_url MEDIUMTEXT NULL,
  is_available BOOLEAN NOT NULL DEFAULT TRUE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 4. shifts
CREATE TABLE shifts (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  shift_code VARCHAR(30) NOT NULL UNIQUE,
  cashier_id INT UNSIGNED NOT NULL,
  business_date DATE NOT NULL,
  started_at DATETIME NOT NULL,
  ended_at DATETIME NULL,
  opening_cash DECIMAL(12, 2) NOT NULL DEFAULT 0,
  expected_cash DECIMAL(12, 2) NULL,
  actual_cash DECIMAL(12, 2) NULL,
  difference DECIMAL(12, 2) NULL,
  status ENUM('open', 'closed') NOT NULL DEFAULT 'open',
  closed_by INT UNSIGNED NULL,
  note TEXT NULL,
  INDEX idx_shifts_status (status),
  INDEX idx_shifts_business_date (business_date),
  CONSTRAINT fk_shifts_cashier
    FOREIGN KEY (cashier_id) REFERENCES users(id),
  CONSTRAINT fk_shifts_closed_by
    FOREIGN KEY (closed_by) REFERENCES users(id)
) ENGINE=InnoDB;

-- 5. orders
CREATE TABLE orders (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_number VARCHAR(32) NOT NULL UNIQUE,
  idempotency_key VARCHAR(64) NOT NULL UNIQUE,
  shift_id INT UNSIGNED NOT NULL,
  business_date DATE NOT NULL,
  cashier_id INT UNSIGNED NOT NULL,
  customer_name VARCHAR(120) NOT NULL,
  service_type ENUM('dine_in', 'takeaway') NOT NULL DEFAULT 'dine_in',
  table_number VARCHAR(30) NULL,
  note TEXT NULL,
  total DECIMAL(12, 2) NOT NULL DEFAULT 0,
  status ENUM(
    'pending_payment',
    'processing',
    'completed',
    'cancelled'
  ) NOT NULL DEFAULT 'pending_payment',
  cancel_reason VARCHAR(255) NULL,
  cancelled_by INT UNSIGNED NULL,
  cancelled_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_orders_business_date (business_date),
  INDEX idx_orders_status (status),
  CONSTRAINT fk_orders_shift
    FOREIGN KEY (shift_id) REFERENCES shifts(id),
  CONSTRAINT fk_orders_cashier
    FOREIGN KEY (cashier_id) REFERENCES users(id),
  CONSTRAINT fk_orders_cancelled_by
    FOREIGN KEY (cancelled_by) REFERENCES users(id)
) ENGINE=InnoDB;

-- 6. order_items
CREATE TABLE order_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id INT UNSIGNED NOT NULL,
  menu_id INT UNSIGNED NOT NULL,
  menu_name VARCHAR(120) NOT NULL,
  quantity INT UNSIGNED NOT NULL CHECK (quantity > 0),
  unit_price DECIMAL(12, 2) NOT NULL,
  subtotal DECIMAL(12, 2) NOT NULL,
  CONSTRAINT fk_order_items_order
    FOREIGN KEY (order_id) REFERENCES orders(id)
    ON DELETE CASCADE,
  CONSTRAINT fk_order_items_menu
    FOREIGN KEY (menu_id) REFERENCES menus(id)
) ENGINE=InnoDB;

-- 7. payments
-- Satu metode pembayaran untuk satu pesanan reguler.
CREATE TABLE payments (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  order_id INT UNSIGNED NOT NULL UNIQUE,
  method ENUM('cash', 'qris') NOT NULL,
  status ENUM('pending', 'paid', 'failed') NOT NULL DEFAULT 'paid',
  amount_paid DECIMAL(12, 2) NOT NULL,
  change_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,
  qris_account_number VARCHAR(100) NULL,
  qris_account_name VARCHAR(120) NULL,
  paid_at DATETIME NOT NULL,
  sheet_synced_at DATETIME NULL,
  CONSTRAINT fk_payments_order
    FOREIGN KEY (order_id) REFERENCES orders(id)
) ENGINE=InnoDB;


-- ==================================================
-- FITUR RESERVASI
-- ==================================================

-- 8. reservations
CREATE TABLE reservations (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_number VARCHAR(32) NOT NULL UNIQUE,

  customer_name VARCHAR(120) NOT NULL,
  customer_phone VARCHAR(30) NOT NULL,

  reservation_date DATE NOT NULL,
  reservation_time TIME NOT NULL,

  service_type ENUM('dine_in', 'takeaway') NOT NULL,
  table_number VARCHAR(30) NULL,

  note TEXT NULL,
  total DECIMAL(12, 2) NOT NULL DEFAULT 0,

  status ENUM(
    'pending_confirmation',
    'confirmed',
    'arrived',
    'no_show',
    'cancelled',
    'completed'
  ) NOT NULL DEFAULT 'pending_confirmation',

  created_by INT UNSIGNED NOT NULL,
  updated_by INT UNSIGNED NULL,

  cancelled_by INT UNSIGNED NULL,
  cancelled_at DATETIME NULL,

  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
    ON UPDATE CURRENT_TIMESTAMP,

  INDEX idx_reservations_date (reservation_date),
  INDEX idx_reservations_status (status),
  INDEX idx_reservations_phone (customer_phone),

  CONSTRAINT fk_reservations_created_by
    FOREIGN KEY (created_by) REFERENCES users(id),

  CONSTRAINT fk_reservations_updated_by
    FOREIGN KEY (updated_by) REFERENCES users(id),

  CONSTRAINT fk_reservations_cancelled_by
    FOREIGN KEY (cancelled_by) REFERENCES users(id),

  CHECK (total >= 0)
) ENGINE=InnoDB;


-- 9. reservation_items
-- Menyimpan snapshot nama menu dan harga ketika reservasi dibuat.
CREATE TABLE reservation_items (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_id INT UNSIGNED NOT NULL,

  menu_id INT UNSIGNED NULL,
  menu_name VARCHAR(120) NOT NULL,

  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(12, 2) NOT NULL,
  subtotal DECIMAL(12, 2) NOT NULL,

  INDEX idx_reservation_items_reservation (reservation_id),

  CONSTRAINT fk_reservation_items_reservation
    FOREIGN KEY (reservation_id)
    REFERENCES reservations(id)
    ON DELETE CASCADE,

  CONSTRAINT fk_reservation_items_menu
    FOREIGN KEY (menu_id)
    REFERENCES menus(id)
    ON DELETE SET NULL,

  CHECK (quantity > 0),
  CHECK (unit_price >= 0),
  CHECK (subtotal >= 0)
) ENGINE=InnoDB;


-- 10. reservation_transactions
-- Menyimpan DP, pelunasan, pembayaran penuh, dan refund.
CREATE TABLE reservation_transactions (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_id INT UNSIGNED NOT NULL,

  transaction_type ENUM('payment', 'refund') NOT NULL,

  payment_stage ENUM(
    'deposit',
    'full_payment',
    'settlement'
  ) NULL,

  method ENUM('cash', 'qris') NOT NULL,
  amount DECIMAL(12, 2) NOT NULL,

  -- Informasi pembayaran tunai
  amount_received DECIMAL(12, 2) NULL,
  change_amount DECIMAL(12, 2) NOT NULL DEFAULT 0,

  -- Snapshot informasi akun QRIS
  qris_account_number VARCHAR(100) NULL,
  qris_account_name VARCHAR(120) NULL,

  -- Shift boleh NULL jika transaksi dilakukan tanpa shift aktif.
  shift_id INT UNSIGNED NULL,

  processed_by INT UNSIGNED NOT NULL,

  transaction_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  note TEXT NULL,

  INDEX idx_reservation_transactions_reservation (reservation_id),
  INDEX idx_reservation_transactions_shift (shift_id),
  INDEX idx_reservation_transactions_date (transaction_at),

  CONSTRAINT fk_reservation_transactions_reservation
    FOREIGN KEY (reservation_id)
    REFERENCES reservations(id),

  CONSTRAINT fk_reservation_transactions_shift
    FOREIGN KEY (shift_id)
    REFERENCES shifts(id)
    ON DELETE SET NULL,

  CONSTRAINT fk_reservation_transactions_user
    FOREIGN KEY (processed_by)
    REFERENCES users(id),

  CHECK (amount > 0),
  CHECK (change_amount >= 0),
  CHECK (
    amount_received IS NULL OR amount_received >= 0
  ),

  CHECK (
    (transaction_type = 'payment' AND payment_stage IS NOT NULL)
    OR
    (transaction_type = 'refund' AND payment_stage IS NULL)
  )
) ENGINE=InnoDB;


-- 11. reservation_status_history
-- Menyimpan riwayat perubahan status reservasi.
CREATE TABLE reservation_status_history (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  reservation_id INT UNSIGNED NOT NULL,

  old_status ENUM(
    'pending_confirmation',
    'confirmed',
    'arrived',
    'no_show',
    'cancelled',
    'completed'
  ) NULL,

  new_status ENUM(
    'pending_confirmation',
    'confirmed',
    'arrived',
    'no_show',
    'cancelled',
    'completed'
  ) NOT NULL,

  changed_by INT UNSIGNED NOT NULL,
  changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  note TEXT NULL,

  INDEX idx_reservation_history_reservation (reservation_id),

  CONSTRAINT fk_reservation_history_reservation
    FOREIGN KEY (reservation_id)
    REFERENCES reservations(id),

  CONSTRAINT fk_reservation_history_user
    FOREIGN KEY (changed_by)
    REFERENCES users(id)
) ENGINE=InnoDB;