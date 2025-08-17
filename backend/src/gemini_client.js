import axios from 'axios';
import fs from 'fs/promises';
import path from 'path';
import logger from './utils/logger.js';
import { fileURLToPath } from 'url';
import { validateGeminiResponse } from './utils/validation.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const promptPath = path.resolve(__dirname, './prompts/gemini_prompt.txt');

async function loadPrompt() {
  try {
    return await fs.readFile(promptPath, 'utf8');
  } catch (e) {
    logger.warn('Gemini prompt file missing, using inline fallback');
    return `You are a tiffin-centre voice agent. The user may speak Telugu/Tamil/Hindi/English. Detect language and always reply in the same language.

When given a user utterance, return ONLY a JSON blob (no commentary or extra text) matching this schema exactly:

{
  "language": "<te|ta|hi|en>",
  "intent": "<new_order|update_order|status_query|greeting|cancel_order|smalltalk|followup|unknown>",
  "name": "<string|null>",
  "phone": "<string|null>",
  "items": [{"item":"<string>","qty":<int>}],
  "status": "<received|preparing|ready|delivered|null>",
  "notes":"<string|null>"
}

If required info is missing (e.g., qty or name), return intent 'followup' and include in 'notes' a terse question (in the same language) that prompts the user for the missing field.`;
  }
}

export async function extractIntent(transcript, { sessionId, languageHint } = {}) {
  const systemPrompt = await loadPrompt();
  const basePayload = {
    contents: [
      {
        role: 'user',
        parts: [
          { text: `${systemPrompt}\n\nTranscript: "${transcript}"\nLanguage hint: ${languageHint || 'auto'}\nReturn ONLY JSON.` }
        ]
      }
    ],
    generationConfig: { temperature: 0, maxOutputTokens: 512, responseMimeType: 'application/json' }
  };

  const attempt = async (payload) => {
    const configured = process.env.GEMINI_API_ENDPOINT;
    const candidates = [
      configured,
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent',
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:generateContent',
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-pro:generateContent'
    ].filter(Boolean);

    let lastError = null;
    for (const base of candidates) {
      const url = `${base}?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
      try {
        const resp = await axios.post(url, payload, { headers: { 'Content-Type': 'application/json' }, timeout: 15000 });
        const text = resp.data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (!text) throw new Error('Empty response from Gemini');
        const parsed = JSON.parse(text.replace(/```json\s*|```/g, '').trim());
        logger.debug('Gemini request succeeded', { urlBase: base });
        return validateGeminiResponse(parsed);
      } catch (e) {
        lastError = e;
        const status = e?.response?.status;
        logger.warn('Gemini request failed', { urlBase: base, status, error: e.message });
        // Only try next candidate on 404/400 series; for other errors (e.g., 401), still try next
        continue;
      }
    }
    throw lastError || new Error('All Gemini endpoints failed');
  };

  const timer = logger.startTimer('gemini-extract', { sessionId });
  try {
    const res = await attempt(basePayload);
    timer.end({ success: true, intent: res.intent, language: res.language });
    return res;
  } catch (e) {
    logger.warn('Gemini parse failed on first attempt, retrying once with stricter instruction', { sessionId, error: e.message });
    const retryPayload = {
      ...basePayload,
      contents: [
        {
          role: 'user',
          parts: [
            { text: `${systemPrompt}\n\nSTRICT: Return only valid JSON object, no code fences, no markdown. If unsure, respond with {"language":"en","intent":"followup","name":null,"phone":null,"items":[],"status":null,"notes":"Please repeat clearly"}.\nTranscript: "${transcript}"` }
          ]
        }
      ]
    };
    try {
      const res2 = await attempt(retryPayload);
      timer.end({ success: true, intent: res2.intent, language: res2.language, retried: true });
      return res2;
    } catch (e2) {
      timer.end({ success: false });
      logger.error('Gemini extractIntent failed', { sessionId, error: e2.message });
      return { language: 'en', intent: 'followup', name: null, phone: null, items: [], status: null, notes: "I didn't understand — could you repeat?" };
    }
  }
}
