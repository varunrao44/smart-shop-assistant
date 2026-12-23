import { getSupabaseClient } from './supabase';

export async function callGemini<T>(
  endpoint: string,
  payload: Record<string, unknown>
): Promise<T> {
  const client = getSupabaseClient();
  let { data, error } = await client.auth.getSession();
  if (error) throw error;

  if (!data.session) {
    const refreshed = await client.auth.refreshSession();
    data = refreshed.data;
    error = refreshed.error;
    if (error) throw error;
  }
  if (!data.session) {
    throw new Error('Please sign in again to use AI features.');
  }

  const response = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify(payload),
  });

  const result: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof result === 'object' &&
      result !== null &&
      'error' in result &&
      typeof result.error === 'string'
        ? result.error
        : `AI request failed (${response.status}).`;
    throw new Error(message);
  }

  if (typeof result !== 'object' || result === null) {
    throw new Error('The AI service returned an invalid response.');
  }

  return result as T;
}

export async function hasUsedLiveVoiceTrial(): Promise<boolean> {
  const client = getSupabaseClient();
  const { data, error } = await client.rpc('has_used_live_voice_trial');
  if (error) throw error;
  return data === true;
}
