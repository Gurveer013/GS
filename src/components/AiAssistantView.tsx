import React, { useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Send } from 'lucide-react';
import { apiRequest } from '../utils/api';
import { Role } from '../shared/types';
import { DataLabel } from './DataLabel';

interface AssistantReply {
  answer: string;
  mode: 'gemini-4-hydrogen' | 'deterministic-fallback';
  referencedMetrics: Array<{ label: string; value: string; classification: string }>;
  chartData?: Array<{ name: string; value: number; secondary?: number }>;
  chartTitle?: string;
  missingDataNotes: string[];
}

interface ChatTurn {
  id: string;
  question: string;
  reply: AssistantReply;
}

export const AiAssistantView: React.FC<{ role: Role }> = ({ role }) => {
  const [question, setQuestion] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<ChatTurn[]>([]);

  const suggestedPrompts =
    role === 'employee'
      ? [
          'What needs restocking?',
          'Show current stock levels',
        ]
      : role === 'manager'
        ? [
            'What needs restocking?',
            'How are our marketing ads doing?',
            'Next month sales forecast?',
          ]
        : [
            'Why did profit drop?',
            'Where am I losing money?',
            'Which product earns the most?',
            'What if I cut expenses by 10%?',
            'Next month sales forecast?',
            'What needs restocking?',
          ];

  const askQuestion = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed) return;
    setError(null);
    setBusy(true);
    try {
      const reply = await apiRequest<AssistantReply>('/api/assistant/ask', {
        method: 'POST',
        body: JSON.stringify({ question: trimmed }),
      });
      setHistory((prev) => [...prev, { id: String(Date.now()), question: trimmed, reply }]);
      setQuestion('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant request failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    askQuestion(question);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">AI Business Assistant</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Ask plain questions about your sales, costs, stock, or forecasts.
          </p>
        </div>
        <DataLabel label="AI Interpretation" />
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
          Quick Questions
        </div>
        <div className="flex flex-wrap gap-2">
          {suggestedPrompts.map((p) => (
            <button
              key={p}
              type="button"
              disabled={busy}
              onClick={() => askQuestion(p)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs hover:bg-slate-100 dark:hover:bg-slate-800 text-left transition-colors"
            >
              {p}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2 pt-2">
          <label htmlFor="ai-question-input" className="sr-only">
            Ask a business question
          </label>
          <input
            id="ai-question-input"
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about profit margins, expenses, forecasts, restocking, or marketing ROI..."
            className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={busy || !question.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{busy ? 'Analyzing...' : 'Ask'}</span>
          </button>
        </form>

        {error && (
          <div
            role="alert"
            aria-live="polite"
            className="rounded-lg border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300"
          >
            {error}
          </div>
        )}
      </div>

      <div className="space-y-4">
        {history.map((turn) => (
          <div
            key={turn.id}
            className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 dark:border-slate-800 pb-2">
              <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                {turn.question}
              </div>
              <span className="text-[11px] font-mono text-slate-500 whitespace-nowrap">
                {turn.reply.mode === 'gemini-4-hydrogen' ? 'AI Synthesis' : 'Deterministic Engine'}
              </span>
            </div>

            <div className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
              {turn.reply.answer}
            </div>

            {turn.reply.referencedMetrics.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {turn.reply.referencedMetrics.map((m, idx) => (
                  <div
                    key={idx}
                    className="rounded-md border border-slate-200 dark:border-slate-800 p-3"
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{m.label}</span>
                      <DataLabel label={m.classification} />
                    </div>
                    <div className="text-sm font-mono font-semibold mt-1">{m.value}</div>
                  </div>
                ))}
              </div>
            )}

            {turn.reply.chartData && turn.reply.chartData.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
                  {turn.reply.chartTitle}
                </div>
                <div
                  role="img"
                  aria-label={turn.reply.chartTitle || 'Assistant analytics bar chart'}
                  className="h-52 w-full"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={turn.reply.chartData}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                      <XAxis dataKey="name" tick={{ fontSize: 10 }} stroke="#64748b" />
                      <YAxis tick={{ fontSize: 10 }} stroke="#64748b" width={54} />
                      <Tooltip />
                      <Bar dataKey="value" fill="#2563eb" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}

            {turn.reply.missingDataNotes.length > 0 && (
              <div className="text-xs text-amber-700 dark:text-amber-400">
                Missing data note: {turn.reply.missingDataNotes[0]}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
};
