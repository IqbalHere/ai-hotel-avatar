class WebSocketService {
  constructor() {
    this.ws = null;
    this.isConnected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 5;
    this.reconnectDelay = 1000;
    this.eventListeners = new Map();
    this.messageQueue = [];
    this.sessionId = null;
    this.avatarToken = 'default-token'; // In production, get from config
  }

  connect(sessionId) {
    return new Promise((resolve, reject) => {
      try {
        this.sessionId = sessionId;
        const wsUrl = this.buildWebSocketUrl();
        
        console.log('Connecting to WebSocket:', wsUrl);
        
        this.ws = new WebSocket(wsUrl);
        
        this.ws.onopen = (event) => {
          console.log('WebSocket connected');
          this.isConnected = true;
          this.reconnectAttempts = 0;
          
          // Send queued messages
          this.flushMessageQueue();
          
          this.emit('connected', event);
          resolve();
        };
        
        this.ws.onmessage = (event) => {
          this.handleMessage(event);
        };
        
        this.ws.onclose = (event) => {
          console.log('WebSocket closed:', event.code, event.reason);
          this.isConnected = false;
          this.emit('disconnected', event);
          
          // Attempt reconnection unless explicitly closed
          if (event.code !== 1000 && this.reconnectAttempts < this.maxReconnectAttempts) {
            this.attemptReconnect();
          }
        };
        
        this.ws.onerror = (event) => {
          console.error('WebSocket error:', event);
          this.emit('error', new Error('WebSocket connection error'));
          reject(new Error('WebSocket connection failed'));
        };
        
      } catch (error) {
        console.error('Failed to create WebSocket connection:', error);
        reject(error);
      }
    });
  }

  buildWebSocketUrl() {
    // Use environment variable or fallback to localhost:8080
  const wsUrl = import.meta.env.VITE_BACKEND_WS_URL || 'ws://localhost:8080';
    
    // SIMPLIFIED: Only include session_id for easier debugging
    const params = new URLSearchParams({
      session_id: this.sessionId || `frontend-${Date.now()}`
    });
    
  const fullUrl = `${wsUrl}/ws/audio?${params.toString()}`;
    console.log('🔗 WebSocket URL:', fullUrl);
    return fullUrl;
  }

  handleMessage(event) {
    try {
      // Handle binary audio data
      if (event.data instanceof ArrayBuffer || event.data instanceof Blob) {
        this.emit('audio-data', event.data);
        return;
      }
      
      // Handle JSON messages
      const message = JSON.parse(event.data);
      console.log('WebSocket message received:', message.type, message);
      
      switch (message.type) {
        case 'ready':
          this.emit('ready', message);
          break;
          
        case 'transcript':
          this.emit('transcript', {
            text: message.text,
            final: message.final,
            timestamp: message.timestamp
          });
          break;
          
        case 'llm_result':
          this.emit('llm-result', message.json);
          break;
          
        case 'tts_ready':
          this.emit('tts-ready', {
            url: message.url,
            format: message.format,
            sampleRate: message.sample_rate,
            timepoints: message.timepoints,
            text: message.text,
            language: message.language
          });
          break;
          
        case 'status':
          this.emit('status', message);
          break;
          
        case 'error':
          this.emit('error', new Error(message.message || 'Server error'));
          break;
          
        case 'pong':
          this.emit('pong', message);
          break;
          
        default:
          console.warn('Unknown message type:', message.type);
      }
      
    } catch (error) {
      console.error('Error handling WebSocket message:', error);
      this.emit('error', error);
    }
  }

  sendAudioFrame(audioData, sequence, timestamp) {
    if (!this.isConnected || !this.ws) {
      return false;
    }

    try {
      let pcm16Array;
      
      // Handle different input types
      if (audioData instanceof ArrayBuffer) {
        pcm16Array = new Int16Array(audioData);
      } else if (audioData instanceof Int16Array) {
        pcm16Array = audioData;
      } else {
        console.error('❌ Unsupported audio data type:', typeof audioData);
        return false;
      }
      
      // Build binary frame with 8-byte header [seq(uint32 LE)][timestamp_ms(uint32 LE)] + PCM16 payload
      const payloadBytes = pcm16Array.length * 2;
      const headerBytes = 8;
      const buffer = new ArrayBuffer(headerBytes + payloadBytes);
      const view = new DataView(buffer);
      const nowTs = timestamp || Date.now();
      const seq = (sequence ?? this.audioFrameCount) >>> 0;
      view.setUint32(0, seq, true);
      view.setUint32(4, nowTs >>> 0, true);
      // Write PCM payload
      let offset = 8;
      for (let i = 0; i < pcm16Array.length; i++) {
        view.setInt16(offset, pcm16Array[i], true);
        offset += 2;
      }
      this.ws.send(buffer);
      if (!this.audioFrameCount) this.audioFrameCount = 0;
      if (this.audioFrameCount % 50 === 0) {
        console.log(`📤 Audio frame ${this.audioFrameCount}: ${payloadBytes} bytes`);
      }
      this.audioFrameCount++;
      
      return true;
      
    } catch (error) {
      console.error('❌ Error sending audio frame:', error);
      return false;
    }
  }

  sendEvent(eventType, metadata = {}) {
    const message = {
      type: 'event',
      event: eventType,
      timestamp: Date.now(),
      metadata
    };
    
    this.sendMessage(message);
  }

  sendStartSession() {
    const message = {
      type: 'start',
      payload: {
        session_id: this.sessionId,
        timestamp: new Date().toISOString()
      }
    };
    
    console.log('📤 Sending START message:', message);
    this.sendMessage(message);
  }

  sendEndSession() {
  // Per PRD, send event end_of_utterance
  this.sendEvent('end_of_utterance');
  }

  sendConfig(config) {
    const message = {
      type: 'config',
      ...config
    };
    
    this.sendMessage(message);
  }

  sendMessage(message) {
    if (!this.isConnected || !this.ws) {
      // Queue message for later
      this.messageQueue.push(message);
      return false;
    }

    try {
      this.ws.send(JSON.stringify(message));
      return true;
    } catch (error) {
      console.error('Error sending message:', error);
      return false;
    }
  }

  flushMessageQueue() {
    while (this.messageQueue.length > 0 && this.isConnected) {
      const message = this.messageQueue.shift();
      this.sendMessage(message);
    }
  }

  attemptReconnect() {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.error('Max reconnection attempts reached');
      this.emit('error', new Error('Connection lost - max retries exceeded'));
      return;
    }

    this.reconnectAttempts++;
    const delay = this.reconnectDelay * Math.pow(2, this.reconnectAttempts - 1);
    
    console.log(`Attempting reconnection ${this.reconnectAttempts}/${this.maxReconnectAttempts} in ${delay}ms`);
    
    setTimeout(() => {
      if (this.sessionId) {
        this.connect(this.sessionId).catch(error => {
          console.error('Reconnection failed:', error);
        });
      }
    }, delay);
  }

  ping() {
    this.sendEvent('client_ping');
  }

  startHeartbeat() {
    this.heartbeatInterval = setInterval(() => {
      if (this.isConnected) {
        this.ping();
      }
    }, 30000); // 30 seconds
  }

  stopHeartbeat() {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  disconnect() {
    this.stopHeartbeat();
    
    if (this.ws) {
      this.ws.close(1000, 'Client disconnect');
      this.ws = null;
    }
    
    this.isConnected = false;
    this.messageQueue = [];
  }

  // Event system
  on(event, callback) {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, []);
    }
    this.eventListeners.get(event).push(callback);
  }

  off(event, callback) {
    if (this.eventListeners.has(event)) {
      const listeners = this.eventListeners.get(event);
      const index = listeners.indexOf(callback);
      if (index > -1) {
        listeners.splice(index, 1);
      }
    }
  }

  emit(event, data) {
    if (this.eventListeners.has(event)) {
      this.eventListeners.get(event).forEach(callback => {
        try {
          callback(data);
        } catch (error) {
          console.error(`Error in event listener for ${event}:`, error);
        }
      });
    }
  }

  getConnectionState() {
    return {
      isConnected: this.isConnected,
      reconnectAttempts: this.reconnectAttempts,
      sessionId: this.sessionId,
      queuedMessages: this.messageQueue.length
    };
  }
}

// Export singleton instance
const webSocketService = new WebSocketService();
export default webSocketService;
