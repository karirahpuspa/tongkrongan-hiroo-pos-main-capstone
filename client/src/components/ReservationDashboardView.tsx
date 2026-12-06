import React from 'react';
import { LogOut } from 'lucide-react';
import { ReservationBoard } from './ReservationBoard.tsx';

interface ReservationDashboardViewProps {
  onLogout: () => void;
}

export const ReservationDashboardView: React.FC<ReservationDashboardViewProps> = ({ onLogout }) => (
  <div className="min-h-screen bg-crema text-abeto font-poppins">
    <header className="border-b border-abeto/10 bg-[#f5eddb] px-5 py-5">
      <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-abeto/60">Tongkrongan Hiroo POS</p>
          <h1 className="mt-1 text-2xl font-bold">Dashboard Reservasi</h1>
          <p className="mt-1 text-sm text-abeto/65">Tanpa shift aktif. Pembayaran tunai butuh shift aktif.</p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center gap-2 rounded-full bg-linear-to-b from-[#ff6a50] to-[#c92f1b] px-5 py-2.5 text-sm font-semibold text-white shadow-md hover:brightness-110 cursor-pointer"
        >
          <LogOut className="h-4 w-4" /> Keluar
        </button>
      </div>
    </header>
    <main className="mx-auto max-w-[1400px] px-5 py-7">
      <ReservationBoard defaultFilter="active" />
    </main>
  </div>
);