# AI Tiffin Avatar - Frontend

A modern React application providing a multilingual AI avatar interface for tiffin ordering using speech recognition, 3D avatars, and real-time communication.

## 🌟 Features

### Core Functionality
- **Multilingual Voice Interface**: Supports English, Hindi, Telugu, and Tamil
- **3D Avatar Integration**: Interactive 3D avatar with lip-sync and animations
- **Real-time Speech Processing**: Continuous speech recognition with voice activity detection
- **Live Transcript Display**: Real-time conversation history with language detection
- **Smart Error Handling**: Comprehensive error boundaries and recovery mechanisms

### Technical Features
- **High-Performance Audio**: Web Audio API with AudioWorklet for real-time processing
- **WebSocket Communication**: Bi-directional real-time communication with backend
- **Responsive Design**: Mobile-first responsive UI with accessibility support
- **Production Ready**: Error boundaries, performance optimizations, and monitoring

## 🛠️ Tech Stack

### Core Framework
- **React 18**: Modern React with hooks and concurrent features
- **Vite**: Fast build tool with hot module replacement
- **Zustand**: Lightweight state management

### 3D & Animation
- **Three.js**: 3D graphics and avatar rendering
- **@react-three/fiber**: React renderer for Three.js
- **@react-three/drei**: Helper components for Three.js
- **Framer Motion**: Smooth animations and transitions

### Audio & Communication
- **Web Audio API**: Real-time audio processing
- **AudioWorklet**: High-performance audio processing
- **WebSocket**: Real-time bidirectional communication
- **Speech API**: Voice activity detection and audio streaming

## 📁 Project Structure

```
frontend/
├── public/
│   ├── models/              # 3D avatar models (GLTF)
│   ├── audio-processor.js   # AudioWorklet processor
│   └── index.html          # Main HTML file
├── src/
│   ├── components/         # React components
│   │   ├── StartOverlay.jsx    # Initial startup screen
│   │   ├── AvatarScene.jsx     # 3D avatar and scene
│   │   ├── TranscriptDisplay.jsx # Live conversation display
│   │   └── ErrorBoundary.jsx   # Error handling
│   ├── services/           # Core services
│   │   ├── websocket.js        # WebSocket communication
│   │   └── audio.js            # Audio capture and processing
│   ├── utils/              # Utilities
│   │   ├── store.js            # Global state management
│   │   └── constants.js        # Application constants
│   ├── App.jsx            # Main app component
│   ├── App.css            # Global styles
│   └── main.jsx           # App entry point
├── package.json
├── vite.config.js
└── README.md
```

## 🚀 Quick Start

### Prerequisites
- Node.js 18+ and npm
- Modern browser with WebRTC and Web Audio API support
- Microphone access for voice input

### Installation

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Start development server**:
   ```bash
   npm run dev
   ```

3. **Open browser**:
   Navigate to `http://localhost:5173`

### Environment Configuration

Create `.env.local` in the root directory:

```env
# Backend WebSocket URL
VITE_WEBSOCKET_URL=ws://localhost:3000

# Development settings
VITE_DEBUG_MODE=true
VITE_LOG_LEVEL=debug
```

## 📱 Usage

### Getting Started
1. **Allow Permissions**: Grant microphone access when prompted
2. **Tap to Start**: Click the start button to initialize the avatar
3. **Start Speaking**: The avatar will listen and respond in your language
4. **View Conversation**: Live transcript appears in the top-right corner

### Supported Languages
- **English** (en): Primary language
- **Hindi** (hi): हिंदी भाषा समर्थन
- **Telugu** (te): తెలుగు భాష మద్దతు
- **Tamil** (ta): தமிழ் மொழி ஆதரவு

### Voice Commands
- **"I want to order tiffin"**: Place a new order
- **"Show me the menu"**: Display available items
- **"Cancel my order"**: Cancel existing order
- **"Check order status"**: Get order updates

## 🎨 Components

### StartOverlay
Initial loading screen with language selection and permission requests.

**Features**:
- Animated introduction
- Language showcase
- Microphone permission handling
- Connection status

### AvatarScene
3D avatar rendering with Three.js integration.

**Features**:
- GLTF model loading with fallback
- Lip-sync animation with TTS timepoints
- Visual state indicators (listening/speaking)
- Responsive camera controls

### TranscriptDisplay
Live conversation display with language detection.

**Features**:
- Real-time transcript updates
- Language identification
- Intent recognition display
- Conversation history

### ErrorBoundary
Comprehensive error handling and recovery.

**Features**:
- React error boundaries
- Detailed error reporting
- User-friendly error messages
- Recovery mechanisms

## 🔧 Services

### WebSocket Service
Handles real-time communication with the backend.

**Capabilities**:
- Auto-reconnection with exponential backoff
- Binary audio frame transmission
- Message queuing during disconnection
- Event-based architecture

### Audio Service
Manages audio capture, processing, and playback.

**Capabilities**:
- Voice activity detection (VAD)
- Continuous audio streaming
- AudioWorklet processing
- Cross-browser compatibility

## 🎯 State Management

Using Zustand for lightweight, efficient state management:

### Global State
- **Connection Status**: WebSocket and audio state
- **Audio State**: Recording, speaking, listening status
- **Conversation**: Transcript and LLM responses
- **Error Handling**: Global error state
- **Language**: Detected and selected languages

### State Actions
- **initialize()**: Setup application state
- **setConnectionStatus()**: Update connection state
- **updateTranscript()**: Add conversation entries
- **setError()**: Handle error states

## 📦 Build & Deployment

### Development Build
```bash
npm run dev
```

### Production Build
```bash
npm run build
```

### Preview Production
```bash
npm run preview
```

### Linting
```bash
npm run lint
npm run lint:fix
```

## 🔍 Performance Optimizations

### Audio Processing
- **AudioWorklet**: High-performance audio processing
- **Voice Activity Detection**: Reduce unnecessary processing
- **Buffer Management**: Efficient memory usage

### Rendering
- **Component Memoization**: Prevent unnecessary re-renders
- **Three.js Optimization**: Efficient 3D rendering
- **Lazy Loading**: Components and assets loaded on demand

### Network
- **WebSocket Pooling**: Efficient connection management
- **Binary Streaming**: Compressed audio transmission
- **Reconnection Logic**: Reliable connectivity

## 🛡️ Error Handling

### Error Boundaries
- **Component Errors**: React error boundaries
- **Service Errors**: Network and API failures
- **Audio Errors**: Microphone and playback issues
- **WebSocket Errors**: Connection failures

### Recovery Mechanisms
- **Auto-retry**: Automatic reconnection attempts
- **Graceful Degradation**: Fallback to basic features
- **User Feedback**: Clear error messages and actions

## 📱 Browser Support

### Minimum Requirements
- **Chrome 88+** (Recommended)
- **Firefox 90+**
- **Safari 14+**
- **Edge 88+**

### Required APIs
- **Web Audio API**: Audio processing
- **WebSocket**: Real-time communication
- **MediaDevices**: Microphone access
- **AudioWorklet**: High-performance audio (optional)

## 🔧 Troubleshooting

### Common Issues

**Microphone not working**:
- Check browser permissions
- Verify HTTPS connection (required for getUserMedia)
- Test microphone in other applications

**Avatar not loading**:
- Check console for WebGL errors
- Verify GPU acceleration is enabled
- Ensure browser supports WebGL 2.0

**Connection failures**:
- Verify backend is running
- Check WebSocket URL configuration
- Ensure network connectivity

## 📚 Development

### Adding New Languages
1. Update language constants in `utils/constants.js`
2. Add language support in `services/websocket.js`
3. Update UI components with new language flags
4. Test with backend language detection

### Customizing Avatar
1. Replace model files in `public/models/`
2. Update model loading in `AvatarScene.jsx`
3. Configure animation mappings
4. Test lip-sync integration

### Adding Features
1. Create component in `components/`
2. Add styles in component CSS file
3. Integrate with global state
4. Update service layers as needed

## 🤝 Contributing

1. **Fork the repository**
2. **Create feature branch**: `git checkout -b feature/amazing-feature`
3. **Commit changes**: `git commit -m 'Add amazing feature'`
4. **Push to branch**: `git push origin feature/amazing-feature`
5. **Open Pull Request**

## 📄 License

This project is licensed under the MIT License. See `LICENSE` file for details.

## 🙏 Acknowledgments

- **Three.js Community**: 3D graphics framework
- **React Team**: React framework and ecosystem
- **Web Audio API**: Browser audio processing
- **Zustand**: State management solution
- **Framer Motion**: Animation library
