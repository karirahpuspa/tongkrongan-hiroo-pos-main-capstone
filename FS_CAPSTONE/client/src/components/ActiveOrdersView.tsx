import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Clock, Printer, RefreshCw } from 'lucide-react';
import { usePos } from '../store/posStore';
import { Order, Reservation, ReservationStatus } from '../types/pos';
import { reservationApi } from '../lib/api';
import {
  elapsedMinutesLabel,
  formatRupiah,
  formatTimeWIB,
  serviceLabel,
} from '../utils/format';
import { ReceiptModal } from './ReceiptModal';
import { ReservationBoard } from './ReservationBoard';

const RESERVATION_STATUS_LABEL: Record<ReservationStatus, string> = {
  pending_confirmation: 'Menunggu Konfirmasi',
  confirmed: 'Dikonfirmasi',
  arrived: 'Pelanggan Datang',
  no_show: 'Tidak Hadir',
  cancelled: 'Dibatalkan',
  completed: 'Selesai',
};

const formatReservationDate = (date: string) => {
  const parsedDate = new Date(`${date.slice(0, 10)}T00:00:00`);

  if (Number.isNaN(parsedDate.getTime())) {
    return date;
  }

  return parsedDate.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
};

export const ActiveOrdersView: React.FC = () => {
  const { orders, completeOrder, sanitizeOrderForViewer, activeShift } = usePos();

  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [tab, setTab] = useState<'orders' | 'reservations'>('orders');

  // Reservation state
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [reservationLoading, setReservationLoading] = useState(false);
  const [reservationError, setReservationError] = useState<string | null>(null);
  const [reservationReloadKey, setReservationReloadKey] = useState(0);

  // Oldest first so kitchen/server prepares orders in arrival sequence
  const processingOrders = useMemo(
    () =>
      orders
        .filter(
          (o) =>
            o.status === 'processing' &&
            !!activeShift &&
            o.shift_id === activeShift.id
        )
        .sort(
          (a, b) =>
            new Date(a.created_at).getTime() -
            new Date(b.created_at).getTime()
        ),
    [orders, activeShift]
  );

  // Jumlah reservasi yang masih berjalan (untuk label tab).
  const activeReservationCount = reservations.filter((r) =>
    ['pending_confirmation', 'confirmed', 'arrived'].includes(r.status)
  ).length;

  // Load reservations when the reservation tab is opened
  useEffect(() => {
    let cancelled = false;

    const loadReservations = async () => {
      setReservationLoading(true);
      setReservationError(null);

      const result = await reservationApi.list();

      if (cancelled) return;

      if (result.success && result.data) {
        setReservations(result.data);
      } else {
        setReservationError(
          result.message || 'Gagal memuat data reservasi.'
        );
      }

      setReservationLoading(false);
    };

    loadReservations();

    return () => {
      cancelled = true;
    };
  }, [reservationReloadKey]);

  const handleComplete = async (orderId: string) => {
    const res = await completeOrder(orderId);
    setToastMsg(res.message);

    setTimeout(() => {
      setToastMsg((prev) =>
        prev === res.message ? null : prev
      );
    }, 3000);
  };

  const handleReloadReservations = () => {
    setReservationReloadKey((prev) => prev + 1);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-3 sm:px-6 pb-10">
      <div className="mb-5 hiroo-card p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono-tabular text-[11px] uppercase tracking-widest text-abeto/70">
            Antrean Penyajian
          </p>

          <h1 className="text-xl sm:text-2xl font-extrabold text-abeto">
            Pesanan Aktif
          </h1>

          <p className="text-xs text-abeto/70 mt-0.5">
            Sampaikan pesanan ke dapur secara manual, lalu tekan{' '}
            <strong>Selesai / Diserahkan</strong> setelah diantar ke meja atau
            diambil pelanggan.
          </p>
        </div>

        {/* Tab Pesanan dan Reservasi */}
        <div className="flex gap-1.5 rounded-full bg-crema p-1.5" role="tablist">
          {(
            [
              ['orders', `Pesanan (${processingOrders.length})`],
              ['reservations', `Reservasi (${activeReservationCount})`],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={tab === value}
              onClick={() => setTab(value)}
              className={`rounded-full px-4 py-2 text-xs font-bold cursor-pointer ${
                tab === value
                  ? 'bg-abeto text-crema'
                  : 'text-abeto hover:bg-white/60'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {toastMsg && (
        <div className="mb-4 rounded-2xl bg-abeto px-4 py-3 text-xs font-bold text-crema">
          {toastMsg}
        </div>
      )}

      {/* ==================== RESERVASI ==================== */}
      {tab === 'reservations' ? (
        <ReservationBoard onLoaded={setReservations} />
      ) : processingOrders.length === 0 ? (
        /* ==================== PESANAN KOSONG ==================== */
        <div className="hiroo-card p-10 text-center">
          <p className="text-base font-bold text-abeto">
            Tidak ada pesanan yang sedang diproses
          </p>

          <p className="text-xs text-abeto/70 mt-1">
            Pesanan baru yang sudah dibayar akan otomatis muncul di sini agar
            mudah disampaikan ke dapur.
          </p>
        </div>
      ) : (
        /* ==================== DAFTAR PESANAN AKTIF ==================== */
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {processingOrders.map((order) => (
            <article
              key={order.id}
              className="hiroo-card p-5 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-abeto/15">
                  <div>
                    <span className="font-mono-tabular text-xs font-bold text-tomate">
                      {order.order_number}
                    </span>

                    <h2 className="text-lg font-extrabold text-abeto mt-0.5">
                      {order.customer_name}
                    </h2>

                    {order.service_type && (
                      <span className="mt-1.5 inline-block rounded-lg bg-tomate px-3 py-1 text-sm font-extrabold text-white">
                        {serviceLabel(order)}
                      </span>
                    )}
                  </div>

                  <div className="text-right font-mono-tabular text-[11px] text-abeto/70">
                    <div className="inline-flex items-center gap-1 rounded-full bg-crema px-2.5 py-0.5 text-abeto font-bold">
                      <Clock className="w-3 h-3" />
                      <span>{formatTimeWIB(order.created_at)} WIB</span>
                    </div>

                    <p className="mt-1">
                      {elapsedMinutesLabel(order.created_at)}
                    </p>
                  </div>
                </div>

                <ul className="mt-3 space-y-2">
                  {order.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 text-sm bg-white rounded-xl border border-abeto/15 px-3 py-2"
                    >
                      <span className="font-semibold text-abeto">
                        {item.menu_name}
                      </span>

                      <span className="font-mono-tabular font-extrabold text-base text-abeto bg-crema rounded-lg px-2 py-0.5">
                        ×{item.quantity}
                      </span>
                    </li>
                  ))}
                </ul>

                {order.note && (
                  <div className="mt-3 rounded-xl border border-tomate/40 bg-tomate/10 px-3.5 py-2.5 text-xs">
                    <span className="font-bold uppercase tracking-wide text-abeto block text-[10px]">
                      Catatan Pesanan:
                    </span>

                    <span className="font-semibold text-abeto">
                      {order.note}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-abeto/15 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-mono-tabular text-abeto/70">
                  <span>
                    Kasir: {order.cashier_name} ·{' '}
                    {order.payment?.method === 'cash' ? 'Tunai' : 'QRIS'}
                  </span>

                  <strong className="text-abeto">
                    {formatRupiah(order.total)}
                  </strong>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleComplete(order.id)}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-full bg-linear-to-b from-[#ff6a50] to-[#c92f1b] py-2.5 px-4 text-xs font-bold text-white hover:brightness-110 cursor-pointer"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Selesai / Diserahkan</span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setReceiptOrder(sanitizeOrderForViewer(order))
                    }
                    aria-label={`Lihat struk ${order.order_number}`}
                    className="rounded-full border border-abeto/30 bg-white p-2.5 text-abeto hover:bg-zinc-100 cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {receiptOrder && (
        <ReceiptModal
          order={receiptOrder}
          onClose={() => setReceiptOrder(null)}
        />
      )}
    </div>
  );
};