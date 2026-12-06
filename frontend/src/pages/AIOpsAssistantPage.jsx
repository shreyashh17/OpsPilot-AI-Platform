import React, { useState } from 'react';
import { Bot, Send, Sparkles } from 'lucide-react';
import { api } from '../services/api';

const QUICK_PROMPTS = [
  'Which employee has the most pending tasks?',
  'Which tasks are overdue today?',
  'Which tasks require leadership escalation?',
  'Which employees have repeated delays?',
  "What is the team's completion percentage?",
  'Summarize unresolved issues and recommend corrective actions.',
];

export default function AIOpsAssistantPage() {
  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState([
    {
      role: 'assistant',
      text: 'Hello! I am the OpsPilot AI Operations Assistant. Ask me about live pending tasks, overdue cycles, leadership escalations, employee delays, or team completion rates. All answers are strictly grounded in live operational records.',
      actions: [],
    },
  ]);
  const [loading, setLoading] = useState(false);

  const sendQuery = async (promptText) => {
    const q = (promptText || question).trim();
    if (!q) return;
    setMessages((prev) => [...prev, { role: 'user', text: q }]);
    if (!promptText) setQuestion('');
    setLoading(true);
    try {
      const res = await api.askAssistant(q);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.answer,
          engine: res.engine,
          actions: res.recommended_actions || [],
          snapshot: res.ground_truth_snapshot,
        },
      ]);
    } catch (err) {
      setMessages((prev) => [...prev, { role: 'assistant', text: `Error: ${err.message}`, actions: [] }]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Bot className="w-6 h-6 text-violet-600" /> AI Operations Assistant
          </h1>
          <p className="text-sm text-slate-500">
            Grounded strictly in authorized operational records — zero fabricated statuses or estimated metrics.
          </p>
        </div>
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {QUICK_PROMPTS.map((p) => (
          <button
            key={p}
            onClick={() => sendQuery(p)}
            disabled={loading}
            className="px-3 py-1.5 rounded-full bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50 text-xs font-medium text-slate-700 transition"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col h-[520px]">
        <div className="flex-1 p-5 overflow-y-auto space-y-4">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-2xl rounded-2xl px-4 py-3 text-sm whitespace-pre-line ${
                  m.role === 'user'
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                {m.role === 'assistant' && m.engine && (
                  <p className="text-[10px] uppercase tracking-wider font-bold text-violet-600 mb-1 flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> {m.engine}
                  </p>
                )}
                <p>{m.text}</p>
                {m.actions && m.actions.length > 0 && (
                  <div className="mt-2.5 pt-2 border-t border-slate-200 text-xs">
                    <p className="font-bold text-slate-900">Recommended Corrective Actions:</p>
                    <ul className="list-disc ml-4 mt-1 space-y-0.5 text-slate-700">
                      {m.actions.map((a, i) => (
                        <li key={i}>{a}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </div>
          ))}
          {loading && <div className="text-xs text-slate-400">Querying live operational store...</div>}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendQuery();
          }}
          className="p-4 border-t border-slate-100 flex items-center gap-2"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask about pending tasks, overdue cycles, escalations, or completion metrics..."
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 text-sm focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-50"
          >
            <Send className="w-4 h-4" /> Ask
          </button>
        </form>
      </div>
    </div>
  );
}
