import { createClient, SupabaseClient } from '@supabase/supabase-js';

export interface AuthenticatedRequest {
  client: SupabaseClient;
}

export function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return Response.json(body, { status });
}

export function getRequestHeader(
  request: {
    headers?: Headers | Record<string, string | string[] | undefined>;
  },
  name: string
): string | undefined {
  if (
    request.headers &&
    typeof (request.headers as Headers).get === 'function'
  ) {
    return (request.headers as Headers).get(name) || undefined;
  }
  const plainHeaders =
    request.headers && typeof (request.headers as Headers).get !== 'function'
      ? (request.headers as Record<string, string | string[] | undefined>)
      : undefined;
  const directValue = plainHeaders?.[name];
  if (typeof directValue === 'string') return directValue;
  if (Array.isArray(directValue)) return directValue[0];

  const lowerName = name.toLowerCase();
  const headerEntry = Object.entries(request.headers || {}).find(
    ([headerName]) => headerName.toLowerCase() === lowerName
  );
  const value = headerEntry?.[1];
  return typeof value === 'string' ? value : Array.isArray(value) ? value[0] : undefined;
}

export async function readRequestJson(request: {
  json?: () => Promise<unknown>;
  body?: unknown;
  [Symbol.asyncIterator]?: () => AsyncIterator<Uint8Array>;
}): Promise<unknown> {
  if (typeof request.json === 'function') {
    return request.json();
  }
  const asyncIterator = request[Symbol.asyncIterator];
  if (request.body && typeof asyncIterator === 'function') {
    const chunks: Uint8Array[] = [];
    const iterator = asyncIterator.call(request);
    while (iterator) {
      const next = await iterator.next();
      if (next.done) break;
      chunks.push(next.value);
    }
    const text = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString('utf8');
    return JSON.parse(text);
  }
  throw new Error('Request body must be valid JSON.');
}

export async function authenticateRequest(
  request: Request | {
    method?: string;
    headers?: Headers | Record<string, string | string[] | undefined>;
  }
): Promise<AuthenticatedRequest | Response> {
  if (request.method && request.method.toUpperCase() !== 'POST') {
    return jsonResponse({ error: 'Method not allowed.' }, 405);
  }

  const authorization = getRequestHeader(request, 'authorization');
  const token = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.EXPO_PUBLIC_SUPABASE_URL ||
    'https://zbfnlffyhaveicjauqre.supabase.co';
  const supabaseAnonKey =
    process.env.SUPABASE_ANON_KEY ||
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ||
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InpiZm5sZmZ5aGF2ZWljamF1cXJlIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTgwMzI0NDcsImV4cCI6MjExMzYwODQ0N30.YfH4BsMLqAPk4eOMSwodx9teBKlJ_woU45YvKnA6wT0';
  if (!token) {
    return jsonResponse({ error: 'Authentication is required.' }, 401);
  }
  if (!supabaseUrl || !supabaseAnonKey) {
    return jsonResponse({ error: 'Server authentication is not configured.' }, 500);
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

export async function consumeLiveVoiceTrial(
  client: SupabaseClient
): Promise<Response | null> {
  const { data, error } = await client.rpc('consume_live_voice_trial');
  if (error) {
    console.error('Failed to check live voice trial:', error);
    return jsonResponse({ error: 'Live voice trial is temporarily unavailable.' }, 503);
  }
  if (data !== true) {
    return jsonResponse(
      { error: 'You have already used your one live voice recording check.' },
      403
    );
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
  const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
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
