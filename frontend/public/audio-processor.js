// audio-processor.js - AudioWorklet processor for high-performance audio processing

class AudioProcessor extends AudioWorkletProcessor {
  constructor(options) {
    super();
    
    this.sampleRate = options.processorOptions.sampleRate || 16000;
    this.channels = options.processorOptions.channels || 1;
    this.bufferSize = 4096;
    this.audioBuffer = new Float32Array(this.bufferSize);
    this.bufferIndex = 0;
    
    console.log('AudioProcessor initialized:', {
      sampleRate: this.sampleRate,
      channels: this.channels,
      bufferSize: this.bufferSize
    });
  }

  process(inputs, outputs, parameters) {
    const input = inputs[0];
    
    if (input && input.length > 0) {
      const channelData = input[0]; // First channel
      
      // Accumulate audio data in buffer
      for (let i = 0; i < channelData.length; i++) {
        this.audioBuffer[this.bufferIndex] = channelData[i];
        this.bufferIndex++;
        
        // When buffer is full, send it to main thread
        if (this.bufferIndex >= this.bufferSize) {
          this.sendAudioData();
          this.bufferIndex = 0;
        }
      }
    }
    
    // Return true to keep the processor alive
    return true;
  }

  sendAudioData() {
    // Convert Float32Array to Int16Array for transmission
    const int16Array = new Int16Array(this.bufferSize);
    
    for (let i = 0; i < this.bufferSize; i++) {
      // Clamp to [-1, 1] and convert to 16-bit
      const clamped = Math.max(-1, Math.min(1, this.audioBuffer[i]));
      int16Array[i] = Math.round(clamped * 32767);
    }
    
    // Send to main thread
    // Use AudioWorkletGlobalScope time (in seconds) to avoid relying on performance API
    const tsMs = Math.round((typeof currentTime === 'number' ? currentTime : 0) * 1000);
    this.port.postMessage({
      audioData: int16Array.buffer,
      timestamp: tsMs,
      sampleRate: this.sampleRate,
      channels: this.channels,
      bufferSize: this.bufferSize
    });
  }
}

registerProcessor('audio-processor', AudioProcessor);
