import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Grid, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Expand,
  Eye,
  EyeOff,
  Focus,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Ruler,
  ScanSearch,
  Scissors,
  SlidersHorizontal,
  X,
  XCircle,
} from 'lucide-react';
import { MetaPixelLogo } from './ui/MetaPixelLogo';
import type {
  CameraPreset,
  ComponentId,
  ComponentVisibility,
  CorporeoParams,
  DxfParseResult,
  GeneratedLetterResult,
  SnapTabPlacement,
  TransferableMeshData,
} from '../types/corporeo';

interface Viewport3DProps {
  dxfResult: DxfParseResult | null;
  generated: GeneratedLetterResult | null;
  params: CorporeoParams;
  visibility: ComponentVisibility;
  selectedComponent: ComponentId | null;
  isGenerating: boolean;
  onSelectComponent: (comp: ComponentId | null) => void;
  onOpenValidationTab: () => void;
  onOpenComponentTab?: (comp: ComponentId) => void;
  onToggleVisibility?: (comp: ComponentId) => void;
}

function useManifoldGeometry(meshData: TransferableMeshData | null): THREE.BufferGeometry | null {
  const geo = useMemo(() => {
    if (!meshData || meshData.triangleCount === 0 || meshData.positions.length === 0) {
      return null;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(meshData.positions, 3));
    if (meshData.normals.length === meshData.positions.length) {
      g.setAttribute('normal', new THREE.BufferAttribute(meshData.normals, 3));
    }
    g.setIndex(new THREE.BufferAttribute(meshData.indices, 1));
    if (meshData.normals.length !== meshData.positions.length) {
      g.computeVertexNormals();
    }
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  }, [meshData]);

  useEffect(() => {
    return () => {
      geo?.dispose();
    };
  }, [geo]);

  return geo;
}

interface CameraRigProps {
  preset: CameraPreset;
  presetVersion: number;
  center: [number, number, number];
  radius: number;
  focusTab: SnapTabPlacement | null;
}

const CameraRig: React.FC<CameraRigProps> = ({
  preset,
  presetVersion,
  center,
  radius,
  focusTab,
}) => {
  const { camera } = useThree();
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);

  useEffect(() => {
    const dist = Math.max(120, radius * 2.4);
    const [cx, cy, cz] = center;
    let target: [number, number, number] = [cx, cy, cz];
    let pos: [number, number, number] = [cx + dist * 0.65, cy - dist * 0.45, cz + dist * 0.75];

    switch (preset) {
      case 'front':
        pos = [cx, cy, cz + dist];
        break;
      case 'back':
        pos = [cx, cy, cz - dist];
        break;
      case 'top':
        pos = [cx, cy + dist, cz + 0.01];
        break;
      case 'side':
        pos = [cx + dist, cy, cz];
        break;
      case 'tab-detail':
        if (focusTab) {
          target = [focusTab.position[0], focusTab.position[1], focusTab.position[2]];
          pos = [
            focusTab.position[0] - focusTab.normal[0] * 26 + focusTab.tangent[0] * 18,
            focusTab.position[1] - focusTab.normal[1] * 26 + focusTab.tangent[1] * 18,
            focusTab.position[2] - 20,
          ];
        } else {
          pos = [cx + dist * 0.4, cy - dist * 0.4, cz - dist * 0.45];
        }
        break;
      case 'housing-detail':
        if (focusTab) {
          target = [
            focusTab.position[0] + focusTab.normal[0] * 1.2,
            focusTab.position[1] + focusTab.normal[1] * 1.2,
            focusTab.position[2],
          ];
          pos = [
            focusTab.position[0] + focusTab.normal[0] * 28 + focusTab.tangent[0] * 18,
            focusTab.position[1] + focusTab.normal[1] * 28 + focusTab.tangent[1] * 18,
            focusTab.position[2] - 18,
          ];
        } else {
          pos = [cx + dist * 0.45, cy + dist * 0.35, cz - dist * 0.35];
        }
        break;
      case 'isometric':
      default:
        pos = [cx + dist * 0.65, cy - dist * 0.45, cz + dist * 0.75];
        break;
    }

    camera.position.set(pos[0], pos[1], pos[2]);
    camera.up.set(0, 1, 0);
    camera.lookAt(target[0], target[1], target[2]);
    if (controlsRef.current) {
      controlsRef.current.target.set(target[0], target[1], target[2]);
      controlsRef.current.update();
    }
  }, [preset, presetVersion, center[0], center[1], center[2], radius, focusTab, camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={8}
      maxDistance={2500}
    />
  );
};

interface InsertionAnimatorProps {
  playing: boolean;
  onTick: (deltaProgress: number) => void;
}

const InsertionAnimator: React.FC<InsertionAnimatorProps> = ({ playing, onTick }) => {
  useFrame((_, delta) => {
    if (playing) {
      onTick(delta * 0.28);
    }
  });
  return null;
};

interface SceneContentProps {
  generated: GeneratedLetterResult;
  params: CorporeoParams;
  visibility: ComponentVisibility;
  isolatedPart: 'all' | 'cuerpo' | 'base' | 'acrilico' | 'retenedor';
  clipAxis: 'none' | 'x' | 'y' | 'z';
  clipRatio: number;
  selectedComponent: ComponentId | null;
  selectedSnapTabId: string | null;
  exploded: boolean;
  explodeDistance: number;
  transparentBody: boolean;
  inspectionMode: boolean;
  animActive: boolean;
  animProgress: number;
  animPlaying: boolean;
  onAnimTick: (dp: number) => void;
  showPrintBed: boolean;
  showDimensions: boolean;
  preset: CameraPreset;
  presetVersion: number;
  onSelectComponent: (comp: ComponentId | null) => void;
  onSelectSnapTab: (tabId: string | null) => void;
}

const SceneContent: React.FC<SceneContentProps> = ({
  generated,
  params,
  visibility,
  isolatedPart,
  clipAxis,
  clipRatio,
  selectedComponent,
  selectedSnapTabId,
  exploded,
  explodeDistance,
  transparentBody,
  inspectionMode,
  animActive,
  animProgress,
  animPlaying,
  onAnimTick,
  showPrintBed,
  showDimensions,
  preset,
  presetVersion,
  onSelectComponent,
  onSelectSnapTab,
}) => {
  const bodyGeo = useManifoldGeometry(generated.bodyMesh);
  const baseGeo = useManifoldGeometry(generated.baseMesh);
  const acrylicGeo = useManifoldGeometry(generated.acrylicMesh);
  const retainerGeo = useManifoldGeometry(generated.retainerMesh);
  const screwGeo = useManifoldGeometry(generated.screwHardwareMesh);
  const snapTabsGeo = useManifoldGeometry(generated.snapTabsHighlightMesh);
  const snapHousingsGeo = useManifoldGeometry(generated.snapHousingsHighlightMesh);
  const retainersGeo = useManifoldGeometry(generated.acrylicRetainersHighlightMesh);
  const guideGeo = useManifoldGeometry(generated.guideHighlightMesh);
  const releaseGeo = useManifoldGeometry(generated.releaseHighlightMesh);
  const sealGeo = useManifoldGeometry(generated.sealHighlightMesh);

  const cx = generated.bbox2D.width * 0.5;
  const cy = generated.bbox2D.height * 0.5;
  const cz = params.totalDepthMm * 0.5;
  const radius = Math.max(
    40,
    Math.hypot(generated.bbox2D.width, generated.bbox2D.height, params.totalDepthMm) * 0.55
  );

  // Interactive cross-section clipping plane (X, Y, or Z)
  const clippingPlanes = useMemo(() => {
    if (clipAxis === 'none') return [];
    const plane = new THREE.Plane();
    if (clipAxis === 'x') {
      const posX = generated.bbox2D.minX + generated.bbox2D.width * clipRatio;
      plane.set(new THREE.Vector3(-1, 0, 0), posX);
    } else if (clipAxis === 'y') {
      const posY = generated.bbox2D.minY + generated.bbox2D.height * clipRatio;
      plane.set(new THREE.Vector3(0, -1, 0), posY);
    } else {
      const posZ = params.totalDepthMm * clipRatio;
      plane.set(new THREE.Vector3(0, 0, -1), posZ);
    }
    return [plane];
  }, [clipAxis, clipRatio, generated.bbox2D, params.totalDepthMm]);

  // Axial offsets (Exploded or 3-step trajectory animation: acrylic -> retainer -> base)
  let baseZOffset = exploded ? -explodeDistance : 0;
  let retainerZOffset = exploded ? -explodeDistance * 0.35 : 0;
  let acrylicZOffset = exploded ? explodeDistance * 0.9 : 0;
  let ledsZOffset = exploded ? -explodeDistance * 0.58 : 0;

  if (animActive) {
    // Step 1 (0 -> 0.34): Acrylic travels from rear (-48 mm) to front lip
    const acrT = Math.min(1, animProgress / 0.34);
    const acrEased = 1 - Math.pow(1 - acrT, 3);
    acrylicZOffset = -48 * (1 - acrEased);

    // Step 2 (0.34 -> 0.66): Independent retainer (if present) seats behind acrylic
    const retT = Math.max(0, Math.min(1, (animProgress - 0.34) / 0.32));
    const retEased = 1 - Math.pow(1 - retT, 3);
    retainerZOffset = -48 * (1 - retEased);

    // Step 3 (0.66 -> 1.0): Base + LEDs travel into locked guide & snap-fit position
    const baseT = Math.max(0, Math.min(1, (animProgress - 0.66) / 0.34));
    const baseEased = 1 - Math.pow(1 - baseT, 3);
    baseZOffset = -48 * (1 - baseEased);
    ledsZOffset = baseZOffset;
  }

  const focusTab = useMemo(() => {
    if (generated.snapTabs.length === 0) return null;
    return (
      generated.snapTabs.find((t) => t.id === selectedSnapTabId) ?? generated.snapTabs[0]
    );
  }, [generated.snapTabs, selectedSnapTabId]);

  const bedHalfW = params.bedWidthMm * 0.5;
  const bedHalfD = params.bedDepthMm * 0.5;
  const isBodyTransparent = transparentBody || inspectionMode;
  const isSnapLike =
    generated.assemblySystem === 'snap-fit' || generated.assemblySystem === 'hybrid';
  const isScrewedLike =
    generated.assemblySystem === 'mixed-screws' || generated.assemblySystem === 'hybrid';
  const showAll = isolatedPart === 'all';

  return (
    <>
      <color attach="background" args={['#14181F']} />
      <ambientLight intensity={0.6} />
      <directionalLight position={[180, 220, 260]} intensity={1.15} />
      <directionalLight position={[-180, -140, -160]} intensity={0.48} color="#93c5fd" />
      <hemisphereLight args={['#dce7f7', '#1e2430', 0.35]} />

      <InsertionAnimator playing={animPlaying} onTick={onAnimTick} />

      <CameraRig
        preset={preset}
        presetVersion={presetVersion}
        center={[cx, cy, cz]}
        radius={radius}
        focusTab={focusTab}
      />

      {/* Reference grid in XY plane behind assembly */}
      <Grid
        position={[cx, cy, -2]}
        rotation={[Math.PI / 2, 0, 0]}
        args={[400, 400]}
        cellSize={10}
        cellThickness={0.5}
        cellColor="#202631"
        sectionSize={50}
        sectionThickness={1}
        sectionColor="#2d3748"
        fadeDistance={700}
      />

      {/* Print bed footprint outline */}
      {showPrintBed && (
        <Line
          points={[
            [cx - bedHalfW, cy - bedHalfD, -1.5],
            [cx + bedHalfW, cy - bedHalfD, -1.5],
            [cx + bedHalfW, cy + bedHalfD, -1.5],
            [cx - bedHalfW, cy + bedHalfD, -1.5],
            [cx - bedHalfW, cy - bedHalfD, -1.5],
          ]}
          color="#3b82f6"
          lineWidth={1.2}
          dashed
          dashSize={6}
          gapSize={4}
        />
      )}

      {/* Overall dimensions lines */}
      {showDimensions && (
        <group>
          <Line
            points={[
              [0, -6, 0],
              [generated.bbox2D.width, -6, 0],
            ]}
            color="#60a5fa"
            lineWidth={1.5}
          />
          <Line
            points={[
              [-6, 0, 0],
              [-6, generated.bbox2D.height, 0],
            ]}
            color="#60a5fa"
            lineWidth={1.5}
          />
          <Line
            points={[
              [-6, 0, 0],
              [-6, 0, params.totalDepthMm],
            ]}
            color="#34d399"
            lineWidth={1.5}
          />
        </group>
      )}

      {/* Cuerpo perimetral */}
      {(showAll || isolatedPart === 'cuerpo') && visibility.cuerpo && bodyGeo && (
        <mesh
          geometry={bodyGeo}
          renderOrder={isBodyTransparent ? 2 : 0}
          onClick={(e) => {
            e.stopPropagation();
            onSelectComponent(selectedComponent === 'cuerpo' ? null : 'cuerpo');
          }}
        >
          <meshStandardMaterial
            color={selectedComponent === 'cuerpo' ? '#60a5fa' : '#4b5563'}
            roughness={0.42}
            metalness={0.18}
            transparent={isBodyTransparent}
            opacity={isBodyTransparent ? 0.32 : 1}
            depthWrite={!isBodyTransparent}
            side={clipAxis !== 'none' ? THREE.DoubleSide : THREE.FrontSide}
            clippingPlanes={clippingPlanes}
            emissive={selectedComponent === 'cuerpo' ? '#1d4ed8' : '#000000'}
            emissiveIntensity={selectedComponent === 'cuerpo' ? 0.28 : 0}
          />
        </mesh>
      )}

      {/* Base posterior */}
      {(showAll || isolatedPart === 'base') && visibility.base && baseGeo && (
        <mesh
          geometry={baseGeo}
          position={[0, 0, baseZOffset]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectComponent(selectedComponent === 'base' ? null : 'base');
          }}
        >
          <meshStandardMaterial
            color={selectedComponent === 'base' ? '#93c5fd' : '#2563eb'}
            roughness={0.48}
            metalness={0.15}
            transparent={inspectionMode}
            opacity={inspectionMode ? 0.72 : 1}
            side={clipAxis !== 'none' ? THREE.DoubleSide : THREE.FrontSide}
            clippingPlanes={clippingPlanes}
            emissive={selectedComponent === 'base' ? '#1e40af' : '#000000'}
            emissiveIntensity={selectedComponent === 'base' ? 0.25 : 0}
          />
        </mesh>
      )}

      {/* Acrílico frontal (referencia visual translúcida) */}
      {(showAll || isolatedPart === 'acrilico') && visibility.acrilico && acrylicGeo && (
        <mesh
          geometry={acrylicGeo}
          position={[0, 0, acrylicZOffset]}
          renderOrder={1}
          onClick={(e) => {
            e.stopPropagation();
            onSelectComponent(selectedComponent === 'acrilico' ? null : 'acrilico');
          }}
        >
          <meshPhysicalMaterial
            color={selectedComponent === 'acrilico' ? '#bae6fd' : '#f1f5f9'}
            transparent
            opacity={inspectionMode ? 0.45 : 0.72}
            roughness={0.22}
            metalness={0.0}
            clippingPlanes={clippingPlanes}
            emissive="#e2e8f0"
            emissiveIntensity={visibility.leds && generated.leds.length > 0 ? 0.14 : 0.02}
          />
        </mesh>
      )}

      {/* Pieza independiente: Aro Retenedor / Retenedores Auxiliares (impresos planos en XY) */}
      {(showAll || isolatedPart === 'retenedor') && visibility.retenedor && retainerGeo && (
        <mesh
          geometry={retainerGeo}
          position={[0, 0, retainerZOffset]}
          renderOrder={2}
          onClick={(e) => {
            e.stopPropagation();
            onSelectComponent(selectedComponent === 'retenedor' ? null : 'retenedor');
          }}
        >
          <meshStandardMaterial
            color={selectedComponent === 'retenedor' ? '#6ee7b7' : '#10b981'}
            roughness={0.35}
            metalness={0.1}
            side={clipAxis !== 'none' ? THREE.DoubleSide : THREE.FrontSide}
            clippingPlanes={clippingPlanes}
            emissive={selectedComponent === 'retenedor' ? '#059669' : '#064e3b'}
            emissiveIntensity={selectedComponent === 'retenedor' ? 0.45 : 0.18}
          />
        </mesh>
      )}

      {/* Tornillería (Mixto y Híbrido) */}
      {showAll && isScrewedLike && visibility.tornillos && screwGeo && (
        <mesh
          geometry={screwGeo}
          position={[0, 0, params.fasteningMode === 'axial-rear' ? baseZOffset * 1.35 : baseZOffset * 0.35]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectComponent(selectedComponent === 'tornillos' ? null : 'tornillos');
          }}
        >
          <meshStandardMaterial
            color={selectedComponent === 'tornillos' ? '#fbbf24' : '#cbd5e1'}
            roughness={0.25}
            metalness={0.85}
            clippingPlanes={clippingPlanes}
          />
        </mesh>
      )}

      {/* Guiado escalonado, Sellado y Liberación overlays */}
      {showAll && guideGeo && (inspectionMode || visibility.guiado || selectedComponent === 'guiado') && (
        <mesh geometry={guideGeo} renderOrder={4}>
          <meshStandardMaterial
            color="#38bdf8"
            emissive="#0284c7"
            emissiveIntensity={0.4}
            transparent
            opacity={0.45}
            depthWrite={false}
            clippingPlanes={clippingPlanes}
          />
        </mesh>
      )}

      {showAll && sealGeo && (inspectionMode || visibility.sellado || selectedComponent === 'sellado') && (
        <mesh geometry={sealGeo} renderOrder={4}>
          <meshStandardMaterial
            color="#14b8a6"
            emissive="#0f766e"
            emissiveIntensity={0.4}
            transparent
            opacity={0.5}
            depthWrite={false}
            clippingPlanes={clippingPlanes}
          />
        </mesh>
      )}

      {showAll &&
        releaseGeo &&
        (inspectionMode || visibility.liberacion || selectedComponent === 'liberacion') && (
          <mesh geometry={releaseGeo} renderOrder={5}>
            <meshStandardMaterial
              color="#fb7185"
              emissive="#e11d48"
              emissiveIntensity={0.45}
              transparent
              opacity={0.62}
              depthWrite={false}
              clippingPlanes={clippingPlanes}
            />
          </mesh>
        )}

      {/* Snap-Fit Inspection Overlays (Snap-Fit y Híbrido) */}
      {showAll && isSnapLike && (
        <>
          {visibility.pestanas &&
            snapTabsGeo &&
            (inspectionMode || selectedComponent === 'pestanas') && (
              <mesh geometry={snapTabsGeo} position={[0, 0, baseZOffset]} renderOrder={3}>
                <meshStandardMaterial
                  color="#22d3ee"
                  emissive="#0891b2"
                  emissiveIntensity={0.45}
                  roughness={0.3}
                  clippingPlanes={clippingPlanes}
                />
              </mesh>
            )}

          {visibility.alojamientos &&
            snapHousingsGeo &&
            (inspectionMode || selectedComponent === 'alojamientos') && (
              <mesh geometry={snapHousingsGeo} renderOrder={4}>
                <meshStandardMaterial
                  color="#c084fc"
                  emissive="#9333ea"
                  emissiveIntensity={0.35}
                  transparent
                  opacity={0.48}
                  depthWrite={false}
                  clippingPlanes={clippingPlanes}
                />
              </mesh>
            )}

          {visibility.retenedores &&
            retainersGeo &&
            (inspectionMode || selectedComponent === 'retenedores') && (
              <mesh geometry={retainersGeo} renderOrder={3}>
                <meshStandardMaterial
                  color="#f59e0b"
                  emissive="#d97706"
                  emissiveIntensity={0.45}
                  roughness={0.3}
                  clippingPlanes={clippingPlanes}
                />
              </mesh>
            )}

          {/* Interactive per-tab selection nodes + clearance & contact zone indicators */}
          {(inspectionMode || selectedComponent === 'pestanas' || selectedComponent === 'alojamientos') &&
            generated.snapTabs.map((tab) => {
              const isTabSelected = selectedSnapTabId === tab.id;
              const contactX = tab.position[0] + tab.normal[0] * (tab.retentionHeightMm * 0.5);
              const contactY = tab.position[1] + tab.normal[1] * (tab.retentionHeightMm * 0.5);

              return (
                <group key={tab.id}>
                  {/* Clickable tab selector sphere + contact ledge marker */}
                  <mesh
                    position={[contactX, contactY, tab.zCatchMm + baseZOffset]}
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectSnapTab(isTabSelected ? null : tab.id);
                      onSelectComponent('pestanas');
                    }}
                  >
                    <sphereGeometry args={[isTabSelected ? 2.2 : 1.4, 14, 14]} />
                    <meshStandardMaterial
                      color={isTabSelected ? '#f43f5e' : tab.valid ? '#34d399' : '#f43f5e'}
                      emissive={isTabSelected ? '#e11d48' : tab.valid ? '#059669' : '#dc2626'}
                      emissiveIntensity={0.7}
                    />
                  </mesh>

                  {/* Clearance envelope outline showing radial flexion/clearance */}
                  <Line
                    points={[
                      [
                        tab.position[0] - tab.tangent[0] * (tab.widthMm * 0.5 + tab.clearanceMm),
                        tab.position[1] - tab.tangent[1] * (tab.widthMm * 0.5 + tab.clearanceMm),
                        tab.position[2],
                      ],
                      [
                        tab.position[0] + tab.tangent[0] * (tab.widthMm * 0.5 + tab.clearanceMm),
                        tab.position[1] + tab.tangent[1] * (tab.widthMm * 0.5 + tab.clearanceMm),
                        tab.position[2],
                      ],
                    ]}
                    color={isTabSelected ? '#fbbf24' : '#38bdf8'}
                    lineWidth={isTabSelected ? 2.5 : 1.4}
                  />
                </group>
              );
            })}
        </>
      )}

      {/* Módulos LED */}
      {visibility.leds && generated.leds.length > 0 && (
        <group position={[0, 0, ledsZOffset]}>
          {generated.leds.map((led) => {
            const pcbH = Math.max(1.2, led.heightMm * 0.45);
            const lensH = Math.max(0.8, led.heightMm - pcbH);
            const lensR = Math.min(led.lengthMm, led.widthMm) * 0.3;
            const rad = (led.angleDeg * Math.PI) / 180;
            const isSel = selectedComponent === 'leds';

            return (
              <group
                key={led.id}
                position={[led.center[0], led.center[1], led.zBase]}
                rotation={[0, 0, rad]}
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectComponent(isSel ? null : 'leds');
                }}
              >
                <mesh position={[0, 0, pcbH * 0.5]}>
                  <boxGeometry args={[led.lengthMm, led.widthMm, pcbH]} />
                  <meshStandardMaterial
                    color={isSel ? '#93c5fd' : '#e2e8f0'}
                    roughness={0.35}
                    metalness={0.1}
                  />
                </mesh>
                <mesh position={[0, 0, pcbH + lensH * 0.5]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[lensR * 0.78, lensR, lensH, 16]} />
                  <meshStandardMaterial
                    color="#facc15"
                    emissive="#f59e0b"
                    emissiveIntensity={0.65}
                    roughness={0.2}
                  />
                </mesh>
              </group>
            );
          })}
        </group>
      )}
    </>
  );
};

interface Dxf2DViewProps {
  dxfResult: DxfParseResult;
  generated: GeneratedLetterResult | null;
}

const Dxf2DView: React.FC<Dxf2DViewProps> = ({ dxfResult, generated }) => {
  const activeLetter =
    dxfResult.letters.find((l) => l.id === generated?.letterId) ?? dxfResult.letters[0];

  const bbox = generated?.bbox2D ?? dxfResult.overallBBox;
  const pad = Math.max(10, Math.max(bbox.width, bbox.height) * 0.14);
  const viewBox = `${bbox.minX - pad} ${-bbox.maxY - pad} ${Math.max(20, bbox.width + pad * 2)} ${Math.max(20, bbox.height + pad * 2)}`;

  const toPath = (poly: Array<[number, number]>, closed = true) => {
    if (poly.length === 0) return '';
    const cmds = poly.map(([x, y], i) => `${i === 0 ? 'M' : 'L'} ${x.toFixed(3)} ${(-y).toFixed(3)}`);
    if (closed) cmds.push('Z');
    return cmds.join(' ');
  };

  return (
    <div className="w-full h-full bg-[#14181F] flex flex-col items-center justify-center p-4 overflow-hidden">
      <div className="w-full h-full border border-[rgba(255,255,255,0.1)] rounded-[10px] bg-[#0F131A] relative flex items-center justify-center">
        <svg viewBox={viewBox} className="w-full h-full max-h-full">
          {/* Letter closed contours */}
          {activeLetter &&
            activeLetter.allPolygons.map((poly, idx) => (
              <path
                key={`poly-${idx}`}
                d={toPath(poly, true)}
                fill="none"
                stroke="#3b82f6"
                strokeWidth={Math.max(0.35, bbox.height * 0.0045)}
              />
            ))}

          {/* Acrylic cut contour */}
          {generated?.acrylicPolygons.map((poly, idx) => (
            <path
              key={`acr-${idx}`}
              d={toPath(poly, true)}
              fill="rgba(52, 211, 153, 0.08)"
              stroke="#10b981"
              strokeDasharray="2 1.5"
              strokeWidth={Math.max(0.3, bbox.height * 0.0035)}
            />
          ))}

          {/* Screw bosses (mixed-screws & hybrid) */}
          {(generated?.assemblySystem === 'mixed-screws' ||
            generated?.assemblySystem === 'hybrid') &&
            generated.screws.map((sc) => (
              <circle
                key={sc.id}
                cx={sc.position[0]}
                cy={-sc.position[1]}
                r={sc.bossRadiusMm}
                fill="rgba(251, 191, 36, 0.18)"
                stroke="#f59e0b"
                strokeWidth={0.4}
              />
            ))}

          {/* Snap-Fit tabs (snap-fit & hybrid) */}
          {(generated?.assemblySystem === 'snap-fit' ||
            generated?.assemblySystem === 'hybrid') &&
            generated.snapTabs.map((tab) => (
              <g
                key={tab.id}
                transform={`translate(${tab.position[0]}, ${-tab.position[1]}) rotate(${-tab.angleDeg})`}
              >
                <rect
                  x={-tab.thicknessMm}
                  y={-tab.widthMm / 2}
                  width={tab.thicknessMm + tab.retentionHeightMm}
                  height={tab.widthMm}
                  fill="rgba(34, 211, 238, 0.25)"
                  stroke="#22d3ee"
                  strokeWidth={0.4}
                />
              </g>
            ))}

          {/* Acrylic retainers (snap-fit & hybrid) */}
          {(generated?.assemblySystem === 'snap-fit' ||
            generated?.assemblySystem === 'hybrid') &&
            generated.acrylicRetainers.map((ret) => (
              <g
                key={ret.id}
                transform={`translate(${ret.position[0]}, ${-ret.position[1]}) rotate(${-ret.angleDeg})`}
              >
                <rect
                  x={-ret.retentionHeightMm - 0.5}
                  y={-ret.widthMm / 2}
                  width={ret.thicknessMm + ret.retentionHeightMm}
                  height={ret.widthMm}
                  fill="rgba(245, 158, 11, 0.28)"
                  stroke="#f59e0b"
                  strokeWidth={0.35}
                />
              </g>
            ))}

          {/* Placed LED modules */}
          {generated?.leds.map((led) => (
            <g
              key={led.id}
              transform={`translate(${led.center[0]}, ${-led.center[1]}) rotate(${-led.angleDeg})`}
            >
              <rect
                x={-led.lengthMm / 2}
                y={-led.widthMm / 2}
                width={led.lengthMm}
                height={led.widthMm}
                fill="rgba(250, 204, 21, 0.22)"
                stroke="#facc15"
                strokeWidth={0.4}
              />
            </g>
          ))}

          {/* Cable exit hole */}
          {generated?.cableExitPoint && (
            <circle
              cx={generated.cableExitPoint[0]}
              cy={-generated.cableExitPoint[1]}
              r={3}
              fill="rgba(244, 63, 94, 0.25)"
              stroke="#f43f5e"
              strokeWidth={0.45}
            />
          )}

          {/* Open chains warning */}
          {dxfResult.openChains.map((oc) => (
            <path
              key={oc.id}
              d={toPath(oc.points, false)}
              fill="none"
              stroke="#f43f5e"
              strokeWidth={Math.max(0.5, dxfResult.overallBBox.height * 0.006)}
            />
          ))}
        </svg>

        {/* Legend */}
        <div className="absolute bottom-3 right-3 bg-[#14181F]/92 border border-[rgba(255,255,255,0.12)] rounded-[8px] px-3 py-1.5 text-[10.5px] text-[#CBD5E1] flex flex-wrap gap-2.5 max-w-lg justify-end">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-[#3b82f6]" /> Contorno DXF
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-[#10b981]" /> Corte Acrílico
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#facc15]/40 border border-[#facc15]" /> Módulos LED
          </span>
          {(generated?.assemblySystem === 'snap-fit' ||
            generated?.assemblySystem === 'hybrid') && (
            <>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#22d3ee]/40 border border-[#22d3ee]" /> Pestañas Snap-Fit
              </span>
              <span className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#f59e0b]/40 border border-[#f59e0b]" /> Retenedores Acrílico
              </span>
            </>
          )}
          {(generated?.assemblySystem === 'mixed-screws' ||
            generated?.assemblySystem === 'hybrid') && (
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]/40 border border-[#f59e0b]" /> Tornillos
            </span>
          )}
          {dxfResult.openChains.length > 0 && (
            <span className="flex items-center gap-1.5 text-rose-300">
              <span className="w-2.5 h-0.5 bg-rose-500" /> Contorno abierto
            </span>
          )}
        </div>
      </div>
    </div>
  );
};

export const Viewport3D: React.FC<Viewport3DProps> = ({
  dxfResult,
  generated,
  params,
  visibility,
  selectedComponent,
  isGenerating,
  onSelectComponent,
  onOpenValidationTab,
  onOpenComponentTab,
  onToggleVisibility,
}) => {
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [preset, setPreset] = useState<CameraPreset>('isometric');
  const [presetVersion, setPresetVersion] = useState(0);
  const [exploded, setExploded] = useState(false);
  const [explodeDistance, setExplodeDistance] = useState(28);
  const [transparentBody, setTransparentBody] = useState(false);
  const [inspectionMode, setInspectionMode] = useState(false);
  const [selectedSnapTabId, setSelectedSnapTabId] = useState<string | null>(null);
  const [animActive, setAnimActive] = useState(false);
  const [animPlaying, setAnimPlaying] = useState(false);
  const [animProgress, setAnimProgress] = useState(1);
  const [showPrintBed, setShowPrintBed] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);
  const [isolatedPart, setIsolatedPart] = useState<
    'all' | 'cuerpo' | 'base' | 'acrilico' | 'retenedor'
  >('all');
  const [clipAxis, setClipAxis] = useState<'none' | 'x' | 'y' | 'z'>('none');
  const [clipRatio, setClipRatio] = useState(0.5);

  const selectPreset = (p: CameraPreset) => {
    setPreset(p);
    setPresetVersion((v) => v + 1);
  };

  const handleAnimTick = (dp: number) => {
    setAnimProgress((prev) => {
      const next = prev + dp;
      if (next >= 1) {
        setAnimPlaying(false);
        return 1;
      }
      return next;
    });
  };

  const selectedTab = useMemo(() => {
    if (!generated || generated.snapTabs.length === 0) return null;
    return generated.snapTabs.find((t) => t.id === selectedSnapTabId) ?? null;
  }, [generated, selectedSnapTabId]);

  const statusBadge = generated
    ? {
        green: {
          cls: 'bg-[#F0FDFA] border-[#0F766E]/30 text-[#0F766E]',
          icon: <CheckCircle2 className="w-3.5 h-3.5" />,
          text: 'Validado',
        },
        yellow: {
          cls: 'bg-[#FFFBEB] border-[#B45309]/30 text-[#B45309]',
          icon: <AlertTriangle className="w-3.5 h-3.5" />,
          text: 'Advertencias',
        },
        red: {
          cls: 'bg-[#FFF1F2] border-[#BE123C]/30 text-[#BE123C]',
          icon: <XCircle className="w-3.5 h-3.5" />,
          text: 'Error crítico',
        },
      }[generated.overallStatus]
    : null;

  const isSnapFit = params.assemblySystem === 'snap-fit' || params.assemblySystem === 'hybrid';
  const isolatablePart =
    selectedComponent === 'cuerpo' ||
    selectedComponent === 'base' ||
    selectedComponent === 'acrilico' ||
    selectedComponent === 'retenedor'
      ? selectedComponent
      : null;

  return (
    <main className="flex-1 flex flex-col min-w-0 bg-[#14181F] relative overflow-hidden">
      {/* Crisp light drafting toolbar framing the dark 3D work stage */}
      <div className="min-h-10 py-1.5 bg-white border-b border-[rgba(15,23,42,0.09)] px-3 flex flex-wrap items-center justify-between gap-2 shrink-0 select-none">
        <div className="flex flex-wrap items-center gap-1.5">
          {/* 3D / 2D Toggle */}
          <div className="flex rounded-[7px] bg-[#F4F5F7] border border-[rgba(15,23,42,0.1)] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`px-2 py-0.5 rounded-[5px] text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === '3d'
                  ? 'bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.1)]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Box className="w-3 h-3" />
              <span>3D</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`px-2 py-0.5 rounded-[5px] text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors ${
                viewMode === '2d'
                  ? 'bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.1)]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>2D DXF</span>
            </button>
          </div>

          {viewMode === '3d' && (
            <div className="flex flex-wrap items-center gap-0.5 ml-1">
              {(
                [
                  ['isometric', 'Iso'],
                  ['front', 'Frontal'],
                  ['back', 'Posterior'],
                  ['top', 'Superior'],
                  ['side', 'Lateral'],
                  ...(isSnapFit
                    ? ([
                        ['tab-detail', 'Pestaña'],
                        ['housing-detail', 'Alojamiento'],
                      ] as Array<[CameraPreset, string]>)
                    : []),
                ] as Array<[CameraPreset, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (id === 'tab-detail' || id === 'housing-detail') {
                      setInspectionMode(true);
                    }
                    selectPreset(id);
                  }}
                  className={`px-2 py-1 rounded-[6px] text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                    preset === id
                      ? 'bg-[#EFF6FF] text-[#0B5CAD]'
                      : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F4F5F7]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {viewMode === '3d' && (
            <>
              <button
                type="button"
                onClick={() => setInspectionMode((v) => !v)}
                title="Resaltar pestañas, alojamientos, retenedores, holguras y zonas de contacto"
                className={`px-2 py-1 rounded-[6px] text-[11px] font-medium border flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                  inspectionMode
                    ? 'bg-[#0F172A] border-[#0F172A] text-white'
                    : 'bg-white border-[rgba(15,23,42,0.12)] text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <ScanSearch className="w-3 h-3" />
                <span>Inspección</span>
              </button>

              <button
                type="button"
                onClick={() => setTransparentBody((v) => !v)}
                title="Vista transparente del cuerpo para inspeccionar encastres internos"
                className={`px-2 py-1 rounded-[6px] text-[11px] font-medium border flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                  transparentBody
                    ? 'bg-[#EFF6FF] border-[#0B5CAD]/40 text-[#0B5CAD]'
                    : 'bg-white border-[rgba(15,23,42,0.12)] text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Eye className="w-3 h-3" />
                <span>Rayos X</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const next = !animActive;
                  setAnimActive(next);
                  if (next) {
                    setExploded(false);
                    setAnimProgress(0);
                    setAnimPlaying(true);
                  } else {
                    setAnimPlaying(false);
                    setAnimProgress(1);
                  }
                }}
                title="Animación ilustrativa del orden de montaje"
                className={`px-2 py-1 rounded-[6px] text-[11px] font-medium border flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap ${
                  animActive
                    ? 'bg-[#F0FDFA] border-[#0F766E]/40 text-[#0F766E]'
                    : 'bg-white border-[rgba(15,23,42,0.12)] text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Play className="w-3 h-3" />
                <span>Secuencia</span>
              </button>

              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-[6px] bg-white border border-[rgba(15,23,42,0.12)]">
                <button
                  type="button"
                  onClick={() => {
                    setAnimActive(false);
                    setAnimPlaying(false);
                    setExploded((v) => !v);
                  }}
                  className={`flex items-center gap-1 text-[11px] font-medium cursor-pointer whitespace-nowrap ${
                    exploded ? 'text-[#0B5CAD]' : 'text-[#475569] hover:text-[#0F172A]'
                  }`}
                >
                  <Expand className="w-3 h-3" />
                  <span>Explosionar</span>
                </button>
                {exploded && (
                  <input
                    type="range"
                    min={5}
                    max={80}
                    step={1}
                    value={explodeDistance}
                    onChange={(e) => setExplodeDistance(Number(e.target.value))}
                    className="w-14 h-1 bg-[#CBD5E1] rounded appearance-none cursor-pointer accent-[#0B5CAD]"
                  />
                )}
              </div>

              <div className="flex items-center gap-1 px-2 py-0.5 rounded-[6px] bg-white border border-[rgba(15,23,42,0.12)]">
                <Scissors className="w-3 h-3 text-[#B45309]" />
                <select
                  value={clipAxis}
                  onChange={(e) => setClipAxis(e.target.value as 'none' | 'x' | 'y' | 'z')}
                  className="bg-transparent text-[11px] text-[#334155] outline-none cursor-pointer"
                  title="Plano de corte interactivo"
                >
                  <option value="none">Sin corte</option>
                  <option value="x">Corte X</option>
                  <option value="y">Corte Y</option>
                  <option value="z">Corte Z</option>
                </select>
                {clipAxis !== 'none' && (
                  <input
                    type="range"
                    min={0.05}
                    max={0.95}
                    step={0.01}
                    value={clipRatio}
                    onChange={(e) => setClipRatio(Number(e.target.value))}
                    className="w-14 h-1 bg-[#CBD5E1] rounded appearance-none cursor-pointer accent-[#B45309]"
                  />
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowPrintBed((v) => !v)}
                title="Mostrar área de cama de impresión"
                className={`px-2 py-1 rounded-[6px] text-[11px] font-medium border cursor-pointer whitespace-nowrap ${
                  showPrintBed
                    ? 'bg-[#EFF6FF] border-[#0B5CAD]/35 text-[#0B5CAD]'
                    : 'bg-white border-[rgba(15,23,42,0.12)] text-[#64748B]'
                }`}
              >
                Cama
              </button>

              <button
                type="button"
                onClick={() => setShowDimensions((v) => !v)}
                title="Mostrar medidas generales"
                className={`px-2 py-1 rounded-[6px] text-[11px] font-medium border flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                  showDimensions
                    ? 'bg-[#EFF6FF] border-[#0B5CAD]/35 text-[#0B5CAD]'
                    : 'bg-white border-[rgba(15,23,42,0.12)] text-[#64748B]'
                }`}
              >
                <Ruler className="w-3 h-3" />
                <span>Cotas</span>
              </button>
            </>
          )}

          {statusBadge && (
            <button
              type="button"
              onClick={onOpenValidationTab}
              className={`px-2.5 py-1 rounded-[6px] border text-[11px] font-semibold flex items-center gap-1 cursor-pointer whitespace-nowrap ${statusBadge.cls}`}
            >
              {statusBadge.icon}
              <span>{statusBadge.text}</span>
            </button>
          )}
        </div>
      </div>

      {/* Main canvas area */}
      <div className="flex-1 relative min-h-0">
        {!dxfResult ? (
          <div className="w-full h-full bg-[#F4F5F7] flex flex-col items-center justify-center text-center px-6">
            <div className="bg-white border border-[rgba(15,23,42,0.1)] rounded-[14px] p-8 max-w-md shadow-[0_12px_36px_rgba(15,23,42,0.06)] flex flex-col items-center gap-4">
              <MetaPixelLogo variant="inline" size="md" tone="light" appLabel="CORPOREO 3D" />
              <div className="pt-3 border-t border-[rgba(15,23,42,0.08)] space-y-1.5">
                <h2 className="text-[15px] font-semibold text-[#0F172A]">
                  Sin diseño vectorial cargado
                </h2>
                <p className="text-[12.5px] text-[#475569] leading-relaxed">
                  Importá un archivo <span className="font-mono font-medium text-[#0B5CAD]">.DXF</span>{' '}
                  desde el panel izquierdo o elegí uno de los diseños de prueba en el menú{' '}
                  <strong className="font-semibold text-[#0F172A]">Proyecto</strong>.
                </p>
              </div>
            </div>
          </div>
        ) : viewMode === '2d' ? (
          <Dxf2DView dxfResult={dxfResult} generated={generated} />
        ) : generated ? (
          <Canvas
            dpr={[1, 2]}
            gl={{ localClippingEnabled: true }}
            camera={{ fov: 40, near: 0.5, far: 4000, position: [140, -80, 180] }}
            onPointerMissed={() => {
              onSelectComponent(null);
              setSelectedSnapTabId(null);
            }}
          >
            <SceneContent
              generated={generated}
              params={params}
              visibility={visibility}
              isolatedPart={isolatedPart}
              clipAxis={clipAxis}
              clipRatio={clipRatio}
              selectedComponent={selectedComponent}
              selectedSnapTabId={selectedSnapTabId}
              exploded={exploded}
              explodeDistance={explodeDistance}
              transparentBody={transparentBody}
              inspectionMode={inspectionMode}
              animActive={animActive}
              animProgress={animProgress}
              animPlaying={animPlaying}
              onAnimTick={handleAnimTick}
              showPrintBed={showPrintBed}
              showDimensions={showDimensions}
              preset={preset}
              presetVersion={presetVersion}
              onSelectComponent={onSelectComponent}
              onSelectSnapTab={setSelectedSnapTabId}
            />
          </Canvas>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[12px] text-[#8490a3]">
            {isGenerating ? 'Calculando geometría sólida...' : 'Selecciona una letra válida.'}
          </div>
        )}

        {/* General Dimensions HUD Overlay */}
        {generated && showDimensions && (
          <div className="absolute bottom-3 left-3 bg-[#14181F]/92 backdrop-blur-sm border border-[rgba(255,255,255,0.12)] rounded-[8px] px-3 py-2 text-[11px] font-mono tabular-nums text-[#E2E8F0] pointer-events-none flex flex-col gap-0.5">
            <div className="text-[10px] uppercase tracking-wider text-[#94A3B8] font-sans font-semibold mb-0.5">
              {generated.letterName} ·{' '}
              {generated.assemblySystem === 'snap-fit'
                ? '100% Snap-Fit'
                : generated.assemblySystem === 'hybrid'
                  ? 'Híbrido'
                  : 'Mixto Tornillos'}
            </div>
            <div>
              Ancho × Alto:{' '}
              <span className="text-[#7DD3FC]">
                {generated.bbox2D.width.toFixed(1)} × {generated.bbox2D.height.toFixed(1)} mm
              </span>
            </div>
            <div>
              Prof.:{' '}
              <span className="text-[#5EEAD4]">{params.totalDepthMm.toFixed(1)} mm</span>{' '}
              <span className="text-[#94A3B8]">
                (cav. {generated.cavityDepthMm.toFixed(1)} mm)
              </span>
            </div>
            <div className="text-[#CBD5E1]">
              LEDs: <span className="text-[#FDE68A]">{generated.leds.length}</span>
              {generated.snapTabs.length > 0 && (
                <>
                  {' '}
                  · Pestañas: <span className="text-[#67E8F9]">{generated.snapTabs.length}</span>
                </>
              )}
              {generated.screws.length > 0 && (
                <>
                  {' '}
                  · Tornillos: <span className="text-white">{generated.screws.length}</span>
                </>
              )}
            </div>
          </div>
        )}

        {/* Component Isolation Bar */}
        {generated && viewMode === '3d' && (
          <div className="absolute top-3 left-3 flex items-center gap-0.5 p-0.5 rounded-[7px] bg-[#14181F]/90 backdrop-blur-sm border border-[rgba(255,255,255,0.12)] text-[10.5px] font-medium">
            {(
              [
                ['all', 'Todo'],
                ['cuerpo', 'Cuerpo'],
                ['base', 'Base'],
                ['acrilico', 'Acrílico'],
                ...(generated.retainerMesh ? ([['retenedor', 'Retenedor']] as const) : []),
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setIsolatedPart(id)}
                className={`px-2 py-0.5 rounded-[5px] cursor-pointer transition-colors ${
                  isolatedPart === id
                    ? 'bg-[#0B5CAD] text-white'
                    : 'text-[#CBD5E1] hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Snap-Fit Inspection Mode Legend & Selected Tab Inspector */}
        {generated && inspectionMode && viewMode === '3d' && (
          <div className="absolute top-3 right-3 w-64 bg-[#12161d]/95 border border-[#22d3ee]/40 rounded p-2.5 text-[10.5px] text-[#d5e0ef] flex flex-col gap-1.5">
            <div className="flex items-center justify-between font-semibold text-[#67e8f9]">
              <span className="flex items-center gap-1.5">
                <ScanSearch className="w-3.5 h-3.5" />
                MODO INSPECCIÓN ENCASTRES
              </span>
            </div>
            <div className="flex flex-wrap gap-2 text-[9.5px] font-mono text-[#9eb0c7]">
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-[#22d3ee]" /> Pestañas
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-[#c084fc]" /> Alojamientos
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-sm bg-[#f59e0b]" /> Ret. Acrílico
              </span>
              <span className="flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-[#34d399]" /> Contacto
              </span>
            </div>

            {isSnapFit && generated.snapTabs.length > 0 && (
              <>
                <div className="flex items-center gap-1 pt-1 border-t border-[#232b38]">
                  <span className="text-[9.5px] text-[#8fa1b9]">Pestaña:</span>
                  <select
                    value={selectedSnapTabId ?? ''}
                    onChange={(e) => {
                      const val = e.target.value || null;
                      setSelectedSnapTabId(val);
                      if (val) selectPreset('tab-detail');
                    }}
                    className="flex-1 bg-[#181e28] border border-[#2d3646] rounded px-1.5 py-0.5 text-[10px] text-white outline-none"
                  >
                    <option value="">Seleccionar pestaña (clic en esfera)...</option>
                    {generated.snapTabs.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.id} · ε={t.strainPercent.toFixed(2)}%
                      </option>
                    ))}
                  </select>
                </div>

                {selectedTab && (
                  <div className="p-1.5 rounded bg-[#0d1117] border border-[#263042] font-mono text-[9.5px] flex flex-col gap-0.5 text-[#b5c3d6]">
                    <div className="flex justify-between text-[#67e8f9] font-semibold">
                      <span>{selectedTab.id}</span>
                      <span>{selectedTab.adaptedToCurve ? 'Curva adaptada' : 'Tramo recto'}</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Deformación:</span>
                      <span>
                        {selectedTab.strainPercent.toFixed(2)}% / {selectedTab.maxAllowableStrainPercent}%
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Traba / Alojamiento:</span>
                      <span>
                        {selectedTab.retentionHeightMm.toFixed(2)} / {selectedTab.pocketDepthMm.toFixed(2)} mm
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Ángulos (Ent / Lib):</span>
                      <span>
                        {selectedTab.entryAngleDeg}° / {selectedTab.releaseAngleDeg}°
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Holgura:</span>
                      <span>{selectedTab.clearanceMm.toFixed(2)} mm</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectPreset('housing-detail')}
                      className="mt-1 py-1 px-2 rounded bg-[#1d283a] hover:bg-[#27364f] text-[#7DD3FC] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Focus className="w-3 h-3" />
                      <span>Enfocar alojamiento</span>
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* Insertion Illustrative Animation Controls */}
        {generated && animActive && viewMode === '3d' && (
          <div className="absolute bottom-3 right-3 w-72 bg-[#141921]/95 border border-emerald-700/50 rounded p-2.5 text-[10.5px] text-[#d5e0ef] flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-emerald-300">
                Animación Ilustrativa de Montaje
              </span>
              <span className="font-mono text-[10px] text-[#9eb0c7]">
                {Math.round(animProgress * 100)}%
              </span>
            </div>
            <div className="text-[9.5px] text-[#8fa1b9]">
              {animProgress < 0.34
                ? 'Paso 1/3: Acrílico entra desde atrás hacia el labio frontal.'
                : animProgress < 0.66
                  ? 'Paso 2/3: Aro retenedor XY se asienta detrás del acrílico.'
                  : animProgress < 0.99
                    ? 'Paso 3/3: Base + LEDs avanzan por la guía hasta el bloqueo.'
                    : 'Secuencia completa (animación ilustrativa, sin simulación física).'}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  if (animProgress >= 0.99) setAnimProgress(0);
                  setAnimPlaying((p) => !p);
                }}
                className="p-1 rounded bg-[#1e293b] hover:bg-[#2a3950] text-emerald-300 cursor-pointer"
              >
                {animPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={animProgress}
                onChange={(e) => {
                  setAnimPlaying(false);
                  setAnimProgress(Number(e.target.value));
                }}
                className="flex-1 h-1 bg-[#282e38] rounded appearance-none cursor-pointer accent-emerald-400"
              />
              <button
                type="button"
                onClick={() => {
                  setAnimPlaying(false);
                  setAnimProgress(0);
                }}
                title="Reiniciar animación"
                className="p-1 rounded bg-[#1e293b] hover:bg-[#2a3950] text-[#94a3b8] cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Floating Contextual Component Action Bar */}
        {selectedComponent && viewMode === '3d' && (
          <div
            role="toolbar"
            aria-label="Acciones del componente seleccionado"
            className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-white/96 backdrop-blur-sm border border-[rgba(15,23,42,0.14)] rounded-[10px] shadow-[0_12px_28px_rgba(0,0,0,0.28)] px-2.5 py-1.5 flex items-center gap-1.5 text-[11.5px] text-[#0F172A] max-w-[92%] overflow-x-auto no-scrollbar"
          >
            <span className="font-semibold px-1.5 whitespace-nowrap capitalize">
              {selectedComponent}
            </span>
            <span className="h-4 w-px bg-[rgba(15,23,42,0.12)] shrink-0" />
            {onOpenComponentTab && (
              <button
                type="button"
                onClick={() => onOpenComponentTab(selectedComponent)}
                className="px-2 py-1 rounded-[6px] hover:bg-[#F4F5F7] text-[#0B5CAD] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>Editar propiedades</span>
              </button>
            )}
            {isolatablePart && (
              <button
                type="button"
                onClick={() =>
                  setIsolatedPart((cur) => (cur === isolatablePart ? 'all' : isolatablePart))
                }
                className="px-2 py-1 rounded-[6px] hover:bg-[#F4F5F7] text-[#334155] font-medium cursor-pointer whitespace-nowrap"
              >
                {isolatedPart === isolatablePart ? 'Ver todo' : 'Aislar'}
              </button>
            )}
            {onToggleVisibility && (
              <button
                type="button"
                onClick={() => onToggleVisibility(selectedComponent)}
                className="px-2 py-1 rounded-[6px] hover:bg-[#F4F5F7] text-[#334155] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                {visibility[selectedComponent] ? (
                  <>
                    <EyeOff className="w-3 h-3" />
                    <span>Ocultar</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3 h-3" />
                    <span>Mostrar</span>
                  </>
                )}
              </button>
            )}
            {isSnapFit && (
              <button
                type="button"
                onClick={() => setInspectionMode((v) => !v)}
                className="px-2 py-1 rounded-[6px] hover:bg-[#F4F5F7] text-[#334155] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap"
              >
                <ScanSearch className="w-3 h-3" />
                <span>Inspeccionar encastres</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onSelectComponent(null);
                setIsolatedPart('all');
              }}
              aria-label="Deseleccionar"
              className="p-1 rounded-[6px] hover:bg-[#F4F5F7] text-[#64748B] hover:text-[#0F172A] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </main>
  );
};
