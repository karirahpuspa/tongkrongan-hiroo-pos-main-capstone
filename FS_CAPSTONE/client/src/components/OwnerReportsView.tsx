import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  FileSpreadsheet,
  Lock,
  Printer,
  X,
} from 'lucide-react';
import { usePos } from '../store/posStore';
import { reservationApi } from '../lib/api';
import { Order, Shift } from '../types/pos';
import {
  formatDateID,
  formatRupiah,
  formatTimeWIB,
  getTodayDateStr,
  getYesterdayDateStr,
} from '../utils/format';
import { ReceiptModal } from './ReceiptModal';
import { DsAnalyticsView } from './DsAnalyticsView';
import {
  ReservationTransactionsPanel,
  summarizeReservationTx,
  txKindLabel,
  txDate,
  txTimeIso,
  useReservationTransactions,
} from './ReservationTransactionsPanel';

export const OwnerReportsView: React.FC = () => {
  const { currentUser, orders, shifts, closeShift, getShiftCashSummary } =
    usePos();

  const [startDate, setStartDate] = useState<string>(getTodayDateStr);
  const [endDate, setEndDate] = useState<string>(getTodayDateStr);
  const [receiptOrder, setReceiptOrder] = useState<Order | null>(null);

  // Filter lengkap tetap dalam alur halaman; versi ringkas dirender di TopNav.
  const filterRef = useRef<HTMLDivElement>(null);
  const [isFilterSticky, setIsFilterSticky] = useState(false);
  const [navFilterSlot, setNavFilterSlot] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const slot = document.getElementById('hiroo-report-filter-slot');
    setNavFilterSlot(slot);
    if (!slot) return;
    const updateSticky = () => {
      const filter = filterRef.current;
      if (!filter) return;
      // Ambang tetap agar perubahan tinggi navbar tidak membuat filter berkedip.
      setIsFilterSticky(filter.getBoundingClientRect().bottom <= 64);
    };
    window.addEventListener('scroll', updateSticky, { passive: true, capture: true });
    window.addEventListener('resize', updateSticky);
    const observer = new ResizeObserver(updateSticky);
    if (filterRef.current) observer.observe(filterRef.current);
    updateSticky();
    return () => {
      observer.disconnect();
      window.removeEventListener('scroll', updateSticky, true);
      window.removeEventListener('resize', updateSticky);
    };
  }, []);

  const filterButtonClass = (selected: boolean, compact = false) =>
    `rounded-full border whitespace-nowrap font-bold cursor-pointer transition-colors ${compact ? 'px-2 py-1 text-[10px]' : 'px-3 py-1.5 text-xs'} ${
      selected
        ? compact ? 'bg-crema text-abeto border-crema' : 'bg-abeto text-crema border-abeto'
        : compact ? 'bg-white/10 text-crema border-white/20 hover:bg-white/20' : 'bg-white text-abeto border-abeto/25'
    }`;

  // Force-close modal for open shift (FR-11)
  const [forceCloseShift, setForceCloseShift] = useState<Shift | null>(null);
  const [forceActualCash, setForceActualCash] = useState<string>('0');
  const [forceNote, setForceNote] = useState<string>('');
  const [forceError, setForceError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  // Kasir yang riwayat transaksinya sedang dibuka
  const [openCashier, setOpenCashier] = useState<string | null>(null);

  // Bagian yang dibuka-tutup
  const [showAllMenus, setShowAllMenus] = useState(false);
  const [showTransactions, setShowTransactions] = useState(false);
  const [showDownload, setShowDownload] = useState(false);

  const today = getTodayDateStr();
  const yesterday = getYesterdayDateStr();

  // Transaksi uang reservasi dari server, mengikuti filter tanggal yang sama
  const resv = useReservationTransactions(
    startDate || undefined,
    endDate || undefined
  );
  const resvSummary = useMemo(
    () => summarizeReservationTx(resv.rows),
    [resv.rows]
  );

  // Semua Tanggal tetap kosong untuk laporan FS, tetapi DS memerlukan rentang.
  const allDates = !startDate && !endDate;
  const [reservationDates, setReservationDates] = useState<string[]>([]);
  const [rangeStatus, setRangeStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [rangeRetry, setRangeRetry] = useState(0);

  useEffect(() => {
    if (!allDates) {
      setRangeStatus('idle');
      return;
    }
    let active = true;
    setRangeStatus('loading');
    reservationApi.list().then((result) => {
      if (!active) return;
      if (!result.success || !result.data) {
        setRangeStatus('error');
        return;
      }
      const dates: string[] = [];
      for (const reservation of result.data) {
        const row = reservation as unknown as Record<string, unknown>;
        const value = row.reservation_date ?? row.booking_date ?? row.date;
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}/.test(value)) {
          setRangeStatus('error');
          return;
        }
        dates.push(value.slice(0, 10));
      }
      setReservationDates(dates);
      setRangeStatus('ready');
    }).catch(() => {
      if (active) setRangeStatus('error');
    });
    return () => { active = false; };
  }, [allDates, rangeRetry]);

  const analyticsPeriod = useMemo(() => {
    if (!allDates) return { start: startDate, end: endDate };
    const dates = [today, ...orders.map((o) => o.business_date),
      ...shifts.map((s) => s.business_date), ...reservationDates];
    for (const row of resv.rows) {
      const value = row.transaction_at;
      if (typeof value !== 'string') continue;
      // Timestamp dengan zona waktu dikonversi ke tanggal bisnis WIB.
      if (/(Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
        const date = new Date(value);
        if (!Number.isNaN(date.getTime())) {
          const parts = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
          }).formatToParts(date);
          const part = (type: string) => parts.find((p) => p.type === type)?.value;
          dates.push(`${part('year')}-${part('month')}-${part('day')}`);
        }
      } else {
        dates.push(value.slice(0, 10));
      }
    }
    const sorted = dates.filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
    return { start: sorted[0] ?? today, end: sorted[sorted.length - 1] ?? today };
  }, [allDates, startDate, endDate, today, orders, shifts, reservationDates, resv.rows]);

  const filteredPaidOrders = useMemo(() => {
    return orders.filter((o) => {
      if (o.payment?.status !== 'paid') return false;
      if (startDate && o.business_date < startDate) return false;
      if (endDate && o.business_date > endDate) return false;
      return true;
    });
  }, [orders, startDate, endDate]);

  const filteredShifts = useMemo(() => {
    return shifts.filter((s) => {
      if (startDate && s.business_date < startDate) return false;
      if (endDate && s.business_date > endDate) return false;
      return true;
    });
  }, [shifts, startDate, endDate]);

  const summary = useMemo(() => {
    const totalRevenue = filteredPaidOrders.reduce((s, o) => s + o.total, 0);
    const cashOrders = filteredPaidOrders.filter(
      (o) => o.payment?.method === 'cash'
    );
    const qrisOrders = filteredPaidOrders.filter(
      (o) => o.payment?.method === 'qris'
    );
    const cashRevenue = cashOrders.reduce((s, o) => s + o.total, 0);
    const qrisRevenue = qrisOrders.reduce((s, o) => s + o.total, 0);

    return {
      totalRevenue,
      totalCount: filteredPaidOrders.length,
      cashRevenue,
      cashCount: cashOrders.length,
      qrisRevenue,
      qrisCount: qrisOrders.length,
    };
  }, [filteredPaidOrders]);

  const topMenus = useMemo(() => {
    const map = new Map<
      string,
      { menu_name: string; qty: number; revenue: number }
    >();
    for (const order of filteredPaidOrders) {
      for (const item of order.items) {
        const cur = map.get(item.menu_id) ?? {
          menu_name: item.menu_name,
          qty: 0,
          revenue: 0,
        };
        cur.qty += item.quantity;
        cur.revenue += item.subtotal;
        map.set(item.menu_id, cur);
      }
    }
    return Array.from(map.values()).sort((a, b) => b.qty - a.qty);
  }, [filteredPaidOrders]);

  const perCashierSummary = useMemo(() => {
    const map = new Map<
      string,
      { cashier_name: string; txCount: number; cashTotal: number; qrisTotal: number; total: number }
    >();
    for (const order of filteredPaidOrders) {
      const cur = map.get(order.cashier_name) ?? {
        cashier_name: order.cashier_name,
        txCount: 0,
        cashTotal: 0,
        qrisTotal: 0,
        total: 0,
      };
      cur.txCount += 1;
      cur.total += order.total;
      if (order.payment?.method === 'cash') cur.cashTotal += order.total;
      if (order.payment?.method === 'qris') cur.qrisTotal += order.total;
      map.set(order.cashier_name, cur);
    }
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [filteredPaidOrders]);

  // Mengikuti filter tanggal, terbaru di atas
  const cashierOrders = filteredPaidOrders
    .filter((o) => o.cashier_name === openCashier)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  if (currentUser?.role !== 'owner') {
    return (
      <div className="mx-auto max-w-xl px-4 py-10">
        <div className="hiroo-card p-6 text-center">
          <h2 className="text-lg font-extrabold text-[#991B1B]">Akses Ditolak</h2>
          <p className="text-xs text-abeto/70 mt-1">
            Kasir tidak memiliki akses ke Laporan Keuangan.
          </p>
        </div>
      </div>
    );
  }

  const handleExportCSV = () => {
    const header = [
      'Tanggal Bisnis',
      'No. Pesanan',
      'Jam',
      'Kasir',
      'Pelanggan',
      'Item',
      'Catatan',
      'Total',
      'Metode Bayar',
      'No. Rekening QRIS',
      'Nama Pemilik QRIS',
      'Status',
    ];
    const rows = filteredPaidOrders.map((o) => [
      o.business_date,
      o.order_number,
      formatTimeWIB(o.created_at),
      o.cashier_name,
      o.customer_name,
      o.items.map((i) => `${i.quantity}x ${i.menu_name}`).join('; '),
      o.note || '-',
      String(o.total),
      o.payment?.method === 'cash' ? 'Tunai' : 'QRIS',
      o.payment?.qris_account_number ?? '-',
      o.payment?.qris_account_name ?? '-',
      o.status,
    ]);
    // Transaksi reservasi (refund bernilai negatif)
    for (const r of resv.rows) {
      rows.push([
        txDate(r.transaction_at),
        r.reservation_number,
        formatTimeWIB(txTimeIso(r.transaction_at)),
        r.processed_by_name,
        r.customer_name,
        `Reservasi - ${txKindLabel(r)}`,
        r.note || '-',
        String(r.transaction_type === 'refund' ? -r.amount : r.amount),
        r.method === 'cash' ? 'Tunai' : 'QRIS',
        r.qris_account_number ?? '-',
        r.qris_account_name ?? '-',
        r.transaction_type === 'refund' ? 'refund' : 'paid',
      ]);
    }

    const csvContent =
      '\uFEFF' +
      [header, ...rows]
        .map((r) =>
          r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(',')
        )
        .join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-tongkrongan-hiroo-${startDate || 'semua'}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportExcel = () => {
    const tableRows = filteredPaidOrders
      .map(
        (o) => `
      <tr>
        <td>${o.business_date}</td>
        <td>${o.order_number}</td>
        <td>${formatTimeWIB(o.created_at)}</td>
        <td>${o.cashier_name}</td>
        <td>${o.customer_name}</td>
        <td>${o.items.map((i) => `${i.quantity}x ${i.menu_name}`).join(', ')}</td>
        <td>${o.note || '-'}</td>
        <td>${o.total}</td>
        <td>${o.payment?.method === 'cash' ? 'Tunai' : 'QRIS'}</td>
        <td>${o.payment?.qris_account_number ?? '-'}</td>
        <td>${o.payment?.qris_account_name ?? '-'}</td>
        <td>${o.status}</td>
      </tr>`
      )
      .join('');

    const resvRows = resv.rows
      .map(
        (r) => `
      <tr>
        <td>${txDate(r.transaction_at)}</td>
        <td>${r.reservation_number}</td>
        <td>${formatTimeWIB(txTimeIso(r.transaction_at))}</td>
        <td>${r.processed_by_name}</td>
        <td>${r.customer_name}</td>
        <td>Reservasi - ${txKindLabel(r)}</td>
        <td>${r.note || '-'}</td>
        <td>${r.transaction_type === 'refund' ? -r.amount : r.amount}</td>
        <td>${r.method === 'cash' ? 'Tunai' : 'QRIS'}</td>
        <td>${r.qris_account_number ?? '-'}</td>
        <td>${r.qris_account_name ?? '-'}</td>
        <td>${r.transaction_type === 'refund' ? 'refund' : 'paid'}</td>
      </tr>`
      )
      .join('');

    const html = `
      <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel">
      <head><meta charset="utf-8" /></head>
      <body>
        <h3>Laporan Keuangan Tongkrongan Hiroo</h3>
        <table border="1">
          <thead>
            <tr>
              <th>Tanggal Bisnis</th><th>No. Pesanan</th><th>Jam</th><th>Kasir</th>
              <th>Pelanggan</th><th>Item</th><th>Catatan</th><th>Total</th>
              <th>Metode</th><th>No. Rek QRIS</th><th>Pemilik QRIS</th><th>Status</th>
            </tr>
          </thead>
          <tbody>${tableRows}${resvRows}</tbody>
        </table>
      </body>
      </html>`;

    const blob = new Blob([html], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-tongkrongan-hiroo-${startDate || 'semua'}.xls`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Cek uang kasir untuk tanggal yang dipilih
  const closedShifts = filteredShifts.filter((s) => s.status === 'closed');
  const problemShifts = closedShifts.filter((s) => (s.difference ?? 0) !== 0);
  const openShifts = shifts.filter((s) => s.status === 'open');

  const handleForceCloseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!forceCloseShift) return;
    setForceError(null);
    const res = await closeShift({
      shiftId: forceCloseShift.id,
      actualCash: Number(forceActualCash),
      note: forceNote,
    });
    if (!res.success) {
      setForceError(res.message);
      return;
    }
    setForceCloseShift(null);
    setToastMsg(res.message);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-3 sm:px-6 pb-10 space-y-5 print-report-container">
      {/* Header & Actions */}
      <div className="hiroo-card p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="font-mono-tabular text-[11px] uppercase tracking-wider text-abeto/70">
            Laporan Keuangan Owner
          </p>
          <h1 className="font-chancery italic text-3xl sm:text-4xl text-abeto">
            Rekap Penjualan & Rekonsiliasi Shift
          </h1>
          <p className="text-xs text-abeto/70 mt-0.5">
            Pesanan: hanya transaksi lunas (paid). Reservasi: DP/pelunasan dikurangi refund. Pesanan belum bayar & dibatalkan tidak masuk omzet.
          </p>
        </div>

        <div className="no-print relative">
          <button
            type="button"
            onClick={() => setShowDownload((v) => !v)}
            aria-expanded={showDownload}
            className="hiroo-btn-dark rounded-full px-5 py-2.5 text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>Unduh Laporan {showDownload ? '▴' : '▾'}</span>
          </button>
          {showDownload && (
            <div className="absolute right-0 z-20 mt-2 w-48 overflow-hidden rounded-2xl border border-abeto/20 bg-white py-1 shadow-xl">
              <button
                type="button"
                onClick={() => {
                  setShowDownload(false);
                  handleExportExcel();
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-bold text-abeto inline-flex items-center gap-2 hover:bg-crema cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span>File Excel</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDownload(false);
                  handleExportCSV();
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-bold text-abeto inline-flex items-center gap-2 hover:bg-crema cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>File CSV</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowDownload(false);
                  setTimeout(() => window.print(), 100);
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-bold text-abeto inline-flex items-center gap-2 hover:bg-crema cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak / Simpan PDF</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Date Range Filter */}
      <div ref={filterRef} className="no-print hiroo-card p-4 flex flex-wrap items-end gap-3">
        <div>
          <label className="block font-mono-tabular text-[10px] font-bold uppercase mb-1 text-abeto/70">
            Dari Tanggal Bisnis
          </label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-xl border border-abeto/25 bg-white px-3 py-1.5 text-xs text-abeto font-mono-tabular"
          />
        </div>
        <div>
          <label className="block font-mono-tabular text-[10px] font-bold uppercase mb-1 text-abeto/70">
            Sampai Tanggal Bisnis
          </label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-xl border border-abeto/25 bg-white px-3 py-1.5 text-xs text-abeto font-mono-tabular"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              setStartDate('');
              setEndDate('');
            }}
            aria-pressed={!startDate && !endDate}
            className={filterButtonClass(!startDate && !endDate)}
          >
            Semua Tanggal
          </button>
          <button
            type="button"
            onClick={() => {
              setStartDate(today);
              setEndDate(today);
            }}
            aria-pressed={startDate === today && endDate === today}
            className={filterButtonClass(startDate === today && endDate === today)}
          >
            Hari Ini
          </button>
          <button
            type="button"
            onClick={() => {
              setStartDate(yesterday);
              setEndDate(yesterday);
            }}
            aria-pressed={startDate === yesterday && endDate === yesterday}
            className={filterButtonClass(startDate === yesterday && endDate === yesterday)}
          >
            Kemarin
          </button>
        </div>
      </div>
      {isFilterSticky && navFilterSlot && createPortal(
        <div role="group" aria-label="Filter periode laporan" className="inline-flex items-center gap-1 rounded-full bg-abeto p-1 shadow-sm">
          <button
            type="button"
            onClick={() => {
              setStartDate('');
              setEndDate('');
            }}
            aria-pressed={!startDate && !endDate}
            className={filterButtonClass(!startDate && !endDate, true)}
          >
            Semua Tanggal
          </button>
          <button
            type="button"
            onClick={() => {
              setStartDate(today);
              setEndDate(today);
            }}
            aria-pressed={startDate === today && endDate === today}
            className={filterButtonClass(startDate === today && endDate === today, true)}
          >
            Hari Ini
          </button>
          <button
            type="button"
            onClick={() => {
              setStartDate(yesterday);
              setEndDate(yesterday);
            }}
            aria-pressed={startDate === yesterday && endDate === yesterday}
            className={filterButtonClass(startDate === yesterday && endDate === yesterday, true)}
          >
            Kemarin
          </button>
        </div>,
        navFilterSlot
      )}

      {toastMsg && (
        <div className="rounded-2xl bg-tomate text-white px-4 py-2.5 text-xs font-bold">
          {toastMsg}
        </div>
      )}

      {/* Data Science Analytics Dashboard */}
      {allDates && (rangeStatus === 'error' || resv.error) ? (
        <div className="hiroo-card p-5 text-sm text-abeto">
          <p className="font-bold">Periode analitik belum dapat ditentukan</p>
          <p className="mt-1 text-xs">Data tanggal reservasi atau pembayarannya belum tersedia. Coba muat ulang agar laporan tidak menampilkan periode yang tidak lengkap.</p>
          <button type="button" className="mt-3 rounded-full bg-abeto px-4 py-2 text-xs font-bold text-crema"
            onClick={() => { setRangeRetry((v) => v + 1); void resv.reload(); }}>
            Coba Lagi
          </button>
        </div>
      ) : allDates && (rangeStatus !== 'ready' || resv.loading) ? (
        <div role="status" className="hiroo-card p-5 text-xs text-abeto/70">
          Menyiapkan periode seluruh transaksi...
        </div>
      ) : (
        <DsAnalyticsView
          startDate={analyticsPeriod.start}
          endDate={analyticsPeriod.end}
        />
      )}

      {/* 4 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-[22px] bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] p-4 text-crema shadow-lg shadow-abeto/20 print:bg-none print:text-abeto print:shadow-none">
          <p className="font-mono-tabular text-[11px] uppercase text-crema/80 print:text-abeto">
            Total Pemasukan (Paid)
          </p>
          <p className="mt-1.5 text-xl sm:text-2xl font-extrabold font-mono-tabular">
            {formatRupiah(summary.totalRevenue)}
          </p>
        </div>
        <div className="hiroo-card p-4">
          <p className="font-mono-tabular text-[11px] uppercase text-abeto/70">
            Jumlah Transaksi
          </p>
          <p className="mt-1.5 text-xl sm:text-2xl font-extrabold font-mono-tabular">
            {summary.totalCount}
          </p>
        </div>
        <div className="hiroo-card p-4">
          <p className="font-mono-tabular text-[11px] uppercase text-abeto/70">
            Tunai ({summary.cashCount} trx)
          </p>
          <p className="mt-1.5 text-xl sm:text-2xl font-extrabold font-mono-tabular">
            {formatRupiah(summary.cashRevenue)}
          </p>
        </div>
        <div className="hiroo-card p-4">
          <p className="font-mono-tabular text-[11px] uppercase text-abeto/70">
            QRIS ({summary.qrisCount} trx)
          </p>
          <p className="mt-1.5 text-xl sm:text-2xl font-extrabold font-mono-tabular">
            {formatRupiah(summary.qrisRevenue)}
          </p>
        </div>
      </div>

      {/* Pemasukan gabungan: pesanan kasir + reservasi (DP/pelunasan - refund) */}
      <div className="hiroo-card p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
        <div>
          <p className="font-mono-tabular text-[11px] uppercase text-abeto/70">
            Pesanan Kasir
          </p>
          <p className="mt-1 text-lg font-extrabold font-mono-tabular">
            {formatRupiah(summary.totalRevenue)}
          </p>
        </div>
        <div>
          <p className="font-mono-tabular text-[11px] uppercase text-abeto/70">
            + Reservasi (bersih)
          </p>
          <p className="mt-1 text-lg font-extrabold font-mono-tabular">
            {formatRupiah(resvSummary.net)}
          </p>
          <p className="text-[10px] font-mono-tabular text-abeto/70">
            Masuk {formatRupiah(resvSummary.paymentTotal)} − Refund{' '}
            {formatRupiah(resvSummary.refundTotal)}
          </p>
        </div>
        <div className="rounded-2xl bg-abeto text-crema px-4 py-3 print:bg-none print:text-abeto print:border print:border-abeto">
          <p className="font-mono-tabular text-[11px] uppercase text-crema/80 print:text-abeto">
            Total Pemasukan Gabungan
          </p>
          <p className="mt-1 text-xl font-extrabold font-mono-tabular">
            {formatRupiah(summary.totalRevenue + resvSummary.net)}
          </p>
          <p className="text-[10px] font-mono-tabular text-crema/75 print:text-abeto">
            Tunai {formatRupiah(summary.cashRevenue + resvSummary.cashNet)} · QRIS{' '}
            {formatRupiah(summary.qrisRevenue + resvSummary.qrisNet)}
          </p>
        </div>
      </div>

      {/* Cek uang kasir: hijau = cocok, merah = perlu dicek */}
      <div
        role="status"
        className={`rounded-2xl border-[1.5px] px-4 py-3 flex flex-wrap items-center justify-between gap-3 ${
          problemShifts.length > 0
            ? 'border-[#C93B2B] bg-[#FDECEC] text-[#991B1B]'
            : closedShifts.length > 0
            ? 'border-[#5F9227] bg-[#EEF6E4] text-[#365911]'
            : 'border-abeto/20 bg-susu text-abeto'
        }`}
      >
        <div>
          <p className="text-sm font-extrabold">
            {problemShifts.length > 0
              ? `⚠ Perlu dicek: uang kasir tidak cocok di ${problemShifts.length} shift`
              : closedShifts.length > 0
              ? `✓ Cocok: uang kasir sesuai di ${closedShifts.length} shift yang sudah ditutup`
              : 'Belum ada shift yang ditutup pada tanggal ini'}
          </p>
          {problemShifts.map((s) => (
            <p key={s.id} className="mt-0.5 text-xs">
              {s.shift_code} · {s.cashier_name}:{' '}
              <strong>
                {(s.difference ?? 0) < 0 ? 'Kurang' : 'Lebih'}{' '}
                {formatRupiah(Math.abs(s.difference ?? 0))}
              </strong>
              {s.note ? ` — ${s.note}` : ''}
            </p>
          ))}
          {openShifts.map((s) => (
            <p key={s.id} className="mt-0.5 text-xs">
              Shift {s.shift_code} ({s.cashier_name}, {formatDateID(s.business_date)}) masih
              berjalan, uangnya belum dicek.
            </p>
          ))}
        </div>
        {filteredShifts.length > 0 && (
          <a href="#cek-uang-kasir" className="no-print text-xs font-bold underline underline-offset-4">
            Lihat rincian
          </a>
        )}
      </div>

      {/* Top Selling Menus & Per-Cashier Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="hiroo-card p-5">
          <h2 className="font-chancery italic text-2xl text-abeto mb-3">Menu Terlaris</h2>
          {topMenus.length === 0 ? (
            <p className="text-xs text-abeto/70">Belum ada penjualan pada rentang tanggal ini.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left font-mono-tabular">
                <thead>
                  <tr className="border-b border-abeto/20 text-abeto/70">
                    <th className="py-2 pr-3">Menu</th>
                    <th className="py-2 pr-3 text-right">Terjual</th>
                    <th className="py-2 text-right">Pendapatan</th>
                  </tr>
                </thead>
                <tbody>
                  {topMenus.map((m, index) => (
                    <tr
                      key={m.menu_name}
                      className={`border-b border-abeto/10 ${
                        !showAllMenus && index >= 5 ? 'hidden print:table-row' : ''
                      }`}
                    >
                      <td className="py-2 pr-3 font-sans font-bold">{m.menu_name}</td>
                      <td className="py-2 pr-3 text-right">{m.qty} porsi</td>
                      <td className="py-2 text-right font-bold">
                        {formatRupiah(m.revenue)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {topMenus.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllMenus((v) => !v)}
                  className="no-print mt-3 text-xs font-bold text-abeto underline underline-offset-4 cursor-pointer hover:text-tomate"
                >
                  {showAllMenus ? 'Tampilkan 5 teratas' : `Lihat semua (${topMenus.length} menu)`}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="hiroo-card p-5">
          <h2 className="font-chancery italic text-2xl text-abeto mb-3">Rekap Per Kasir</h2>
          {perCashierSummary.length === 0 ? (
            <p className="text-xs text-abeto/70">Belum ada transaksi per kasir.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left font-mono-tabular">
                <thead>
                  <tr className="border-b border-abeto/20 text-abeto/70">
                    <th className="py-2 pr-3">Kasir</th>
                    <th className="py-2 pr-3 text-right">Trx</th>
                    <th className="py-2 pr-3 text-right">Tunai</th>
                    <th className="py-2 pr-3 text-right">QRIS</th>
                    <th className="py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {perCashierSummary.map((c) => (
                    <tr
                      key={c.cashier_name}
                      onClick={() => setOpenCashier(c.cashier_name)}
                      className="border-b border-abeto/10 cursor-pointer hover:bg-crema/70"
                    >
                      <td className="py-2 pr-3 font-sans font-bold">
                        <button
                          type="button"
                          aria-label={`Lihat transaksi ${c.cashier_name}`}
                          className="font-bold text-abeto underline underline-offset-4 cursor-pointer hover:text-tomate"
                        >
                          {c.cashier_name}
                        </button>
                      </td>
                      <td className="py-2 pr-3 text-right">{c.txCount}</td>
                      <td className="py-2 pr-3 text-right">{formatRupiah(c.cashTotal)}</td>
                      <td className="py-2 pr-3 text-right">{formatRupiah(c.qrisTotal)}</td>
                      <td className="py-2 text-right font-bold">{formatRupiah(c.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Shift & Cash Variance Table */}
      <div id="cek-uang-kasir" className="hiroo-card p-5 scroll-mt-4">
        <h2 className="font-chancery italic text-2xl text-abeto mb-3">Selisih Kas Per Shift</h2>
        {filteredShifts.length === 0 ? (
          <p className="text-xs text-abeto/70">Tidak ada data shift pada filter ini.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left font-mono-tabular">
              <thead>
                <tr className="border-b border-abeto/20 text-abeto/70">
                  <th className="py-2 pr-3">Shift</th>
                  <th className="py-2 pr-3">Tanggal</th>
                  <th className="py-2 pr-3">Kasir</th>
                  <th className="py-2 pr-3 text-right">Modal Awal</th>
                  <th className="py-2 pr-3 text-right">Kas Seharusnya</th>
                  <th className="py-2 pr-3 text-right">Uang Fisik</th>
                  <th className="py-2 pr-3 text-right">Selisih</th>
                  <th className="py-2 text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {filteredShifts.map((s) => {
                  const live = getShiftCashSummary(s.id);
                  const expected = s.expected_cash ?? live.expectedCash;
                  return (
                    <tr key={s.id} className="border-b border-abeto/10">
                      <td className="py-2.5 pr-3 font-bold">{s.shift_code}</td>
                      <td className="py-2.5 pr-3">{formatDateID(s.business_date)}</td>
                      <td className="py-2.5 pr-3 font-sans">{s.cashier_name}</td>
                      <td className="py-2.5 pr-3 text-right">
                        {formatRupiah(s.opening_cash)}
                      </td>
                      <td className="py-2.5 pr-3 text-right">
                        {formatRupiah(expected)}
                      </td>
                      <td className="py-2.5 pr-3 text-right">
                        {s.actual_cash !== null ? formatRupiah(s.actual_cash) : '-'}
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-bold whitespace-nowrap ${
                          s.difference === null
                            ? 'text-abeto/70'
                            : s.difference === 0
                            ? 'text-[#365911]'
                            : 'text-[#C93B2B]'
                        }`}
                      >
                        {s.difference === null
                          ? 'Belum dicek'
                          : s.difference === 0
                          ? '✓ Cocok'
                          : `⚠ ${s.difference < 0 ? 'Kurang' : 'Lebih'} ${formatRupiah(
                              Math.abs(s.difference)
                            )}`}
                      </td>
                      <td className="py-2.5 text-right">
                        {s.status === 'closed' ? (
                          <span className="rounded-full bg-[#EEF6E4] border border-abeto/20 px-2.5 py-0.5 text-[10px] font-bold">
                            Ditutup
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => {
                              setForceCloseShift(s);
                              setForceActualCash(String(expected));
                              setForceNote('');
                              setForceError(null);
                            }}
                            className="no-print inline-flex items-center gap-1 rounded-full bg-tomate text-white px-2.5 py-0.5 text-[10px] font-bold cursor-pointer"
                          >
                            <Lock className="w-3 h-3" />
                            <span>Tutup Paksa</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Full Transactions List (with QRIS Account Info visible to Owner!) */}
      <div className="hiroo-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-chancery italic text-2xl text-abeto">Daftar Transaksi</h2>
            <p className="text-xs text-abeto/70">
              {filteredPaidOrders.length} transaksi lunas, termasuk rekening QRIS (hanya Owner).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowTransactions((v) => !v)}
            aria-expanded={showTransactions}
            className="no-print rounded-full border border-abeto/25 bg-white px-4 py-2 text-xs font-bold text-abeto hover:bg-crema cursor-pointer"
          >
            {showTransactions ? 'Sembunyikan ▴' : 'Lihat transaksi ▾'}
          </button>
        </div>

        <div className={`mt-3 ${showTransactions ? '' : 'hidden print:block'}`}>
        {filteredPaidOrders.length === 0 ? (
          <p className="text-xs text-abeto/70">Belum ada transaksi lunas pada rentang ini.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left font-mono-tabular">
              <thead>
                <tr className="border-b border-abeto/20 text-abeto/70">
                  <th className="py-2 pr-3">No. Pesanan</th>
                  <th className="py-2 pr-3">Tanggal & Jam</th>
                  <th className="py-2 pr-3">Kasir</th>
                  <th className="py-2 pr-3">Pelanggan</th>
                  <th className="py-2 pr-3">Metode</th>
                  <th className="py-2 pr-3">Info Rekening QRIS (Owner)</th>
                  <th className="py-2 pr-3 text-right">Total</th>
                  <th className="no-print py-2 text-right">Struk</th>
                </tr>
              </thead>
              <tbody>
                {filteredPaidOrders.map((o) => (
                  <tr key={o.id} className="border-b border-abeto/10">
                    <td className="py-2.5 pr-3 font-bold">{o.order_number}</td>
                    <td className="py-2.5 pr-3">
                      {o.business_date} · {formatTimeWIB(o.created_at)}
                    </td>
                    <td className="py-2.5 pr-3 font-sans">{o.cashier_name}</td>
                    <td className="py-2.5 pr-3 font-sans font-semibold">
                      {o.customer_name}
                    </td>
                    <td className="py-2.5 pr-3 uppercase font-bold">
                      {o.payment?.method === 'cash' ? 'Tunai' : 'QRIS'}
                    </td>
                    <td className="py-2.5 pr-3 font-sans">
                      {o.payment?.method === 'qris' ? (
                        <span>
                          <strong>{o.payment.qris_account_name}</strong> ·{' '}
                          <span className="font-mono-tabular">
                            {o.payment.qris_account_number}
                          </span>
                        </span>
                      ) : (
                        <span className="text-abeto/70">-</span>
                      )}
                    </td>
                    <td className="py-2.5 pr-3 text-right font-bold">
                      {formatRupiah(o.total)}
                    </td>
                    <td className="no-print py-2.5 text-right">
                      <button
                        type="button"
                        onClick={() => setReceiptOrder(o)}
                        className="rounded-full border border-abeto/25 bg-white px-2.5 py-1 text-[10px] font-bold hover:bg-zinc-100 cursor-pointer"
                      >
                        Struk
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </div>
      </div>

      {/* Transaksi uang reservasi */}
      <div className="hiroo-card p-5">
        <ReservationTransactionsPanel
          rows={resv.rows}
          loading={resv.loading}
          error={resv.error}
          onReload={() => void resv.reload()}
          showQrisInfo
          title="Transaksi Reservasi"
          subtitle="DP, pelunasan, bayar penuh, dan refund pada rentang tanggal di atas. Refund mengurangi pemasukan."
        />
      </div>

      {/* Riwayat transaksi per kasir */}
      {openCashier && (
        <div
          className="no-print fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Riwayat transaksi ${openCashier}`}
          onClick={() => setOpenCashier(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] flex flex-col hiroo-card p-5"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-abeto/15">
              <div>
                <h3 className="font-chancery italic text-2xl text-abeto">{openCashier}</h3>
                <p className="font-mono-tabular text-xs text-abeto/70">
                  {cashierOrders.length} transaksi lunas ·{' '}
                  {formatRupiah(cashierOrders.reduce((acc, o) => acc + o.total, 0))}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpenCashier(null)}
                aria-label="Tutup"
                className="p-1 rounded-full hover:bg-black/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ul className="mt-3 overflow-y-auto space-y-2 pr-1">
              {cashierOrders.map((o) => (
                <li
                  key={o.id}
                  className="rounded-xl border border-abeto/15 bg-white px-3 py-2.5 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-mono-tabular font-bold text-abeto">
                      {o.order_number}
                      <span className="font-normal text-abeto/70">
                        {' '}· {formatDateID(o.business_date)} · {formatTimeWIB(o.created_at)} WIB
                      </span>
                    </p>
                    <p className="mt-0.5 font-bold text-abeto">{o.customer_name}</p>
                    <p className="text-abeto/70">
                      {o.items.map((i) => `${i.quantity}x ${i.menu_name}`).join(', ')}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-mono-tabular font-extrabold text-abeto">
                      {formatRupiah(o.total)}
                    </p>
                    <p className="font-mono-tabular text-[10px] uppercase text-abeto/70">
                      {o.payment?.method === 'cash' ? 'Tunai' : 'QRIS'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setReceiptOrder(o)}
                      className="mt-1 rounded-full border border-abeto/25 bg-susu px-2.5 py-1 text-[10px] font-bold hover:bg-crema cursor-pointer"
                    >
                      Struk
                    </button>
                  </div>
                </li>
              ))}
              {cashierOrders.length === 0 && (
                <li className="text-xs text-abeto/70">Tidak ada transaksi pada rentang ini.</li>
              )}
            </ul>
          </div>
        </div>
      )}

      {/* Owner Force-Close Shift Modal */}
      {forceCloseShift && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleForceCloseSubmit}
            className="w-full max-w-md hiroo-card p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-extrabold text-[#991B1B]">
                Tutup Paksa Shift {forceCloseShift.shift_code}
              </h3>
              <button
                type="button"
                onClick={() => setForceCloseShift(null)}
                className="p-1 rounded-full hover:bg-black/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-abeto/70">
              Kasir <strong>{forceCloseShift.cashier_name}</strong> belum menutup shift ini.
              Owner dapat menutup paksa dengan mencatat uang fisik & alasan.
            </p>
            <div>
              <label className="block text-xs font-bold mb-1">Uang Fisik (Rp)</label>
              <input
                type="number"
                min={0}
                value={forceActualCash}
                onChange={(e) => setForceActualCash(e.target.value)}
                className="w-full rounded-xl border border-abeto/25 bg-white px-3 py-2 font-mono-tabular text-sm font-bold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold mb-1">
                Catatan Tutup Paksa *Wajib
              </label>
              <textarea
                rows={2}
                value={forceNote}
                onChange={(e) => setForceNote(e.target.value)}
                placeholder="Misal: Kasir lupa menutup shift malam, dicek oleh Owner."
                className="w-full rounded-xl border border-abeto/25 bg-white px-3 py-2 text-xs"
              />
            </div>
            {forceError && (
              <p className="text-xs font-semibold text-[#C93B2B]">{forceError}</p>
            )}
            <button
              type="submit"
              className="w-full rounded-full bg-linear-to-b from-[#ff6a50] to-[#c92f1b] text-white shadow-md shadow-black/20 hover:brightness-110 py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              Konfirmasi Tutup Paksa Shift
            </button>
          </form>
        </div>
      )}

      {receiptOrder && (
        <ReceiptModal order={receiptOrder} onClose={() => setReceiptOrder(null)} />
      )}
    </div>
  );
};