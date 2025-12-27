import { logger } from '../utils/logger.js';

// Type definitions for translation API responses
interface GoogleTranslateResponse {
  data: {
    translations: Array<{
      translatedText: string;
    }>;
  };
}

interface LibreTranslateResponse {
  translatedText: string;
}

// Translation cache (in production, use Redis)
const translationCache = new Map<string, string>();

// Generate cache key
const getCacheKey = (text: string, targetLang: string): string => {
  return `${targetLang}:${text.substring(0, 50)}:${text.length}`;
};

// Detect language (simple heuristic)
export const detectLanguage = (text: string): 'telugu' | 'english' | 'unknown' => {
  // Telugu Unicode range: 0C00-0C7F
  const teluguRegex = /[\u0C00-\u0C7F]/;

  if (teluguRegex.test(text)) {
    return 'telugu';
  }

  // If mostly ASCII, assume English
  const asciiChars = text.match(/[a-zA-Z]/g) || [];
  if (asciiChars.length > text.length * 0.3) {
    return 'english';
  }

  return 'unknown';
};

// Translate text using Google Translate API
export const translateText = async (
  text: string,
  targetLanguage: 'telugu' | 'english'
): Promise<string> => {
  // Check cache first
  const cacheKey = getCacheKey(text, targetLanguage);
  const cached = translationCache.get(cacheKey);
  if (cached) {
    return cached;
  }

  // Detect source language
  const sourceLang = detectLanguage(text);

  // If already in target language, return as is
  if (sourceLang === targetLanguage) {
    return text;
  }

  try {
    // Use Google Translate API
    const apiKey = process.env.GOOGLE_TRANSLATE_API_KEY;

    if (!apiKey) {
      // Fallback: Use LibreTranslate if configured
      const libreUrl = process.env.LIBRETRANSLATE_URL;
      if (libreUrl) {
        return await translateWithLibre(text, targetLanguage, libreUrl);
      }

      logger.warn('No translation API configured');
      return text;
    }

    const targetCode = targetLanguage === 'telugu' ? 'te' : 'en';

    const response = await fetch(
      `https://translation.googleapis.com/language/translate/v2?key=${apiKey}`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          q: text,
          target: targetCode,
        }),
      }
    );

    if (!response.ok) {
      throw new Error(`Translation API error: ${response.status}`);
    }

    const data = (await response.json()) as GoogleTranslateResponse;
    const translatedText = data.data.translations[0].translatedText;

    // Cache the result
    translationCache.set(cacheKey, translatedText);

    // Limit cache size
    if (translationCache.size > 10000) {
      const firstKey = translationCache.keys().next().value;
      if (firstKey) {
        translationCache.delete(firstKey);
      }
    }

    return translatedText;
  } catch (error) {
    logger.error('Translation error:', error);
    return text; // Return original text on error
  }
};

// Translate using LibreTranslate (self-hosted alternative)
const translateWithLibre = async (
  text: string,
  targetLanguage: 'telugu' | 'english',
  baseUrl: string
): Promise<string> => {
  const targetCode = targetLanguage === 'telugu' ? 'te' : 'en';
  const sourceCode = targetLanguage === 'telugu' ? 'en' : 'te';

  const response = await fetch(`${baseUrl}/translate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      q: text,
      source: sourceCode,
      target: targetCode,
    }),
  });

  if (!response.ok) {
    throw new Error(`LibreTranslate error: ${response.status}`);
  }

  const data = (await response.json()) as LibreTranslateResponse;
  return data.translatedText;
};

// Batch translate (for efficiency)
export const batchTranslate = async (
  texts: string[],
  targetLanguage: 'telugu' | 'english'
): Promise<string[]> => {
  return Promise.all(texts.map(text => translateText(text, targetLanguage)));
};
