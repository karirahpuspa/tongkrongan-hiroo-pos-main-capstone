import React, { useEffect, useRef, useState } from 'react';
import {
  LogOut,
  Store,
  ClipboardList,
  History,
  Wallet,
  UtensilsCrossed,
  BarChart3,
  Users,
  Bot,
  Ellipsis,
  type LucideIcon,
} from 'lucide-react';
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
  const [showMore, setShowMore] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement>(null);
  const moreButtonRef = useRef<HTMLButtonElement>(null);

  // Tutup menu tambahan ketika pengguna menekan di luar menu atau tombol Escape.
  useEffect(() => {
    if (!showMore) return;

    const handleOutside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !moreMenuRef.current?.contains(event.target)
      ) {
        setShowMore(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setShowMore(false);
        moreButtonRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [showMore]);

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

  const navItems: {
    id: AppTab;
    label: string;
    icon: LucideIcon;
    badge?: number;
    ownerOnly?: boolean;
  }[] = [
    { id: 'kasir', label: 'Kasir', icon: Store },
    {
      id: 'pesanan_aktif',
      label: 'Pesanan Aktif',
      icon: ClipboardList,
      badge: activeProcessingCount,
    },
    { id: 'riwayat', label: 'Riwayat', icon: History },
    { id: 'tutup_shift', label: 'Tutup Kasir', icon: Wallet },
    { id: 'kelola_menu', label: 'Kelola Menu', icon: UtensilsCrossed, ownerOnly: true },
    { id: 'laporan', label: 'Laporan', icon: BarChart3, ownerOnly: true },
    { id: 'kelola_akun', label: 'Akun', icon: Users, ownerOnly: true },
    { id: 'asisten_ai', label: 'Asisten AI', icon: Bot, ownerOnly: true },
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
  const extraItems = visibleItems.filter((item) => item.ownerOnly);
  const extraActive = extraItems.some((item) => item.id === activeTab);

  const selectTab = (tab: AppTab) => {
    setShowMore(false);
    onSelectTab(tab);
  };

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

        {/* Zone 2: Responsive Navigation */}
        <nav
          aria-label="Navigasi Utama"
          className="hiroo-nav-main order-3 lg:order-2 w-full min-w-0 lg:w-auto lg:overflow-x-auto"
        >
          <div className={`grid w-full items-center gap-1 rounded-2xl bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] p-1 lg:inline-flex lg:w-auto lg:min-w-max lg:rounded-full lg:p-1.5 ${
            isOwner ? 'grid-cols-[repeat(4,minmax(0,1fr))_44px]' : 'grid-cols-4'
          }`}>
            {visibleItems.map((item) => {
              const active = activeTab === item.id;
              const Icon = item.icon;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  aria-current={active ? 'page' : undefined}
                  aria-label={
                    typeof item.badge === 'number' && item.badge > 0
                      ? `${item.label}, ${item.badge} pesanan`
                      : item.label
                  }
                  className={`hiroo-nav-button relative ${item.ownerOnly ? 'hidden lg:flex' : 'flex'} min-h-[44px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[9px] min-[380px]:text-[10px] font-semibold transition-colors cursor-pointer lg:min-h-0 lg:flex-row lg:shrink-0 lg:whitespace-nowrap lg:rounded-full lg:px-3.5 lg:py-1.5 lg:text-xs lg:gap-1.5 ${
                    active
                      ? 'bg-linear-to-b from-[#fffaf0] to-[#e6d8bb] text-abeto shadow-sm'
                      : 'text-crema/90 hover:bg-white/15'
                  }`}
                >
                  <Icon className="h-4 w-4 lg:hidden" aria-hidden="true" />

                  <span className="text-center leading-tight lg:leading-normal">
                    {item.label}
                  </span>

                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span
                      aria-hidden="true"
                      className="absolute right-1 top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-tomate px-1 text-[9px] font-mono-tabular font-bold text-white lg:static lg:h-[18px] lg:min-w-[18px] lg:text-[10px]"
                    >
                      {item.badge > 99 ? '99+' : item.badge}
                    </span>
                  )}
                </button>
              );
            })}

            {/* Mobile: akses menu tambahan khusus Owner tanpa baris navigasi kedua. */}
            {isOwner && (
              <div ref={moreMenuRef} className="relative min-w-0 lg:hidden">
                <button
                  ref={moreButtonRef}
                  type="button"
                  onClick={() => setShowMore((previous) => !previous)}
                  aria-label="Menu lainnya"
                  aria-expanded={showMore}
                  aria-controls="hiroo-mobile-more"
                  className={`flex min-h-[44px] w-full flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[9px] font-semibold transition-colors cursor-pointer ${
                    showMore || extraActive
                      ? 'bg-linear-to-b from-[#fffaf0] to-[#e6d8bb] text-abeto shadow-sm'
                      : 'text-crema/90 hover:bg-white/15'
                  }`}
                >
                  <Ellipsis className="h-5 w-5" aria-hidden="true" />
                  <span className="leading-tight">Lainnya</span>
                </button>

                <div
                  id="hiroo-mobile-more"
                  aria-label="Menu tambahan Owner"
                  className={`${showMore ? 'block' : 'hidden'} absolute right-0 top-full z-10 mt-2 w-60 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-abeto/20 bg-susu p-1.5 shadow-xl`}
                >
                  {extraItems.map((item) => {
                    const Icon = item.icon;
                    const active = activeTab === item.id;

                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => selectTab(item.id)}
                        aria-current={active ? 'page' : undefined}
                        className={`flex min-h-[44px] w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-xs font-semibold cursor-pointer transition-colors ${
                          active
                            ? 'bg-abeto text-crema'
                            : 'text-abeto hover:bg-abeto/10'
                        }`}
                      >
                        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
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
