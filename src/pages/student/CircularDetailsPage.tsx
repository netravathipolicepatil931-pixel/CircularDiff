import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Calendar,
  CalendarPlus,
  Check,
  CheckCircle2,
  GitCompare,
  Languages,
  MessageSquare,
  Send,
  Sparkles,
} from 'lucide-react';
import { DocumentPreview } from '../../components/common/DocumentPreview';
import { EmptyState } from '../../components/common/EmptyState';
import { getLatestVersion, useApp } from '../../context/AppContext';
import { PreferredLanguage, UserRole } from '../../types';
import { formatDate } from '../../utils/dateUtils';

export const CircularDetailsPage: React.FC<{ circularId: string }> = ({ circularId }) => {
  const {
    state,
    currentUser,
    navigate,
    toggleBookmark,
    markCircularRead,
    translateCircularSummary,
    createTask,
    submitFeedback,
    addToast,
  } = useApp();

  const circular = state.circulars.find((c) => c.id === circularId);
  const latest = circular ? getLatestVersion(circular) : null;

  const [selectedVersionNum, setSelectedVersionNum] = useState<number>(
    latest?.versionNumber || 1
  );

  useEffect(() => {
    if (latest) {
      setSelectedVersionNum(latest.versionNumber);
    }
  }, [circular?.id, latest?.versionNumber]);

  const activeVersion =
    circular?.versions.find((v) => v.versionNumber === selectedVersionNum) || latest;

  const [language, setLanguage] = useState<PreferredLanguage>(
    currentUser?.preferredLanguage || 'English'
  );
  const [translating, setTranslating] = useState(false);
  const [translationError, setTranslationError] = useState('');
  const [feedbackMessage, setFeedbackMessage] = useState('');

  const canViewCircular =
    Boolean(circular) &&
    (currentUser?.role === UserRole.ADMIN || circular?.status === 'Published');

  useEffect(() => {
    if (circular && canViewCircular) {
      markCircularRead(circular.id, true, true);
    }
  }, [circular?.id, canViewCircular]);

  useEffect(() => {
    if (
      !circular ||
      !activeVersion ||
      !canViewCircular ||
      language === 'English' ||
      activeVersion.translations[language]
    ) {
      return;
    }
    let cancelled = false;
    setTranslationError('');
    setTranslating(true);
    translateCircularSummary(circular.id, language, activeVersion.versionNumber)
      .catch((err) => {
        if (!cancelled) {
          setTranslationError(err instanceof Error ? err.message : 'Translation failed.');
        }
      })
      .finally(() => {
        if (!cancelled) setTranslating(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    activeVersion?.id,
    activeVersion?.versionNumber,
    canViewCircular,
    circular?.id,
    language,
    translateCircularSummary,
  ]);

  if (!circular || !latest || !activeVersion || !canViewCircular) {
    return (
      <EmptyState
        icon={<ArrowLeft className="w-5 h-5" />}
        title="Circular unavailable"
        description="The requested circular was not found or has not been published yet."
        actionLabel="Back to Circular Feed"
        onAction={() => navigate('/student/feed')}
      />
    );
  }

  const isBookmarked = state.bookmarks.some((b) => b.circularId === circular.id);
  const isRead = state.readCircularIds.includes(circular.id);
  const activeTranslation =
    language !== 'English' ? activeVersion.translations[language] : undefined;

  const handleLanguageSwitch = async (lang: PreferredLanguage) => {
    setLanguage(lang);
    setTranslationError('');
    if (lang === 'English' || activeVersion.translations[lang]) return;

    setTranslating(true);
    try {
      await translateCircularSummary(circular.id, lang, activeVersion.versionNumber);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Translation failed.';
      setTranslationError(msg);
      addToast({ type: 'error', title: 'Translation Unavailable', message: msg });
    } finally {
      setTranslating(false);
    }
  };

  const relatedCirculars = state.circulars.filter(
    (c) =>
      c.status === 'Published' &&
      c.id !== circular.id &&
      (circular.relatedCircularIds.includes(c.id) || c.category === circular.category)
  );

  const myFeedback = state.feedback.filter(
    (f) => f.circularId === circular.id && (!currentUser || f.studentId === currentUser.id)
  );

  const handleFeedbackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (feedbackMessage.trim().length < 5) return;
    submitFeedback(circular.id, feedbackMessage);
    setFeedbackMessage('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => navigate('/student/feed')}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Circular Feed</span>
        </button>

        <div className="flex flex-wrap items-center gap-2">
          {circular.versions.length > 1 && (
            <select
              value={activeVersion.versionNumber}
              onChange={(e) => setSelectedVersionNum(Number(e.target.value))}
              aria-label="Inspect circular version"
              className="px-2.5 py-1.5 text-xs font-medium bg-white border border-slate-200 rounded-lg text-slate-700"
            >
              {circular.versions
                .slice()
                .reverse()
                .map((v) => (
                  <option key={v.id} value={v.versionNumber}>
                    {v.versionLabel}
                    {v.versionNumber === circular.currentVersion ? ' (Current)' : ' (Archived)'}
                  </option>
                ))}
            </select>
          )}

          <button
            type="button"
            onClick={() => markCircularRead(circular.id, false, !isRead)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border ${
              isRead
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{isRead ? 'Read' : 'Mark Read'}</span>
          </button>

          <button
            type="button"
            onClick={() => toggleBookmark(circular.id)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border ${
              isBookmarked
                ? 'bg-blue-50 text-blue-700 border-blue-200'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Bookmark className={`w-3.5 h-3.5 ${isBookmarked ? 'fill-current' : ''}`} />
            <span>{isBookmarked ? 'Saved' : 'Save Circular'}</span>
          </button>

          {circular.versions.length > 1 && (
            <button
              type="button"
              onClick={() => navigate(`/student/compare?circular=${circular.id}`)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>Compare Versions</span>
            </button>
          )}
        </div>
      </div>

      {/* Main Split: Official Document vs AI Explanation & Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <DocumentPreview circular={circular} version={activeVersion} />

        <div className="space-y-5">
          {/* AI Summary + Multilingual Switcher (Clearly marked as AI, non-authoritative) */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                <Sparkles className="w-4 h-4 text-blue-600" />
                <span>AI-Generated Summary &amp; Explanation</span>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <Languages className="w-3.5 h-3.5 text-slate-500 ml-1.5 mr-0.5" />
                {(['English', 'Kannada', 'Hindi'] as PreferredLanguage[]).map((lang) => (
                  <button
                    key={lang}
                    type="button"
                    onClick={() => handleLanguageSwitch(lang)}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                      language === lang
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {lang}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-600">
              {language === 'English'
                ? 'AI summary helper — the original official circular document on the left remains authoritative.'
                : `AI-generated ${language} translation — provided for understanding only; the original English circular remains authoritative.`}
            </div>

            {translating && (
              <div className="text-xs text-blue-700">Generating {language} summary via Gemini...</div>
            )}
            {translationError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-800">
                {translationError}
              </div>
            )}

            <div className="space-y-3">
              {activeTranslation && (
                <div>
                  <div className="text-[11px] font-medium text-slate-500">Translated Title</div>
                  <div className="text-sm font-semibold text-slate-900 mt-0.5">
                    {activeTranslation.translatedTitle}
                  </div>
                </div>
              )}

              <div>
                <div className="font-semibold text-slate-900 mb-1">Summary</div>
                <p className="text-slate-700 leading-relaxed">
                  {activeTranslation ? activeTranslation.summary : activeVersion.aiSummary}
                </p>
              </div>

              <div className="p-3.5 rounded-lg bg-blue-50/50 border border-blue-200">
                <div className="font-semibold text-slate-900 mb-1">What This Means for You</div>
                <p className="text-slate-700 leading-relaxed">
                  {activeTranslation
                    ? activeTranslation.studentExplanation
                    : activeVersion.studentExplanation}
                </p>
              </div>

              <div>
                <div className="font-semibold text-slate-900 mb-1.5">Required Student Actions</div>
                <ul className="space-y-1.5">
                  {(activeTranslation
                    ? activeTranslation.requiredActions
                    : activeVersion.requiredActions
                  ).map((act, i) => (
                    <li key={i} className="flex items-start gap-2 text-slate-700">
                      <CheckCircle2 className="w-3.5 h-3.5 text-blue-600 shrink-0 mt-0.5" />
                      <span>{act}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="pt-2 border-t border-slate-100 text-[11px] text-slate-500">
                Target audience: {activeVersion.targetAudienceText || circular.targetAudience}
              </div>
            </div>
          </div>

          {/* Important Dates (Admin Approved) */}
          {activeVersion.extractedDeadlines.filter((d) => d.approvalStatus === 'Approved').length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
              <div className="font-semibold text-slate-900">Approved Dates &amp; Deadlines</div>
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {activeVersion.extractedDeadlines
                  .filter((d) => d.approvalStatus === 'Approved')
                  .map((dl) => {
                    const alreadyAdded = state.tasks.some(
                      (t) =>
                        t.title.toLowerCase() === dl.title.toLowerCase() &&
                        t.dueDate === dl.dueDate
                    );
                    return (
                      <div
                        key={dl.id}
                        className="p-3 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5">
                          <Calendar className="w-4 h-4 text-blue-600 shrink-0" />
                          <div>
                            <div className="font-medium text-slate-900">{dl.title}</div>
                            <div className="text-[11px] text-slate-500 tabular-nums">
                              {formatDate(dl.dueDate)}
                              {dl.dueTime ? ` at ${dl.dueTime}` : ''} · {dl.eventType} ·{' '}
                              {dl.pageReference || 'Page 1'}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={alreadyAdded}
                          onClick={() =>
                            createTask({
                              title: dl.title,
                              description: `${circular.referenceNumber}: ${dl.description}`,
                              dueDate: dl.dueDate,
                              dueTime: dl.dueTime,
                              category: dl.eventType.toLowerCase().includes('fee')
                                ? 'Fee Deadline'
                                : dl.eventType.toLowerCase().includes('exam') ||
                                  dl.eventType.toLowerCase().includes('assessment')
                                ? 'Exam'
                                : 'Submission',
                              priority: circular.priority === 'Urgent' ? 'High' : 'Medium',
                              completed: false,
                              linkedCircularId: circular.id,
                              linkedCircularRef: circular.referenceNumber,
                            })
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border ${
                            alreadyAdded
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {alreadyAdded ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>In Tasks</span>
                            </>
                          ) : (
                            <>
                              <CalendarPlus className="w-3.5 h-3.5" />
                              <span>Add Task</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </div>
          )}

          {/* Related Circulars */}
          {relatedCirculars.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2.5 text-xs">
              <div className="font-semibold text-slate-900">Related Circulars</div>
              <div className="space-y-2">
                {relatedCirculars.slice(0, 3).map((rc) => (
                  <button
                    key={rc.id}
                    type="button"
                    onClick={() => navigate(`/student/circulars/${rc.id}`)}
                    className="w-full text-left p-2.5 bg-slate-50 hover:bg-slate-100 rounded-lg"
                  >
                    <div className="font-medium text-slate-900">{rc.title}</div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {rc.referenceNumber} · {formatDate(rc.publicationDate)}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Clarification / Feedback Form */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <MessageSquare className="w-4 h-4 text-slate-500" />
              <span>Request Clarification / Feedback</span>
            </div>

            <form onSubmit={handleFeedbackSubmit} className="space-y-2.5">
              <textarea
                rows={2}
                value={feedbackMessage}
                onChange={(e) => setFeedbackMessage(e.target.value)}
                placeholder="Ask a clarification question for administrators about this circular..."
                className="w-full px-3 py-2 border border-slate-200 rounded-lg"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={feedbackMessage.trim().length < 5}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Send Feedback</span>
                </button>
              </div>
            </form>

            {myFeedback.length > 0 && (
              <div className="pt-2 border-t border-slate-100 space-y-2">
                {myFeedback.map((fb) => (
                  <div key={fb.id} className="p-3 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
                    <div className="font-medium text-slate-900">{fb.message}</div>
                    {fb.response ? (
                      <div className="text-emerald-800 bg-emerald-50 border border-emerald-200 rounded p-2 mt-1">
                        <span className="font-semibold">Admin Reply: </span>
                        {fb.response}
                      </div>
                    ) : (
                      <div className="text-[11px] text-amber-700">Status: {fb.status}</div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
