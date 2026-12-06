export type UserRole = 'owner' | 'cashier';

export type MenuCategory = 'Kopi' | 'Non-Kopi' | 'Makanan' | 'Cemilan';

export type OrderStatus =
  | 'pending_payment'
  | 'processing'
  | 'completed'
  | 'cancelled';

export type PaymentMethod = 'cash' | 'qris';

export type PaymentStatus = 'pending' | 'paid' | 'failed';

export type ShiftStatus = 'open' | 'closed';

export type ServiceType = 'dine_in' | 'takeaway';

// Status reservasi
export type ReservationStatus =
  | 'pending_confirmation'
  | 'confirmed'
  | 'arrived'
  | 'no_show'
  | 'cancelled'
  | 'completed';

export interface User {
  id: string;
  role: UserRole;
  name: string;
  username: string;
  password: string;
  is_active: boolean;
  created_at: string;
}

export interface MenuItem {
  id: string;
  code: string;
  name: string;
  category: MenuCategory;
  price: number;
  serving_label: string;
  badge_text?: string;
  illustration_key: string;
  image_url: string | null;
  is_available: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Shift {
  id: string;
  shift_code: string;
  cashier_id: string;
  cashier_name: string;
  business_date: string;
  started_at: string;
  ended_at: string | null;
  opening_cash: number;
  expected_cash: number | null;
  actual_cash: number | null;
  difference: number | null;
  status: ShiftStatus;
  closed_by: string | null;
  closed_by_name: string | null;
  note: string;
}

export interface OrderItem {
  id: string;
  menu_id: string;
  menu_code: string;
  menu_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface Payment {
  id: string;
  method: PaymentMethod;
  status: PaymentStatus;
  amount_paid: number;
  change_amount: number;
  qris_account_number: string | null;
  qris_account_name: string | null;
  paid_at: string;
  sheet_synced_at: string | null;
}

export interface Order {
  id: string;
  order_number: string;
  idempotency_key: string;
  shift_id: string;
  business_date: string;
  cashier_id: string;
  cashier_name: string;
  customer_name: string;
  note: string;
  service_type?: ServiceType;
  table_number?: string;
  total: number;
  status: OrderStatus;
  cancel_reason: string | null;
  cancelled_by: string | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  items: OrderItem[];
  payment: Payment | null;
}

export interface CartDraftItem {
  menu_id: string;
  quantity: number;
}

// Data Reservasi

export interface ReservationItem {
  menu_id: number | null;
  menu_name: string;
  quantity: number;
  unit_price: number;
  subtotal: number;
}

export interface ReservationTransaction {
  id: number;
  transaction_type: 'payment' | 'refund';
  payment_stage: 'deposit' | 'full_payment' | 'settlement' | null;
  method: PaymentMethod;
  amount: number;
  amount_received: number | null;
  change_amount: number;
  qris_account_number: string | null;
  qris_account_name: string | null;
  shift_id: number | null;
  processed_by: number;
  transaction_at: string;
  note: string | null;
}

/** Satu baris transaksi uang reservasi (hasil GET /reservations/transactions). */
export interface ReservationTransactionRow extends ReservationTransaction {
  reservation_id: number;
  reservation_number: string;
  customer_name: string;
  processed_by_name: string;
}

export interface ReservationStatusHistory {
  id: number;
  old_status: ReservationStatus | null;
  new_status: ReservationStatus;
  changed_by: number;
  changed_at: string;
  note: string | null;
}

export interface Reservation {
  id: number;
  reservation_number: string;
  customer_name: string;
  customer_phone: string;
  reservation_date: string;
  reservation_time: string;
  service_type: ServiceType;
  table_number: string | null;
  note: string | null;
  total: number;
  status: ReservationStatus;
  created_by: number;
  created_by_name?: string | null;
  total_paid?: number | string;
  total_refunded?: number | string;
  updated_by?: number | null;
  cancelled_by?: number | null;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
  items: ReservationItem[];
  transactions?: ReservationTransaction[];
  status_history?: ReservationStatusHistory[];
}