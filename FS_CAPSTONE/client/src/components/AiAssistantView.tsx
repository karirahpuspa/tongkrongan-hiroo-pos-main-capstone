import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Loader2,
  Send,
  Sparkles,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  aiApi,
  type AiChatReply,
  type AiForecastPayload,
  type AiSkill,
  type AiStatus,
} from '../lib/aiApi';
import { usePos } from '../store/posStore';

const MAX_LENGTH = 2000;
const MAX_CHAT_HISTORY = 30;
const MIN_HORIZON_DAYS = 1;
const MAX_HORIZON_DAYS = 14;

interface ChatHistoryEntry {
  id: string;
  created_at: string;
  question: string;
  skill: AiSkill | null;
  status: AiChatReply['status'];
  intent: AiChatReply['intent'];
  period: AiChatReply['period'];
  period_resolution_note: string;
  answer_paragraphs: string[];
  source_label: string;
  data_disclaimer: string;
  fallback_reason: string | null;
  is_synthetic: boolean;
  generation_mode: string;
  is_error?: boolean;
}

interface AiAssistantViewProps {
  /** Dipertahankan agar kompatibel dengan pemanggil lama. */
  navigation?: React.ReactNode;
}

const SKILL_OPTIONS: Array<{ id: AiSkill; label: string; hint: string }> = [
  {
    id: 'ringkasan_tren',
    label: 'Ringkasan penjualan',
    hint: 'Tambahkan periode atau fokus menu (opsional), lalu klik Tanya...',
  },
  {
    id: 'saran_promo',
    label: 'Saran promo bundling',
    hint: 'Tambahkan hari, periode, atau kategori menu promo (opsional), lalu klik Tanya...',
  },
];

const QUICK_PROMPTS: Array<{
  id: string;
  label: string;
  question: string;
}> = [
  {
    id: 'omzet',
    label: 'Omzet hari ini',
    question: 'Berapa omzet hari ini?',
  },
  {
    id: 'bayar',
    label: 'Tunai & QRIS hari ini',
    question: 'Rincian tunai dan QRIS hari ini',
  },
  {
    id: 'laris',
    label: 'Menu terlaris 30 hari',
    question: 'Menu paling laris 30 hari terakhir?',
  },
  {
    id: 'sepi',
    label: 'Menu paling sepi 30 hari',
    question: 'Menu paling sepi 30 hari terakhir?',
  },
];

const MONTH_SHORT_ID = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'Mei',
  'Jun',
  'Jul',
  'Agu',
  'Sep',
  'Okt',
  'Nov',
  'Des',
];

const INTERNAL_ERROR_PATTERN =
  /(tidak dapat terhubung ke server|pastikan backend|ai_service_url|ds_api_url|ds api|\.joblib|dependensi ml|artefak model|uvicorn|fastapi|gemini_api_key)/i;

function sanitizeError(status: number, message: string | undefined, fallback: string): string {
  if (!message || status === 0 || status >= 500 || INTERNAL_ERROR_PATTERN.test(message)) {
    return fallback;
  }
  return message;
}

function getStorageKey(userId?: string | number): string {
  return `hiroo_ai_chat_history_${userId ?? 'owner'}`;
}

function loadChatHistory(storageKey: string): ChatHistoryEntry[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(-MAX_CHAT_HISTORY) : [];
  } catch {
    return [];
  }
}

function saveChatHistory(storageKey: string, items: ChatHistoryEntry[]): void {
  try {
    window.localStorage.setItem(
      storageKey,
      JSON.stringify(items.slice(-MAX_CHAT_HISTORY))
    );
  } catch {
    // Abaikan kuota penyimpanan lokal yang penuh.
  }
}

function parseIsoParts(isoStr?: string | null): { y: number; m: number; d: number } | null {
  if (!isoStr) return null;
  const match = isoStr.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  return { y, m, d };
}

function formatPeriodRangeLabel(
  startIso?: string | null,
  endIso?: string | null
): string | null {
  const s = parseIsoParts(startIso);
  const e = parseIsoParts(endIso);
  if (!s || !e) return null;

  if (s.y === e.y && s.m === e.m && s.d === e.d) {
    return `${s.d} ${MONTH_SHORT_ID[s.m - 1]} ${s.y}`;
  }
  if (s.y === e.y && s.m === e.m) {
    return `${s.d} – ${e.d} ${MONTH_SHORT_ID[e.m - 1]} ${e.y}`;
  }
  if (s.y === e.y) {
    return `${s.d} ${MONTH_SHORT_ID[s.m - 1]} – ${e.d} ${MONTH_SHORT_ID[e.m - 1]} ${e.y}`;
  }
  return `${s.d} ${MONTH_SHORT_ID[s.m - 1]} ${s.y} – ${e.d} ${MONTH_SHORT_ID[e.m - 1]} ${e.y}`;
}

function getContextLabel(item: ChatHistoryEntry): string | null {
  if (item.is_error) return 'Gagal memuat respons';
  if (item.status === 'redirected_to_dashboard') return 'Dialihkan ke Rekap Shift';
  if (item.status === 'rejected_out_of_scope') {
    return item.generation_mode === 'validation_error'
      ? 'Tanggal tidak valid'
      : 'Pertanyaan di luar cakupan bisnis Hiroo';
  }
  const rangeLabel = formatPeriodRangeLabel(
    item.period?.start_date,
    item.period?.end_date
  );
  return rangeLabel ? `Data: ${rangeLabel}` : null;
}

export const AiAssistantView: React.FC<AiAssistantViewProps> = ({ navigation }) => {
  const { menus, currentUser } = usePos();
  const storageKey = useMemo(() => getStorageKey(currentUser?.id), [currentUser?.id]);

  // State Chat (Tanya Laporan Hiroo)
  const [history, setHistory] = useState<ChatHistoryEntry[]>(() =>
    loadChatHistory(storageKey)
  );
  const [question, setQuestion] = useState('');
  const [activeSkill, setActiveSkill] = useState<AiSkill | null>(null);
  const [inputError, setInputError] = useState<string | null>(null);
  const [isAsking, setIsAsking] = useState(false);
  const [status, setStatus] = useState<AiStatus | 'error' | null>(null);

  // State Forecast (Perkiraan Kebutuhan Stok)
  const activeMenus = useMemo(
    () => menus.filter((m) => m.is_active),
    [menus]
  );
  const [selectedMenuId, setSelectedMenuId] = useState<string>('');
  const [horizonInput, setHorizonInput] = useState<string>('5');
  const [forecast, setForecast] = useState<AiForecastPayload | null>(null);
  const [forecastLoading, setForecastLoading] = useState(false);
  const [forecastError, setForecastError] = useState<string | null>(null);

  const mounted = useRef(true);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    setHistory(loadChatHistory(storageKey));
  }, [storageKey]);

  useEffect(() => {
    saveChatHistory(storageKey, history);
  }, [storageKey, history]);

  useEffect(() => {
    if (!selectedMenuId && activeMenus.length > 0) {
      setSelectedMenuId(activeMenus[0].id);
    }
  }, [activeMenus, selectedMenuId]);

  useEffect(() => {
    mounted.current = true;
    aiApi.status().then((res) => {
      if (!mounted.current) return;
      setStatus(res.success && res.data ? res.data : 'error');
    });
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'end' });
  }, [history, isAsking]);

  const toggleSkill = (skill: AiSkill) => {
    setActiveSkill((prev) => (prev === skill ? null : skill));
    setInputError(null);
    inputRef.current?.focus();
  };

  const handleSubmit = useCallback(
    async (
      rawQuestion: string,
      skill: AiSkill | null = null,
      displayQuestionOverride?: string
    ) => {
      if (isAsking) return;
      const trimmed = rawQuestion.trim();

      if (!skill && !trimmed) {
        setInputError('Pilih topik cepat atau tulis pertanyaan laporan terlebih dahulu.');
        return;
      }
      if (trimmed.length > MAX_LENGTH) {
        setInputError(`Pertanyaan maksimal ${MAX_LENGTH} karakter.`);
        return;
      }

      setInputError(null);
      setIsAsking(true);

      const selectedSkillOption = skill
        ? SKILL_OPTIONS.find((item) => item.id === skill)
        : undefined;

      const displayQuestion =
        displayQuestionOverride ??
        (selectedSkillOption
          ? trimmed
            ? `${selectedSkillOption.label}: ${trimmed}`
            : selectedSkillOption.label
          : trimmed);

      const apiHistory = history
        .filter((item) => !item.is_error)
        .slice(-20)
        .map((item) => ({
          role: 'assistant' as const,
          content: item.answer_paragraphs.join('\n\n'),
        }));

      const res = await aiApi.chat(trimmed, apiHistory, skill);
      if (!mounted.current) return;

      if (res.success && res.data) {
        const d = res.data;
        const paragraphs =
          Array.isArray(d.answer_paragraphs) && d.answer_paragraphs.length > 0
            ? d.answer_paragraphs
            : [d.reply];

        const entry: ChatHistoryEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          created_at: new Date().toISOString(),
          question: displayQuestion,
          skill,
          status: d.status ?? 'answered',
          intent: d.intent ?? 'ringkasan_tren',
          period: d.period ?? null,
          period_resolution_note: d.period_resolution_note ?? '',
          answer_paragraphs: paragraphs,
          source_label: d.source_label ?? '',
          data_disclaimer: d.data_disclaimer ?? '',
          fallback_reason: d.fallback_reason ?? null,
          is_synthetic: Boolean(d.is_synthetic),
          generation_mode: d.generation_mode ?? d.mode,
        };
        setHistory((prev) => [...prev, entry].slice(-MAX_CHAT_HISTORY));
        setActiveSkill(null);
        if (!displayQuestionOverride) {
          setQuestion('');
        }
        if (d.mode === 'service') {
          setStatus((prev) =>
            prev && prev !== 'error' ? { ...prev, connected: true } : prev
          );
        }
      } else {
        const entry: ChatHistoryEntry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          created_at: new Date().toISOString(),
          question: displayQuestion,
          skill,
          status: 'answered',
          intent: 'ringkasan_tren',
          period: null,
          period_resolution_note: '',
          answer_paragraphs: [
            sanitizeError(
              res.status,
              res.message,
              'Asisten AI tidak dapat menjawab saat ini. Silakan coba lagi.'
            ),
          ],
          source_label: '',
          data_disclaimer: '',
          fallback_reason: null,
          is_synthetic: false,
          generation_mode: 'service_unavailable',
          is_error: true,
        };
        setHistory((prev) => [...prev, entry].slice(-MAX_CHAT_HISTORY));
      }

      setIsAsking(false);
      inputRef.current?.focus();
    },
    [history, isAsking]
  );

  const handleClearHistory = () => {
    setHistory([]);
    setInputError(null);
    try {
      window.localStorage.removeItem(storageKey);
    } catch {
      // Abaikan
    }
    inputRef.current?.focus();
  };

  const handlePredict = async () => {
    if (forecastLoading) return;

    const menuIdNum = Number(selectedMenuId);
    if (!Number.isInteger(menuIdNum) || menuIdNum <= 0) {
      setForecastError('Pilih menu terlebih dahulu.');
      return;
    }

    const days = Number(horizonInput);
    if (!Number.isInteger(days) || days < MIN_HORIZON_DAYS || days > MAX_HORIZON_DAYS) {
      setForecastError(
        `Jumlah hari prediksi harus antara ${MIN_HORIZON_DAYS} sampai ${MAX_HORIZON_DAYS} hari.`
      );
      return;
    }

    setForecastError(null);
    setForecastLoading(true);

    const res = await aiApi.forecast(days, menuIdNum);
    if (!mounted.current) return;

    if (res.success && res.data) {
      setForecast(res.data);
    } else {
      setForecastError(
        sanitizeError(
          res.status,
          res.message,
          'Perkiraan kebutuhan stok belum dapat dimuat saat ini.'
        )
      );
    }

    setForecastLoading(false);
  };

  const selectedForecastMenu = useMemo(() => {
    if (!forecast || forecast.menu_forecasts.length === 0) return null;
    const menuIdNum = Number(selectedMenuId);
    return (
      forecast.menu_forecasts.find((m) => m.menu_id === menuIdNum) ??
      forecast.menu_forecasts[0]
    );
  }, [forecast, selectedMenuId]);

  const activeSkillOption = activeSkill
    ? SKILL_OPTIONS.find((item) => item.id === activeSkill)
    : undefined;

  const isSimulationMode = forecast
    ? forecast.is_synthetic
    : history[history.length - 1]?.is_synthetic ?? false;

  const statusLabel =
    status === null
      ? 'Memeriksa...'
      : status === 'error'
      ? 'Tidak tersedia'
      : status.connected
      ? 'Terhubung'
      : 'Belum terhubung';

  const statusDot =
    status === null
      ? 'bg-abeto/30'
      : status === 'error'
      ? 'bg-[#C93B2B]'
      : status.connected
      ? 'bg-[#2f9e6b]'
      : 'bg-[#E0A526]';

  const overLimit = question.length > MAX_LENGTH;
  const canSend =
    (question.trim().length > 0 || activeSkill !== null) && !overLimit && !isAsking;

  return (
    <>
      {navigation}
      <div className="no-print mx-auto max-w-[1400px] px-3 sm:px-6 pb-8 space-y-5 overflow-x-hidden">
        {/* Header Status */}
        <div className="hiroo-card p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-abeto shrink-0" />
              <h1 className="text-lg sm:text-xl font-extrabold text-abeto break-words">
                Asisten AI Bisnis Hiroo
              </h1>
            </div>
            <p className="mt-0.5 text-xs text-abeto/70">
              Khusus Owner · Analisis penjualan, saran promo bundling, dan perkiraan kebutuhan stok.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isSimulationMode && (
              <span className="inline-flex items-center rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-800">
                Mode Data Simulasi
              </span>
            )}
            <span className="inline-flex items-center gap-1.5 rounded-full border border-abeto/25 bg-white px-3 py-1 text-[11px] font-semibold text-abeto">
              <span className={`h-2 w-2 rounded-full ${statusDot}`} />
              {statusLabel}
            </span>
          </div>
        </div>

        {/* Grid 12 Kolom: Kiri Tanya Laporan Hiroo, Kanan Perkiraan Kebutuhan Stok */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch min-w-0">
          {/* Kolom Kiri (7/12): Tanya Laporan Hiroo */}
          <section
            aria-label="Tanya Laporan Hiroo"
            className="lg:col-span-7 min-w-0 hiroo-card overflow-hidden flex flex-col"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-abeto/10 bg-susu flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-abeto">
                  Tanya Laporan Hiroo
                </h2>
                <p className="text-[11px] text-abeto/65">
                  Tanyakan omzet, menu terlaris, atau ide paket promo
                </p>
              </div>
              <button
                type="button"
                onClick={handleClearHistory}
                disabled={history.length === 0 || isAsking}
                className="inline-flex items-center gap-1.5 rounded-full border border-abeto/25 bg-white px-3 py-1 text-[11px] font-bold text-abeto hover:bg-crema/70 disabled:opacity-45 cursor-pointer shrink-0"
              >
                <Trash2 className="h-3 w-3" />
                <span>Bersihkan chat</span>
              </button>
            </div>

            {/* Area Percakapan */}
            <div
              aria-live="polite"
              className="flex-1 px-4 py-4 sm:px-5 min-h-[300px] max-h-[500px] overflow-y-auto space-y-4 bg-white/40"
            >
              {history.length === 0 ? (
                <div className="min-h-[260px] flex flex-col items-center justify-center text-center px-2 sm:px-4 gap-4">
                  <div className="flex h-11 w-11 items-center justify-center rounded-full bg-abeto text-crema">
                    <Sparkles className="h-5 w-5" />
                  </div>
                  <p className="text-xs sm:text-sm text-abeto/75 max-w-md leading-relaxed">
                    Mulai dengan memilih topik cepat di bawah atau tulis pertanyaan laporan Anda.
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-md">
                    {QUICK_PROMPTS.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={isAsking}
                        onClick={() => {
                          setActiveSkill(null);
                          void handleSubmit(item.question, null, item.question);
                        }}
                        className="rounded-xl border border-abeto/20 bg-susu px-3.5 py-2.5 text-xs font-semibold text-abeto hover:border-abeto/40 hover:bg-white cursor-pointer disabled:opacity-50 text-left transition-colors"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                history.map((item) => {
                  const contextLabel = getContextLabel(item);
                  const isFallback = item.generation_mode === 'fallback_template';

                  return (
                    <div key={item.id} className="space-y-2">
                      <div className="flex justify-end">
                        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-abeto px-4 py-2.5 text-xs sm:text-sm font-medium text-crema break-words">
                          {item.question}
                        </div>
                      </div>

                      <div className="flex flex-col items-start">
                        <div
                          className={`max-w-[92%] rounded-2xl rounded-bl-md border px-4 py-3 text-xs sm:text-sm space-y-1.5 break-words ${
                            item.is_error
                              ? 'border-[#C93B2B]/40 bg-[#FDECEC] text-[#991B1B]'
                              : 'border-abeto/15 bg-white text-abeto'
                          }`}
                        >
                          {contextLabel && (
                            <p className="text-[11px] font-bold text-abeto/60">
                              {contextLabel}
                            </p>
                          )}
                          {item.answer_paragraphs.map((p, idx) => (
                            <p key={idx} className="leading-relaxed break-words">
                              {p}
                            </p>
                          ))}
                          {isFallback && !item.is_error && (
                            <p className="text-[11px] text-abeto/60 pt-1">
                              Ringkasan dihitung otomatis dari data laporan.
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}

              {isAsking && (
                <div
                  className="mr-auto inline-flex items-center gap-2 rounded-2xl rounded-bl-md border border-abeto/15 bg-white px-4 py-2.5 text-xs text-abeto/75"
                  role="status"
                  aria-label="Asisten sedang memproses"
                >
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-abeto" />
                  <span>Memproses pertanyaan laporan...</span>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Composer */}
            <div className="p-3.5 sm:p-4 border-t border-abeto/10 bg-susu/80 space-y-2.5">
              {/* Baris Skill AI */}
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Skill AI">
                {SKILL_OPTIONS.map((sk) => {
                  const active = activeSkill === sk.id;
                  return (
                    <button
                      key={sk.id}
                      type="button"
                      disabled={isAsking}
                      aria-pressed={active}
                      onClick={() => toggleSkill(sk.id)}
                      className={`rounded-full border px-3 py-1 text-xs font-bold transition-colors cursor-pointer disabled:opacity-50 ${
                        active
                          ? 'border-abeto bg-abeto text-crema'
                          : 'border-abeto/25 bg-[#EEF6E4] text-abeto hover:bg-[#e1eed0]'
                      }`}
                    >
                      {sk.label}
                      {active ? ' ✕' : ''}
                    </button>
                  );
                })}
              </div>

              {/* Input Prompt + Tombol Tanya */}
              <div className="flex items-end gap-2 rounded-2xl border border-abeto/25 bg-white px-3 py-2 focus-within:ring-2 focus-within:ring-tomate">
                <textarea
                  ref={inputRef}
                  id="ai-question-input"
                  name="question"
                  aria-label="Pertanyaan laporan bisnis"
                  rows={2}
                  value={question}
                  disabled={isAsking}
                  onChange={(e) => {
                    setQuestion(e.target.value);
                    setInputError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault();
                      void handleSubmit(question, activeSkill);
                    }
                  }}
                  placeholder={
                    activeSkillOption
                      ? activeSkillOption.hint
                      : 'Tulis pertanyaan laporan, mis. menu paling sepi minggu lalu...'
                  }
                  className="flex-1 min-w-0 resize-none bg-transparent py-1 text-xs sm:text-sm text-abeto placeholder:text-[#9A938A] focus:outline-none disabled:opacity-60"
                />
                <button
                  type="button"
                  disabled={!canSend}
                  onClick={() => void handleSubmit(question, activeSkill)}
                  className="hiroo-btn-dark inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-bold shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {isAsking ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>{isAsking ? 'Mengirim...' : 'Tanya'}</span>
                </button>
              </div>

              {inputError && (
                <p className="text-xs font-semibold text-[#991B1B]">{inputError}</p>
              )}

              {/* Baris Contoh Pertanyaan saat sudah ada riwayat chat */}
              {history.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-0.5" aria-label="Contoh pertanyaan">
                  {QUICK_PROMPTS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      disabled={isAsking}
                      onClick={() => {
                        setActiveSkill(null);
                        void handleSubmit(item.question, null, item.question);
                      }}
                      className="rounded-full border border-abeto/20 bg-white px-2.5 py-1 text-[11px] font-medium text-abeto hover:border-abeto/45 hover:bg-crema/60 cursor-pointer disabled:opacity-50"
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Kolom Kanan (5/12): Perkiraan Kebutuhan Stok */}
          <section
            aria-label="Perkiraan Kebutuhan Stok"
            className="lg:col-span-5 min-w-0 hiroo-card overflow-hidden flex flex-col"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-abeto/10 bg-susu flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <TrendingUp className="h-4 w-4 text-abeto shrink-0" />
                <h2 className="text-sm font-extrabold text-abeto truncate">
                  Perkiraan Kebutuhan Stok
                </h2>
              </div>
            </div>

            <div className="p-4 sm:p-5 flex-1 flex flex-col gap-5 bg-white/40">
              {/* Baris Kontrol: Pilih menu | Prediksi (hari) | Tombol Prediksi */}
              <div className="flex flex-wrap sm:flex-nowrap items-end gap-2.5">
                <div className="flex-1 min-w-[160px]">
                  <label
                    htmlFor="forecast-menu-select"
                    className="block text-xs font-bold text-abeto/85 mb-1.5"
                  >
                    Pilih menu
                  </label>
                  <select
                    id="forecast-menu-select"
                    value={selectedMenuId}
                    disabled={forecastLoading || activeMenus.length === 0}
                    onChange={(e) => {
                      setSelectedMenuId(e.target.value);
                      setForecastError(null);
                    }}
                    className="w-full rounded-xl border border-abeto/20 bg-white px-3 py-2 text-sm text-abeto focus:outline-none focus:ring-2 focus:ring-tomate disabled:opacity-60"
                  >
                    {activeMenus.length === 0 ? (
                      <option value="">Memuat daftar menu...</option>
                    ) : (
                      activeMenus.map((menu) => (
                        <option key={menu.id} value={menu.id}>
                          {menu.name}
                        </option>
                      ))
                    )}
                  </select>
                </div>

                <div className="w-28 shrink-0">
                  <label
                    htmlFor="forecast-horizon-input"
                    className="block text-xs font-bold text-abeto/85 mb-1.5"
                  >
                    Prediksi (hari)
                  </label>
                  <input
                    id="forecast-horizon-input"
                    type="number"
                    min={MIN_HORIZON_DAYS}
                    max={MAX_HORIZON_DAYS}
                    value={horizonInput}
                    disabled={forecastLoading}
                    onChange={(e) => {
                      setHorizonInput(e.target.value);
                      setForecastError(null);
                    }}
                    className="w-full rounded-xl border border-abeto/20 bg-white px-3 py-2 text-sm font-mono-tabular text-abeto focus:outline-none focus:ring-2 focus:ring-tomate disabled:opacity-60"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => void handlePredict()}
                  disabled={forecastLoading || !selectedMenuId}
                  className="hiroo-btn-dark inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-sm font-bold shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {forecastLoading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  <span>Prediksi</span>
                </button>
              </div>

              {forecastError && (
                <div className="rounded-xl border border-[#C93B2B]/35 bg-[#FDECEC] px-3.5 py-2.5 text-xs font-semibold text-[#991B1B]">
                  {forecastError}
                </div>
              )}

              {/* Sebelum tombol Prediksi ditekan */}
              {!forecast && !forecastLoading && !forecastError && (
                <div className="flex-1 flex flex-col items-center justify-center rounded-2xl border border-dashed border-abeto/20 bg-susu/50 px-4 py-8 text-center">
                  <p className="text-xs sm:text-sm text-abeto/70 max-w-xs leading-relaxed">
                    Pilih menu dan jumlah hari (1–14), lalu tekan{' '}
                    <span className="font-bold text-abeto">Prediksi</span> untuk
                    melihat estimasi penjualan harian.
                  </p>
                </div>
              )}

              {forecastLoading && !forecast && (
                <div className="flex-1 flex items-center justify-center gap-2 py-8 text-xs text-abeto/75">
                  <Loader2 className="h-4 w-4 animate-spin text-abeto" />
                  <span>Menghitung perkiraan kebutuhan stok...</span>
                </div>
              )}

              {/* Hasil Prediksi */}
              {forecast && selectedForecastMenu && (
                <div className="space-y-2.5">
                  <div>
                    <h3 className="text-base font-extrabold text-abeto">
                      Hasil prediksi
                    </h3>
                    <p className="text-xs sm:text-sm text-abeto/80 mt-0.5">
                      {selectedForecastMenu.menu_name} ({forecast.model_meta.forecast_horizon_days} hari ke depan)
                    </p>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-abeto/15 bg-white">
                    <table className="w-full text-left text-xs sm:text-sm border-collapse">
                      <thead>
                        <tr className="border-b border-abeto/15 bg-susu/70 text-abeto">
                          <th className="py-2.5 px-3 font-bold">Tanggal</th>
                          <th className="py-2.5 px-3 font-bold">
                            Estimasi terjual (porsi)
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {selectedForecastMenu.daily_predictions.map((row) => (
                          <tr
                            key={row.date}
                            className="border-b border-abeto/10 last:border-b-0"
                          >
                            <td className="py-2.5 px-3 font-mono-tabular text-abeto/90">
                              {row.date}
                            </td>
                            <td className="py-2.5 px-3 font-mono-tabular font-semibold text-abeto">
                              {Math.round(row.predicted_units)} porsi
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </>
  );
};
