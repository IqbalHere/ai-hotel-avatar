import axios from 'axios';
import logger from '../utils/logger.js';

export class LLMService {
  constructor() {
    this.provider = (process.env.LLM_PROVIDER || 'gemini').toLowerCase();
    this.requestQueue = [];
    this.maxRequestsPerMinute = parseInt(process.env.LLM_RATE_LIMIT_RPM) || 60;

    if (this.provider === 'azure_openai') {
      this.azure = {
        apiKey: process.env.AZURE_OPENAI_KEY,
        endpoint: process.env.AZURE_OPENAI_ENDPOINT,
        deployment: process.env.AZURE_OPENAI_DEPLOYMENT
      };
      if (!this.azure.apiKey || !this.azure.endpoint || !this.azure.deployment) {
        throw new Error('Azure OpenAI configuration is missing');
      }
      logger.info('LLM service initialized (Azure OpenAI)', {
        endpoint: this.azure.endpoint,
        deployment: this.azure.deployment,
        rateLimit: this.maxRequestsPerMinute
      });
    } else {
      // Default to Gemini
      this.gemini = {
        apiKey: process.env.GEMINI_API_KEY,
        endpoint: process.env.GEMINI_API_ENDPOINT
      };
      if (!this.gemini.apiKey || !this.gemini.endpoint) {
        throw new Error('Gemini configuration is missing');
      }
      logger.info('LLM service initialized (Gemini)', {
        endpoint: this.gemini.endpoint,
        rateLimit: this.maxRequestsPerMinute
      });
    }
  }

  async extractIntent(transcript, context = {}) {
    const label = this.provider === 'azure_openai' ? 'azure-openai-call' : 'gemini-call';
    const timer = logger.startTimer(label, {
      sessionId: context.sessionId,
      transcriptLength: transcript?.length || 0
    });
    try {
      if (this.isDevStubConfig()) {
        const result = this.getFollowup(transcript);
        timer.end({ success: true, intent: result.intent, language: result.language });
        logger.debug('LLM dev-stub in use, returning followup', { sessionId: context.sessionId });
        return result;
      }

      await this.checkRateLimit();

      let parsed;
      if (this.provider === 'azure_openai') {
        const payload = this.buildAzureChatPayload(transcript, context);
        const url = `${this.azure.endpoint}/openai/deployments/${this.azure.deployment}/chat/completions?api-version=2024-02-15-preview`;
        const headers = { 'Content-Type': 'application/json', 'api-key': this.azure.apiKey };
        const resp = await axios.post(url, payload, { headers, timeout: 15000 });
        const text = resp.data?.choices?.[0]?.message?.content?.trim();
        if (!text) throw new Error('Empty response from Azure OpenAI');
        parsed = this.parseStrictJSON(text);
      } else {
        const payload = this.buildGeminiPayload(transcript, context);
        // Gemini supports API key via query param or header; prefer query param
        const url = `${this.gemini.endpoint}?key=${encodeURIComponent(this.gemini.apiKey)}`;
        const headers = { 'Content-Type': 'application/json' };
        const resp = await axios.post(url, payload, { headers, timeout: 15000 });
        const text = resp.data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (!text) throw new Error('Empty response from Gemini');
        parsed = this.parseStrictJSON(text);
      }

      timer.end({ success: true, intent: parsed.intent, language: parsed.language });
      return parsed;
    } catch (error) {
      timer.end({ success: false });
      const isDns = typeof error?.message === 'string' && error.message.includes('ENOTFOUND');
      const logFn = isDns || this.isDevStubConfig() ? logger.warn : logger.error;
      logFn('LLM extraction failed', {
        provider: this.provider,
        sessionId: context.sessionId,
        error: error.message,
        transcript: process.env.NODE_ENV === 'development' ? transcript : '[MASKED]'
      });
      return this.getFollowup(transcript);
    }
  }

  buildAzureChatPayload(transcript, context) {
    const system = `You are a tiffin-centre voice agent. The user may speak Telugu/Tamil/Hindi/English. Detect language and always reply in the same language. Return ONLY valid JSON, no commentary or extra text, strictly matching the schema. If required fields are missing return intent "followup" with notes describing the missing fields and keep other fields null or empty arrays. Schema: {"language":"<te|ta|hi|en>","intent":"<new_order|update_order|status_query|greeting|cancel_order|smalltalk|followup|unknown>","name":"<string|null>","phone":"<string|null>","items":[{"item":"<string>","qty":<int>}],"status":"<received|preparing|ready|delivered|null>","notes":"<string|null>"}`;
    const user = `Transcript: "${transcript}"\nContext: Session ID ${context.sessionId}, Language preference: ${context.language || 'auto'}\nRespond with JSON only.`;
    return {
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user }
      ],
      temperature: 0,
      max_tokens: 300,
      response_format: { type: 'json_object' }
    };
  }

  buildGeminiPayload(transcript, context) {
    const instruction = `You are a tiffin-centre voice agent. The user may speak Telugu/Tamil/Hindi/English. Detect language and always reply in the same language. Return ONLY valid JSON, no commentary or extra text, strictly matching the schema. If required fields are missing return intent "followup" with notes describing the missing fields and keep other fields null or empty arrays. Schema: {"language":"<te|ta|hi|en>","intent":"<new_order|update_order|status_query|greeting|cancel_order|smalltalk|followup|unknown>","name":"<string|null>","phone":"<string|null>","items":[{"item":"<string>","qty":<int>}],"status":"<received|preparing|ready|delivered|null>","notes":"<string|null>"}`;
    const user = `Transcript: "${transcript}"\nContext: Session ID ${context.sessionId}, Language preference: ${context.language || 'auto'}\nRespond with JSON only.`;
    return {
      contents: [
        {
          role: 'user',
          parts: [
            { text: instruction + "\n\n" + user }
          ]
        }
      ],
      generationConfig: {
        temperature: 0,
        maxOutputTokens: 512,
        // Some Gemini endpoints ignore this, but include when supported
        responseMimeType: 'application/json'
      }
    };
  }

  parseStrictJSON(text) {
    const cleaned = text.replace(/```json\s*|```/g, '').trim();
    const parsed = JSON.parse(cleaned);
    // minimal normalization
    const validLanguages = ['te', 'ta', 'hi', 'en'];
    if (!validLanguages.includes(parsed.language)) parsed.language = 'en';
    if (!Array.isArray(parsed.items)) parsed.items = [];
    parsed.items = parsed.items
      .filter(i => i && i.item && i.qty)
      .map(i => ({ item: String(i.item).trim(), qty: Math.max(1, Math.min(100, parseInt(i.qty) || 1)) }));
    return parsed;
  }

  getFollowup(transcript) {
    return {
      language: 'en',
      intent: 'followup',
      name: null,
      phone: null,
      items: [],
      status: null,
      notes: 'Could you please clarify your order?'
    };
  }

  async checkRateLimit() {
    const now = Date.now();
    this.requestQueue = this.requestQueue.filter(t => now - t < 60000);
    if (this.requestQueue.length >= this.maxRequestsPerMinute) {
      const wait = 60000 - (now - this.requestQueue[0]);
      await new Promise(r => setTimeout(r, wait));
    }
    this.requestQueue.push(now);
  }

  async healthCheck() {
    try {
      if (this.isDevStubConfig()) {
        // In dev with placeholder config, skip remote check
        return false;
      }
      if (this.provider === 'azure_openai') {
        const payload = this.buildAzureChatPayload('ping', { sessionId: 'health' });
        const url = `${this.azure.endpoint}/openai/deployments/${this.azure.deployment}/chat/completions?api-version=2024-02-15-preview`;
        const headers = { 'Content-Type': 'application/json', 'api-key': this.azure.apiKey };
        const resp = await axios.post(url, payload, { headers, timeout: 8000 });
        return !!resp.data?.choices?.length;
      } else {
        const payload = this.buildGeminiPayload('ping', { sessionId: 'health' });
        const url = `${this.gemini.endpoint}?key=${encodeURIComponent(this.gemini.apiKey)}`;
        const headers = { 'Content-Type': 'application/json' };
        const resp = await axios.post(url, payload, { headers, timeout: 8000 });
        const text = resp.data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        return !!text;
      }
    } catch (e) {
      const isDns = typeof e?.message === 'string' && e.message.includes('ENOTFOUND');
      const logFn = isDns || this.isDevStubConfig() ? logger.warn : logger.error;
      logFn('LLM health check failed', { provider: this.provider, error: e.message });
      return false;
    }
  }

  getStats() {
    return {
      provider: this.provider,
      requestsInLastMinute: this.requestQueue.length,
      maxRequestsPerMinute: this.maxRequestsPerMinute
    };
  }

  isDevStubConfig() {
    try {
      if (process.env.NODE_ENV !== 'development') return false;
      if (this.provider === 'azure_openai') {
        const endpoint = (this.azure?.endpoint || '').toLowerCase();
        const key = this.azure?.apiKey || '';
        return endpoint.includes('example-resource.openai.azure.com') || key.startsWith('dev-key') || key.includes('placeholder');
      } else {
        const endpoint = (this.gemini?.endpoint || '').toLowerCase();
        const key = this.gemini?.apiKey || '';
        return endpoint.includes('example.com') || key.startsWith('dev-key') || key.includes('placeholder');
      }
    } catch {
      return false;
    }
  }
}
