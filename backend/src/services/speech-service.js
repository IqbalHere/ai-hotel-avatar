import { EventEmitter } from 'events';
import * as sdk from 'microsoft-cognitiveservices-speech-sdk';
import logger from '../utils/logger.js';

export class SpeechService extends EventEmitter {
  constructor(sessionId) {
    super();
    this.sessionId = sessionId;
    this.recognizer = null;
    this.audioConfig = null;
    this.speechConfig = null;
    this.isRecording = false;
    this.audioStream = null;
    this.lastActivityTime = Date.now();
    
    this.initializeSpeechService();
  }

  initializeSpeechService() {
    try {
      // Configure speech service
      this.speechConfig = sdk.SpeechConfig.fromSubscription(
        process.env.AZURE_SPEECH_KEY,
        process.env.AZURE_SPEECH_REGION
      );

      // Set recognition language to auto-detect
      this.speechConfig.speechRecognitionLanguage = 'auto-detect';
      
      // Enable detailed results
      this.speechConfig.requestWordLevelTimestamps();
      this.speechConfig.enableDictation();
      
      // Set output format
      this.speechConfig.outputFormat = sdk.OutputFormat.Detailed;

      // Create push audio input stream
      this.audioStream = sdk.AudioInputStream.createPushStream(
        sdk.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1)
      );

      // Create audio config from stream
      this.audioConfig = sdk.AudioConfig.fromStreamInput(this.audioStream);

      // Create speech recognizer
      this.recognizer = new sdk.SpeechRecognizer(this.speechConfig, this.audioConfig);

      this.setupRecognizerEvents();
      
      logger.info('Speech service initialized', {
        sessionId: this.sessionId,
        region: process.env.AZURE_SPEECH_REGION
      });

    } catch (error) {
      logger.error('Failed to initialize speech service', {
        sessionId: this.sessionId,
        error: error.message
      });
      throw error;
    }
  }

  setupRecognizerEvents() {
    // Partial results
    this.recognizer.recognizing = (s, e) => {
      if (e.result.text) {
        logger.debug('Partial transcript', {
          sessionId: this.sessionId,
          text: e.result.text,
          offset: e.result.offset,
          duration: e.result.duration
        });
        
        this.emit('partial-result', e.result.text);
        this.lastActivityTime = Date.now();
      }
    };

    // Final results
    this.recognizer.recognized = (s, e) => {
      if (e.result.reason === sdk.ResultReason.RecognizedSpeech) {
        logger.info('Final transcript', {
          sessionId: this.sessionId,
          text: e.result.text,
          confidence: this.extractConfidence(e.result),
          language: this.extractLanguage(e.result),
          offset: e.result.offset,
          duration: e.result.duration
        });
        
        this.emit('final-result', e.result.text);
        this.lastActivityTime = Date.now();
        
      } else if (e.result.reason === sdk.ResultReason.NoMatch) {
        logger.debug('No speech recognized', {
          sessionId: this.sessionId,
          reason: e.result.reason
        });
      }
    };

    // Session events
    this.recognizer.sessionStarted = (s, e) => {
      logger.info('Speech recognition session started', {
        sessionId: this.sessionId,
        recognitionSessionId: e.sessionId
      });
    };

    this.recognizer.sessionStopped = (s, e) => {
      logger.info('Speech recognition session stopped', {
        sessionId: this.sessionId,
        recognitionSessionId: e.sessionId
      });
    };

    // Error handling
    this.recognizer.canceled = (s, e) => {
      const error = new Error(`Speech recognition canceled: ${e.reason} - ${e.errorDetails}`);
      
      logger.error('Speech recognition canceled', {
        sessionId: this.sessionId,
        reason: e.reason,
        errorCode: e.errorCode,
        errorDetails: e.errorDetails
      });
      
      this.emit('error', error);
      
      // Auto-restart on recoverable errors
      if (this.shouldRestart(e.reason, e.errorCode)) {
        setTimeout(() => {
          this.restartRecognition();
        }, 1000);
      }
    };
  }

  async startRecording() {
    if (this.isRecording) {
      logger.warn('Already recording', { sessionId: this.sessionId });
      return;
    }

    try {
      // Start continuous recognition
      await this.recognizer.startContinuousRecognitionAsync();
      this.isRecording = true;
      this.lastActivityTime = Date.now();
      
      logger.info('Speech recording started', {
        sessionId: this.sessionId
      });

      // Set up silence timeout
      this.setupSilenceTimeout();
      
    } catch (error) {
      logger.error('Failed to start recording', {
        sessionId: this.sessionId,
        error: error.message
      });
      throw error;
    }
  }

  async stopRecording() {
    if (!this.isRecording) {
      return;
    }

    try {
      await this.recognizer.stopContinuousRecognitionAsync();
      this.isRecording = false;
      
      // Clear silence timeout
      if (this.silenceTimer) {
        clearTimeout(this.silenceTimer);
        this.silenceTimer = null;
      }
      
      logger.info('Speech recording stopped', {
        sessionId: this.sessionId
      });
      
    } catch (error) {
      logger.error('Failed to stop recording', {
        sessionId: this.sessionId,
        error: error.message
      });
      throw error;
    }
  }

  async processAudioFrame(audioData, frameInfo) {
    if (!this.audioStream || !this.isRecording) {
      return;
    }

    try {
      // Validate audio data format
      if (frameInfo.format !== 'pcm' || frameInfo.sampleRate !== 16000) {
        throw new Error(`Unsupported audio format: ${frameInfo.format} at ${frameInfo.sampleRate}Hz`);
      }

      // Push audio data to the stream
      this.audioStream.write(audioData);
      this.lastActivityTime = Date.now();
      
      // Log audio frame metrics
      if (process.env.LOG_LEVEL === 'debug') {
        logger.debug('Audio frame processed', {
          sessionId: this.sessionId,
          frameSize: audioData.length,
          sequence: frameInfo.sequence,
          timestamp: frameInfo.timestamp
        });
      }
      
    } catch (error) {
      logger.error('Error processing audio frame', {
        sessionId: this.sessionId,
        error: error.message,
        frameInfo
      });
      throw error;
    }
  }

  async finalizeTranscript() {
    try {
      // Signal end of audio input
      if (this.audioStream) {
        this.audioStream.close();
      }

      // Create new stream for next utterance
      this.audioStream = sdk.AudioInputStream.createPushStream(
        sdk.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1)
      );

      // Update audio config
      this.audioConfig = sdk.AudioConfig.fromStreamInput(this.audioStream);
      
      logger.debug('Transcript finalized', {
        sessionId: this.sessionId
      });
      
    } catch (error) {
      logger.error('Error finalizing transcript', {
        sessionId: this.sessionId,
        error: error.message
      });
    }
  }

  async updateConfig(config) {
    try {
      // Update language settings
      if (config.language && config.language !== 'auto') {
        const languageMap = {
          'en': 'en-US',
          'hi': 'hi-IN',
          'te': 'te-IN',
          'ta': 'ta-IN'
        };
        
        const speechLanguage = languageMap[config.language] || 'en-US';
        this.speechConfig.speechRecognitionLanguage = speechLanguage;
        
        logger.info('Speech language updated', {
          sessionId: this.sessionId,
          language: speechLanguage
        });
      }

      // Restart recognizer with new config
      await this.restartRecognition();
      
    } catch (error) {
      logger.error('Error updating speech config', {
        sessionId: this.sessionId,
        error: error.message
      });
      throw error;
    }
  }

  setupSilenceTimeout() {
    const SILENCE_TIMEOUT = 5000; // 5 seconds

    if (this.silenceTimer) {
      clearTimeout(this.silenceTimer);
    }

    this.silenceTimer = setTimeout(() => {
      const timeSinceLastActivity = Date.now() - this.lastActivityTime;
      
      if (timeSinceLastActivity >= SILENCE_TIMEOUT && this.isRecording) {
        logger.debug('Silence timeout reached', {
          sessionId: this.sessionId,
          silenceDuration: timeSinceLastActivity
        });
        
        // Emit end of utterance
        this.emit('end-of-utterance');
      }
    }, SILENCE_TIMEOUT);
  }

  async restartRecognition() {
    if (!this.isRecording) {
      return;
    }

    try {
      logger.info('Restarting speech recognition', {
        sessionId: this.sessionId
      });

      // Stop current recognition
      await this.recognizer.stopContinuousRecognitionAsync();
      
      // Recreate recognizer with updated config
      this.recognizer.close();
      this.recognizer = new sdk.SpeechRecognizer(this.speechConfig, this.audioConfig);
      this.setupRecognizerEvents();
      
      // Restart recognition
      await this.recognizer.startContinuousRecognitionAsync();
      
      logger.info('Speech recognition restarted successfully', {
        sessionId: this.sessionId
      });
      
    } catch (error) {
      logger.error('Failed to restart speech recognition', {
        sessionId: this.sessionId,
        error: error.message
      });
      
      this.emit('error', error);
    }
  }

  shouldRestart(reason, errorCode) {
    // Restart on recoverable errors
    const recoverableErrors = [
      sdk.CancellationReason.Error,
      sdk.CancellationReason.EndOfStream
    ];
    
    const recoverableErrorCodes = [
      sdk.CancellationErrorCode.ConnectionFailure,
      sdk.CancellationErrorCode.ServiceTimeout,
      sdk.CancellationErrorCode.ServiceUnavailable
    ];

    return recoverableErrors.includes(reason) || 
           recoverableErrorCodes.includes(errorCode);
  }

  extractConfidence(result) {
    try {
      if (result.json) {
        const resultJson = JSON.parse(result.json);
        return resultJson.NBest?.[0]?.Confidence || 0;
      }
    } catch (error) {
      logger.debug('Could not extract confidence', {
        sessionId: this.sessionId,
        error: error.message
      });
    }
    return 0;
  }

  extractLanguage(result) {
    try {
      if (result.json) {
        const resultJson = JSON.parse(result.json);
        return resultJson.Language || 'unknown';
      }
    } catch (error) {
      logger.debug('Could not extract language', {
        sessionId: this.sessionId,
        error: error.message
      });
    }
    return 'unknown';
  }

  cleanup() {
    try {
      if (this.silenceTimer) {
        clearTimeout(this.silenceTimer);
        this.silenceTimer = null;
      }

      if (this.recognizer) {
        this.recognizer.stopContinuousRecognitionAsync();
        this.recognizer.close();
        this.recognizer = null;
      }

      if (this.audioStream) {
        this.audioStream.close();
        this.audioStream = null;
      }

      this.isRecording = false;
      
      logger.info('Speech service cleaned up', {
        sessionId: this.sessionId
      });
      
    } catch (error) {
      logger.error('Error during speech service cleanup', {
        sessionId: this.sessionId,
        error: error.message
      });
    }
  }
}
