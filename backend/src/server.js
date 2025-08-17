import express from 'express';
import { createServer } from 'http';
import { WebSocketServer } from 'ws';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import slowDown from 'express-slow-down';
import dotenv from 'dotenv';
import { v4 as uuidv4 } from 'uuid';

import logger from './utils/logger.js';
import { validateEnvVariables } from './utils/validation.js';
import { WebSocketHandler } from './services/websocket-handler.js';
import { TTSService } from './services/tts-service.js';
import { extractIntent as geminiExtractIntent } from './gemini_client.js';
import { SheetsService } from './services/sheets-service.js';

// IMPORTANT: Load env before importing any route files that depend on it
dotenv.config();
validateEnvVariables();

// Defer route imports until after env is loaded
const adminRoutes = (await import('./routes/admin.js')).default;
const healthRoutes = (await import('./routes/health.js')).default;

const app = express();
const server = createServer(app);
const PORT = process.env.PORT || 8080;

// Normalize language hints like en-IN to base code our validators accept
function normalizeLang(lang) {
  if (!lang) return 'en';
  const s = String(lang).toLowerCase();
  if (s.startsWith('hi')) return 'hi';
  if (s.startsWith('ta')) return 'ta';
  if (s.startsWith('te')) return 'te';
  return 'en';
}

// Simple fallback parser to extract order details when LLM returns followup
function naiveParseOrder(transcript, langHint) {
  try {
    const text = (transcript || '').toString();
    const lower = text.toLowerCase();

    // Language map from client hint like en-IN
  const language = normalizeLang(langHint);

    // Name patterns
    const nameMatch = text.match(/(?:my name is|i am|i'm|this is)\s+([A-Za-z][A-Za-z\s]{1,30})/i);
    const name = nameMatch ? nameMatch[1].trim().replace(/\s+/g, ' ') : null;

    // Phone patterns
    const phoneMatch = text.match(/(\+?\d[\d\s\-()]{8,})/);
    const phone = phoneMatch ? phoneMatch[1].replace(/[^\d+]/g, '') : '';

    // Items like "2 veg biryani", "1 dal fry", split on and/commas
    const items = [];
    const qtyItemRegex = /(\d{1,2})\s+([a-zA-Z][a-zA-Z \-]{1,40})/g;
    let m;
    while ((m = qtyItemRegex.exec(text)) !== null) {
      const qty = parseInt(m[1], 10);
      let item = m[2].trim().toLowerCase();
      // stop at common trailing words
      item = item.replace(/\b(and|please|pls|with|without|extra|spicy)\b.*$/i, '').trim();
      // ignore if item seems like "people" or non-food words
      if (item && !/\bpeople\b/i.test(item)) {
        items.push({ item, qty: isNaN(qty) ? 1 : qty });
      }
    }

    return { language, name, phone, items };
  } catch {
    return { language: 'en', name: null, phone: '', items: [] };
  }
}

// Security middleware
app.use(helmet({
  contentSecurityPolicy: false, // Allow WebSocket connections
  crossOriginEmbedderPolicy: false
}));

// CORS configuration
app.use(cors({
  origin: process.env.NODE_ENV === 'production' 
    ? ['https://your-frontend-domain.com']
    : ['http://localhost:3000', 'http://localhost:5173', 'http://127.0.0.1:5173'],
  credentials: true
}));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // limit each IP to 100 requests per windowMs
  message: 'Too many requests from this IP',
  standardHeaders: true,
  legacyHeaders: false,
});

const speedLimiter = slowDown({
  windowMs: 15 * 60 * 1000, // 15 minutes
  delayAfter: 50, // allow 50 requests per 15 minutes at full speed
  // express-slow-down v2 expects a function for delayMs; keep constant 500ms per request
  delayMs: () => 500
});

app.use(limiter);
app.use(speedLimiter);

// Body parsing middleware
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Request logging middleware
app.use((req, res, next) => {
  const requestId = uuidv4();
  req.requestId = requestId;
  
  logger.info('Incoming request', {
    requestId,
    method: req.method,
    url: req.url,
    userAgent: req.get('User-Agent'),
    ip: req.ip
  });
  
  next();
});

// Routes
app.use('/health', healthRoutes); // legacy path
app.get('/healthz', (_req, res) => res.status(200).json({ status: 'ok', time: new Date().toISOString() }));
app.use('/admin', adminRoutes);

// Main process endpoint (per prompt.md)
app.post('/api/process', async (req, res) => {
  const requestId = req.requestId;
  const { session_id, transcript, client_lang = null, client_msg_id = null } = req.body || {};
  if (!transcript || typeof transcript !== 'string') {
    return res.status(400).json({ ok: false, error: 'transcript required' });
  }
  try {
    let llm_json = await geminiExtractIntent(transcript, { sessionId: session_id || requestId, languageHint: client_lang });

    // Fallback: if LLM asks followup or didn't extract items, try naive parse
    if (llm_json.intent === 'followup' || (llm_json.intent === 'new_order' && (!llm_json.items || llm_json.items.length === 0))) {
      const naive = naiveParseOrder(transcript, client_lang);
      if (naive.items.length > 0) {
        llm_json = {
          language: llm_json.language || naive.language,
          intent: 'new_order',
          name: llm_json.name || naive.name || null,
          phone: llm_json.phone || naive.phone || '',
          items: naive.items,
          status: null,
          notes: (llm_json.notes ? llm_json.notes + ' ' : '') + '[auto-parsed]'
        };
        logger.info('Naive order parse fallback applied', { requestId, items: naive.items.length });
      }
    }

    // Handle followup early
    if (llm_json.intent === 'followup') {
      return res.json({ ok: false, followup: true, llm_json, reply_text: llm_json.notes || "I didn't understand — could you repeat?" });
    }

    const sheets = new SheetsService();
    let reply_text = '';
    let order_id = null;

    if (llm_json.intent === 'new_order') {
      const langCode = normalizeLang(llm_json.language || client_lang || 'en');
      const orderData = {
        order_id: `${new Date().toISOString().slice(0,10)}-${requestId}`,
        created_at: new Date().toISOString(),
        customer_name: llm_json.name || 'Customer',
        phone: llm_json.phone || '',
        language: langCode,
        items: llm_json.items || [],
        status: 'received',
        notes: llm_json.notes || ''
      };
      const created = await sheets.createOrder(orderData);
      order_id = created.order_id;
      const itemsStr = (llm_json.items || []).map(i => `${i.qty} ${i.item}`).join(', ');
      reply_text = langCode === 'hi' ? `Dhanyavaad! Maine aapka order le liya: ${itemsStr}.` :
                   langCode === 'ta' ? `Nandri! Ungal order eduththukonden: ${itemsStr}.` :
                   langCode === 'te' ? `Dhanyavaadham! Mee order teesukunnaanu: ${itemsStr}.` :
                   `Thank you! I received your order: ${itemsStr}.`;
    } else if (llm_json.intent === 'update_order') {
      // Find by explicit order id in notes/phone or latest by phone
      let target = null;
      if (llm_json.order_id) {
        target = await sheets.findOrderById(llm_json.order_id);
      }
      if (!target && llm_json.phone) {
        target = await sheets.findLatestOrder(llm_json.phone);
      }
      if (!target) {
        return res.json({ ok: false, followup: true, llm_json, reply_text: llm_json.language === 'hi' ? 'Kripya order ID ya phone bataiye.' : llm_json.language === 'ta' ? 'Dayavittu order ID allathu phone sollunga.' : llm_json.language === 'te' ? 'Dayachesi order ID leka phone cheppandi.' : 'Please provide order ID or phone.' });
      }
      order_id = target.order_id;
      const patch = {};
      if (llm_json.status) patch.status = llm_json.status;
      if (llm_json.items?.length) patch.items = llm_json.items;
      const updated = await sheets.updateOrder(order_id, patch);
      reply_text = llm_json.language === 'hi' ? 'Maine aapke order ko update kar diya.' : llm_json.language === 'ta' ? 'Ungal order update seydhachu.' : llm_json.language === 'te' ? 'Mee order update chesaanu.' : 'Updated your order.';
    } else if (llm_json.intent === 'status_query') {
      let target = null;
      if (llm_json.order_id) target = await sheets.findOrderById(llm_json.order_id);
      if (!target && llm_json.phone) target = await sheets.findLatestOrder(llm_json.phone);
      if (!target) {
        return res.json({ ok: false, followup: true, llm_json, reply_text: 'Please provide order ID or phone.' });
      }
      order_id = target.order_id;
      reply_text = llm_json.language === 'hi' ? `Aapke order ki sthiti: ${target.status}.` : llm_json.language === 'ta' ? `Ungal order nilai: ${target.status}.` : llm_json.language === 'te' ? `Mee order stithi: ${target.status}.` : `Your order status: ${target.status}.`;
    } else if (llm_json.intent === 'greeting') {
      reply_text = llm_json.language === 'hi' ? 'Namaste! Main kaise madad kar sakta hoon?' : llm_json.language === 'ta' ? 'Vanakkam! Eppadi udhavi seyya?' : llm_json.language === 'te' ? 'Namaskaram! Ela sahayam cheyagalanu?' : 'Hello! How can I help?';
    } else if (llm_json.intent === 'cancel_order') {
      let target = null;
      if (llm_json.order_id) target = await sheets.findOrderById(llm_json.order_id);
      if (!target && llm_json.phone) target = await sheets.findLatestOrder(llm_json.phone);
      if (!target) {
        return res.json({ ok: false, followup: true, llm_json, reply_text: 'Please provide order ID or phone.' });
      }
      order_id = target.order_id;
      await sheets.updateOrder(order_id, { status: 'cancelled' });
      reply_text = llm_json.language === 'hi' ? 'Aapka order cancel kar diya gaya hai.' : llm_json.language === 'ta' ? 'Ungal order radd seydhulladhu.' : llm_json.language === 'te' ? 'Mee order cancel chesam.' : 'Your order has been canceled.';
    } else {
      reply_text = llm_json.notes || 'Okay.';
    }

    res.json({ 
      ok: true, 
      llm_json, 
      reply_text, 
      order_id, 
      client_msg_id: client_msg_id || null,
      sheets_url: process.env.GOOGLE_SHEETS_ID ? `https://docs.google.com/spreadsheets/d/${process.env.GOOGLE_SHEETS_ID}/edit` : null
    });
  } catch (error) {
    logger.error('POST /api/process failed', { requestId, error: error.message, stack: error.stack });
    res.status(500).json({ 
      ok: false, 
      error: 'processing_failed', 
      reply_text: "I didn't understand — could you repeat?",
      detail: process.env.NODE_ENV !== 'production' ? (error.message || 'unknown') : undefined
    });
  }
});

// Text recognition endpoint for browser-side STT fallback
app.post('/api/recognized', async (req, res) => {
  const requestId = req.requestId;
  const { text, sessionId } = req.body || {};

  if (!text || typeof text !== 'string') {
    return res.status(400).json({ error: 'Text parameter is required' });
  }

  try {
    const { LLMService } = await import('./services/llm-service.js');
    const { SheetsService } = await import('./services/sheets-service.js');

    const llmService = new LLMService();
    const sheetsService = new SheetsService();

    // LLM intent extraction
    const llmResult = await llmService.extractIntent(text, {
      sessionId: sessionId || requestId,
      language: 'auto'
    });

    let orderResult = null;
    if (llmResult.intent === 'new_order' && llmResult.items?.length) {
      const orderData = {
        order_id: `${new Date().toISOString().split('T')[0]}-${uuidv4()}`,
        customer_name: llmResult.name || 'Unknown',
        phone: llmResult.phone || '',
        language: llmResult.language || 'en',
        items: llmResult.items,
        status: 'received',
        notes: llmResult.notes || ''
      };
      orderResult = await sheetsService.createOrder(orderData);
    }

    // Generate a short confirmation and TTS URL
    const ttsServiceLocal = new TTSService();
    const confirmationText = llmResult.intent === 'new_order'
      ? `Thank you! I received your order.`
      : `Okay.`;

    const tts = await ttsServiceLocal.generateSpeech(confirmationText, {
      language: llmResult.language || 'en'
    });

    logger.info('POST /api/recognized processed', {
      requestId,
      sessionId: sessionId || requestId,
      intent: llmResult.intent
    });

    res.json({
      ok: true,
      llmResult,
      orderResult,
      tts: { url: tts.audioUrl, text: confirmationText }
    });
  } catch (error) {
    logger.error('POST /api/recognized failed', { requestId, error: error.message });
    res.status(500).json({ error: 'Processing failed' });
  }
});

// Test simulate endpoint for pipeline testing
app.post('/test/simulate', async (req, res) => {
  const requestId = req.requestId;
  const { text } = req.body;
  
  if (!text || typeof text !== 'string') {
    return res.status(400).json({ error: 'Text parameter is required' });
  }

  try {
    logger.info('Test simulate request', { requestId, textLength: text.length });
    
    // Import services
    const { LLMService } = await import('./services/llm-service.js');
    const { SheetsService } = await import('./services/sheets-service.js');
    const { TTSService } = await import('./services/tts-service.js');
    
    // Initialize services
    const llmService = new LLMService();
    const sheetsService = new SheetsService();
    const ttsService = new TTSService();
    
    // Process with LLM
    const llmResult = await llmService.extractIntent(text, {
      sessionId: requestId,
      language: 'auto'
    });
    
    // Save to sheets if it's an order
    let orderResult = null;
    if (llmResult.intent === 'new_order' && llmResult.name && llmResult.items?.length > 0) {
      const orderData = {
        order_id: `test-${Date.now()}-${requestId}`,
        customer_name: llmResult.name,
        phone: llmResult.phone || 'test-phone',
        language: llmResult.language || 'en',
        items: llmResult.items,
        status: 'received',
        notes: llmResult.notes || 'Test order via simulate'
      };
      
      orderResult = await sheetsService.createOrder(orderData);
    }
    
    // Generate TTS
    const confirmationText = llmResult.intent === 'new_order' 
      ? `Thank you! I received your order: ${llmResult.items?.map(i => `${i.qty} ${i.item}`).join(', ')}`
      : `I understood: ${text}`;
      
    const ttsResult = await ttsService.generateSpeech(confirmationText, {
      language: llmResult.language || 'en',
      voice: 'en-US-AriaNeural'
    });
    
    logger.info('Test simulate completed', { 
      requestId, 
      intent: llmResult.intent, 
      orderCreated: !!orderResult,
      ttsGenerated: !!ttsResult.audioUrl
    });
    
    res.json({
      success: true,
      llmResult,
      orderResult,
      ttsResult: {
        audioUrl: ttsResult.audioUrl,
        text: confirmationText
      },
      pipeline: 'complete'
    });
    
  } catch (error) {
    logger.error('Test simulate failed', { 
      requestId, 
      error: error.message, 
      stack: error.stack 
    });
    
    res.status(500).json({ 
      error: 'Pipeline test failed', 
      message: error.message 
    });
  }
});

// Convenience: GET variant for quick local testing without a client
app.get('/test/simulate', async (req, res) => {
  const requestId = req.requestId || `test-${Date.now()}`;
  const text = req.query.text || 'I would like 2 veg thali and 1 dal fry. My name is Ravi.';

  try {
    logger.info('Test simulate (GET) request', { requestId, textLength: text.length });

    const { LLMService } = await import('./services/llm-service.js');
    const { SheetsService } = await import('./services/sheets-service.js');
    const { TTSService } = await import('./services/tts-service.js');

    const llmService = new LLMService();
    const sheetsService = new SheetsService();
    const ttsService = new TTSService();

    const llmResult = await llmService.extractIntent(text, {
      sessionId: requestId,
      language: 'auto'
    });

    let orderResult = null;
    if (llmResult.intent === 'new_order' && llmResult.name && llmResult.items?.length > 0) {
      const orderData = {
        order_id: `test-${Date.now()}-${requestId}`,
        customer_name: llmResult.name,
        phone: llmResult.phone || 'test-phone',
        language: llmResult.language || 'en',
        items: llmResult.items,
        status: 'received',
        notes: llmResult.notes || 'Test order via simulate (GET)'
      };
      orderResult = await sheetsService.createOrder(orderData);
    }

    const confirmationText = llmResult.intent === 'new_order'
      ? `Thank you! I received your order: ${llmResult.items?.map(i => `${i.qty} ${i.item}`).join(', ')}`
      : `I understood: ${text}`;

    const ttsResult = await ttsService.generateSpeech(confirmationText, {
      language: llmResult.language || 'en',
      voice: 'en-US-AriaNeural'
    });

    res.json({
      success: true,
      llmResult,
      orderResult,
      ttsResult: { audioUrl: ttsResult.audioUrl, text: confirmationText },
      pipeline: 'complete'
    });
  } catch (error) {
    logger.error('Test simulate (GET) failed', { requestId, error: error.message });
    res.status(500).json({ error: 'Pipeline test failed', message: error.message });
  }
});

// Audio serving route for TTS files (optional; only enabled when Azure TTS is configured)
const ttsService = (process.env.AZURE_TTS_KEY && process.env.AZURE_TTS_REGION) ? new TTSService() : null;
app.get('/audio/:audioId.wav', (req, res) => {
  try {
    if (!ttsService) {
      return res.status(503).json({ error: 'TTS not configured' });
    }
    const { audioId } = req.params;
    const audioData = ttsService.getAudioData(audioId);
    
    if (!audioData) {
      return res.status(404).json({ error: 'Audio file not found' });
    }
    
    res.set({
      'Content-Type': 'audio/wav',
      'Content-Length': audioData.data.length,
      'Cache-Control': 'public, max-age=3600'
    });
    
    res.send(Buffer.from(audioData.data));
  } catch (error) {
    logger.error('Error serving audio file', {
      audioId: req.params.audioId,
      error: error.message
    });
    res.status(500).json({ error: 'Failed to serve audio file' });
  }
});

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    error: 'Not Found',
    message: 'The requested resource was not found'
  });
});

// Global error handler
app.use((err, req, res, next) => {
  logger.error('Unhandled error', {
    requestId: req.requestId,
    error: err.message,
    stack: err.stack
  });

  res.status(err.status || 500).json({
    error: 'Internal Server Error',
    message: process.env.NODE_ENV === 'development' ? err.message : 'Something went wrong'
  });
});

// WebSocket server setup
const wss = new WebSocketServer({ 
  server,
  path: '/ws/audio'
});

// Session tracking
const activeSessions = new Map();
const sessionsPerIP = new Map();

// WebSocket connection handler
wss.on('connection', async (ws, req) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const sessionId = url.searchParams.get('session_id') || `session-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  const clientIP = req.socket.remoteAddress;

  // SIMPLIFIED: Accept connections without strict validation for easier debugging
  logger.info('WebSocket connection attempt', {
    sessionId,
    clientIP,
    url: req.url
  });

  // Check session limits per IP
  const ipSessions = sessionsPerIP.get(clientIP) || 0;
  const maxSessionsPerIP = parseInt(process.env.MAX_SESSIONS_PER_IP) || 5; // Increased limit
  
  if (ipSessions >= maxSessionsPerIP) {
    logger.warn('WebSocket connection rejected: too many sessions per IP', {
      clientIP,
      currentSessions: ipSessions,
      maxAllowed: maxSessionsPerIP
    });
    ws.close(1008, 'Too many active sessions');
    return;
  }

  // Create WebSocket handler with simplified session info
  const wsHandler = new WebSocketHandler(ws, {
    sessionId,
    avatarToken: 'default-token', // Simplified for debugging
    clientTs: new Date().toISOString(),
    clientIP,
    requestId: sessionId
  });

  // Track session
  activeSessions.set(sessionId, wsHandler);
  sessionsPerIP.set(clientIP, ipSessions + 1);

  logger.info('WebSocket connection established', {
    sessionId,
    clientIP,
    totalActiveSessions: activeSessions.size
  });

  // Handle connection close
  ws.on('close', (code, reason) => {
    activeSessions.delete(sessionId);
    const remainingSessions = Math.max(0, (sessionsPerIP.get(clientIP) || 1) - 1);
    
    if (remainingSessions === 0) {
      sessionsPerIP.delete(clientIP);
    } else {
      sessionsPerIP.set(clientIP, remainingSessions);
    }

    logger.info('WebSocket connection closed', {
      sessionId,
      clientIP,
      code,
      reason: reason.toString(),
      totalActiveSessions: activeSessions.size
    });

    // Cleanup handler resources
    wsHandler.cleanup();
  });

  // Handle connection errors
  ws.on('error', (error) => {
    logger.error('WebSocket error', {
      sessionId,
      clientIP,
      error: error.message,
      stack: error.stack
    });
  });
});

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  
  // Close all WebSocket connections
  wss.clients.forEach(ws => {
    ws.close(1001, 'Server shutting down');
  });
  
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down gracefully');
  
  wss.clients.forEach(ws => {
    ws.close(1001, 'Server shutting down');
  });
  
  server.close(() => {
    logger.info('Server closed');
    process.exit(0);
  });
});

// Start server
server.listen(PORT, '0.0.0.0', () => {
  logger.info(`🚀 AI Avatar Backend Server Started`, {
    port: PORT,
    environment: process.env.NODE_ENV,
    nodeVersion: process.version,
    websocket: 'ws://localhost:' + PORT + '/ws/audio',
    healthCheck: 'http://localhost:' + PORT + '/healthz'
  });
  
  console.log(`\n🎯 Server Ready!`);
  console.log(`   WebSocket: ws://localhost:${PORT}/ws/audio`);
  console.log(`   Health: http://localhost:${PORT}/healthz`);
  console.log(`   Admin: http://localhost:${PORT}/admin`);
  console.log(`\n🎤 Ready for voice connections!\n`);
});

export default app;
