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
    !('imageBase64' in body) ||
    typeof body.imageBase64 !== 'string' ||
    body.imageBase64.length > 4_000_000 ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(body.imageBase64) ||
    !('mimeType' in body) ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(String(body.mimeType))
  ) {
    return jsonResponse({ error: 'Invalid or oversized image.' }, 400);
  }

  const quotaError = await consumeDailyQuota(authenticated.client);
  if (quotaError) return quotaError;

  const prompt = `Analyze this image of shop products. Return ONLY a valid JSON array. For each visible product include:
- name: product name, include brand if readable
- estimatedPrice: estimated price in Indian rupees as a number
- estimatedStock: estimated visible quantity as an integer
Do not include products shown only in advertisements. Example: [{"name":"Parle-G Biscuits","estimatedPrice":50,"estimatedStock":10}]`;

  try {
    const text = await generateContent(
      [
        {
          role: 'user',
          parts: [
            { text: prompt },
            {
              inlineData: {
                mimeType: body.mimeType,
                data: body.imageBase64,
              },
            },
          ],
        },
      ],
      { temperature: 0.3, maxOutputTokens: 2048 }
    );
    return jsonResponse({ text });
  } catch (error) {
    return getErrorResponse(error);
  }
}
