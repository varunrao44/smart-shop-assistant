import * as ImageManipulator from 'expo-image-manipulator';
import { callGemini } from '../services/geminiClient';

export interface DetectedProduct {
  name: string;
  estimatedPrice: number;
  estimatedStock: number;
}

export async function analyzeShelfImage(imageUri: string): Promise<DetectedProduct[]> {
  try {
    const manipulatedImage = await ImageManipulator.manipulateAsync(
      imageUri,
      [{ resize: { width: 1280 } }],
      {
        compress: 0.6,
        format: ImageManipulator.SaveFormat.JPEG,
        base64: true,
      }
    );
    if (!manipulatedImage.base64) {
      throw new Error('Failed to prepare the image for analysis.');
    }

    const response = await callGemini<{ text: string }>('/api/gemini/vision', {
      imageBase64: manipulatedImage.base64,
      mimeType: 'image/jpeg',
    });

    const text = response.text;

    // Extract JSON from response (handle markdown code blocks)
    let jsonText = text.trim();
    
    // Remove markdown code blocks if present
    if (jsonText.startsWith('```')) {
      jsonText = jsonText.replace(/```json\n?/g, '').replace(/```\n?/g, '');
    }

    // Extract JSON array
    const jsonMatch = jsonText.match(/\[[\s\S]*\]/);
    if (!jsonMatch) {
      throw new Error('No valid JSON found in response. AI returned: ' + text.substring(0, 100));
    }

    const products: DetectedProduct[] = JSON.parse(jsonMatch[0]);
    
    if (!Array.isArray(products) || products.length === 0) {
      throw new Error('No products detected in the image');
    }

    if (
      products.some(
        (product) =>
          typeof product.name !== 'string' ||
          typeof product.estimatedPrice !== 'number' ||
          typeof product.estimatedStock !== 'number'
      )
    ) {
      throw new Error('The AI returned product details in an unexpected format.');
    }

    return products;
  } catch (error) {
    console.error('AI Vision error:', error);
    throw error;
  }
}
