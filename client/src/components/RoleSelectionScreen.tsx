
import React from 'react';
import {
  Coffee,
  ChartNoAxesCombined,
  ArrowRight,
  CalendarDays,
} from 'lucide-react';
import { CoffeeMachineArt } from './CoffeeMachineArt';

interface RoleSelectionScreenProps {
  onSelectRole: (role: 'cashier' | 'owner') => void;
  onSelectReservation: () => void;
}

const ROLES = [
  {
    role: 'cashier',
    badge: 'Staff',
    title: 'Akses Kasir',
    description: 'Pesanan, pembayaran, dan shift kasir.',
    action: 'Masuk sebagai Kasir',
    Icon: Coffee,
    position: 'lg:col-start-1',
  },
  {
    role: 'owner',
    badge: 'Management',
    title: 'Akses Owner',
    description: 'Menu, akun, dan laporan penjualan.',
    action: 'Masuk sebagai Owner',
    Icon: ChartNoAxesCombined,
    position: 'lg:col-start-3',
  },
] as const;

export const RoleSelectionScreen: React.FC<RoleSelectionScreenProps> = ({
  onSelectRole,
  onSelectReservation,
}) => {
  return (
    <div className="min-h-screen flex flex-col bg-crema text-abeto font-poppins">

      {/* Header */}
      <header className="anim-naik px-4 pt-5 text-center">
        <h2 className="font-chancery italic text-2xl sm:text-3xl text-abeto/80">
          Selamat Datang!
        </h2>

        <h1 className="font-chancery italic text-5xl sm:text-7xl lg:text-[5rem] leading-none mt-1">
          tongkrongan <span className="text-tomate">Hiroo</span>
        </h1>
      </header>

      {/* Main Content */}
      <main className="flex-1 px-5 pt-3 pb-8">

        <div className="text-center mb-8 lg:mb-6">
          <p className="text-sm text-abeto/75">
            Silakan pilih jenis akses untuk melanjutkan.
          </p>
        </div>

        {/* Akses Kasir dan Owner */}
        <div className="mx-auto grid max-w-md grid-cols-1 gap-6 md:max-w-2xl md:grid-cols-2 lg:max-w-[1020px] lg:grid-cols-[230px_minmax(0,1fr)_230px] lg:gap-0 lg:items-center">

          {/* Ilustrasi Mesin Kopi */}
          <CoffeeMachineArt className="hidden lg:block lg:col-start-2 lg:row-start-1 w-full" />

          {ROLES.map(({ role, badge, title, description, action, Icon, position }) => (
            <button
              key={role}
              type="button"
              onClick={() => onSelectRole(role)}
              className={`anim-naik ${role === 'cashier' ? 'anim-tunda-1' : 'anim-tunda-2'
                } ${position} lg:row-start-1 group relative flex flex-col items-start overflow-hidden rounded-3xl bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] p-5 text-left text-crema shadow-[0_18px_32px_-12px_rgba(13,35,25,0.55),inset_0_1px_0_rgba(255,255,255,0.18)] cursor-pointer transition-all duration-300 hover:-translate-y-1.5 hover:shadow-[0_26px_40px_-12px_rgba(13,35,25,0.6),inset_0_1px_0_rgba(255,255,255,0.25)] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-tomate`}
            >
              {/* Pantulan Cahaya */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -left-16 w-56 h-56 rounded-full bg-radial from-white/15 to-transparent to-70%"
              />

              <span className="relative flex w-full items-start justify-between">
                <span className="rounded-full bg-linear-to-br from-white via-[#a9aeab] to-[#eef0ed] p-1 shadow-lg shadow-black/30">
                  <span className="flex w-12 h-12 items-center justify-center rounded-full bg-radial-[at_35%_30%] from-[#ff8a73] via-tomate to-[#9c2112]">
                    <Icon className="w-6 h-6 text-white drop-shadow" />
                  </span>
                </span>

                <span className="rounded-full border border-crema/30 bg-white/10 px-3 py-1 text-[11px] font-medium">
                  {badge}
                </span>
              </span>

              <span className="relative mt-5 block text-xl font-bold">
                {title}
              </span>

              <span className="relative mt-1 block text-xs leading-relaxed text-crema/80">
                {description}
              </span>

              <span className="relative mt-5 flex w-full items-center justify-between gap-2 rounded-full bg-linear-to-b from-[#fffaf0] to-[#e6d8bb] py-1.5 pl-3 pr-1.5 text-abeto shadow-md shadow-black/25">
                <span className="whitespace-nowrap font-bold text-[11px]">
                  {action}
                </span>

                <span className="flex w-8 h-8 shrink-0 items-center justify-center rounded-full bg-linear-to-b from-[#ff6a50] to-[#c92f1b] text-white transition-transform group-hover:translate-x-0.5">
                  <ArrowRight className="w-4 h-4" />
                </span>
              </span>
            </button>
          ))}
        </div>

        {/* Akses Reservasi */}
        <button
          type="button"
          onClick={onSelectReservation}
          className="anim-naik anim-tunda-2 mx-auto mt-7 flex w-full max-w-[1020px] flex-col gap-5 overflow-hidden rounded-3xl bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] p-5 text-left text-crema shadow-[0_18px_32px_-12px_rgba(13,35,25,0.55),inset_0_1px_0_rgba(255,255,255,0.18)] transition-all duration-300 hover:-translate-y-1 hover:shadow-[0_26px_40px_-12px_rgba(13,35,25,0.6)] focus-visible:outline-3 focus-visible:outline-offset-4 focus-visible:outline-tomate cursor-pointer sm:flex-row sm:items-center sm:justify-between"
        >

          {/* Informasi Reservasi */}
          <span className="flex items-center gap-4">

            {/* Ikon Kalender */}
            <span className="shrink-0 rounded-full bg-linear-to-br from-white via-[#a9aeab] to-[#eef0ed] p-1 shadow-lg shadow-black/30">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-radial-[at_35%_30%] from-[#ff8a73] via-tomate to-[#9c2112]">
                <CalendarDays className="h-6 w-6 text-white drop-shadow" />
              </span>
            </span>

            {/* Judul dan Deskripsi */}
            <span className="min-w-0">
              <span className="block text-xl font-bold text-crema">
                Reservasi
              </span>

              <span className="mt-1 block text-xs leading-relaxed text-crema/80 sm:text-sm">
                Tambah reservasi, lihat jadwal pelanggan, cek pembayaran DP,
                pelunasan, dan status kedatangan.
              </span>
            </span>

          </span>

          {/* Tombol Masuk Reservasi */}
          <span className="shrink-0 sm:w-[190px]">
            <span className="grid w-full grid-cols-[32px_minmax(0,1fr)_32px] items-center rounded-full bg-linear-to-b from-[#fffaf0] to-[#e6d8bb] py-1.5 px-1.5 text-abeto shadow-md shadow-black/25">

              {/* Ruang penyeimbang */}
              <span />

              {/* Tulisan tepat di tengah */}
              <span className="text-center font-bold text-[12px] whitespace-nowrap">
                Masuk Reservasi
              </span>

              {/* Panah kanan */}
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-linear-to-b from-[#ff6a50] to-[#c92f1b] text-white transition-transform group-hover:translate-x-0.5">
                <ArrowRight className="w-4 h-4" />
              </span>

            </span>
          </span>

        </button>

      </main>

      {/* Footer */}
      <footer className="bg-abeto px-4 py-4 text-center text-xs text-crema">
        Tongkrongan Hiroo · UPNVJT
      </footer>

    </div>
  );
};
