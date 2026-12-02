import { GoogleGenAI, Type } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

interface AskAssistantRequest {
  question?: string;
  preferredLanguage?: 'English' | 'Kannada' | 'Hindi';
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const configured = (Deno.env.get('ALLOWED_ORIGINS') || Deno.env.get('APP_URL') || '')
    .split(',')
    .map((s: string) => s.trim())
    .filter(Boolean);

  let allowedOrigin = '';
  if (configured.length > 0) {
    if (origin && configured.includes(origin)) {
      allowedOrigin = origin;
    }
  } else if (
    origin &&
    (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))
  ) {
    allowedOrigin = origin;
  }

  const headers: Record<string, string> = {
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
  if (allowedOrigin) headers['Access-Control-Allow-Origin'] = allowedOrigin;
  return headers;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function scoreRelevance(text: string, tokens: string[]): number {
  if (tokens.length === 0) return 0;
  const lower = text.toLowerCase();
  let score = 0;
  for (const tok of tokens) {
    if (lower.includes(tok)) score += 1;
  }
  return score;
}

Deno.serve(async (req: Request) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405, corsHeaders);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !supabaseAnonKey || !supabaseServiceKey) {
    return jsonResponse(
      { error: 'Supabase Edge Function environment variables are incomplete.' },
      500,
      corsHeaders
    );
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return jsonResponse({ error: 'Missing Bearer authentication token.' }, 401, corsHeaders);
  }

  const userClient = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: authHeader } },
  });
  const {
    data: { user },
    error: userErr,
  } = await userClient.auth.getUser();

  if (userErr || !user) {
    return jsonResponse({ error: 'Invalid or expired authentication session.' }, 401, corsHeaders);
  }

  let body: AskAssistantRequest;
  try {
    body = (await req.json()) as AskAssistantRequest;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
  }

  const question = typeof body.question === 'string' ? body.question.trim() : '';
  const preferredLanguage =
    body.preferredLanguage === 'Kannada' || body.preferredLanguage === 'Hindi'
      ? body.preferredLanguage
      : 'English';

  if (question.length < 3 || question.length > 1000) {
    return jsonResponse(
      { error: 'Please enter a question between 3 and 1000 characters.' },
      400,
      corsHeaders
    );
  }

  const adminClient = createClient(supabaseUrl, supabaseServiceKey);

  // Strictly query ONLY Published circulars from PostgreSQL
  const { data: publishedCirculars, error: cirErr } = await adminClient
    .from('circulars')
    .select(
      'id, title, circular_number, category, publication_date, current_version_id, department_id, programme_id, target_semester, academic_year'
    )
    .eq('status', 'Published')
    .order('publication_date', { ascending: false })
    .limit(60);

  if (cirErr) {
    return jsonResponse({ error: cirErr.message }, 500, corsHeaders);
  }

  if (!publishedCirculars || publishedCirculars.length === 0) {
    return jsonResponse(
      {
        model: 'gemini-4-hydrogen',
        result: {
          answer:
            'There are currently no published university circulars available in the database to answer your question.',
          unableToVerify: true,
          citations: [],
        },
      },
      200,
      corsHeaders
    );
  }

  const versionIds = publishedCirculars
    .map((c) => c.current_version_id)
    .filter((id): id is string => Boolean(id));

  const [{ data: versionRows }, { data: eventRows }] = await Promise.all([
    versionIds.length > 0
      ? adminClient
          .from('circular_versions')
          .select('id, circular_id, version_label, extracted_text, ai_summary, extracted_metadata')
          .in('id', versionIds)
      : Promise.resolve({ data: [] }),
    adminClient
      .from('extracted_events')
      .select('circular_id, event_title, event_type, event_date, event_time, location, page_reference')
      .eq('approval_status', 'Approved')
      .in(
        'circular_id',
        publishedCirculars.map((c) => c.id)
      ),
  ]);

  const versionById = new Map<string, Record<string, unknown>>();
  for (const v of versionRows || []) {
    versionById.set(String(v.id), v as Record<string, unknown>);
  }

  const eventsByCircular = new Map<string, Array<Record<string, unknown>>>();
  for (const ev of eventRows || []) {
    const cid = String(ev.circular_id);
    const list = eventsByCircular.get(cid) || [];
    list.push(ev as Record<string, unknown>);
    eventsByCircular.set(cid, list);
  }

  const queryTokens = question
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);

  const authorizedById = new Map<string, { id: string; circularNumber: string; title: string }>();

  const ranked = publishedCirculars
    .map((c) => {
      const cid = String(c.id);
      const ver = c.current_version_id ? versionById.get(String(c.current_version_id)) : undefined;
      const meta = (ver?.extracted_metadata || {}) as Record<string, unknown>;
      const rawText = String(ver?.extracted_text || '');
      const summary = String(ver?.ai_summary || meta.shortSummary || '');
      const studentExp = String(meta.studentExplanation || '');
      const clauses = Array.isArray(meta.clauses)
        ? (meta.clauses as Array<Record<string, unknown>>)
        : [];
      const importantDates = Array.isArray(meta.importantDates)
        ? (meta.importantDates as Array<Record<string, unknown>>)
        : [];
      const approvedEvents = eventsByCircular.get(cid) || [];

      authorizedById.set(cid, {
        id: cid,
        circularNumber: String(c.circular_number || ''),
        title: String(c.title || ''),
      });

      const searchable = `${c.title} ${c.circular_number} ${summary} ${studentExp} ${rawText}`;
      const score = scoreRelevance(searchable, queryTokens);

      return {
        c,
        cid,
        ver,
        rawText,
        summary,
        studentExp,
        clauses,
        importantDates,
        approvedEvents,
        score,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 14);

  const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
  if (!geminiApiKey || geminiApiKey.trim() === '') {
    return jsonResponse(
      { error: 'GEMINI_API_KEY secret is not configured in Supabase Edge Function secrets.' },
      503,
      corsHeaders
    );
  }

  const ai = new GoogleGenAI({
    apiKey: geminiApiKey,
    httpOptions: {
      headers: { 'User-Agent': 'aistudio-build' },
    },
  });

  const contextBlocks = ranked
    .map((item) => {
      const clauseText = item.clauses
        .map(
          (cl) =>
            `  Section ${cl.clauseNumber || ''} (${cl.pageReference || 'Page 1'}) - ${
              cl.heading || ''
            }: ${cl.text || ''}`
        )
        .join('\n');
      const datesText = item.importantDates
        .map((d) => `  - ${d.label || ''}: ${d.date || ''} (${d.pageReference || 'Page 1'})`)
        .join('\n');
      const eventText = item.approvedEvents
        .map(
          (ev) =>
            `  - ${ev.event_title} (${ev.event_type}) on ${ev.event_date}${
              ev.event_time ? ` at ${ev.event_time}` : ''
            }${ev.location ? ` @ ${ev.location}` : ''} [${ev.page_reference || 'Page 1'}]`
        )
        .join('\n');

      return [
        `CIRCULAR_ID: ${item.cid}`,
        `NUMBER: ${item.c.circular_number}`,
        `TITLE: ${item.c.title}`,
        `VERSION: ${item.ver?.version_label || 'v1.0'}`,
        `PUBLISHED: ${item.c.publication_date}`,
        `SUMMARY: ${item.summary}`,
        `STUDENT_EXPLANATION: ${item.studentExp}`,
        `IMPORTANT_DATES:\n${datesText || '  None'}`,
        `APPROVED_EVENTS:\n${eventText || '  None'}`,
        `CLAUSES:\n${clauseText || '  None'}`,
        `EXTRACTED_DOCUMENT_TEXT:\n${item.rawText.slice(0, 4500)}`,
      ].join('\n');
    })
    .join('\n\n---\n\n');

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Student Question: "${question}"\nPreferred Response Language: ${preferredLanguage}\n\nAuthorized Published Circulars:\n${contextBlocks}`,
      config: {
        systemInstruction:
          'You are CircularDiff Academic Assistant. Answer strictly and ONLY from the provided authorized published circulars. Cite exact circularId, circularNumber, circularTitle, pageOrSection (e.g., "Page 1 · Section 2"), and a short relevantExcerpt. If the provided documents do not contain an answer, set unableToVerify=true, return citations=[], and explicitly tell the student that the published circulars do not contain information to answer this question. Never guess or invent university policies, dates, or fees.',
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

    return jsonResponse(
      {
        model: 'gemini-4-hydrogen',
        result: {
          answer:
            parsed.answer ||
            'The currently published circulars do not contain an answer to this question.',
          unableToVerify,
          citations: verifiedCitations,
        },
      },
      200,
      corsHeaders
    );
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Assistant request failed.' },
      502,
      corsHeaders
    );
  }
});
