import React, { useEffect, useState } from 'react';
import { LogOut } from 'lucide-react';
import { usePos } from '../store/posStore';
import { reservationApi } from '../lib/api';
import { formatShortDateID } from '../utils/format';

export type AppTab =
  | 'kasir'
  | 'pesanan_aktif'
  | 'riwayat'
  | 'tutup_shift'
  | 'kelola_menu'
  | 'laporan'
  | 'kelola_akun'
  | 'asisten_ai';

interface TopNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  /** Tidak dipakai lagi: hitungan dihitung sendiri oleh TopNav. */
  activeProcessingCount?: number;
}

export const TopNav: React.FC<TopNavProps> = ({ activeTab, onSelectTab }) => {
  const { currentUser, activeShift, orders, logout } = usePos();
  const [reservationCount, setReservationCount] = useState(0);

  // Deteksi reservasi aktif saat login dan setiap pindah menu.
  useEffect(() => {
    if (!currentUser) return;
    let off = false;
    reservationApi.list().then((result) => {
      if (off || !result.success || !result.data) return;
      setReservationCount(
        result.data.filter((r) =>
          ['pending_confirmation', 'confirmed', 'arrived'].includes(r.status)
        ).length
      );
    });
    return () => { off = true; };
  }, [currentUser?.id, activeTab]);

  if (!currentUser) return null;

  // Pesanan reguler hanya dihitung untuk shift yang sedang aktif.
  const shiftOrderCount = activeShift
    ? orders.filter((o) => o.status === 'processing' && o.shift_id === activeShift.id).length
    : 0;
  const activeProcessingCount = shiftOrderCount + reservationCount;
  const isOwner = currentUser.role === 'owner';

  const navItems: { id: AppTab; label: string; badge?: number; ownerOnly?: boolean }[] = [
    { id: 'kasir', label: 'Kasir' },
    { id: 'pesanan_aktif', label: 'Pesanan Aktif', badge: activeProcessingCount },
    { id: 'riwayat', label: 'Riwayat' },
    { id: 'tutup_shift', label: 'Tutup Kasir' },
    { id: 'kelola_menu', label: 'Kelola Menu', ownerOnly: true },
    { id: 'laporan', label: 'Laporan', ownerOnly: true },
    { id: 'kelola_akun', label: 'Akun', ownerOnly: true },
    { id: 'asisten_ai', label: 'Asisten AI', ownerOnly: true },
  ];

  // Saat kasir keluar, catat waktunya agar Riwayat sesi ini disembunyikan.
  // Data tidak dihapus: laporan Owner dan hitungan kas tetap lengkap.
  const handleLogout = () => {
    if (!isOwner) {
      try {
        localStorage.setItem(`th_riwayat_sejak_${currentUser.id}`, new Date().toISOString());
      } catch {
        // Abaikan jika penyimpanan browser tidak tersedia
      }
    }
    logout();
  };

  const visibleItems = navItems.filter((item) => !item.ownerOnly || isOwner);

  return (
    <header className="no-print sticky top-0 z-30 border-b border-abeto/10 bg-crema/95 px-3 pb-2 pt-3 backdrop-blur sm:px-6 sm:pt-4">
      <style>{`
        .hiroo-nav-layout:has(#hiroo-report-filter-slot:not(:empty)) {
          max-width: 1800px;
          column-gap: 8px;
        }
        #hiroo-report-filter-slot:empty { display: none; }
        @media (min-width: 1280px) {
          .hiroo-nav-layout:has(#hiroo-report-filter-slot:not(:empty)) .hiroo-nav-button {
            padding-left: 8px;
            padding-right: 8px;
          }
          .hiroo-nav-layout:has(#hiroo-report-filter-slot:not(:empty)) .hiroo-nav-brand {
            font-size: 1.4rem;
          }
          .hiroo-nav-layout:has(#hiroo-report-filter-slot:not(:empty)) .hiroo-nav-main {
            flex: 1 1 0%;
            min-width: 0;
          }
        }
      `}</style>
      <div className="hiroo-nav-layout mx-auto max-w-[1400px] flex flex-wrap items-center justify-between gap-3">
        {/* Zone 1: Brand */}
        <div className="flex items-center gap-3 shrink-0">
          <span className="hiroo-nav-brand font-chancery italic text-2xl sm:text-3xl text-abeto whitespace-nowrap">
            tongkrongan <span className="text-tomate">Hiroo</span>
          </span>
        </div>

        {/* Zone 2: Floating Figma Pill Nav Bar */}
        <nav aria-label="Navigasi Utama" className="hiroo-nav-main order-3 lg:order-2 w-full lg:w-auto overflow-x-auto">
          <div className="inline-flex min-w-max items-center gap-1 rounded-full bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] p-1.5">
            {visibleItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectTab(item.id)}
                  className={`hiroo-nav-button whitespace-nowrap shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                    active
                      ? 'bg-linear-to-b from-[#fffaf0] to-[#e6d8bb] text-abeto shadow-sm'
                      : 'text-crema/90 hover:bg-white/15'
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-mono-tabular font-bold bg-tomate text-white">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>

        {/* Zone 3: Slot filter laporan (kosong ketika tidak diperlukan). */}
        {isOwner && activeTab === 'laporan' && (
          <div id="hiroo-report-filter-slot" className="order-4 xl:order-3 flex w-full xl:w-auto shrink-0 items-center justify-center overflow-x-auto" />
        )}

        {/* Zone 4: User Info + Logout */}
        <div className="order-2 lg:order-3 xl:order-4 flex items-center gap-2 shrink-0">
          <div className="hidden sm:flex items-center gap-2 rounded-full border border-abeto/30 bg-susu px-3.5 py-1.5 text-xs text-abeto">
            <span className="font-mono-tabular uppercase tracking-wide font-semibold">
              {isOwner ? 'Owner' : 'Kasir'}: {currentUser.username}
            </span>
            {activeShift && (
              <>
                <span className="text-abeto/40">·</span>
                <span className="font-mono-tabular text-tomate">{formatShortDateID(activeShift.business_date)}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-full bg-linear-to-b from-[#ff6a50] to-[#c92f1b] px-3.5 py-1.5 text-xs font-semibold text-white shadow-md shadow-black/20 hover:brightness-110 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </header>
  );
};