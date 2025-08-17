// frontend/src/components/ThreeAvatar.jsx
import React, { useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";

/**
 * Three.js-based avatar using react-three/fiber.
 * Props:
 *  - speaking (boolean): animate mouth while speaking
 *  - size (number): canvas size in px (default 300)
 *  - className (string)
 */
function Head({ speaking }) {
  const mouthRef = useRef();
  useFrame(({ clock }) => {
    if (!mouthRef.current) return;
    if (speaking) {
      const t = clock.getElapsedTime();
      const open = 0.15 + 0.12 * (0.5 + 0.5 * Math.sin(t * 14)); // fast-ish chatter
      mouthRef.current.scale.y = Math.max(0.05, open);
    } else {
      mouthRef.current.scale.y = 0.05;
    }
  });

  return (
    <group>
      {/* Head */}
      <mesh position={[0, 0.3, 0]} castShadow receiveShadow>
        <sphereGeometry args={[0.85, 32, 32]} />
        <meshStandardMaterial color="#ffd2a1" />
      </mesh>
      {/* Eyes */}
      <mesh position={[-0.28, 0.45, 0.75]}>
        <sphereGeometry args={[0.06, 16, 16]} />
        <meshStandardMaterial color="#1b1b1b" />
      </mesh>
      <mesh position={[0.28, 0.45, 0.75]}>
        <sphereGeometry args={[0.06, 16, 16]} />
        <meshStandardMaterial color="#1b1b1b" />
      </mesh>
      {/* Nose (tiny cone) */}
      <mesh position={[0, 0.25, 0.8]} rotation={[Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.06, 0.12, 16]} />
        <meshStandardMaterial color="#e0a072" />
      </mesh>
      {/* Mouth (capsule-like box) */}
      <mesh ref={mouthRef} position={[0, 0.05, 0.85]}>
        <boxGeometry args={[0.28, 0.12, 0.08]} />
        <meshStandardMaterial color="#7a2a2a" />
      </mesh>
      {/* Neck + shoulders */}
      <mesh position={[0, -0.7, 0]}>
        <cylinderGeometry args={[0.18, 0.18, 0.24, 16]} />
        <meshStandardMaterial color="#f1cdb4" />
      </mesh>
      <mesh position={[0, -1.0, 0]}>
        <boxGeometry args={[2.2, 0.4, 0.6]} />
        <meshStandardMaterial color="#5b8bdc" />
      </mesh>
    </group>
  );
}

export default function ThreeAvatar({ speaking = false, size = 300, className = "" }) {
  return (
    <div className={className} style={{ width: size, height: size }}>
      <Canvas
        camera={{ position: [0, 0.25, 3.2], fov: 35 }}
        gl={{ antialias: true, alpha: true }}
        shadows
        style={{ width: "100%", height: "100%" }}
      >
        <ambientLight intensity={0.7} />
        <directionalLight position={[2, 3, 4]} intensity={0.8} castShadow />
        <directionalLight position={[-3, -2, -4]} intensity={0.2} />
        <group position={[0, 0, 0]}>
          <Head speaking={speaking} />
        </group>
      </Canvas>
      <div style={{ textAlign: "center", fontSize: 12, marginTop: 6, color: "#fff" }}>
        {speaking ? "Speaking" : "Idle"}
      </div>
    </div>
  );
}
