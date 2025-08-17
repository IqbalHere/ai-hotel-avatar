// frontend/src/speech.js
// Replace Azure STT. Expose startRecognition and stopRecognition.
// Supports language codes: "en-IN", "hi-IN", "te-IN", "ta-IN"
export function startRecognition(onFinal, onPartial = () => {}, lang = "en-IN") {
  if (typeof window === "undefined") return null;

  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    console.error("Web Speech API not supported");
    return null;
  }

  const recognition = new SpeechRecognition();
  recognition.continuous = false;        // capture single utterance per start
  recognition.interimResults = true;     // allow partial results
  recognition.lang = lang;

  recognition.onresult = (event) => {
    let interim = "";
    let finalTrans = "";
    for (let i = event.resultIndex; i < event.results.length; ++i) {
      const res = event.results[i];
      if (res.isFinal) finalTrans += res[0].transcript;
      else interim += res[0].transcript;
    }
    if (interim) onPartial(interim);
    if (finalTrans) {
      onFinal(finalTrans.trim());
    }
  };

  recognition.onerror = (ev) => {
    console.error("Speech recognition error:", ev.error || ev);
  };

  recognition.onend = () => {
    // app-level code can restart recognition if it wants continuous listening
    console.log("Speech recognition ended");
  };

  recognition.start();
  console.log("Web Speech recognition started (lang=" + lang + ")");
  return recognition; // caller can call recognition.stop()
}

export function stopRecognition(recognition) {
  try {
    if (recognition && recognition.stop) recognition.stop();
  } catch (e) {
    console.warn("Error stopping recognition", e);
  }
}
