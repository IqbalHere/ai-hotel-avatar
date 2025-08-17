import React from 'react';
import { motion } from 'framer-motion';
import { useAppStore } from '../utils/store';
// Azure browser STT/WebSocket startup removed as per prompt; Web Speech used instead
import './StartOverlay.css';

const StartOverlay = () => {
  const { initialize, setError, setConnectionStatus } = useAppStore();
  const [isInitializing, setIsInitializing] = React.useState(false);

  const handleStart = async () => {
    try {
      initialize();
      setConnectionStatus(true);
    } catch (e) {
      setError(e.message);
    } finally {
      setIsInitializing(false);
    }
  };

  const setupEventListeners = () => {};

  return (
    <motion.div 
      className="start-overlay"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
    >
      <div className="start-content">
        <motion.div
          className="start-logo"
          initial={{ scale: 0.8, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.2, duration: 0.6 }}
        >
          <div className="avatar-icon">🤖</div>
          <h1>AI Tiffin Avatar</h1>
          <p>Your multilingual voice assistant for tiffin orders</p>
        </motion.div>

        <motion.div
          className="language-info"
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.4, duration: 0.6 }}
        >
          <div className="supported-languages">
            <span className="lang-tag">English</span>
            <span className="lang-tag">हिंदी</span>
            <span className="lang-tag">తెలుగు</span>
            <span className="lang-tag">தமிழ்</span>
          </div>
        </motion.div>

        <motion.button
          className={`start-button ${isInitializing ? 'initializing' : ''}`}
          onClick={handleStart}
          disabled={isInitializing}
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.6, duration: 0.6 }}
          whileHover={{ scale: isInitializing ? 1 : 1.05 }}
          whileTap={{ scale: isInitializing ? 1 : 0.95 }}
        >
          {isInitializing ? (
            <>
              <div className="loading-spinner"></div>
              Initializing...
            </>
          ) : (
            <>
              <span className="tap-icon">👆</span>
              Tap to Start
            </>
          )}
        </motion.button>

        <motion.div
          className="start-instructions"
          initial={{ y: 20, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          transition={{ delay: 0.8, duration: 0.6 }}
        >
          <p>After tapping, I'll listen to your voice and help you place tiffin orders in your preferred language.</p>
          <div className="permissions-note">
            <small>📢 Microphone permission required</small>
          </div>
        </motion.div>
      </div>

      <div className="start-background">
        <div className="floating-element element-1">🍛</div>
        <div className="floating-element element-2">🥘</div>
        <div className="floating-element element-3">🍲</div>
        <div className="floating-element element-4">🥣</div>
      </div>
    </motion.div>
  );
};

export default StartOverlay;
