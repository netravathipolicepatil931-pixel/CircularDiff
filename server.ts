import 'dotenv/config';
import express, { Express, NextFunction, Request, Response } from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function logServerEvent(level: 'info' | 'warn' | 'error', event: string, meta?: Record<string, unknown>) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(meta || {}),
  };
  const line = JSON.stringify(payload);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function getResendConfig(): { apiKey: string; from: string } | null {
  const apiKey = (process.env.RESEND_API_KEY || '').trim();
  if (!apiKey || apiKey === 'MY_RESEND_API_KEY') {
    return null;
  }
  const from = (process.env.EMAIL_FROM || 'CircularDiff <noreply@circulardiff.local>').trim();
  return { apiKey, from };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function requireClientHeader(req: Request, res: Response, next: NextFunction) {
  if (req.get('X-Requested-With') !== 'CircularDiff-Client') {
    res.status(403).json({ error: 'Missing required client request header.' });
    return;
  }
  next();
}

export async function createApp(options?: { skipVite?: boolean }): Promise<Express> {
  const app = express();

  app.disable('x-powered-by');
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(express.json({ limit: '15mb' }));

  // Lightweight structured request telemetry for /api/* (never logs secrets or bodies)
  app.use('/api', (req, res, next) => {
    const start = Date.now();
    res.on('finish', () => {
      logServerEvent('info', 'api_request', {
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: Date.now() - start,
      });
    });
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(getGeminiClient()),
      resendConfigured: Boolean(getResendConfig()),
      timestamp: new Date().toISOString(),
    });
  });

  // Optional Email Notification Dispatch via Resend (only active when RESEND_API_KEY is configured)
  app.post('/api/notifications/email', requireClientHeader, async (req, res) => {
    const resend = getResendConfig();
    if (!resend) {
      res.status(503).json({
        configured: false,
        error:
          'RESEND_API_KEY is not configured on the server. Add RESEND_API_KEY and EMAIL_FROM to enable email notifications.',
      });
      return;
    }

    const { to, subject, message, recipientName } = req.body as {
      to?: string;
      subject?: string;
      message?: string;
      recipientName?: string;
    };

    const email = typeof to === 'string' ? to.trim() : '';
    const subj = typeof subject === 'string' ? subject.trim() : '';
    const body = typeof message === 'string' ? message.trim() : '';

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
      res.status(400).json({ error: 'A valid recipient email address is required.' });
      return;
    }
    if (subj.length < 3 || subj.length > 200) {
      res.status(400).json({ error: 'Email subject must be between 3 and 200 characters.' });
      return;
    }
    if (body.length < 3 || body.length > 4000) {
      res.status(400).json({ error: 'Email message must be between 3 and 4000 characters.' });
      return;
    }

    try {
      const greeting = recipientName?.trim() ? `Hello ${recipientName.trim()},` : 'Hello,';
      const resendRes = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resend.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: resend.from,
          to: [email],
          subject: subj,
          text: `${greeting}\n\n${body}\n\n— CircularDiff University Portal`,
          html: `<p>${escapeHtml(greeting)}</p><p>${escapeHtml(body)}</p><p style="color:#64748b;font-size:12px;">— CircularDiff University Portal</p>`,
        }),
      });

      const resendData = (await resendRes.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
      };

      if (!resendRes.ok) {
        res.status(502).json({
          configured: true,
          error: resendData.message || `Email provider returned HTTP ${resendRes.status}.`,
        });
        return;
      }

      res.json({
        ok: true,
        configured: true,
        id: resendData.id || null,
      });
    } catch (err) {
      logServerEvent('error', 'email_dispatch_error', {
        message: err instanceof Error ? err.message : 'Unknown error',
      });
      res.status(502).json({
        configured: true,
        error: err instanceof Error ? err.message : 'Failed to reach email provider.',
      });
    }
  });

  // 1. Document Extraction + AI Summary + Event Extraction + Potential Conflict Check
  app.post('/api/circulars/analyze', requireClientHeader, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets, or verify extracted fields manually.',
      });
      return;
    }

    const { title, circularNumber, category, rawText, extractedText, existingCirculars } = req.body as {
      title?: string;
      circularNumber?: string;
      category?: string;
      rawText?: string;
      extractedText?: string;
      existingCirculars?: Array<{
        id: string;
        circularNumber: string;
        title: string;
        summary: string;
        rawText: string;
      }>;
    };

    const documentText = (extractedText || rawText || '').trim();
    const meaningfulChars = documentText.replace(/\[Page\s+\d+\]/gi, '').replace(/\s+/g, '').length;

    if (!title || typeof title !== 'string' || title.trim().length < 3 || title.trim().length > 250) {
      res.status(400).json({ error: 'Circular title must be between 3 and 250 characters.' });
      return;
    }

    if (meaningfulChars < 20) {
      res.status(400).json({
        error:
          'Provide at least 20 characters of extracted circular text. Scanned PDFs without selectable text are not supported.',
      });
      return;
    }

    if (documentText.length > 60_000) {
      res.status(413).json({ error: 'Extracted text exceeds the 60,000-character limit.' });
      return;
    }

    try {
      const existingContext = (Array.isArray(existingCirculars) ? existingCirculars : [])
        .slice(0, 12)
        .map(
          (c) =>
            `- [${c.id}] ${c.circularNumber}: "${c.title}" | Summary: ${c.summary} | Excerpt: ${String(c.rawText || '').slice(0, 500)}`
        )
        .join('\n');

      const prompt = `You are an academic administration assistant for CircularDiff.
Analyze the uploaded university circular (${circularNumber || 'Unspecified'} — "${title.trim()}", Category: ${category || 'Academic'}).
Return strictly grounded JSON containing:
1. detectedTitle: Official title found in document (fallback to "${title.trim()}").
2. detectedCircularNumber: Official circular number found (fallback to "${circularNumber || ''}").
3. shortSummary: 1-2 sentence executive summary.
4. detailedSummary: Detailed 3-5 sentence administrative overview covering policy impact and instructions.
5. studentExplanation: Friendly, clear explanation ("What this means for you") for students.
6. targetAudience: Target students/departments/semesters mentioned.
7. importantDates: Key dates mentioned in the circular, each with label, date (YYYY-MM-DD when explicit or readable date string), and pageReference.
8. extractedEvents: Important calendar events with eventTitle, eventType (Examination Registration | Internal Assessment | Assignment Submission | Project Review | Fee Payment | Holiday | Academic Event), eventDate (YYYY-MM-DD), eventTime (optional HH:MM), description, location, and pageReference.
9. requiredActions: Array of concrete action items students must complete.
10. importantInstructions: Array of key rules or reporting instructions.
11. clauses: Structured clauses with clauseNumber, heading, text, and pageReference (e.g., "Page 1").
12. potentialConflicts: Compare ONLY against the existing published circulars below for contradictory exam dates, submission deadlines, attendance rules, or overlapping academic events. Return empty array if none.

Existing published circulars for conflict check:
${existingContext || 'None provided.'}

Extracted Document Text:
${documentText.slice(0, 45000)}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'Extract strictly grounded JSON from the provided university circular text. Never invent policies, dates, or events.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detectedTitle: { type: Type.STRING },
              detectedCircularNumber: { type: Type.STRING },
              shortSummary: { type: Type.STRING },
              detailedSummary: { type: Type.STRING },
              studentExplanation: { type: Type.STRING },
              targetAudience: { type: Type.STRING },
              importantDates: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    label: { type: Type.STRING },
                    date: { type: Type.STRING },
                    pageReference: { type: Type.STRING },
                  },
                },
              },
              requiredActions: { type: Type.ARRAY, items: { type: Type.STRING } },
              importantInstructions: { type: Type.ARRAY, items: { type: Type.STRING } },
              clauses: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    clauseNumber: { type: Type.STRING },
                    heading: { type: Type.STRING },
                    text: { type: Type.STRING },
                    pageReference: { type: Type.STRING },
                  },
                },
              },
              extractedEvents: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    eventTitle: { type: Type.STRING },
                    eventType: { type: Type.STRING },
                    eventDate: { type: Type.STRING },
                    eventTime: { type: Type.STRING },
                    description: { type: Type.STRING },
                    location: { type: Type.STRING },
                    pageReference: { type: Type.STRING },
                  },
                },
              },
              potentialConflicts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    otherCircularId: { type: Type.STRING },
                    conflictDescription: { type: Type.STRING },
                    severity: { type: Type.STRING },
                    statementA: { type: Type.STRING },
                    statementB: { type: Type.STRING },
                    pageRefA: { type: Type.STRING },
                    pageRefB: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        source: 'gemini',
        model: 'gemini-4-hydrogen',
        result: parsed,
      });
    } catch (err) {
      logServerEvent('error', 'circular_analyze_error', {
        message: err instanceof Error ? err.message : 'Unknown error',
      });
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to analyze circular with Gemini API.',
      });
    }
  });

  // 2. Multilingual Circular Summary Translation (English / Kannada / Hindi)
  app.post('/api/circulars/translate', requireClientHeader, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets for live translation.',
      });
      return;
    }

    const { title, summary, studentExplanation, requiredActions, targetLanguage } = req.body as {
      title?: string;
      summary?: string;
      studentExplanation?: string;
      requiredActions?: string[];
      targetLanguage?: string;
    };

    if (!targetLanguage || !['English', 'Kannada', 'Hindi'].includes(targetLanguage)) {
      res.status(400).json({ error: 'targetLanguage must be English, Kannada, or Hindi.' });
      return;
    }

    const safeTitle = typeof title === 'string' ? title.trim() : '';
    const safeSummary = typeof summary === 'string' ? summary.trim() : '';
    const safeExplanation = typeof studentExplanation === 'string' ? studentExplanation.trim() : '';
    const safeActions = Array.isArray(requiredActions)
      ? requiredActions.slice(0, 50).map((a) => String(a).slice(0, 400))
      : [];

    if (!safeSummary && !safeExplanation) {
      res.status(400).json({ error: 'Circular content is required for translation.' });
      return;
    }

    if (safeTitle.length > 500 || safeSummary.length > 12_000 || safeExplanation.length > 12_000) {
      res.status(413).json({ error: 'Translation input exceeds maximum allowed character length.' });
      return;
    }

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Translate the following university circular summary, student explanation, and action items accurately into ${targetLanguage} script (use Kannada script for Kannada, Devanagari script for Hindi, natural English for English). Keep dates, circular reference numbers, and room numbers clear.\n\nTitle: ${safeTitle}\nSummary: ${safeSummary}\nStudent Explanation: ${safeExplanation}\nRequired Actions:\n${safeActions.join('\n')}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              translatedTitle: { type: Type.STRING },
              summary: { type: Type.STRING },
              studentExplanation: { type: Type.STRING },
              requiredActions: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        language: targetLanguage,
        result: parsed,
      });
    } catch (err) {
      logServerEvent('error', 'circular_translate_error', {
        message: err instanceof Error ? err.message : 'Unknown error',
      });
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Failed to translate circular summary.',
      });
    }
  });

  // 3. Student AI Assistant with Grounded Source Citations
  app.post('/api/assistant/ask', requireClientHeader, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets to enable conversational Q&A.',
      });
      return;
    }

    const { question, preferredLanguage, circulars } = req.body as {
      question?: string;
      preferredLanguage?: string;
      circulars?: Array<{
        id: string;
        circularNumber: string;
        title: string;
        publishedAt: string;
        summary: string;
        studentExplanation: string;
        rawDocumentText?: string;
        importantDates?: Array<{ label: string; date: string; pageReference?: string }>;
        clauses: Array<{ clauseNumber: string; heading: string; text: string; pageReference?: string }>;
        events: Array<{ eventTitle: string; eventDate: string; eventType: string; pageReference?: string }>;
      }>;
    };

    const trimmedQuestion = typeof question === 'string' ? question.trim() : '';
    if (trimmedQuestion.length < 3 || trimmedQuestion.length > 1000) {
      res.status(400).json({ error: 'Please enter a question between 3 and 1000 characters.' });
      return;
    }

    const safeLanguage =
      preferredLanguage === 'Kannada' || preferredLanguage === 'Hindi' ? preferredLanguage : 'English';

    const authorizedCirculars = Array.isArray(circulars) ? circulars.slice(0, 60) : [];
    if (authorizedCirculars.length === 0) {
      res.json({
        model: 'gemini-4-hydrogen',
        result: {
          answer:
            'There are no published university circulars available to verify an answer for this question.',
          unableToVerify: true,
          citations: [],
        },
      });
      return;
    }

    const authorizedById = new Map(
      authorizedCirculars.map((c) => [c.id, { id: c.id, circularNumber: c.circularNumber, title: c.title }])
    );

    try {
      const contextBlocks = authorizedCirculars
        .slice(0, 15)
        .map((c) => {
          const clauseText = (c.clauses || [])
            .map(
              (cl) =>
                `  Clause ${cl.clauseNumber} (${cl.pageReference || 'Page 1'}) - ${cl.heading}: ${cl.text}`
            )
            .join('\n');
          const datesText = (c.importantDates || [])
            .map((d) => `  - ${d.label}: ${d.date} (${d.pageReference || 'Page 1'})`)
            .join('\n');
          const eventText = (c.events || [])
            .map(
              (ev) =>
                `  - ${ev.eventTitle} (${ev.eventType}) on ${ev.eventDate} [${ev.pageReference || 'Page 1'}]`
            )
            .join('\n');
          return `CIRCULAR_ID: ${c.id}\nNUMBER: ${c.circularNumber}\nTITLE: ${c.title}\nPUBLISHED: ${c.publishedAt}\nSUMMARY: ${c.summary}\nEXPLANATION: ${c.studentExplanation}\nIMPORTANT_DATES:\n${datesText || '  None'}\nAPPROVED_DATES:\n${eventText || '  None'}\nCLAUSES:\n${clauseText || '  None'}\nEXTRACTED_DOCUMENT_TEXT:\n${(c.rawDocumentText || '').slice(0, 4500)}`;
        })
        .join('\n\n---\n\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Student Question: "${trimmedQuestion}"\nPreferred Response Language: ${safeLanguage}\n\nAuthorized Published Circulars:\n${contextBlocks}`,
        config: {
          systemInstruction:
            'You are CircularDiff Academic Assistant. Answer student questions strictly using ONLY the provided authorized published circulars. Cite exact circularId, circularNumber, circularTitle, pageOrSection (including [Page N] and section/clause when available), and a short relevantExcerpt. If the published circulars do not contain the answer, set unableToVerify=true, return citations=[], and clearly state that the published circulars do not contain an answer. Never invent university policies or dates.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              answer: { type: Type.STRING },
              unableToVerify: { type: Type.BOOLEAN },
              citations: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    circularId: { type: Type.STRING },
                    circularNumber: { type: Type.STRING },
                    circularTitle: { type: Type.STRING },
                    pageOrSection: { type: Type.STRING },
                    relevantExcerpt: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        answer?: string;
        unableToVerify?: boolean;
        citations?: Array<{
          circularId?: string;
          circularNumber?: string;
          circularTitle?: string;
          pageOrSection?: string;
          relevantExcerpt?: string;
        }>;
      };

      const verifiedCitations = (parsed.citations || [])
        .filter((cit) => cit.circularId && authorizedById.has(cit.circularId))
        .map((cit) => {
          const authDoc = authorizedById.get(cit.circularId!)!;
          return {
            circularId: authDoc.id,
            circularNumber: authDoc.circularNumber,
            circularTitle: authDoc.title,
            pageOrSection: cit.pageOrSection || 'Page 1',
            relevantExcerpt: cit.relevantExcerpt || '',
          };
        });

      const unableToVerify = Boolean(parsed.unableToVerify) || verifiedCitations.length === 0;

      res.json({
        model: 'gemini-4-hydrogen',
        result: {
          answer:
            parsed.answer ||
            'The published circulars do not contain sufficient information to answer this question.',
          unableToVerify,
          citations: verifiedCitations,
        },
      });
    } catch (err) {
      logServerEvent('error', 'assistant_ask_error', {
        message: err instanceof Error ? err.message : 'Unknown error',
      });
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Assistant request failed.',
      });
    }
  });

  // 4. Deep Conflict Identification Scan between circulars
  app.post('/api/conflicts/scan', requireClientHeader, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured on the server. Rule-based checks are still available.',
      });
      return;
    }

    const { circulars } = req.body as {
      circulars?: Array<{
        id: string;
        circularNumber: string;
        title: string;
        clauses: Array<{ clauseNumber: string; heading: string; text: string; pageReference?: string }>;
      }>;
    };

    if (!Array.isArray(circulars) || circulars.length < 2) {
      res.json({ conflicts: [] });
      return;
    }

    if (circulars.length > 25) {
      res.status(413).json({ error: 'Conflict scan accepts at most 25 circulars per batch.' });
      return;
    }

    try {
      const text = circulars
        .slice(0, 12)
        .map(
          (c) =>
            `[${c.id}] ${c.circularNumber} - ${c.title}\n` +
            (c.clauses || [])
              .map(
                (cl) =>
                  `  Clause ${cl.clauseNumber} (${cl.pageReference || 'Page 1'}) ${cl.heading}: ${cl.text}`
              )
              .join('\n')
        )
        .join('\n\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Identify potential conflicts across these university circulars (e.g., different exam dates, conflicting submission deadlines, contradictory instructions, conflicting attendance percentages, overlapping academic events). Do not decide which circular wins; only report potential conflicts with exact source citations.\n\n${text}`,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              conflicts: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    circularAId: { type: Type.STRING },
                    circularBId: { type: Type.STRING },
                    conflictDescription: { type: Type.STRING },
                    severity: { type: Type.STRING },
                    statementA: { type: Type.STRING },
                    statementB: { type: Type.STRING },
                    pageRefA: { type: Type.STRING },
                    pageRefB: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{"conflicts":[]}').trim());
      res.json(parsed);
    } catch (err) {
      logServerEvent('error', 'conflict_scan_error', {
        message: err instanceof Error ? err.message : 'Unknown error',
      });
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Conflict scan failed.',
      });
    }
  });

  // 5. Student-friendly Version Comparison Explanation grounded in extracted text & page refs
  app.post('/api/circulars/compare', requireClientHeader, async (req, res) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'GEMINI_API_KEY is not configured on the server. Deterministic diff comparison remains active.',
      });
      return;
    }

    const {
      title,
      circularNumber,
      oldVersionLabel,
      newVersionLabel,
      oldText,
      newText,
      diffSummaryText,
    } = req.body as {
      title?: string;
      circularNumber?: string;
      oldVersionLabel?: string;
      newVersionLabel?: string;
      oldText?: string;
      newText?: string;
      diffSummaryText?: string;
    };

    const oldTrimmed = typeof oldText === 'string' ? oldText.trim() : '';
    const newTrimmed = typeof newText === 'string' ? newText.trim() : '';

    if (oldTrimmed.length < 10 || newTrimmed.length < 10) {
      res.status(400).json({
        error: 'Both old and new version extracted texts are required for comparison.',
      });
      return;
    }

    if (oldTrimmed.length > 50_000 || newTrimmed.length > 50_000) {
      res.status(413).json({
        error: 'Version extracted texts exceed the 50,000-character comparison limit.',
      });
      return;
    }

    const safeDiffSummary =
      typeof diffSummaryText === 'string' ? diffSummaryText.slice(0, 10_000) : '';

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Compare two versions of university circular "${title || 'Circular'}" (${circularNumber || ''}).
Old Version: ${oldVersionLabel || 'v1.0'}
New Version: ${newVersionLabel || 'v2.0'}

Computed Diff Summary:
${safeDiffSummary || 'See extracted texts below.'}

Old Version Extracted Text:
${oldTrimmed.slice(0, 18000)}

New Version Extracted Text:
${newTrimmed.slice(0, 18000)}

Provide a clear student-friendly explanation of what changed (added, removed, modified sections and date changes), citing [Page N] references where available. Never invent changes not in the text.`,
        config: {
          systemInstruction:
            'Summarize version differences strictly from the provided extracted texts and cite [Page N] references wherever present.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              studentExplanation: { type: Type.STRING },
              keyHighlights: { type: Type.ARRAY, items: { type: Type.STRING } },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        studentExplanation?: string;
        keyHighlights?: string[];
      };

      res.json({
        source: 'gemini',
        result: {
          studentExplanation: parsed.studentExplanation || '',
          keyHighlights: Array.isArray(parsed.keyHighlights) ? parsed.keyHighlights : [],
        },
      });
    } catch (err) {
      logServerEvent('error', 'circular_compare_error', {
        message: err instanceof Error ? err.message : 'Unknown error',
      });
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Version comparison explanation failed.',
      });
    }
  });

  if (!options?.skipVite) {
    if (isProduction) {
      const distDir = path.resolve(__dirname, 'dist');
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    } else {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    }
  }

  // Global error handler (including malformed JSON bodies)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof err === 'object' &&
      err !== null &&
      'type' in err &&
      (err as { type?: string }).type === 'entity.parse.failed'
        ? 400
        : 500;
    logServerEvent('error', 'express_error', {
      status,
      message: err instanceof Error ? err.message : 'Unhandled server error',
    });
    res.status(status).json({
      error: status === 400 ? 'Invalid JSON request payload.' : 'Internal server error.',
    });
  });

  return app;
}

const isEntryPoint =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.resolve(process.argv[1]) === __filename;

if (isEntryPoint) {
  createApp().then((app) => {
    app.listen(PORT, '0.0.0.0', () => {
      logServerEvent('info', 'server_listening', { port: PORT });
    });
  });
}
