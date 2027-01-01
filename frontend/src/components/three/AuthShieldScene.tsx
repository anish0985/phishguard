"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";

import {
  CyberShieldCanvas,
  createShieldShape,
  useIsDarkTheme,
} from "@/components/three/CyberShieldCanvas";

function MiniRotatingShield({ isDark }: { isDark: boolean }) {
  const ref = useRef<THREE.Group>(null);
  const geo = useMemo(() => {
    const shape = createShieldShape(0.85);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 0.2,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.06,
      bevelThickness: 0.06,
    });
    g.center();
    return g;
  }, []);
  const edges = useMemo(() => new THREE.EdgesGeometry(geo, 20), [geo]);

  useFrame((_, delta) => {
    if (ref.current) {
      ref.current.rotation.y += Math.min(delta, 0.05) * 0.85;
    }
  });

  const color = isDark ? "#60a5fa" : "#2563eb";

  return (
    <>
      <ambientLight intensity={1.0} />
      <directionalLight position={[3, 4, 5]} intensity={1.5} />
      <group ref={ref}>
        <mesh geometry={geo}>
          <meshPhysicalMaterial
            color={color}
            transparent
            opacity={0.78}
            roughness={0.18}
            metalness={0.15}
            emissive={color}
            emissiveIntensity={0.22}
          />
        </mesh>
        <lineSegments geometry={edges}>
          <lineBasicMaterial color="#93c5fd" transparent opacity={0.85} />
        </lineSegments>
      </group>
    </>
  );
}

export function AuthShieldScene({ className }: { className?: string }) {
  const isDark = useIsDarkTheme();
  return (
    <CyberShieldCanvas
      className={className}
      fallbackState="idle"
      fallbackSize="sm"
      cameraPosition={[0, 0, 3.8]}
    >
      <MiniRotatingShield isDark={isDark} />
    </CyberShieldCanvas>
  );
}
