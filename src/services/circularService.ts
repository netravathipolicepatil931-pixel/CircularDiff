import {
  AssistantCitation,
  BackendStatus,
  CalendarEvent,
  Circular,
  CircularCategory,
  CircularClause,
  CircularConflict,
  CircularVersion,
  EventCategory,
  ExtractedEvent,
  ImportantDateItem,
  PreferredLanguage,
  ReminderDispatchResult,
  StudentTask,
  TranslatedSummary,
  UserProfile,
  VersionComparisonNote,
} from '../types';
import { isSupabaseConfigured, supabase } from './supabaseClient';

export interface AnalyzedCircularDraft {
  detectedTitle: string;
  detectedCircularNumber: string;
  shortSummary: string;
  aiSummary: string;
  studentExplanation: string;
  targetAudienceText: string;
  importantDates: ImportantDateItem[];
  requiredActions: string[];
  importantInstructions: string[];
  clauses: CircularClause[];
  extractedDeadlines: ExtractedEvent[];
  potentialConflicts: Array<{
    otherCircularId: string;
    conflictDescription: string;
    severity: 'Low' | 'Medium' | 'High';
    statementA: string;
    statementB: string;
    pageRefA: string;
    pageRefB: string;
  }>;
  analysisSource: 'gemini' | 'manual' | 'demo';
}

interface RawAiAnalysisResponse {
  error?: string;
  persisted?: boolean;
  result?: {
    detectedTitle?: string;
    detectedCircularNumber?: string;
    shortSummary?: string;
    detailedSummary?: string;
    studentExplanation?: string;
    targetAudience?: string;
    importantDates?: Array<{
      label?: string;
      date?: string;
      pageReference?: string;
    }>;
    requiredActions?: string[];
    importantInstructions?: string[];
    clauses?: Array<{
      clauseNumber?: string;
      heading?: string;
      text?: string;
      pageReference?: string;
    }>;
    extractedEvents?: Array<{
      eventTitle?: string;
      eventType?: string;
      eventDate?: string;
      eventTime?: string;
      description?: string;
      location?: string;
      pageReference?: string;
    }>;
    potentialConflicts?: Array<{
      otherCircularId?: string;
      conflictDescription?: string;
      severity?: string;
      statementA?: string;
      statementB?: string;
      pageRefA?: string;
      pageRefB?: string;
    }>;
  };
}

export function mapRawAiResultToDraft(
  r: NonNullable<RawAiAnalysisResponse['result']>,
  fallbackTitle: string,
  fallbackNumber: string
): AnalyzedCircularDraft {
  const clauses: CircularClause[] = (r.clauses || []).map((cl, idx) => ({
    id: `cl-${Date.now()}-${idx + 1}`,
    clauseNumber: cl.clauseNumber || String(idx + 1),
    heading: cl.heading || `Clause ${idx + 1}`,
    text: cl.text || '',
    pageReference: cl.pageReference || 'Page 1',
  }));

  const importantDates: ImportantDateItem[] = (r.importantDates || [])
    .filter((d) => Boolean(d.label && d.date))
    .map((d) => ({
      label: d.label!,
      date: d.date!,
      pageReference: d.pageReference || 'Page 1',
    }));

  const extractedDeadlines: ExtractedEvent[] = (r.extractedEvents || [])
    .filter((ev) => Boolean(ev.eventTitle && ev.eventDate))
    .map((ev, idx) => ({
      id: `ev-${Date.now()}-${idx + 1}`,
      circularId: '',
      circularVersionNumber: 1,
      title: ev.eventTitle!,
      eventType: (ev.eventType as EventCategory) || 'Academic Event',
      dueDate: ev.eventDate!,
      dueTime: ev.eventTime || undefined,
      description: ev.description || ev.eventTitle!,
      location: ev.location || undefined,
      pageReference: ev.pageReference || 'Page 1',
      approvalStatus: 'Pending',
    }));

  return {
    detectedTitle: r.detectedTitle || fallbackTitle,
    detectedCircularNumber: r.detectedCircularNumber || fallbackNumber,
    shortSummary: r.shortSummary || '',
    aiSummary: r.detailedSummary || r.shortSummary || '',
    studentExplanation: r.studentExplanation || '',
    targetAudienceText: r.targetAudience || 'Students',
    importantDates,
    requiredActions: r.requiredActions || [],
    importantInstructions: r.importantInstructions || [],
    clauses,
    extractedDeadlines,
    potentialConflicts: (r.potentialConflicts || [])
      .filter((c) => Boolean(c.otherCircularId && c.conflictDescription))
      .map((c) => ({
        otherCircularId: c.otherCircularId!,
        conflictDescription: c.conflictDescription!,
        severity: c.severity === 'High' || c.severity === 'Low' ? c.severity : 'Medium',
        statementA: c.statementA || '',
        statementB: c.statementB || '',
        pageRefA: c.pageRefA || 'Page 1',
        pageRefB: c.pageRefB || 'Page 1',
      })),
    analysisSource: 'gemini',
  };
}

export async function checkBackendHealth(): Promise<BackendStatus> {
  try {
    const res = await fetch('/api/health');
    if (!res.ok) {
      return {
        supabaseConfigured: isSupabaseConfigured,
        geminiConfigured: false,
        resendConfigured: false,
      };
    }
    const data = (await res.json()) as {
      geminiConfigured?: boolean;
      resendConfigured?: boolean;
      timestamp?: string;
    };
    return {
      supabaseConfigured: isSupabaseConfigured,
      geminiConfigured: Boolean(data.geminiConfigured),
      resendConfigured: Boolean(data.resendConfigured),
      checkedAt: data.timestamp,
    };
  } catch {
    return {
      supabaseConfigured: isSupabaseConfigured,
      geminiConfigured: false,
      resendConfigured: false,
    };
  }
}

export async function triggerDeadlineRemindersViaEdgeFunction(): Promise<ReminderDispatchResult> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error(
      'Supabase is not configured. Configure VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, and deploy the send-deadline-reminders Edge Function.'
    );
  }

  const viteEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, string | undefined>)
      : undefined;
  const supabaseUrl = viteEnv?.VITE_SUPABASE_URL?.trim();
  const supabaseAnonKey = viteEnv?.VITE_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.');
  }

  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (sessionErr || !accessToken) {
    throw new Error('Active Supabase administrator session is required.');
  }

  const endpoint = `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/send-deadline-reminders`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      apikey: supabaseAnonKey,
    },
    body: JSON.stringify({}),
  });

  const data = (await res.json().catch(() => ({}))) as Partial<ReminderDispatchResult> & {
    error?: string;
  };
  if (!res.ok || !data.ok) {
    throw new Error(
      data.error ||
        `Deadline reminder Edge Function failed (HTTP ${res.status}). Ensure send-deadline-reminders is deployed.`
    );
  }

  return {
    ok: true,
    reminderDate: data.reminderDate || new Date().toISOString().slice(0, 10),
    emailConfigured: Boolean(data.emailConfigured),
    inAppCreated: Number(data.inAppCreated || 0),
    emailsSent: Number(data.emailsSent || 0),
    emailsFailed: Number(data.emailsFailed || 0),
    skippedDuplicate: Number(data.skippedDuplicate || 0),
  };
}

export async function processCircularViaEdgeFunction(payload: {
  circularId: string;
  circularVersionId: string;
  title: string;
  circularNumber: string;
  category: CircularCategory;
  extractedText: string;
  existingCirculars?: Array<{
    id: string;
    circularNumber: string;
    title: string;
    summary: string;
    rawText: string;
  }>;
}): Promise<{ draft: AnalyzedCircularDraft; persisted: boolean }> {
  if (!isSupabaseConfigured || !supabase) {
    throw new Error('Supabase client is not configured.');
  }

  const viteEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, string | undefined>)
      : undefined;
  const supabaseUrl = viteEnv?.VITE_SUPABASE_URL?.trim();
  const supabaseAnonKey = viteEnv?.VITE_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY.');
  }

  const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
  const accessToken = sessionData.session?.access_token;
  if (sessionErr || !accessToken) {
    throw new Error('Active Supabase administrator session is required for AI processing.');
  }

  const endpoint = `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/process-circular`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${accessToken}`,
      apikey: supabaseAnonKey,
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as RawAiAnalysisResponse;

  if (!res.ok || !data.result) {
    throw new Error(
      data.error ||
        `Supabase Edge Function process-circular failed (HTTP ${res.status}). Ensure the Edge Function is deployed and GEMINI_API_KEY is set in Supabase Secrets.`
    );
  }

  return {
    draft: mapRawAiResultToDraft(data.result, payload.title, payload.circularNumber),
    persisted: Boolean(data.persisted),
  };
}

export async function analyzeCircularWithServer(payload: {
  title: string;
  circularNumber: string;
  category: CircularCategory;
  rawText: string;
  existingCirculars?: Array<{
    id: string;
    circularNumber: string;
    title: string;
    summary: string;
    rawText: string;
  }>;
}): Promise<AnalyzedCircularDraft> {
  const res = await fetch('/api/circulars/analyze', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({
      ...payload,
      extractedText: payload.rawText,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as RawAiAnalysisResponse;

  if (!res.ok || !data.result) {
    throw new Error(data.error || `Server AI analysis failed (HTTP ${res.status}).`);
  }

  return mapRawAiResultToDraft(data.result, payload.title, payload.circularNumber);
}

export async function translateCircularWithServer(payload: {
  circularId?: string;
  versionId?: string;
  title: string;
  summary: string;
  studentExplanation: string;
  requiredActions: string[];
  targetLanguage: PreferredLanguage;
}): Promise<TranslatedSummary> {
  const viteEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, string | undefined>)
      : undefined;
  const supabaseUrl = viteEnv?.VITE_SUPABASE_URL?.trim();
  const supabaseAnonKey = viteEnv?.VITE_SUPABASE_ANON_KEY?.trim();

  if (isSupabaseConfigured && supabase && supabaseUrl && supabaseAnonKey) {
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (accessToken) {
      const endpoint = `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/translate-circular`;
      const edgeRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          apikey: supabaseAnonKey,
        },
        body: JSON.stringify(payload),
      }).catch(() => null);

      if (edgeRes) {
        const edgeData = (await edgeRes.json().catch(() => ({}))) as {
          error?: string;
          result?: {
            translatedTitle?: string;
            summary?: string;
            studentExplanation?: string;
            requiredActions?: string[];
            generatedAt?: string;
          };
        };
        if (edgeRes.ok && edgeData.result) {
          return {
            language: payload.targetLanguage,
            translatedTitle: edgeData.result.translatedTitle || payload.title,
            summary: edgeData.result.summary || payload.summary,
            studentExplanation: edgeData.result.studentExplanation || payload.studentExplanation,
            requiredActions: edgeData.result.requiredActions || payload.requiredActions,
            generatedAt: edgeData.result.generatedAt || new Date().toISOString(),
          };
        }
        // Only fall back to /api/circulars/translate if the Edge Function route is not deployed (404)
        if (edgeRes.status !== 404) {
          throw new Error(
            edgeData.error || `Translation Edge Function failed (HTTP ${edgeRes.status}).`
          );
        }
      }
    }
  }

  const res = await fetch('/api/circulars/translate', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    result?: {
      translatedTitle?: string;
      summary?: string;
      studentExplanation?: string;
      requiredActions?: string[];
    };
  };

  if (!res.ok || !data.result) {
    throw new Error(data.error || `Translation request failed (HTTP ${res.status}).`);
  }

  return {
    language: payload.targetLanguage,
    translatedTitle: data.result.translatedTitle || payload.title,
    summary: data.result.summary || payload.summary,
    studentExplanation: data.result.studentExplanation || payload.studentExplanation,
    requiredActions: data.result.requiredActions || payload.requiredActions,
    generatedAt: new Date().toISOString(),
  };
}

export async function askAssistantWithServer(payload: {
  question: string;
  preferredLanguage: PreferredLanguage;
  circulars: Circular[];
}): Promise<{
  answer: string;
  unableToVerify: boolean;
  citations: AssistantCitation[];
}> {
  const authorizedPublished = payload.circulars.filter((c) => c.status === 'Published');
  const authorizedIds = new Set(authorizedPublished.map((c) => c.id));

  const sanitizeResult = (raw: {
    answer?: string;
    unableToVerify?: boolean;
    citations?: AssistantCitation[];
  }) => {
    const validCitations = (raw.citations || []).filter((cit) =>
      authorizedIds.has(cit.circularId)
    );
    const unableToVerify = Boolean(raw.unableToVerify) || validCitations.length === 0;
    return {
      answer:
        raw.answer ||
        'The currently published circulars do not contain an answer to this question.',
      unableToVerify,
      citations: validCitations,
    };
  };

  const viteEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, string | undefined>)
      : undefined;
  const supabaseUrl = viteEnv?.VITE_SUPABASE_URL?.trim();
  const supabaseAnonKey = viteEnv?.VITE_SUPABASE_ANON_KEY?.trim();

  if (isSupabaseConfigured && supabase && supabaseUrl && supabaseAnonKey) {
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (accessToken) {
      const endpoint = `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/ask-assistant`;
      const edgeRes = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          apikey: supabaseAnonKey,
        },
        body: JSON.stringify({
          question: payload.question,
          preferredLanguage: payload.preferredLanguage,
        }),
      }).catch(() => null);

      if (edgeRes) {
        const edgeData = (await edgeRes.json().catch(() => ({}))) as {
          error?: string;
          result?: {
            answer?: string;
            unableToVerify?: boolean;
            citations?: AssistantCitation[];
          };
        };
        if (edgeRes.ok && edgeData.result) {
          return sanitizeResult(edgeData.result);
        }
        if (edgeRes.status !== 404) {
          throw new Error(
            edgeData.error || `AI Assistant Edge Function failed (HTTP ${edgeRes.status}).`
          );
        }
      }
    }
  }

  const serialized = authorizedPublished.map((c) => {
    const latest = getLatestVersion(c);
    return {
      id: c.id,
      circularNumber: c.referenceNumber,
      title: c.title,
      publishedAt: c.publicationDate,
      summary: latest.aiSummary,
      studentExplanation: latest.studentExplanation,
      rawDocumentText: latest.rawDocumentText,
      importantDates: latest.importantDates || [],
      clauses: latest.clauses.map((cl) => ({
        clauseNumber: cl.clauseNumber,
        heading: cl.heading,
        text: cl.text,
        pageReference: cl.pageReference || 'Page 1',
      })),
      events: latest.extractedDeadlines
        .filter((ev) => ev.approvalStatus === 'Approved')
        .map((ev) => ({
          eventTitle: ev.title,
          eventDate: ev.dueDate,
          eventType: ev.eventType,
          pageReference: ev.pageReference || 'Page 1',
        })),
    };
  });

  const res = await fetch('/api/assistant/ask', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({
      question: payload.question,
      preferredLanguage: payload.preferredLanguage,
      circulars: serialized,
    }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    result?: {
      answer?: string;
      unableToVerify?: boolean;
      citations?: AssistantCitation[];
    };
  };

  if (!res.ok || !data.result) {
    throw new Error(data.error || `AI Assistant request failed (HTTP ${res.status}).`);
  }

  return sanitizeResult(data.result);
}

export async function scanConflictsWithServer(
  circulars: Circular[]
): Promise<CircularConflict[]> {
  const payload = circulars.map((c) => {
    const latest = getLatestVersion(c);
    return {
      id: c.id,
      circularNumber: c.referenceNumber,
      title: c.title,
      clauses: latest.clauses.map((cl) => ({
        clauseNumber: cl.clauseNumber,
        heading: cl.heading,
        text: cl.text,
        pageReference: cl.pageReference || 'Page 1',
      })),
    };
  });

  const res = await fetch('/api/conflicts/scan', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify({ circulars: payload }),
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    conflicts?: Array<{
      circularAId?: string;
      circularBId?: string;
      conflictDescription?: string;
      severity?: string;
      statementA?: string;
      statementB?: string;
      pageRefA?: string;
      pageRefB?: string;
    }>;
  };

  if (!res.ok) {
    throw new Error(data.error || `Conflict scan failed (HTTP ${res.status}).`);
  }

  return (data.conflicts || [])
    .filter((c) => Boolean(c.circularAId && c.circularBId && c.conflictDescription))
    .map((c, idx) => ({
      id: `conf-ai-${Date.now()}-${idx}`,
      circularAId: c.circularAId!,
      circularBId: c.circularBId!,
      conflictDescription: c.conflictDescription!,
      severity: c.severity === 'High' || c.severity === 'Low' ? c.severity : 'Medium',
      statementA: c.statementA || '',
      statementB: c.statementB || '',
      pageRefA: c.pageRefA || 'Page 1',
      pageRefB: c.pageRefB || 'Page 1',
      reviewStatus: 'Pending Review',
      resolutionDecision: 'None',
      adminNotes: '',
      detectedBy: 'gemini',
      createdAt: new Date().toISOString(),
    }));
}

export async function compareCircularVersionsWithAi(payload: {
  circularId: string;
  circularNumber: string;
  title: string;
  oldVersionLabel: string;
  newVersionLabel: string;
  oldVersionNumber: number;
  newVersionNumber: number;
  newVersionId?: string;
  oldText: string;
  newText: string;
  diffSummaryText: string;
}): Promise<VersionComparisonNote> {
  const viteEnv =
    typeof import.meta !== 'undefined' && import.meta.env
      ? (import.meta.env as Record<string, string | undefined>)
      : undefined;
  const supabaseUrl = viteEnv?.VITE_SUPABASE_URL?.trim();
  const supabaseAnonKey = viteEnv?.VITE_SUPABASE_ANON_KEY?.trim();

  if (isSupabaseConfigured && supabase && supabaseUrl && supabaseAnonKey) {
    const { data: sessionData } = await supabase.auth.getSession();
    const accessToken = sessionData.session?.access_token;
    if (accessToken) {
      const endpoint = `${supabaseUrl.replace(/\/+$/, '')}/functions/v1/compare-versions`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          apikey: supabaseAnonKey,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        result?: { studentExplanation?: string; keyHighlights?: string[] };
      };
      if (!res.ok || !data.result) {
        throw new Error(
          data.error || `Version comparison Edge Function failed (HTTP ${res.status}).`
        );
      }
      return {
        oldVersionNumber: payload.oldVersionNumber,
        newVersionNumber: payload.newVersionNumber,
        studentExplanation: data.result.studentExplanation || '',
        keyHighlights: data.result.keyHighlights || [],
        generatedAt: new Date().toISOString(),
        source: 'gemini',
      };
    }
  }

  const res = await fetch('/api/circulars/compare', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CircularDiff-Client',
    },
    body: JSON.stringify(payload),
  });

  const data = (await res.json().catch(() => ({}))) as {
    error?: string;
    result?: { studentExplanation?: string; keyHighlights?: string[] };
  };

  if (!res.ok || !data.result) {
    throw new Error(data.error || `Version comparison request failed (HTTP ${res.status}).`);
  }

  return {
    oldVersionNumber: payload.oldVersionNumber,
    newVersionNumber: payload.newVersionNumber,
    studentExplanation: data.result.studentExplanation || '',
    keyHighlights: data.result.keyHighlights || [],
    generatedAt: new Date().toISOString(),
    source: 'gemini',
  };
}

export function buildLocalDemoDraft(params: {
  title: string;
  circularNumber: string;
  category: CircularCategory;
  rawText: string;
}): AnalyzedCircularDraft {
  const lines = params.rawText
    .split(/\n+/)
    .map((l) => l.trim())
    .filter((l) => Boolean(l) && !/^\[Page\s+\d+\]$/i.test(l));

  const clauses: CircularClause[] = [];
  let idx = 1;
  for (const line of lines) {
    const match = line.match(/^(\d+(?:\.\d+)?)[.)]\s*(.+)$/);
    if (match) {
      const rest = match[2];
      const colonIdx = rest.indexOf(':');
      clauses.push({
        id: `demo-cl-${Date.now()}-${idx++}`,
        clauseNumber: match[1],
        heading: colonIdx > 1 && colonIdx < 48 ? rest.slice(0, colonIdx).trim() : `Clause ${match[1]}`,
        text: colonIdx > 1 && colonIdx < 48 ? rest.slice(colonIdx + 1).trim() : rest,
        pageReference: 'Page 1',
      });
    }
  }

  if (clauses.length === 0 && params.rawText.trim()) {
    clauses.push({
      id: `demo-cl-${Date.now()}-1`,
      clauseNumber: '1',
      heading: 'Circular Notice',
      text: params.rawText.trim(),
      pageReference: 'Page 1',
    });
  }

  return {
    detectedTitle: params.title,
    detectedCircularNumber: params.circularNumber,
    shortSummary: `Manual/demo draft for "${params.title}" (${params.category}) covering ${clauses.length} clause(s).`,
    aiSummary: `Manual/demo summary for "${params.title}" (${params.category}). Verify clauses, required actions, and official calendar events before publishing.`,
    studentExplanation: `Review the ${clauses.length} section(s) of "${params.title}" for instructions and dates relevant to your semester.`,
    targetAudienceText: 'Department students',
    importantDates: [],
    requiredActions: clauses.slice(0, 2).map((c) => c.heading),
    importantInstructions: ['Refer to the original uploaded document as the authoritative source.'],
    clauses,
    extractedDeadlines: [],
    potentialConflicts: [],
    analysisSource: 'demo',
  };
}

export function getLatestVersion(circular: Circular): CircularVersion {
  return circular.versions[circular.versions.length - 1];
}

export function filterRelevantCircularsForStudent(
  circulars: Circular[],
  student: UserProfile | null,
  departments: Array<{ id: string; departmentCode: string }> = [],
  programmes: Array<{ id: string; programmeCode: string }> = []
): Circular[] {
  const published = circulars.filter((c) => c.status === 'Published');
  if (!student) return published;

  const globalDeptIds = new Set(
    departments
      .filter((d) => d.departmentCode === 'ALL' || d.departmentCode === 'REG')
      .map((d) => d.id)
  );
  const globalProgIds = new Set(
    programmes.filter((p) => p.programmeCode === 'ALL').map((p) => p.id)
  );

  return published.filter((cir) => {
    const deptMatch =
      !cir.departmentId ||
      cir.departmentId === 'dept-all' ||
      cir.departmentId === 'dept-reg' ||
      globalDeptIds.has(cir.departmentId) ||
      !student.departmentId ||
      cir.departmentId === student.departmentId;
    const progMatch =
      !cir.programmeId ||
      cir.programmeId === 'prog-all' ||
      globalProgIds.has(cir.programmeId) ||
      !student.programmeId ||
      cir.programmeId === student.programmeId;
    const semMatch =
      !cir.targetSemester ||
      cir.targetSemester === 'All Semesters' ||
      !student.semester ||
      cir.targetSemester === student.semester;
    const yearMatch =
      !cir.academicYear ||
      cir.academicYear === 'All' ||
      cir.academicYear === 'All Academic Years' ||
      !student.academicYear ||
      cir.academicYear === student.academicYear;

    return deptMatch && progMatch && semMatch && yearMatch;
  });
}

export function extractSearchSnippet(
  circular: Circular,
  query: string
): { snippet: string; location: string } | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  const latest = getLatestVersion(circular);
  if (!latest) return null;

  const raw = latest.rawDocumentText || '';
  const lowerRaw = raw.toLowerCase();
  const idx = lowerRaw.indexOf(q);
  if (idx !== -1) {
    const before = raw.slice(0, idx);
    const pageMatches = [...before.matchAll(/\[Page\s+(\d+)\]/gi)];
    const pageRef =
      pageMatches.length > 0 ? `Page ${pageMatches[pageMatches.length - 1][1]}` : 'Extracted Text';
    const start = Math.max(0, idx - 55);
    const end = Math.min(raw.length, idx + q.length + 85);
    const cleaned = raw.slice(start, end).replace(/\[Page\s+\d+\]\s*/gi, '').replace(/\s+/g, ' ').trim();
    return {
      location: pageRef,
      snippet: `${start > 0 ? '...' : ''}${cleaned}${end < raw.length ? '...' : ''}`,
    };
  }

  const matchedClause = latest.clauses.find(
    (cl) => cl.heading.toLowerCase().includes(q) || cl.text.toLowerCase().includes(q)
  );
  if (matchedClause) {
    return {
      location: `${matchedClause.pageReference || 'Page 1'} · Clause ${matchedClause.clauseNumber}`,
      snippet: `${matchedClause.heading}: ${matchedClause.text}`.slice(0, 150),
    };
  }

  return null;
}

/**
 * Only administrator-approved extracted events from published circulars become
 * official student calendar events.
 */
export function buildCalendarEvents(
  circulars: Circular[],
  tasks: StudentTask[]
): CalendarEvent[] {
  const events: CalendarEvent[] = [];

  for (const cir of circulars) {
    if (cir.status !== 'Published') continue;
    const latest = getLatestVersion(cir);
    if (!latest) continue;
    for (const ev of latest.extractedDeadlines) {
      if (ev.approvalStatus !== 'Approved') continue;
      events.push({
        id: `ev-cir-${cir.id}-${ev.id}`,
        title: ev.title,
        date: ev.dueDate,
        startTime: ev.dueTime,
        category: ev.eventType,
        location: ev.location,
        description: `${cir.referenceNumber} (${latest.versionLabel}) — ${ev.description || latest.studentExplanation}`,
        sourceType: 'circular',
        circularId: cir.id,
        circularRef: cir.referenceNumber,
      });
    }
  }

  for (const t of tasks) {
    events.push({
      id: `ev-task-${t.id}`,
      title: t.title,
      date: t.dueDate,
      startTime: t.dueTime,
      category: t.category,
      description: t.description || 'Student academic task',
      sourceType: 'task',
      taskId: t.id,
      circularId: t.linkedCircularId,
      circularRef: t.linkedCircularRef,
      completed: t.completed,
    });
  }

  return events.sort((a, b) => a.date.localeCompare(b.date));
}
