import { logger } from '../utils/logger.js';

// Supported languages
export type SupportedLanguage = 'hindi' | 'english' | 'punjabi';

// Language codes mapping
const LANGUAGE_CODES: Record<SupportedLanguage, string> = {
  hindi: 'hi',
  english: 'en',
  punjabi: 'pa',
};

// Unicode ranges for language detection
const LANGUAGE_PATTERNS = {
  hindi: /[\u0900-\u097F]/, // Devanagari script
  punjabi: /[\u0A00-\u0A7F]/, // Gurmukhi script
  english: /[a-zA-Z]/, // ASCII letters
};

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

// Detect language (improved heuristic for North Indian languages)
export const detectLanguage = (text: string): SupportedLanguage | 'unknown' => {
  // Check for Hindi (Devanagari)
  if (LANGUAGE_PATTERNS.hindi.test(text)) {
    return 'hindi';
  }

  // Check for Punjabi (Gurmukhi)
  if (LANGUAGE_PATTERNS.punjabi.test(text)) {
    return 'punjabi';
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
  targetLanguage: SupportedLanguage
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
        return await translateWithLibre(text, targetLanguage, sourceLang, libreUrl);
      }

      logger.warn('No translation API configured');
      return text;
    }

    const targetCode = LANGUAGE_CODES[targetLanguage];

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
  targetLanguage: SupportedLanguage,
  sourceLanguage: SupportedLanguage | 'unknown',
  baseUrl: string
): Promise<string> => {
  const targetCode = LANGUAGE_CODES[targetLanguage];
  const sourceCode = sourceLanguage !== 'unknown' ? LANGUAGE_CODES[sourceLanguage] : 'auto';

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
  targetLanguage: SupportedLanguage
): Promise<string[]> => {
  return Promise.all(texts.map(text => translateText(text, targetLanguage)));
};

// Translate to multiple languages at once (useful for storing translations)
export const translateToAll = async (
  text: string
): Promise<Record<SupportedLanguage, string>> => {
  const sourceLang = detectLanguage(text);

  const results: Record<SupportedLanguage, string> = {
    hindi: text,
    english: text,
    punjabi: text,
  };

  // Only translate to languages that are different from source
  const targetLanguages: SupportedLanguage[] = ['hindi', 'english', 'punjabi'];

  await Promise.all(
    targetLanguages
      .filter(lang => lang !== sourceLang)
      .map(async (lang) => {
        results[lang] = await translateText(text, lang);
      })
  );

  return results;
};
