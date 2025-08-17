// frontend/src/components/ReadyPlayerMeAvatar.jsx
import React, { Suspense, useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { useGLTF } from "@react-three/drei";

function RPMModel({ url, speaking }) {
  const group = useRef();
  const { scene } = useGLTF(url, true);

  // Light head bob when speaking
  useFrame(({ clock }) => {
    if (!group.current) return;
    if (speaking) {
      const t = clock.getElapsedTime();
      group.current.rotation.y = Math.sin(t * 1.8) * 0.08;
      group.current.position.y = -1 + Math.sin(t * 3.2) * 0.02;
    } else {
      group.current.rotation.y *= 0.9;
    }
  });

  const cloned = useMemo(() => scene.clone(true), [scene]);

  return (
    <group ref={group} position={[0, -1, 0]}>
      <primitive object={cloned} />
    </group>
  );
}

export default function ReadyPlayerMeAvatar({ url, speaking = false, size = 320, className = "" }) {
  if (!url) {
    return null;
  }
  return (
    <div className={className} style={{ width: size, height: size }}>
      <Canvas
        camera={{ position: [0, 0.2, 2.4], fov: 35 }}
        gl={{ antialias: true, alpha: true }}
        style={{ width: "100%", height: "100%" }}
      >
        <ambientLight intensity={0.8} />
        <directionalLight position={[2, 3, 4]} intensity={0.9} />
        <directionalLight position={[-3, -2, -4]} intensity={0.25} />
        <Suspense fallback={null}>
          <RPMModel url={url} speaking={speaking} />
        </Suspense>
      </Canvas>
      <div style={{ textAlign: "center", fontSize: 12, marginTop: 6, color: "#fff" }}>
        {speaking ? "Speaking" : "Idle"}
      </div>
    </div>
  );
}

// Optionally preload a URL if you know it ahead of time
// useGLTF.preload('https://models.readyplayer.me/xxxxx.glb');
