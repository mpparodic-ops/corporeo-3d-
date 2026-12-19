import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { ContactShadows, Grid, OrbitControls } from '@react-three/drei';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import * as THREE from 'three';
import {
  bundleImagesToZip,
  drawCaptionBar,
  exportAnimationGif,
  exportAnimationMp4OrWebm,
  exportPngSequenceZip,
  exportStillBytes,
  type VideoExportResult,
} from '../cad/animationExporter';
import { evaluateAssemblyAt } from '../cad/assemblySequence';
import {
  createFdmLayerBumpTexture,
  createPlasterWallTexture,
  createSoftGlowTexture,
  createStudioEnvironmentTexture,
  detectSoftwareWebGL,
  getAcrylicMaterialParams,
  getBodyMaterialParams,
  getScenarioColors,
  ledTempToHex,
} from '../cad/studioMaterials';
import { sanitizeFilePrefix } from '../cad/threeMfExporter';
import type {
  CorporeoParams,
  GeneratedLetterResult,
  TransferableMeshData,
  Vec3,
} from '../types/corporeo';
import type {
  AnimationExportSettings,
  AssemblyFrameState,
  AssemblyLabelAnchor,
  AssemblySequencePlan,
  StillExportSettings,
  StudioCameraPreset,
  StudioRenderSettings,
  StudioSubTab,
} from '../types/studio';
import { MetaPixelLogo } from './ui/MetaPixelLogo';

export interface StudioViewportHandle {
  setCameraPreset: (preset: StudioCameraPreset) => void;
  getCurrentCameraState: () => { position: Vec3; target: Vec3; fovDeg: number } | null;
  applyCameraState: (position: Vec3, target: Vec3, fovDeg: number) => void;
  exportStill: (settings: StillExportSettings) => Promise<{
    bytes: Uint8Array;
    fileName: string;
    mimeType: string;
  }>;
  exportMultiAngle: (settings: StillExportSettings) => Promise<{
    bytes: Uint8Array;
    fileName: string;
    mimeType: string;
  }>;
  exportAnimation: (
    settings: AnimationExportSettings,
    onProgress: (fraction: number, status: string) => void
  ) => Promise<VideoExportResult>;
}

interface StudioViewportProps {
  generated: GeneratedLetterResult | null;
  params: CorporeoParams;
  plan: AssemblySequencePlan | null;
  subTab: StudioSubTab;
  progress: number;
  isPlaying: boolean;
  exploded: boolean;
  settings: StudioRenderSettings;
  onFrameState?: (state: AssemblyFrameState | null) => void;
}

function buildGeometry(mesh: TransferableMeshData | null): THREE.BufferGeometry | null {
  if (!mesh || mesh.triangleCount === 0 || mesh.positions.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(mesh.positions, 3));
  geo.setIndex(new THREE.BufferAttribute(mesh.indices, 1));
  if (mesh.normals && mesh.normals.length === mesh.positions.length) {
    geo.setAttribute('normal', new THREE.BufferAttribute(mesh.normals, 3));
  } else {
    geo.computeVertexNormals();
  }
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

function getCameraCoordsForPreset(
  preset: StudioCameraPreset,
  maxDim: number,
  depth: number
): { pos: Vec3; target: Vec3 } {
  const dist = Math.max(150, maxDim * 2.15 + depth * 1.4);
  switch (preset) {
    case 'front':
      return { pos: [0, 0, dist * 1.05], target: [0, 0, 0] };
    case 'side':
      return { pos: [dist * 0.95, maxDim * 0.08, dist * 0.25], target: [0, 0, -depth * 0.25] };
    case 'top':
      return { pos: [0, dist * 1.05, dist * 0.16], target: [0, 0, -depth * 0.25] };
    case 'isometric':
      return { pos: [dist * 0.68, dist * 0.56, dist * 0.68], target: [0, 0, -depth * 0.15] };
    case 'detail':
      return {
        pos: [maxDim * 0.52, -maxDim * 0.12, Math.max(95, depth * 2.1)],
        target: [maxDim * 0.12, 0, -depth * 0.1],
      };
    case 'three-quarter':
    default:
      return { pos: [dist * 0.52, dist * 0.26, dist * 0.88], target: [0, 0, -depth * 0.1] };
  }
}

interface ProjectedLabel {
  id: string;
  title: string;
  detail: string;
  x: number;
  y: number;
  confidence: 'exacto' | 'aproximado';
}

interface StudioSceneProps {
  generated: GeneratedLetterResult;
  params: CorporeoParams;
  plan: AssemblySequencePlan;
  subTab: StudioSubTab;
  progress: number;
  exploded: boolean;
  settings: StudioRenderSettings;
  isSoftwareGl: boolean;
  onProjectedLabels: (labels: ProjectedLabel[]) => void;
  onFrameState?: (state: AssemblyFrameState | null) => void;
  sceneApiRef: React.MutableRefObject<StudioSceneApi | null>;
}

interface StudioSceneApi {
  setCameraPreset: (preset: StudioCameraPreset) => void;
  getCurrentCameraState: () => { position: Vec3; target: Vec3; fovDeg: number };
  applyCameraState: (position: Vec3, target: Vec3, fovDeg: number) => void;
  renderAt: (
    targetW: number,
    targetH: number,
    ctx: CanvasRenderingContext2D,
    opts: {
      overrideProgress?: number;
      overrideExploded?: boolean;
      overridePreset?: StudioCameraPreset | 'current';
      includeLabels?: boolean;
      includeCaptions?: boolean;
      captionText?: { badge: string; title: string; subtitle?: string; confidence?: string };
      photoMode?: boolean;
    }
  ) => void;
}

const StudioSceneContent: React.FC<StudioSceneProps> = ({
  generated,
  params,
  plan,
  subTab,
  progress,
  exploded,
  settings,
  isSoftwareGl,
  onProjectedLabels,
  onFrameState,
  sceneApiRef,
}) => {
  const { gl, scene, camera, size } = useThree();
  const controlsRef = useRef<OrbitControlsImpl | null>(null);
  const rootRef = useRef<THREE.Group>(null);
  const bodyRef = useRef<THREE.Group>(null);
  const baseRef = useRef<THREE.Group>(null);
  const acrylicRef = useRef<THREE.Group>(null);
  const retainerRef = useRef<THREE.Group>(null);
  const snapHighlightRef = useRef<THREE.Mesh>(null);
  const ledGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const screwGroupRefs = useRef<Array<THREE.Group | null>>([]);
  const ledLightRef = useRef<THREE.PointLight>(null);
  const wallGlowRef = useRef<THREE.Mesh>(null);

  const lastLabelUpdateRef = useRef(0);
  const latestFrameRef = useRef<AssemblyFrameState | null>(null);
  const didInitCameraRef = useRef(false);

  // Center letter at world origin so shadows, walls, and orbits align accurately
  const letterCenter = useMemo<Vec3>(() => {
    const cx = (generated.bbox2D.minX + generated.bbox2D.maxX) * 0.5;
    const cy = (generated.bbox2D.minY + generated.bbox2D.maxY) * 0.5;
    const cz = Math.max(0, params.totalDepthMm * 0.5);
    return [cx, cy, cz];
  }, [generated.bbox2D, params.totalDepthMm]);

  const maxDim = useMemo(
    () => Math.max(generated.bbox2D.width || 100, generated.bbox2D.height || 100, 60),
    [generated.bbox2D]
  );

  // Build GPU geometries strictly from generated CAD mesh buffers
  const geometries = useMemo(() => {
    return {
      body: buildGeometry(generated.bodyMesh),
      base: buildGeometry(generated.baseMesh),
      acrylic: buildGeometry(generated.acrylicMesh),
      retainer: buildGeometry(generated.retainerMesh),
      snapTabs: buildGeometry(generated.snapTabsHighlightMesh),
    };
  }, [
    generated.bodyMesh,
    generated.baseMesh,
    generated.acrylicMesh,
    generated.retainerMesh,
    generated.snapTabsHighlightMesh,
  ]);

  useEffect(() => {
    return () => {
      geometries.body?.dispose();
      geometries.base?.dispose();
      geometries.acrylic?.dispose();
      geometries.retainer?.dispose();
      geometries.snapTabs?.dispose();
    };
  }, [geometries]);

  // Procedural studio reflection environment (zero external HDRI)
  useEffect(() => {
    const env = createStudioEnvironmentTexture(gl);
    scene.environment = env.texture;
    return () => {
      scene.environment = null;
      env.dispose();
    };
  }, [gl, scene]);

  // Procedural textures (FDM layer lines, plaster wall, LED wall glow)
  const textures = useMemo(() => {
    return {
      fdmBump: createFdmLayerBumpTexture(params.layerHeightMm),
      wall: createPlasterWallTexture(settings.wallColor),
      glow: createSoftGlowTexture(),
    };
  }, [params.layerHeightMm, settings.wallColor]);

  useEffect(() => {
    return () => {
      textures.fdmBump?.dispose();
      textures.wall?.dispose();
      textures.glow?.dispose();
    };
  }, [textures]);

  const scenarioPalette = useMemo(
    () => getScenarioColors(settings.scenario, settings.bgTone),
    [settings.scenario, settings.bgTone]
  );

  const ledColorHex = useMemo(
    () => ledTempToHex(settings.ledTempPreset, settings.ledCustomColor),
    [settings.ledTempPreset, settings.ledCustomColor]
  );

  const bodyMatParams = useMemo(
    () => getBodyMaterialParams(params.printMaterial, settings.bodyFinish, settings.bodyColor),
    [params.printMaterial, settings.bodyFinish, settings.bodyColor]
  );

  const baseMatParams = useMemo(
    () => getBodyMaterialParams(params.printMaterial, settings.baseFinish, settings.baseColor),
    [params.printMaterial, settings.baseFinish, settings.baseColor]
  );

  // Sync camera FOV dynamically
  useEffect(() => {
    if (camera instanceof THREE.PerspectiveCamera) {
      camera.fov = settings.fovDeg;
      camera.updateProjectionMatrix();
    }
  }, [camera, settings.fovDeg]);

  // Position camera when switching letter or preset
  const applyPreset = useMemo(() => {
    return (preset: StudioCameraPreset) => {
      const { pos, target } = getCameraCoordsForPreset(preset, maxDim, params.totalDepthMm);
      camera.position.set(pos[0], pos[1], pos[2]);
      if (controlsRef.current) {
        controlsRef.current.target.set(target[0], target[1], target[2]);
        controlsRef.current.update();
      } else {
        camera.lookAt(target[0], target[1], target[2]);
      }
    };
  }, [camera, maxDim, params.totalDepthMm]);

  useEffect(() => {
    if (!didInitCameraRef.current) {
      applyPreset(settings.cameraPreset);
      didInitCameraRef.current = true;
    }
  }, [applyPreset, settings.cameraPreset]);

  useEffect(() => {
    applyPreset(settings.cameraPreset);
  }, [generated.letterId, settings.cameraPreset, applyPreset]);

  const hasRealLeds = generated.leds.length > 0;
  const isPhotoMode = subTab === 'foto';

  // Helper that applies transforms to all refs synchronously (used both by useFrame and frame-exact export)
  const applyTransforms = (
    p: number,
    exp: boolean,
    forcePhotoPose: boolean
  ): { frame: AssemblyFrameState; ledPower: number } => {
    const frame = forcePhotoPose
      ? evaluateAssemblyAt(plan, generated, params, 1, false)
      : evaluateAssemblyAt(plan, generated, params, p, exp);
    latestFrameRef.current = frame;

    if (rootRef.current) {
      const yawRad =
        forcePhotoPose || exp || subTab === 'foto'
          ? 0
          : THREE.MathUtils.degToRad(frame.orbitYawOffsetDeg);
      rootRef.current.rotation.y = yawRad;
    }

    if (bodyRef.current) {
      bodyRef.current.position.set(
        frame.bodyOffset[0],
        frame.bodyOffset[1],
        frame.bodyOffset[2]
      );
    }
    if (baseRef.current) {
      baseRef.current.position.set(
        frame.baseOffset[0],
        frame.baseOffset[1],
        frame.baseOffset[2]
      );
      baseRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.name === 'base_mesh') {
          const mat = obj.material as THREE.MeshPhysicalMaterial;
          mat.emissive.set(frame.baseHighlightFactor > 0.02 ? '#2563eb' : '#000000');
          mat.emissiveIntensity = frame.baseHighlightFactor * 0.35;
        }
      });
    }
    if (acrylicRef.current) {
      acrylicRef.current.position.set(
        frame.acrylicOffset[0],
        frame.acrylicOffset[1],
        frame.acrylicOffset[2]
      );
    }
    if (retainerRef.current) {
      retainerRef.current.position.set(
        frame.retainerOffset[0],
        frame.retainerOffset[1],
        frame.retainerOffset[2]
      );
    }
    if (snapHighlightRef.current) {
      const mat = snapHighlightRef.current.material as THREE.MeshStandardMaterial;
      const show = frame.snapTabFlexFactor > 0.03 || frame.baseHighlightFactor > 0.08;
      snapHighlightRef.current.visible = show;
      mat.emissiveIntensity = 0.25 + frame.snapTabFlexFactor * 1.1 + frame.baseHighlightFactor * 0.5;
    }

    for (let i = 0; i < generated.leds.length; i++) {
      const grp = ledGroupRefs.current[i];
      if (!grp) continue;
      const l = generated.leds[i];
      const off = frame.ledOffsets[i] ?? [0, 0, 0];
      grp.position.set(l.center[0] + off[0], l.center[1] + off[1], l.zBase + off[2]);
    }

    for (let i = 0; i < generated.screws.length; i++) {
      const grp = screwGroupRefs.current[i];
      if (!grp) continue;
      const sc = generated.screws[i];
      const off = frame.screwOffsets[i] ?? [0, 0, 0];
      grp.position.set(
        sc.position[0] + off[0],
        sc.position[1] + off[1],
        sc.position[2] + off[2]
      );
    }

    const effectiveLedPower =
      hasRealLeds && settings.ledsEnabled
        ? forcePhotoPose
          ? settings.ledIntensity
          : frame.ledPowerFactor * settings.ledIntensity
        : 0;

    // Update acrylic emissive smoothly without re-mounting materials
    if (acrylicRef.current) {
      acrylicRef.current.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.name === 'acrylic_mesh') {
          const mat = obj.material as THREE.MeshPhysicalMaterial;
          const acParams = getAcrylicMaterialParams(
            settings.acrylicStyle,
            settings.acrylicColor,
            effectiveLedPower > 0.01,
            ledColorHex,
            effectiveLedPower,
            settings.acrylicDiffusion
          );
          mat.emissive.set(acParams.emissiveColor);
          mat.emissiveIntensity = acParams.emissiveIntensity;
        }
      });
    }

    // Update LED module chip emissives
    for (let i = 0; i < generated.leds.length; i++) {
      const grp = ledGroupRefs.current[i];
      if (!grp) continue;
      grp.traverse((obj) => {
        if (obj instanceof THREE.Mesh && obj.name === 'led_die') {
          const mat = obj.material as THREE.MeshStandardMaterial;
          mat.color.set(effectiveLedPower > 0.02 ? ledColorHex : '#e2e8f0');
          mat.emissive.set(effectiveLedPower > 0.02 ? ledColorHex : '#000000');
          mat.emissiveIntensity = effectiveLedPower * 1.4;
        }
      });
    }

    if (ledLightRef.current) {
      ledLightRef.current.color.set(ledColorHex);
      ledLightRef.current.intensity = effectiveLedPower * maxDim * 4.5;
    }

    if (wallGlowRef.current) {
      const mat = wallGlowRef.current.material as THREE.MeshBasicMaterial;
      wallGlowRef.current.visible = settings.scenario === 'wall' && effectiveLedPower > 0.02;
      mat.color.set(ledColorHex);
      mat.opacity = Math.min(0.45, effectiveLedPower * 0.28);
    }

    return { frame, ledPower: effectiveLedPower };
  };

  // Helper to project 3D anchors into screen pixels for both HTML pins & exported video frames
  const projectLabels = (
    anchors: AssemblyLabelAnchor[],
    viewW: number,
    viewH: number
  ): ProjectedLabel[] => {
    const out: ProjectedLabel[] = [];
    const v = new THREE.Vector3();
    for (const a of anchors) {
      v.set(
        a.position[0] - letterCenter[0],
        a.position[1] - letterCenter[1],
        a.position[2] - letterCenter[2]
      );
      if (rootRef.current) {
        rootRef.current.localToWorld(v);
      }
      v.project(camera);
      if (v.z >= -1 && v.z <= 1) {
        out.push({
          id: a.id,
          title: a.title,
          detail: a.detail,
          x: (v.x * 0.5 + 0.5) * viewW,
          y: (-v.y * 0.5 + 0.5) * viewH,
          confidence: a.confidence,
        });
      }
    }
    return out;
  };

  // Live animation frame update
  useFrame((state) => {
    const { frame } = applyTransforms(progress, exploded, isPhotoMode);
    const now = state.clock.elapsedTime;
    if (now - lastLabelUpdateRef.current > 0.05) {
      lastLabelUpdateRef.current = now;
      onFrameState?.(frame);
      if (!isPhotoMode && settings.showLabels) {
        onProjectedLabels(projectLabels(frame.labels, size.width, size.height));
      } else {
        onProjectedLabels([]);
      }
    }
  });

  // Expose imperative exact-frame capture handle for MP4 / GIF / PNG ZIP / high-res still export
  useEffect(() => {
    sceneApiRef.current = {
      setCameraPreset: applyPreset,
      getCurrentCameraState: () => ({
        position: [camera.position.x, camera.position.y, camera.position.z],
        target: controlsRef.current
          ? [
              controlsRef.current.target.x,
              controlsRef.current.target.y,
              controlsRef.current.target.z,
            ]
          : [0, 0, 0],
        fovDeg: camera instanceof THREE.PerspectiveCamera ? camera.fov : 35,
      }),
      applyCameraState: (pos, target, fov) => {
        camera.position.set(pos[0], pos[1], pos[2]);
        if (camera instanceof THREE.PerspectiveCamera) {
          camera.fov = fov;
          camera.updateProjectionMatrix();
        }
        if (controlsRef.current) {
          controlsRef.current.target.set(target[0], target[1], target[2]);
          controlsRef.current.update();
        }
      },
      renderAt: (targetW, targetH, ctx, opts) => {
        const prevSize = new THREE.Vector2();
        gl.getSize(prevSize);
        const prevDpr = gl.getPixelRatio();
        const prevCamPos = camera.position.clone();
        const prevTarget = controlsRef.current ? controlsRef.current.target.clone() : new THREE.Vector3();
        const prevAspect = camera instanceof THREE.PerspectiveCamera ? camera.aspect : 1;

        try {
          if (opts.overridePreset && opts.overridePreset !== 'current') {
            applyPreset(opts.overridePreset);
          }

          gl.setPixelRatio(1);
          gl.setSize(targetW, targetH, false);
          if (camera instanceof THREE.PerspectiveCamera) {
            camera.aspect = targetW / targetH;
            camera.updateProjectionMatrix();
          }

          const { frame } = applyTransforms(
            opts.overrideProgress ?? progress,
            opts.overrideExploded ?? exploded,
            Boolean(opts.photoMode)
          );

          // Render frame synchronously straight onto gl.domElement
          gl.render(scene, camera);

          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(gl.domElement, 0, 0, targetW, targetH);

          // Draw subtle projected technical labels if enabled
          if (opts.includeLabels && !opts.photoMode) {
            const labels = projectLabels(frame.labels, targetW, targetH);
            const fontSize = Math.max(10, Math.round(targetH * 0.016));
            ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
            ctx.textBaseline = 'middle';
            for (const lb of labels) {
              if (lb.x < 16 || lb.x > targetW - 16 || lb.y < 16 || lb.y > targetH - 64) continue;
              const tw = ctx.measureText(lb.title).width + 18;
              const th = fontSize + 10;
              const bx = Math.min(targetW - tw - 8, Math.max(8, lb.x - tw * 0.5));
              const by = Math.max(8, lb.y - th - 6);

              ctx.fillStyle = 'rgba(15, 19, 26, 0.84)';
              ctx.strokeStyle =
                lb.confidence === 'aproximado'
                  ? 'rgba(245, 158, 11, 0.7)'
                  : 'rgba(96, 165, 250, 0.7)';
              ctx.lineWidth = 1.25;
              ctx.beginPath();
              ctx.roundRect(bx, by, tw, th, 4);
              ctx.fill();
              ctx.stroke();

              ctx.fillStyle = '#f1f5f9';
              ctx.fillText(lb.title, bx + 9, by + th * 0.5 + 0.5);

              ctx.fillStyle = lb.confidence === 'aproximado' ? '#fbbf24' : '#60a5fa';
              ctx.beginPath();
              ctx.arc(lb.x, lb.y, 3.2, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          if (opts.includeCaptions) {
            if (opts.captionText) {
              drawCaptionBar(
                ctx,
                targetW,
                targetH,
                opts.captionText.badge,
                opts.captionText.title,
                opts.captionText.subtitle,
                opts.captionText.confidence
              );
            } else if (!opts.photoMode) {
              drawCaptionBar(
                ctx,
                targetW,
                targetH,
                `ETAPA ${frame.activeStage.index}/${plan.stages.length}`,
                frame.activeStage.title,
                frame.activeStage.description.slice(0, 96),
                frame.activeStage.confidence === 'exacto'
                  ? 'Trayectoria geométrica exacta'
                  : 'Secuencia visual aproximada'
              );
            }
          }
        } finally {
          gl.setPixelRatio(prevDpr);
          gl.setSize(prevSize.x, prevSize.y, false);
          camera.position.copy(prevCamPos);
          if (controlsRef.current) {
            controlsRef.current.target.copy(prevTarget);
            controlsRef.current.update();
          }
          if (camera instanceof THREE.PerspectiveCamera) {
            camera.aspect = prevAspect;
            camera.updateProjectionMatrix();
          }
          applyTransforms(progress, exploded, isPhotoMode);
          gl.render(scene, camera);
        }
      },
    };
  });

  // Base acrylic material (emissive updated dynamically in applyTransforms)
  const acrylicBase = useMemo(
    () =>
      getAcrylicMaterialParams(
        settings.acrylicStyle,
        settings.acrylicColor,
        hasRealLeds && settings.ledsEnabled,
        ledColorHex,
        settings.ledIntensity,
        settings.acrylicDiffusion
      ),
    [
      settings.acrylicStyle,
      settings.acrylicColor,
      settings.ledsEnabled,
      settings.ledIntensity,
      settings.acrylicDiffusion,
      hasRealLeds,
      ledColorHex,
    ]
  );

  // Use simple opacity fallback on software WebGL so transparent acrylic doesn't stall SwiftShader
  const effectiveTransmission = isSoftwareGl ? 0 : acrylicBase.transmission;
  const floorY = -generated.bbox2D.height * 0.5 - Math.max(8, maxDim * 0.06);
  const standoffMm = Math.max(10, Math.min(22, params.totalDepthMm * 0.3));
  const wallZ = -letterCenter[2] - standoffMm;
  const shadowSize = maxDim * 2.4;

  return (
    <>
      <color attach="background" args={[scenarioPalette.background]} />
      <fog
        attach="fog"
        args={[
          scenarioPalette.background,
          maxDim * scenarioPalette.fogNearFactor,
          maxDim * scenarioPalette.fogFarFactor,
        ]}
      />

      {/* Studio Rig Lighting */}
      <ambientLight intensity={scenarioPalette.ambientIntensity} />
      <hemisphereLight
        args={[
          settings.scenario === 'commercial' ? '#dbeafe' : '#ffffff',
          settings.scenario === 'wall' ? '#8c857b' : '#262b35',
          settings.scenario === 'studio-neutral' && settings.bgTone === 'white' ? 0.55 : 0.35,
        ]}
      />
      <directionalLight
        position={[maxDim * 1.4, maxDim * 1.65, maxDim * 1.8]}
        intensity={scenarioPalette.keyIntensity}
        castShadow={!isSoftwareGl}
        shadow-mapSize-width={isSoftwareGl ? 1024 : 2048}
        shadow-mapSize-height={isSoftwareGl ? 1024 : 2048}
        shadow-camera-left={-shadowSize}
        shadow-camera-right={shadowSize}
        shadow-camera-top={shadowSize}
        shadow-camera-bottom={-shadowSize}
        shadow-camera-near={10}
        shadow-camera-far={maxDim * 9}
        shadow-bias={-0.0005}
        shadow-normalBias={0.35}
      />
      <directionalLight
        position={[-maxDim * 1.6, maxDim * 0.85, -maxDim * 0.9]}
        intensity={scenarioPalette.rimIntensity}
        color={settings.scenario === 'commercial' ? '#93c5fd' : '#e2e8f0'}
      />

      {/* Physically plausible soft front LED bounce light (only non-zero when real LEDs are active) */}
      <pointLight
        ref={ledLightRef}
        position={[0, 0, letterCenter[2] + maxDim * 0.35]}
        color={ledColorHex}
        intensity={0}
        distance={maxDim * 3.8}
        decay={2}
      />

      {/* Scenario Backdrop */}
      {settings.scenario === 'wall' ? (
        <group>
          <mesh position={[0, 0, wallZ]} receiveShadow>
            <planeGeometry args={[maxDim * 10, maxDim * 7]} />
            <meshStandardMaterial
              color={settings.wallColor}
              map={textures.wall ?? undefined}
              roughness={0.92}
              metalness={0}
              envMapIntensity={0.4}
            />
          </mesh>
          {/* Realistic standoff mounting spacers behind the letter in wall scenario */}
          <mesh position={[0, 0, wallZ + standoffMm * 0.5]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[Math.max(3, maxDim * 0.02), Math.max(3, maxDim * 0.02), standoffMm, 14]} />
            <meshStandardMaterial color="#94a3b8" metalness={0.85} roughness={0.28} />
          </mesh>
          {/* Subtle LED halo bounce decal on wall (hidden when LEDs off or absent) */}
          <mesh ref={wallGlowRef} position={[0, 0, wallZ + 0.6]} visible={false}>
            <planeGeometry args={[generated.bbox2D.width * 2.1, generated.bbox2D.height * 2.1]} />
            <meshBasicMaterial
              map={textures.glow ?? undefined}
              color={ledColorHex}
              transparent
              opacity={0}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </group>
      ) : (
        <group>
          <mesh
            position={[0, floorY, 0]}
            rotation={[-Math.PI / 2, 0, 0]}
            receiveShadow
          >
            <circleGeometry args={[maxDim * 9, 64]} />
            <meshStandardMaterial
              color={scenarioPalette.floor}
              roughness={settings.scenario === 'commercial' ? 0.34 : 0.88}
              metalness={settings.scenario === 'commercial' ? 0.25 : 0.0}
              envMapIntensity={settings.scenario === 'commercial' ? 0.65 : 0.35}
            />
          </mesh>
          {settings.scenario === 'technical' && (
            <Grid
              position={[0, floorY + 0.15, 0]}
              args={[maxDim * 8, maxDim * 8]}
              cellSize={20}
              cellThickness={0.5}
              cellColor="#334155"
              sectionSize={100}
              sectionThickness={1}
              sectionColor="#475569"
              fadeDistance={maxDim * 4.5}
              infiniteGrid
            />
          )}
          {!isSoftwareGl && (
            <ContactShadows
              position={[0, floorY + 0.25, 0]}
              opacity={settings.bgTone === 'white' && settings.scenario === 'studio-neutral' ? 0.38 : 0.55}
              scale={maxDim * 4.2}
              blur={2.4}
              far={maxDim * 2.4}
            />
          )}
        </group>
      )}

      {/* Letter Assembly Root (exact CAD meshes centered around origin) */}
      <group ref={rootRef}>
        <group position={[-letterCenter[0], -letterCenter[1], -letterCenter[2]]}>
          {/* BODY */}
          <group ref={bodyRef}>
            {geometries.body && (
              <mesh geometry={geometries.body} castShadow receiveShadow>
                <meshPhysicalMaterial
                  color={bodyMatParams.color}
                  roughness={bodyMatParams.roughness}
                  metalness={bodyMatParams.metalness}
                  clearcoat={bodyMatParams.clearcoat}
                  clearcoatRoughness={bodyMatParams.clearcoatRoughness}
                  envMapIntensity={bodyMatParams.envMapIntensity}
                  bumpMap={settings.showLayerLines ? (textures.fdmBump ?? undefined) : undefined}
                  bumpScale={settings.showLayerLines ? bodyMatParams.bumpScale : 0}
                />
              </mesh>
            )}
          </group>

          {/* BASE + MOUNTED LEDS */}
          <group ref={baseRef}>
            {geometries.base && (
              <mesh name="base_mesh" geometry={geometries.base} castShadow receiveShadow>
                <meshPhysicalMaterial
                  color={baseMatParams.color}
                  roughness={baseMatParams.roughness}
                  metalness={baseMatParams.metalness}
                  clearcoat={baseMatParams.clearcoat}
                  clearcoatRoughness={baseMatParams.clearcoatRoughness}
                  envMapIntensity={baseMatParams.envMapIntensity}
                  bumpMap={settings.showLayerLines ? (textures.fdmBump ?? undefined) : undefined}
                  bumpScale={settings.showLayerLines ? baseMatParams.bumpScale : 0}
                />
              </mesh>
            )}

            {/* Subtle snap-fit visual highlight during engagement */}
            {geometries.snapTabs && (
              <mesh ref={snapHighlightRef} geometry={geometries.snapTabs} visible={false}>
                <meshStandardMaterial
                  color="#38bdf8"
                  emissive="#0ea5e9"
                  emissiveIntensity={0.4}
                  transparent
                  opacity={0.78}
                  roughness={0.35}
                />
              </mesh>
            )}

            {/* Individual real LED modules on the base */}
            {generated.leds.map((led, idx) => (
              <group
                key={led.id}
                ref={(el) => {
                  ledGroupRefs.current[idx] = el;
                }}
                position={[led.center[0], led.center[1], led.zBase]}
                rotation={[0, 0, THREE.MathUtils.degToRad(led.angleDeg)]}
              >
                {/* Module housing */}
                <mesh position={[0, 0, led.heightMm * 0.45]} castShadow>
                  <boxGeometry args={[led.lengthMm, led.widthMm, led.heightMm * 0.9]} />
                  <meshStandardMaterial color="#f1f5f9" roughness={0.45} metalness={0.05} />
                </mesh>
                {/* 3 SMD LED dies */}
                {[-0.28, 0, 0.28].map((frac, di) => (
                  <mesh
                    key={di}
                    name="led_die"
                    position={[led.lengthMm * frac, 0, led.heightMm * 0.94]}
                  >
                    <cylinderGeometry
                      args={[
                        Math.max(1.2, led.widthMm * 0.18),
                        Math.max(1.2, led.widthMm * 0.18),
                        Math.max(0.5, led.heightMm * 0.14),
                        10,
                      ]}
                    />
                    <meshStandardMaterial
                      color="#fef3c7"
                      emissive="#000000"
                      emissiveIntensity={0}
                      roughness={0.2}
                    />
                  </mesh>
                ))}
              </group>
            ))}
          </group>

          {/* ACRYLIC FRONT */}
          <group ref={acrylicRef}>
            {geometries.acrylic && (
              <mesh
                name="acrylic_mesh"
                geometry={geometries.acrylic}
                castShadow={acrylicBase.transparent ? false : true}
                receiveShadow
              >
                <meshPhysicalMaterial
                  color={acrylicBase.color}
                  roughness={acrylicBase.roughness}
                  metalness={acrylicBase.metalness}
                  transmission={effectiveTransmission}
                  transparent={acrylicBase.transparent}
                  opacity={acrylicBase.opacity}
                  ior={acrylicBase.ior}
                  thickness={acrylicBase.thickness}
                  emissive={acrylicBase.emissiveColor}
                  emissiveIntensity={acrylicBase.emissiveIntensity}
                  envMapIntensity={acrylicBase.envMapIntensity}
                />
              </mesh>
            )}
          </group>

          {/* OPTIONAL RETAINER / AUXILIARY COMPONENTS */}
          <group ref={retainerRef}>
            {geometries.retainer && (
              <mesh geometry={geometries.retainer} castShadow receiveShadow>
                <meshPhysicalMaterial
                  color="#475569"
                  roughness={0.52}
                  metalness={0.05}
                  clearcoat={0.12}
                  envMapIntensity={0.75}
                />
              </mesh>
            )}
          </group>

          {/* INDIVIDUAL STAINLESS STEEL SCREWS (sequential radial/axial animation) */}
          {generated.assemblySystem !== 'snap-fit' &&
            generated.screws.map((sc, idx) => {
              const isAxial = params.fasteningMode === 'axial-rear';
              const rShank = Math.max(1.0, params.screwDiameterMm * 0.5);
              const rHead = rShank * 1.75;
              const len = Math.max(6, params.wallThicknessMm * 2.2);
              const rot: Vec3 = isAxial
                ? [Math.PI / 2, 0, 0]
                : [0, 0, Math.atan2(sc.normal[1], sc.normal[0]) - Math.PI / 2];

              return (
                <group
                  key={sc.id}
                  ref={(el) => {
                    screwGroupRefs.current[idx] = el;
                  }}
                  position={[sc.position[0], sc.position[1], sc.position[2]]}
                >
                  <group rotation={rot}>
                    {/* Shank */}
                    <mesh position={[0, -len * 0.35, 0]} castShadow>
                      <cylinderGeometry args={[rShank, rShank * 0.85, len, 12]} />
                      <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.22} />
                    </mesh>
                    {/* Countersunk head */}
                    <mesh position={[0, len * 0.16, 0]} castShadow>
                      <cylinderGeometry args={[rHead, rShank, Math.max(1.4, rShank * 0.9), 14]} />
                      <meshStandardMaterial color="#e2e8f0" metalness={0.94} roughness={0.18} />
                    </mesh>
                  </group>
                </group>
              );
            })}
        </group>
      </group>

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.07}
        minDistance={maxDim * 0.4}
        maxDistance={maxDim * 7.5}
      />
    </>
  );
};

export const StudioViewport = forwardRef<StudioViewportHandle, StudioViewportProps>(
  ({ generated, params, plan, subTab, progress, exploded, settings, onFrameState }, ref) => {
    const [projectedLabels, setProjectedLabels] = useState<ProjectedLabel[]>([]);
    const [isSoftwareGl, setIsSoftwareGl] = useState(false);
    const sceneApiRef = useRef<StudioSceneApi | null>(null);

    useImperativeHandle(ref, () => ({
      setCameraPreset: (preset) => sceneApiRef.current?.setCameraPreset(preset),
      getCurrentCameraState: () => sceneApiRef.current?.getCurrentCameraState() ?? null,
      applyCameraState: (pos, target, fov) =>
        sceneApiRef.current?.applyCameraState(pos, target, fov),
      exportStill: async (stillOpts) => {
        if (!sceneApiRef.current || !generated) {
          throw new Error('La escena 3D todavía no está lista para exportar.');
        }
        const comp = document.createElement('canvas');
        comp.width = stillOpts.width;
        comp.height = stillOpts.height;
        const ctx = comp.getContext('2d');
        if (!ctx) throw new Error('No se pudo crear el lienzo de exportación.');

        sceneApiRef.current.renderAt(stillOpts.width, stillOpts.height, ctx, {
          photoMode: subTab === 'foto',
          includeLabels: false,
          includeCaptions: stillOpts.includeCaption,
          captionText: stillOpts.includeCaption
            ? {
                badge: 'CORPOREO 3D',
                title: `Letra ${generated.letterName} — ${params.printMaterial} · ${params.totalDepthMm} mm`,
                subtitle: `${generated.assemblySystem === 'snap-fit' ? '100% Snap-Fit' : generated.assemblySystem === 'hybrid' ? 'Sistema Híbrido' : 'Mixto con tornillos'} · ${generated.leds.length} LED(s)`,
                confidence: 'Render PBR · geometría exacta',
              }
            : undefined,
        });

        const { bytes, mimeType, ext } = await exportStillBytes(
          comp,
          stillOpts.format,
          stillOpts.quality
        );
        const prefix = sanitizeFilePrefix(generated.letterName || 'LETRA');
        return {
          bytes,
          fileName: `${prefix}_RENDER_${stillOpts.width}x${stillOpts.height}.${ext}`,
          mimeType,
        };
      },
      exportMultiAngle: async (stillOpts) => {
        if (!sceneApiRef.current || !generated) {
          throw new Error('La escena 3D todavía no está lista para exportar.');
        }
        const angles: Array<{ preset: StudioCameraPreset; label: string }> = [
          { preset: 'front', label: '01_FRONTAL' },
          { preset: 'three-quarter', label: '02_TRES_CUARTOS' },
          { preset: 'isometric', label: '03_ISOMETRICA' },
          { preset: 'side', label: '04_LATERAL' },
        ];
        const comp = document.createElement('canvas');
        comp.width = stillOpts.width;
        comp.height = stillOpts.height;
        const ctx = comp.getContext('2d');
        if (!ctx) throw new Error('No se pudo crear el lienzo de exportación.');

        const prefix = sanitizeFilePrefix(generated.letterName || 'LETRA');
        const items: Array<{ fileName: string; bytes: Uint8Array }> = [];
        for (const a of angles) {
          sceneApiRef.current.renderAt(stillOpts.width, stillOpts.height, ctx, {
            photoMode: true,
            overridePreset: a.preset,
            includeLabels: false,
            includeCaptions: stillOpts.includeCaption,
            captionText: stillOpts.includeCaption
              ? {
                  badge: a.label.replace(/_/g, ' '),
                  title: `Letra ${generated.letterName} — ${params.printMaterial}`,
                  confidence: 'Render PBR · geometría exacta',
                }
              : undefined,
          });
          const { bytes, ext } = await exportStillBytes(comp, stillOpts.format, stillOpts.quality);
          items.push({ fileName: `${prefix}_${a.label}.${ext}`, bytes });
        }
        const zipBytes = await bundleImagesToZip(items);
        return {
          bytes: zipBytes,
          fileName: `${prefix}_SERIE_VISTAS.zip`,
          mimeType: 'application/zip',
        };
      },
      exportAnimation: async (animOpts, onProgress) => {
        if (!sceneApiRef.current || !generated || !plan) {
          throw new Error('No hay geometría generada para exportar la animación.');
        }
        const prefix = sanitizeFilePrefix(generated.letterName || 'LETRA');
        const renderFrame = (
          _idx: number,
          _total: number,
          p01: number,
          ctx: CanvasRenderingContext2D
        ) => {
          sceneApiRef.current?.renderAt(ctx.canvas.width, ctx.canvas.height, ctx, {
            overrideProgress: p01,
            overrideExploded: false,
            overridePreset: animOpts.cameraPreset,
            includeLabels: animOpts.includeLabels,
            includeCaptions: animOpts.includeCaptions,
            photoMode: false,
          });
        };

        if (animOpts.format === 'gif') {
          return exportAnimationGif({
            width: animOpts.width,
            height: animOpts.height,
            durationSec: animOpts.durationSec,
            fps: animOpts.fps,
            filePrefix: prefix,
            renderFrame,
            onProgress,
          });
        }
        if (animOpts.format === 'png-seq') {
          return exportPngSequenceZip({
            width: animOpts.width,
            height: animOpts.height,
            durationSec: animOpts.durationSec,
            fps: animOpts.fps,
            filePrefix: prefix,
            renderFrame,
            onProgress,
          });
        }
        return exportAnimationMp4OrWebm({
          width: animOpts.width,
          height: animOpts.height,
          durationSec: animOpts.durationSec,
          fps: animOpts.fps,
          quality: animOpts.quality,
          filePrefix: prefix,
          renderFrame,
          onProgress,
        });
      },
    }));

    if (!generated || !plan) {
      return (
        <div className="flex-1 mp-shell-bg flex items-center justify-center p-6 text-center">
          <div className="max-w-sm mp-surface-card p-7 space-y-4 shadow-2xl">
            <MetaPixelLogo
              variant="badge"
              size="md"
              showTagline
              appLabel="CORPOREO 3D · STUDIO PBR"
            />
            <div className="space-y-1.5 pt-1 border-t border-[rgba(148,163,184,0.16)]">
              <p className="text-[13px] font-semibold text-[#F8FAFC]">
                Sin letra generada todavía
              </p>
              <p className="text-[11px] text-[#94A3B8] leading-relaxed">
                Importá un DXF o elegí un ejemplo desde la barra superior para activar la animación
                de montaje y el estudio de visualización PBR.
              </p>
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="flex-1 relative bg-[#0B1020] overflow-hidden min-w-0">
        <Canvas
          shadows={!isSoftwareGl}
          dpr={isSoftwareGl ? 1 : [1, 2]}
          gl={{
            antialias: true,
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.05,
            outputColorSpace: THREE.SRGBColorSpace,
            powerPreference: 'high-performance',
          }}
          camera={{ fov: settings.fovDeg, near: 1, far: 12000, position: [220, 140, 320] }}
          onCreated={({ gl }) => {
            setIsSoftwareGl(detectSoftwareWebGL(gl.getContext()));
          }}
        >
          <StudioSceneContent
            generated={generated}
            params={params}
            plan={plan}
            subTab={subTab}
            progress={progress}
            exploded={exploded}
            settings={settings}
            isSoftwareGl={isSoftwareGl}
            onProjectedLabels={setProjectedLabels}
            onFrameState={onFrameState}
            sceneApiRef={sceneApiRef}
          />
        </Canvas>

        {/* Honest technical badge distinguishing real PBR geometry from AI images */}
        <div className="pointer-events-none absolute top-3 left-3 flex items-center gap-2">
          <span className="px-2.5 py-1 rounded bg-[#0B1020]/80 backdrop-blur border border-[rgba(148,163,184,0.24)]/70 text-[10px] font-medium text-[#cbd5e1]">
            Render 3D PBR · Geometría real exacta ({generated.letterName})
          </span>
          {subTab === 'animacion' && exploded && (
            <span className="px-2 py-1 rounded bg-amber-500/20 border border-amber-400/40 text-[10px] font-semibold text-amber-200">
              Vista explosionada
            </span>
          )}
        </div>

        {/* Live projected component labels (animation mode only) */}
        {subTab === 'animacion' && settings.showLabels && projectedLabels.length > 0 && (
          <div className="pointer-events-none absolute inset-0 overflow-hidden">
            {projectedLabels.map((lb) => (
              <div
                key={lb.id}
                style={{ left: `${lb.x}px`, top: `${lb.y}px` }}
                className="absolute -translate-x-1/2 -translate-y-full pb-1.5"
              >
                <div
                  className={`px-2 py-0.5 rounded bg-[#0B1020]/85 backdrop-blur border text-[10px] leading-tight whitespace-nowrap shadow ${
                    lb.confidence === 'aproximado'
                      ? 'border-amber-400/60 text-amber-100'
                      : 'border-sky-400/60 text-slate-100'
                  }`}
                >
                  <div className="font-semibold">{lb.title}</div>
                  <div className="text-[9px] text-slate-300">{lb.detail}</div>
                </div>
                <div
                  className={`w-1.5 h-1.5 rounded-full mx-auto mt-0.5 ${
                    lb.confidence === 'aproximado' ? 'bg-amber-400' : 'bg-sky-400'
                  }`}
                />
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }
);

StudioViewport.displayName = 'StudioViewport';
