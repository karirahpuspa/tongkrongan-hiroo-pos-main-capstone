import React, { useMemo, useState } from 'react';
import { Lock, Minus, Plus, Printer } from 'lucide-react';
import { usePos } from '../store/posStore';
import { Shift } from '../types/pos';
import { formatDateID, formatRupiah, formatTimeWIB } from '../utils/format';
import {
  txDate,
  txKindLabel,
  txTimeIso,
  useReservationTransactions,
} from './ReservationTransactionsPanel';

const DENOMINATIONS = [100000, 50000, 20000, 10000, 5000, 2000, 1000];

interface CloseShiftViewProps {
  onBackToCashier: () => void;
}

// Ringkasan: uang tunai penjualan + QRIS = pendapatan bersih (modal dipisah, tidak dihitung)
// `drawer` = total uang fisik yang tercatat di server (uang tunai yang dihitung + modal).
const CashBreakdown: React.FC<{
  drawer: number;
  openingCash: number;
  qrisSales: number;
  difference: number;
}> = ({ drawer, openingCash, qrisSales, difference }) => {
  const cashIncome = drawer - openingCash;
  return (
    <div className="space-y-3.5">
      <div className="divide-y divide-abeto/10 overflow-hidden rounded-2xl border border-abeto/15 bg-white">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-sm font-semibold text-abeto">Uang tunai penjualan</span>
          <strong className="font-mono-tabular text-sm text-abeto">
            {formatRupiah(Math.max(0, cashIncome))}
          </strong>
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-sm font-semibold text-abeto">
            QRIS <span className="font-normal text-abeto/60">(otomatis)</span>
          </span>
          <strong className="font-mono-tabular text-sm text-abeto">
            {formatRupiah(qrisSales)}
          </strong>
        </div>
        <div className="flex items-center justify-between gap-3 bg-crema/60 px-4 py-2.5">
          <span className="text-xs text-abeto/70">Modal dikembalikan (bukan pendapatan)</span>
          <span className="font-mono-tabular text-xs text-abeto/70">
            {formatRupiah(Math.min(drawer, openingCash))}
          </span>
        </div>
        {cashIncome < 0 && (
          <div className="flex items-center justify-between gap-3 bg-[#FDECEC] px-4 py-2.5 text-xs font-bold text-[#991B1B]">
            <span>Modal kurang</span>
            <span className="font-mono-tabular">{formatRupiah(-cashIncome)}</span>
          </div>
        )}
      </div>

      <div className="rounded-2xl bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] p-4 text-crema print:bg-none print:border print:border-black print:text-black">
        <p className="text-[11px] font-bold uppercase tracking-wider">Pendapatan Bersih</p>
        <p className="mt-1 text-3xl font-extrabold font-mono-tabular">
          {formatRupiah(Math.max(0, cashIncome) + qrisSales)}
        </p>
        <p className="mt-2 text-[11px] leading-snug opacity-75">
          Tunai + QRIS (pesanan dan reservasi), tidak termasuk modal. Belum dikurangi biaya
          operasional.
        </p>
      </div>

      <div
        className={`rounded-xl border-[1.5px] px-4 py-3 text-xs font-bold leading-snug ${
          difference === 0
            ? 'border-[#5F9227] bg-[#EEF6E4] text-[#365911]'
            : 'border-[#C93B2B] bg-[#FDECEC] text-[#991B1B]'
        }`}
      >
        {difference === 0
          ? '✓ Uang tunai sesuai dengan transaksi'
          : `${difference > 0 ? 'Lebih' : 'Kurang'} ${formatRupiah(
              Math.abs(difference)
            )} dari transaksi (uang tunai seharusnya ${formatRupiah(
              cashIncome - difference
            )})`}
      </div>
    </div>
  );
};

export const CloseShiftView: React.FC<CloseShiftViewProps> = ({
  onBackToCashier,
}) => {
  const { currentUser, activeShift, shifts, getShiftCashSummary, closeShift } =
    usePos();

  // Uang reservasi pada shift ini (hanya untuk rincian; angkanya sudah masuk ringkasan)
  const resv = useReservationTransactions();
  const [showResvDetail, setShowResvDetail] = useState(false);
  // Langkah 1: modal diambil dulu, baru uang tunai penjualan dihitung
  const [modalTaken, setModalTaken] = useState(false);

  // Rincian pecahan hanya alat bantu, tersembunyi sampai dibuka
  const [showCounter, setShowCounter] = useState(false);
  const [counts, setCounts] = useState<Record<number, number>>({
    100000: 0,
    50000: 0,
    20000: 0,
    10000: 0,
    5000: 0,
    2000: 0,
    1000: 0,
  });
  const [manualCashInput, setManualCashInput] = useState<string>('');
  const [shiftNote, setShiftNote] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [closedRecap, setClosedRecap] = useState<Shift | null>(null);

  const denominationTotal = useMemo(
    () => DENOMINATIONS.reduce((acc, d) => acc + d * (counts[d] ?? 0), 0),
    [counts]
  );

  // Yang diisi kasir = uang tunai hasil penjualan (modal sudah dipisah)
  const countedCash = manualCashInput === '' ? 0 : Number(manualCashInput);

  // Mengubah jumlah pecahan otomatis mengisi kotak total
  const updateCount = (denom: number, qty: number) => {
    const next = { ...counts, [denom]: Math.max(0, qty) };
    setCounts(next);
    setManualCashInput(
      String(DENOMINATIONS.reduce((acc, d) => acc + d * (next[d] ?? 0), 0))
    );
    setErrorMsg(null);
  };

  // Mengetik total langsung mengosongkan rincian pecahan agar tidak membingungkan
  const handleTypeTotal = (value: string) => {
    setManualCashInput(value);
    setCounts(Object.fromEntries(DENOMINATIONS.map((d) => [d, 0])));
    setErrorMsg(null);
  };

  const isOwner = currentUser?.role === 'owner';
  const myClosedShifts = useMemo(
    () =>
      shifts
        .filter((s) => s.status === 'closed')
        .filter((s) => isOwner || s.cashier_id === currentUser?.id),
    [shifts, isOwner, currentUser]
  );

  // Riwayat tutup kasir: uang di laci - modal + QRIS = pendapatan bersih
  const shiftHistory = (
    <div className="hiroo-card p-5">
      <h3 className="font-chancery italic text-2xl text-abeto">Riwayat Tutup Kasir</h3>
      <p className="text-xs text-abeto/70 mb-3">
        Tunai = uang di laci dikurangi modal. Pendapatan bersih = tunai + QRIS (pesanan dan reservasi).
      </p>
      {myClosedShifts.length === 0 ? (
        <p className="text-xs text-abeto/70">Belum ada riwayat shift.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left font-mono-tabular">
            <thead>
              <tr className="border-b border-abeto/20 text-abeto/70">
                <th className="py-2 pr-3 whitespace-nowrap">Shift</th>
                <th className="py-2 pr-3 whitespace-nowrap">Kasir</th>
                <th className="py-2 pr-3 whitespace-nowrap">Tanggal</th>
                <th className="py-2 pr-3 whitespace-nowrap text-right">Uang di Laci</th>
                <th className="py-2 pr-3 whitespace-nowrap text-right">− Modal</th>
                <th className="py-2 pr-3 whitespace-nowrap text-right">= Tunai</th>
                <th className="py-2 pr-3 whitespace-nowrap text-right">+ QRIS</th>
                <th className="py-2 pr-3 whitespace-nowrap text-right">Pendapatan Bersih</th>
                <th className="py-2 pr-3 whitespace-nowrap text-right">Selisih</th>
              </tr>
            </thead>
            <tbody>
              {[...myClosedShifts]
                .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at))
                .map((s) => {
                  const drawer = s.actual_cash ?? 0;
                  const cashIncome = drawer - s.opening_cash;
                  const shiftSum = getShiftCashSummary(s.id);
                  const qris = shiftSum.qrisSales + shiftSum.reservationQris;
                  const diff = s.difference ?? 0;
                  return (
                    <tr key={s.id} className="border-b border-abeto/10 whitespace-nowrap">
                      <td className="py-2.5 pr-3 font-bold">{s.shift_code}</td>
                      <td className="py-2.5 pr-3 font-sans">{s.cashier_name}</td>
                      <td className="py-2.5 pr-3">{formatDateID(s.business_date)}</td>
                      <td className="py-2.5 pr-3 text-right">{formatRupiah(drawer)}</td>
                      <td className="py-2.5 pr-3 text-right">
                        {formatRupiah(s.opening_cash)}
                      </td>
                      <td className="py-2.5 pr-3 text-right">
                        {cashIncome < 0 ? (
                          <span className="font-bold text-[#C93B2B]">
                            Modal kurang {formatRupiah(-cashIncome)}
                          </span>
                        ) : (
                          formatRupiah(cashIncome)
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-right">{formatRupiah(qris)}</td>
                      <td className="py-2.5 pr-3 text-right font-extrabold text-abeto">
                        {formatRupiah(Math.max(0, cashIncome) + qris)}
                      </td>
                      <td
                        className={`py-2.5 pr-3 text-right font-bold ${
                          diff === 0 ? 'text-[#365911]' : 'text-[#C93B2B]'
                        }`}
                      >
                        {diff === 0 ? 'Pas' : `${diff > 0 ? '+' : ''}${formatRupiah(diff)}`}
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

  if (closedRecap) {
    const recapSummary = getShiftCashSummary(closedRecap.id);
    const diff = closedRecap.difference ?? 0;

    return (
      <div className="mx-auto max-w-2xl px-4 py-6">
        <div className="hiroo-card p-6 sm:p-8 print-report-container space-y-5">
          <div className="space-y-3 border-b border-abeto/15 pb-5">
            <div className="flex items-center justify-between gap-3">
              <p className="font-mono-tabular text-[11px] uppercase tracking-wider text-abeto/70">
                Rekap Tutup Shift
              </p>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-abeto px-3 py-1 font-mono-tabular text-[11px] font-bold text-crema">
                ✓ Selesai Ditutup
              </span>
            </div>
            <h1 className="break-all font-mono-tabular text-xl sm:text-2xl font-extrabold text-abeto">
              {closedRecap.shift_code}
            </h1>
            <div className="flex flex-wrap gap-2 text-xs">
              <span className="rounded-full border border-abeto/25 bg-white px-3 py-1">
                Kasir: <strong>{closedRecap.cashier_name}</strong>
              </span>
              <span className="rounded-full border border-abeto/25 bg-white px-3 py-1">
                {formatDateID(closedRecap.business_date)}
              </span>
              <span className="rounded-full border border-abeto/25 bg-white px-3 py-1 font-mono-tabular">
                {formatTimeWIB(closedRecap.started_at)} –{' '}
                {closedRecap.ended_at ? formatTimeWIB(closedRecap.ended_at) : '-'} WIB
              </span>
            </div>
          </div>

          <CashBreakdown
            drawer={closedRecap.actual_cash ?? 0}
            openingCash={closedRecap.opening_cash}
            qrisSales={recapSummary.qrisSales + recapSummary.reservationQris}
            difference={diff}
          />

          {closedRecap.note && (
            <div className="rounded-xl border border-abeto/20 bg-white px-4 py-3 text-xs">
              <strong>Catatan: </strong>
              {closedRecap.note}
            </div>
          )}

          <div className="no-print flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="flex-1 hiroo-btn-dark rounded-full py-3 px-4 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Rekap Shift</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setClosedRecap(null);
                onBackToCashier();
              }}
              className="rounded-full border border-abeto/25 bg-white py-3 px-5 text-xs font-bold cursor-pointer"
            >
              Selesai
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!activeShift) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-6 space-y-5">
        <div className="hiroo-card p-6 text-center">
          <h2 className="font-chancery italic text-2xl text-abeto">Belum Ada Shift Aktif</h2>
          <p className="text-xs text-abeto/70 mt-1">
            Buka shift terlebih dahulu di halaman Kasir untuk mencatat transaksi.
          </p>
        </div>

        {shiftHistory}
      </div>
    );
  }

  const summary = getShiftCashSummary(activeShift.id);
  // Total uang fisik yang dikirim ke server = uang tunai dihitung + modal (format data tidak berubah)
  const actualCash = countedCash + summary.openingCash;
  const expectedSalesCash = summary.expectedCash - summary.openingCash;
  const diffPreview = countedCash - expectedSalesCash;
  const hasInput = manualCashInput.trim() !== '';
  const needsReason = hasInput && diffPreview !== 0;
  const isClosingOtherCashier =
    currentUser && activeShift.cashier_id !== currentUser.id;

  // Transaksi reservasi milik shift ini (untuk rincian)
  const shiftStartMs = Date.parse(activeShift.started_at);
  const shiftResvRows = resv.rows.filter(
    (r) =>
      (r.shift_id !== null && String(r.shift_id) === activeShift.id) ||
      (r.shift_id === null && Date.parse(txTimeIso(r.transaction_at)) >= shiftStartMs)
  );

  const handleCloseShift = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!modalTaken) {
      setErrorMsg('Centang dulu bahwa modal awal sudah diambil dari laci.');
      return;
    }
    if (manualCashInput.trim() === '') {
      setErrorMsg('Isi dulu uang tunai hasil penjualan yang dihitung.');
      return;
    }
    if (Number.isNaN(countedCash) || countedCash < 0) {
      setErrorMsg('Nominal uang tunai tidak valid.');
      return;
    }
    if (countedCash !== expectedSalesCash && !shiftNote.trim()) {
      setErrorMsg('Ada selisih kas. Isi alasannya di Catatan Shift.');
      return;
    }
    const res = await closeShift({
      shiftId: activeShift.id,
      actualCash,
      note: shiftNote,
    });
    if (!res.success || !res.data) {
      setErrorMsg(res.message);
      return;
    }
    setClosedRecap(res.data);
  };

  return (
    <div className="mx-auto max-w-[1400px] px-3 sm:px-6 pb-10">
      <form
        onSubmit={handleCloseShift}
        className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start"
      >
        {/* Left: Shift Summary & Physical Cash Counter (Figma Tutup Kasir layout) */}
        <section className="lg:col-span-7 space-y-4">
          <div className="hiroo-card p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="font-mono-tabular text-[11px] uppercase tracking-wider text-abeto/70">
                  Shift Aktif
                </p>
                <h1 className="font-chancery italic text-2xl sm:text-3xl text-abeto">
                  {activeShift.shift_code} · {formatDateID(activeShift.business_date)}
                </h1>
              </div>
              <span className="rounded-full bg-abeto text-crema px-3 py-1 font-mono-tabular text-[11px] font-bold text-white">
                Berjalan
              </span>
            </div>

            <div className="mt-3 flex flex-wrap gap-2 font-mono-tabular text-xs">
              <span className="rounded-full border border-abeto/25 bg-white px-3 py-1">
                Kasir: <strong>{activeShift.cashier_name}</strong>
              </span>
              <span className="rounded-full border border-abeto/25 bg-white px-3 py-1">
                Buka: <strong>{formatTimeWIB(activeShift.started_at)} WIB</strong>
              </span>
              <span className="rounded-full border border-abeto/25 bg-white px-3 py-1">
                Modal Awal: <strong>{formatRupiah(activeShift.opening_cash)}</strong>
              </span>
            </div>
          </div>

          {/* 4 Metric Boxes matching Figma */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="hiroo-card p-3.5">
              <p className="font-mono-tabular text-[10px] uppercase text-abeto/70">
                Transaksi Lunas
              </p>
              <p className="mt-1 text-xl font-extrabold font-mono-tabular">
                {summary.paidOrdersCount}
              </p>
            </div>
            <div className="rounded-[22px] bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] p-3.5 text-crema shadow-lg shadow-abeto/20">
              <p className="font-mono-tabular text-[10px] uppercase text-crema/75">
                Total Penjualan
              </p>
              <p className="mt-1 text-base sm:text-lg font-extrabold font-mono-tabular">
                {formatRupiah(
                  summary.cashSales +
                    summary.qrisSales +
                    summary.reservationCash +
                    summary.reservationQris
                )}
              </p>
              <p className="mt-0.5 text-[10px] font-mono-tabular text-crema/75">
                Pesanan + reservasi
              </p>
            </div>
            <div className="hiroo-card p-3.5">
              <p className="font-mono-tabular text-[10px] uppercase text-abeto/70">
                Tunai
              </p>
              <p className="mt-1 text-base sm:text-lg font-extrabold font-mono-tabular">
                {formatRupiah(summary.cashSales + summary.reservationCash)}
              </p>
              {summary.reservationCash !== 0 && (
                <p className="mt-0.5 text-[10px] font-mono-tabular text-abeto/70">
                  termasuk {formatRupiah(summary.reservationCash)} dari reservasi
                </p>
              )}
            </div>
            <div className="hiroo-card p-3.5">
              <p className="font-mono-tabular text-[10px] uppercase text-abeto/70">
                QRIS
              </p>
              <p className="mt-1 text-base sm:text-lg font-extrabold font-mono-tabular">
                {formatRupiah(summary.qrisSales + summary.reservationQris)}
              </p>
              {summary.reservationQris !== 0 && (
                <p className="mt-0.5 text-[10px] font-mono-tabular text-abeto/70">
                  termasuk {formatRupiah(summary.reservationQris)} dari reservasi
                </p>
              )}
            </div>
          </div>

          {/* Langkah 1: pisahkan modal */}
          <div className="hiroo-card p-5">
            <p className="font-mono-tabular text-[10px] uppercase text-abeto/70">Langkah 1</p>
            <label className="mt-1.5 flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                checked={modalTaken}
                onChange={(e) => {
                  setModalTaken(e.target.checked);
                  setErrorMsg(null);
                }}
                className="mt-1 h-5 w-5 cursor-pointer accent-[#1f3d2f]"
              />
              <span className="text-sm font-bold text-abeto">
                Modal awal {formatRupiah(summary.openingCash)} sudah diambil / dikembalikan
                <span className="block text-xs font-medium text-abeto/70">
                  Pisahkan modal dari laci dulu. Setelah itu hitung sisanya saja.
                </span>
              </span>
            </label>
          </div>

          {/* Langkah 2: hitung uang tunai penjualan (pesanan + reservasi jadi satu) */}
          <div
            className={`hiroo-card p-5 space-y-4 transition-opacity ${
              modalTaken ? '' : 'opacity-60'
            }`}
          >
            <div>
              <p className="font-mono-tabular text-[10px] uppercase text-abeto/70">Langkah 2</p>
              <h2 className="text-lg font-extrabold text-abeto">Hitung Uang Tunai</h2>
            </div>

            <div className="rounded-2xl border border-abeto/20 bg-white px-4 py-3">
              <p className="font-mono-tabular text-[10px] uppercase text-abeto/70">
                Uang tunai yang harus ada
              </p>
              <p className="mt-0.5 text-2xl font-extrabold font-mono-tabular text-abeto">
                {formatRupiah(expectedSalesCash)}
              </p>
              {summary.reservationCash !== 0 && (
                <p className="mt-0.5 text-[11px] font-mono-tabular text-abeto/60">
                  termasuk {formatRupiah(summary.reservationCash)} dari reservasi
                </p>
              )}
            </div>

            <div>
              <label htmlFor="drawer-total" className="block text-xs font-bold mb-1.5">
                Uang Tunai yang Dihitung (Rp)
              </label>
              <input
                id="drawer-total"
                type="number"
                inputMode="numeric"
                min={0}
                step="any"
                disabled={!modalTaken}
                value={manualCashInput}
                onChange={(e) => handleTypeTotal(e.target.value)}
                placeholder={
                  modalTaken ? 'Masukkan total uang tunai...' : 'Centang langkah 1 dulu...'
                }
                className="w-full rounded-2xl border border-abeto/25 bg-white px-4 py-3.5 font-mono-tabular text-2xl font-extrabold text-abeto placeholder:text-sm placeholder:font-medium placeholder:text-abeto/45 focus:outline-none focus:ring-2 focus:ring-tomate disabled:cursor-not-allowed disabled:bg-zinc-100"
              />
              {hasInput ? (
                <p
                  className={`mt-1.5 font-mono-tabular text-xs font-bold ${
                    diffPreview === 0 ? 'text-[#365911]' : 'text-[#C93B2B]'
                  }`}
                >
                  {diffPreview === 0
                    ? '✓ Pas'
                    : `${diffPreview > 0 ? 'Lebih' : 'Kurang'} ${formatRupiah(
                        Math.abs(diffPreview)
                      )}`}
                </p>
              ) : (
                <p className="mt-1.5 text-xs text-abeto/70">
                  Hitung semua uang tunai di laci di luar modal (hasil penjualan pesanan dan
                  reservasi digabung jadi satu tumpukan).
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={!modalTaken}
              onClick={() => setShowCounter((v) => !v)}
              aria-expanded={showCounter}
              className="inline-flex items-center gap-1 text-xs font-bold text-abeto underline underline-offset-4 cursor-pointer hover:text-tomate disabled:cursor-not-allowed disabled:no-underline"
            >
              {showCounter ? 'Sembunyikan hitungan pecahan ▴' : 'Bantu hitung per pecahan ▾'}
            </button>

            {showCounter && modalTaken && (
              <div className="space-y-2.5">
                {DENOMINATIONS.map((denom) => {
                  const qty = counts[denom] ?? 0;
                  return (
                    <div
                      key={denom}
                      className="flex items-center justify-between gap-3 py-1.5 border-b border-abeto/10 font-mono-tabular text-xs sm:text-sm"
                    >
                      <span className="font-bold w-28">{formatRupiah(denom)}</span>
                      <div className="inline-flex items-center rounded-full border border-abeto/25 bg-white px-1.5 py-0.5">
                        <button
                          type="button"
                          onClick={() => updateCount(denom, qty - 1)}
                          aria-label={`Kurangi pecahan ${denom}`}
                          className="w-7 h-7 flex items-center justify-center hover:bg-zinc-100 rounded-full cursor-pointer"
                        >
                          <Minus className="w-3.5 h-3.5" />
                        </button>
                        <input
                          type="number"
                          min={0}
                          value={qty}
                          onChange={(e) =>
                            updateCount(denom, Number(e.target.value) || 0)
                          }
                          className="w-12 text-center font-bold bg-transparent focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => updateCount(denom, qty + 1)}
                          aria-label={`Tambah pecahan ${denom}`}
                          className="w-7 h-7 flex items-center justify-center hover:bg-zinc-100 rounded-full cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <span className="font-bold text-right w-28">
                        {formatRupiah(denom * qty)}
                      </span>
                    </div>
                  );
                })}
                <div className="pt-2 flex items-center justify-between font-mono-tabular text-base font-extrabold">
                  <span>TOTAL PECAHAN</span>
                  <span>{formatRupiah(denominationTotal)}</span>
                </div>
              </div>
            )}
          </div>

          {/* Langkah 3: QRIS otomatis */}
          <div className="hiroo-card p-5">
            <p className="font-mono-tabular text-[10px] uppercase text-abeto/70">
              Langkah 3 · Otomatis, tidak perlu dihitung
            </p>
            <div className="mt-1 flex items-baseline justify-between gap-3">
              <h2 className="text-lg font-extrabold text-abeto">Total QRIS</h2>
              <span className="text-2xl font-extrabold font-mono-tabular text-abeto">
                {formatRupiah(summary.qrisSales + summary.reservationQris)}
              </span>
            </div>
            {summary.reservationQris !== 0 && (
              <p className="mt-0.5 text-[11px] font-mono-tabular text-abeto/60">
                termasuk {formatRupiah(summary.reservationQris)} dari reservasi
              </p>
            )}

            <button
              type="button"
              onClick={() => setShowResvDetail((v) => !v)}
              aria-expanded={showResvDetail}
              className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-abeto underline underline-offset-4 cursor-pointer hover:text-tomate"
            >
              {showResvDetail ? 'Sembunyikan rincian reservasi ▴' : 'Lihat rincian reservasi ▾'}
            </button>

            {showResvDetail &&
              (shiftResvRows.length === 0 ? (
                <p className="mt-2 text-xs text-abeto/70">
                  {resv.loading
                    ? 'Memuat...'
                    : 'Tidak ada transaksi reservasi pada shift ini.'}
                </p>
              ) : (
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full text-xs text-left font-mono-tabular">
                    <thead>
                      <tr className="border-b border-abeto/20 text-abeto/70">
                        <th className="py-1.5 pr-3">Waktu</th>
                        <th className="py-1.5 pr-3">Pelanggan</th>
                        <th className="py-1.5 pr-3">Jenis</th>
                        <th className="py-1.5 pr-3">Metode</th>
                        <th className="py-1.5 text-right">Jumlah</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shiftResvRows.map((r) => {
                        const refund = r.transaction_type === 'refund';
                        return (
                          <tr key={r.id} className="border-b border-abeto/10">
                            <td className="py-1.5 pr-3 whitespace-nowrap">
                              {txDate(r.transaction_at).slice(5)} ·{' '}
                              {formatTimeWIB(txTimeIso(r.transaction_at))}
                            </td>
                            <td className="py-1.5 pr-3 font-sans">{r.customer_name}</td>
                            <td className="py-1.5 pr-3">{txKindLabel(r)}</td>
                            <td className="py-1.5 pr-3 uppercase">
                              {r.method === 'cash' ? 'Tunai' : 'QRIS'}
                            </td>
                            <td
                              className={`py-1.5 text-right font-bold ${
                                refund ? 'text-[#C93B2B]' : ''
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
              ))}
          </div>

        </section>

        {/* Right: Cash Reconciliation Box */}
        <aside className="lg:col-span-5 hiroo-card p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-abeto/15 pb-3">
            <div>
              <p className="font-mono-tabular text-[10px] uppercase text-abeto/70">
                Ringkasan Tutup Kasir
              </p>
              <h2 className="text-lg font-extrabold font-mono-tabular">
                TUTUP SHIFT #{activeShift.shift_code}
              </h2>
            </div>
            <span className="rounded-full bg-tomate text-white px-3 py-1 font-mono-tabular text-[10px] font-bold uppercase">
              Menunggu Konfirmasi
            </span>
          </div>

          {hasInput ? (
            <CashBreakdown
              drawer={actualCash}
              openingCash={summary.openingCash}
              qrisSales={summary.qrisSales + summary.reservationQris}
              difference={diffPreview}
            />
          ) : (
            <div className="rounded-2xl border border-dashed border-abeto/30 bg-white/60 px-4 py-8 text-center text-xs text-abeto/70">
              Isi <strong>uang tunai yang dihitung</strong> untuk melihat pendapatan bersih.
              <p className="mt-2 font-mono-tabular">
                Modal yang diambil: {formatRupiah(summary.openingCash)}
              </p>
            </div>
          )}

          <div>
            <label
              htmlFor="shift-close-note"
              className="block font-mono-tabular text-[11px] font-bold uppercase text-abeto/70 mb-1.5"
            >
              Catatan Shift{' '}
              {isClosingOtherCashier
                ? '(Wajib untuk Tutup Paksa Owner)'
                : needsReason
                ? '(Wajib karena ada selisih)'
                : '(Opsional)'}
            </label>
            <textarea
              id="shift-close-note"
              rows={2}
              value={shiftNote}
              onChange={(e) => {
                setShiftNote(e.target.value);
                setErrorMsg(null);
              }}
              placeholder="Tulis catatan selisih kas atau keterangan serah terima untuk Owner..."
              className={`w-full rounded-xl border bg-white px-3.5 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-tomate ${
                needsReason && !shiftNote.trim() ? 'border-tomate' : 'border-abeto/25'
              }`}
            />
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[#C93B2B] bg-[#FDECEC] px-3 py-2 text-xs font-semibold text-[#991B1B]"
            >
              {errorMsg}
            </div>
          )}

          <div className="space-y-2 pt-1">
            <button
              type="submit"
              className="w-full rounded-full bg-linear-to-b from-[#ff6a50] to-[#c92f1b] text-white shadow-md shadow-black/20 hover:brightness-110 transition py-3.5 px-4 text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Lock className="w-4 h-4" />
              <span>Tutup Kasir & Simpan Rekap</span>
            </button>
            <button
              type="button"
              onClick={onBackToCashier}
              className="w-full rounded-full border border-abeto/25 bg-white py-2.5 px-4 text-xs font-bold cursor-pointer hover:bg-zinc-100"
            >
              Kembali ke Kasir
            </button>
          </div>

          <p className="text-center font-mono-tabular text-[10px] text-abeto/70">
            * Setelah ditutup, data shift tersimpan otomatis untuk laporan Owner.
          </p>
        </aside>
      </form>

      <div className="no-print mt-5">{shiftHistory}</div>
    </div>
  );
};