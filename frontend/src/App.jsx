import React, { useRef, useState, useEffect } from "react";
import { startRecognition, stopRecognition } from "./speech";
import { speakText } from "./tts";
import { v4 as uuidv4 } from "uuid";
import "./App.css";
import Avatar from "./components/Avatar";
import ThreeAvatar from "./components/ThreeAvatar";
import ReadyPlayerMeAvatar from "./components/ReadyPlayerMeAvatar";
import CaptionBox from "./components/CaptionBox";
function App() {
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [statusMsg, setStatusMsg] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [replyText, setReplyText] = useState("");
  const recognitionRef = useRef(null);
  const sessionIdRef = useRef(uuidv4());
  const languageRef = useRef("en-IN");
  const rpmUrl = typeof window !== 'undefined' ? (localStorage.getItem('rpmAvatarUrl') || '') : '';
  const webglSupported = typeof document !== 'undefined' && (() => {
    try {
      const c = document.createElement('canvas');
      return !!(window.WebGLRenderingContext && (c.getContext('webgl') || c.getContext('experimental-webgl')));
    } catch { return false; }
  })();

  async function handleFinalTranscript(text) {
    setTranscript(text);
    setStatusMsg("Sending to backend...");
    try {
  const resp = await fetch('/api/process', {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          session_id: sessionIdRef.current,
          transcript: text,
          client_lang: languageRef.current,
        }),
      });
      if (!resp.ok) {
        setStatusMsg(`Server error: ${resp.status}`);
        return;
      }
      const contentType = resp.headers.get('content-type') || '';
      const json = contentType.includes('application/json') ? await resp.json() : { ok:false };
      setStatusMsg(json.ok ? "Processed" : "Error");
      if (json.reply_text) {
        setReplyText(json.reply_text);
        // Toggle avatar speaking state during TTS playback
        speakText(
          json.reply_text,
          languageRef.current,
          () => setSpeaking(true),
          () => setSpeaking(false)
        );
      }
      // TODO: update UI with llm_json, order_id if desired
    } catch (err) {
      console.error("Error processing transcript:", err);
      setStatusMsg("Error communicating with server");
    }
  }

  function startListening() {
    if (listening) return;
    recognitionRef.current = startRecognition(
      (finalText) => handleFinalTranscript(finalText),
      (partial) => setTranscript(partial),
      languageRef.current
    );
    if (!recognitionRef.current) {
      setStatusMsg("Web Speech API not supported");
      return;
    }
    setListening(true);
    setStatusMsg("Listening...");
  }

  function stopListening() {
    if (!listening) return;
    stopRecognition(recognitionRef.current);
    recognitionRef.current = null;
    setListening(false);
    setStatusMsg("Stopped");
  }

  return (
    <div className="page">
      {/* Avatar + caption block (non-disruptive addition) */}
      <div className="center-viewport">
        <div className="glass-card avatar-card">
          {webglSupported && rpmUrl ? (
            <ReadyPlayerMeAvatar url={rpmUrl} speaking={speaking} size={320} />
          ) : webglSupported ? (
            <ThreeAvatar speaking={speaking} size={300} />
          ) : (
            <Avatar speaking={speaking} size={300} />
          )}
          <div style={{ marginTop: 10, width: '100%' }}>
            <CaptionBox text={replyText} lang={languageRef.current || "en-IN"} />
          </div>
        </div>
      </div>
      <div className="info-card glass-card glass-small">
        <div className="label">Transcript:</div>
        <div className="value">{transcript || <span className="muted">(waiting)</span>}</div>
      </div>

      <div className="info-card glass-card glass-small" style={{ marginTop: 4 }}>
        <div className="label">Status:</div>
        <div className="value">{statusMsg || <span className="muted">Idle</span>}</div>
      </div>

      <div className="button-row" style={{ marginTop: 8 }}>
        <button
          onClick={() => (listening ? stopListening() : startListening())}
          className="button-glass"
        >
          Tap to {listening ? "Stop" : "Start"}
        </button>
      </div>
    </div>
  );
}

export default App;
