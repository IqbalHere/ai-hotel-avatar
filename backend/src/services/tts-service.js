import * as sdk from 'microsoft-cognitiveservices-speech-sdk';
import axios from 'axios';
import { v4 as uuidv4 } from 'uuid';
import logger from '../utils/logger.js';

export class TTSService {
  constructor() {
    this.speechKey = process.env.AZURE_TTS_KEY;
    this.speechRegion = process.env.AZURE_TTS_REGION;
    this.speechConfig = null;
    this.audioOutputFormat = sdk.SpeechSynthesisOutputFormat.Riff16Khz16BitMonoPcm;
    
    // Storage for generated audio files (in production, use Azure Blob Storage)
    this.audioStorage = new Map();
    this.storageBaseUrl = process.env.AUDIO_STORAGE_URL || 'http://localhost:8080/audio';
    
    if (!this.speechKey || !this.speechRegion) {
      throw new Error('Azure TTS configuration is missing');
    }
    
    this.initializeTTSService();
  }

  initializeTTSService() {
    try {
      this.speechConfig = sdk.SpeechConfig.fromSubscription(
        this.speechKey,
        this.speechRegion
      );
      
      // Set output format for high quality
      this.speechConfig.speechSynthesisOutputFormat = this.audioOutputFormat;
      
      logger.info('TTS service initialized', {
        region: this.speechRegion,
        outputFormat: 'Riff16Khz16BitMonoPcm'
      });
      
    } catch (error) {
      logger.error('Failed to initialize TTS service', {
        error: error.message
      });
      throw error;
    }
  }

  async generateSpeech(text, options = {}) {
    const timer = logger.startTimer('tts-generation');
    
    try {
      const {
        language = 'en',
        voice = this.getDefaultVoice(language),
        includeTimepoints = true,
        speed = 1.0,
        pitch = 0
      } = options;

      // Generate unique ID for this audio
      const audioId = uuidv4();
      
      // Build SSML with timepoints
      const ssml = this.buildSSML(text, voice, speed, pitch, includeTimepoints);
      
      // Generate speech
      const audioResult = await this.synthesizeSpeech(ssml);
      
      // Extract timepoints if available
      const timepoints = includeTimepoints ? this.extractTimepoints(audioResult) : [];
      
      // Store audio (in production, upload to Azure Blob Storage)
      const audioUrl = await this.storeAudio(audioId, audioResult.audioData);
      
      const result = {
        audioId,
        audioUrl,
        format: 'wav',
        sampleRate: 16000,
        timepoints,
        duration: this.calculateDuration(audioResult.audioData),
        text,
        language,
        voice
      };

      timer.end({
        success: true,
        audioId,
        textLength: text.length,
        timepoints: timepoints.length
      });

      return result;
      
    } catch (error) {
      timer.end({ success: false });
      
      logger.error('TTS generation failed', {
        text: text.substring(0, 100),
        error: error.message
      });
      
      throw error;
    }
  }

  buildSSML(text, voice, speed, pitch, includeTimepoints) {
    // Escape XML characters in text
    const escapedText = text
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

    // Add timepoint markers for lip-sync
    let markedText = escapedText;
    if (includeTimepoints) {
      // Insert mark elements at word boundaries for better lip-sync
      const words = escapedText.split(' ');
      markedText = words.map((word, index) => {
        if (word.trim()) {
          return `<mark name="word_${index}"/>${word}`;
        }
        return word;
      }).join(' ');
    }

    const ssml = `
    <speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${this.getLanguageCode(voice)}">
      <voice name="${voice}">
        <prosody rate="${speed}" pitch="${pitch >= 0 ? '+' : ''}${pitch}%">
          ${markedText}
        </prosody>
      </voice>
    </speak>`.trim();

    return ssml;
  }

  async synthesizeSpeech(ssml) {
    return new Promise((resolve, reject) => {
      try {
        const synthesizer = new sdk.SpeechSynthesizer(
          this.speechConfig,
          null // Use default audio output config
        );

        synthesizer.speakSsmlAsync(
          ssml,
          (result) => {
            if (result.reason === sdk.ResultReason.SynthesizingAudioCompleted) {
              logger.debug('TTS synthesis completed', {
                audioDataLength: result.audioData.byteLength,
                resultId: result.resultId
              });
              
              resolve({
                audioData: result.audioData,
                resultId: result.resultId,
                reason: result.reason,
                properties: result.properties
              });
            } else {
              reject(new Error(`TTS synthesis failed: ${result.errorDetails}`));
            }
            
            synthesizer.close();
          },
          (error) => {
            logger.error('TTS synthesis error', {
              error: error.message || error
            });
            
            synthesizer.close();
            reject(new Error(`TTS synthesis error: ${error}`));
          }
        );
        
      } catch (error) {
        reject(error);
      }
    });
  }

  extractTimepoints(audioResult) {
    const timepoints = [];
    
    try {
      // Azure TTS provides timepoints through the properties
      if (audioResult.properties) {
        const timepointData = audioResult.properties.getProperty('SpeechSynthesis.TimePoint');
        
        if (timepointData) {
          const parsedTimepoints = JSON.parse(timepointData);
          
          return parsedTimepoints.map(tp => ({
            mark: tp.MarkName,
            time: tp.TimeOffset / 10000, // Convert from 100ns units to milliseconds
            audioOffset: tp.AudioOffset
          }));
        }
      }
      
      // Fallback: generate timepoints based on text analysis
      return this.generateFallbackTimepoints(audioResult.audioData);
      
    } catch (error) {
      logger.warn('Could not extract timepoints', {
        error: error.message
      });
      
      return this.generateFallbackTimepoints(audioResult.audioData);
    }
  }

  generateFallbackTimepoints(audioData) {
    // Calculate approximate timepoints based on audio duration and common speech patterns
    const duration = this.calculateDuration(audioData);
    const timepoints = [];
    
    // Generate marks at regular intervals for basic lip-sync
    const intervalMs = 200; // 200ms intervals
    let currentTime = 0;
    let markIndex = 0;
    
    while (currentTime < duration) {
      timepoints.push({
        mark: `fallback_${markIndex}`,
        time: currentTime,
        audioOffset: Math.floor((currentTime / duration) * audioData.byteLength)
      });
      
      currentTime += intervalMs;
      markIndex++;
    }
    
    return timepoints;
  }

  calculateDuration(audioData) {
    // For 16kHz 16-bit mono WAV: duration = bytes / (sample_rate * channels * bytes_per_sample)
    // Account for WAV header (44 bytes)
    const audioBytes = audioData.byteLength - 44;
    const sampleRate = 16000;
    const channels = 1;
    const bytesPerSample = 2;
    
    return (audioBytes / (sampleRate * channels * bytesPerSample)) * 1000; // milliseconds
  }

  async storeAudio(audioId, audioData) {
    try {
      // In development, store in memory
      if (process.env.NODE_ENV === 'development') {
        this.audioStorage.set(audioId, {
          data: audioData,
          timestamp: Date.now(),
          contentType: 'audio/wav'
        });
        
        return `${this.storageBaseUrl}/${audioId}.wav`;
      }
      
      // In production, upload to Azure Blob Storage
      return await this.uploadToAzureStorage(audioId, audioData);
      
    } catch (error) {
      logger.error('Failed to store audio', {
        audioId,
        error: error.message
      });
      throw error;
    }
  }

  async uploadToAzureStorage(audioId, audioData) {
    // TODO: Implement Azure Blob Storage upload
    // For now, use local storage as fallback
    this.audioStorage.set(audioId, {
      data: audioData,
      timestamp: Date.now(),
      contentType: 'audio/wav'
    });
    
    return `${this.storageBaseUrl}/${audioId}.wav`;
  }

  getAudioData(audioId) {
    return this.audioStorage.get(audioId);
  }

  getDefaultVoice(language) {
    const voiceMap = {
      'en': 'en-US-AriaNeural',
      'hi': 'hi-IN-SwaraNeural',
      'te': 'te-IN-ShrutiNeural',
      'ta': 'ta-IN-PallaviNeural'
    };
    
    return voiceMap[language] || voiceMap['en'];
  }

  getLanguageCode(voice) {
    // Extract language code from voice name
    const langMap = {
      'en-US-AriaNeural': 'en-US',
      'hi-IN-SwaraNeural': 'hi-IN',
      'te-IN-ShrutiNeural': 'te-IN',
      'ta-IN-PallaviNeural': 'ta-IN'
    };
    
    return langMap[voice] || 'en-US';
  }

  // Get available voices for a language
  getAvailableVoices(language) {
    const voices = {
      'en': [
        'en-US-AriaNeural',
        'en-US-JennyNeural',
        'en-US-GuyNeural',
        'en-US-AmberNeural'
      ],
      'hi': [
        'hi-IN-SwaraNeural',
        'hi-IN-MadhurNeural'
      ],
      'te': [
        'te-IN-ShrutiNeural',
        'te-IN-MohanNeural'
      ],
      'ta': [
        'ta-IN-PallaviNeural',
        'ta-IN-ValluvarNeural'
      ]
    };
    
    return voices[language] || voices['en'];
  }

  // Clean up old audio files (garbage collection)
  cleanupOldAudio(maxAgeMs = 3600000) { // 1 hour default
    const now = Date.now();
    let cleanedCount = 0;
    
    for (const [audioId, audioInfo] of this.audioStorage.entries()) {
      if (now - audioInfo.timestamp > maxAgeMs) {
        this.audioStorage.delete(audioId);
        cleanedCount++;
      }
    }
    
    if (cleanedCount > 0) {
      logger.info('Cleaned up old audio files', {
        cleanedCount,
        remainingCount: this.audioStorage.size
      });
    }
    
    return cleanedCount;
  }

  // Health check method
  async healthCheck() {
    try {
      const testText = 'Health check test';
      const result = await this.generateSpeech(testText, {
        language: 'en',
        includeTimepoints: false
      });
      
      return !!result.audioUrl;
      
    } catch (error) {
      logger.error('TTS health check failed', {
        error: error.message
      });
      return false;
    }
  }

  // Get service statistics
  getStats() {
    return {
      audioStorageSize: this.audioStorage.size,
      speechRegion: this.speechRegion,
      supportedLanguages: ['en', 'hi', 'te', 'ta'],
      outputFormat: 'wav_16khz_16bit_mono'
    };
  }
}
