import React, { Suspense, useRef, useEffect } from 'react';
import { Canvas, useFrame, useLoader } from '@react-three/fiber';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader';
import { OrbitControls, Environment, PerspectiveCamera } from '@react-three/drei';
import * as THREE from 'three';
import { useAppStore } from '../utils/store';
import './AvatarScene.css';

// Avatar component that handles the 3D model
const Avatar = ({ isListening, isSpeaking, lipSyncData }) => {
  const meshRef = useRef();
  const mixerRef = useRef();
  const actionsRef = useRef({});
  const clockRef = useRef(new THREE.Clock());
  
  // Load the avatar model (using a placeholder URL for now)
  const gltf = useLoader(GLTFLoader, '/models/avatar.glb');
  
  useEffect(() => {
    if (gltf.animations && gltf.animations.length > 0) {
      mixerRef.current = new THREE.AnimationMixer(gltf.scene);
      
      // Create action refs for different animations
      gltf.animations.forEach((clip) => {
        const action = mixerRef.current.clipAction(clip);
        actionsRef.current[clip.name] = action;
      });
      
      // Start idle animation
      if (actionsRef.current.idle) {
        actionsRef.current.idle.play();
      }
    }
    
    return () => {
      if (mixerRef.current) {
        mixerRef.current.stopAllAction();
      }
    };
  }, [gltf]);
  
  // Handle lip sync animation
  useEffect(() => {
    if (isSpeaking && lipSyncData) {
      // Apply lip sync data to morph targets or bone animations
      // This would be customized based on the avatar model structure
      animateLipSync(lipSyncData);
    }
  }, [isSpeaking, lipSyncData]);
  
  // Handle listening/speaking states
  useEffect(() => {
    if (!actionsRef.current) return;
    
    // Stop all animations first
    Object.values(actionsRef.current).forEach(action => {
      action.stop();
    });
    
    if (isSpeaking) {
      // Play speaking animation
      if (actionsRef.current.speaking) {
        actionsRef.current.speaking.reset().play();
      } else if (actionsRef.current.talking) {
        actionsRef.current.talking.reset().play();
      }
    } else if (isListening) {
      // Play listening animation
      if (actionsRef.current.listening) {
        actionsRef.current.listening.reset().play();
      } else if (actionsRef.current.alert) {
        actionsRef.current.alert.reset().play();
      }
    } else {
      // Play idle animation
      if (actionsRef.current.idle) {
        actionsRef.current.idle.reset().play();
      }
    }
  }, [isListening, isSpeaking]);
  
  const animateLipSync = (timepoints) => {
    if (!meshRef.current || !timepoints) return;
    
    // Find morph targets for lip sync
    const mesh = meshRef.current;
    if (mesh.morphTargetInfluences) {
      // Map Azure timepoints to morph targets
      // This is a simplified example - would need specific mapping for the avatar
      timepoints.forEach((point, index) => {
        setTimeout(() => {
          const intensity = point.value || 0.5;
          // Apply to mouth open morph target (index would depend on model)
          if (mesh.morphTargetInfluences[0] !== undefined) {
            mesh.morphTargetInfluences[0] = intensity;
          }
        }, point.offset);
      });
    }
  };
  
  useFrame((state, delta) => {
    if (mixerRef.current) {
      mixerRef.current.update(delta);
    }
    
    // Add subtle breathing animation
    if (meshRef.current && !isSpeaking) {
      const time = state.clock.getElapsedTime();
      const breathScale = 1 + Math.sin(time * 2) * 0.02;
      meshRef.current.scale.y = breathScale;
    }
    
    // Add gentle floating effect when listening
    if (meshRef.current && isListening) {
      const time = state.clock.getElapsedTime();
      meshRef.current.position.y = Math.sin(time * 1.5) * 0.05;
    }
  });
  
  return (
    <group ref={meshRef}>
      <primitive 
        object={gltf.scene} 
        scale={[1.5, 1.5, 1.5]}
        position={[0, -1, 0]}
      />
    </group>
  );
};

// Fallback avatar using simple geometry
const FallbackAvatar = ({ isListening, isSpeaking }) => {
  const meshRef = useRef();
  
  useFrame((state) => {
    if (!meshRef.current) return;
    
    const time = state.clock.getElapsedTime();
    
    // Breathing animation
    const breathScale = 1 + Math.sin(time * 2) * 0.05;
    meshRef.current.scale.set(breathScale, breathScale, breathScale);
    
    // Rotation when listening
    if (isListening) {
      meshRef.current.rotation.y = Math.sin(time * 0.5) * 0.1;
    }
    
    // Bounce when speaking
    if (isSpeaking) {
      meshRef.current.position.y = Math.sin(time * 8) * 0.1;
    }
  });
  
  return (
    <group ref={meshRef}>
      {/* Head */}
      <mesh position={[0, 0.5, 0]}>
        <sphereGeometry args={[0.3, 32, 32]} />
        <meshStandardMaterial 
          color={isSpeaking ? '#ff6b6b' : isListening ? '#4ecdc4' : '#95a5a6'} 
        />
      </mesh>
      
      {/* Eyes */}
      <mesh position={[-0.1, 0.6, 0.25]}>
        <sphereGeometry args={[0.03, 16, 16]} />
        <meshStandardMaterial color="#2c3e50" />
      </mesh>
      <mesh position={[0.1, 0.6, 0.25]}>
        <sphereGeometry args={[0.03, 16, 16]} />
        <meshStandardMaterial color="#2c3e50" />
      </mesh>
      
      {/* Mouth */}
      <mesh position={[0, 0.45, 0.25]} scale={[1, isSpeaking ? 1.5 : 1, 1]}>
        <sphereGeometry args={[0.05, 16, 16]} />
        <meshStandardMaterial color="#e74c3c" />
      </mesh>
      
      {/* Body */}
      <mesh position={[0, -0.2, 0]}>
        <cylinderGeometry args={[0.2, 0.25, 0.6, 8]} />
        <meshStandardMaterial color="#3498db" />
      </mesh>
      
      {/* Arms */}
      <mesh position={[-0.4, -0.1, 0]} rotation={[0, 0, Math.PI / 6]}>
        <cylinderGeometry args={[0.05, 0.05, 0.4, 8]} />
        <meshStandardMaterial color="#f39c12" />
      </mesh>
      <mesh position={[0.4, -0.1, 0]} rotation={[0, 0, -Math.PI / 6]}>
        <cylinderGeometry args={[0.05, 0.05, 0.4, 8]} />
        <meshStandardMaterial color="#f39c12" />
      </mesh>
    </group>
  );
};

// Status indicator component
const StatusIndicator = ({ isListening, isSpeaking }) => {
  const ringRef = useRef();
  
  useFrame((state) => {
    if (!ringRef.current) return;
    
    const time = state.clock.getElapsedTime();
    
    if (isListening) {
      // Pulsing ring for listening
      const scale = 1 + Math.sin(time * 4) * 0.1;
      ringRef.current.scale.set(scale, scale, scale);
      ringRef.current.rotation.z = time * 0.5;
    } else if (isSpeaking) {
      // Fast rotation for speaking
      ringRef.current.rotation.z = time * 2;
      ringRef.current.scale.set(1.2, 1.2, 1.2);
    } else {
      // Idle state
      ringRef.current.rotation.z = time * 0.2;
      ringRef.current.scale.set(1, 1, 1);
    }
  });
  
  if (!isListening && !isSpeaking) return null;
  
  return (
    <group ref={ringRef} position={[0, -1.2, 0]}>
      <mesh>
        <ringGeometry args={[0.8, 1, 32]} />
        <meshBasicMaterial 
          color={isSpeaking ? '#ff6b6b' : '#4ecdc4'} 
          transparent 
          opacity={0.6}
        />
      </mesh>
    </group>
  );
};

// Loading component
const LoadingAvatar = () => {
  const meshRef = useRef();
  
  useFrame((state) => {
    if (meshRef.current) {
      meshRef.current.rotation.y = state.clock.getElapsedTime();
    }
  });
  
  return (
    <group ref={meshRef}>
      <mesh>
        <boxGeometry args={[0.5, 0.5, 0.5]} />
        <meshStandardMaterial color="#3498db" wireframe />
      </mesh>
    </group>
  );
};

const AvatarScene = () => {
  const { isListening, isSpeaking, lipSyncData, error } = useAppStore();
  const [hasAvatarModel, setHasAvatarModel] = React.useState(false);
  
  // Check if avatar model exists
  useEffect(() => {
    // Try to load the avatar model to see if it exists
    const loader = new GLTFLoader();
    loader.load(
      '/models/avatar.glb',
      () => setHasAvatarModel(true),
      undefined,
      () => setHasAvatarModel(false)
    );
  }, []);
  
  if (error) {
    return (
      <div className="avatar-scene error">
        <div className="error-message">
          <span className="error-icon">⚠️</span>
          <p>Avatar Error: {error}</p>
        </div>
      </div>
    );
  }
  
  return (
    <div className="avatar-scene">
      <Canvas
        camera={{ position: [0, 0, 3], fov: 50 }}
        gl={{ antialias: true, alpha: true }}
      >
        <PerspectiveCamera makeDefault position={[0, 0, 3]} />
        
        {/* Lighting */}
        <ambientLight intensity={0.4} />
        <directionalLight 
          position={[10, 10, 5]} 
          intensity={1}
          castShadow
          shadow-mapSize-width={2048}
          shadow-mapSize-height={2048}
        />
        <pointLight position={[-10, -10, -10]} intensity={0.2} />
        
        {/* Environment */}
        <Environment preset="studio" />
        
        {/* Avatar */}
        <Suspense fallback={<LoadingAvatar />}>
          {hasAvatarModel ? (
            <Avatar 
              isListening={isListening}
              isSpeaking={isSpeaking}
              lipSyncData={lipSyncData}
            />
          ) : (
            <FallbackAvatar 
              isListening={isListening}
              isSpeaking={isSpeaking}
            />
          )}
        </Suspense>
        
        {/* Status Indicator */}
        <StatusIndicator 
          isListening={isListening}
          isSpeaking={isSpeaking}
        />
        
        {/* Controls for development */}
        {process.env.NODE_ENV === 'development' && (
          <OrbitControls 
            enablePan={false}
            enableZoom={false}
            enableRotate={true}
            maxPolarAngle={Math.PI / 2}
            minPolarAngle={Math.PI / 3}
          />
        )}
      </Canvas>
      
      {/* Status overlay */}
      <div className="avatar-status">
        {isListening && (
          <div className="status-indicator listening">
            <span className="status-icon">🎤</span>
            <span className="status-text">Listening...</span>
          </div>
        )}
        {isSpeaking && (
          <div className="status-indicator speaking">
            <span className="status-icon">🗣️</span>
            <span className="status-text">Speaking...</span>
          </div>
        )}
      </div>
    </div>
  );
};

export default AvatarScene;
