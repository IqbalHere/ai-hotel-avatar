// frontend/tests/speech.test.js
// mock webkitSpeechRecognition for test (Vitest + jsdom)
import { describe, test, expect } from 'vitest';
import { startRecognition } from '../src/speech';

class MockRecognition {
  constructor() { this.lang = ""; this.onresult = null; this.onerror = null; }
  start() { /* simulate final result */ setTimeout(() => {
    const event = { resultIndex: 0, results: [ { 0: { transcript: "test order" }, isFinal: true } ] };
    if (this.onresult) this.onresult(event);
  }, 10); }
  stop() {}
}
// Attach mock to window
Object.defineProperty(window, 'webkitSpeechRecognition', {
  value: MockRecognition,
  writable: true,
});

describe('speech startRecognition', () => {
  test('calls onFinal with transcript', (done) => {
    startRecognition((finalText) => {
      try {
        expect(finalText).toBe('test order');
        done();
      } catch (e) {
        done(e);
      }
    }, () => {}, 'en-IN');
  });
});
