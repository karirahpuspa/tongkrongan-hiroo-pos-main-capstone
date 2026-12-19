import React, { useEffect, useState } from 'react';

import {
  BarChart3,
  TrendingUp,
  Wallet,
  Receipt,
  ShoppingBag,
  RefreshCw,
  Database,
  AlertCircle,
  CalendarDays,
  Coffee,
  CreditCard,
  CalendarCheck,
} from 'lucide-react';

import { dsApi, type DsDashboard } from '../lib/dsApi';
import { formatRupiah } from '../utils/format';

interface Props {
  startDate: string;
  endDate: string;
}

export const DsAnalyticsView: React.FC<Props> = ({
  startDate,
  endDate,
}) => {
  const [snapshot, setSnapshot] = useState<{
    startDate: string;
    endDate: string;
    data: DsDashboard;
  } | null>(null);

  // Pertahankan hasil terakhir saat refresh, tetapi jangan tampilkan
  // data periode lama ketika pengguna mengganti filter tanggal.
  const data =
    snapshot && snapshot.startDate === startDate && snapshot.endDate === endDate
      ? snapshot.data
      : null;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  const validPeriod = Boolean(
    startDate && endDate && startDate <= endDate
  );

  // Mengambil data dari API DS melalui backend FS.
  // Refresh berkala berjalan di latar belakang tanpa melepas dashboard.
  useEffect(() => {
    let active = true;
    let inFlight = false;

    setError('');

    if (!validPeriod) {
      setLoading(false);
      return;
    }

    async function loadAnalytics(showSpinner = false) {
      if (!active || inFlight) return;
      inFlight = true;
      if (showSpinner) setLoading(true);

      try {
        const response = await dsApi.dashboard(
          startDate,
          endDate
        );

        if (!active) return;

        if (!response.success || !response.data) {
          setError(
            response.message ||
              'Gagal mengambil data analitik.'
          );
          return;
        }

        setSnapshot({ startDate, endDate, data: response.data });
        setError('');
      } catch {
        if (active) {
          setError(
            'Layanan analitik belum dapat dihubungi.'
          );
        }
      } finally {
        inFlight = false;
        if (active && showSpinner) setLoading(false);
      }
    }

    void loadAnalytics(true);

    const refreshInBackground = () => {
      if (!document.hidden) void loadAnalytics();
    };
    const timer = window.setInterval(refreshInBackground, 20000);
    window.addEventListener('focus', refreshInBackground);

    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshInBackground);
    };
  }, [startDate, endDate, refresh, validPeriod]);

  // Mengurutkan menu berdasarkan jumlah produk terjual.
  const topMenus = [...(data?.menus ?? [])]
    .filter((menu) => menu.units_sold > 0)
    .sort((a, b) => b.units_sold - a.units_sold)
    .slice(0, 8);

  const maxUnits = Math.max(
    1,
    ...topMenus.map((menu) => menu.units_sold)
  );

  const maxRevenue = Math.max(
    1,
    ...(data?.daily ?? []).map((day) => day.revenue)
  );

  // Menghitung persentase pembayaran dari respons DS.
  const totalPayments = (data?.payments ?? []).reduce(
    (sum, payment) => sum + payment.revenue,
    0
  );

  const cashRevenue =
    data?.payments.find(
      (payment) => payment.method === 'cash'
    )?.revenue ?? 0;

  const cashPercent =
    totalPayments > 0
      ? (cashRevenue / totalPayments) * 100
      : 0;

  const metrics = data
    ? [
        {
          label: 'Total Pendapatan',
          value: formatRupiah(data.kpi.total_revenue),
          icon: Wallet,
        },
        {
          label: 'Jumlah Transaksi',
          value: data.kpi.total_transactions,
          icon: Receipt,
        },
        {
          label: 'Rata-rata Transaksi',
          value: formatRupiah(
            Math.round(data.kpi.average_order_value)
          ),
          icon: TrendingUp,
        },
        {
          label: 'Produk Terjual',
          value: `${data.kpi.units_sold} porsi`,
          icon: ShoppingBag,
        },
      ]
    : [];

  return (
    <section className="space-y-5 rounded-[28px] border border-abeto/15 bg-susu/50 p-3 sm:p-5">

      {/* ========================================== */}
      {/* HERO DASHBOARD */}
      {/* ========================================== */}

      <div className="relative overflow-hidden rounded-[24px] bg-linear-to-br from-[#315c45] via-[#234333] to-[#10291d] p-6 text-crema shadow-xl">

        <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full border-[35px] border-white/5" />

        <div className="pointer-events-none absolute -bottom-24 right-24 h-56 w-56 rounded-full bg-white/5" />

        <div className="relative flex flex-wrap items-center justify-between gap-5">

          <div>
            <div className="mb-3 flex items-center gap-2 text-[#dfc696]">
              <BarChart3 className="h-5 w-5" />

              <span className="text-[10px] font-bold uppercase tracking-[0.2em]">
                Hiroo Business Intelligence
              </span>
            </div>

            <h2 className="font-chancery text-3xl italic sm:text-4xl">
              Business Analytics
            </h2>

            <p className="mt-2 max-w-xl text-xs leading-relaxed text-crema/75">
              Pantau perkembangan bisnis, tren penjualan,
              performa menu, pembayaran, dan reservasi
              dalam satu dashboard.
            </p>
          </div>

          <button
            type="button"
            disabled={loading || !validPeriod}
            onClick={() => setRefresh((v) => v + 1)}
            className="no-print flex cursor-pointer items-center gap-2 rounded-full border border-white/20 bg-white/10 px-4 py-2.5 text-xs font-bold transition hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RefreshCw
              className={`h-4 w-4 ${
                loading ? 'animate-spin' : ''
              }`}
            />

            Refresh Data
          </button>
        </div>

        <div className="relative mt-5 flex flex-wrap items-center gap-3 border-t border-white/15 pt-4 text-[11px]">

          <span className="flex items-center gap-2">
            <span
              className={`h-2 w-2 rounded-full ${
                error
                  ? 'bg-red-400'
                  : loading
                    ? 'animate-pulse bg-amber-300'
                    : data
                      ? 'bg-green-400'
                      : 'bg-gray-400'
              }`}
            />

            <Database className="h-3.5 w-3.5" />

            {loading
              ? (data ? 'Memperbarui data...' : 'Menghubungkan...')
              : error
                ? (data ? 'Data Terakhir · Gagal Memperbarui' : 'Analitik Tidak Tersedia')
                : data
                  ? 'Data Terhubung'
                  : 'Pilih Periode Analisis'}
          </span>

          {data && (
            <span className={`rounded-full px-3 py-1 ${
              data.is_synthetic
                ? 'bg-amber-200/15 text-amber-100'
                : 'bg-white/10 text-crema'
            }`}>
              {data.is_synthetic ? 'Mode Pengujian' : 'Data Operasional'}
            </span>
          )}

          <span className="flex items-center gap-2 sm:ml-auto">
            <CalendarDays className="h-3.5 w-3.5" />

            {startDate || '—'} s/d {endDate || '—'}
          </span>
        </div>
      </div>

      {/* ========================================== */}
      {/* VALIDASI PERIODE */}
      {/* ========================================== */}

      {!validPeriod && (
        <div className="hiroo-card flex items-start gap-3 p-5">
          <CalendarDays className="h-5 w-5 shrink-0 text-abeto" />

          <div>
            <p className="text-sm font-bold text-abeto">
              Pilih periode analisis
            </p>

            <p className="mt-1 text-xs text-abeto/70">
              Tentukan tanggal awal dan akhir yang valid
              untuk menampilkan laporan analitik.
            </p>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* LOADING SKELETON */}
      {/* ========================================== */}

      {loading && validPeriod && !data && (
        <div role="status" className="space-y-4">

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[1, 2, 3, 4].map((item) => (
              <div
                key={item}
                className="hiroo-card h-32 animate-pulse p-4"
              >
                <div className="h-5 w-5 rounded-md bg-abeto/10" />
                <div className="mt-4 h-3 w-24 rounded bg-abeto/10" />
                <div className="mt-3 h-6 w-28 rounded bg-abeto/10" />
              </div>
            ))}
          </div>

          <div className="hiroo-card h-64 animate-pulse bg-abeto/10" />

          <p className="text-center text-xs text-abeto/60">
            Sedang mengambil data analitik...
          </p>
        </div>
      )}

      {/* ========================================== */}
      {/* ERROR STATE */}
      {/* ========================================== */}

      {error && validPeriod && !loading && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700"
        >
          <AlertCircle className="h-5 w-5 shrink-0" />

          <div className="flex-1">
            <p className="font-bold">
              {data ? 'Pembaruan analitik gagal' : 'Analitik tidak tersedia'}
            </p>

            <p className="mt-1 text-xs">{error}</p>
            {data && (
              <p className="mt-1 text-xs">
                Data yang ditampilkan adalah hasil terakhir yang berhasil dimuat untuk periode ini.
              </p>
            )}

            <button
              type="button"
              onClick={() => setRefresh((v) => v + 1)}
              className="mt-3 cursor-pointer rounded-full border border-red-200 bg-white px-4 py-2 text-xs font-bold transition hover:bg-red-100"
            >
              Coba Lagi
            </button>
          </div>
        </div>
      )}

      {/* ========================================== */}
      {/* DASHBOARD CONTENT */}
      {/* ========================================== */}

      {data && validPeriod && (
        <>
          {!data.has_data && (
            <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-800">
              <AlertCircle className="h-4 w-4 shrink-0" />

              Belum ditemukan transaksi POS valid
              pada periode ini.
            </div>
          )}

          {/* ====================================== */}
          {/* KEY PERFORMANCE INDICATORS */}
          {/* ====================================== */}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">

            {metrics.map((metric, index) => {
              const Icon = metric.icon;

              return (
                <div
                  key={metric.label}
                  className={`rounded-[20px] border p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md ${
                    index === 0
                      ? 'border-abeto bg-linear-to-br from-[#315c45] to-[#183526] text-crema'
                      : 'border-abeto/10 bg-white/70 text-abeto'
                  }`}
                >
                  <div
                    className={`mb-4 inline-flex rounded-xl p-2.5 ${
                      index === 0
                        ? 'bg-white/10 text-[#dfc696]'
                        : 'bg-abeto/10 text-abeto'
                    }`}
                  >
                    <Icon className="h-5 w-5" />
                  </div>

                  <p className="text-[10px] font-bold uppercase tracking-wider opacity-70">
                    {metric.label}
                  </p>

                  <p className="mt-2 break-words font-mono-tabular text-xl font-extrabold sm:text-2xl">
                    {metric.value}
                  </p>
                </div>
              );
            })}
          </div>

          {/* ====================================== */}
          {/* GRAFIK TREN PENJUALAN */}
          {/* ====================================== */}

          <div className="hiroo-card p-5">

            <div className="flex flex-wrap items-center justify-between gap-3">

              <div>
                <div className="flex items-center gap-2">
                  <TrendingUp className="h-5 w-5 text-abeto" />

                  <h3 className="font-chancery text-2xl italic text-abeto">
                    Tren Penjualan
                  </h3>
                </div>

                <p className="mt-1 text-xs text-abeto/60">
                  Ringkasan pendapatan harian dari transaksi penjualan
                </p>
              </div>

              <span className="rounded-full bg-abeto/10 px-3 py-1.5 text-[10px] font-bold text-abeto">
                Pendapatan POS
              </span>
            </div>

            <div
              className="mt-6 w-full min-w-0 overflow-x-auto overscroll-x-contain"
              tabIndex={0}
              aria-label="Grafik tren penjualan, geser untuk melihat tanggal lainnya"
            >
              {/* Lebar konten mengikuti seluruh kolom dan jarak antarkolom.
                  Jika grafik muat, posisikan di tengah; jika panjang,
                  semua batang dapat dijangkau melalui scroll horizontal. */}
              <div className="flex h-60 w-max min-w-full items-end justify-center gap-3 border-b border-abeto/15 px-3 pb-2 sm:gap-4">
                {data.daily.map((day) => (
                  <div
                    key={day.date}
                    className="flex h-full w-[88px] shrink-0 flex-col items-center justify-end sm:w-[96px]"
                  >
                    <span className="mb-2 whitespace-nowrap text-[9px] font-bold text-abeto">
                      {formatRupiah(day.revenue)}
                    </span>

                    <div
                      title={`${day.date}: ${formatRupiah(
                        day.revenue
                      )} | ${day.transactions} transaksi`}
                      className="w-[58px] shrink-0 rounded-t-lg bg-linear-to-t from-[#234333] to-[#689578] transition-opacity hover:opacity-80 sm:w-[65px]"
                      style={{
                        height: `${
                          Math.max(
                            0,
                            day.revenue / maxRevenue
                          ) * 75
                        }%`,
                      }}
                    />

                    <span className="mt-2 text-[10px] font-bold text-abeto/60">
                      {day.date.slice(5)}
                    </span>

                    <span className="text-[9px] text-abeto/50">
                      {day.transactions} trx
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 flex items-center justify-center gap-2 text-[11px] text-abeto/70">
              <span className="h-3 w-3 rounded-sm bg-[#315c45]" />
              Pendapatan Harian
            </div>
          </div>

          {/* ====================================== */}
          {/* PERFORMA MENU & PEMBAYARAN */}
          {/* ====================================== */}

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">

            {/* Performa Menu */}

            <div className="hiroo-card p-5">

              <div className="flex items-center gap-2">
                <Coffee className="h-5 w-5 text-abeto" />

                <h3 className="font-chancery text-2xl italic text-abeto">
                  Performa Menu
                </h3>
              </div>

              <p className="mt-1 text-xs text-abeto/60">
                Maksimal 8 menu dengan penjualan tertinggi
              </p>

              {topMenus.length === 0 ? (
                <div className="flex flex-col items-center py-12 text-abeto/50">
                  <Coffee className="mb-3 h-10 w-10" />

                  <p className="text-xs">
                    Belum ada menu terjual.
                  </p>
                </div>
              ) : (
                <div className="mt-6 space-y-5">

                  {topMenus.map((menu, index) => (
                    <div key={menu.menu_id}>

                      <div className="mb-2 flex items-center justify-between gap-2 text-xs">

                        <div className="flex min-w-0 items-center gap-2">

                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-abeto/10 text-[10px] font-bold text-abeto">
                            {index + 1}
                          </span>

                          <div>
                            <p className="font-bold text-abeto">
                              {menu.name}
                            </p>

                            <p className="text-[10px] text-abeto/50">
                              {menu.category}
                            </p>
                          </div>
                        </div>

                        <span className="shrink-0 font-bold text-abeto">
                          {menu.units_sold} porsi
                        </span>
                      </div>

                      <div className="h-2.5 overflow-hidden rounded-full bg-abeto/10">
                        <div
                          className="h-full rounded-full bg-linear-to-r from-[#315c45] to-[#7aa080]"
                          style={{
                            width: `${
                              (menu.units_sold / maxUnits) *
                              100
                            }%`,
                          }}
                        />
                      </div>

                      <p className="mt-1 text-right text-[10px] font-bold text-abeto/70">
                        {formatRupiah(menu.revenue)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Distribusi Pembayaran */}

            <div className="hiroo-card p-5">

              <div className="flex items-center gap-2">
                <CreditCard className="h-5 w-5 text-abeto" />

                <h3 className="font-chancery text-2xl italic text-abeto">
                  Distribusi Pembayaran
                </h3>
              </div>

              <p className="mt-1 text-xs text-abeto/60">
                Perbandingan pendapatan tunai dan QRIS
              </p>

              {/* Donut Chart */}

              <div className="my-7 flex justify-center">

                <div
                  className="flex h-48 w-48 items-center justify-center rounded-full shadow-sm"
                  style={{
                    background:
                      totalPayments > 0
                        ? `conic-gradient(
                            #3B82F6 0% ${cashPercent}%,
                            #EF4444 ${cashPercent}% 100%
                          )`
                        : '#e5e7eb',
                  }}
                >
                  <div className="flex h-36 w-36 flex-col items-center justify-center rounded-full bg-[#faf8ef]">

                    <span className="text-[10px] text-abeto/60">
                      Total Pembayaran
                    </span>

                    <strong className="mt-1 text-lg text-abeto">
                      {formatRupiah(totalPayments)}
                    </strong>

                    <span className="mt-1 text-[10px] text-abeto/60">
                      {data.kpi.total_transactions} transaksi
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-3">

                {data.payments.map((payment) => {
                  const percentage =
                    totalPayments > 0
                      ? (payment.revenue / totalPayments) *
                        100
                      : 0;

                  return (
                    <div
                      key={payment.method}
                      className={`flex items-center justify-between gap-3 rounded-xl p-3 ${
                        payment.method === 'cash' ? 'bg-blue-50' : 'bg-red-50'
                      }`}
                    >
                      <div className="flex items-center gap-3">

                        <span
                          className={`h-3 w-3 rounded-full ${
                            payment.method === 'cash'
                              ? 'bg-[#3B82F6]'
                              : 'bg-[#EF4444]'
                          }`}
                        />

                        <div>
                          <p className="text-xs font-bold uppercase text-abeto">
                            {payment.method === 'cash'
                              ? 'Tunai'
                              : payment.method}
                          </p>

                          <p className="text-[10px] text-abeto/60">
                            {payment.transactions} transaksi
                          </p>
                        </div>
                      </div>

                      <div className="text-right">

                        <strong className={`text-sm ${payment.method === 'cash' ? 'text-blue-700' : 'text-red-700'}`}>
                          {formatRupiah(payment.revenue)}
                        </strong>

                        <p className="text-[10px] text-abeto/60">
                          {percentage.toFixed(1)}%
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* ====================================== */}
          {/* ANALITIK RESERVASI */}
          {/* ====================================== */}

          {data.reservations && (
            <div className="hiroo-card p-5">

              <div className="flex items-center gap-2">
                <CalendarCheck className="h-5 w-5 text-abeto" />

                <h3 className="font-chancery text-2xl italic text-abeto">
                  Analitik Reservasi
                </h3>
              </div>

              <p className="mt-1 text-xs text-abeto/60">
                Ringkasan reservasi, terpisah dari
                pendapatan transaksi POS.
              </p>

              {!data.reservations.has_data && (
                <div className="mt-4 rounded-xl bg-abeto/5 p-3 text-xs text-abeto/60">
                  Belum ada data reservasi pada periode ini.
                </div>
              )}

              <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-3">

                {[
                  {
                    label: 'Total Reservasi',
                    value:
                      data.reservations.kpi.total_reservations,
                  },
                  {
                    label: 'Reservasi Selesai',
                    value:
                      data.reservations.kpi.completed_reservations,
                  },
                  {
                    label: 'Penjualan Selesai',
                    value: formatRupiah(
                      data.reservations.kpi.completed_sales
                    ),
                  },
                  {
                    label: 'Pembayaran Masuk',
                    value: formatRupiah(
                      data.reservations.kpi.payments_received
                    ),
                  },
                  {
                    label: 'Refund',
                    value: formatRupiah(
                      data.reservations.kpi.refunds
                    ),
                  },
                  {
                    label: 'Arus Kas Bersih',
                    value: formatRupiah(
                      data.reservations.kpi.net_cash_flow
                    ),
                  },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-xl border border-abeto/10 bg-abeto/5 p-4"
                  >
                    <p className="text-[10px] font-bold uppercase tracking-wide text-abeto/60">
                      {item.label}
                    </p>

                    <p className="mt-2 break-words text-lg font-extrabold text-abeto">
                      {item.value}
                    </p>
                  </div>
                ))}
              </div>

              <p className="mt-4 text-[10px] leading-relaxed text-abeto/60">
                Penjualan reservasi selesai mengikuti tanggal
                reservasi. Pembayaran dan refund mengikuti
                tanggal kalender transaksi reservasi.
              </p>
            </div>
          )}

          {/* ====================================== */}
          {/* DATA QUALITY & SOURCE */}
          {/* ====================================== */}

          <div className="rounded-2xl border border-abeto/15 bg-abeto/5 p-4">

            <div className="flex flex-wrap items-center justify-between gap-2">

              <p className="flex items-center gap-2 text-xs font-bold text-abeto">
                <Database className="h-4 w-4" />

                Kualitas Data
              </p>

              <span className="rounded-full border border-abeto/10 bg-white/60 px-3 py-1 text-[10px] font-bold text-abeto">
                {data.is_synthetic ? 'Mode Pengujian' : 'Data Operasional'}
              </span>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">

              {[
                [
                  'Total Pesanan Diperiksa',
                  data.quality.input_orders,
                ],
                [
                  'Pesanan Valid',
                  data.quality.accepted_paid_orders,
                ],
                [
                  'Pesanan Dikecualikan',
                  data.quality.excluded_orders,
                ],
                [
                  'Masalah Data',
                  data.quality.issues,
                ],
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="rounded-xl bg-white/50 p-3"
                >
                  <p className="text-[10px] text-abeto/60">
                    {label}
                  </p>

                  <p className="mt-1 text-lg font-extrabold text-abeto">
                    {value}
                  </p>
                </div>
              ))}
            </div>

            <p className="mt-3 text-[10px] leading-relaxed text-abeto/60">
              Pemeriksaan kualitas mencakup seluruh data yang
              dimuat, tidak selalu hanya periode yang dipilih.
            </p>

            {data.is_synthetic && (
              <p className="mt-2 text-[10px] font-medium text-amber-800">
                Data pengujian tidak digunakan sebagai laporan
                operasional resmi.
              </p>
            )}
          </div>

          {/* Footer */}

          <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[10px] text-abeto/50">
            <span>
              Tongkrongan Hiroo
            </span>

            <span>
              Sistem Analitik Bisnis
            </span>
          </div>
        </>
      )}
    </section>
  );
};
