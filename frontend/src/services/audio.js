class AudioService {
  constructor() {
    this.audioContext = null;
    this.mediaStream = null;
    this.audioProcessor = null;
    this.isRecording = false;
    this.isInitialized = false;
    this.frameSequence = 0;
    this.sampleRate = 16000;
    this.channels = 1;
    this.bufferSize = 4096;
    this.eventListeners = new Map();
    
    // VAD (Voice Activity Detection) settings
    this.vadThreshold = 0.01;
    this.silenceTimeout = 2000; // 2 seconds
    this.silenceTimer = null;
    this.lastVoiceActivity = 0;
  }

  async initialize() {
    try {
      console.log('Initializing audio service...');
      
      // Request microphone permission
      this.mediaStream = await navigator.mediaDevices.getUserMedia({
        audio: {
          sampleRate: this.sampleRate,
          channelCount: this.channels,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        }
      });

      // Create audio context
      this.audioContext = new (window.AudioContext || window.webkitAudioContext)({
        sampleRate: this.sampleRate
      });

      // Resume audio context if suspended
      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }

      // Create media stream source
      const source = this.audioContext.createMediaStreamSource(this.mediaStream);

      // Create audio processor
      if (this.audioContext.audioWorklet) {
        // Use AudioWorklet for better performance (modern browsers)
        await this.initializeAudioWorklet(source);
      } else {
        // Fallback to ScriptProcessorNode
        this.initializeScriptProcessor(source);
      }

      this.isInitialized = true;
      console.log('Audio service initialized successfully');
      
      this.emit('initialized');
      return true;
      
    } catch (error) {
      console.error('Failed to initialize audio service:', error);
      this.emit('error', error);
      throw error;
    }
  }

  async initializeAudioWorklet(source) {
    try {
      // Add audio worklet module
      await this.audioContext.audioWorklet.addModule('/audio-processor.js');
      
      // Create audio worklet node
      this.audioProcessor = new AudioWorkletNode(this.audioContext, 'audio-processor', {
        processorOptions: {
          sampleRate: this.sampleRate,
          channels: this.channels
        }
      });

      // Handle messages from worklet
      this.audioProcessor.port.onmessage = (event) => {
        this.handleAudioData(event.data);
      };

      // Connect source to processor
      source.connect(this.audioProcessor);
      
    } catch (error) {
      console.warn('AudioWorklet not available, falling back to ScriptProcessor');
      this.initializeScriptProcessor(source);
    }
  }

  initializeScriptProcessor(source) {
    // Create script processor node
    this.audioProcessor = this.audioContext.createScriptProcessor(
      this.bufferSize,
      this.channels,
      this.channels
    );

    // Handle audio processing
    this.audioProcessor.onaudioprocess = (event) => {
      if (!this.isRecording) return;

      const inputBuffer = event.inputBuffer;
      const channelData = inputBuffer.getChannelData(0);
      
      // Convert to Int16Array for transmission
      const audioData = this.convertFloat32ToInt16(channelData);
      
      this.handleAudioData({
        audioData: audioData.buffer,
        timestamp: Date.now(),
        sampleRate: this.sampleRate,
        channels: this.channels
      });
    };

    // Connect source to processor and destination
    source.connect(this.audioProcessor);
    this.audioProcessor.connect(this.audioContext.destination);
  }

  handleAudioData(data) {
    if (!this.isRecording) return;

    const { audioData, timestamp } = data;
    
    // Voice Activity Detection
    const hasVoice = this.detectVoiceActivity(audioData);
    
    if (hasVoice) {
      this.lastVoiceActivity = Date.now();
      this.clearSilenceTimer();
    } else {
      this.startSilenceTimer();
    }

    // Emit audio frame
    this.emit('audio-frame', {
      audioData,
      sequence: this.frameSequence++,
      timestamp,
      hasVoice
    });
  }

  detectVoiceActivity(audioBuffer) {
    const audioData = new Int16Array(audioBuffer);
    let sum = 0;
    
    for (let i = 0; i < audioData.length; i++) {
      sum += Math.abs(audioData[i]);
    }
    
    const average = sum / audioData.length;
    const normalized = average / 32768; // Normalize to 0-1 range
    
    return normalized > this.vadThreshold;
  }

  startSilenceTimer() {
    if (this.silenceTimer) return;
    
    this.silenceTimer = setTimeout(() => {
      const silenceDuration = Date.now() - this.lastVoiceActivity;
      
      if (silenceDuration >= this.silenceTimeout) {
        console.log('Silence detected, ending utterance');
        this.emit('end-of-utterance');
      }
      
      this.silenceTimer = null;
    }, this.silenceTimeout);
  }

  clearSilenceTimer() {
    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
      this.silenceTimer = null;
    }
  }

  convertFloat32ToInt16(float32Array) {
    const int16Array = new Int16Array(float32Array.length);
    
    for (let i = 0; i < float32Array.length; i++) {
      // Clamp to [-1, 1] and convert to 16-bit
      const clamped = Math.max(-1, Math.min(1, float32Array[i]));
      int16Array[i] = Math.round(clamped * 32767);
    }
    
    return int16Array;
  }

  startRecording() {
    if (!this.isInitialized) {
      throw new Error('Audio service not initialized');
    }

    if (this.isRecording) {
      console.warn('Already recording');
      return;
    }

    console.log('Starting audio recording');
    this.isRecording = true;
    this.frameSequence = 0;
    this.lastVoiceActivity = Date.now();
    
    // Resume audio context if needed
    if (this.audioContext.state === 'suspended') {
      this.audioContext.resume();
    }

    this.emit('recording-started');
  }

  stopRecording() {
    if (!this.isRecording) return;

    console.log('Stopping audio recording');
    this.isRecording = false;
    this.clearSilenceTimer();
    
    this.emit('recording-stopped');
  }

  async playAudio(audioUrl, options = {}) {
    try {
      console.log('Playing audio:', audioUrl);
      
      // Fetch audio data
      const response = await fetch(audioUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch audio: ${response.status}`);
      }
      
      const arrayBuffer = await response.arrayBuffer();
      
      // Decode audio data
      const audioBuffer = await this.audioContext.decodeAudioData(arrayBuffer);
      
      // Create audio source
      const source = this.audioContext.createBufferSource();
      source.buffer = audioBuffer;
      
      // Connect to destination
      source.connect(this.audioContext.destination);
      
      // Handle playback events
      source.onended = () => {
        console.log('Audio playback finished');
        this.emit('audio-ended');
      };
      
      // Start playback
      source.start(0);
      
      this.emit('audio-started', {
        duration: audioBuffer.duration,
        timepoints: options.timepoints || []
      });
      
      return source;
      
    } catch (error) {
      console.error('Error playing audio:', error);
      this.emit('error', error);
      throw error;
    }
  }

  setVADThreshold(threshold) {
    this.vadThreshold = Math.max(0, Math.min(1, threshold));
    console.log('VAD threshold set to:', this.vadThreshold);
  }

  setSilenceTimeout(timeout) {
    this.silenceTimeout = Math.max(500, timeout);
    console.log('Silence timeout set to:', this.silenceTimeout, 'ms');
  }

  getAudioLevel() {
    if (!this.audioContext || !this.mediaStream) {
      return 0;
    }

    // This would require an AnalyserNode for real-time level monitoring
    // For now, return last detected level
    return this.lastDetectedLevel || 0;
  }

  cleanup() {
    console.log('Cleaning up audio service');
    
    this.stopRecording();
    this.clearSilenceTimer();
    
    if (this.audioProcessor) {
      this.audioProcessor.disconnect();
      this.audioProcessor = null;
    }
    
    if (this.audioContext) {
      this.audioContext.close();
      this.audioContext = null;
    }
    
    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach(track => track.stop());
      this.mediaStream = null;
    }
    
    this.isInitialized = false;
    this.isRecording = false;
    
    this.emit('cleanup');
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
          console.error(`Error in audio event listener for ${event}:`, error);
        }
      });
    }
  }

  getStatus() {
    return {
      isInitialized: this.isInitialized,
      isRecording: this.isRecording,
      sampleRate: this.sampleRate,
      channels: this.channels,
      vadThreshold: this.vadThreshold,
      silenceTimeout: this.silenceTimeout,
      frameSequence: this.frameSequence,
      audioContextState: this.audioContext?.state || 'none'
    };
  }
}

// Export singleton instance
const audioService = new AudioService();
export default audioService;
