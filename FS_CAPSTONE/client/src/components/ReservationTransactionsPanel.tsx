import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { reservationApi } from '../lib/api';
import type { ReservationTransactionRow } from '../types/pos';
import { formatRupiah, formatTimeWIB } from '../utils/format';

// ---------------------------------------------------------------------------
// Hook: ambil transaksi uang reservasi dari server.
// Kasir -> otomatis hanya shift yang sedang berjalan (diatur oleh backend).
// Owner  -> semua, bisa difilter tanggal (from/to, format YYYY-MM-DD).
// ---------------------------------------------------------------------------
export function useReservationTransactions(from?: string, to?: string) {
  const [rows, setRows] = useState<ReservationTransactionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const requestId = useRef(0);
  const inFlight = useRef(false);

  const reload = useCallback(async (showLoading = true) => {
    // Jangan mulai refresh latar belakang jika permintaan masih berjalan.
    if (!showLoading && inFlight.current) return;

    const id = ++requestId.current;
    inFlight.current = true;

    // Loading penuh hanya saat muat awal, ganti filter, atau refresh manual.
    if (showLoading) setLoading(true);

    try {
      const res = await reservationApi.transactions({ from, to });
      if (id !== requestId.current) return;

      if (res.success && res.data) {
        setRows(res.data);
        setError(null);
      } else {
        setError(res.message || 'Gagal memuat transaksi reservasi.');
      }
    } catch {
      if (id === requestId.current) {
        setError('Gagal memuat transaksi reservasi.');
      }
    } finally {
      if (id === requestId.current) {
        inFlight.current = false;
        setLoading(false);
      }
    }
  }, [from, to]);

  useEffect(() => {
    void reload();

    // Refresh berkala tanpa mengaktifkan loading yang melepas dashboard.
    const refreshInBackground = () => {
      if (!document.hidden) void reload(false);
    };

    const timer = window.setInterval(refreshInBackground, 20000);
    window.addEventListener('focus', refreshInBackground);

    return () => {
      // Abaikan respons dari filter lama atau komponen yang sudah dilepas.
      requestId.current += 1;
      inFlight.current = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshInBackground);
    };
  }, [reload]);

  return { rows, loading, error, reload };
}

// ---------------------------------------------------------------------------
// Helper agregasi (dipakai juga oleh Laporan Owner)
// ---------------------------------------------------------------------------
export interface ReservationMoneySummary {
  paymentTotal: number;
  refundTotal: number;
  net: number;
  cashNet: number;
  qrisNet: number;
  paymentCount: number;
  refundCount: number;
}

export const summarizeReservationTx = (
  rows: ReservationTransactionRow[]
): ReservationMoneySummary => {
  const s: ReservationMoneySummary = {
    paymentTotal: 0,
    refundTotal: 0,
    net: 0,
    cashNet: 0,
    qrisNet: 0,
    paymentCount: 0,
    refundCount: 0,
  };
  for (const r of rows) {
    const signed = r.transaction_type === 'payment' ? r.amount : -r.amount;
    if (r.transaction_type === 'payment') {
      s.paymentTotal += r.amount;
      s.paymentCount += 1;
    } else {
      s.refundTotal += r.amount;
      s.refundCount += 1;
    }
    s.net += signed;
    if (r.method === 'cash') s.cashNet += signed;
    else s.qrisNet += signed;
  }
  return s;
};

export const txKindLabel = (r: ReservationTransactionRow): string => {
  if (r.transaction_type === 'refund') return 'Refund';
  switch (r.payment_stage) {
    case 'deposit':
      return 'DP';
    case 'settlement':
      return 'Pelunasan';
    case 'full_payment':
      return 'Bayar Penuh';
    default:
      return 'Pembayaran';
  }
};

/** Server mengirim 'YYYY-MM-DD HH:MM:SS' (WIB) -> ISO dengan offset +07:00. */
export const txTimeIso = (value: string): string =>
  /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value)
    ? `${value.replace(' ', 'T')}+07:00`
    : value;

export const txDate = (value: string): string => value.slice(0, 10);

// ---------------------------------------------------------------------------
// Komponen tampilan
// ---------------------------------------------------------------------------
interface PanelProps {
  rows: ReservationTransactionRow[];
  loading: boolean;
  error: string | null;
  onReload: () => void;
  /** Owner boleh melihat referensi QRIS; kasir tidak (sudah null dari server). */
  showQrisInfo?: boolean;
  title?: string;
  subtitle?: string;
}

export const ReservationTransactionsPanel: React.FC<PanelProps> = ({
  rows,
  loading,
  error,
  onReload,
  showQrisInfo = false,
  title = 'Uang Reservasi',
  subtitle,
}) => {
  const [filter, setFilter] = useState<'all' | 'cash' | 'qris' | 'refund'>('all');
  const [search, setSearch] = useState('');

  const summary = useMemo(() => summarizeReservationTx(rows), [rows]);

  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const matchTab =
        filter === 'all'
          ? true
          : filter === 'refund'
          ? r.transaction_type === 'refund'
          : r.method === filter;
      const matchSearch =
        !q ||
        r.reservation_number.toLowerCase().includes(q) ||
        r.customer_name.toLowerCase().includes(q);
      return matchTab && matchSearch;
    });
  }, [rows, filter, search]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-chancery italic text-2xl text-abeto">{title}</h2>
          {subtitle && <p className="text-xs text-abeto/70">{subtitle}</p>}
        </div>
        <button
          type="button"
          onClick={onReload}
          disabled={loading}
          className="no-print inline-flex items-center gap-1.5 rounded-full border border-abeto/25 bg-white px-3.5 py-1.5 text-xs font-bold text-abeto hover:bg-crema cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Segarkan</span>
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-[22px] bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] p-4 text-crema shadow-lg shadow-abeto/20 print:bg-none print:text-abeto print:shadow-none">
          <p className="font-mono-tabular text-[11px] uppercase text-crema/80 print:text-abeto">
            Bersih Reservasi
          </p>
          <p className="mt-1.5 text-xl sm:text-2xl font-extrabold font-mono-tabular">
            {formatRupiah(summary.net)}
          </p>
          <p className="mt-0.5 text-[10px] font-mono-tabular text-crema/75 print:text-abeto">
            Masuk {formatRupiah(summary.paymentTotal)} − Refund{' '}
            {formatRupiah(summary.refundTotal)}
          </p>
        </div>
        <div className="hiroo-card p-4">
          <p className="font-mono-tabular text-[11px] uppercase text-abeto/70">
            Tunai (bersih)
          </p>
          <p className="mt-1.5 text-xl sm:text-2xl font-extrabold font-mono-tabular">
            {formatRupiah(summary.cashNet)}
          </p>
        </div>
        <div className="hiroo-card p-4">
          <p className="font-mono-tabular text-[11px] uppercase text-abeto/70">
            QRIS (bersih)
          </p>
          <p className="mt-1.5 text-xl sm:text-2xl font-extrabold font-mono-tabular">
            {formatRupiah(summary.qrisNet)}
          </p>
        </div>
        <div className="hiroo-card p-4">
          <p className="font-mono-tabular text-[11px] uppercase text-abeto/70">
            Transaksi
          </p>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-xl sm:text-2xl font-extrabold font-mono-tabular">
              {summary.paymentCount}
            </span>
            {summary.refundCount > 0 && (
              <span className="text-[11px] font-mono-tabular text-[#C93B2B] font-semibold">
                {summary.refundCount} refund
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="no-print flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari nomor reservasi atau nama pelanggan..."
          className="min-w-[220px] flex-1 rounded-full border border-abeto/25 bg-susu px-4 py-2 text-xs text-abeto focus:outline-none"
        />
        {(
          [
            { id: 'all', label: `Semua (${rows.length})` },
            { id: 'cash', label: 'Tunai' },
            { id: 'qris', label: 'QRIS' },
            { id: 'refund', label: 'Refund' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setFilter(t.id)}
            className={`whitespace-nowrap rounded-full border border-abeto/25 px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
              filter === t.id ? 'bg-abeto text-crema' : 'bg-susu text-abeto hover:bg-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-2xl bg-[#FDECEC] border border-[#C93B2B] px-4 py-2.5 text-xs font-bold text-[#991B1B]">
          {error}
        </div>
      )}

      {visible.length === 0 ? (
        <div className="hiroo-card p-8 text-center text-xs text-abeto/70">
          {loading ? 'Memuat...' : 'Belum ada transaksi reservasi yang sesuai.'}
        </div>
      ) : (
        <div className="hiroo-card p-4 overflow-x-auto">
          <table className="w-full text-xs text-left font-mono-tabular">
            <thead>
              <tr className="border-b border-abeto/20 text-abeto/70">
                <th className="py-2 pr-3">Waktu</th>
                <th className="py-2 pr-3">No. Reservasi</th>
                <th className="py-2 pr-3">Pelanggan</th>
                <th className="py-2 pr-3">Jenis</th>
                <th className="py-2 pr-3">Metode</th>
                {showQrisInfo && <th className="py-2 pr-3">Referensi QRIS</th>}
                <th className="py-2 pr-3">Kasir</th>
                <th className="py-2 text-right">Jumlah</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const refund = r.transaction_type === 'refund';
                return (
                  <tr key={r.id} className="border-b border-abeto/10">
                    <td className="py-2.5 pr-3 whitespace-nowrap">
                      {txDate(r.transaction_at)} · {formatTimeWIB(txTimeIso(r.transaction_at))}
                    </td>
                    <td className="py-2.5 pr-3 font-bold">{r.reservation_number}</td>
                    <td className="py-2.5 pr-3 font-sans font-semibold">{r.customer_name}</td>
                    <td className="py-2.5 pr-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                          refund ? 'bg-[#C93B2B] text-white' : 'bg-crema text-abeto'
                        }`}
                      >
                        {txKindLabel(r)}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 uppercase font-bold">
                      {r.method === 'cash' ? 'Tunai' : 'QRIS'}
                    </td>
                    {showQrisInfo && (
                      <td className="py-2.5 pr-3 font-sans">
                        {r.method === 'qris' && r.qris_account_number ? (
                          r.qris_account_number
                        ) : (
                          <span className="text-abeto/70">-</span>
                        )}
                      </td>
                    )}
                    <td className="py-2.5 pr-3 font-sans">{r.processed_by_name}</td>
                    <td
                      className={`py-2.5 text-right font-extrabold whitespace-nowrap ${
                        refund ? 'text-[#C93B2B]' : 'text-abeto'
                      }`}
                    >
                      {refund ? '−' : ''}
                      {formatRupiah(r.amount)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
