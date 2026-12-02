import { GoogleGenAI, Type } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

interface TranslateRequest {
  circularId?: string;
  versionId?: string;
  title?: string;
  summary?: string;
  studentExplanation?: string;
  requiredActions?: string[];
  targetLanguage?: 'English' | 'Kannada' | 'Hindi';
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

  let body: TranslateRequest;
  try {
    body = (await req.json()) as TranslateRequest;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
  }

  const targetLanguage = body.targetLanguage;
  if (!targetLanguage || !['English', 'Kannada', 'Hindi'].includes(targetLanguage)) {
    return jsonResponse(
      { error: 'targetLanguage must be English, Kannada, or Hindi.' },
      400,
      corsHeaders
    );
  }

  const adminClient = createClient(supabaseUrl, supabaseServiceKey);
  const { data: profile } = await adminClient
    .from('profiles')
    .select('id, role')
    .eq('id', user.id)
    .maybeSingle();

  let title = body.title || '';
  let summary = body.summary || '';
  let studentExplanation = body.studentExplanation || '';
  let requiredActions = Array.isArray(body.requiredActions) ? body.requiredActions : [];
  let versionRow: Record<string, unknown> | null = null;

  if (profile?.role !== 'admin' && !body.circularId) {
    return jsonResponse(
      { error: 'circularId is required for student circular translations.' },
      400,
      corsHeaders
    );
  }

  if (body.circularId) {
    const { data: cirRow } = await adminClient
      .from('circulars')
      .select('id, title, status, current_version_id')
      .eq('id', body.circularId)
      .maybeSingle();

    if (!cirRow) {
      return jsonResponse({ error: 'Circular not found.' }, 404, corsHeaders);
    }

    if (profile?.role !== 'admin' && cirRow.status !== 'Published') {
      return jsonResponse(
        { error: 'Students may only access translations of published circulars.' },
        403,
        corsHeaders
      );
    }

    const verId = body.versionId || cirRow.current_version_id;
    if (verId) {
      const { data: vData } = await adminClient
        .from('circular_versions')
        .select('id, ai_summary, extracted_metadata')
        .eq('id', verId)
        .eq('circular_id', cirRow.id)
        .maybeSingle();

      if (vData) {
        versionRow = vData as Record<string, unknown>;
        const meta = (versionRow.extracted_metadata || {}) as Record<string, unknown>;
        const translations = (meta.translations || {}) as Record<string, Record<string, unknown>>;
        const cached = translations[targetLanguage];
        if (cached && cached.summary) {
          return jsonResponse({ language: targetLanguage, cached: true, result: cached }, 200, corsHeaders);
        }

        title = String(cirRow.title || title);
        summary = String(versionRow.ai_summary || meta.shortSummary || summary);
        studentExplanation = String(meta.studentExplanation || studentExplanation);
        if (Array.isArray(meta.requiredActions)) {
          requiredActions = meta.requiredActions.map(String);
        }
      }
    }
  }

  if (!summary && !studentExplanation) {
    return jsonResponse(
      { error: 'Circular summary content is required for translation.' },
      400,
      corsHeaders
    );
  }

  if (title.length > 500 || summary.length > 12000 || studentExplanation.length > 12000) {
    return jsonResponse(
      { error: 'Translation input exceeds maximum allowed character length.' },
      413,
      corsHeaders
    );
  }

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

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Translate the following official university circular summary, student explanation, and required action items accurately into ${targetLanguage} (use authentic Kannada script for Kannada, Devanagari script for Hindi, natural clear English for English). Keep dates, circular numbers, room numbers, and fee figures exact.\n\nTitle: ${title}\nSummary: ${summary}\nStudent Explanation: ${studentExplanation}\nRequired Actions:\n${requiredActions.join('\n')}`,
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

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      translatedTitle?: string;
      summary?: string;
      studentExplanation?: string;
      requiredActions?: string[];
    };

    const resultPayload = {
      language: targetLanguage,
      translatedTitle: parsed.translatedTitle || title,
      summary: parsed.summary || summary,
      studentExplanation: parsed.studentExplanation || studentExplanation,
      requiredActions: Array.isArray(parsed.requiredActions)
        ? parsed.requiredActions
        : requiredActions,
      generatedAt: new Date().toISOString(),
    };

    // Persist cached translation in PostgreSQL circular_versions.extracted_metadata
    if (versionRow) {
      const meta = (versionRow.extracted_metadata || {}) as Record<string, unknown>;
      const prevTranslations = (meta.translations || {}) as Record<string, unknown>;
      await adminClient
        .from('circular_versions')
        .update({
          extracted_metadata: {
            ...meta,
            translations: {
              ...prevTranslations,
              [targetLanguage]: resultPayload,
            },
          },
        })
        .eq('id', String(versionRow.id));
    }

    return jsonResponse(
      {
        language: targetLanguage,
        cached: false,
        result: resultPayload,
      },
      200,
      corsHeaders
    );
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Translation failed.' },
      502,
      corsHeaders
    );
  }
});
