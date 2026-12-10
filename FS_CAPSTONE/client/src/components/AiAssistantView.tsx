import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowUp, RotateCcw, Sparkles } from 'lucide-react';
import { aiApi, type AiMessage, type AiStatus } from '../lib/aiApi';

// Halaman Asisten AI (khusus owner).
// Tampilan sengaja sederhana: satu kartu percakapan, mengikuti gaya halaman lain.

const MAX_LENGTH = 2000;

// false = setiap pertanyaan diproses terpisah (perilaku saat ini).
// true  = riwayat percakapan ikut dikirim ke layanan AI (maks. 20 pesan terakhir).
const USE_HISTORY = false;

// Menghitung periode berdasarkan kalender WIB (UTC+7), saat tombol ditekan.
const getWibDate = (offset = 0, now = Date.now()) => {
  const date = new Date(now + 7 * 60 * 60 * 1000);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
};

const SUGGESTIONS: { label: string; prompt: (now: number) => string }[] = [
  {
    label: 'Ringkasan penjualan',
    prompt: (now) =>
      `Berikan ringkasan penjualan periode ${getWibDate(-6, now)} sampai ${getWibDate(0, now)}.`,
  },
  {
    label: 'Menu terlaris',
    prompt: (now) =>
      `Menu apa yang paling laris pada periode ${getWibDate(-6, now)} sampai ${getWibDate(0, now)}?`,
  },
  {
    label: 'Strategi promo',
    prompt: (now) =>
      `Beri rekomendasi promo bundling untuk menu Hiroo berdasarkan penjualan periode ${getWibDate(-29, now)} sampai ${getWibDate(0, now)}.`,
  },
  {
    label: 'Prediksi permintaan',
    prompt: (now) =>
      `Prediksi kebutuhan porsi menu untuk 7 hari ke depan, berdasarkan data penjualan periode ${getWibDate(-29, now)} sampai ${getWibDate(0, now)}.`,
  },
];

type ChatItem = {
  id: number;
  role: 'user' | 'assistant' | 'error';
  content: string;
};

interface AiAssistantViewProps {
  /** Dipertahankan agar kompatibel dengan App versi lama. Jika diberikan, ditampilkan di atas. */
  navigation?: React.ReactNode;
}

export const AiAssistantView: React.FC<AiAssistantViewProps> = ({ navigation }) => {
  const [items, setItems] = useState<ChatItem[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<AiStatus | 'error' | null>(null);

  const nextId = useRef(1);
  const mounted = useRef(true);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    mounted.current = true;
    let off = false;
    aiApi.status().then((res) => {
      if (off) return;
      setStatus(res.success && res.data ? res.data : 'error');
    });
    return () => {
      off = true;
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [items, loading]);

  const resizeInput = () => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  };

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || text.length > MAX_LENGTH || loading) return;

      const history: AiMessage[] = USE_HISTORY
        ? items
            .filter((m): m is ChatItem & { role: 'user' | 'assistant' } => m.role !== 'error')
            .slice(-20)
            .map((m) => ({ role: m.role, content: m.content }))
        : [];

      setItems((prev) => [...prev, { id: nextId.current++, role: 'user', content: text }]);
      setInput('');
      requestAnimationFrame(resizeInput);
      setLoading(true);

      const res = await aiApi.chat(text, history);
      if (!mounted.current) return;

      const reply = res.success ? res.data?.reply : undefined;
      setItems((prev) => [
        ...prev,
        reply
          ? { id: nextId.current++, role: 'assistant', content: reply }
          : {
              id: nextId.current++,
              role: 'error',
              content: res.message || 'Asisten AI tidak dapat menjawab saat ini. Coba lagi.',
            },
      ]);
      setLoading(false);
      inputRef.current?.focus();
    },
    [items, loading]
  );

  const reset = () => {
    setItems([]);
    setInput('');
    requestAnimationFrame(resizeInput);
    inputRef.current?.focus();
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(input);
    }
  };

  const statusLabel =
    status === null
      ? 'Memeriksa...'
      : status === 'error'
      ? 'Tidak tersedia'
      : status.connected
      ? 'Terhubung'
      : 'Mode contoh';
  const statusDot =
    status === null
      ? 'bg-abeto/30'
      : status === 'error'
      ? 'bg-[#C93B2B]'
      : status.connected
      ? 'bg-[#2f9e6b]'
      : 'bg-[#E0A526]';

  const overLimit = input.length > MAX_LENGTH;
  const canSend = input.trim().length > 0 && !overLimit && !loading;

  return (
    <>
      {navigation}
      <div className="mx-auto flex h-[calc(100dvh-196px)] min-h-[440px] w-full max-w-[860px] flex-col px-3 sm:px-6">
        {/* Judul */}
        <div className="flex flex-wrap items-end justify-between gap-3 pb-3">
          <div>
            <h1 className="text-xl font-extrabold text-abeto sm:text-2xl">Asisten AI</h1>
            <p className="text-xs text-abeto/70">
              Khusus Owner · Jawaban dibuat AI, periksa kembali angka penting.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-abeto/30 bg-susu px-3 py-1 text-[11px] font-semibold text-abeto">
              <span className={`h-1.5 w-1.5 rounded-full ${statusDot}`} />
              {statusLabel}
            </span>
            {items.length > 0 && (
              <button
                type="button"
                onClick={reset}
                className="inline-flex items-center gap-1.5 rounded-full border border-abeto/25 bg-white px-3 py-1 text-[11px] font-bold text-abeto hover:bg-crema cursor-pointer"
              >
                <RotateCcw className="h-3 w-3" />
                Percakapan baru
              </button>
            )}
          </div>
        </div>

        {/* Kartu percakapan */}
        <div className="hiroo-card flex min-h-0 flex-1 flex-col overflow-hidden">
          <div
            className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6"
            aria-live="polite"
          >
            {items.length === 0 && !loading ? (
              <div className="flex h-full flex-col items-center justify-center text-center">
                <div className="flex h-11 w-11 items-center justify-center rounded-full bg-abeto text-crema">
                  <Sparkles className="h-5 w-5" />
                </div>
                <h2 className="mt-3 text-lg font-bold text-abeto">Apa yang ingin Anda ketahui?</h2>
                <p className="mt-1 max-w-sm text-sm text-abeto/70">
                  Pilih salah satu pertanyaan di bawah atau tulis sendiri.
                </p>
                <div className="mt-5 grid w-full max-w-md grid-cols-1 gap-2 sm:grid-cols-2">
                  {SUGGESTIONS.map((s) => (
                    <button
                      key={s.label}
                      type="button"
                      onClick={() => void send(s.prompt(Date.now()))}
                      className="rounded-2xl border border-abeto/20 bg-susu px-4 py-2.5 text-left text-sm font-semibold text-abeto hover:bg-white cursor-pointer"
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {items.map((m) => (
                  <div
                    key={m.id}
                    className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                      m.role === 'user'
                        ? 'ml-auto rounded-br-md bg-abeto text-crema'
                        : m.role === 'error'
                        ? 'mr-auto rounded-bl-md border border-[#C93B2B]/40 bg-[#FDECEC] text-[#991B1B]'
                        : 'mr-auto rounded-bl-md border border-abeto/15 bg-susu text-abeto'
                    }`}
                  >
                    {m.content}
                  </div>
                ))}
                {loading && (
                  <div
                    className="mr-auto flex items-center gap-1.5 rounded-2xl rounded-bl-md border border-abeto/15 bg-susu px-4 py-3"
                    role="status"
                    aria-label="Asisten sedang menjawab"
                  >
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-abeto/60" />
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-abeto/60 [animation-delay:150ms]" />
                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-abeto/60 [animation-delay:300ms]" />
                  </div>
                )}
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Kotak ketik */}
          <div className="border-t border-abeto/10 bg-susu/60 p-3 sm:p-4">
            <div className="flex items-end gap-2 rounded-2xl border border-abeto/25 bg-white px-3 py-2 focus-within:ring-2 focus-within:ring-tomate">
              <textarea
                ref={inputRef}
                value={input}
                rows={1}
                onChange={(e) => {
                  setInput(e.target.value);
                  resizeInput();
                }}
                onKeyDown={onKeyDown}
                placeholder="Tanyakan sesuatu tentang bisnis Hiroo..."
                aria-label="Pertanyaan untuk Asisten AI"
                className="max-h-[140px] min-h-[24px] flex-1 resize-none bg-transparent py-1 text-sm text-abeto placeholder:text-[#9A938A] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void send(input)}
                disabled={!canSend}
                aria-label="Kirim"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-linear-to-b from-[#2f6b50] to-[#0d2319] text-crema cursor-pointer disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-1.5 flex items-center justify-between px-1 text-[10px] text-abeto/60">
              <span className="hidden sm:inline">Enter untuk kirim · Shift+Enter baris baru</span>
              <span className={`ml-auto font-mono-tabular ${overLimit ? 'font-bold text-[#C93B2B]' : ''}`}>
                {input.length}/{MAX_LENGTH}
              </span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
};