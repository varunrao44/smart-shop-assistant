import {
  authenticateRequest,
  consumeDailyQuota,
  generateContent,
  getErrorResponse,
  jsonResponse,
  readRequestJson,
} from '../../server/gemini';

export const config = { runtime: 'edge' };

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
    !('message' in body) ||
    typeof body.message !== 'string' ||
    !body.message.trim() ||
    body.message.length > 500 ||
    !('systemPrompt' in body) ||
    typeof body.systemPrompt !== 'string' ||
    body.systemPrompt.length > 10000 ||
    !('conversationHistory' in body) ||
    !Array.isArray(body.conversationHistory)
  ) {
    return jsonResponse({ error: 'Invalid chat request.' }, 400);
  }

  const quotaError = await consumeDailyQuota(authenticated.client);
  if (quotaError) return quotaError;

  const history = body.conversationHistory
    .slice(-10)
    .filter(
      (message): message is { role: 'user' | 'assistant'; content: string } =>
        typeof message === 'object' &&
        message !== null &&
        'role' in message &&
        (message.role === 'user' || message.role === 'assistant') &&
        'content' in message &&
        typeof message.content === 'string' &&
        message.content.length <= 500
    )
    .map((message) => ({
      role: message.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: message.content }],
    }));

  try {
    const text = await generateContent(
      [...history, { role: 'user', parts: [{ text: body.message.trim() }] }],
      { temperature: 0.7, maxOutputTokens: 300 },
      body.systemPrompt
    );
    return jsonResponse({ text });
  } catch (error) {
    return getErrorResponse(error);
  }
}
