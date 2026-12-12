import { Platform } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { callGemini } from '../services/geminiClient';

/**
 * Transcribe audio with Gemini and extract the payment amount.
 */
export async function transcribeAndExtractAmount(audioUri: string): Promise<number | null> {
  try {
    const { audioBase64, mimeType } = await readAudio(audioUri);
    const result = await callGemini<{ transcription: string }>('/api/gemini/transcribe', {
      audioBase64,
      mimeType,
    });
    return extractAmount(result.transcription);
  } catch (error) {
    console.error('STT error:', error);
    throw error;
  }
}

async function readAudio(audioUri: string): Promise<{ audioBase64: string; mimeType: string }> {
  if (Platform.OS === 'web') {
    try {
      const blob = await fetch(audioUri).then((response) => {
        if (!response.ok) throw new Error('Could not read the recorded audio.');
        return response.blob();
      });
      const audioBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result !== 'string') {
            reject(new Error('Could not encode the recorded audio.'));
            return;
          }
          resolve(reader.result.slice(reader.result.indexOf(',') + 1));
        };
        reader.onerror = () =>
          reject(reader.error || new Error('Could not encode the recorded audio.'));
        reader.readAsDataURL(blob);
      });
      return {
        audioBase64,
        mimeType: blob.type.startsWith('audio/') ? blob.type.split(';')[0] : 'audio/webm',
      };
    } finally {
      URL.revokeObjectURL(audioUri);
    }
  }

  const audioBase64 = await FileSystem.readAsStringAsync(audioUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const mimeType = audioUri.toLowerCase().endsWith('.wav') ? 'audio/wav' : 'audio/mp4';
  return { audioBase64, mimeType };
}

/**
 * Extract numeric amount from text
 * Handles formats like:
 * - "45 rupees received"
 * - "Received rupees fifty"
 * - "₹50 received"
 * - "Payment of forty five rupees"
 */
export function extractAmount(text: string): number | null {
  const lowerText = text.toLowerCase();

  // Try to find numeric amounts first
  const numericMatches = lowerText.match(/(\d+(?:\.\d+)?)\s*(?:rupees?|rs\.?|₹)?/i);
  if (numericMatches) {
    return parseFloat(numericMatches[1]);
  }

  // Try to find word numbers
  const wordAmount = extractWordNumber(lowerText);
  if (wordAmount !== null) {
    return wordAmount;
  }

  return null;
}

/**
 * Convert word numbers to numeric values
 */
function extractWordNumber(text: string): number | null {
  const wordToNum: { [key: string]: number } = {
    zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5,
    six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
    eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
    sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
    thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70,
    eighty: 80, ninety: 90, hundred: 100, thousand: 1000,
  };

  // Look for word numbers
  const words = text.split(/\s+/);
  let total = 0;
  let current = 0;

  for (const word of words) {
    const cleanWord = word.replace(/[^\w]/g, '');
    const value = wordToNum[cleanWord];

    if (value !== undefined) {
      if (value === 100 || value === 1000) {
        current = current === 0 ? value : current * value;
      } else {
        current += value;
      }
    } else if (current > 0) {
      total += current;
      current = 0;
    }
  }

  total += current;
  return total > 0 ? total : null;
}
