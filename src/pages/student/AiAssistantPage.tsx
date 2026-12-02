import React, { useState } from 'react';
import { AlertCircle, ArrowRight, FileText, RotateCcw, Send, Sparkles } from 'lucide-react';
import { useApp } from '../../context/AppContext';

const SUGGESTED_QUESTIONS = [
  'What changed in the latest CSE practical circular?',
  'When is the Spring 2027 tuition fee due and is there a grace period?',
  'What is the deadline to download Theory Exam Hall Tickets?',
  'Which upcoming deadlines do I need to complete in December 2026?',
];

export const AiAssistantPage: React.FC = () => {
  const { state, backendStatus, navigate, sendAssistantQuestion, clearAssistantMessages, addToast } =
    useApp();

  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);

  const handleAsk = async (questionText: string) => {
    const q = questionText.trim();
    if (!q || loading) return;
    setInput('');
    setLoading(true);
    try {
      await sendAssistantQuestion(q);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assistant request failed.';
      addToast({ type: 'error', title: 'AI Assistant Unavailable', message: msg });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 tracking-tight">
            AI Assistant with Source Citations
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Ask questions grounded strictly in published university circulars with clickable page &amp; section references.
          </p>
        </div>

        <button
          type="button"
          onClick={clearAssistantMessages}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Clear Chat</span>
        </button>
      </div>

      {!backendStatus.geminiConfigured && (
        <div className="p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
          Server <code className="font-mono">GEMINI_API_KEY</code> is not configured yet. Configure it in Settings &gt; Secrets to enable live conversational Q&amp;A.
        </div>
      )}

      {/* Suggested Prompts */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => handleAsk(q)}
            disabled={loading}
            className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:border-blue-300 hover:bg-blue-50/40 rounded-lg transition-colors text-left"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Chat Thread */}
      <div className="bg-white border border-slate-200 rounded-xl flex flex-col min-h-[440px]">
        <div className="flex-1 p-5 space-y-4 overflow-y-auto max-h-[540px]">
          {state.assistantMessages.map((msg) => (
            <div
              key={msg.id}
              className={`flex flex-col ${
                msg.role === 'user' ? 'items-end' : 'items-start'
              }`}
            >
              <div
                className={`max-w-[85%] rounded-xl px-4 py-3 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-50 border border-slate-200 text-slate-800'
                }`}
              >
                {msg.role === 'assistant' && (
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold text-blue-700 mb-1">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>CircularDiff Assistant (AI)</span>
                  </div>
                )}

                <p className="whitespace-pre-wrap">{msg.content}</p>

                {msg.unableToVerify && (
                  <div className="mt-2.5 p-2 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    <span>
                      No published official circular contains an answer to this question.
                    </span>
                  </div>
                )}

                {msg.citations && msg.citations.length > 0 && (
                  <div className="mt-3 pt-2.5 border-t border-slate-200 space-y-2">
                    <div className="text-[11px] font-semibold text-slate-600">
                      Source Citations ({msg.citations.length})
                    </div>
                    {msg.citations.map((cit, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => navigate(`/student/circulars/${cit.circularId}`)}
                        className="w-full text-left p-2.5 bg-white border border-slate-200 hover:border-blue-300 rounded-lg transition-colors space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="inline-flex items-center gap-1 font-mono font-semibold text-blue-700">
                            <FileText className="w-3 h-3" />
                            {cit.circularNumber} · {cit.pageOrSection}
                          </span>
                          <ArrowRight className="w-3 h-3 text-slate-400" />
                        </div>
                        <div className="font-medium text-slate-900">{cit.circularTitle}</div>
                        {cit.relevantExcerpt && (
                          <div className="text-[11px] text-slate-500 italic line-clamp-2">
                            “{cit.relevantExcerpt}”
                          </div>
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="text-xs text-slate-500">Searching published circulars &amp; citations...</div>
          )}
        </div>

        {/* Input Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleAsk(input);
          }}
          className="p-3.5 border-t border-slate-200 flex items-center gap-2.5"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about exam dates, fee rules, attendance, or circular updates..."
            className="flex-1 px-3.5 py-2 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:bg-white"
          />
          <button
            type="submit"
            disabled={loading || input.trim().length < 3}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Ask</span>
          </button>
        </form>
      </div>
    </div>
  );
};
