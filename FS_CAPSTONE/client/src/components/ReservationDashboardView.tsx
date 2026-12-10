
import React from 'react';
import {
  LogOut,
  CalendarDays,
  Info,
} from 'lucide-react';
import { ReservationBoard } from './ReservationBoard.tsx';

interface ReservationDashboardViewProps {
  onLogout: () => void;
}

export const ReservationDashboardView: React.FC<
  ReservationDashboardViewProps
> = ({ onLogout }) => {
  const currentDate = new Intl.DateTimeFormat('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Jakarta',
  }).format(new Date());

  return (
    <div className="flex min-h-screen flex-col bg-crema font-poppins text-abeto">

      {/* Navigation */}
      <header className="sticky top-0 z-40 border-b border-abeto/10 bg-crema shadow-sm">
        <div className="mx-auto flex max-w-[1400px] items-center justify-between gap-4 px-4 py-4 sm:px-6">

          <div className="font-chancery text-2xl italic sm:text-4xl">
            <span className="text-abeto">tongkrongan</span>{' '}
            <span className="text-tomate">Hiroo</span>
          </div>

          <button
            type="button"
            onClick={onLogout}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-linear-to-b from-[#ff6a50] to-[#c92f1b] px-5 py-2.5 text-xs font-bold text-white shadow-md hover:brightness-110"
          >
            <LogOut className="h-4 w-4" />
            Keluar
          </button>

        </div>
      </header>

      <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 pb-10 pt-5 sm:px-6">

        {/* Welcome Title */}
        <section className="mb-6 text-center">

          <p className="font-chancery text-xl italic text-abeto/80 sm:text-2xl">
            Selamat Datang!
          </p>

          <h1 className="mt-1 font-chancery text-4xl italic leading-tight sm:text-5xl">
            <span className="text-abeto">
              Dashboard
            </span>{' '}
            <span className="text-tomate">
              Reservasi
            </span>
          </h1>

          <p className="mt-2 text-xs text-abeto/65 sm:text-sm">
            Kelola jadwal dan sambut pelanggan
            Tongkrongan Hiroo.
          </p>

        </section>

        {/* Reservation Banner */}
        <section className="relative mb-6 overflow-hidden rounded-[24px] bg-linear-to-br from-[#426b53] via-[#234333] to-[#10291d] px-5 py-5 text-crema shadow-xl shadow-abeto/20 sm:px-7">

          {/* Glossy Surface */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-px bg-white/20"
          />

          <div className="relative flex flex-wrap items-center justify-between gap-5">

            <div className="flex items-center gap-4 sm:gap-5">

              {/* Glossy Icon */}
              <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-white via-[#aab2a4] to-[#e2e5db] p-[4px] shadow-lg sm:h-[76px] sm:w-[76px]">

                <div className="relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-linear-to-br from-[#fa9879] via-[#df593d] to-[#a83020] shadow-inner">

                  <div className="pointer-events-none absolute left-[15%] top-[7%] h-[22%] w-[65%] rounded-full bg-white/20 blur-[2px]" />

                  <CalendarDays
                    className="h-7 w-7 text-crema drop-shadow-sm sm:h-8 sm:w-8"
                    strokeWidth={1.8}
                  />

                </div>
              </div>

              {/* Banner Text */}
              <div>
                <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-crema/60">
                  Tongkrongan Hiroo POS
                </p>

                <h2 className="mt-1 text-xl font-extrabold sm:text-2xl">
                  Reservasi Pelanggan
                </h2>

                <p className="mt-1 max-w-xl text-xs leading-relaxed text-crema/75">
                  Jadwal, pembayaran, dan kedatangan
                  pelanggan dalam satu tempat.
                </p>
              </div>

            </div>

            {/* Date */}
            <div className="flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-4 py-3">

              <CalendarDays className="h-5 w-5 text-crema/80" />

              <div>
                <p className="text-[10px] uppercase tracking-wider text-crema/60">
                  Tanggal Hari Ini
                </p>

                <p className="mt-1 text-xs font-bold text-crema sm:text-sm">
                  {currentDate}
                </p>
              </div>

            </div>
          </div>

          {/* Shift Information */}
          <div className="relative mt-5 flex items-center gap-2 border-t border-white/15 pt-3">

            <Info className="h-4 w-4 shrink-0 text-[#dfc696]" />

            <p className="text-[11px] leading-relaxed text-crema/70">
              Tanpa shift aktif. Pembayaran tunai
              membutuhkan shift aktif.
            </p>

          </div>
        </section>

        {/* Reservation Content */}
        <section className="min-w-0">
          <ReservationBoard defaultFilter="active" />
        </section>

      </main>

      {/* Footer */}
      <footer className="bg-abeto px-4 py-4 text-center">
        <p className="text-xs font-medium text-crema/80">
          Tongkrongan Hiroo · UPNVJT
        </p>
      </footer>

    </div>
  );
};
