import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  CartDraftItem,
  MenuCategory,
  MenuItem,
  Order,
  PaymentMethod,
  ServiceType,
  Shift,
  User,
} from '../types/pos';
import {
  ApiMenu,
  ApiOrder,
  ApiShift,
  ApiUser,
  authApi,
  menuApi,
  orderApi,
  setUnauthorizedHandler,
  shiftApi,
} from '../lib/api';

/** Interval penyegaran otomatis (agar beberapa perangkat kasir saling melihat data terbaru). */
const REFRESH_INTERVAL_MS = 15000;

interface ActionResult<T = undefined> {
  success: boolean;
  message: string;
  data?: T;
}

interface StartShiftPayload {
  startTimeHHMM: string;
  openingCash: number;
}

interface CloseShiftPayload {
  shiftId: string;
  actualCash: number;
  note?: string;
}

interface CreateOrderPayload {
  customerName: string;
  note: string;
  items: CartDraftItem[];
  idempotencyKey: string;
  serviceType: ServiceType;
  tableNumber: string;
}

interface PayOrderPayload {
  orderId: string;
  method: PaymentMethod;
  amountPaid?: number;
  /** Untuk QRIS: referensi pembayaran (opsional). Disimpan di kolom qris_account_number. */
  qrisAccountNumber?: string;
  qrisAccountName?: string;
  /** Tidak dipakai lagi (pesanan sudah ada di server); dipertahankan agar pemanggil lama tetap valid. */
  order?: Order;
}

interface MenuInputPayload {
  code: string;
  name: string;
  category: MenuCategory;
  price: number;
  serving_label: string;
  badge_text?: string;
  image_url: string | null;
}

interface ShiftCashSummary {
  openingCash: number;
  cashSales: number;
  qrisSales: number;
  /** Kas tunai dari reservasi (DP/pelunasan dikurangi refund) pada shift ini. */
  reservationCash: number;
  /** QRIS dari reservasi (DP/pelunasan dikurangi refund). Tidak masuk laci. */
  reservationQris: number;
  expectedCash: number;
  paidOrdersCount: number;
  cancelledCount: number;
}

type ShiftRecord = Shift & { summary: ShiftCashSummary };

interface PosContextValue {
  menus: MenuItem[];
  shifts: Shift[];
  orders: Order[];
  currentUser: User | null;
  activeShift: Shift | null;

  /** true setelah pengecekan sesi ke server selesai (mencegah kilatan layar login). */
  authReady: boolean;
  /** true selama data pertama (menu, shift, pesanan) sedang dimuat dari server. */
  dataLoading: boolean;
  login: (username: string, password: string) => Promise<ActionResult<User>>;
  logout: () => void;
  /** Muat ulang menu, shift, dan pesanan dari server. */
  refreshData: () => Promise<void>;
  /** @deprecated Data kini dari server; fungsi ini hanya memuat ulang. */
  resetDemoData: () => void;

  startShift: (payload: StartShiftPayload) => Promise<ActionResult<Shift>>;
  closeShift: (payload: CloseShiftPayload) => Promise<ActionResult<Shift>>;
  getShiftCashSummary: (shiftId: string) => ShiftCashSummary;

  createOrder: (payload: CreateOrderPayload) => Promise<ActionResult<Order>>;
  updatePendingOrderItems: (
    orderId: string,
    payload: {
      customerName: string;
      note: string;
      items: CartDraftItem[];
      serviceType: ServiceType;
      tableNumber: string;
    }
  ) => Promise<ActionResult<Order>>;
  ownerCorrectOrder: (
    orderId: string,
    payload: { customerName: string; note: string; items: CartDraftItem[] }
  ) => Promise<ActionResult<Order>>;
  payOrder: (payload: PayOrderPayload) => Promise<ActionResult<Order>>;
  completeOrder: (orderId: string) => Promise<ActionResult<Order>>;
  cancelOrder: (orderId: string, reason: string) => Promise<ActionResult<Order>>;

  addMenu: (payload: MenuInputPayload) => Promise<ActionResult<MenuItem>>;
  updateMenu: (menuId: string, payload: MenuInputPayload) => Promise<ActionResult<MenuItem>>;
  toggleMenuAvailability: (menuId: string) => Promise<ActionResult<MenuItem>>;
  toggleMenuActive: (menuId: string) => Promise<ActionResult<MenuItem>>;

  sanitizeOrderForViewer: (order: Order) => Order;
}

const PosContext = createContext<PosContextValue | null>(null);

/* ------------------------------------------------------------------ */
/* Konversi data server -> bentuk yang dipakai tampilan                */
/* ------------------------------------------------------------------ */

// Server mengirim 'YYYY-MM-DD HH:MM:SS' dalam WIB; ubah ke ISO agar bisa diformat konsisten.
const toIso = (value: string | null | undefined): string | null => {
  if (!value) return null;
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? `${value.replace(' ', 'T')}+07:00`
    : value;
};
const toIsoRequired = (value: string): string => toIso(value) ?? value;

const toMenu = (m: ApiMenu): MenuItem => ({
  id: String(m.id),
  code: m.code,
  name: m.name,
  category: m.category,
  price: Number(m.price),
  serving_label: m.serving_label ?? '',
  badge_text: m.badge_text ?? undefined,
  illustration_key: m.illustration_key ?? 'kopi_susu',
  image_url: m.image_url,
  is_available: m.is_available,
  is_active: m.is_active,
  created_at: toIsoRequired(m.created_at ?? ''),
  updated_at: toIsoRequired(m.updated_at ?? ''),
});

const toOrder = (o: ApiOrder): Order => ({
  id: String(o.id),
  order_number: o.order_number,
  idempotency_key: o.idempotency_key,
  shift_id: String(o.shift_id),
  business_date: o.business_date,
  cashier_id: String(o.cashier_id),
  cashier_name: o.cashier_name,
  customer_name: o.customer_name,
  note: o.note ?? '',
  service_type: o.service_type,
  table_number: o.table_number ?? '',
  total: Number(o.total),
  status: o.status,
  cancel_reason: o.cancel_reason,
  cancelled_by: o.cancelled_by_name,
  cancelled_at: toIso(o.cancelled_at),
  created_at: toIsoRequired(o.created_at),
  updated_at: toIsoRequired(o.updated_at),
  items: o.items.map((i) => ({
    id: String(i.id),
    menu_id: String(i.menu_id),
    menu_code: i.menu_code,
    menu_name: i.menu_name,
    quantity: i.quantity,
    unit_price: Number(i.unit_price),
    subtotal: Number(i.subtotal),
  })),
  payment: o.payment
    ? {
        id: String(o.payment.id),
        method: o.payment.method,
        status: o.payment.status,
        amount_paid: Number(o.payment.amount_paid),
        change_amount: Number(o.payment.change_amount),
        qris_account_number: o.payment.qris_account_number,
        qris_account_name: o.payment.qris_account_name,
        paid_at: toIsoRequired(o.payment.paid_at),
        sheet_synced_at: toIso(o.payment.sheet_synced_at),
      }
    : null,
});

const toShift = (s: ApiShift): ShiftRecord => {
  const openingCash = Number(s.opening_cash);
  const cashSales = Number(s.cash_sales ?? 0);
  const reservationCash = Number(s.reservation_cash ?? 0);
  return {
    id: String(s.id),
    shift_code: s.shift_code,
    cashier_id: String(s.cashier_id),
    cashier_name: s.cashier_name,
    business_date: s.business_date,
    started_at: toIsoRequired(s.started_at),
    ended_at: toIso(s.ended_at),
    opening_cash: openingCash,
    expected_cash: s.expected_cash === null ? null : Number(s.expected_cash),
    actual_cash: s.actual_cash === null ? null : Number(s.actual_cash),
    difference: s.difference === null ? null : Number(s.difference),
    status: s.status,
    closed_by: s.closed_by === null ? null : String(s.closed_by),
    closed_by_name: s.closed_by_name,
    note: s.note ?? '',
    summary: {
      openingCash,
      cashSales,
      qrisSales: Number(s.qris_sales ?? 0),
      reservationCash,
      reservationQris: Number(s.reservation_qris ?? 0),
      expectedCash: openingCash + cashSales + reservationCash,
      paidOrdersCount: Number(s.paid_orders_count ?? 0),
      cancelledCount: Number(s.cancelled_count ?? 0),
    },
  };
};

const toDraftItems = (items: CartDraftItem[]) =>
  items.map((i) => ({ menu_id: i.menu_id, quantity: i.quantity }));

const EMPTY_SUMMARY: ShiftCashSummary = {
  openingCash: 0,
  cashSales: 0,
  qrisSales: 0,
  reservationCash: 0,
  reservationQris: 0,
  expectedCash: 0,
  paidOrdersCount: 0,
  cancelledCount: 0,
};

/* ------------------------------------------------------------------ */
/* Provider                                                            */
/* ------------------------------------------------------------------ */

export const PosProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [menus, setMenus] = useState<MenuItem[]>([]);
  const [shifts, setShifts] = useState<ShiftRecord[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [authReady, setAuthReady] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);

  // Mencegah hasil muat data lama menimpa state setelah logout / ganti akun.
  const sessionRef = useRef(0);

  const activeShift = useMemo(
    () => shifts.find((s) => s.status === 'open') ?? null,
    [shifts]
  );

  /* ---- Memuat data dari server ---- */

  const loadAll = useCallback(async (showSpinner = false) => {
    const session = sessionRef.current;
    if (showSpinner) setDataLoading(true);
    const [menuRes, shiftRes, orderRes] = await Promise.all([
      menuApi.listAll(),
      shiftApi.list(),
      orderApi.list(),
    ]);
    if (session !== sessionRef.current) return;
    if (menuRes.success && menuRes.data) setMenus(menuRes.data.map(toMenu));
    if (shiftRes.success && shiftRes.data) setShifts(shiftRes.data.map(toShift));
    if (orderRes.success && orderRes.data) setOrders(orderRes.data.map(toOrder));
    if (showSpinner) setDataLoading(false);
  }, []);

  const refreshData = useCallback(() => loadAll(false), [loadAll]);

  const toStoreUser = (u: ApiUser): User => ({
    id: String(u.id),
    role: u.role,
    name: u.name,
    username: u.username,
    password: '', // password tidak pernah dikirim ke frontend
    is_active: true,
    created_at: new Date().toISOString(),
  });

  const clearSession = useCallback(() => {
    sessionRef.current += 1;
    setCurrentUser(null);
    setMenus([]);
    setShifts([]);
    setOrders([]);
    setDataLoading(false);
  }, []);

  // Pulihkan sesi saat halaman dibuka (sumber kebenaran = server, JWT cookie httpOnly).
  useEffect(() => {
    let cancelled = false;
    setUnauthorizedHandler(clearSession);
    authApi.me().then((res) => {
      if (cancelled) return;
      if (res.success && res.data) setCurrentUser(toStoreUser(res.data));
      else clearSession();
      setAuthReady(true);
    });
    return () => {
      cancelled = true;
      setUnauthorizedHandler(null);
    };
  }, [clearSession]);

  // Muat data begitu ada pengguna login, lalu segarkan berkala.
  const userId = currentUser?.id ?? null;
  useEffect(() => {
    if (!userId) return;
    void loadAll(true);
    const timer = window.setInterval(() => {
      if (!document.hidden) void loadAll(false);
    }, REFRESH_INTERVAL_MS);
    const onFocus = () => void loadAll(false);
    window.addEventListener('focus', onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [userId, loadAll]);

  /* ---- Auth ---- */

  const login = async (username: string, password: string): Promise<ActionResult<User>> => {
    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || !password) {
      return { success: false, message: 'Username dan kata sandi wajib diisi.' };
    }
    const res = await authApi.login(cleanUser, password);
    if (!res.success || !res.data) {
      return { success: false, message: res.message || 'Login gagal.' };
    }
    const user = toStoreUser(res.data);
    sessionRef.current += 1;
    setCurrentUser(user);
    return { success: true, message: `Selamat datang, ${user.name}.`, data: user };
  };

  const logout = () => {
    void authApi.logout();
    clearSession();
  };

  /* ---- Shift ---- */

  const startShift = async ({
    startTimeHHMM,
    openingCash,
  }: StartShiftPayload): Promise<ActionResult<Shift>> => {
    if (!currentUser) return { success: false, message: 'Sesi login tidak ditemukan.' };
    if (!Number.isFinite(openingCash) || openingCash < 0) {
      return { success: false, message: 'Modal awal kas minimal Rp 0.' };
    }
    if (!/^\d{2}:\d{2}$/.test(startTimeHHMM)) {
      return { success: false, message: 'Format jam mulai tidak valid (JJ:MM).' };
    }
    const res = await shiftApi.start({ startTimeHHMM, openingCash: Math.round(openingCash) });
    await loadAll(false);
    if (!res.success || !res.data) {
      return { success: false, message: res.message || 'Gagal memulai shift.' };
    }
    return { success: true, message: 'Shift berhasil dimulai.', data: toShift(res.data) };
  };

  const closeShift = async ({
    shiftId,
    actualCash,
    note = '',
  }: CloseShiftPayload): Promise<ActionResult<Shift>> => {
    if (!currentUser) return { success: false, message: 'Sesi login tidak ditemukan.' };
    if (!Number.isFinite(actualCash) || actualCash < 0) {
      return { success: false, message: 'Uang fisik kas wajib diisi (minimal Rp 0).' };
    }
    const res = await shiftApi.close(shiftId, { actualCash, note: note.trim() });
    await loadAll(false);
    if (!res.success || !res.data) {
      return { success: false, message: res.message || 'Gagal menutup shift.' };
    }
    return {
      success: true,
      message: 'Shift berhasil ditutup & kas direkonsiliasi.',
      data: toShift(res.data),
    };
  };

  const getShiftCashSummary = (shiftId: string): ShiftCashSummary =>
    shifts.find((s) => s.id === shiftId)?.summary ?? EMPTY_SUMMARY;

  /* ---- Pesanan ---- */

  const failure = <T,>(message: string, fallback: string): ActionResult<T> => ({
    success: false,
    message: message || fallback,
  });

  const upsertOrder = (order: Order) =>
    setOrders((prev) =>
      prev.some((o) => o.id === order.id)
        ? prev.map((o) => (o.id === order.id ? order : o))
        : [order, ...prev]
    );

  // Setelah pesanan berubah, ringkasan kas shift juga berubah: segarkan di latar belakang.
  const afterOrderChange = (order: Order) => {
    upsertOrder(order);
    void loadAll(false);
  };

  const createOrder = async ({
    customerName,
    note,
    items,
    idempotencyKey,
    serviceType,
    tableNumber,
  }: CreateOrderPayload): Promise<ActionResult<Order>> => {
    if (!currentUser) return { success: false, message: 'Silakan login terlebih dahulu.' };
    if (!activeShift) {
      return {
        success: false,
        message: 'Tidak ada shift aktif. Mulai shift terlebih dahulu sebelum membuat pesanan.',
      };
    }
    const res = await orderApi.create({
      customer_name: customerName.trim(),
      note: note.trim(),
      service_type: serviceType,
      table_number: serviceType === 'dine_in' ? tableNumber.trim() : '',
      items: toDraftItems(items),
      idempotency_key: idempotencyKey,
    });
    if (!res.success || !res.data) return failure(res.message, 'Gagal membuat pesanan.');
    const order = toOrder(res.data);
    afterOrderChange(order);
    return {
      success: true,
      message: `Pesanan ${order.order_number} dibuat (Menunggu Pembayaran).`,
      data: order,
    };
  };

  const updatePendingOrderItems = async (
    orderId: string,
    payload: {
      customerName: string;
      note: string;
      items: CartDraftItem[];
      serviceType: ServiceType;
      tableNumber: string;
    }
  ): Promise<ActionResult<Order>> => {
    const res = await orderApi.update(orderId, {
      customer_name: payload.customerName.trim(),
      note: payload.note.trim(),
      service_type: payload.serviceType,
      table_number: payload.serviceType === 'dine_in' ? payload.tableNumber.trim() : '',
      items: toDraftItems(payload.items),
    });
    if (!res.success || !res.data) return failure(res.message, 'Gagal memperbarui pesanan.');
    const order = toOrder(res.data);
    afterOrderChange(order);
    return {
      success: true,
      message: `Pesanan ${order.order_number} berhasil diperbarui.`,
      data: order,
    };
  };

  const ownerCorrectOrder = async (
    orderId: string,
    payload: { customerName: string; note: string; items: CartDraftItem[] }
  ): Promise<ActionResult<Order>> => {
    if (!currentUser || currentUser.role !== 'owner') {
      return {
        success: false,
        message: 'Hanya Owner yang dapat mengoreksi pesanan setelah dibayar.',
      };
    }
    const res = await orderApi.correct(orderId, {
      customer_name: payload.customerName.trim(),
      note: payload.note.trim(),
      items: toDraftItems(payload.items),
    });
    if (!res.success || !res.data) return failure(res.message, 'Gagal menyimpan koreksi.');
    const order = toOrder(res.data);
    afterOrderChange(order);
    return {
      success: true,
      message: `Koreksi Owner pada ${order.order_number} tersimpan.`,
      data: order,
    };
  };

  const payOrder = async ({
    orderId,
    method,
    amountPaid,
    qrisAccountNumber,
    qrisAccountName,
  }: PayOrderPayload): Promise<ActionResult<Order>> => {
    if (!currentUser) return { success: false, message: 'Sesi login tidak ditemukan.' };
    if (method === 'cash' && !Number.isFinite(Number(amountPaid))) {
      return { success: false, message: 'Uang tunai yang diterima wajib diisi.' };
    }
    const res = await orderApi.pay(orderId, {
      method,
      amount_paid: method === 'cash' ? Number(amountPaid) : undefined,
      qris_account_number: method === 'qris' ? (qrisAccountNumber ?? '').trim() : undefined,
      qris_account_name: method === 'qris' ? (qrisAccountName ?? '').trim() : undefined,
    });
    if (!res.success || !res.data) return failure(res.message, 'Pembayaran gagal dicatat.');
    const order = toOrder(res.data);
    afterOrderChange(order);
    return {
      success: true,
      message:
        method === 'cash'
          ? 'Pembayaran tunai berhasil dicatat.'
          : 'Pembayaran QRIS berhasil dicatat.',
      data: order,
    };
  };

  const completeOrder = async (orderId: string): Promise<ActionResult<Order>> => {
    const res = await orderApi.complete(orderId);
    if (!res.success || !res.data) return failure(res.message, 'Gagal menyelesaikan pesanan.');
    const order = toOrder(res.data);
    afterOrderChange(order);
    return {
      success: true,
      message: `Pesanan ${order.order_number} selesai & telah diserahkan.`,
      data: order,
    };
  };

  const cancelOrder = async (orderId: string, reason: string): Promise<ActionResult<Order>> => {
    if (!currentUser) return { success: false, message: 'Sesi login tidak ditemukan.' };
    const cleanReason = reason.trim();
    if (!cleanReason) return { success: false, message: 'Alasan pembatalan wajib diisi.' };
    const res = await orderApi.cancel(orderId, cleanReason);
    if (!res.success || !res.data) return failure(res.message, 'Gagal membatalkan pesanan.');
    const order = toOrder(res.data);
    afterOrderChange(order);
    return {
      success: true,
      message: `Pesanan ${order.order_number} dibatalkan.`,
      data: order,
    };
  };

  /* ---- Menu ---- */

  const upsertMenu = (menu: MenuItem) =>
    setMenus((prev) =>
      prev.some((m) => m.id === menu.id)
        ? prev.map((m) => (m.id === menu.id ? menu : m))
        : [...prev, menu]
    );

  const menuInput = (p: MenuInputPayload) => ({
    code: p.code.trim(),
    name: p.name.trim(),
    category: p.category,
    price: Math.round(p.price),
    serving_label: p.serving_label.trim(),
    badge_text: (p.badge_text ?? '').trim(),
    image_url: p.image_url,
  });

  const addMenu = async (payload: MenuInputPayload): Promise<ActionResult<MenuItem>> => {
    if (!currentUser || currentUser.role !== 'owner') {
      return { success: false, message: 'Hanya Owner yang dapat menambah menu.' };
    }
    const res = await menuApi.create(menuInput(payload));
    if (!res.success || !res.data) return failure(res.message, 'Gagal menambah menu.');
    const menu = toMenu(res.data);
    upsertMenu(menu);
    return { success: true, message: `Menu "${menu.name}" berhasil ditambahkan.`, data: menu };
  };

  const updateMenu = async (
    menuId: string,
    payload: MenuInputPayload
  ): Promise<ActionResult<MenuItem>> => {
    if (!currentUser || currentUser.role !== 'owner') {
      return { success: false, message: 'Hanya Owner yang dapat mengubah menu.' };
    }
    const res = await menuApi.update(menuId, menuInput(payload));
    if (!res.success || !res.data) return failure(res.message, 'Gagal memperbarui menu.');
    const menu = toMenu(res.data);
    upsertMenu(menu);
    return { success: true, message: `Menu "${menu.name}" berhasil diperbarui.`, data: menu };
  };

  const toggleMenuAvailability = async (menuId: string): Promise<ActionResult<MenuItem>> => {
    const target = menus.find((m) => m.id === menuId);
    if (!target) return { success: false, message: 'Menu tidak ditemukan.' };
    const res = await menuApi.setAvailability(menuId, !target.is_available);
    if (!res.success || !res.data) return failure(res.message, 'Gagal mengubah ketersediaan.');
    const menu = toMenu(res.data);
    upsertMenu(menu);
    return {
      success: true,
      message: `${menu.name} ditandai ${menu.is_available ? 'Tersedia' : 'Habis'}.`,
      data: menu,
    };
  };

  const toggleMenuActive = async (menuId: string): Promise<ActionResult<MenuItem>> => {
    if (!currentUser || currentUser.role !== 'owner') {
      return {
        success: false,
        message: 'Hanya Owner yang dapat mengaktifkan/menonaktifkan menu.',
      };
    }
    const target = menus.find((m) => m.id === menuId);
    if (!target) return { success: false, message: 'Menu tidak ditemukan.' };
    const res = await menuApi.setActive(menuId, !target.is_active);
    if (!res.success || !res.data) return failure(res.message, 'Gagal mengubah status menu.');
    const menu = toMenu(res.data);
    upsertMenu(menu);
    return {
      success: true,
      message: `${menu.name} ${menu.is_active ? 'diaktifkan' : 'dinonaktifkan'}.`,
      data: menu,
    };
  };

  /* ---- Tampilan ---- */

  // FR-34: kasir tidak boleh melihat nomor rekening / nama pemilik QRIS setelah tersimpan.
  // Server sudah menyaringnya; ini lapisan kedua di sisi tampilan.
  const sanitizeOrderForViewer = (order: Order): Order => {
    if (currentUser?.role === 'owner') return order;
    if (!order.payment || order.payment.method !== 'qris') return order;
    return {
      ...order,
      payment: { ...order.payment, qris_account_number: null, qris_account_name: null },
    };
  };

  return (
    <PosContext.Provider
      value={{
        menus,
        shifts,
        orders,
        currentUser,
        activeShift,
        authReady,
        dataLoading,
        login,
        logout,
        refreshData,
        resetDemoData: () => void loadAll(false),
        startShift,
        closeShift,
        getShiftCashSummary,
        createOrder,
        updatePendingOrderItems,
        ownerCorrectOrder,
        payOrder,
        completeOrder,
        cancelOrder,
        addMenu,
        updateMenu,
        toggleMenuAvailability,
        toggleMenuActive,
        sanitizeOrderForViewer,
      }}
    >
      {children}
    </PosContext.Provider>
  );
};

export function usePos(): PosContextValue {
  const ctx = useContext(PosContext);
  if (!ctx) {
    throw new Error('usePos must be used within PosProvider');
  }
  return ctx;
}
