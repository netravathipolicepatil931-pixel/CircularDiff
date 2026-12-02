import { GoogleGenAI, Type } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

interface ExistingCircularContext {
  id: string;
  circularNumber: string;
  title: string;
  summary: string;
  rawText: string;
}

interface ProcessCircularRequest {
  circularId?: string;
  circularVersionId?: string;
  title?: string;
  circularNumber?: string;
  category?: string;
  extractedText?: string;
  existingCirculars?: ExistingCircularContext[];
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

  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin;
  }

  return headers;
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  corsHeaders: Record<string, string>
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json',
    },
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiWithRetry(
  ai: GoogleGenAI,
  prompt: string,
  maxAttempts = 3
): Promise<Record<string, unknown>> {
  let lastError: Error | null = null;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'You are CircularDiff academic document intelligence. Extract strictly grounded JSON from the provided circular text. Do not invent dates, rules, or policies not supported by the text.',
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

      const raw = (response.text ?? '{}').trim();
      return JSON.parse(raw) as Record<string, unknown>;
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Gemini processing failed.');
      const msg = lastError.message.toLowerCase();
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('resource_exhausted') ||
        msg.includes('unavailable') ||
        msg.includes('timeout');
      if (!isTransient || attempt === maxAttempts) {
        throw lastError;
      }
      await sleep(500 * Math.pow(2, attempt - 1));
    }
  }

  throw lastError || new Error('Gemini processing failed.');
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

  const adminClient = createClient(supabaseUrl, supabaseServiceKey);

  const { data: profile, error: profErr } = await adminClient
    .from('profiles')
    .select('id, role, full_name')
    .eq('id', user.id)
    .maybeSingle();

  if (profErr || !profile || profile.role !== 'admin') {
    return jsonResponse(
      { error: 'Forbidden: Only university administrators can process circulars.' },
      403,
      corsHeaders
    );
  }

  let body: ProcessCircularRequest;
  try {
    body = (await req.json()) as ProcessCircularRequest;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
  }

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  const circularNumber = typeof body.circularNumber === 'string' ? body.circularNumber.trim() : '';
  const category = typeof body.category === 'string' ? body.category.trim() : 'Academic';
  const extractedText = typeof body.extractedText === 'string' ? body.extractedText.trim() : '';
  const circularId = typeof body.circularId === 'string' ? body.circularId.trim() : '';
  const circularVersionId =
    typeof body.circularVersionId === 'string' ? body.circularVersionId.trim() : '';

  if (title.length < 3) {
    return jsonResponse({ error: 'Circular title is required (minimum 3 characters).' }, 400, corsHeaders);
  }

  const strippedText = extractedText.replace(/\[Page\s+\d+\]/gi, '').trim();
  if (strippedText.length < 20) {
    return jsonResponse(
      {
        error:
          'Extracted document text is missing or too short (minimum 20 characters). Scanned PDFs without selectable text are not supported.',
      },
      400,
      corsHeaders
    );
  }

  if (extractedText.length > 60000) {
    return jsonResponse(
      { error: 'Extracted text exceeds the 60,000-character processing limit.' },
      413,
      corsHeaders
    );
  }

  if (circularId && circularVersionId) {
    const { data: versionRow, error: verCheckErr } = await adminClient
      .from('circular_versions')
      .select('id, circular_id, version_number')
      .eq('id', circularVersionId)
      .eq('circular_id', circularId)
      .maybeSingle();

    if (verCheckErr || !versionRow) {
      return jsonResponse({ error: 'Target circular version was not found.' }, 404, corsHeaders);
    }

    await adminClient
      .from('circular_versions')
      .update({ processing_status: 'AI Processing', processing_error: null })
      .eq('id', circularVersionId);
  }

  const geminiApiKey = Deno.env.get('GEMINI_API_KEY');
  if (!geminiApiKey || geminiApiKey.trim() === '') {
    const msg = 'GEMINI_API_KEY secret is not configured in Supabase Edge Function secrets.';
    if (circularVersionId) {
      await adminClient
        .from('circular_versions')
        .update({ processing_status: 'Failed', processing_error: msg })
        .eq('id', circularVersionId);
    }
    return jsonResponse({ error: msg }, 503, corsHeaders);
  }

  const ai = new GoogleGenAI({
    apiKey: geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const existingContext = (body.existingCirculars || [])
    .slice(0, 12)
    .map(
      (c) =>
        `- [${c.id}] ${c.circularNumber}: "${c.title}" | Summary: ${c.summary} | Excerpt: ${(c.rawText || '').slice(0, 500)}`
    )
    .join('\n');

  const prompt = `Analyze the following extracted text from university circular "${title}" (${circularNumber || 'Unspecified'}, Category: ${category}).
Return strictly grounded JSON containing:
1. detectedTitle: Official title in document (fallback "${title}").
2. detectedCircularNumber: Official circular number in document (fallback "${circularNumber}").
3. shortSummary: 1-2 sentence executive summary.
4. detailedSummary: 3-5 sentence administrative overview covering policy impact and instructions.
5. studentExplanation: Clear student-friendly summary ("What this means for you").
6. targetAudience: Target departments, programmes, semesters, or cohorts mentioned.
7. importantDates: Key dates extracted from the text, each with label, date (YYYY-MM-DD when explicit or raw date string), and pageReference.
8. extractedEvents: Structured academic calendar events with eventTitle, eventType (Examination Registration | Internal Assessment | Assignment Submission | Project Review | Fee Payment | Holiday | Academic Event), eventDate (YYYY-MM-DD), eventTime (optional HH:MM), description, location, and pageReference.
9. requiredActions: Array of concrete actions students must take.
10. importantInstructions: Array of key rules or compliance instructions.
11. clauses: Structured clauses with clauseNumber, heading, text, and pageReference.
12. potentialConflicts: Suggest potential contradictions ONLY against the existing published circulars listed below; never decide which circular is authoritative.

Existing published circulars:
${existingContext || 'None provided.'}

Extracted Document Text:
${extractedText.slice(0, 45000)}`;

  try {
    const result = await callGeminiWithRetry(ai, prompt);

    if (circularId && circularVersionId) {
      const clauses = Array.isArray(result.clauses)
        ? result.clauses.map((cl: Record<string, unknown>, idx: number) => ({
            id: `cl-${Date.now()}-${idx + 1}`,
            clauseNumber: String(cl.clauseNumber || idx + 1),
            heading: String(cl.heading || `Clause ${idx + 1}`),
            text: String(cl.text || ''),
            pageReference: String(cl.pageReference || 'Page 1'),
          }))
        : [];

      const importantDates = Array.isArray(result.importantDates)
        ? result.importantDates
            .filter((d: Record<string, unknown>) => Boolean(d.label && d.date))
            .map((d: Record<string, unknown>) => ({
              label: String(d.label),
              date: String(d.date),
              pageReference: String(d.pageReference || 'Page 1'),
            }))
        : [];

      const extractedEvents = Array.isArray(result.extractedEvents)
        ? result.extractedEvents.filter(
            (ev: Record<string, unknown>) =>
              Boolean(ev.eventTitle && ev.eventDate && /^\d{4}-\d{2}-\d{2}$/.test(String(ev.eventDate)))
          )
        : [];

      const metadataPayload = {
        clauses,
        shortSummary: String(result.shortSummary || ''),
        studentExplanation: String(result.studentExplanation || ''),
        targetAudienceText: String(result.targetAudience || 'Students'),
        importantDates,
        requiredActions: Array.isArray(result.requiredActions)
          ? result.requiredActions.map(String)
          : [],
        importantInstructions: Array.isArray(result.importantInstructions)
          ? result.importantInstructions.map(String)
          : [],
        analysisSource: 'gemini',
      };

      const { error: verUpdateErr } = await adminClient
        .from('circular_versions')
        .update({
          ai_summary: String(result.detailedSummary || result.shortSummary || ''),
          extracted_metadata: metadataPayload,
          processing_status: 'Completed',
          processing_error: null,
        })
        .eq('id', circularVersionId);

      if (verUpdateErr) {
        throw new Error(`Failed saving version metadata: ${verUpdateErr.message}`);
      }

      await adminClient.from('extracted_events').delete().eq('circular_version_id', circularVersionId);

      if (extractedEvents.length > 0) {
        const { error: evErr } = await adminClient.from('extracted_events').insert(
          extractedEvents.map((ev: Record<string, unknown>) => ({
            circular_id: circularId,
            circular_version_id: circularVersionId,
            event_title: String(ev.eventTitle),
            event_type: String(ev.eventType || 'Academic Event'),
            event_date: String(ev.eventDate),
            event_time: ev.eventTime ? String(ev.eventTime) : null,
            location: ev.location ? String(ev.location) : null,
            page_reference: String(ev.pageReference || 'Page 1'),
            description: String(ev.description || ev.eventTitle),
            approval_status: 'Pending',
          }))
        );
        if (evErr) {
          throw new Error(`Failed saving extracted events: ${evErr.message}`);
        }
      }

      // Never auto-publish: keep Draft/Processing circulars in 'Pending Review' for human sign-off
      await adminClient
        .from('circulars')
        .update({
          status: 'Pending Review',
          updated_at: new Date().toISOString(),
        })
        .eq('id', circularId)
        .in('status', ['Processing', 'Draft', 'Pending Review']);

      if (Array.isArray(result.potentialConflicts) && result.potentialConflicts.length > 0) {
        const conflictRows = result.potentialConflicts
          .filter(
            (c: Record<string, unknown>) =>
              Boolean(c.otherCircularId && c.conflictDescription && c.otherCircularId !== circularId)
          )
          .map((c: Record<string, unknown>) => ({
            circular_a_id: circularId,
            circular_b_id: String(c.otherCircularId),
            conflict_description: String(c.conflictDescription),
            severity:
              c.severity === 'High' || c.severity === 'Low' ? String(c.severity) : 'Medium',
            statement_a: String(c.statementA || ''),
            statement_b: String(c.statementB || ''),
            page_ref_a: String(c.pageRefA || 'Page 1'),
            page_ref_b: String(c.pageRefB || 'Page 1'),
            review_status: 'Pending Review',
            admin_notes: '',
            detected_by: 'gemini',
          }));

        if (conflictRows.length > 0) {
          await adminClient.from('circular_conflicts').insert(conflictRows);
        }
      }

      await adminClient.from('audit_logs').insert({
        user_id: user.id,
        user_name: String(profile.full_name || 'Administrator'),
        action: 'AI Edge Function Processed Circular',
        entity_type: 'circular',
        entity_id: circularNumber || circularId,
        details: `Extracted ${extractedEvents.length} event(s) and ${importantDates.length} important date(s); awaiting admin review.`,
      });
    }

    return jsonResponse(
      {
        source: 'gemini',
        model: 'gemini-4-hydrogen',
        persisted: Boolean(circularId && circularVersionId),
        result,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Gemini AI processing failed in Edge Function.';

    if (circularVersionId) {
      await adminClient
        .from('circular_versions')
        .update({
          processing_status: 'Failed',
          processing_error: message,
        })
        .eq('id', circularVersionId);
    }

    return jsonResponse({ error: message }, 502, corsHeaders);
  }
});
