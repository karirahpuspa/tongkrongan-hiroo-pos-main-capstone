import React from 'react';
import { Sparkles } from 'lucide-react';

// Halaman Asisten AI.
// Sengaja dikosongkan: tim AI yang akan mengembangkan fitur chatbot di sini.
export const AiAssistantView: React.FC = () => {
  return (
    <div className="mx-auto max-w-[1100px] px-3 sm:px-6 pb-10">
      <div className="hiroo-card flex flex-col items-center gap-3 px-6 py-16 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-abeto text-crema">
          <Sparkles className="h-6 w-6" />
        </div>
        <p className="font-mono-tabular text-[11px] uppercase tracking-widest text-tomate">
          Tongkrongan Hiroo
        </p>
        <h1 className="text-2xl font-extrabold text-abeto">Asisten AI</h1>
        <p className="max-w-md text-sm text-abeto/70">
          Fitur ini sedang dikembangkan oleh tim AI. Segera hadir.
        </p>
      </div>
    </div>
  );
};