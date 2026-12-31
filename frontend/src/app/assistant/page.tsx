'use client';

import React, { useState } from 'react';
import { Bot, CheckCircle2, Loader2, Send, Sparkles } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { apiFetch } from '@/lib/api';
import { getTodayLocalDate } from '@/lib/date';

interface ExecutedAction {
  type: 'log_water' | 'log_meal' | 'log_activity' | 'log_weight';
  label: string;
  detail: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  executedActions?: ExecutedAction[];
}

const SUGGESTIONS = [
  '1.5 glass paani piya, water intake mein add karo',
  'Aaj ka total burn, intake aur calorie profit batao',
  'Lunch ke baad 10 min walk kiya, add kar do',
  'High-protein vegetarian dinner idea do',
];

export default function AssistantPage() {
  const { user } = useAuth();
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        'Hi! Main aapka AI Fitness Assistant hoon. Ab aap seedha chat mein paani, khana, walk/workout ya weight log karwa sakte ho (e.g. "1.5 glass paani add karo") — aur apne daily burn, profit & trends bhi pooch sakte ho!',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setError(null);
    const nextHistory = [...messages, { role: 'user' as const, content: trimmed }];
    setMessages(nextHistory);
    setInput('');
    setLoading(true);
    try {
      const res = await apiFetch<{ reply: string; executedActions?: ExecutedAction[] }>(
        '/api/v1/assistant/chat',
        {
          method: 'POST',
          body: JSON.stringify({
            message: trimmed,
            localDate: getTodayLocalDate(),
            history: messages.slice(-10).map((m) => ({ role: m.role, content: m.content })),
          }),
        },
      );
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.reply,
          executedActions: res.executedActions ?? [],
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-[calc(100vh-11rem)] flex-col space-y-4 lg:h-[calc(100vh-5rem)]">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight text-slate-900">
          AI Fitness Assistant <Sparkles className="h-5 w-5 text-brand-600" />
        </h1>
        <p className="text-xs text-slate-500">
          Chat se seedha water, meals, workouts &amp; weight save karo — ya apne stats poochho.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {SUGGESTIONS.map((s) => (
          <button
            key={s}
            type="button"
            disabled={!user || loading}
            onClick={() => void sendMessage(s)}
            className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-sm transition hover:border-brand-400 hover:text-brand-800 disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>

      <div className="card flex-1 space-y-3 overflow-y-auto">
        {messages.map((m, idx) => (
          <div key={idx} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap shadow-sm ${
                m.role === 'user'
                  ? 'bg-brand-700 text-white'
                  : 'border border-slate-100 bg-slate-50 text-slate-800'
              }`}
            >
              {m.role === 'assistant' ? (
                <Bot className="mb-1 h-4 w-4 text-brand-700" />
              ) : null}
              {m.content}
            </div>

            {m.executedActions && m.executedActions.length > 0 ? (
              <div className="mt-2 flex max-w-[85%] flex-col gap-1.5">
                {m.executedActions.map((act, ai) => (
                  <div
                    key={ai}
                    className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 shadow-sm"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                    <div>
                      <p className="font-bold">{act.label}</p>
                      <p className="text-[11px] text-emerald-800">{act.detail}</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        ))}
        {loading ? (
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" /> Working on it…
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</div>
      ) : null}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="flex gap-2"
      >
        <input
          className="input flex-1"
          placeholder={user ? 'e.g. "1.5 glass paani add karo" or "aaj profit kitna hai?"' : 'Sign in to chat'}
          disabled={!user || loading}
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <button type="submit" disabled={!user || loading || !input.trim()} className="btn-primary px-4">
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
