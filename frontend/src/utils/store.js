import { create } from 'zustand';
import { v4 as uuidv4 } from 'uuid';

const useAppStore = create((set, get) => ({
  // Connection state
  isInitialized: false,
  isConnected: false,
  sessionId: null,
  
  // Audio state
  isListening: false,
  isSpeaking: false,
  currentAudio: null,
  
  // Transcript state
  currentTranscript: '',
  isTranscriptFinal: false,
  
  // LLM state
  lastLLMResult: null,
  
  // Avatar state
  avatarState: 'idle', // idle, listening, speaking, thinking
  lipSyncData: null,
  
  // Error state
  error: null,
  
  // UI state
  showTranscript: true,
  currentLanguage: 'en',
  supportedLanguages: ['en', 'hi', 'te', 'ta'],
  
  // Actions
  initialize: () => {
    const sessionId = uuidv4();
    set({
      isInitialized: true,
      sessionId,
      error: null
    });
  },
  
  setConnectionStatus: (isConnected) => {
    set({ isConnected, error: isConnected ? null : get().error });
  },
  
  setListeningStatus: (isListening) => {
    set({ 
      isListening,
      avatarState: isListening ? 'listening' : 'idle'
    });
  },
  
  setSpeakingStatus: (isSpeaking) => {
    set({ 
      isSpeaking,
      avatarState: isSpeaking ? 'speaking' : 'idle'
    });
  },
  
  setCurrentAudio: (audio) => {
    set({ currentAudio: audio });
  },
  
  updateTranscript: (transcript, isFinal = false) => {
    set({
      currentTranscript: transcript,
      isTranscriptFinal: isFinal,
      avatarState: isFinal ? 'thinking' : get().avatarState
    });
  },
  
  clearTranscript: () => {
    set({
      currentTranscript: '',
      isTranscriptFinal: false
    });
  },
  
  setLLMResult: (result) => {
    set({ lastLLMResult: result });
  },
  
  setAvatarState: (state) => {
    set({ avatarState: state });
  },
  
  setLipSyncData: (data) => {
    set({ lipSyncData: data });
  },
  
  setError: (error) => {
    set({ 
      error,
      isListening: false,
      isSpeaking: false,
      avatarState: 'idle'
    });
  },
  
  clearError: () => {
    set({ error: null });
  },
  
  setLanguage: (language) => {
    if (get().supportedLanguages.includes(language)) {
      set({ currentLanguage: language });
    }
  },
  
  toggleTranscriptVisibility: () => {
    set({ showTranscript: !get().showTranscript });
  },
  
  reset: () => {
    set({
      isInitialized: false,
      isConnected: false,
      sessionId: null,
      isListening: false,
      isSpeaking: false,
      currentAudio: null,
      currentTranscript: '',
      isTranscriptFinal: false,
      lastLLMResult: null,
      avatarState: 'idle',
      lipSyncData: null,
      error: null
    });
  }
}));

export { useAppStore };
