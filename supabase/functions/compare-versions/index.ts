import { GoogleGenAI, Type } from '@google/genai';
import { createClient } from '@supabase/supabase-js';

interface CompareVersionsRequest {
  circularId?: string;
  circularNumber?: string;
  title?: string;
  oldVersionLabel?: string;
  newVersionLabel?: string;
  oldVersionNumber?: number;
  newVersionNumber?: number;
  newVersionId?: string;
  oldText?: string;
  newText?: string;
  diffSummaryText?: string;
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

  const adminClient = createClient(supabaseUrl, supabaseServiceKey);
  const { data: profile } = await adminClient
    .from('profiles')
    .select('id, role')
    .eq('id', user.id)
    .maybeSingle();

  let body: CompareVersionsRequest;
  try {
    body = (await req.json()) as CompareVersionsRequest;
  } catch {
    return jsonResponse({ error: 'Invalid JSON request body.' }, 400, corsHeaders);
  }

  const circularId = typeof body.circularId === 'string' ? body.circularId.trim() : '';
  const oldText = typeof body.oldText === 'string' ? body.oldText.trim() : '';
  const newText = typeof body.newText === 'string' ? body.newText.trim() : '';

  if (circularId && profile?.role !== 'admin') {
    const { data: cirRow } = await adminClient
      .from('circulars')
      .select('id, status')
      .eq('id', circularId)
      .maybeSingle();
    if (!cirRow || cirRow.status !== 'Published') {
      return jsonResponse(
        { error: 'Students may only compare published circulars.' },
        403,
        corsHeaders
      );
    }
  }

  if (oldText.length < 10 || newText.length < 10) {
    return jsonResponse(
      { error: 'Both old and new version extracted texts are required for comparison.' },
      400,
      corsHeaders
    );
  }

  if (oldText.length > 50000 || newText.length > 50000) {
    return jsonResponse(
      { error: 'Version extracted texts exceed the 50,000-character comparison limit.' },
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
    const prompt = `Compare two versions of university circular "${body.title || 'Circular'}" (${body.circularNumber || ''}).
Old Version: ${body.oldVersionLabel || 'v1.0'}
New Version: ${body.newVersionLabel || 'v2.0'}

Computed Section/Date Diff Summary:
${body.diffSummaryText || 'See extracted texts below.'}

Old Version Extracted Text:
${oldText.slice(0, 18000)}

New Version Extracted Text:
${newText.slice(0, 18000)}

Provide a clear, accurate, student-friendly explanation of ONLY what actually changed between the two versions, citing available [Page N] references where present. Never invent changes not supported by the extracted text.`;

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: prompt,
      config: {
        systemInstruction:
          'You are CircularDiff Academic Assistant. Summarize version differences strictly from the provided extracted texts and cite [Page N] references wherever present in the text.',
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

    // Persist cached explanation when caller is admin and version ID is provided
    if (
      profile?.role === 'admin' &&
      body.newVersionId &&
      body.oldVersionNumber &&
      body.newVersionNumber &&
      parsed.studentExplanation
    ) {
      const { data: verRow } = await adminClient
        .from('circular_versions')
        .select('id, extracted_metadata')
        .eq('id', body.newVersionId)
        .maybeSingle();

      if (verRow) {
        const meta = (verRow.extracted_metadata || {}) as Record<string, unknown>;
        const prevComparisons = (meta.versionComparisons || {}) as Record<string, unknown>;
        const pairKey = `${body.oldVersionNumber}->${body.newVersionNumber}`;
        await adminClient
          .from('circular_versions')
          .update({
            extracted_metadata: {
              ...meta,
              versionComparisons: {
                ...prevComparisons,
                [pairKey]: {
                  oldVersionNumber: body.oldVersionNumber,
                  newVersionNumber: body.newVersionNumber,
                  studentExplanation: parsed.studentExplanation,
                  keyHighlights: Array.isArray(parsed.keyHighlights) ? parsed.keyHighlights : [],
                  generatedAt: new Date().toISOString(),
                  source: 'gemini',
                },
              },
            },
          })
          .eq('id', body.newVersionId);
      }
    }

    return jsonResponse(
      {
        source: 'gemini',
        result: {
          studentExplanation: parsed.studentExplanation || '',
          keyHighlights: Array.isArray(parsed.keyHighlights) ? parsed.keyHighlights : [],
        },
      },
      200,
      corsHeaders
    );
  } catch (err) {
    return jsonResponse(
      { error: err instanceof Error ? err.message : 'Version comparison failed.' },
      502,
      corsHeaders
    );
  }
});
