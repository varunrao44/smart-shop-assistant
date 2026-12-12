import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface AuthenticatedRequest {
  client: SupabaseClient;
}

export function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status });
}

export async function authenticateRequest(
  request: Request
): Promise<AuthenticatedRequest | Response> {
  if (request.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const authorization = request.headers.get('authorization');
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
  if (!token || !supabaseUrl || !supabaseAnonKey) {
    return jsonResponse({ error: 'Authentication is required.' }, 401);
  }

  const client = createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    global: {
      headers: { Authorization: `Bearer ${token}` },
    },
  });
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) {
    return jsonResponse({ error: 'Your session is invalid or expired. Please sign in again.' }, 401);
  }

  return { client };
}

export async function consumeDailyQuota(client: SupabaseClient): Promise<Response | null> {
  const { data, error } = await client.rpc('consume_ai_request');
  if (error) {
    console.error('Failed to check Gemini daily quota:', error);
    return jsonResponse({ error: 'AI usage limit is temporarily unavailable.' }, 503);
  }
  if (data !== true) {
    return jsonResponse({ error: 'Daily AI limit reached. Try again tomorrow.' }, 429);
  }
  return null;
}

export async function generateContent(
  contents: Array<Record<string, unknown>>,
  generationConfig: Record<string, unknown>,
  systemInstruction?: string
): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('Gemini is not configured on the server.');
  }
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        contents,
        ...(systemInstruction
          ? { systemInstruction: { parts: [{ text: systemInstruction }] } }
          : {}),
        generationConfig,
      }),
    }
  );

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const providerMessage =
      typeof result === 'object' &&
      result !== null &&
      'error' in result &&
      typeof result.error === 'object' &&
      result.error !== null &&
      'message' in result.error &&
      typeof result.error.message === 'string'
        ? result.error.message
        : `Gemini request failed (${response.status}).`;
    const error = new Error(providerMessage);
    Object.assign(error, { status: response.status });
    throw error;
  }

  if (
    typeof result !== 'object' ||
    result === null ||
    !('candidates' in result) ||
    !Array.isArray(result.candidates)
  ) {
    throw new Error('Gemini returned an invalid response.');
  }

  const candidate = result.candidates[0];
  if (
    typeof candidate !== 'object' ||
    candidate === null ||
    !('content' in candidate) ||
    typeof candidate.content !== 'object' ||
    candidate.content === null ||
    !('parts' in candidate.content) ||
    !Array.isArray(candidate.content.parts)
  ) {
    throw new Error('Gemini did not return any content.');
  }

  const text = candidate.content.parts
    .map((part: unknown) =>
      typeof part === 'object' &&
      part !== null &&
      'text' in part &&
      typeof part.text === 'string'
        ? part.text
        : ''
    )
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini returned an empty response.');
  }
  return text;
}

export function getErrorResponse(error: unknown): Response {
  const status =
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof error.status === 'number' &&
    error.status === 429
      ? 429
      : 502;
  const message =
    error instanceof Error ? error.message : 'The AI request failed unexpectedly.';
  console.error('Gemini request failed:', error);
  return jsonResponse({ error: message }, status);
}
