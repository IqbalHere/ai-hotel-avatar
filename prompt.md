Target branch: feature/avatar-ui
PR title: feat(ui): add SVG avatar with speaking animation + caption under avatar (non-disruptive)
Commit messages:

feat(ui): add Avatar component (SVG) and styling

feat(ui): wire avatar speaking state in App.jsx

test(ui): add Avatar component unit test

Goal (one line)

Add a small, fast, non-disruptive UI: an SVG avatar component that animates its mouth while the app is speaking and a caption area placed directly under the avatar to show reply text / transcripts. Do this by adding new files and a couple of tiny safe edits to App.jsx only — do not refactor or remove existing functionality.

Non-disruptive rules (strict)

Do not delete or modify existing business logic (speech capture, /api/process, speakText, etc.) except for a tiny wiring change in App.jsx to toggle speaking state and show caption.

Add new files only (component, CSS, test). If you must edit existing files, keep edits minimal and reversible.

No secrets, no backend changes.

Keep UI responsive and lightweight. SVG only (no GLTF/Three.js).

Provide a fallback if speechSynthesis is unavailable (still show avatar and caption).

Files to add (exact names and locations)

frontend/src/components/Avatar.jsx ← NEW

frontend/src/components/Avatar.css ← NEW

frontend/src/components/CaptionBox.jsx ← NEW (optional small component)

frontend/src/components/CaptionBox.css ← NEW

frontend/src/__tests__/Avatar.test.jsx ← NEW unit test (React Testing Library / Jest)

Edit: frontend/src/App.jsx ← MINOR safe edits (wiring only)

Exact code to add — copy/paste
1) frontend/src/components/Avatar.jsx
// frontend/src/components/Avatar.jsx
import React, { useEffect, useState } from "react";
import "./Avatar.css";

/**
 * Lightweight SVG avatar for demo.
 * Props:
 *  - speaking (boolean) -> animate mouth while speaking
 *  - size (number) -> px size (default 280)
 *  - className (string)
 */
export default function Avatar({ speaking = false, size = 280, className = "" }) {
  const [mouthOpen, setMouthOpen] = useState(false);

  // If speaking: toggle mouthOpen periodically to simulate lip movement.
  useEffect(() => {
    let iv = null;
    if (speaking) {
      iv = setInterval(() => setMouthOpen((v) => !v), 140); // 140ms toggles -> feels natural
    } else {
      setMouthOpen(false);
    }
    return () => {
      if (iv) clearInterval(iv);
    };
  }, [speaking]);

  const svgSize = size;
  return (
    <div className={`avatar-root ${className}`} style={{ width: svgSize, height: svgSize }}>
      <svg viewBox="0 0 200 200" className="avatar-svg" aria-hidden="true">
        {/* Head */}
        <defs>
          <linearGradient id="skinGrad" x1="0" x2="1">
            <stop offset="0%" stopColor="#ffd7b3" />
            <stop offset="100%" stopColor="#ffc28a" />
          </linearGradient>
        </defs>
        <circle cx="100" cy="90" r="60" fill="url(#skinGrad)" stroke="#e6a86c" strokeWidth="2" />
        {/* Eyes */}
        <ellipse cx="75" cy="80" rx="8" ry="6" fill="#1b1b1b" />
        <ellipse cx="125" cy="80" rx="8" ry="6" fill="#1b1b1b" />
        {/* Brows (simple) */}
        <path d="M62 68 Q75 62 88 68" stroke="#6b4c3b" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M112 68 Q125 62 138 68" stroke="#6b4c3b" strokeWidth="3" fill="none" strokeLinecap="round" />
        {/* Nose */}
        <path d="M100 85 Q98 96 100 100" stroke="#c98754" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" />
        {/* Mouth: two states visually toggled by class */}
        <g className={`mouth ${mouthOpen ? "open" : "closed"}`}>
          {/* closed mouth */}
          <path className="mouth-closed" d="M85 115 Q100 120 115 115" stroke="#7a3b2a" strokeWidth="3" fill="none" strokeLinecap="round" />
          {/* open mouth (filled) */}
          <ellipse className="mouth-open" cx="100" cy="118" rx="12" ry="8" fill="#6b1f1f" />
        </g>
        {/* Neck + shoulders */}
        <rect x="78" y="140" width="44" height="18" rx="8" fill="#f1cdb4" />
        <rect x="40" y="155" width="120" height="24" rx="12" fill="#5b8bdc" />
      </svg>
      {/* Tiny status indicator */}
      <div className={`avatar-badge ${speaking ? "speaking" : ""}`} aria-hidden="true">
        {speaking ? "Speaking" : "Idle"}
      </div>
    </div>
  );
}

2) frontend/src/components/Avatar.css
/* frontend/src/components/Avatar.css */
.avatar-root {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  user-select: none;
  margin: 8px;
}

/* Size the SVG responsively */
.avatar-svg {
  width: 100%;
  height: auto;
  display: block;
}

/* mouth states: control visibility via classes */
.mouth .mouth-open {
  opacity: 0;
  transform-origin: center;
  transition: opacity 80ms linear, transform 80ms linear;
}
.mouth.open .mouth-open {
  opacity: 1;
  transform: scaleY(1.0);
}
.mouth .mouth-closed {
  opacity: 1;
  transition: opacity 80ms linear;
}
.mouth.open .mouth-closed {
  opacity: 0;
}

/* speaking badge */
.avatar-badge {
  margin-top: 6px;
  padding: 4px 8px;
  font-size: 12px;
  border-radius: 999px;
  background: rgba(255,255,255,0.08);
  color: #fff;
  backdrop-filter: blur(4px);
}
.avatar-badge.speaking {
  background: linear-gradient(90deg,#ff7a7a,#ffb47a);
  color: #220f0f;
}

3) frontend/src/components/CaptionBox.jsx
// frontend/src/components/CaptionBox.jsx
import React from "react";
import "./CaptionBox.css";

export default function CaptionBox({ text = "", lang = "en-IN" }) {
  if (!text) return null;
  return (
    <div className="caption-root" lang={lang}>
      <div className="caption-text">{text}</div>
    </div>
  );
}

4) frontend/src/components/CaptionBox.css
/* frontend/src/components/CaptionBox.css */
.caption-root {
  max-width: 420px;
  margin-top: 12px;
  padding: 10px 14px;
  background: rgba(0,0,0,0.6);
  color: #fff;
  border-radius: 8px;
  font-size: 16px;
  line-height: 1.35;
  text-align: center;
  box-shadow: 0 6px 18px rgba(0,0,0,0.25);
}
.caption-text {
  white-space: pre-wrap;
  word-break: break-word;
}

5) Minor edit to frontend/src/App.jsx (wire in speaking state)

Instruction: open App.jsx and make a small, safe change: import the new components and toggle speaking state when calling speakText. Only modify the area where you call speakText — do not change other logic.

Replace / modify the relevant parts like this (keep your existing UI and wires; just integrate):

// top imports
import React, { useState, useRef } from "react";
import Avatar from "./components/Avatar";
import CaptionBox from "./components/CaptionBox";
import { speakText } from "./tts"; // your existing TTS helper

function App() {
  // existing state...
  const [speaking, setSpeaking] = useState(false);
  const [replyText, setReplyText] = useState("");

  // existing function that handles backend response
  async function handleResponse(json) {
    // ...existing code that sets status, llm_json, etc.
    const reply = json.reply_text || (json.llm_json && json.llm_json.notes) || "Okay";
    setReplyText(reply);

    // speak via existing helper but supply onStart/onEnd to toggle avatar
    speakText(reply, languageRef.current || "en-IN",
      () => {
        // onStart
        setSpeaking(true);
      },
      () => {
        // onEnd
        setSpeaking(false);
      }
    );
  }

  return (
    <div className="app-root" style={{ display: "flex", justifyContent: "center", alignItems: "flex-start", paddingTop: 24 }}>
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
        {/* Avatar centered */}
        <Avatar speaking={speaking} size={300} />
        {/* Caption under avatar */}
        <CaptionBox text={replyText} lang={languageRef.current || "en-IN"} />
      </div>

      {/* Your existing UI: transcript, controls, orders panel etc. */}
      {/* ensure these remain unchanged and still visible */}
      <div style={{ position: "absolute", top: 12, left: 12 }}>
        {/* Existing controls - keep as-is */}
      </div>
    </div>
  );
}

export default App;


If your speakText helper does not support onStart / onEnd, update it (safe change) to accept those callbacks. You already have a tts.js example earlier — use that exact signature:

speakText(text, lang, onStart, onEnd)

6) Unit test — frontend/src/__tests__/Avatar.test.jsx

(Uses React Testing Library + Jest — add to test suite)

// frontend/src/__tests__/Avatar.test.jsx
import React from "react";
import { render, screen } from "@testing-library/react";
import Avatar from "../components/Avatar";

test("renders avatar and badge", () => {
  render(<Avatar speaking={false} />);
  const badge = screen.getByText(/Idle|Speaking/);
  expect(badge).toBeInTheDocument();
});

test("shows speaking badge when speaking=true", () => {
  render(<Avatar speaking={true} />);
  const badge = screen.getByText(/Speaking/);
  expect(badge).toBeInTheDocument();
});

Acceptance tests (manual) — must pass before merge

Start frontend dev server. Open app in Chrome. Confirm existing speech flow still works (no regressions).

Trigger an action that causes the app to speakText(...) with a reply. While TTS is playing, avatar mouth should animate AND badge shows Speaking. After speech ends, mouth stops, badge returns to Idle.

The reply/caption text must appear under avatar in the caption box and be readable (wraps).

UI layout must not hide existing controls — avatar placed centrally and caption directly below it.

npm test passes (Avatar unit tests).

Extra non-blocking suggestions (future polish)

Later replace mouth interval toggling with SSML timepoints from Azure TTS or Gemini phoneme timing for accurate lip sync.

Swap SVG with GLB/Three.js when ready; keep speaking prop to control visemes.

Add a subtle speaking glow or voice waveform behind avatar.

PR checklist (what I expect the assistant to produce)

Branch feature/avatar-ui with commits as per commit messages.

New files: Avatar.jsx, Avatar.css, CaptionBox.jsx, CaptionBox.css, __tests__/Avatar.test.jsx.

Minimal edit to App.jsx wiring speaking state and caption display.

Test added and runnable.

Clear PR description stating "non-disruptive: added new UI components, small wiring only".