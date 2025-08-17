import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger.js';
import { validateGeminiResponse } from '../utils/validation.js';
import { SpeechService } from './speech-service.js';
import { LLMService } from './llm-service.js';
import { SheetsService } from './sheets-service.js';
import { TTSService } from './tts-service.js';

export class WebSocketHandler {
  constructor(ws, sessionInfo) {
    this.ws = ws;
    this.sessionInfo = sessionInfo;
    this.isActive = true;
    this.audioBuffer = [];
    this.currentTranscript = '';
    this.isProcessing = false;
    this.frameSequence = 0;
    this.frameCount = 0; // Add frame counter for debugging
    
    // Initialize services
    this.speechService = new SpeechService(sessionInfo.sessionId);
    this.llmService = new LLMService();
    this.sheetsService = new SheetsService();
    this.ttsService = new TTSService();
    
    // Bind event handlers
    this.setupEventHandlers();
    
    logger.info('WebSocket handler initialized', {
      sessionId: sessionInfo.sessionId,
      clientIP: sessionInfo.clientIP
    });
  }

  setupEventHandlers() {
    // Handle incoming messages
    this.ws.on('message', this.handleMessage.bind(this));
    
    // Handle speech service events
    this.speechService.on('partial-result', this.handlePartialTranscript.bind(this));
    this.speechService.on('final-result', this.handleFinalTranscript.bind(this));
    this.speechService.on('error', this.handleSpeechError.bind(this));
    
    // Handle connection ping/pong
    this.ws.on('ping', () => {
      this.ws.pong();
    });
    
    // Send initial ready message
    this.sendMessage({
      type: 'ready',
      sessionId: this.sessionInfo.sessionId,
      timestamp: Date.now(),
      supportedLanguages: ['te', 'ta', 'hi', 'en'],
      audioFormat: 'pcm_16khz_mono'
    });
  }

  async handleMessage(data) {
    try {
      // Handle binary audio data (simplified protocol)
      if (Buffer.isBuffer(data)) {
        await this.handleAudioFrame(data);
        return;
      }

      // Handle text messages that might contain Base64 audio
      let message;
      if (typeof data === 'string') {
        try {
          message = JSON.parse(data);
        } catch (e) {
          // Not JSON, might be raw audio data
          logger.warn('Received non-JSON text message', { sessionId: this.sessionInfo.sessionId });
          return;
        }
      } else {
        message = data;
      }
      
      logger.debug('WebSocket message received', {
        sessionId: this.sessionInfo.sessionId,
        type: message.type
      });

      // SIMPLIFIED: Handle common message types without strict validation
      switch (message.type) {
        case 'start':
          logger.info('Start recording message received', { sessionId: this.sessionInfo.sessionId });
          await this.speechService.startRecording();
          this.sendMessage({ type: 'started', timestamp: Date.now() });
          break;
          
        case 'audio':
          // Handle Base64 PCM audio data
          if (message.payload) {
            const audioBuffer = Buffer.from(message.payload, 'base64');
            await this.handleAudioFrame(audioBuffer);
          }
          break;
          
        case 'end':
          logger.info('End recording message received', { sessionId: this.sessionInfo.sessionId });
          await this.speechService.stopRecording();
          break;
          
        case 'event':
          await this.handleEvent(message);
          break;
          
        case 'config':
          await this.handleConfig(message);
          break;
          
        default:
          logger.debug('Unknown message type received', {
            sessionId: this.sessionInfo.sessionId,
            type: message.type
          });
      }
    } catch (error) {
      logger.error('Error handling WebSocket message', {
        sessionId: this.sessionInfo.sessionId,
        error: error.message,
        stack: error.stack
      });
      
      this.sendMessage({
        type: 'error',
        error: 'Message processing failed',
        message: error.message
      });
    }
  }

  async handleAudioFrame(binaryData) {
    if (!this.isActive || binaryData.length === 0) {
      return;
    }

    try {
      let audioData;
      let sequence = 0;
      let timestamp = Date.now();

      // Check if data has frame header (8 bytes: sequence + timestamp)
      if (binaryData.length >= 8) {
        try {
          sequence = binaryData.readUInt32LE(0);
          timestamp = binaryData.readUInt32LE(4);
          audioData = binaryData.slice(8);
        } catch (headerError) {
          // If header parsing fails, treat entire buffer as audio data
          audioData = binaryData;
          sequence = this.frameSequence++;
        }
      } else {
        // Small buffer, treat as raw audio
        audioData = binaryData;
        sequence = this.frameSequence++;
      }

      // Log frame for debugging
      if (this.frameCount++ % 100 === 0) { // Log every 100th frame to reduce noise
        logger.debug('Audio frame processed', {
          sessionId: this.sessionInfo.sessionId,
          sequence,
          size: audioData.length,
          totalFrames: this.frameCount
        });
      }

      // Send audio data to speech service
      await this.speechService.processAudioFrame(audioData, {
        sequence,
        timestamp,
        format: 'pcm',
        sampleRate: 16000,
        channels: 1
      });

    } catch (error) {
      logger.error('Error processing audio frame', {
        sessionId: this.sessionInfo.sessionId,
        error: error.message,
        frameSize: binaryData.length
      });
    }
  }

  async handleEvent(event) {
    switch (event.event) {
      case 'end_of_utterance':
        await this.handleEndOfUtterance();
        break;
        
      case 'client_ping':
        this.sendMessage({
          type: 'pong',
          timestamp: Date.now()
        });
        break;
        
      case 'start_recording':
        await this.speechService.startRecording();
        break;
        
      case 'stop_recording':
        await this.speechService.stopRecording();
        break;
        
      default:
        logger.warn('Unknown event type', {
          sessionId: this.sessionInfo.sessionId,
          event: event.event
        });
    }
  }

  async handleConfig(config) {
    logger.info('Client configuration received', {
      sessionId: this.sessionInfo.sessionId,
      config
    });
    
    // Update speech service configuration
    await this.speechService.updateConfig(config);
    
    this.sendMessage({
      type: 'config_applied',
      config: config
    });
  }

  handlePartialTranscript(transcript) {
    this.currentTranscript = transcript;
    
    this.sendMessage({
      type: 'transcript',
      text: transcript,
      final: false,
      timestamp: Date.now()
    });
  }

  async handleFinalTranscript(transcript) {
    if (this.isProcessing) {
      logger.warn('Already processing, ignoring final transcript', {
        sessionId: this.sessionInfo.sessionId
      });
      return;
    }

    this.isProcessing = true;
    const timer = logger.startTimer('end-to-end-processing', {
      sessionId: this.sessionInfo.sessionId
    });

    try {
      logger.info('Final transcript received', {
        sessionId: this.sessionInfo.sessionId,
        transcriptLength: transcript.length
      });

      // Send final transcript to client
      this.sendMessage({
        type: 'transcript',
        text: transcript,
        final: true,
        timestamp: Date.now()
      });

      // Process with LLM
      const llmResult = await this.processWithLLM(transcript);
      
      // Send LLM result to client
      this.sendMessage({
        type: 'llm_result',
        json: llmResult,
        timestamp: Date.now()
      });

      // Handle business logic based on intent
      await this.handleBusinessLogic(llmResult);

      timer.end();
      
    } catch (error) {
      logger.error('Error processing final transcript', {
        sessionId: this.sessionInfo.sessionId,
        error: error.message,
        stack: error.stack
      });
      
      this.sendMessage({
        type: 'error',
        error: 'Processing failed',
        message: 'Sorry, I could not process your request. Please try again.'
      });
      
      timer.end({ success: false });
    } finally {
      this.isProcessing = false;
    }
  }

  async handleEndOfUtterance() {
    logger.debug('End of utterance signal received', {
      sessionId: this.sessionInfo.sessionId
    });
    
    // Signal speech service to finalize current transcript
    await this.speechService.finalizeTranscript();
  }

  async processWithLLM(transcript) {
    const timer = logger.startTimer('llm-processing', {
      sessionId: this.sessionInfo.sessionId
    });

    try {
      const llmResponse = await this.llmService.extractIntent(transcript, {
        sessionId: this.sessionInfo.sessionId,
        language: 'auto' // Let LLM detect language
      });

      // Validate response format
      const validatedResponse = validateGeminiResponse(llmResponse);
      
      logger.logLLMInteraction(
        this.sessionInfo.sessionId,
        transcript,
        validatedResponse,
        timer.end()
      );

      return validatedResponse;
      
    } catch (error) {
      timer.end({ success: false });
      throw error;
    }
  }

  async handleBusinessLogic(llmResult) {
    switch (llmResult.intent) {
      case 'new_order':
        await this.handleNewOrder(llmResult);
        break;
        
      case 'update_order':
        await this.handleUpdateOrder(llmResult);
        break;
        
      case 'status_query':
        await this.handleStatusQuery(llmResult);
        break;
        
      case 'cancel_order':
        await this.handleCancelOrder(llmResult);
        break;
        
      case 'followup':
        await this.handleFollowup(llmResult);
        break;
        
      case 'greeting':
      case 'smalltalk':
        await this.handleSmallTalk(llmResult);
        break;
        
      default:
        await this.handleUnknownIntent(llmResult);
    }
  }

  async handleNewOrder(llmResult) {
    // Validate required fields
    if (!llmResult.name || !llmResult.items || llmResult.items.length === 0) {
      await this.handleFollowup({
        ...llmResult,
        intent: 'followup',
        notes: 'I need your name and the items you want to order. Could you please provide both?'
      });
      return;
    }

    const timer = logger.startTimer('new-order-processing');
    
    try {
      // Generate order ID
      const orderId = `${new Date().toISOString().split('T')[0]}-${uuidv4()}`;
      
      // Create order object
      const orderData = {
        order_id: orderId,
        customer_name: llmResult.name,
        phone: llmResult.phone,
        language: llmResult.language,
        items: llmResult.items,
        status: 'received',
        notes: llmResult.notes
      };

      // Save to Google Sheets
      await this.sheetsService.createOrder(orderData);
      
      // Generate confirmation message
      const confirmationText = await this.generateConfirmationText(llmResult.language, orderData);
      
      // Generate TTS response
      await this.generateTTSResponse(confirmationText, llmResult.language);
      
      // Send status update
      this.sendMessage({
        type: 'status',
        message: 'order_saved',
        order_id: orderId,
        timestamp: Date.now()
      });

      timer.end({ success: true, orderId });
      
    } catch (error) {
      timer.end({ success: false });
      throw error;
    }
  }

  async handleUpdateOrder(llmResult) {
    const timer = logger.startTimer('update-order-processing');
    
    try {
      // Find existing order
      const existingOrder = await this.sheetsService.findLatestOrder(llmResult.phone);
      
      if (!existingOrder) {
        await this.generateTTSResponse(
          'I could not find any recent orders for you. Would you like to place a new order?',
          llmResult.language
        );
        return;
      }

      // Update the order
      const updatedOrder = await this.sheetsService.updateOrder(existingOrder.order_id, {
        items: llmResult.items || existingOrder.items,
        status: llmResult.status || existingOrder.status,
        notes: llmResult.notes || existingOrder.notes
      });

      // Generate confirmation
      const confirmationText = await this.generateUpdateConfirmationText(llmResult.language, updatedOrder);
      await this.generateTTSResponse(confirmationText, llmResult.language);

      timer.end({ success: true, orderId: existingOrder.order_id });
      
    } catch (error) {
      timer.end({ success: false });
      throw error;
    }
  }

  async handleStatusQuery(llmResult) {
    try {
      const order = await this.sheetsService.findLatestOrder(llmResult.phone);
      
      if (!order) {
        await this.generateTTSResponse(
          'I could not find any orders for you.',
          llmResult.language
        );
        return;
      }

      const statusText = await this.generateStatusText(llmResult.language, order);
      await this.generateTTSResponse(statusText, llmResult.language);
      
    } catch (error) {
      throw error;
    }
  }

  async handleCancelOrder(llmResult) {
    try {
      const order = await this.sheetsService.findLatestOrder(llmResult.phone);
      
      if (!order) {
        await this.generateTTSResponse(
          'I could not find any orders to cancel.',
          llmResult.language
        );
        return;
      }

      // Update order status to cancelled
      await this.sheetsService.updateOrder(order.order_id, {
        status: 'cancelled',
        notes: 'Cancelled by customer via voice'
      });

      await this.generateTTSResponse(
        'Your order has been cancelled successfully.',
        llmResult.language
      );
      
    } catch (error) {
      throw error;
    }
  }

  async handleFollowup(llmResult) {
    const followupText = llmResult.notes || 'Could you please provide more details?';
    await this.generateTTSResponse(followupText, llmResult.language);
  }

  async handleSmallTalk(llmResult) {
    const responses = {
      en: 'Hello! How can I help you with your tiffin order today?',
      hi: 'नमस्ते! आज मैं आपके टिफिन ऑर्डर में कैसे मदद कर सकता हूं?',
      te: 'నమస్కారం! ఈ రోజు మీ టిఫిన్ ఆర్డర్‌లో నేను ఎలా సహాయం చేయగలను?',
      ta: 'வணக்கம்! இன்று உங்கள் டிஃபின் ஆர்டரில் நான் எப்படி உதவ முடியும்?'
    };
    
    const responseText = responses[llmResult.language] || responses.en;
    await this.generateTTSResponse(responseText, llmResult.language);
  }

  async handleUnknownIntent(llmResult) {
    const responses = {
      en: 'I didn\'t understand that. Could you please tell me what you\'d like to order?',
      hi: 'मुझे समझ नहीं आया। कृपया बताएं कि आप क्या ऑर्डर करना चाहते हैं?',
      te: 'నాకు అర్థం కాలేదు. దయచేసి మీరు ఏమి ఆర్డర్ చేయాలనుకుంటున్నారో చెప్పండి?',
      ta: 'எனக்கு புரியவில்லை. நீங்கள் என்ன ஆர்டர் செய்ய விரும்புகிறீர்கள் என்று சொல்ல முடியுமா?'
    };
    
    const responseText = responses[llmResult.language] || responses.en;
    await this.generateTTSResponse(responseText, llmResult.language);
  }

  async generateTTSResponse(text, language) {
    const timer = logger.startTimer('tts-generation');
    
    try {
      const ttsResult = await this.ttsService.generateSpeech(text, {
        language,
        voice: this.getVoiceForLanguage(language),
        includeTimepoints: true
      });

      this.sendMessage({
        type: 'tts_ready',
        url: ttsResult.audioUrl,
        format: ttsResult.format,
        sample_rate: ttsResult.sampleRate,
        timepoints: ttsResult.timepoints,
        text: text,
        language: language,
        timestamp: Date.now()
      });

      timer.end({ success: true, textLength: text.length });
      
    } catch (error) {
      timer.end({ success: false });
      throw error;
    }
  }

  getVoiceForLanguage(language) {
    const voices = {
      en: 'en-US-AriaNeural',
      hi: 'hi-IN-SwaraNeural',
      te: 'te-IN-ShrutiNeural',
      ta: 'ta-IN-PallaviNeural'
    };
    
    return voices[language] || voices.en;
  }

  async generateConfirmationText(language, orderData) {
    const itemsList = orderData.items
      .map(item => `${item.qty} ${item.item}`)
      .join(', ');

    const templates = {
      en: `Thank you ${orderData.customer_name}! I've received your order for ${itemsList}. Your order ID is ${orderData.order_id.split('-')[1].substring(0, 8)}. We'll prepare it shortly.`,
      hi: `धन्यवाद ${orderData.customer_name}! मुझे आपका ${itemsList} का ऑर्डर मिल गया है। आपका ऑर्डर ID है ${orderData.order_id.split('-')[1].substring(0, 8)}। हम इसे जल्द तैयार करेंगे।`,
      te: `ధన్యవాదాలు ${orderData.customer_name}! మీ ${itemsList} ఆర్డర్ నాకు వచ్చింది। మీ ఆర్డర్ ID ${orderData.order_id.split('-')[1].substring(0, 8)}। మేము దీన్ని త్వరలో తయారు చేస్తాము।`,
      ta: `நன்றி ${orderData.customer_name}! உங்கள் ${itemsList} ஆர்டர் எனக்கு கிடைத்துள்ளது। உங்கள் ஆர்டர் ID ${orderData.order_id.split('-')[1].substring(0, 8)}। நாங்கள் அதை விரைவில் தயார் செய்வோம்।`
    };

    return templates[language] || templates.en;
  }

  async generateUpdateConfirmationText(language, orderData) {
    const templates = {
      en: `Your order has been updated successfully. The new status is ${orderData.status}.`,
      hi: `आपका ऑर्डर सफलतापूर्वक अपडेट हो गया है। नई स्थिति ${orderData.status} है।`,
      te: `మీ ఆర్డర్ విజయవంతంగా నవీకరించబడింది। కొత్త స్థితి ${orderData.status}.`,
      ta: `உங்கள் ஆர்டர் வெற்றிகரமாக புதுப்பிக்கப்பட்டது. புதிய நிலை ${orderData.status}.`
    };

    return templates[language] || templates.en;
  }

  async generateStatusText(language, orderData) {
    const itemsList = orderData.items
      .map(item => `${item.qty} ${item.item}`)
      .join(', ');

    const templates = {
      en: `Your order for ${itemsList} is currently ${orderData.status}. Order ID: ${orderData.order_id.split('-')[1].substring(0, 8)}.`,
      hi: `आपका ${itemsList} का ऑर्डर अभी ${orderData.status} है। ऑर्डर ID: ${orderData.order_id.split('-')[1].substring(0, 8)}.`,
      te: `మీ ${itemsList} ఆర్డర్ ప్రస్తుతం ${orderData.status}. ఆర్డర్ ID: ${orderData.order_id.split('-')[1].substring(0, 8)}.`,
      ta: `உங்கள் ${itemsList} ஆர்டர் தற்போது ${orderData.status}. ஆர்டர் ID: ${orderData.order_id.split('-')[1].substring(0, 8)}.`
    };

    return templates[language] || templates.en;
  }

  handleSpeechError(error) {
    logger.error('Speech service error', {
      sessionId: this.sessionInfo.sessionId,
      error: error.message
    });
    
    this.sendMessage({
      type: 'error',
      error: 'Speech recognition failed',
      message: 'Sorry, I could not understand the audio. Please try speaking again.'
    });
  }

  sendMessage(message) {
    if (this.ws.readyState === this.ws.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  cleanup() {
    this.isActive = false;
    
    // Cleanup services
    if (this.speechService) {
      this.speechService.cleanup();
    }
    
    logger.info('WebSocket handler cleaned up', {
      sessionId: this.sessionInfo.sessionId
    });
  }
}
