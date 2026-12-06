import { api } from './api';

export interface AiMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AiChatReply {
  reply: string;
  /** 'stub' = balasan contoh dari server, 'service' = dijawab layanan AI. */
  mode: 'stub' | 'service';
}

export interface AiStatus {
  mode: 'stub' | 'service';
  connected: boolean;
}

// Pemanggil API Asisten AI (khusus owner). Dipakai oleh AiAssistantView.
export const aiApi = {
  status: () => api.get<AiStatus>('/ai/status'),
  /** history = percakapan sebelumnya (maks. 20 pesan terakhir). */
  chat: (message: string, history: AiMessage[] = []) =>
    api.post<AiChatReply>('/ai/chat', { message, history }),
};
