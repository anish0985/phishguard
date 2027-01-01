"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

import {
  CyberShieldCanvas,
  createShieldShape,
  useIsDarkTheme,
} from "@/components/three/CyberShieldCanvas";
import type { ShieldVisualState } from "@/components/three/CyberShield2DFallback";

interface ScannerShieldProps {
  state: ShieldVisualState;
  score: number;
  isDark: boolean;
}

function ScannerShieldMesh({ state, score, isDark }: ScannerShieldProps) {
  const groupRef = useRef<THREE.Group>(null);
  const beamRef = useRef<THREE.Mesh>(null);
  const ringRef = useRef<THREE.Mesh>(null);
  const materialRef = useRef<THREE.MeshPhysicalMaterial>(null);
  const shakeTimerRef = useRef(0);
  const { camera } = useThree();

  useEffect(() => {
    if (state === "phishing") {
      shakeTimerRef.current = 0.55;
    }
  }, [state]);

  const geo = useMemo(() => {
    const shape = createShieldShape(0.95);
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelSegments: 3,
      bevelSize: 0.07,
      bevelThickness: 0.07,
    });
    g.center();
    return g;
  }, []);

  const edges = useMemo(() => new THREE.EdgesGeometry(geo, 18), [geo]);

  // Procedural fracture lines for cracked-glass phishing state
  const crackGeo = useMemo(() => {
    const pts = [
      new THREE.Vector3(0, 0.85, 0.2),
      new THREE.Vector3(-0.22, 0.28, 0.2),
      new THREE.Vector3(0.24, -0.04, 0.2),
      new THREE.Vector3(-0.18, -0.58, 0.2),
      new THREE.Vector3(0.12, -0.95, 0.2),
      new THREE.Vector3(-0.22, 0.28, 0.2),
      new THREE.Vector3(-0.62, 0.14, 0.2),
      new THREE.Vector3(0.24, -0.04, 0.2),
      new THREE.Vector3(0.64, -0.22, 0.2),
    ];
    return new THREE.BufferGeometry().setFromPoints(pts);
  }, []);

  const stateColor = useMemo(() => {
    switch (state) {
      case "safe":
        return isDark ? "#22c55e" : "#16a34a";
      case "suspicious":
        return isDark ? "#f59e0b" : "#d97706";
      case "phishing":
        return isDark ? "#ef4444" : "#dc2626";
      default:
        return isDark ? "#3b82f6" : "#2563eb";
    }
  }, [state, isDark]);

  useFrame((r3fState, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = r3fState.clock.elapsedTime;

    if (groupRef.current) {
      groupRef.current.rotation.y = Math.sin(t * 0.7) * 0.25;
      if (state === "safe") {
        const pulse = 1 + Math.sin(t * 2.5) * 0.03;
        groupRef.current.scale.setScalar(pulse);
      } else {
        groupRef.current.scale.setScalar(1);
      }
    }

    if (materialRef.current) {
      if (state === "suspicious") {
        materialRef.current.emissiveIntensity = 0.25 + Math.abs(Math.sin(t * 3.8)) * 0.35;
      } else if (state === "phishing") {
        materialRef.current.emissiveIntensity = 0.45;
      } else {
        materialRef.current.emissiveIntensity = 0.28;
      }
    }

    if (beamRef.current) {
      beamRef.current.visible = state === "scanning";
      beamRef.current.position.y = Math.sin(t * 3.5) * 1.15;
    }

    if (ringRef.current) {
      ringRef.current.rotation.z = t * (state === "scanning" ? 2.4 : 0.4);
    }

    if (shakeTimerRef.current > 0) {
      shakeTimerRef.current = Math.max(0, shakeTimerRef.current - dt);
      const amp = shakeTimerRef.current * 0.16;
      camera.position.x = (Math.random() - 0.5) * amp;
      camera.position.y = (Math.random() - 0.5) * amp;
    } else {
      camera.position.x = THREE.MathUtils.lerp(camera.position.x, 0, 0.2);
      camera.position.y = THREE.MathUtils.lerp(camera.position.y, 0, 0.2);
    }
  });

  const arcAngle = Math.max(0.25, (Math.min(100, Math.max(0, score)) / 100) * Math.PI * 2);

  return (
    <>
      <ambientLight intensity={isDark ? 0.7 : 1.15} />
      <directionalLight position={[3, 4, 5]} intensity={1.6} />
      <pointLight position={[0, 0, 3]} intensity={1.2} color={stateColor} />

      <group ref={groupRef}>
        <mesh geometry={geo}>
          <meshPhysicalMaterial
            ref={materialRef}
            color={stateColor}
            emissive={stateColor}
            emissiveIntensity={0.28}
            transparent
            opacity={0.82}
            roughness={0.16}
            metalness={0.15}
            transmission={0.5}
          />
        </mesh>
        <lineSegments geometry={edges}>
          <lineBasicMaterial color={stateColor} transparent opacity={0.9} />
        </lineSegments>

        {state === "phishing" && (
          <lineSegments geometry={crackGeo}>
            <lineBasicMaterial color="#ffffff" transparent opacity={0.9} />
          </lineSegments>
        )}

        <mesh ref={beamRef} visible={state === "scanning"}>
          <planeGeometry args={[2.5, 0.14]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.75} side={THREE.DoubleSide} />
        </mesh>
      </group>

      <mesh ref={ringRef} rotation={[0, 0, Math.PI / 2]}>
        <torusGeometry
          args={[
            1.6,
            0.035,
            12,
            64,
            state === "scanning" ? Math.PI * 1.4 : arcAngle,
          ]}
        />
        <meshBasicMaterial color={stateColor} transparent opacity={0.75} />
      </mesh>
    </>
  );
}

export function ScannerShieldScene({
  state,
  score = 0,
  className,
}: {
  state: ShieldVisualState;
  score?: number;
  className?: string;
}) {
  const isDark = useIsDarkTheme();
  return (
    <CyberShieldCanvas
      className={className}
      fallbackState={state}
      fallbackSize="md"
      fallbackScore={state === "idle" || state === "scanning" ? undefined : score}
      cameraPosition={[0, 0, 4.5]}
    >
      <ScannerShieldMesh state={state} score={score} isDark={isDark} />
    </CyberShieldCanvas>
  );
}
