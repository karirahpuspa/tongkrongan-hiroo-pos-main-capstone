import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  Minus,
  Plus,
  Search,
  ShoppingBag,
  ShoppingCart,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { usePos } from '../store/posStore';
import { api } from '../lib/api';
import { CartDraftItem, MenuCategory, Order, PaymentMethod, Reservation, ServiceType } from '../types/pos';
import { formatRupiah, formatTimeWIB } from '../utils/format';
import { MenuArtwork } from './MenuArtwork';
import { ReceiptModal } from './ReceiptModal';
import { ReservationFormModal } from './ReservationFormModal';
import { StartShiftView } from './StartShiftView';

interface CashierScreenProps {
  editingOrder: Order | null;
  onClearEditingOrder: () => void;
}

const CATEGORIES: ('Semua' | MenuCategory)[] = [
  'Semua',
  'Kopi',
  'Non-Kopi',
  'Makanan',
  'Cemilan',
];

export const CashierScreen: React.FC<CashierScreenProps> = ({
  editingOrder,
  onClearEditingOrder,
}) => {
  const {
    menus,
    orders,
    activeShift,
    createOrder,
    updatePendingOrderItems,
    payOrder,
    toggleMenuAvailability,
    sanitizeOrderForViewer,
  } = usePos();

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<'Semua' | MenuCategory>('Semua');
  const [availabilityMode, setAvailabilityMode] = useState(false);

  // Per-card quick quantity selector before clicking + Tambah
  const [cardQty, setCardQty] = useState<Record<string, number>>({});

  // Cart state
  const [cartItems, setCartItems] = useState<CartDraftItem[]>([]);
  const [customerName, setCustomerName] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [serviceType, setServiceType] = useState<ServiceType>('dine_in');
  const [tableNumber, setTableNumber] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [cashReceivedInput, setCashReceivedInput] = useState<string>('');
  const [qrisReference, setQrisReference] = useState('');
  // Mencegah klik ganda saat permintaan ke server masih berjalan.
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const runGuarded = async (task: () => Promise<void>) => {
    if (submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    try {
      await task();
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // Mobile / Tablet portrait drawer
  const [mobileCartOpen, setMobileCartOpen] = useState(false);

  // Feedback & Receipt
  const [formError, setFormError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [idempotencyKey, setIdempotencyKey] = useState<string>(
    () => `idem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
  );

  // Reservation form state - kept separate from the regular cashier cart.
  const [reservationOpen, setReservationOpen] = useState(false);
  const [reservationSaving, setReservationSaving] = useState(false);
  const [reservationError, setReservationError] = useState<string | null>(null);
  const [reservationName, setReservationName] = useState('');
  const [reservationPhone, setReservationPhone] = useState('');
  const [reservationDate, setReservationDate] = useState(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000)
      .toISOString()
      .slice(0, 10);
  });
  const [reservationTime, setReservationTime] = useState('18:00');
  const [reservationServiceType, setReservationServiceType] =
    useState<ServiceType>('dine_in');
  const [reservationNote, setReservationNote] = useState('');
  const [reservationItems, setReservationItems] = useState<CartDraftItem[]>([]);

  // Sync editingOrder into cart when triggered from HistoryView
  useEffect(() => {
    if (editingOrder) {
      setCartItems(
        editingOrder.items.map((it) => ({
          menu_id: it.menu_id,
          quantity: it.quantity,
        }))
      );
      setCustomerName(editingOrder.customer_name);
      setOrderNote(editingOrder.note);
      setServiceType(editingOrder.service_type ?? 'dine_in');
      setTableNumber(editingOrder.table_number ?? '');
      setFormError(null);
      setMobileCartOpen(true);
    }
  }, [editingOrder]);

  // ESC clears search (matches Figma UX)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && document.activeElement?.id === 'menu-search-input') {
        setSearch('');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const activeMenus = useMemo(() => menus.filter((m) => m.is_active), [menus]);

  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { Semua: activeMenus.length };
    for (const m of activeMenus) {
      counts[m.category] = (counts[m.category] ?? 0) + 1;
    }
    return counts;
  }, [activeMenus]);

  const filteredMenus = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activeMenus.filter((m) => {
      const catMatch = selectedCategory === 'Semua' || m.category === selectedCategory;
      const qMatch =
        !q || m.name.toLowerCase().includes(q) || m.code.toLowerCase().includes(q);
      return catMatch && qMatch;
    });
  }, [activeMenus, selectedCategory, search]);

  const cartDetails = useMemo(() => {
    return cartItems
      .map((ci) => {
        const menu = menus.find((m) => m.id === ci.menu_id);
        if (!menu) return null;
        return {
          ...ci,
          menu,
          subtotal: menu.price * ci.quantity,
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }, [cartItems, menus]);

  const cartTotal = useMemo(
    () => cartDetails.reduce((acc, row) => acc + row.subtotal, 0),
    [cartDetails]
  );

  const totalItemCount = useMemo(
    () => cartDetails.reduce((acc, row) => acc + row.quantity, 0),
    [cartDetails]
  );

  const nextOrderNumberPreview = useMemo(() => {
    if (editingOrder) return editingOrder.order_number;
    if (!activeShift) return 'HRO-YYMMDD-•••';
    // Nomor urut diberikan server saat pesanan disimpan, jadi hanya awalan tanggal yang pasti.
    const [y, m, d] = activeShift.business_date.slice(0, 10).split('-');
    return `HRO-${y.slice(2)}${m}${d}-•••`;
  }, [editingOrder, activeShift]);

  // Block order creation if no active shift (FR-12)
  if (!activeShift) {
    return <StartShiftView />;
  }

  const getCardQty = (id: string) => cardQty[id] ?? 1;
  const setSingleCardQty = (id: string, val: number) => {
    setCardQty((prev) => ({ ...prev, [id]: Math.max(1, val) }));
  };

  const addToCart = (menuId: string, qtyToAdd: number) => {
    setFormError(null);
    setCartItems((prev) => {
      const existing = prev.find((i) => i.menu_id === menuId);
      if (existing) {
        return prev.map((i) =>
          i.menu_id === menuId ? { ...i, quantity: i.quantity + qtyToAdd } : i
        );
      }
      return [...prev, { menu_id: menuId, quantity: qtyToAdd }];
    });
    setSingleCardQty(menuId, 1);
  };

  const updateCartQty = (menuId: string, delta: number) => {
    setFormError(null);
    setCartItems((prev) =>
      prev
        .map((i) =>
          i.menu_id === menuId ? { ...i, quantity: i.quantity + delta } : i
        )
        .filter((i) => i.quantity > 0)
    );
  };

  const removeFromCart = (menuId: string) => {
    setCartItems((prev) => prev.filter((i) => i.menu_id !== menuId));
  };

  const resetCart = () => {
    setCartItems([]);
    setCustomerName('');
    setOrderNote('');
    setServiceType('dine_in');
    setTableNumber('');
    setCashReceivedInput('');
    setQrisReference('');
    setFormError(null);
    setIdempotencyKey(`idem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
    onClearEditingOrder();
    setMobileCartOpen(false);
  };

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const resetReservationForm = () => {
    setReservationName('');
    setReservationPhone('');
    const now = new Date();
    setReservationDate(
      new Date(now.getTime() - now.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 10)
    );
    setReservationTime('18:00');
    setReservationServiceType('dine_in');
    setReservationNote('');
    setReservationItems([]);
    setReservationError(null);
  };

  const updateReservationItem = (menuId: string, delta: number) => {
    setReservationItems((current) => {
      const existing = current.find((item) => item.menu_id === menuId);
      if (!existing && delta > 0) {
        return [...current, { menu_id: menuId, quantity: delta }];
      }
      return current
        .map((item) =>
          item.menu_id === menuId
            ? { ...item, quantity: item.quantity + delta }
            : item
        )
        .filter((item) => item.quantity > 0);
    });
  };

  const reservationTotal = reservationItems.reduce((total, item) => {
    const menu = menus.find((candidate) => candidate.id === item.menu_id);
    return total + (menu ? menu.price * item.quantity : 0);
  }, 0);

  const handleCreateReservation = async (event: React.FormEvent) => {
    event.preventDefault();
    setReservationError(null);

    if (!reservationName.trim()) {
      setReservationError('Nama pelanggan wajib diisi.');
      return;
    }
    if (!/^0[0-9]{8,14}$/.test(reservationPhone.trim())) {
      setReservationError('Nomor HP harus diawali 0 dan berisi 9–15 angka.');
      return;
    }
    if (!reservationDate || !reservationTime) {
      setReservationError('Tanggal dan waktu reservasi wajib diisi.');
      return;
    }
    if (reservationItems.length === 0) {
      setReservationError('Pilih minimal satu menu untuk reservasi.');
      return;
    }

    const items = reservationItems.map((item) => ({
      menu_id: Number(item.menu_id),
      quantity: item.quantity,
    }));
    if (items.some((item) => !Number.isSafeInteger(item.menu_id) || item.menu_id <= 0)) {
      setReservationError('ID menu tidak valid. Periksa kembali data menu.');
      return;
    }

    setReservationSaving(true);
    const result = await api.post<Reservation>('/reservations', {
      customer_name: reservationName.trim(),
      customer_phone: reservationPhone.trim(),
      reservation_date: reservationDate,
      reservation_time: reservationTime,
      service_type: reservationServiceType,
      note: reservationNote.trim(),
      items,
    });
    setReservationSaving(false);

    if (!result.success || !result.data) {
      setReservationError(result.message || 'Reservasi gagal disimpan.');
      return;
    }

    resetReservationForm();
    setReservationOpen(false);
    showToast(
      `Reservasi ${result.data.reservation_number} berhasil disimpan. Menunggu Konfirmasi.`
    );
  };

  const parsedCashReceived =
    cashReceivedInput.trim() === '' ? NaN : Number(cashReceivedInput);
  const cashChange =
    !Number.isNaN(parsedCashReceived) ? parsedCashReceived - cartTotal : -cartTotal;

  const handleSavePendingOnly = () => void runGuarded(savePendingOnly);

  const savePendingOnly = async () => {
    setFormError(null);
    if (!customerName.trim()) {
      setFormError('Nama pelanggan wajib diisi.');
      return;
    }
    if (cartItems.length === 0) {
      setFormError('Keranjang pesanan masih kosong.');
      return;
    }
    if (serviceType === 'dine_in' && !tableNumber.trim()) {
      setFormError('Nomor meja wajib diisi untuk makan di sini.');
      return;
    }

    if (editingOrder) {
      const res = await updatePendingOrderItems(editingOrder.id, {
        customerName,
        note: orderNote,
        serviceType,
        tableNumber,
        items: cartItems,
      });
      if (!res.success) {
        setFormError(res.message);
        return;
      }
      showToast(res.message);
      resetCart();
      return;
    }

    const res = await createOrder({
      customerName,
      note: orderNote,
      serviceType,
      tableNumber,
      items: cartItems,
      idempotencyKey,
    });
    if (!res.success) {
      setFormError(res.message);
      return;
    }
    showToast(res.message);
    resetCart();
  };

  const handlePayAndProcess = (e: React.FormEvent) => {
    e.preventDefault();
    void runGuarded(payAndProcess);
  };

  const payAndProcess = async () => {
    setFormError(null);

    if (!customerName.trim()) {
      setFormError('Nama pelanggan wajib diisi.');
      return;
    }
    if (cartItems.length === 0) {
      setFormError('Keranjang pesanan masih kosong.');
      return;
    }
    if (serviceType === 'dine_in' && !tableNumber.trim()) {
      setFormError('Nomor meja wajib diisi untuk makan di sini.');
      return;
    }

    if (paymentMethod === 'cash') {
      if (Number.isNaN(parsedCashReceived) || parsedCashReceived < cartTotal) {
        setFormError(
          `Uang diterima kurang dari total (${formatRupiah(cartTotal)}).`
        );
        return;
      }
    }

    let targetOrder: Order | undefined;
    if (editingOrder) {
      const upd = await updatePendingOrderItems(editingOrder.id, {
        customerName,
        note: orderNote,
        serviceType,
        tableNumber,
        items: cartItems,
      });
      if (!upd.success || !upd.data) {
        setFormError(upd.message);
        return;
      }
      targetOrder = upd.data;
    } else {
      const created = await createOrder({
        customerName,
        note: orderNote,
        serviceType,
        tableNumber,
        items: cartItems,
        idempotencyKey,
      });
      if (!created.success || !created.data) {
        setFormError(created.message);
        return;
      }
      targetOrder = created.data;
    }

    const paid = await payOrder({
      orderId: targetOrder.id,
      order: targetOrder,
      method: paymentMethod,
      amountPaid: paymentMethod === 'cash' ? parsedCashReceived : undefined,
      qrisAccountNumber: paymentMethod === 'qris' ? qrisReference : undefined,
    });

    if (!paid.success || !paid.data) {
      setFormError(paid.message);
      return;
    }

    const sanitized = sanitizeOrderForViewer(paid.data);
    resetCart();
    setReceiptOrder(sanitized);
    showToast(`Pesanan ${paid.data.order_number} dibayar & masuk Pesanan Aktif.`);
  };

  const renderCartPanelContent = () => (
    <form onSubmit={handlePayAndProcess} className="flex flex-col h-full lg:min-h-0 lg:flex-1">
      <div className="flex items-start justify-between gap-2 pb-3 lg:pb-2 border-b border-abeto/15">
        <div>
          <p className="font-mono-tabular text-[11px] uppercase tracking-wider text-abeto/70">
            {editingOrder ? 'Ubah Pesanan Pending' : 'Pesanan Baru'}
          </p>
          <h2 className="text-lg font-extrabold font-mono-tabular text-abeto">
            {nextOrderNumberPreview}
          </h2>
          <p className="font-mono-tabular text-[11px] text-abeto/70">
            Shift {activeShift.shift_code} · Buka {formatTimeWIB(activeShift.started_at)} WIB
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {editingOrder && (
            <button
              type="button"
              onClick={resetCart}
              className="rounded-lg bg-tomate px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
            >
              Batal Ubah
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              resetReservationForm();
              setReservationOpen(true);
            }}
            className="hidden lg:inline-flex items-center gap-1.5 rounded-full border border-abeto/25 bg-susu px-3.5 py-2 text-xs font-bold text-abeto shadow-sm hover:bg-white cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Reservasi
          </button>
        </div>
      </div>

      {/* Customer Name (Required) & Order-Level Note (Optional) */}
      <div className="mt-3 space-y-2.5 lg:mt-2.5 lg:space-y-2">
        {/* Jenis pesanan */}
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Jenis pesanan">
          {(
            [
              ['dine_in', 'Makan di Sini'],
              ['takeaway', 'Bawa Pulang'],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={serviceType === value}
              onClick={() => {
                setServiceType(value);
                setFormError(null);
              }}
              className={`rounded-xl border py-2.5 lg:py-2 px-3 text-xs font-bold cursor-pointer transition-colors ${
                serviceType === value
                  ? 'bg-abeto text-crema border-abeto'
                  : 'bg-white text-abeto border-abeto/40 hover:border-abeto'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div
          className={`space-y-2.5 lg:space-y-0 ${
            serviceType === 'dine_in' ? 'lg:grid lg:grid-cols-[132px_minmax(0,1fr)] lg:gap-2' : ''
          }`}
        >
        {serviceType === 'dine_in' && (
          <div>
            <label
              htmlFor="cart-table-number"
              className="block font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-abeto mb-1"
            >
              Nomor Meja <span className="whitespace-nowrap text-[#C93B2B]">*Wajib</span>
            </label>
            <input
              id="cart-table-number"
              type="text"
              maxLength={10}
              value={tableNumber}
              onChange={(e) => setTableNumber(e.target.value)}
              placeholder="Misal: 5"
              className="w-full rounded-xl border border-abeto/25 bg-white px-3.5 py-2 text-sm font-medium text-abeto placeholder:text-[#9A938A] focus:outline-none focus:ring-2 focus:ring-tomate"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="cart-customer-name"
            className="block font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-abeto mb-1"
          >
            Nama Pelanggan <span className="text-[#C93B2B]">*Wajib</span>
          </label>
          <input
            id="cart-customer-name"
            type="text"
            value={customerName}
            onChange={(e) => setCustomerName(e.target.value)}
            placeholder="Misal: Budi, Raka, Mbak Rina..."
            className="w-full rounded-xl border border-abeto/25 bg-white px-3.5 py-2 text-sm font-medium text-abeto placeholder:text-[#9A938A] focus:outline-none focus:ring-2 focus:ring-tomate"
          />
        </div>
        </div>

        <div>
          <label
            htmlFor="cart-order-note"
            className="block font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-abeto/70 mb-1"
          >
            Catatan Pesanan (Opsional · per pesanan)
          </label>
          <input
            id="cart-order-note"
            type="text"
            value={orderNote}
            onChange={(e) => setOrderNote(e.target.value)}
            placeholder="Misal: less sugar, tanpa es, sambal pisah"
            className="w-full rounded-xl border border-abeto/40 bg-white px-3.5 py-2 text-xs text-abeto placeholder:text-[#9A938A] focus:outline-none focus:border-abeto/25"
          />
        </div>
      </div>

      {/* Itemized Cart List */}
      <div className="mt-3 flex-1 overflow-y-auto max-h-[240px] lg:mt-2.5 lg:max-h-none lg:min-h-[84px] pr-1 space-y-2">
        {cartDetails.length === 0 ? (
          <div className="rounded-xl border border-dashed border-abeto/30 bg-white/60 py-7 px-4 text-center text-xs text-abeto/70">
            Belum ada menu dipilih. Klik <strong>+ Tambah</strong> pada daftar menu.
          </div>
        ) : (
          cartDetails.map((row) => (
            <div
              key={row.menu_id}
              className="rounded-xl border border-abeto/20 bg-white px-3 py-2.5 flex items-center justify-between gap-2"
            >
              <div className="min-w-0 flex-1">
                <p className="text-xs font-bold text-abeto truncate">{row.menu.name}</p>
                <p className="font-mono-tabular text-[11px] text-abeto/70">
                  {formatRupiah(row.menu.price)} × {row.quantity} ={' '}
                  <strong className="text-abeto">{formatRupiah(row.subtotal)}</strong>
                </p>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => updateCartQty(row.menu_id, -1)}
                  aria-label={`Kurangi ${row.menu.name}`}
                  className="w-7 h-7 rounded-lg border border-abeto/25 bg-susu flex items-center justify-center hover:bg-zinc-200 cursor-pointer"
                >
                  <Minus className="w-3 h-3" />
                </button>
                <span className="w-5 text-center font-mono-tabular text-xs font-bold">
                  {row.quantity}
                </span>
                <button
                  type="button"
                  onClick={() => updateCartQty(row.menu_id, 1)}
                  aria-label={`Tambah ${row.menu.name}`}
                  className="w-7 h-7 rounded-lg border border-abeto/25 bg-susu flex items-center justify-center hover:bg-zinc-200 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={() => removeFromCart(row.menu_id)}
                  aria-label={`Hapus ${row.menu.name}`}
                  className="w-7 h-7 rounded-lg text-abeto/70 hover:text-[#C93B2B] flex items-center justify-center cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Total Box (PRD: No Tax, No Discount) */}
      <div className="mt-3 lg:mt-2.5 rounded-2xl bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] px-4 py-3 lg:py-2 text-crema shadow-md shadow-abeto/25">
        <div className="flex items-center justify-between text-xs text-crema/75 font-mono-tabular">
          <span>TOTAL ITEM</span>
          <span>{totalItemCount} item</span>
        </div>
        <div className="mt-1 flex items-center justify-between text-base sm:text-lg font-extrabold font-mono-tabular">
          <span>TOTAL BAYAR</span>
          <span>{formatRupiah(cartTotal)}</span>
        </div>
      </div>

      {/* Payment Method (One method per order: Cash or QRIS) */}
      <div className="mt-3 lg:mt-2.5">
        <p className="font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-abeto/70 mb-1.5 lg:mb-1">
          Metode Pembayaran (1 Metode per Pesanan)
        </p>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              setPaymentMethod('cash');
              setFormError(null);
            }}
            className={`rounded-xl border py-2.5 lg:py-2 px-3 text-xs font-bold cursor-pointer transition-colors ${
              paymentMethod === 'cash'
                ? 'bg-abeto text-white border-abeto/25'
                : 'bg-white text-abeto border-abeto/40 hover:border-abeto/25'
            }`}
          >
            Tunai / Cash
          </button>
          <button
            type="button"
            onClick={() => {
              setPaymentMethod('qris');
              setFormError(null);
            }}
            className={`rounded-xl border py-2.5 lg:py-2 px-3 text-xs font-bold cursor-pointer transition-colors ${
              paymentMethod === 'qris'
                ? 'bg-abeto text-white border-abeto/25'
                : 'bg-white text-abeto border-abeto/40 hover:border-abeto/25'
            }`}
          >
            QRIS
          </button>
        </div>

        {paymentMethod === 'cash' ? (
          <div className="mt-2.5 space-y-2 lg:mt-2 lg:space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="cash-received"
                className="font-mono-tabular text-[11px] font-semibold text-abeto whitespace-nowrap"
              >
                Uang Diterima:
              </label>
              <input
                id="cash-received"
                type="number"
                min={0}
                step={500}
                value={cashReceivedInput}
                onChange={(e) => setCashReceivedInput(e.target.value)}
                placeholder="0"
                className="w-36 rounded-lg border border-abeto/25 bg-white px-3 py-1.5 text-right font-mono-tabular text-sm font-bold text-abeto focus:outline-none"
              />
            </div>

            <div className="flex flex-wrap gap-1.5">
              {cartTotal > 0 && (
                <button
                  type="button"
                  onClick={() => setCashReceivedInput(String(cartTotal))}
                  className="rounded-lg border border-abeto/25 bg-white px-2.5 py-1 text-[11px] font-mono-tabular font-semibold hover:bg-zinc-100 cursor-pointer"
                >
                  Pas
                </button>
              )}
              {[20000, 50000, 100000].map((nom) => (
                <button
                  key={nom}
                  type="button"
                  onClick={() => setCashReceivedInput(String(nom))}
                  className={`rounded-lg border px-2.5 py-1 text-[11px] font-mono-tabular font-semibold cursor-pointer ${
                    Number(cashReceivedInput) === nom
                      ? 'bg-abeto text-white border-abeto/25'
                      : 'bg-white text-abeto border-abeto/40 hover:border-abeto/25'
                  }`}
                >
                  {nom / 1000}rb
                </button>
              ))}
            </div>

            <div
              className={`rounded-xl border px-3.5 py-2 lg:py-1.5 flex items-center justify-between font-mono-tabular text-xs font-bold ${
                cartTotal > 0 && !Number.isNaN(parsedCashReceived) && cashChange < 0
                  ? 'border-[#C93B2B] bg-[#FDECEC] text-[#991B1B]'
                  : 'border-abeto/20 bg-crema text-abeto'
              }`}
            >
              <span>KEMBALIAN:</span>
              <span>
                {cartTotal === 0 || Number.isNaN(parsedCashReceived)
                  ? 'Rp 0'
                  : cashChange < 0
                  ? `Kurang ${formatRupiah(Math.abs(cashChange))}`
                  : formatRupiah(cashChange)}
              </span>
            </div>
          </div>
        ) : (
          <div className="mt-2.5 rounded-xl border border-abeto/20 bg-crema/70 p-3 space-y-2">
            <p className="text-xs text-abeto leading-snug">
              Minta pelanggan scan QRIS toko. Tekan{' '}
              <b>Bayar &amp; Cetak Struk</b> setelah notifikasi uang masuk
              muncul di HP / EDC toko.
            </p>
            <div>
              <label
                htmlFor="qris-ref"
                className="block font-mono-tabular text-[10px] font-bold uppercase text-abeto mb-1"
              >
                Referensi Pembayaran (opsional)
              </label>
              <input
                id="qris-ref"
                type="text"
                value={qrisReference}
                onChange={(e) => setQrisReference(e.target.value)}
                placeholder="Misal: nama pengirim / 4 digit terakhir ref"
                className="w-full rounded-lg border border-abeto/25 bg-white px-3 py-1.5 text-xs text-abeto focus:outline-none"
              />
            </div>
          </div>
        )}
      </div>

      {formError && (
        <div
          role="alert"
          className="mt-2.5 rounded-xl border border-[#C93B2B] bg-[#FDECEC] px-3 py-2 text-xs font-semibold text-[#991B1B]"
        >
          {formError}
        </div>
      )}

      {/* Primary & Secondary CTAs */}
      <div className="mt-3 space-y-2 lg:mt-2.5 lg:space-y-1.5">
        <button
          type="submit"
          disabled={submitting}
          className="w-full rounded-full bg-linear-to-b from-[#ff6a50] to-[#c92f1b] py-3 lg:py-2.5 px-4 text-xs sm:text-sm font-bold text-white shadow-md shadow-black/20 hover:brightness-110 transition cursor-pointer disabled:opacity-60 disabled:cursor-wait"
        >
          {submitting
            ? 'Memproses...'
            : editingOrder
            ? 'Simpan Perubahan & Bayar →'
            : 'Bayar & Cetak Struk →'}
        </button>

        <button
          type="button"
          onClick={handleSavePendingOnly}
          disabled={submitting}
          className="w-full rounded-full border border-abeto/25 bg-white py-2.5 lg:py-2 px-4 text-xs font-bold text-abeto hover:bg-zinc-100 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
        >
          {editingOrder
            ? 'Simpan Perubahan (Tetap Belum Bayar)'
            : 'Simpan Belum Bayar (Pending)'}
        </button>
      </div>
    </form>
  );

  return (
    <div className="mx-auto w-full min-w-0 max-w-[1400px] px-3 sm:px-6 pb-24 lg:pb-8">
      {/* Shift Info Banner (Clean operational context without fake API telemetry) */}
      <div className="mb-4 rounded-2xl bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-crema shadow-lg shadow-abeto/20">
        <div className="flex min-w-0 flex-wrap items-center gap-2 font-mono-tabular">
          <span>SHIFT AKTIF: {activeShift.shift_code}</span>
          <span>·</span>
          <span>KASIR: {activeShift.cashier_name.toUpperCase()}</span>
        </div>
        <div className="font-mono-tabular text-[11px] bg-crema text-abeto rounded-full px-3 py-1">
          Modal Awal: {formatRupiah(activeShift.opening_cash)}
        </div>
      </div>

      <div className="mb-4 flex justify-end lg:hidden">
        <button
          type="button"
          onClick={() => {
            resetReservationForm();
            setReservationOpen(true);
          }}
          className="inline-flex items-center gap-2 rounded-full border border-abeto/25 bg-susu px-5 py-2.5 text-xs font-bold text-abeto shadow-sm hover:bg-white cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          Catat Reservasi
        </button>
      </div>

      {toastMsg && (
        <div className="mb-4 rounded-2xl bg-tomate px-4 py-2.5 text-xs font-bold text-white flex items-center justify-between">
          <span className="flex items-center gap-2">
            <Check className="w-4 h-4" />
            {toastMsg}
          </span>
          <button
            type="button"
            onClick={() => setToastMsg(null)}
            className="text-xs underline cursor-pointer"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Main Responsive 2-Column Split: Menu Grid (Left) + Cart Panel (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Menu Catalog Section */}
        <section className="min-w-0 lg:col-span-8 space-y-4">
          {/* Search Bar + Stock Mode Toggle */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-abeto/70 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="menu-search-input"
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama menu atau kode produk (KOP-01)..."
                className="w-full rounded-full border border-abeto/25 bg-susu pl-10 pr-24 py-2.5 text-sm text-abeto placeholder:text-abeto/50 focus:outline-none focus:ring-2 focus:ring-tomate"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white border border-abeto/30 px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold text-abeto hover:bg-zinc-100 cursor-pointer"
                >
                  HAPUS
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setAvailabilityMode((v) => !v)}
              className={`inline-flex items-center justify-center gap-2 rounded-full border border-abeto/25 px-4 py-2.5 text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                availabilityMode
                  ? 'bg-tomate text-white'
                  : 'bg-susu text-abeto hover:bg-white'
              }`}
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>{availabilityMode ? 'Selesai Atur Stok' : 'Atur Tersedia / Habis'}</span>
            </button>
          </div>

          {/* Category Filter Pills */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1">
            {CATEGORIES.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={`whitespace-nowrap shrink-0 rounded-full border border-abeto/25 px-4 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                    active
                      ? 'bg-abeto text-crema'
                      : 'bg-susu text-abeto hover:bg-white'
                  }`}
                >
                  {cat} ({categoryCounts[cat] ?? 0})
                </button>
              );
            })}
          </div>

          {/* Menu Grid */}
          {filteredMenus.length === 0 ? (
            <div className="hiroo-card p-10 text-center">
              <p className="text-sm font-bold text-abeto">Menu tidak ditemukan</p>
              <p className="text-xs text-abeto/70 mt-1">
                Coba kata kunci lain atau pilih kategori Semua.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 min-[340px]:grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-4">
              {filteredMenus.map((menu) => {
                const qty = getCardQty(menu.id);
                const selectedQty = cartItems.find((item) => item.menu_id === menu.id)?.quantity ?? 0;
                const unavailable = !menu.is_available;

                return (
                  <article
                    key={menu.id}
                    className={`hiroo-card min-w-0 p-2 sm:p-3.5 flex flex-col justify-between transition-opacity ${
                      unavailable && !availabilityMode ? 'opacity-70' : ''
                    }`}
                  >
                    <div>
                      <div className="relative rounded-xl lg:rounded-2xl border border-abeto/25 overflow-hidden aspect-[16/10] lg:aspect-[4/3]">
                        <MenuArtwork menu={menu} className="w-full h-full" />

                        <div className="absolute left-2.5 bottom-2.5 rounded-full bg-white/95 border border-abeto/25 px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold text-abeto">
                          {menu.code}
                        </div>

                        {unavailable ? (
                          <div className="absolute right-2.5 top-2.5 rounded-full bg-[#C93B2B] border border-abeto/25 px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white uppercase">
                            Habis
                          </div>
                        ) : menu.badge_text ? (
                          <div className={`absolute right-2.5 top-2.5 rounded-full bg-tomate px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold text-white shadow ${selectedQty > 0 && !availabilityMode ? 'hidden lg:block' : ''}`}>
                            {menu.badge_text}
                          </div>
                        ) : null}
                        {!unavailable && !availabilityMode && selectedQty > 0 && (
                          <div className="absolute right-2 top-2 rounded-full bg-abeto px-2 py-0.5 font-mono-tabular text-[10px] font-bold text-crema shadow lg:hidden">
                            Dipilih ×{selectedQty}
                          </div>
                        )}
                      </div>

                      <div className="mt-2 lg:mt-3">
                        <h3 className="text-xs sm:text-sm font-extrabold text-abeto leading-snug">
                          {menu.name}
                        </h3>
                        <p className="mt-0.5 font-mono-tabular text-sm sm:text-base font-extrabold text-tomate">
                          {formatRupiah(menu.price)}
                        </p>
                        <p className="mt-1 text-[11px] text-abeto/70 truncate">
                          {menu.serving_label}
                        </p>
                      </div>
                    </div>

                    <div className="mt-2 lg:mt-3 pt-1.5 lg:pt-2.5 border-t border-abeto/10">
                      {availabilityMode ? (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await toggleMenuAvailability(menu.id);
                            showToast(res.message);
                          }}
                          className={`w-full rounded-full border border-abeto/25 py-2 px-3 text-xs font-bold cursor-pointer ${
                            menu.is_available
                              ? 'bg-[#EEF6E4] text-[#365911] hover:bg-[#FDECEC] hover:text-[#991B1B]'
                              : 'bg-[#FDECEC] text-[#991B1B] hover:bg-[#EEF6E4] hover:text-[#365911]'
                          }`}
                        >
                          {menu.is_available
                            ? 'Status: Tersedia (Klik jika Habis)'
                            : 'Status: Habis (Klik jika Tersedia)'}
                        </button>
                      ) : (
                        <>
                          <div className="lg:hidden">
                            {selectedQty === 0 ? (
                              <button
                                type="button"
                                disabled={unavailable}
                                onClick={() => addToCart(menu.id, 1)}
                                className="hiroo-btn-dark w-full rounded-full px-3 py-2 text-xs font-bold cursor-pointer disabled:opacity-40"
                              >
                                {unavailable ? 'Habis' : '+ Tambah'}
                              </button>
                            ) : (
                              <div className="flex flex-col items-center gap-1">
                                <div className="inline-flex items-center rounded-full border border-abeto/25 bg-white px-1 py-0.5">
                                  <button
                                    type="button"
                                    onClick={() => updateCartQty(menu.id, -1)}
                                    aria-label={`Kurangi ${menu.name}`}
                                    className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-zinc-100 cursor-pointer"
                                  >
                                    <Minus className="h-3 w-3" />
                                  </button>
                                  <span className="w-6 text-center font-mono-tabular text-xs font-bold">{selectedQty}</span>
                                  <button
                                    type="button"
                                    disabled={unavailable}
                                    onClick={() => updateCartQty(menu.id, 1)}
                                    aria-label={`Tambah ${menu.name}`}
                                    className="flex h-8 w-8 items-center justify-center rounded-full hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                                <span className="font-mono-tabular text-xs font-bold text-abeto">
                                  {formatRupiah(menu.price * selectedQty)}
                                </span>
                              </div>
                            )}
                          </div>
                        <div className="hidden lg:flex items-center gap-2">
                          <div className="inline-flex self-center items-center rounded-full border border-abeto/25 bg-white px-1 py-0.5">
                            <button
                              type="button"
                              disabled={unavailable}
                              onClick={() => setSingleCardQty(menu.id, qty - 1)}
                              aria-label={`Kurangi jumlah ${menu.name}`}
                              className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                            >
                              <Minus className="w-3 h-3" />
                            </button>
                            <span className="w-6 text-center font-mono-tabular text-xs font-bold">
                              {qty}
                            </span>
                            <button
                              type="button"
                              disabled={unavailable}
                              onClick={() => setSingleCardQty(menu.id, qty + 1)}
                              aria-label={`Tambah jumlah ${menu.name}`}
                              className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-zinc-100 disabled:opacity-40 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={unavailable}
                            onClick={() => addToCart(menu.id, qty)}
                            className="flex-1 hiroo-btn-dark rounded-full py-2 px-3 text-xs font-bold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          >
                            {unavailable ? 'Habis' : '+ Tambah'}
                          </button>
                        </div>
                        </>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Desktop / Tablet Landscape Sticky Cart */}
        <aside className="hidden lg:flex lg:flex-col lg:col-span-4 lg:sticky lg:top-[84px] lg:max-h-[calc(100dvh-100px)]">
          <div className="hiroo-card flex min-h-0 flex-1 flex-col overflow-y-auto p-5 lg:p-4">
            {renderCartPanelContent()}
          </div>
        </aside>
      </div>

      {/* Mobile / Portrait Tablet Sticky Floating Cart Trigger (<= 15% mobile height) */}
      <div className="lg:hidden fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] inset-x-3 z-[45]">
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          aria-label={`Buka keranjang, ${totalItemCount} item, ${formatRupiah(cartTotal)}`}
          className="flex w-full min-w-0 items-center gap-2 rounded-full border border-[#f1e6cf]/70 bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] px-2.5 py-2 text-crema shadow-lg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomate"
        >
          <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10">
            <ShoppingCart className="h-5 w-5" aria-hidden="true" />
            <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-tomate px-1 text-[10px] font-extrabold leading-none text-white">{totalItemCount > 99 ? '99+' : totalItemCount}</span>
          </span>
          <span className="min-w-0 flex-1 text-left">
            {editingOrder && (
              <span className="block truncate text-[10px] font-semibold text-crema/80">
                {editingOrder.order_number}
              </span>
            )}
            <span className="block font-mono-tabular text-[13px] min-[380px]:text-sm font-extrabold leading-tight">{formatRupiah(cartTotal)}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-crema px-3 py-2.5 text-xs font-extrabold text-abeto">
            {editingOrder ? 'Ubah' : 'Bayar'} <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        </button>
      </div>

      {/* Mobile / Portrait Tablet Slide-Up Cart Modal */}
      {mobileCartOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/60 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Keranjang Pesanan"
        >
          <div className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto bg-susu border-t-[1.5px] sm:border border-abeto/25 rounded-t-[24px] sm:rounded-[24px] p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="font-mono-tabular text-xs font-bold uppercase text-abeto/70">
                Detail Keranjang & Pembayaran
              </span>
              <button
                type="button"
                onClick={() => setMobileCartOpen(false)}
                aria-label="Tutup keranjang"
                className="p-1.5 rounded-full hover:bg-black/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderCartPanelContent()}
          </div>
        </div>
      )}

      <ReservationFormModal
        open={reservationOpen}
        onClose={() => setReservationOpen(false)}
        onSaved={(r) => {
          setReservationOpen(false);
          showToast(
            `Reservasi ${r.reservation_number} berhasil disimpan. Menunggu Konfirmasi.`
          );
        }}
      />

      {receiptOrder && (
        <ReceiptModal order={receiptOrder} onClose={() => setReceiptOrder(null)} />
      )}
    </div>
  );
};