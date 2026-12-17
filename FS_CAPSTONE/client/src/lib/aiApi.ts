import { api } from './api';

export type AiSkill = 'ringkasan_tren' | 'saran_promo';

export interface AiMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiPeriodRange {
  start_date: string;
  end_date: string;
}

export interface AiChatReply {
  reply: string;
  /** 'stub' = balasan contoh dari server, 'service' = dijawab layanan AI. */
  mode: 'stub' | 'service';
  status: 'answered' | 'redirected_to_dashboard' | 'rejected_out_of_scope';
  intent:
    | 'ringkasan_tren'
    | 'saran_promo'
    | 'omzet_harian'
    | 'redirect_payment_or_shift'
    | 'out_of_scope';
  period: AiPeriodRange | null;
  period_resolution_note: string;
  answer_paragraphs: string[];
  source_label: string;
  data_disclaimer: string;
  fallback_reason: string | null;
  is_synthetic: boolean;
  generation_mode: string;
}

export interface AiStatus {
  mode: 'stub' | 'service';
  connected: boolean;
  model_loaded?: boolean;
  model_mode?: string | null;
}

export interface AiDailyPrediction {
  date: string;
  day_name: string;
  is_weekend: boolean;
  is_live_music: boolean | null;
  predicted_units: number;
}

export interface AiMenuForecast {
  menu_id: number;
  menu_code: string;
  menu_name: string;
  category: string;
  official_price_idr: number;
  predicted_total_units: number;
  daily_predictions: AiDailyPrediction[];
}

export interface AiForecastPayload {
  contract_version: string;
  generated_at: string;
  data_source: string;
  is_synthetic: boolean;
  model_meta: {
    model_name: string;
    model_version: string;
    forecast_horizon_days: number;
    evaluation_metrics: {
      mae_units: number;
      rmse_units: number;
      wape_pct: number;
    };
  };
  menu_forecasts: AiMenuForecast[];
}

// Pemanggil API Asisten AI (khusus owner). Dipakai oleh AiAssistantView.
export const aiApi = {
  status: () => api.get<AiStatus>('/ai/status'),
  /** history = percakapan sebelumnya (maks. 20 pesan terakhir). */
  chat: (
    message: string,
    history: AiMessage[] = [],
    skill: AiSkill | null = null
  ) => api.post<AiChatReply>('/ai/chat', { message, history, skill }),
  forecast: (horizonDays = 5, menuId?: number) => {
    const params = new URLSearchParams({ horizon_days: String(horizonDays) });
    if (menuId !== undefined && Number.isFinite(menuId) && menuId > 0) {
      params.set('menu_id', String(menuId));
    }
    return api.get<AiForecastPayload>(`/ai/forecast?${params.toString()}`);
  },
};
