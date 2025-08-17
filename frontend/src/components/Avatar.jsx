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
