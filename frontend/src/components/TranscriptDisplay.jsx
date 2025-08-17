import React, { useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAppStore } from '../utils/store';
import './TranscriptDisplay.css';

const TranscriptDisplay = () => {
  const {
    currentTranscript: transcript,
    lastLLMResult: llmResult,
    isListening,
    isSpeaking,
    currentLanguage: detectedLanguage,
    sessionId
  } = useAppStore();
  
  const scrollContainerRef = useRef(null);
  const [showTranscript, setShowTranscript] = React.useState(false);
  const [transcriptHistory, setTranscriptHistory] = React.useState([]);
  
  // Auto-scroll to bottom when new content is added
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
    }
  }, [transcriptHistory]);
  
  // Update transcript history when new transcript or LLM result comes in
  useEffect(() => {
    if (transcript && transcript.trim()) {
      setTranscriptHistory(prev => {
        const newEntry = {
          id: Date.now(),
          type: 'user',
          text: transcript,
          language: detectedLanguage,
          timestamp: new Date(),
          final: true
        };
        
        // Update last entry if it's the same user input
        const lastEntry = prev[prev.length - 1];
        if (lastEntry && lastEntry.type === 'user' && !lastEntry.final) {
          return [...prev.slice(0, -1), newEntry];
        }
        
        return [...prev, newEntry];
      });
    }
  }, [transcript, detectedLanguage]);
  
  useEffect(() => {
    if (llmResult && (llmResult.response || llmResult.confirmationText)) {
      setTranscriptHistory(prev => [...prev, {
        id: Date.now(),
        type: 'assistant',
        text: llmResult.response || llmResult.confirmationText,
        intent: llmResult.intent,
        language: llmResult.language || detectedLanguage,
        timestamp: new Date(),
        final: true
      }]);
    }
  }, [llmResult, detectedLanguage]);
  
  // Show transcript during interaction
  useEffect(() => {
    if (isListening || isSpeaking || transcript) {
      setShowTranscript(true);
    } else {
      // Hide after a delay
      const timer = setTimeout(() => {
        setShowTranscript(false);
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [isListening, isSpeaking, transcript]);
  
  const formatTimestamp = (timestamp) => {
    return timestamp.toLocaleTimeString('en-US', {
      hour12: false,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };
  
  const getLanguageFlag = (language) => {
    const flags = {
      'en': '🇺🇸',
      'hi': '🇮🇳',
      'te': '🇮🇳',
      'ta': '🇮🇳',
      'default': '🌐'
    };
    return flags[language] || flags.default;
  };
  
  const getIntentIcon = (intent) => {
    const icons = {
      'place_order': '🛒',
      'modify_order': '✏️',
      'cancel_order': '❌',
      'check_status': '📋',
      'get_menu': '📜',
      'greeting': '👋',
      'help': '❓',
      'goodbye': '👋',
      'default': '💬'
    };
    return icons[intent] || icons.default;
  };
  
  const clearHistory = () => {
    setTranscriptHistory([]);
  };
  
  if (!showTranscript && transcriptHistory.length === 0) {
    return null;
  }
  
  return (
    <AnimatePresence>
      {showTranscript && (
        <motion.div
          className="transcript-display"
          initial={{ opacity: 0, y: 50 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 50 }}
          transition={{ duration: 0.3 }}
        >
          <div className="transcript-header">
            <div className="transcript-title">
              <span className="title-icon">💬</span>
              <span className="title-text">Conversation</span>
              {detectedLanguage && (
                <span className="language-indicator">
                  {getLanguageFlag(detectedLanguage)}
                  <span className="language-code">{detectedLanguage.toUpperCase()}</span>
                </span>
              )}
            </div>
            
            <div className="transcript-actions">
              {transcriptHistory.length > 0 && (
                <button 
                  className="clear-button"
                  onClick={clearHistory}
                  title="Clear conversation"
                >
                  🗑️
                </button>
              )}
              <button 
                className="minimize-button"
                onClick={() => setShowTranscript(false)}
                title="Minimize"
              >
                ➖
              </button>
            </div>
          </div>
          
          <div className="transcript-content" ref={scrollContainerRef}>
            {transcriptHistory.length === 0 ? (
              <div className="transcript-empty">
                <div className="empty-icon">🎤</div>
                <p>Start speaking to see the conversation here...</p>
              </div>
            ) : (
              <div className="transcript-messages">
                {transcriptHistory.map((entry) => (
                  <motion.div
                    key={entry.id}
                    className={`transcript-message ${entry.type}`}
                    initial={{ opacity: 0, x: entry.type === 'user' ? 50 : -50 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.3 }}
                  >
                    <div className="message-header">
                      <div className="message-info">
                        <span className="message-type">
                          {entry.type === 'user' ? '👤' : '🤖'}
                          {entry.type === 'user' ? 'You' : 'Assistant'}
                        </span>
                        {entry.intent && (
                          <span className="message-intent">
                            {getIntentIcon(entry.intent)}
                            {entry.intent.replace('_', ' ')}
                          </span>
                        )}
                      </div>
                      <span className="message-timestamp">
                        {formatTimestamp(entry.timestamp)}
                      </span>
                    </div>
                    
                    <div className="message-content">
                      <p>{entry.text}</p>
                      {entry.language && entry.language !== 'en' && (
                        <div className="message-language">
                          {getLanguageFlag(entry.language)}
                          <span>{entry.language.toUpperCase()}</span>
                        </div>
                      )}
                    </div>
                  </motion.div>
                ))}
                
                {/* Current transcript (while user is speaking) */}
                {isListening && transcript && (
                  <motion.div
                    className="transcript-message user current"
                    initial={{ opacity: 0, x: 50 }}
                    animate={{ opacity: 1, x: 0 }}
                  >
                    <div className="message-header">
                      <div className="message-info">
                        <span className="message-type">
                          👤 You
                        </span>
                        <span className="listening-indicator">
                          <span className="pulse-dot"></span>
                          Listening...
                        </span>
                      </div>
                    </div>
                    <div className="message-content">
                      <p>{transcript}<span className="cursor">|</span></p>
                    </div>
                  </motion.div>
                )}
                
                {/* Thinking indicator */}
                {isSpeaking && (
                  <motion.div
                    className="transcript-message assistant thinking"
                    initial={{ opacity: 0, x: -50 }}
                    animate={{ opacity: 1, x: 0 }}
                  >
                    <div className="message-header">
                      <div className="message-info">
                        <span className="message-type">
                          🤖 Assistant
                        </span>
                        <span className="thinking-indicator">
                          <span className="thinking-dots">
                            <span></span>
                            <span></span>
                            <span></span>
                          </span>
                          Speaking...
                        </span>
                      </div>
                    </div>
                  </motion.div>
                )}
              </div>
            )}
          </div>
          
          <div className="transcript-footer">
            <div className="status-info">
              {isListening && (
                <span className="status-badge listening">
                  🎤 Listening
                </span>
              )}
              {isSpeaking && (
                <span className="status-badge speaking">
                  🗣️ Speaking
                </span>
              )}
              <span className="session-info">
                Session: {sessionId.slice(-8)}
              </span>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};

export default TranscriptDisplay;
