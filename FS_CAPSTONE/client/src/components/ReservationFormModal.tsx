import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, ArrowRight, Minus, Plus, Search, ShoppingBag, ShoppingCart, Trash2, X } from 'lucide-react';
import { menuApi, reservationApi, type ApiMenu } from '../lib/api';
import type { Reservation, ServiceType } from '../types/pos';
import { formatRupiah } from '../utils/format';
import { MenuArtwork } from './MenuArtwork';

type Category = 'Semua' | ApiMenu['category'];
const CATEGORIES: Category[] = ['Semua', 'Kopi', 'Non-Kopi', 'Makanan', 'Cemilan'];

const dateStr = (offsetDays = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
};

interface Props {
  open: boolean;
  onClose: () => void;
  onSaved: (reservation: Reservation) => void;
}

const inputCls =
  'w-full rounded-xl border border-abeto/25 bg-white px-3.5 py-2 text-sm font-medium text-abeto placeholder:text-[#9A938A] focus:outline-none focus:ring-2 focus:ring-tomate';
const labelCls =
  'block font-mono-tabular text-[10px] font-bold uppercase tracking-wider text-abeto mb-1';

export const ReservationFormModal: React.FC<Props> = ({ open, onClose, onSaved }) => {
  const [menus, setMenus] = useState<ApiMenu[]>([]);
  const [loadingMenus, setLoadingMenus] = useState(false);
  const [qty, setQty] = useState<Record<number, number>>({});
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<Category>('Semua');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [date, setDate] = useState(dateStr());
  const [time, setTime] = useState('18:00');
  const [serviceType, setServiceType] = useState<ServiceType>('dine_in');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Khusus layar kecil: false = pilih menu, true = isi data pelanggan + ringkasan.
  const [detailStep, setDetailStep] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDetailStep(false);
    setQty({});
    setSearch('');
    setCategory('Semua');
    setName('');
    setPhone('');
    setDate(dateStr());
    setTime('18:00');
    setServiceType('dine_in');
    setNote('');
    setError(null);
    let off = false;
    (async () => {
      setLoadingMenus(true);
      const result = await menuApi.list();
      if (off) return;
      setLoadingMenus(false);
      if (result.success && result.data) {
        setMenus(result.data.filter((m) => m.is_active));
      } else {
        setError(result.message || 'Gagal memuat daftar menu.');
      }
    })();
    return () => {
      off = true;
    };
  }, [open]);

  const categoryCounts = useMemo(() => {
    const c: Record<string, number> = { Semua: menus.length };
    for (const m of menus) c[m.category] = (c[m.category] ?? 0) + 1;
    return c;
  }, [menus]);

  const filteredMenus = useMemo(() => {
    const k = search.trim().toLowerCase();
    return menus.filter(
      (m) =>
        (category === 'Semua' || m.category === category) &&
        (!k || m.name.toLowerCase().includes(k) || m.code.toLowerCase().includes(k))
    );
  }, [menus, search, category]);

  const cartRows = useMemo(
    () =>
      menus
        .filter((m) => (qty[m.id] ?? 0) > 0)
        .map((m) => ({
          menu: m,
          quantity: qty[m.id],
          subtotal: Number(m.price) * qty[m.id],
        })),
    [menus, qty]
  );
  const total = cartRows.reduce((s, r) => s + r.subtotal, 0);
  const totalQty = cartRows.reduce((s, r) => s + r.quantity, 0);

  const setQtyFor = (id: number, value: number) =>
    setQty((cur) => ({ ...cur, [id]: Math.min(99, Math.max(0, value)) }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) return setError('Nama pelanggan wajib diisi.');
    if (!/^0[0-9]{8,14}$/.test(phone.trim()))
      return setError('Nomor HP harus diawali 0 dan berisi 9–15 angka.');
    if (!date || !time) return setError('Tanggal dan waktu wajib diisi.');
    if (cartRows.length === 0) return setError('Pilih minimal satu menu.');

    setSaving(true);
    const result = await reservationApi.create({
      customer_name: name.trim(),
      customer_phone: phone.trim(),
      reservation_date: date,
      reservation_time: time,
      service_type: serviceType,
      note: note.trim(),
      items: cartRows.map((r) => ({ menu_id: r.menu.id, quantity: r.quantity })),
    });
    setSaving(false);
    if (!result.success || !result.data) {
      setError(result.message || 'Reservasi gagal disimpan.');
      return;
    }
    onSaved(result.data);
  };

  if (!open) return null;

  const backdated = date < dateStr();

  return createPortal(
    <div
      className="fixed inset-x-0 top-0 z-[60] h-[100dvh] flex items-center justify-center bg-black/60 p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Formulir Reservasi"
    >
      <form
        onSubmit={submit}
        className="flex h-full max-h-full min-h-0 min-w-0 w-full max-w-6xl flex-col sm:h-[94dvh] overflow-hidden rounded-3xl bg-crema shadow-2xl"
      >
        {/* Header */}
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-abeto/15 bg-susu px-5 py-4">
          <div>
            <p className="font-mono-tabular text-[10px] font-bold uppercase tracking-widest text-tomate">
              Tongkrongan Hiroo · Reservasi
            </p>
            <h2 className="mt-0.5 text-xl font-extrabold text-abeto">Catat Reservasi Baru</h2>
            <p className="mt-0.5 hidden text-xs text-abeto/70 sm:block">
              Tersimpan sebagai Menunggu Konfirmasi. Tanggal lampau (maks. 3 hari) dicatat
              sebagai &ldquo;dicatat belakangan&rdquo;.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Tutup"
            className="rounded-full p-2 hover:bg-black/10 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="min-h-0 min-w-0 flex-1 space-y-4 overflow-y-auto overscroll-contain p-2 sm:p-4 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:gap-4 lg:space-y-0 lg:overflow-hidden">
          {/* Kiri: katalog menu */}
          <section
            className={`${detailStep ? 'hidden lg:flex' : 'flex'} min-w-0 flex-col gap-3 lg:min-h-0 lg:overflow-hidden`}
          >
            <div className="relative">
              <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-abeto/50" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nama menu atau kode produk (KOP-01)..."
                className="w-full rounded-full border border-abeto/25 bg-susu py-2.5 pl-10 pr-4 text-sm text-abeto placeholder:text-abeto/50 focus:outline-none focus:ring-2 focus:ring-tomate"
              />
            </div>

            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`shrink-0 whitespace-nowrap rounded-full border border-abeto/25 px-4 py-1.5 text-xs font-bold cursor-pointer transition-colors ${
                    category === cat ? 'bg-abeto text-crema' : 'bg-susu text-abeto hover:bg-white'
                  }`}
                >
                  {cat} ({categoryCounts[cat] ?? 0})
                </button>
              ))}
            </div>

            <div className="min-w-0 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:pr-1">
              {loadingMenus && (
                <p className="py-10 text-center text-sm text-abeto/60">Memuat menu…</p>
              )}
              {!loadingMenus && filteredMenus.length === 0 && (
                <div className="hiroo-card p-10 text-center">
                  <p className="text-sm font-bold text-abeto">Menu tidak ditemukan</p>
                  <p className="mt-1 text-xs text-abeto/70">
                    Coba kata kunci lain atau pilih kategori Semua.
                  </p>
                </div>
              )}
              <div className="grid grid-cols-1 min-[340px]:grid-cols-2 gap-2 sm:gap-4 xl:grid-cols-3">
                {filteredMenus.map((menu) => {
                  const q = qty[menu.id] ?? 0;
                  const unavailable = !menu.is_available;
                  return (
                    <article
                      key={menu.id}
                      className={`hiroo-card min-w-0 flex flex-col justify-between p-2 sm:p-3.5 ${
                        unavailable ? 'opacity-70' : ''
                      } ${q > 0 ? 'ring-2 ring-abeto' : ''}`}
                    >
                      <div>
                        <div className="relative aspect-[16/10] lg:aspect-[4/3] overflow-hidden rounded-xl lg:rounded-2xl border border-abeto/25">
                          <MenuArtwork
                            menu={{
                              name: menu.name,
                              category: menu.category,
                              code: menu.code,
                              image_url: menu.image_url,
                              illustration_key: '',
                            }}
                            className="h-full w-full"
                          />
                          <div className="absolute bottom-2.5 left-2.5 rounded-full border border-abeto/25 bg-white/95 px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold text-abeto">
                            {menu.code}
                          </div>
                          {unavailable ? (
                            <div className="absolute right-2.5 top-2.5 rounded-full border border-abeto/25 bg-[#C93B2B] px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold uppercase text-white">
                              Habis
                            </div>
                          ) : q > 0 ? (
                            <div className="absolute right-2.5 top-2.5 rounded-full bg-abeto px-2.5 py-0.5 font-mono-tabular text-[10px] font-bold text-crema shadow">
                              Dipilih ×{q}
                            </div>
                          ) : null}
                        </div>
                        <div className="mt-2 lg:mt-3">
                          <h3 className="text-xs sm:text-sm font-extrabold leading-snug text-abeto">
                            {menu.name}
                          </h3>
                          <p className="mt-0.5 font-mono-tabular text-sm sm:text-base font-extrabold text-tomate">
                            {formatRupiah(Number(menu.price))}
                          </p>
                          {menu.serving_label && (
                            <p className="mt-1 truncate text-[11px] text-abeto/70">
                              {menu.serving_label}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 lg:mt-3 border-t border-abeto/10 pt-1.5 lg:pt-2.5">
                        {q === 0 ? (
                          <button
                            type="button"
                            disabled={unavailable}
                            onClick={() => setQtyFor(menu.id, 1)}
                            className="hiroo-btn-dark w-full rounded-full px-3 py-2 text-xs font-bold cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
                          >
                            {unavailable ? 'Habis' : '+ Tambah'}
                          </button>
                        ) : (
                          <div className="flex flex-col sm:flex-row items-center justify-between gap-1 sm:gap-2">
                            <div className="inline-flex items-center rounded-full border border-abeto/25 bg-white px-1 py-0.5">
                              <button
                                type="button"
                                onClick={() => setQtyFor(menu.id, q - 1)}
                                aria-label={`Kurangi ${menu.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-zinc-100 cursor-pointer"
                              >
                                <Minus className="h-3 w-3" />
                              </button>
                              <span className="w-8 text-center font-mono-tabular text-xs font-bold">
                                {q}
                              </span>
                              <button
                                type="button"
                                onClick={() => setQtyFor(menu.id, q + 1)}
                                aria-label={`Tambah ${menu.name}`}
                                className="flex h-7 w-7 items-center justify-center rounded-full hover:bg-zinc-100 cursor-pointer"
                              >
                                <Plus className="h-3 w-3" />
                              </button>
                            </div>
                            <span className="font-mono-tabular text-xs font-bold text-abeto">
                              {formatRupiah(Number(menu.price) * q)}
                            </span>
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>

          {/* Kanan: data reservasi + daftar menu terpilih */}
          <aside
            className={`hiroo-card ${detailStep ? 'flex' : 'hidden lg:flex'} flex-col p-4 lg:min-h-0 lg:overflow-hidden`}
          >
            <button
              type="button"
              onClick={() => setDetailStep(false)}
              className="mb-3 inline-flex items-center gap-1 self-start rounded-full border border-abeto/25 bg-white px-3 py-1.5 text-xs font-bold text-abeto cursor-pointer lg:hidden"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Tambah menu lagi
            </button>
            <div className="border-b border-abeto/15 pb-3">
              <p className="font-mono-tabular text-[11px] uppercase tracking-wider text-abeto/70">
                Reservasi Baru
              </p>
              <h3 className="flex items-center gap-2 text-lg font-extrabold text-abeto">
                <ShoppingBag className="h-4 w-4" />
                {totalQty} item dipilih
              </h3>
            </div>

            <div className="mt-3 space-y-2.5">
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Jenis layanan">
                {(
                  [
                    ['dine_in', 'Makan di Sini'],
                    ['takeaway', 'Bawa Pulang'],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={serviceType === value}
                    onClick={() => setServiceType(value)}
                    className={`rounded-xl border px-3 py-2.5 text-xs font-bold cursor-pointer transition-colors ${
                      serviceType === value
                        ? 'border-abeto bg-abeto text-crema'
                        : 'border-abeto/40 bg-white text-abeto hover:border-abeto'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div>
                <label className={labelCls}>
                  Nama Pelanggan <span className="text-[#C93B2B]">*Wajib</span>
                </label>
                <input
                  className={inputCls}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Misal: Budi, Mbak Rina..."
                />
              </div>
              <div>
                <label className={labelCls}>
                  No. HP <span className="text-[#C93B2B]">*Wajib</span>
                </label>
                <input
                  className={inputCls}
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="08xxxxxxxxxx"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={labelCls}>Tanggal</label>
                  <input
                    type="date"
                    className={inputCls}
                    min={dateStr(-3)}
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelCls}>Jam</label>
                  <input
                    type="time"
                    className={inputCls}
                    value={time}
                    onChange={(e) => setTime(e.target.value)}
                  />
                </div>
              </div>
              {backdated && (
                <p className="rounded-lg bg-amber-100 px-3 py-1.5 text-[11px] font-semibold text-amber-800">
                  Tanggal sudah lewat, akan ditandai &ldquo;dicatat belakangan&rdquo;.
                </p>
              )}
              <div>
                <label className={`${labelCls} text-abeto/70`}>Catatan (Opsional)</label>
                <input
                  className={inputCls}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Misal: meja dekat jendela, ulang tahun"
                />
              </div>
            </div>

            {/* Daftar menu terpilih */}
            <div className="mt-3 space-y-2 lg:min-h-[120px] lg:flex-1 lg:overflow-y-auto lg:pr-1">
              {cartRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-abeto/30 bg-white/60 px-4 py-7 text-center text-xs text-abeto/70">
                  Belum ada menu dipilih. Klik <strong>+ Tambah</strong> pada daftar menu.
                </div>
              ) : (
                cartRows.map((row) => (
                  <div
                    key={row.menu.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-abeto/20 bg-white px-3 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold text-abeto">{row.menu.name}</p>
                      <p className="font-mono-tabular text-[11px] text-abeto/70">
                        {formatRupiah(Number(row.menu.price))} × {row.quantity} ={' '}
                        <strong className="text-abeto">{formatRupiah(row.subtotal)}</strong>
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setQtyFor(row.menu.id, row.quantity - 1)}
                        aria-label={`Kurangi ${row.menu.name}`}
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-abeto/25 cursor-pointer"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <span className="w-5 text-center font-mono-tabular text-xs font-bold">
                        {row.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQtyFor(row.menu.id, row.quantity + 1)}
                        aria-label={`Tambah ${row.menu.name}`}
                        className="flex h-6 w-6 items-center justify-center rounded-full border border-abeto/25 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setQtyFor(row.menu.id, 0)}
                        aria-label={`Hapus ${row.menu.name}`}
                        className="ml-1 flex h-6 w-6 items-center justify-center rounded-full text-[#991B1B] hover:bg-[#FDECEC] cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </aside>
        </div>

        {/* Layar kecil, langkah pilih menu: tombol keranjang seperti di kasir */}
        {!detailStep && (
          <div className="shrink-0 border-t border-abeto/15 bg-susu p-2 sm:p-3 lg:hidden">
            {error && (
              <p
                role="alert"
                className="mb-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
              >
                {error}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                setError(null);
                setDetailStep(true);
              }}
              aria-label={`Lanjut reservasi, ${totalQty} item, ${formatRupiah(total)}`}
              className="flex w-full min-w-0 items-center gap-2 rounded-full border border-[#f1e6cf]/70 bg-linear-to-br from-[#2f6b50] via-abeto to-[#0d2319] px-2.5 py-2 text-crema shadow-lg cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-tomate"
            >
              <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10">
                <ShoppingCart className="h-5 w-5" aria-hidden="true" />
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-tomate px-1 text-[10px] font-extrabold leading-none text-white">{totalQty > 99 ? '99+' : totalQty}</span>
              </span>
              <span className="min-w-0 flex-1 text-left">
                <span className="block font-mono-tabular text-[13px] min-[380px]:text-sm font-extrabold leading-tight">{formatRupiah(total)}</span>
              </span>
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-crema px-3 py-2.5 text-xs font-extrabold text-abeto">
                Lanjut <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
            </button>
          </div>
        )}

        {/* Footer */}
        <div
          className={`${detailStep ? 'block' : 'hidden lg:block'} shrink-0 border-t border-abeto/15 bg-susu px-3 py-3 sm:px-5`}
        >
          {error && (
            <p
              role="alert"
              className="mb-2 rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700"
            >
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] text-abeto/70">Total Reservasi ({totalQty} item)</p>
              <p className="whitespace-nowrap font-mono-tabular text-xl font-extrabold text-abeto">
                {formatRupiah(total)}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={saving}
                className="whitespace-nowrap rounded-full border border-abeto/25 bg-white px-4 py-2.5 text-sm font-bold text-abeto cursor-pointer sm:px-5 sm:py-3"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="whitespace-nowrap rounded-full bg-linear-to-b from-[#2f6b50] to-[#0d2319] px-5 py-2.5 text-sm font-bold text-crema cursor-pointer disabled:opacity-50 sm:px-7 sm:py-3"
              >
                {saving ? 'Menyimpan…' : 'Simpan Reservasi'}
              </button>
            </div>
          </div>
        </div>
      </form>
    </div>,
    document.body
  );
};