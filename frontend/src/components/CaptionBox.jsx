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
