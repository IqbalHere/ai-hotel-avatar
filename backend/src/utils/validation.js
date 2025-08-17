import Joi from 'joi';
import logger from './logger.js';

// Environment variables validation schema
const envSchema = Joi.object({
  PORT: Joi.number().integer().min(1).max(65535).default(8080),
  NODE_ENV: Joi.string().valid('development', 'production', 'test').default('development'),
  SESSION_SECRET: Joi.string().min(32).required(),
  
  // Google Sheets
  GOOGLE_SHEETS_ID: Joi.string().required(),
  GOOGLE_SERVICE_ACCOUNT_JSON_PATH: Joi.string().required(),
  
  // LLM Configuration (Gemini or Azure OpenAI)
  LLM_PROVIDER: Joi.string().valid('gemini', 'azure_openai').default('gemini'),
  // Azure OpenAI keys when provider is azure_openai
  AZURE_OPENAI_KEY: Joi.string().when('LLM_PROVIDER', { is: 'azure_openai', then: Joi.required(), otherwise: Joi.optional() }),
  AZURE_OPENAI_ENDPOINT: Joi.string().uri().when('LLM_PROVIDER', { is: 'azure_openai', then: Joi.required(), otherwise: Joi.optional() }),
  AZURE_OPENAI_DEPLOYMENT: Joi.string().when('LLM_PROVIDER', { is: 'azure_openai', then: Joi.required(), otherwise: Joi.optional() }),
  // Gemini keys when provider is gemini
  GEMINI_API_KEY: Joi.string().when('LLM_PROVIDER', { is: 'gemini', then: Joi.required(), otherwise: Joi.optional() }),
  GEMINI_API_ENDPOINT: Joi.string().uri().when('LLM_PROVIDER', { is: 'gemini', then: Joi.required(), otherwise: Joi.optional() }),
  
  // Azure Speech Services (optional for Web Speech API demo)
  AZURE_SPEECH_KEY: Joi.string().optional(),
  AZURE_SPEECH_REGION: Joi.string().optional(),
  
  // Azure TTS (optional for Web Speech API demo)
  AZURE_TTS_KEY: Joi.string().optional(),
  AZURE_TTS_REGION: Joi.string().optional(),
  
  // Avatar
  AVATAR_PROVIDER: Joi.string().valid('readyplayerme', 'did').default('readyplayerme'),
  AVATAR_TOKEN: Joi.string().optional(),
  
  // Admin
  ADMIN_API_KEY: Joi.string().required(),
  
  // Optional configurations
  KEY_VAULT_URI: Joi.string().uri().optional(),
  REDIS_URL: Joi.string().uri().optional(),
  LOG_LEVEL: Joi.string().valid('error', 'warn', 'info', 'debug').default('info'),
  MASK_PII: Joi.boolean().default(true),
  MAX_SESSIONS_PER_IP: Joi.number().integer().min(1).max(10).default(2),
  LLM_RATE_LIMIT_RPM: Joi.number().integer().min(1).max(1000).default(60)
}).unknown(true);

// Gemini response schema (strict validation)
const geminiResponseSchema = Joi.object({
  language: Joi.string().valid('te', 'ta', 'hi', 'en').required(),
  intent: Joi.string().valid(
    'new_order', 
    'update_order', 
    'status_query', 
    'greeting', 
    'cancel_order', 
    'smalltalk', 
    'followup', 
    'unknown'
  ).required(),
  name: Joi.string().allow(null).optional(),
  phone: Joi.string().pattern(/^[\d\+\-\s\(\)]+$/).allow(null).optional(),
  items: Joi.array().items(
    Joi.object({
      item: Joi.string().required(),
      qty: Joi.number().integer().min(1).max(100).required()
    })
  ).default([]),
  status: Joi.string().valid('received', 'preparing', 'ready', 'delivered').allow(null).optional(),
  notes: Joi.string().allow(null).optional()
});

// Audio frame validation schema
const audioFrameSchema = Joi.object({
  sequence: Joi.number().integer().min(0).required(),
  timestamp: Joi.number().integer().min(0).required(),
  format: Joi.string().valid('pcm', 'opus').default('pcm'),
  sampleRate: Joi.number().integer().valid(16000, 48000).default(16000),
  channels: Joi.number().integer().valid(1, 2).default(1),
  bitsPerSample: Joi.number().integer().valid(16, 24, 32).default(16),
  data: Joi.binary().required()
});

// WebSocket message validation schemas
const wsMessageSchemas = {
  event: Joi.object({
    type: Joi.string().valid('event').required(),
    event: Joi.string().valid('end_of_utterance', 'client_ping', 'start_recording', 'stop_recording').required(),
    timestamp: Joi.number().integer().optional(),
    metadata: Joi.object().optional()
  }),
  
  config: Joi.object({
    type: Joi.string().valid('config').required(),
    audioFormat: Joi.string().valid('pcm', 'opus').default('pcm'),
    sampleRate: Joi.number().integer().valid(16000, 48000).default(16000),
    language: Joi.string().valid('te', 'ta', 'hi', 'en', 'auto').default('auto')
  })
};

// Order validation schema
const orderSchema = Joi.object({
  order_id: Joi.string().required(),
  created_at: Joi.string().isoDate().optional(),
  customer_name: Joi.string().required(),
  // Phone is optional; allow empty or null. When provided, must match pattern.
  phone: Joi.alternatives().try(
    Joi.string().pattern(/^[\d\+\-\s\(\)]+$/),
    Joi.string().valid(''),
    Joi.allow(null)
  ).optional(),
  language: Joi.string().valid('te', 'ta', 'hi', 'en').required(),
  items: Joi.array().items(
    Joi.object({
      item: Joi.string().required(),
      qty: Joi.number().integer().min(1).required()
    })
  ).min(1).required(),
  status: Joi.string().valid('received', 'preparing', 'ready', 'delivered').default('received'),
  eta_minutes: Joi.number().integer().min(1).max(600).optional(),
  notes: Joi.string().allow('').optional(),
  last_updated_by: Joi.string().optional(),
  last_updated_at: Joi.string().isoDate().optional()
}).unknown(false);

// Validation functions
export const validateEnvVariables = () => {
  // Clone and normalize environment prior to validation
  const rawEnv = { ...process.env };

  // Support ENV fallback for NODE_ENV (some .env files use ENV)
  if (!rawEnv.NODE_ENV && rawEnv.ENV) {
    rawEnv.NODE_ENV = rawEnv.ENV;
  }

  // Drop optional keys if present but empty to avoid Joi complaining
  ['KEY_VAULT_URI', 'REDIS_URL'].forEach((key) => {
    if (key in rawEnv && (rawEnv[key] === '' || rawEnv[key] === undefined)) {
      delete rawEnv[key];
    }
  });

  const { error, value } = envSchema.validate(rawEnv, {
    allowUnknown: true,
    stripUnknown: false
  });
  
  if (error) {
    logger.error('Environment validation failed', {
      error: error.details.map(d => d.message).join(', ')
    });
    throw new Error(`Environment validation failed: ${error.message}`);
  }
  
  // Update process.env with defaults
  Object.assign(process.env, value);
  
  logger.info('Environment variables validated successfully');
  return value;
};

export const validateGeminiResponse = (response) => {
  const { error, value } = geminiResponseSchema.validate(response);
  
  if (error) {
    logger.warn('Gemini response validation failed', {
      error: error.details.map(d => d.message).join(', '),
      response: JSON.stringify(response)
    });
    throw new Error(`Invalid Gemini response: ${error.message}`);
  }
  
  return value;
};

export const validateAudioFrame = (frameData) => {
  const { error, value } = audioFrameSchema.validate(frameData);
  
  if (error) {
    throw new Error(`Invalid audio frame: ${error.message}`);
  }
  
  return value;
};

export const validateWebSocketMessage = (message) => {
  if (!message.type) {
    throw new Error('Message type is required');
  }
  
  const schema = wsMessageSchemas[message.type];
  if (!schema) {
    throw new Error(`Unknown message type: ${message.type}`);
  }
  
  const { error, value } = schema.validate(message);
  
  if (error) {
    throw new Error(`Invalid WebSocket message: ${error.message}`);
  }
  
  return value;
};

export const validateOrder = (orderData) => {
  const { error, value } = orderSchema.validate(orderData);
  
  if (error) {
    throw new Error(`Invalid order data: ${error.message}`);
  }
  
  return value;
};

// Sanitization helpers
export const sanitizePhoneNumber = (phone) => {
  if (!phone) return null;
  
  // Remove all non-digit characters except + at the beginning
  const cleaned = phone.replace(/[^\d+]/g, '');
  
  // Validate basic phone number format
  if (cleaned.length < 10 || cleaned.length > 15) {
    throw new Error('Invalid phone number format');
  }
  
  return cleaned;
};

export const sanitizeCustomerName = (name) => {
  if (!name) return null;
  
  // Remove special characters, keep only letters, numbers, and spaces
  const cleaned = name.replace(/[^a-zA-Z0-9\s\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F]/g, '').trim();
  
  if (cleaned.length === 0) {
    throw new Error('Invalid customer name');
  }
  
  return cleaned;
};

export const sanitizeItemName = (item) => {
  if (!item) return null;
  
  // Allow letters, numbers, spaces, and common food-related characters
  const cleaned = item.replace(/[^a-zA-Z0-9\s\u0900-\u097F\u0B80-\u0BFF\u0C00-\u0C7F\-_]/g, '').trim();
  
  if (cleaned.length === 0) {
    throw new Error('Invalid item name');
  }
  
  return cleaned;
};
