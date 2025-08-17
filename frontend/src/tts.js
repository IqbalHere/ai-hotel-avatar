// frontend/src/tts.js
export function speakText(text, lang = "en-IN", onStart = () => {}, onEnd = () => {}) {
  if (typeof window === "undefined" || !window.speechSynthesis) {
    console.warn("No speechSynthesis available");
    return;
  }
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = lang;
  utter.onstart = onStart;
  utter.onend = onEnd;

  // choose a voice that matches language if available
  const voices = window.speechSynthesis.getVoices();
  if (voices && voices.length) {
    const match = voices.find(v => v.lang && v.lang.startsWith(lang.split('-')[0]));
    if (match) utter.voice = match;
  }

  window.speechSynthesis.cancel(); // cancel previous utterances
  window.speechSynthesis.speak(utter);
}
