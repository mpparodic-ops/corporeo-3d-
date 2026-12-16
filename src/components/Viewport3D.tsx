import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Grid, Line, OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  Expand,
  Eye,
  Layers,
  Maximize2,
  Ruler,
  XCircle,
} from 'lucide-react';
import type {
  CameraPreset,
  ComponentId,
  ComponentVisibility,
  CorporeoParams,
  DxfParseResult,
  GeneratedLetterResult,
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
}

const CameraRig: React.FC<CameraRigProps> = ({ preset, presetVersion, center, radius }) => {
  const { camera } = useThree();
  const controlsRef = useRef<React.ComponentRef<typeof OrbitControls>>(null);

  useEffect(() => {
    const dist = Math.max(120, radius * 2.4);
    const [cx, cy, cz] = center;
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
      case 'isometric':
      default:
        pos = [cx + dist * 0.65, cy - dist * 0.45, cz + dist * 0.75];
        break;
    }

    camera.position.set(pos[0], pos[1], pos[2]);
    camera.up.set(0, 1, 0);
    camera.lookAt(cx, cy, cz);
    if (controlsRef.current) {
      controlsRef.current.target.set(cx, cy, cz);
      controlsRef.current.update();
    }
  }, [preset, presetVersion, center[0], center[1], center[2], radius, camera]);

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableDamping
      dampingFactor={0.08}
      minDistance={15}
      maxDistance={2500}
    />
  );
};

interface SceneContentProps {
  generated: GeneratedLetterResult;
  params: CorporeoParams;
  visibility: ComponentVisibility;
  selectedComponent: ComponentId | null;
  exploded: boolean;
  explodeDistance: number;
  showPrintBed: boolean;
  showDimensions: boolean;
  preset: CameraPreset;
  presetVersion: number;
  onSelectComponent: (comp: ComponentId | null) => void;
}

const SceneContent: React.FC<SceneContentProps> = ({
  generated,
  params,
  visibility,
  selectedComponent,
  exploded,
  explodeDistance,
  showPrintBed,
  showDimensions,
  preset,
  presetVersion,
  onSelectComponent,
}) => {
  const bodyGeo = useManifoldGeometry(generated.bodyMesh);
  const baseGeo = useManifoldGeometry(generated.baseMesh);
  const acrylicGeo = useManifoldGeometry(generated.acrylicMesh);
  const screwGeo = useManifoldGeometry(generated.screwHardwareMesh);

  const cx = generated.bbox2D.width * 0.5;
  const cy = generated.bbox2D.height * 0.5;
  const cz = params.totalDepthMm * 0.5;
  const radius = Math.max(40, Math.hypot(generated.bbox2D.width, generated.bbox2D.height, params.totalDepthMm) * 0.55);

  const exp = exploded ? explodeDistance : 0;

  const bedHalfW = params.bedWidthMm * 0.5;
  const bedHalfD = params.bedDepthMm * 0.5;

  return (
    <>
      <color attach="background" args={['#101317']} />
      <ambientLight intensity={0.55} />
      <directionalLight position={[180, 220, 260]} intensity={1.15} />
      <directionalLight position={[-180, -140, -160]} intensity={0.45} color="#93c5fd" />
      <hemisphereLight args={['#dce7f7', '#1e2430', 0.35]} />

      <CameraRig preset={preset} presetVersion={presetVersion} center={[cx, cy, cz]} radius={radius} />

      {/* Reference grid in XY plane behind/below assembly */}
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

      {/* Overall dimensions bounding box lines */}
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
      {visibility.cuerpo && bodyGeo && (
        <mesh
          geometry={bodyGeo}
          onClick={(e) => {
            e.stopPropagation();
            onSelectComponent(selectedComponent === 'cuerpo' ? null : 'cuerpo');
          }}
        >
          <meshStandardMaterial
            color={selectedComponent === 'cuerpo' ? '#60a5fa' : '#4b5563'}
            roughness={0.42}
            metalness={0.18}
            emissive={selectedComponent === 'cuerpo' ? '#1d4ed8' : '#000000'}
            emissiveIntensity={selectedComponent === 'cuerpo' ? 0.28 : 0}
          />
        </mesh>
      )}

      {/* Base posterior */}
      {visibility.base && baseGeo && (
        <mesh
          geometry={baseGeo}
          position={[0, 0, -exp]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectComponent(selectedComponent === 'base' ? null : 'base');
          }}
        >
          <meshStandardMaterial
            color={selectedComponent === 'base' ? '#93c5fd' : '#2563eb'}
            roughness={0.48}
            metalness={0.15}
            emissive={selectedComponent === 'base' ? '#1e40af' : '#000000'}
            emissiveIntensity={selectedComponent === 'base' ? 0.25 : 0}
          />
        </mesh>
      )}

      {/* Acrílico frontal (referencia visual translúcida) */}
      {visibility.acrilico && acrylicGeo && (
        <mesh
          geometry={acrylicGeo}
          position={[0, 0, exp * 0.9]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectComponent(selectedComponent === 'acrilico' ? null : 'acrilico');
          }}
        >
          <meshPhysicalMaterial
            color={selectedComponent === 'acrilico' ? '#bae6fd' : '#f1f5f9'}
            transparent
            opacity={0.72}
            roughness={0.22}
            metalness={0.0}
            emissive="#e2e8f0"
            emissiveIntensity={visibility.leds && generated.leds.length > 0 ? 0.14 : 0.02}
          />
        </mesh>
      )}

      {/* Tornillería */}
      {visibility.tornillos && screwGeo && (
        <mesh
          geometry={screwGeo}
          position={[0, 0, params.fasteningMode === 'axial-rear' ? -exp * 1.35 : -exp * 0.35]}
          onClick={(e) => {
            e.stopPropagation();
            onSelectComponent(selectedComponent === 'tornillos' ? null : 'tornillos');
          }}
        >
          <meshStandardMaterial
            color={selectedComponent === 'tornillos' ? '#fbbf24' : '#cbd5e1'}
            roughness={0.25}
            metalness={0.85}
          />
        </mesh>
      )}

      {/* Módulos LED */}
      {visibility.leds && generated.leds.length > 0 && (
        <group position={[0, 0, -exp * 0.55]}>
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
    <div className="w-full h-full bg-[#0e1115] flex flex-col items-center justify-center p-4 overflow-hidden">
      <div className="w-full h-full border border-[#242a34] rounded bg-[#12151b] relative flex items-center justify-center">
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

          {/* Screw bosses */}
          {generated?.screws.map((sc) => (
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

          {/* Open chains warning visualization (if no letters or raw view) */}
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
        <div className="absolute bottom-3 right-3 bg-[#16191e]/92 border border-[#282f3b] rounded px-2.5 py-1.5 text-[10px] text-[#b4c0d1] flex flex-wrap gap-2.5 max-w-md justify-end">
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-[#3b82f6]" /> Contorno DXF
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-0.5 bg-[#10b981]" /> Corte Acrílico
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#facc15]/40 border border-[#facc15]" /> Módulos LED
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-[#f59e0b]/40 border border-[#f59e0b]" /> Tornillos
          </span>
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
}) => {
  const [viewMode, setViewMode] = useState<'3d' | '2d'>('3d');
  const [preset, setPreset] = useState<CameraPreset>('isometric');
  const [presetVersion, setPresetVersion] = useState(0);
  const [exploded, setExploded] = useState(false);
  const [explodeDistance, setExplodeDistance] = useState(28);
  const [showPrintBed, setShowPrintBed] = useState(true);
  const [showDimensions, setShowDimensions] = useState(true);

  const selectPreset = (p: CameraPreset) => {
    setPreset(p);
    setPresetVersion((v) => v + 1);
  };

  const statusBadge = generated
    ? {
        green: {
          cls: 'bg-emerald-950/60 border-emerald-700/60 text-emerald-300',
          icon: <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />,
          text: 'Validado',
        },
        yellow: {
          cls: 'bg-amber-950/60 border-amber-700/60 text-amber-300',
          icon: <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />,
          text: 'Advertencias',
        },
        red: {
          cls: 'bg-rose-950/70 border-rose-700/70 text-rose-300',
          icon: <XCircle className="w-3.5 h-3.5 text-rose-400" />,
          text: 'Error crítico',
        },
      }[generated.overallStatus]
    : null;

  return (
    <main className="flex-1 flex flex-col min-w-0 bg-[#101317] relative overflow-hidden">
      {/* Viewport toolbar */}
      <div className="min-h-10 py-1 bg-[#16191e]/95 border-b border-[#272c35] px-2.5 flex flex-wrap items-center justify-between gap-1.5 shrink-0 select-none">
        <div className="flex items-center gap-1.5">
          {/* 3D / 2D Toggle */}
          <div className="flex rounded bg-[#111419] border border-[#282e39] p-0.5">
            <button
              type="button"
              onClick={() => setViewMode('3d')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                viewMode === '3d' ? 'bg-[#2563eb] text-white' : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              <Box className="w-3 h-3" />
              <span>3D</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('2d')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium flex items-center gap-1 cursor-pointer ${
                viewMode === '2d' ? 'bg-[#2563eb] text-white' : 'text-[#94a3b8] hover:text-white'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>2D DXF</span>
            </button>
          </div>

          {viewMode === '3d' && (
            <div className="flex items-center gap-0.5 ml-1">
              {(
                [
                  ['isometric', 'Iso'],
                  ['front', 'Frontal'],
                  ['back', 'Posterior'],
                  ['top', 'Superior'],
                  ['side', 'Lateral'],
                ] as Array<[CameraPreset, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => selectPreset(id)}
                  className={`px-2 py-1 rounded text-[10px] font-medium cursor-pointer ${
                    preset === id
                      ? 'bg-[#212938] text-[#60a5fa] border border-[#3b82f6]/40'
                      : 'text-[#8e9aad] hover:text-[#e2e8f0] hover:bg-[#1e232b]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2">
          {viewMode === '3d' && (
            <>
              {/* Exploded view toggle + slider */}
              <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#111419] border border-[#282e39]">
                <button
                  type="button"
                  onClick={() => setExploded((v) => !v)}
                  className={`flex items-center gap-1 text-[11px] font-medium cursor-pointer ${
                    exploded ? 'text-[#60a5fa]' : 'text-[#94a3b8] hover:text-white'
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
                    className="w-14 h-1 bg-[#282e38] rounded appearance-none cursor-pointer accent-[#3b82f6]"
                  />
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowPrintBed((v) => !v)}
                title="Mostrar área de cama de impresión"
                className={`px-2 py-1 rounded text-[10px] font-medium border cursor-pointer ${
                  showPrintBed
                    ? 'bg-[#1d2432] border-[#3b82f6]/40 text-[#93c5fd]'
                    : 'bg-transparent border-[#282e39] text-[#7c889b]'
                }`}
              >
                Cama
              </button>

              <button
                type="button"
                onClick={() => setShowDimensions((v) => !v)}
                title="Mostrar medidas generales"
                className={`px-2 py-1 rounded text-[10px] font-medium border flex items-center gap-1 cursor-pointer ${
                  showDimensions
                    ? 'bg-[#1d2432] border-[#3b82f6]/40 text-[#93c5fd]'
                    : 'bg-transparent border-[#282e39] text-[#7c889b]'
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
              className={`px-2 py-0.5 rounded border text-[10px] font-semibold flex items-center gap-1 cursor-pointer ${statusBadge.cls}`}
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
          <div className="w-full h-full flex flex-col items-center justify-center text-center px-6">
            <div className="w-12 h-12 rounded-lg bg-[#191d24] border border-[#2a303b] flex items-center justify-center mb-3">
              <Maximize2 className="w-6 h-6 text-[#60a5fa]" />
            </div>
            <h2 className="text-[14px] font-semibold text-[#e2e8f0] mb-1">
              Sin diseño vectorial cargado
            </h2>
            <p className="text-[12px] text-[#7e8a9c] max-w-md leading-relaxed">
              Importa un archivo <span className="font-mono text-[#93c5fd]">.DXF</span> desde el panel
              izquierdo o elige uno de los DXF de prueba en la barra superior para generar el cuerpo,
              rebaje de acrílico, base desmontable, tornillería y distribución LED.
            </p>
          </div>
        ) : viewMode === '2d' ? (
          <Dxf2DView dxfResult={dxfResult} generated={generated} />
        ) : generated ? (
          <Canvas
            dpr={[1, 2]}
            camera={{ fov: 40, near: 0.5, far: 4000, position: [140, -80, 180] }}
            onPointerMissed={() => onSelectComponent(null)}
          >
            <SceneContent
              generated={generated}
              params={params}
              visibility={visibility}
              selectedComponent={selectedComponent}
              exploded={exploded}
              explodeDistance={explodeDistance}
              showPrintBed={showPrintBed}
              showDimensions={showDimensions}
              preset={preset}
              presetVersion={presetVersion}
              onSelectComponent={onSelectComponent}
            />
          </Canvas>
        ) : (
          <div className="w-full h-full flex items-center justify-center text-[12px] text-[#8490a3]">
            {isGenerating ? 'Calculando geometría sólida...' : 'Selecciona una letra válida.'}
          </div>
        )}

        {/* General Dimensions HUD Overlay */}
        {generated && showDimensions && (
          <div className="absolute bottom-3 left-3 bg-[#15181e]/90 border border-[#282e39] rounded px-3 py-2 text-[11px] font-mono text-[#cbd5e1] pointer-events-none flex flex-col gap-0.5">
            <div className="text-[10px] uppercase tracking-wider text-[#7c8aa0] font-sans font-semibold mb-0.5">
              Medidas Reales ({generated.letterName})
            </div>
            <div>
              Ancho × Alto:{' '}
              <span className="text-[#60a5fa]">
                {generated.bbox2D.width.toFixed(1)} × {generated.bbox2D.height.toFixed(1)} mm
              </span>
            </div>
            <div>
              Profundidad total:{' '}
              <span className="text-emerald-400">{params.totalDepthMm.toFixed(1)} mm</span>{' '}
              <span className="text-[#768295]">
                (cavidad {generated.cavityDepthMm.toFixed(1)} mm)
              </span>
            </div>
            <div>
              LEDs: <span className="text-amber-300">{generated.leds.length}</span> · Tornillos:{' '}
              <span className="text-[#e2e8f0]">{generated.screws.length}</span>
            </div>
          </div>
        )}

        {/* Selected Component HUD */}
        {selectedComponent && (
          <div className="absolute top-3 left-3 bg-[#15181e]/92 border border-[#3b82f6]/50 rounded px-2.5 py-1.5 text-[11px] text-[#dbeafe] flex items-center gap-2">
            <Eye className="w-3.5 h-3.5 text-[#60a5fa]" />
            <span>
              Seleccionado: <strong className="uppercase">{selectedComponent}</strong>
            </span>
          </div>
        )}
      </div>
    </main>
  );
};
