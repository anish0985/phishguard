"use client";

import React, { useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import * as THREE from "three";

import {
  CyberShieldCanvas,
  createShieldShape,
  useIsDarkTheme,
} from "@/components/three/CyberShieldCanvas";

interface ThreatParticle {
  angle: number;
  elevation: number;
  radius: number;
  speed: number;
  isEnvelope: boolean;
  deflecting: number;
  spin: number;
}

function ShieldAndThreats({ isDark }: { isDark: boolean }) {
  const shieldGroupRef = useRef<THREE.Group>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const particlesRef = useRef<THREE.Group>(null);
  const { size } = useThree();
  const isCompact = size.width < 520;
  const particleCount = isCompact ? 8 : 20;

  const shieldGeo = useMemo(() => {
    const shape = createShieldShape(1.05);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelSegments: isCompact ? 2 : 4,
      steps: 1,
      bevelSize: 0.08,
      bevelThickness: 0.08,
    });
    geo.center();
    return geo;
  }, [isCompact]);

  const wireframeGeo = useMemo(() => new THREE.EdgesGeometry(shieldGeo, 18), [shieldGeo]);

  const particles = useMemo<ThreatParticle[]>(() => {
    return Array.from({ length: particleCount }, (_, i) => ({
      angle: (i / particleCount) * Math.PI * 2,
      elevation: ((i % 5) - 2) * 0.42,
      radius: 2.3 + (i % 4) * 0.65,
      speed: 0.55 + (i % 3) * 0.18,
      isEnvelope: i % 2 === 0,
      deflecting: 0,
      spin: (i % 2 === 0 ? 1 : -1) * 1.4,
    }));
  }, [particleCount]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;

    if (shieldGroupRef.current) {
      const targetY = state.pointer.x * 0.42 + Math.sin(t * 0.5) * 0.16;
      const targetX = -state.pointer.y * 0.26;
      shieldGroupRef.current.rotation.y = THREE.MathUtils.lerp(
        shieldGroupRef.current.rotation.y,
        targetY,
        0.06,
      );
      shieldGroupRef.current.rotation.x = THREE.MathUtils.lerp(
        shieldGroupRef.current.rotation.x,
        targetX,
        0.06,
      );
    }

    if (ringRef.current) {
      ringRef.current.rotation.z = t * 0.28;
    }

    if (particlesRef.current) {
      particlesRef.current.children.forEach((child, idx) => {
        const p = particles[idx];
        if (!p) return;

        if (p.deflecting > 0) {
          p.deflecting -= dt * 1.8;
          p.radius += dt * 3.4;
          const s = Math.max(0.01, p.deflecting);
          child.scale.setScalar(s);
          if (p.deflecting <= 0) {
            p.radius = 3.6 + (idx % 3) * 0.45;
            p.angle = (idx / particleCount) * Math.PI * 2 + t * 0.25;
            child.scale.setScalar(1);
          }
        } else {
          p.radius -= dt * p.speed;
          p.angle += dt * 0.22;
          if (p.radius <= 1.55) {
            p.deflecting = 1;
          }
        }

        child.position.set(
          Math.cos(p.angle) * p.radius,
          p.elevation + Math.sin(t * 1.5 + idx) * 0.12,
          Math.sin(p.angle) * p.radius * 0.65,
        );
        child.rotation.x += dt * p.spin;
        child.rotation.y += dt * p.spin * 0.8;
      });
    }
  });

  const primaryColor = isDark ? "#3b82f6" : "#2563eb";
  const accentColor = isDark ? "#38bdf8" : "#0284c7";
  const threatColor = isDark ? "#ef4444" : "#dc2626";

  return (
    <>
      <ambientLight intensity={isDark ? 0.65 : 1.1} />
      <directionalLight position={[4, 5, 6]} intensity={isDark ? 1.8 : 1.5} color="#ffffff" />
      <pointLight position={[-3, -2, 3]} intensity={1.4} color={accentColor} />

      <Float speed={1.5} rotationIntensity={0.08} floatIntensity={0.28}>
        <group ref={shieldGroupRef}>
          <mesh geometry={shieldGeo}>
            <meshPhysicalMaterial
              color={primaryColor}
              transmission={0.62}
              opacity={0.86}
              transparent
              roughness={0.14}
              metalness={0.12}
              ior={1.45}
              thickness={0.7}
              emissive={primaryColor}
              emissiveIntensity={isDark ? 0.25 : 0.12}
            />
          </mesh>
          <lineSegments geometry={wireframeGeo}>
            <lineBasicMaterial color={accentColor} transparent opacity={0.75} />
          </lineSegments>
          <mesh ref={ringRef} rotation={[Math.PI / 2.4, 0.2, 0]}>
            <torusGeometry args={[1.65, 0.016, 12, isCompact ? 48 : 84]} />
            <meshBasicMaterial color={accentColor} transparent opacity={0.45} />
          </mesh>
        </group>
      </Float>

      <group ref={particlesRef}>
        {particles.map((p, idx) => (
          <mesh key={idx}>
            {p.isEnvelope ? (
              <boxGeometry args={[0.16, 0.11, 0.03]} />
            ) : (
              <boxGeometry args={[0.11, 0.11, 0.11]} />
            )}
            <meshStandardMaterial
              color={threatColor}
              emissive={threatColor}
              emissiveIntensity={0.8}
              roughness={0.3}
            />
          </mesh>
        ))}
      </group>
    </>
  );
}

export function HeroShieldScene({ className }: { className?: string }) {
  const isDark = useIsDarkTheme();
  return (
    <CyberShieldCanvas
      className={className}
      fallbackState="idle"
      fallbackSize="lg"
      cameraPosition={[0, 0, 5.4]}
    >
      <ShieldAndThreats isDark={isDark} />
    </CyberShieldCanvas>
  );
}
