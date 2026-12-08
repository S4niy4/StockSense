import React, { useState, useEffect, useRef } from 'react';
import { BusinessType, InventorySummary } from '../engine/types';
import { sanitizeUserText, selectInventoryMetrics } from '../engine/inventoryEngine';
import { askGeminiCopilot } from '../services/gemini';
import { Sparkles, Send, Bot, User, X, Loader2, RotateCw, AlertTriangle } from 'lucide-react';

interface AskPanelProps {
  summary: InventorySummary;
  businessType: BusinessType;
  onClose: () => void;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'ai';
  text: string;
  isFallback?: boolean;
  retryQuestion?: string;
}

const SUGGESTED_QUESTIONS = [
  'Which products should I reorder first?',
  'Where am I spending too much on inventory?',
  'Which products have excess stock?',
  'What are my biggest inventory risks?',
  'Which products need immediate attention?',
];

export const AskPanel: React.FC<AskPanelProps> = ({ summary, businessType, onClose }) => {
  const metrics = selectInventoryMetrics(summary);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'ai',
      text: `Namaste! I am StockSense AI Copilot for your ${
        businessType === 'pharmacy' ? 'Pharmacy' : 'Kirana Store'
      }. I answer strictly from your computed inventory metrics (${metrics.totalSkus} SKUs) and never invent figures.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const dialogRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const inFlightRef = useRef(false);
  const typingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
        return;
      }

      if (e.key === 'Tab' && dialogRef.current) {
        const focusable = Array.from(
          dialogRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;

        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !dialogRef.current.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      if (typingTimerRef.current) {
        clearInterval(typingTimerRef.current);
      }
      if (previousFocusRef.current && typeof previousFocusRef.current.focus === 'function') {
        previousFocusRef.current.focus();
      }
    };
  }, [onClose]);

  const animateDemoReply = (fullText: string, messageId: string) => {
    if (typingTimerRef.current) clearInterval(typingTimerRef.current);
    const totalLen = fullText.length;
    const step = Math.max(8, Math.ceil(totalLen / 18));
    let cursor = Math.min(step, totalLen);

    setMessages((prev) => [
      ...prev,
      {
        id: messageId,
        sender: 'ai',
        text: fullText.slice(0, cursor),
        isFallback: false,
      },
    ]);

    if (cursor >= totalLen) {
      inFlightRef.current = false;
      setLoading(false);
      return;
    }

    typingTimerRef.current = setInterval(() => {
      cursor = Math.min(cursor + step, totalLen);
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, text: fullText.slice(0, cursor) } : m))
      );
      if (cursor >= totalLen) {
        if (typingTimerRef.current) {
          clearInterval(typingTimerRef.current);
          typingTimerRef.current = null;
        }
        inFlightRef.current = false;
        setLoading(false);
      }
    }, 24);
  };

  const handleSend = async (questionText?: string, bypassCache = false) => {
    const raw = questionText ?? input;
    const cleaned = sanitizeUserText(raw, 500);
    if (!cleaned || loading || inFlightRef.current) return;

    inFlightRef.current = true;
    if (!questionText) setInput('');

    const userMessage: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: 'user',
      text: cleaned,
    };

    setMessages((prev) => [...prev, userMessage]);
    setLoading(true);

    try {
      const result = await askGeminiCopilot(cleaned, summary, businessType, { bypassCache });
      const aiMessageId = `a-${Date.now()}`;

      if (result.isDemo) {
        animateDemoReply(result.answer, aiMessageId);
        return;
      }

      const aiMessage: ChatMessage = {
        id: aiMessageId,
        sender: 'ai',
        text: result.answer,
        isFallback: result.isFallback,
        retryQuestion: result.isFallback ? cleaned : undefined,
      };

      setMessages((prev) => [...prev, aiMessage]);
      inFlightRef.current = false;
      setLoading(false);
    } catch {
      inFlightRef.current = false;
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 bg-slate-950/50 dark:bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ask-copilot-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={dialogRef}
        className="bg-white/95 dark:bg-slate-900/80 backdrop-blur-md rounded-xl shadow-2xl dark:shadow-black/60 border border-slate-200 dark:border-white/10 dark:border-t-white/20 max-w-2xl w-full flex flex-col h-[660px] max-h-[90vh] overflow-hidden"
      >
        {/* Header */}
        <div className="bg-slate-900 dark:bg-slate-950/70 backdrop-blur-md text-white dark:text-[#F8FAFC] px-5 py-4 flex items-center justify-between border-b border-slate-800 dark:border-white/10">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-blue-600 rounded-lg shadow-lg shadow-blue-500/25">
              <Sparkles className="w-4 h-4 text-white" />
            </div>
            <div>
              <h2 id="ask-copilot-title" className="font-bold text-sm sm:text-base text-white dark:text-[#F8FAFC]">
                StockSense AI Inventory Copilot
              </h2>
              <p className="text-xs text-slate-300 dark:text-[#94A3B8]">
                Grounded in computed summary metrics · {businessType === 'pharmacy' ? 'Pharmacy' : 'Kirana Store'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI copilot"
            className="text-slate-300 dark:text-[#94A3B8] hover:text-white dark:hover:text-[#F8FAFC] p-1.5 rounded-lg hover:bg-slate-800/60 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Suggested Questions */}
        <div className="bg-slate-50 dark:bg-slate-800/40 backdrop-blur-sm px-4 py-3 border-b border-slate-200 dark:border-white/10">
          <div className="text-[11px] font-semibold text-slate-600 dark:text-[#94A3B8] mb-2">
            Suggested Questions
          </div>
          <div className="flex flex-wrap gap-1.5">
            {SUGGESTED_QUESTIONS.map((prompt) => (
              <button
                key={prompt}
                type="button"
                onClick={() => handleSend(prompt)}
                disabled={loading}
                className="text-xs bg-white dark:bg-slate-800/50 backdrop-blur-sm text-slate-700 dark:text-[#F8FAFC] hover:bg-blue-50 dark:hover:bg-blue-500/15 hover:text-blue-700 dark:hover:text-blue-300 border border-slate-200 dark:border-white/10 hover:border-blue-300 dark:hover:border-blue-400/30 px-2.5 py-1 rounded-md transition-colors disabled:opacity-50 text-left"
              >
                {prompt}
              </button>
            ))}
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/70 dark:bg-[#070B14]/40">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex items-start gap-3 ${
                msg.sender === 'user' ? 'flex-row-reverse' : ''
              }`}
            >
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 ${
                  msg.sender === 'user'
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                    : 'bg-slate-800 dark:bg-slate-800/80 border border-slate-700 dark:border-white/10 text-white dark:text-[#F8FAFC]'
                }`}
              >
                {msg.sender === 'user' ? <User className="w-4 h-4" /> : <Bot className="w-4 h-4" />}
              </div>
              <div
                className={`max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                  msg.sender === 'user'
                    ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                    : 'bg-white dark:bg-slate-800/60 backdrop-blur-sm text-slate-800 dark:text-[#F8FAFC] border border-slate-200 dark:border-white/10'
                }`}
              >
                {msg.isFallback && (
                  <div className="mb-2.5 p-2.5 rounded-lg bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/25 text-xs text-amber-900 dark:text-amber-200 flex items-start justify-between gap-2">
                    <div className="flex items-start gap-1.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="font-semibold">
                        Live AI is busy, showing instant calculated insights
                      </div>
                    </div>
                    {msg.retryQuestion && (
                      <button
                        type="button"
                        onClick={() => handleSend(msg.retryQuestion, true)}
                        disabled={loading}
                        aria-label="Retry live AI answer"
                        className="inline-flex items-center gap-1 px-2 py-1 bg-amber-100 dark:bg-amber-500/20 hover:bg-amber-200 dark:hover:bg-amber-500/30 border border-amber-300 dark:border-amber-400/30 text-amber-900 dark:text-amber-200 rounded font-medium shrink-0 disabled:opacity-50"
                      >
                        <RotateCw className="w-3 h-3" />
                        <span>Retry</span>
                      </button>
                    )}
                  </div>
                )}
                <p className="whitespace-pre-wrap break-words">{msg.text}</p>
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex items-start gap-3">
              <div className="w-8 h-8 rounded-lg bg-slate-800 dark:bg-slate-800/80 border border-slate-700 dark:border-white/10 text-white dark:text-[#F8FAFC] flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <div className="bg-white dark:bg-slate-800/60 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-sm text-slate-600 dark:text-[#94A3B8] flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600 dark:text-blue-400" />
                <span>Analyzing computed inventory summary...</span>
              </div>
            </div>
          )}
        </div>

        {/* Input */}
        <div className="p-4 bg-white dark:bg-slate-900/70 backdrop-blur-md border-t border-slate-200 dark:border-white/10">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about reorder priorities, capital, risks, or stockouts..."
              maxLength={500}
              disabled={loading}
              aria-label="Ask AI Copilot question"
              className="flex-1 bg-slate-100/80 dark:bg-slate-800/50 backdrop-blur-sm border border-slate-200 dark:border-white/10 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 dark:text-[#F8FAFC] placeholder:text-slate-500 dark:placeholder:text-[#94A3B8] focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send question"
              className="bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white px-4 py-2.5 rounded-lg shadow-lg shadow-blue-500/25 transition-colors flex items-center gap-1.5 text-sm font-medium shrink-0"
            >
              <Send className="w-4 h-4" />
              <span>Ask</span>
            </button>
          </form>
          <div className="flex justify-between items-center mt-2 text-[11px] text-slate-600 dark:text-[#94A3B8]">
            <span>Only computed summary metrics are sent to Gemini AI</span>
            <span className="tabular-nums">{input.length}/500</span>
          </div>
        </div>
      </div>
    </div>
  );
};
