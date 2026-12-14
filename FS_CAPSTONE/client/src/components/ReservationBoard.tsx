import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronDown, Phone, Plus, RefreshCw, Search, TriangleAlert, UserRound, X } from 'lucide-react';
import { reservationApi } from '../lib/api';
import type { PaymentMethod, Reservation, ReservationStatus } from '../types/pos';
import { formatRupiah } from '../utils/format';
import { ReservationFormModal } from './ReservationFormModal';

type Stage =
  | 'pending' | 'no_dp' | 'dp' | 'paid' | 'arrived'
  | 'completed' | 'no_show' | 'refund_due' | 'refunded' | 'cancelled';

const STAGE: Record<Stage, { label: string; badge: string; stripe: string }> = {
  pending: { label: 'Menunggu Konfirmasi', badge: 'bg-amber-100 text-amber-800', stripe: 'bg-amber-400' },
  no_dp: { label: 'Belum DP', badge: 'bg-red-100 text-red-800', stripe: 'bg-red-400' },
  dp: { label: 'Sudah DP', badge: 'bg-blue-100 text-blue-800', stripe: 'bg-blue-400' },
  paid: { label: 'Lunas · Menunggu Datang', badge: 'bg-teal-100 text-teal-800', stripe: 'bg-teal-400' },
  arrived: { label: 'Sudah Datang', badge: 'bg-emerald-100 text-emerald-800', stripe: 'bg-emerald-500' },
  completed: { label: 'Selesai', badge: 'bg-green-100 text-green-800', stripe: 'bg-green-600' },
  no_show: { label: 'Tidak Datang', badge: 'bg-orange-100 text-orange-800', stripe: 'bg-orange-400' },
  refund_due: { label: 'Perlu Refund', badge: 'bg-purple-100 text-purple-800', stripe: 'bg-purple-500' },
  refunded: { label: 'Sudah Refund', badge: 'bg-gray-200 text-gray-700', stripe: 'bg-gray-400' },
  cancelled: { label: 'Dibatalkan', badge: 'bg-gray-200 text-gray-700', stripe: 'bg-gray-400' },
};

const ACTIVE_STAGES: Stage[] = ['pending', 'no_dp', 'dp', 'paid', 'arrived', 'refund_due'];

const FILTERS: { key: string; label: string; stages: Stage[] | null }[] = [
  { key: 'active', label: 'Aktif', stages: ACTIVE_STAGES },
  { key: 'today', label: 'Hari ini', stages: ACTIVE_STAGES },
  { key: 'pending', label: 'Menunggu', stages: ['pending'] },
  { key: 'no_dp', label: 'Belum DP', stages: ['no_dp'] },
  { key: 'dp', label: 'Sudah DP', stages: ['dp'] },
  { key: 'paid', label: 'Lunas', stages: ['paid'] },
  { key: 'arrived', label: 'Sudah Datang', stages: ['arrived'] },
  { key: 'no_show', label: 'Tidak Datang', stages: ['no_show'] },
  { key: 'refund', label: 'Refund', stages: ['refund_due', 'refunded'] },
  { key: 'completed', label: 'Selesai', stages: ['completed'] },
  { key: 'cancelled', label: 'Batal', stages: ['cancelled'] },
  { key: 'all', label: 'Semua', stages: null },
];

const num = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

const getMoney = (r: Reservation) => {
  const total = num(r.total);
  const net = num(r.total_paid) - num(r.total_refunded);
  return { total, net, remaining: Math.max(total - net, 0), refunded: num(r.total_refunded) };
};

const getStage = (r: Reservation): Stage => {
  const { total, net, refunded } = getMoney(r);
  switch (r.status) {
    case 'confirmed':
      return net <= 0 ? 'no_dp' : net < total ? 'dp' : 'paid';
    case 'arrived':
      return 'arrived';
    case 'completed':
      return 'completed';
    case 'no_show':
      return 'no_show';
    case 'cancelled':
      return net > 0 ? 'refund_due' : refunded > 0 ? 'refunded' : 'cancelled';
    default:
      return 'pending';
  }
};

const localDate = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const longDate = (d: string) =>
  new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString('id-ID', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

const dayHeading = (d: string) => {
  const key = d.slice(0, 10);
  if (key === localDate()) return `Hari ini · ${longDate(key)}`;
  if (key === localDate(1)) return `Besok · ${longDate(key)}`;
  if (key === localDate(-1)) return `Kemarin · ${longDate(key)}`;
  return longDate(key);
};

const isOverdue = (r: Reservation) =>
  (r.status === 'pending_confirmation' || r.status === 'confirmed') &&
  new Date(`${r.reservation_date.slice(0, 10)}T${r.reservation_time.slice(0, 5)}:00`).getTime() < Date.now();

const btn = 'rounded-full px-3.5 py-2 text-[11px] font-bold cursor-pointer disabled:opacity-50 ';
const btnDark = btn + 'bg-abeto text-crema hover:brightness-110';
const btnLine = btn + 'border border-abeto/25 bg-white text-abeto hover:bg-crema';
const btnRed = btn + 'border border-red-300 bg-white text-red-700 hover:bg-red-50';
const field = 'w-full rounded-xl border border-abeto/20 bg-white px-3 py-2.5 text-sm outline-none focus:border-abeto/60';

/* ---------------------------------------------------------------- Modal bayar / refund */
interface MoneyModalProps {
  mode: 'pay' | 'refund';
  reservation: Reservation;
  onClose: () => void;
  onDone: (message: string) => void;
}

const MoneyModal: React.FC<MoneyModalProps> = ({ mode, reservation, onClose, onDone }) => {
  const { total, net, remaining } = getMoney(reservation);
  const max = mode === 'pay' ? remaining : net;
  const [amount, setAmount] = useState(String(max));
  const [method, setMethod] = useState<PaymentMethod>(mode === 'pay' ? 'cash' : 'qris');
  const [received, setReceived] = useState(String(max));
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amt = Number(amount);
  const rec = Number(received);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!Number.isFinite(amt) || amt <= 0) return setError('Nominal tidak valid.');
    if (amt > max) return setError(`Nominal melebihi batas ${formatRupiah(max)}.`);
    if (mode === 'pay' && method === 'cash' && (!Number.isFinite(rec) || rec < amt))
      return setError('Uang diterima tidak boleh kurang dari nominal.');
    if (mode === 'refund' && !text.trim()) return setError('Alasan refund wajib diisi.');

    setSaving(true);
    const result =
      mode === 'pay'
        ? await reservationApi.pay(reservation.id, {
            amount: amt,
            method,
            amount_received: method === 'cash' ? rec : undefined,
            note: text.trim() || undefined,
          })
        : await reservationApi.refund(reservation.id, { amount: amt, method, reason: text.trim() });
    setSaving(false);
    if (!result.success) return setError(result.message || 'Transaksi gagal.');
    onDone(mode === 'pay' ? 'Pembayaran berhasil dicatat.' : 'Refund berhasil dicatat.');
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true">
      <form onSubmit={submit} className="w-full max-w-md space-y-3 rounded-3xl bg-susu p-5 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-lg font-extrabold text-abeto">
              {mode === 'pay' ? (net === 0 ? 'Catat DP / Bayar' : 'Pelunasan') : 'Catat Refund'}
            </h3>
            <p className="text-xs text-abeto/70">
              {reservation.reservation_number} · {reservation.customer_name}
            </p>
          </div>
          <button type="button" onClick={onClose} className="rounded-full p-2 hover:bg-black/10 cursor-pointer" aria-label="Tutup">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
          <div className="rounded-xl bg-white p-2"><p className="text-abeto/60">Total</p><b>{formatRupiah(total)}</b></div>
          <div className="rounded-xl bg-white p-2"><p className="text-abeto/60">Dibayar</p><b>{formatRupiah(net)}</b></div>
          <div className="rounded-xl bg-white p-2"><p className="text-abeto/60">Sisa</p><b>{formatRupiah(remaining)}</b></div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {(['cash', 'qris'] as PaymentMethod[]).map((m) => (
            <button key={m} type="button" onClick={() => setMethod(m)}
              className={`rounded-xl px-3 py-2.5 text-xs font-bold cursor-pointer ${method === m ? 'bg-abeto text-crema' : 'border border-abeto/20 bg-white'}`}>
              {m === 'cash' ? 'Tunai' : 'QRIS'}
            </button>
          ))}
        </div>

        <div>
          <input className={field} inputMode="numeric" value={amount}
            onChange={(e) => { setAmount(e.target.value); setReceived(e.target.value); }} placeholder="Nominal" />
          {mode === 'pay' && (
            <div className="mt-2 flex gap-2">
              {net === 0 && total > 1 && (
                <button type="button" className={btnLine}
                  onClick={() => { const v = String(Math.round(total * 0.5)); setAmount(v); setReceived(v); }}>
                  DP 50%
                </button>
              )}
              <button type="button" className={btnLine}
                onClick={() => { setAmount(String(remaining)); setReceived(String(remaining)); }}>
                {net === 0 ? 'Bayar Penuh' : 'Lunasi Sisa'}
              </button>
            </div>
          )}
        </div>

        {mode === 'pay' && method === 'cash' && (
          <div>
            <input className={field} inputMode="numeric" value={received} onChange={(e) => setReceived(e.target.value)} placeholder="Uang diterima" />
            {Number.isFinite(rec) && rec >= amt && amt > 0 && (
              <p className="mt-1 text-xs text-abeto/70">Kembalian: <b>{formatRupiah(rec - amt)}</b></p>
            )}
          </div>
        )}

        <input className={field} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={mode === 'pay' ? 'Catatan (opsional)' : 'Alasan refund (wajib)'} />

        {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">{error}</p>}

        <button type="submit" disabled={saving} className={btnDark + ' w-full py-3 text-sm'}>
          {saving ? 'Memproses…' : mode === 'pay' ? 'Simpan Pembayaran' : 'Simpan Refund'}
        </button>
      </form>
    </div>
  );
};

/* ---------------------------------------------------------------- Board utama */
interface BoardProps {
  defaultFilter?: string;
  onLoaded?: (list: Reservation[]) => void;
}

const STAT_TILES: { filter: string; label: string; stage: Stage | 'today'; tone: string }[] = [
  { filter: 'today', label: 'Hari Ini', stage: 'today', tone: 'text-abeto' },
  { filter: 'pending', label: 'Perlu Konfirmasi', stage: 'pending', tone: 'text-amber-700' },
  { filter: 'no_dp', label: 'Belum DP', stage: 'no_dp', tone: 'text-red-700' },
  { filter: 'dp', label: 'Sudah DP', stage: 'dp', tone: 'text-blue-700' },
  { filter: 'paid', label: 'Lunas · Menunggu', stage: 'paid', tone: 'text-teal-700' },
  { filter: 'arrived', label: 'Sudah Datang', stage: 'arrived', tone: 'text-emerald-700' },
];

export const ReservationBoard: React.FC<BoardProps> = ({ defaultFilter = 'active', onLoaded }) => {
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  const [list, setList] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [filter, setFilter] = useState(defaultFilter);
  const [search, setSearch] = useState('');
  const [busyId, setBusyId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [moneyModal, setMoneyModal] = useState<{ mode: 'pay' | 'refund'; r: Reservation } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await reservationApi.list();
    if (result.success && result.data) {
      setList(result.data);
      onLoadedRef.current?.(result.data);
    } else {
      setError(result.message || 'Gagal memuat data reservasi.');
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const flash = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice((p) => (p === msg ? null : p)), 3500);
  };

  const changeStatus = async (r: Reservation, status: ReservationStatus, label: string) => {
    let reason = '';
    if (status === 'cancelled') {
      const input = window.prompt('Alasan pembatalan reservasi:');
      if (input === null) return;
      reason = input.trim();
    }
    if (!window.confirm(`${label} untuk ${r.reservation_number}?`)) return;
    setBusyId(r.id);
    const result = await reservationApi.updateStatus(r.id, status, reason, reason);
    setBusyId(null);
    if (!result.success) {
      flash(result.message || 'Gagal mengubah status.');
      return;
    }
    flash('Status reservasi diperbarui.');
    void load();
  };

  const stages = useMemo(() => new Map(list.map((r) => [r.id, getStage(r)])), [list]);
  const today = localDate();

  const matchesFilter = useCallback(
    (r: Reservation, key: string) => {
      const f = FILTERS.find((x) => x.key === key);
      const st = stages.get(r.id)!;
      if (f?.stages && !f.stages.includes(st)) return false;
      if (key === 'today' && r.reservation_date.slice(0, 10) !== today) return false;
      return true;
    },
    [stages, today]
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const f of FILTERS) c[f.key] = list.filter((r) => matchesFilter(r, f.key)).length;
    return c;
  }, [list, matchesFilter]);

  const groups = useMemo(() => {
    const k = search.trim().toLowerCase();
    const rows = list.filter(
      (r) =>
        matchesFilter(r, filter) &&
        (!k ||
          r.customer_name.toLowerCase().includes(k) ||
          r.customer_phone.includes(k) ||
          r.reservation_number.toLowerCase().includes(k))
    );
    const stamp = (r: Reservation) =>
      `${r.reservation_date.slice(0, 10)}T${r.reservation_time.slice(0, 5)}`;
    const history = ['completed', 'cancelled', 'no_show', 'refund', 'all'].includes(filter);
    rows.sort((a, b) => (history ? stamp(b).localeCompare(stamp(a)) : stamp(a).localeCompare(stamp(b))));
    const map = new Map<string, Reservation[]>();
    for (const r of rows) {
      const key = r.reservation_date.slice(0, 10);
      map.set(key, [...(map.get(key) ?? []), r]);
    }
    return [...map.entries()];
  }, [list, filter, search, matchesFilter]);

  const shownCount = groups.reduce((n, [, g]) => n + g.length, 0);

  const toggleExpand = (id: number) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const renderActions = (r: Reservation) => {
    const { net, remaining } = getMoney(r);
    const busy = busyId === r.id;
    const pay = (
      <button key="pay" disabled={busy} className={btnDark} onClick={() => setMoneyModal({ mode: 'pay', r })}>
        {net === 0 ? 'Catat DP / Bayar' : 'Pelunasan'}
      </button>
    );
    switch (r.status) {
      case 'pending_confirmation':
        return (
          <>
            <button disabled={busy} className={btnDark} onClick={() => changeStatus(r, 'confirmed', 'Konfirmasi reservasi')}>Konfirmasi</button>
            <button disabled={busy} className={btnRed} onClick={() => changeStatus(r, 'cancelled', 'Batalkan reservasi')}>Batalkan</button>
          </>
        );
      case 'confirmed':
        return (
          <>
            {remaining > 0 && pay}
            <button disabled={busy} className={btnLine} onClick={() => changeStatus(r, 'arrived', 'Tandai pelanggan datang')}>Datang</button>
            <button disabled={busy} className={btnLine} onClick={() => changeStatus(r, 'no_show', 'Tandai tidak datang')}>Tidak Datang</button>
            <button disabled={busy} className={btnRed} onClick={() => changeStatus(r, 'cancelled', 'Batalkan reservasi')}>Batalkan</button>
          </>
        );
      case 'arrived':
        return remaining > 0 ? pay : (
          <button disabled={busy} className={btnDark} onClick={() => changeStatus(r, 'completed', 'Selesaikan reservasi')}>Selesaikan</button>
        );
      case 'cancelled':
      case 'completed':
        return net > 0 ? (
          <button disabled={busy} className={btnRed} onClick={() => setMoneyModal({ mode: 'refund', r })}>Refund</button>
        ) : null;
      default:
        return null;
    }
  };

  return (
    <div>
      {/* Judul + aksi */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold text-abeto">Reservasi</h2>
          <p className="text-xs text-abeto/70">Semua staf melihat data yang sama, siapa pun yang mencatat.</p>
        </div>
        <div className="flex gap-2">
          <button className={btnLine + ' inline-flex items-center gap-2'} onClick={() => void load()} disabled={loading}>
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} /> Muat Ulang
          </button>
          <button className={btnDark + ' inline-flex items-center gap-2'} onClick={() => setFormOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Catat Reservasi
          </button>
        </div>
      </div>

      {/* Ringkasan */}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        {STAT_TILES.map((t) => (
          <button
            key={t.filter}
            type="button"
            onClick={() => setFilter(t.filter)}
            className={`hiroo-card cursor-pointer p-3.5 text-left transition hover:-translate-y-0.5 ${
              filter === t.filter ? 'ring-2 ring-abeto' : ''
            }`}
          >
            <p className="text-[11px] font-semibold text-abeto/70">{t.label}</p>
            <p className={`mt-1 font-mono-tabular text-2xl font-extrabold ${t.tone}`}>{counts[t.filter] ?? 0}</p>
          </button>
        ))}
      </div>

      {/* Cari + filter */}
      <div className="relative mb-3 max-w-lg">
        <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-abeto/50" />
        <input className={field + ' pl-11'} placeholder="Cari nama, no. HP, atau no. reservasi…" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
        {FILTERS.map((f) => (
          <button key={f.key} onClick={() => setFilter(f.key)}
            className={`shrink-0 rounded-full px-3.5 py-2 text-[11px] font-bold cursor-pointer ${
              filter === f.key ? 'bg-abeto text-crema' : 'border border-abeto/20 bg-white/70 text-abeto'
            }`}>
            {f.label} ({counts[f.key] ?? 0})
          </button>
        ))}
      </div>

      {notice && <div className="mb-4 rounded-2xl bg-abeto px-4 py-3 text-xs font-bold text-crema">{notice}</div>}
      {error && <div role="alert" className="mb-4 rounded-2xl bg-red-50 px-4 py-3 text-xs font-semibold text-red-700">{error}</div>}

      {!loading && !error && shownCount === 0 && (
        <div className="hiroo-card p-10 text-center">
          <CalendarDays className="mx-auto h-9 w-9 text-abeto/35" />
          <p className="mt-3 text-sm font-bold text-abeto">Tidak ada reservasi di kategori ini</p>
        </div>
      )}

      {/* Daftar per tanggal */}
      <div className="space-y-7">
        {groups.map(([day, rows]) => (
          <section key={day}>
            <div className="mb-3 flex items-center gap-3">
              <h3 className="text-sm font-extrabold text-abeto">{dayHeading(day)}</h3>
              <span className="rounded-full bg-abeto/10 px-2.5 py-0.5 font-mono-tabular text-[11px] font-bold text-abeto">
                {rows.length} reservasi
              </span>
              <div className="h-px flex-1 bg-abeto/15" />
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {rows.map((r) => {
                const stage = stages.get(r.id)!;
                const { total, net, remaining } = getMoney(r);
                const pct = total > 0 ? Math.min(100, Math.round((net / total) * 100)) : 0;
                const late = (r.created_at ?? '').slice(0, 10) > r.reservation_date.slice(0, 10);
                const open = expanded.has(r.id);
                const shownItems = open ? r.items : r.items.slice(0, 2);
                const hidden = r.items.length - 2;
                return (
                  <article key={r.id} className="hiroo-card relative flex flex-col overflow-hidden pl-1.5">
                    <span className={`absolute inset-y-0 left-0 w-1.5 ${STAGE[stage].stripe}`} aria-hidden="true" />

                    <div className="flex flex-1 flex-col p-4">
                      {/* Waktu + status */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-mono-tabular text-3xl font-extrabold leading-none text-abeto">
                            {r.reservation_time.slice(0, 5)}
                            <span className="ml-1 text-xs font-bold text-abeto/60">WIB</span>
                          </p>
                          <p className="mt-1 text-[11px] font-semibold text-abeto/60">
                            {r.service_type === 'dine_in' ? 'Makan di Tempat' : 'Dibawa Pulang'}
                          </p>
                        </div>
                        <div className="flex flex-col items-end gap-1">
                          <span className={`rounded-full px-3 py-1.5 text-[11px] font-bold ${STAGE[stage].badge}`}>
                            {STAGE[stage].label}
                          </span>
                          {isOverdue(r) && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 py-0.5 text-[10px] font-bold text-white">
                              <TriangleAlert className="h-3 w-3" /> Terlewat
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Pelanggan */}
                      <div className="mt-3">
                        <h4 className="break-words text-lg font-extrabold leading-tight text-abeto">{r.customer_name}</h4>
                        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-abeto/70">
                          <Phone className="h-3 w-3" /> {r.customer_phone}
                        </p>
                      </div>

                      {/* Menu */}
                      <ul className="mt-3 space-y-0.5 rounded-xl bg-crema/70 px-3 py-2 text-xs">
                        {shownItems.map((it, i) => (
                          <li key={i} className="flex justify-between gap-2">
                            <span className="truncate">{it.quantity}× {it.menu_name}</span>
                            <span className="shrink-0 text-abeto/60">{formatRupiah(num(it.subtotal))}</span>
                          </li>
                        ))}
                        {hidden > 0 && (
                          <li>
                            <button type="button" onClick={() => toggleExpand(r.id)}
                              className="mt-1 inline-flex items-center gap-1 text-[11px] font-bold text-tomate cursor-pointer">
                              {open ? 'Sembunyikan' : `+${hidden} menu lainnya`}
                              <ChevronDown className={`h-3 w-3 transition-transform ${open ? 'rotate-180' : ''}`} />
                            </button>
                          </li>
                        )}
                      </ul>
                      {r.note && <p className="mt-2 text-xs italic text-abeto/70">&ldquo;{r.note}&rdquo;</p>}

                      {/* Pembayaran */}
                      <div className="mt-3">
                        <div className="flex items-baseline justify-between text-[11px]">
                          <span className="text-abeto/60">Dibayar <b className="text-abeto">{formatRupiah(net)}</b> / {formatRupiah(total)}</span>
                          <span className={`font-bold ${remaining === 0 ? 'text-emerald-700' : 'text-red-700'}`}>
                            {remaining === 0 ? 'Lunas' : `Sisa ${formatRupiah(remaining)}`}
                          </span>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-abeto/10">
                          <div className="h-full rounded-full bg-abeto transition-all" style={{ width: `${pct}%` }} />
                        </div>
                      </div>

                      {/* Pencatat */}
                      <p className="mt-3 flex flex-wrap items-center gap-1.5 text-[11px] text-abeto/60">
                        <UserRound className="h-3 w-3" /> {r.reservation_number.slice(-9)} · oleh {r.created_by_name ?? `User #${r.created_by}`}
                        {late && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">dicatat belakangan</span>}
                      </p>
                    </div>

                    {/* Aksi selalu di dasar kartu */}
                    <div className="mt-auto flex min-h-[58px] flex-wrap items-center gap-2 border-t border-abeto/10 bg-white/50 px-4 py-3">
                      {renderActions(r) ?? <span className="text-[11px] text-abeto/50">Tidak ada aksi tersisa.</span>}
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      <ReservationFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        onSaved={(r) => {
          setFormOpen(false);
          flash(`Reservasi ${r.reservation_number} tersimpan. Menunggu Konfirmasi.`);
          void load();
        }}
      />

      {moneyModal && (
        <MoneyModal
          mode={moneyModal.mode}
          reservation={moneyModal.r}
          onClose={() => setMoneyModal(null)}
          onDone={(msg) => {
            setMoneyModal(null);
            flash(msg);
            void load();
          }}
        />
      )}
    </div>
  );
};