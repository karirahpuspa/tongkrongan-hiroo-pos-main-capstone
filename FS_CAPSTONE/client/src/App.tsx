import React, { useEffect, useMemo, useState } from 'react';
import { ActiveOrdersView } from './components/ActiveOrdersView';
import { CashierScreen } from './components/CashierScreen';
import { CloseShiftView } from './components/CloseShiftView';
import { HistoryView } from './components/HistoryView';
import { LoginScreen } from './components/LoginScreen';
import { RoleSelectionScreen } from './components/RoleSelectionScreen';
import { OwnerAccountsView } from './components/OwnerAccountsView';
import { AiAssistantView } from './components/AiAssistantView';
import { OwnerMenuView } from './components/OwnerMenuView';
import { OwnerReportsView } from './components/OwnerReportsView';
import { ReservationDashboardView } from './components/ReservationDashboardView';
import { AppTab, TopNav } from './components/TopNav';
import { PosProvider, usePos } from './store/posStore';
import { Order } from './types/pos';

const OWNER_ONLY_TABS: AppTab[] = [
  'kelola_menu',
  'laporan',
  'kelola_akun',
  'asisten_ai',
];

type SelectedRole = 'cashier' | 'owner' | 'reservation' | null;

const PosAppShell: React.FC = () => {
  const { currentUser, orders, authReady, logout } = usePos();

  const [activeTab, setActiveTab] = useState<AppTab>('kasir');
  const [editingOrder, setEditingOrder] = useState<Order | null>(null);
  const [selectedRole, setSelectedRole] = useState<SelectedRole>(null);

  useEffect(() => {
    if (!currentUser) {
      setActiveTab('kasir');
      setEditingOrder(null);
      return;
    }

    if (currentUser.role === 'owner') {
      setActiveTab('laporan');
    } else {
      setActiveTab('kasir');
    }
  }, [currentUser?.id, currentUser?.role]);

  const activeProcessingCount = useMemo(
    () => orders.filter((o) => o.status === 'processing').length,
    [orders]
  );

  if (!authReady) {
    return (
      <div
        className="min-h-screen bg-crema"
        aria-busy="true"
      />
    );
  }

  // Belum login: tampilkan dashboard atau halaman login.
  if (!currentUser) {
    if (!selectedRole) {
      return (
        <RoleSelectionScreen
          onSelectRole={(role) => setSelectedRole(role)}
          onSelectReservation={() => setSelectedRole('reservation')}
        />
      );
    }

    return (
      <LoginScreen
        role={selectedRole}
        onBack={() => setSelectedRole(null)}
      />
    );
  }

  // Dashboard khusus pengelolaan reservasi.
  if (selectedRole === 'reservation') {
    return (
      <ReservationDashboardView
        onLogout={() => {
          logout();
          setSelectedRole(null);
        }}
      />
    );
  }

  const handleSelectTab = (tab: AppTab) => {
    if (
      currentUser.role !== 'owner' &&
      OWNER_ONLY_TABS.includes(tab)
    ) {
      setActiveTab('kasir');
      return;
    }

    setActiveTab(tab);
  };

  const handleEditPendingOrder = (order: Order) => {
    setEditingOrder(order);
    setActiveTab('kasir');
  };

  // ==========================================
  // LAYOUT UTAMA APLIKASI
  // ==========================================

  return (
    <div className="min-h-screen flex flex-col bg-crema text-[#141414] font-poppins">

      <TopNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        activeProcessingCount={activeProcessingCount}
      />

      <main className="flex-1 pt-2 sm:pt-3 pb-24 sm:pb-20 print:pb-0">

        {activeTab === 'kasir' && (
          <CashierScreen
            editingOrder={editingOrder}
            onClearEditingOrder={() => setEditingOrder(null)}
          />
        )}

        {activeTab === 'pesanan_aktif' && (
          <ActiveOrdersView />
        )}

        {activeTab === 'riwayat' && (
          <HistoryView
            onEditPendingOrder={handleEditPendingOrder}
          />
        )}

        {activeTab === 'tutup_shift' && (
          <CloseShiftView
            onBackToCashier={() => setActiveTab('kasir')}
          />
        )}

        {activeTab === 'kelola_menu' && (
          <OwnerMenuView />
        )}

        {activeTab === 'laporan' && (
          <OwnerReportsView />
        )}

        {activeTab === 'kelola_akun' && (
          <OwnerAccountsView />
        )}

        {activeTab === 'asisten_ai' && currentUser.role === 'owner' && (
          <AiAssistantView />
        )}

      </main>

      {/* FOOTER UTAMA */}

      <footer className="no-print mt-auto fixed bottom-0 left-0 right-0 z-40 bg-abeto px-3 py-1.5 text-xs text-crema lg:px-4 lg:py-4">

        <div className="mx-auto max-w-[1400px] flex flex-wrap items-center justify-center gap-2 lg:justify-between">

          <div className="flex items-center gap-2">

            <span className="font-chancery italic text-sm leading-tight lg:text-xl lg:leading-normal">
              tongkrongan{' '}
              <span className="text-tomate">
                Hiroo
              </span>
            </span>

            <span className="hidden text-crema/60 lg:inline">
              ·
            </span>

          </div>

        </div>

      </footer>

    </div>
  );
};

export default function App() {
  return (
    <PosProvider>
      <PosAppShell />
    </PosProvider>
  );
}
