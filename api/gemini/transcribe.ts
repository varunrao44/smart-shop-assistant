import {
  authenticateRequest,
  consumeDailyQuota,
  consumeLiveVoiceTrial,
  generateContent,
  getErrorResponse,
  jsonResponse,
  readRequestJson,
} from '../../server/gemini';

export const config = { runtime: 'edge' };

const ALLOWED_AUDIO_TYPES = [
  'audio/mp4',
  'audio/mpeg',
  'audio/wav',
  'audio/webm',
  'audio/ogg',
];

export default async function handler(request: Request): Promise<Response> {
  const authenticated = await authenticateRequest(request);
  if (authenticated instanceof Response) return authenticated;

  let body: unknown;
  try {
    body = await readRequestJson(request);
  } catch {
    return jsonResponse({ error: 'Request body must be valid JSON.' }, 400);
  }
  if (
    typeof body !== 'object' ||
    body === null ||
    !('audioBase64' in body) ||
    typeof body.audioBase64 !== 'string' ||
    body.audioBase64.length > 4_000_000 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(body.audioBase64) ||
    !('mimeType' in body) ||
    !ALLOWED_AUDIO_TYPES.includes(String(body.mimeType))
  ) {
    return jsonResponse({ error: 'Invalid or oversized audio recording.' }, 400);
  }

  const trialError = await consumeLiveVoiceTrial(authenticated.client);
  if (trialError) return trialError;

  const quotaError = await consumeDailyQuota(authenticated.client);
  if (quotaError) return quotaError;

  try {
    const transcription = await generateContent(
      [
        {
          role: 'user',
          parts: [
            {
              text: 'Transcribe the spoken payment notification accurately. Return only the spoken words, without commentary.',
            },
            {
              inlineData: {
                mimeType: body.mimeType,
                data: body.audioBase64,
              },
            },
          ],
        },
      ],
      { temperature: 0, maxOutputTokens: 256 }
    );
    return jsonResponse({ transcription });
  } catch (error) {
    return getErrorResponse(error);
  }
}
