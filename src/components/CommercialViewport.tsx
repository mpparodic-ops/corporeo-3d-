import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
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
import {
  evaluateCommercialAnimationAt,
  timeOfDayToScalar,
} from '../cad/commercialAnimationEngine';
import {
  createSignagePanelTexture,
  createSilhouetteHaloTexture,
} from '../cad/commercialPdfExporter';
import {
  applyHomography,
  buildHomographyGridLines,
  computeHomography,
} from '../cad/perspectiveCalibration';
import type { ComposedLetterInstance } from '../cad/signCompositionEngine';
import { getSignagePreset } from '../cad/signagePresetLibrary';
import {
  createFdmLayerBumpTexture,
  createStudioEnvironmentTexture,
  detectSoftwareWebGL,
  getAcrylicMaterialParams,
  getBodyMaterialParams,
  ledTempToHex,
} from '../cad/studioMaterials';
import { sanitizeFilePrefix } from '../cad/threeMfExporter';
import type {
  CommercialCompareMode,
  CommercialProject,
  CommercialStepId,
  QuadPoints,
  SolvedCameraPose,
} from '../types/commercial';
import type {
  CorporeoParams,
  TransferableMeshData,
  Vec2,
} from '../types/corporeo';

export interface CommercialViewportHandle {
  exportStill: (opts: {
    width: number;
    height: number;
    format: 'png' | 'jpeg';
    quality: number;
    includeCaption: boolean;
  }) => Promise<{ bytes: Uint8Array; fileName: string; mimeType: string }>;
  exportBeforeAfter: (opts: {
    width: number;
    height: number;
    format: 'png' | 'jpeg';
    quality: number;
  }) => Promise<{ bytes: Uint8Array; fileName: string; mimeType: string }>;
  exportMultiAngleZip: (opts: {
    width: number;
    height: number;
    format: 'png' | 'jpeg';
    quality: number;
  }) => Promise<{ bytes: Uint8Array; fileName: string; mimeType: string }>;
  exportAnimation: (
    onProgress: (fraction: number, status: string) => void
  ) => Promise<VideoExportResult>;
  captureRenderDataUrl: (width: number, height: number) => string | null;
}

interface CommercialViewportProps {
  project: CommercialProject;
  params: CorporeoParams;
  pose: SolvedCameraPose;
  instances: ComposedLetterInstance[];
  overflowsArea: boolean;
  activeStep: CommercialStepId;
  compareMode: CommercialCompareMode;
  splitPercent: number;
  onSplitPercentChange: (pct: number) => void;
  selectedLetterId: string | null;
  onSelectLetter: (letterId: string | null) => void;
  isPlaying: boolean;
  animProgress: number;
  onChangeQuad: (quad: QuadPoints) => void;
  onChangeRulerPoints: (p1: Vec2, p2: Vec2) => void;
  onNudgeSignGlobal: (dxMm: number, dyMm: number) => void;
  onNudgeLetter: (letterId: string, dxMm: number, dyMm: number) => void;
  onDropImageFile: (file: File) => void;
  onAnimStageLabel?: (badge: string, title: string, subtitle: string, is25D: boolean) => void;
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

function getPhotoCssFilter(tod01: number): string {
  // 0 = day, 0.5 = warm sunset, 1 = night
  const t = Math.max(0, Math.min(1, tod01));
  if (t <= 0.5) {
    const u = t * 2;
    const bright = 1 - u * 0.24;
    const contrast = 1 + u * 0.08;
    const sepia = u * 0.28;
    const sat = 1 + u * 0.14;
    return `brightness(${bright.toFixed(3)}) contrast(${contrast.toFixed(3)}) sepia(${sepia.toFixed(3)}) saturate(${sat.toFixed(3)})`;
  }
  const u = (t - 0.5) * 2;
  const bright = 0.76 - u * 0.44; // down to ~0.32 at full night
  const contrast = 1.08 + u * 0.14;
  const sepia = 0.28 * (1 - u);
  const hue = -14 * u;
  const sat = 1.14 - u * 0.2;
  return `brightness(${bright.toFixed(3)}) contrast(${contrast.toFixed(3)}) sepia(${sepia.toFixed(3)}) hue-rotate(${hue.toFixed(1)}deg) saturate(${sat.toFixed(3)})`;
}

function drawQuadOverlayOnCanvas(
  ctx: CanvasRenderingContext2D,
  quad: QuadPoints,
  w: number,
  h: number,
  alpha: number
) {
  if (alpha <= 0.02) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.beginPath();
  ctx.moveTo(quad[0][0] * w, quad[0][1] * h);
  for (let i = 1; i < 4; i++) ctx.lineTo(quad[i][0] * w, quad[i][1] * h);
  ctx.closePath();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = Math.max(2, w * 0.0022);
  ctx.setLineDash([8, 6]);
  ctx.stroke();
  ctx.restore();
}

interface SceneApi {
  renderRawWebgl: (
    targetW: number,
    targetH: number,
    opts: {
      progressOverride?: number;
      useAnimState?: boolean;
      overrideYawDeg?: number;
      overridePitchDeg?: number;
      overrideZoom?: number;
      overrideTod01?: number;
      overrideLed01?: number;
    }
  ) => HTMLCanvasElement;
}

interface SceneContentProps {
  project: CommercialProject;
  params: CorporeoParams;
  pose: SolvedCameraPose;
  instances: ComposedLetterInstance[];
  isSoftwareGl: boolean;
  isPlaying: boolean;
  animProgress: number;
  selectedLetterId: string | null;
  sceneApiRef: React.MutableRefObject<SceneApi | null>;
  onAnimStageLabel?: (badge: string, title: string, subtitle: string, is25D: boolean) => void;
}

const CommercialSceneContent: React.FC<SceneContentProps> = ({
  project,
  params,
  pose,
  instances,
  isSoftwareGl,
  isPlaying,
  animProgress,
  selectedLetterId,
  sceneApiRef,
  onAnimStageLabel,
}) => {
  const { gl, scene, camera } = useThree();
  const rootGroupRef = useRef<THREE.Group>(null);
  const signGroupRef = useRef<THREE.Group>(null);
  const panelGroupRef = useRef<THREE.Group>(null);
  const haloRef = useRef<THREE.Mesh>(null);
  const shadowMatRef = useRef<THREE.ShadowMaterial>(null);
  const keyLightRef = useRef<THREE.DirectionalLight>(null);
  const letterRefs = useRef<Map<string, THREE.Group>>(new Map());
  const ledLightRef = useRef<THREE.PointLight>(null);
  const lastLabelRef = useRef('');

  const preset = useMemo(() => getSignagePreset(project.signageType), [project.signageType]);
  const panelFrontZ = preset.hasBackingPanel ? preset.panelThicknessMm : 0;

  // Build GPU geometries once per letter geometry update
  const letterGeos = useMemo(() => {
    const map = new Map<
      string,
      {
        body: THREE.BufferGeometry | null;
        base: THREE.BufferGeometry | null;
        acrylic: THREE.BufferGeometry | null;
        retainer: THREE.BufferGeometry | null;
      }
    >();
    for (const inst of instances) {
      const l = inst.letter;
      map.set(l.letterId, {
        body: buildGeometry(l.bodyMesh),
        base: buildGeometry(l.baseMesh),
        acrylic: buildGeometry(l.acrylicMesh),
        retainer: buildGeometry(l.retainerMesh),
      });
    }
    return map;
  }, [instances]);

  useEffect(() => {
    return () => {
      letterGeos.forEach((g) => {
        g.body?.dispose();
        g.base?.dispose();
        g.acrylic?.dispose();
        g.retainer?.dispose();
      });
    };
  }, [letterGeos]);

  // Procedural offline studio environment (zero external HDRI)
  useEffect(() => {
    const env = createStudioEnvironmentTexture(gl);
    scene.environment = env.texture;
    return () => {
      scene.environment = null;
      env.dispose();
    };
  }, [gl, scene]);

  // Procedural textures: FDM bump, signage panel finish, TRUE silhouette-matched backlit halo
  const fdmBump = useMemo(
    () => (project.materials.showLayerLines ? createFdmLayerBumpTexture(params.layerHeightMm) : null),
    [project.materials.showLayerLines, params.layerHeightMm]
  );

  const panelTexture = useMemo(() => {
    if (!preset.hasBackingPanel || preset.panelStyle === 'none') return null;
    const hex = preset.panelStyle === 'banner' ? project.materials.bannerColor : project.materials.panelColor;
    return createSignagePanelTexture(preset.panelStyle, hex);
  }, [preset.hasBackingPanel, preset.panelStyle, project.materials.panelColor, project.materials.bannerColor]);

  const ledColorHex = useMemo(
    () => ledTempToHex(project.lighting.ledTempPreset, project.lighting.ledCustomColor),
    [project.lighting.ledTempPreset, project.lighting.ledCustomColor]
  );

  const haloPadMm = Math.max(40, project.lighting.haloSpreadMm * 2.4);
  const haloTexture = useMemo(
    () =>
      createSilhouetteHaloTexture(
        instances,
        pose.planeWidthMm,
        pose.planeHeightMm,
        project.lighting.haloSpreadMm,
        ledColorHex
      ),
    [instances, pose.planeWidthMm, pose.planeHeightMm, project.lighting.haloSpreadMm, ledColorHex]
  );

  useEffect(() => {
    return () => {
      fdmBump?.dispose();
      panelTexture?.dispose();
      haloTexture?.dispose();
    };
  }, [fdmBump, panelTexture, haloTexture]);

  const bodyMat = useMemo(
    () => getBodyMaterialParams(params.printMaterial, project.materials.bodyFinish, project.materials.bodyColor),
    [params.printMaterial, project.materials.bodyFinish, project.materials.bodyColor]
  );
  const baseMat = useMemo(
    () => getBodyMaterialParams(params.printMaterial, project.materials.baseFinish, project.materials.baseColor),
    [params.printMaterial, project.materials.baseFinish, project.materials.baseColor]
  );

  const hasAnyRealLeds = useMemo(
    () => instances.some((inst) => inst.letter.leds.length > 0),
    [instances]
  );

  // Sync camera strictly to calibrated homography pose.
  // Zoom is applied to the shared photo+WebGL container/rect so the 3D quad stays locked 1:1 to the photo.
  const applyCamera = (
    yawOffsetDeg = 0,
    pitchOffsetDeg = 0,
    aspectOverride?: number
  ) => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const basePos = new THREE.Vector3(pose.position[0], pose.position[1], pose.position[2]);
    const baseQuat = new THREE.Quaternion(
      pose.quaternion[0],
      pose.quaternion[1],
      pose.quaternion[2],
      pose.quaternion[3]
    );

    if (Math.abs(yawOffsetDeg) > 1e-4 || Math.abs(pitchOffsetDeg) > 1e-4) {
      const rot = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(
          THREE.MathUtils.degToRad(pitchOffsetDeg),
          THREE.MathUtils.degToRad(yawOffsetDeg),
          0,
          'YXZ'
        )
      );
      basePos.applyQuaternion(rot);
      baseQuat.premultiply(rot);
    }

    camera.position.copy(basePos);
    camera.quaternion.copy(baseQuat);
    camera.fov = pose.fovDeg;
    if (aspectOverride) camera.aspect = aspectOverride;
    else camera.aspect = project.photo ? project.photo.width / Math.max(1, project.photo.height) : 16 / 9;
    camera.near = 5;
    camera.far = Math.max(pose.planeWidthMm, pose.planeHeightMm) * 28;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
  };

  // Update transforms & emissive states synchronously (for both live viewport & frame-exact export)
  const applyFrame = (
    useAnim: boolean,
    progress01: number,
    overrides?: { tod01?: number; led01?: number; yawDeg?: number; pitchDeg?: number; zoom?: number },
    aspectOverride?: number
  ) => {
    const anim = useAnim
      ? evaluateCommercialAnimationAt(
          progress01,
          project.animation,
          project.lighting.timeOfDay,
          hasAnyRealLeds && project.lighting.ledMode === 'on',
          Math.max(60, params.totalDepthMm * 2.5)
        )
      : null;

    const tod01 = overrides?.tod01 ?? anim?.timeOfDay01 ?? timeOfDayToScalar(project.lighting.timeOfDay);
    const ledBaseActive = hasAnyRealLeds && project.lighting.ledMode === 'on';
    const ledFactor =
      overrides?.led01 ??
      (ledBaseActive ? (anim ? anim.ledPower01 : 1) * project.lighting.ledIntensity : 0);

    const signAlpha = anim ? anim.signAlpha : 1;
    const pullZ = anim ? anim.lettersOffsetZMm : 0;
    const reveal = anim ? anim.lettersReveal01 : 1;

    applyCamera(
      overrides?.yawDeg ?? anim?.camYawDeg ?? 0,
      overrides?.pitchDeg ?? anim?.camPitchDeg ?? 0,
      aspectOverride
    );

    if (signGroupRef.current) {
      signGroupRef.current.visible = signAlpha > 0.01;
    }

    if (panelGroupRef.current) {
      panelGroupRef.current.visible = preset.hasBackingPanel && signAlpha > 0.02;
    }

    // Update each letter group approach offset (staggered L -> R during installation!)
    const count = Math.max(1, instances.length);
    instances.forEach((inst, idx) => {
      const grp = letterRefs.current.get(inst.letter.letterId);
      if (!grp) return;
      const start = (idx / count) * 0.45;
      const localU = useAnim
        ? Math.max(0, Math.min(1, (reveal - start) / 0.55))
        : 1;
      const ease = 1 - Math.pow(1 - localU, 3);
      const localPull = useAnim ? pullZ * (1 - ease * 0.85) : 0;
      const targetZ = panelFrontZ + inst.standoffMm + localPull;
      grp.position.set(inst.centerXMm, inst.centerYMm, targetZ);
      grp.visible = signAlpha > 0.02 && (!useAnim || localU > 0.01 || project.animation.kind !== 'installation');

      // Update acrylic emissive & opacity smoothly
      const acParams = getAcrylicMaterialParams(
        project.materials.acrylicStyle,
        project.materials.acrylicColor,
        preset.supportsFrontLit && ledFactor > 0.01,
        ledColorHex,
        ledFactor,
        project.materials.acrylicDiffusion
      );
      grp.traverse((obj) => {
        if (!(obj instanceof THREE.Mesh)) return;
        const m = obj.material as THREE.MeshPhysicalMaterial;
        if (obj.name === 'acrylic_mesh') {
          m.emissive.set(acParams.emissiveColor);
          m.emissiveIntensity = acParams.emissiveIntensity;
        }
      });
    });

    // Silhouette backlit halo plane (strictly follows actual letter shapes & counterforms!)
    if (haloRef.current) {
      const mat = haloRef.current.material as THREE.MeshBasicMaterial;
      const haloVisible =
        project.lighting.haloEnabled &&
        preset.supportsHalo &&
        ledFactor > 0.02 &&
        signAlpha > 0.1;
      haloRef.current.visible = haloVisible;
      const nightBoost = 0.45 + tod01 * 0.85;
      mat.opacity = Math.min(0.92, project.lighting.haloIntensity * ledFactor * nightBoost * 0.58 * signAlpha);
    }

    // Directional shadow key light matching photo estimate + time of day
    if (keyLightRef.current) {
      const az = THREE.MathUtils.degToRad(project.lighting.shadowAzimuthDeg);
      const el = THREE.MathUtils.degToRad(project.lighting.shadowElevationDeg);
      const d = Math.max(pose.planeWidthMm, pose.planeHeightMm) * 2.1;
      keyLightRef.current.position.set(
        Math.sin(az) * Math.cos(el) * d,
        Math.sin(el) * d,
        Math.cos(az) * Math.cos(el) * d
      );
      const dayIntensity = 2.0 * project.lighting.photoAmbientMatch;
      const nightIntensity = 0.38;
      keyLightRef.current.intensity = THREE.MathUtils.lerp(dayIntensity, nightIntensity, tod01);
      keyLightRef.current.color.set(
        tod01 > 0.3 && tod01 < 0.75 ? '#ffdfb3' : tod01 >= 0.75 ? '#c7d2fe' : '#fffaf2'
      );
    }

    if (ledLightRef.current) {
      ledLightRef.current.color.set(ledColorHex);
      ledLightRef.current.intensity = ledFactor * Math.max(pose.planeWidthMm, 600) * 1.4;
    }

    if (shadowMatRef.current) {
      shadowMatRef.current.opacity =
        project.lighting.shadowOpacity *
        (1 - tod01 * 0.45) *
        signAlpha;
    }

    if (anim && onAnimStageLabel) {
      const key = `${anim.stageBadge}|${anim.stageTitle}`;
      if (key !== lastLabelRef.current) {
        lastLabelRef.current = key;
        onAnimStageLabel(anim.stageBadge, anim.stageTitle, anim.stageSubtitle, anim.is25DHint);
      }
    }
    return anim;
  };

  useFrame(() => {
    applyFrame(isPlaying || animProgress > 0.0005, animProgress);
  });

  // Expose synchronous offscreen capture API for crisp exports
  useEffect(() => {
    sceneApiRef.current = {
      renderRawWebgl: (targetW, targetH, opts) => {
        const prevSize = new THREE.Vector2();
        gl.getSize(prevSize);
        const prevDpr = gl.getPixelRatio();
        try {
          gl.setPixelRatio(1);
          gl.setSize(targetW, targetH, false);
          applyFrame(Boolean(opts.useAnimState), opts.progressOverride ?? animProgress, {
            tod01: opts.overrideTod01,
            led01: opts.overrideLed01,
            yawDeg: opts.overrideYawDeg,
            pitchDeg: opts.overridePitchDeg,
            zoom: opts.overrideZoom,
          }, targetW / Math.max(1, targetH));
          gl.render(scene, camera);
          return gl.domElement;
        } finally {
          gl.setPixelRatio(prevDpr);
          gl.setSize(prevSize.x, prevSize.y, false);
          applyFrame(isPlaying || animProgress > 0.0005, animProgress);
          gl.render(scene, camera);
        }
      },
    };
  });

  const planeW = pose.planeWidthMm;
  const planeH = pose.planeHeightMm;
  const shadowBounds = Math.max(planeW, planeH) * 0.85;
  const effectiveOpacity = project.materials.tempLetterOpacity;
  const needsTransparentMat = effectiveOpacity < 0.99;

  // Build trapezoidal 3D vertical ribs if signage preset is trapezoidal sheet
  const ribPositions = useMemo(() => {
    if (preset.panelStyle !== 'trapezoidal') return [];
    const count = Math.max(8, Math.min(36, Math.round(planeW / 120)));
    const xs: number[] = [];
    for (let i = 0; i < count; i++) {
      xs.push(-planeW * 0.48 + (i / Math.max(1, count - 1)) * (planeW * 0.96));
    }
    return xs;
  }, [preset.panelStyle, planeW]);

  return (
    <>
      <ambientLight intensity={0.42 * project.lighting.photoAmbientMatch} />
      <hemisphereLight args={['#e2e8f0', '#334155', 0.48 * project.lighting.photoAmbientMatch]} />
      <directionalLight
        ref={keyLightRef}
        position={[planeW * 0.6, planeH * 1.4, planeW * 1.1]}
        intensity={1.7}
        castShadow={!isSoftwareGl}
        shadow-mapSize-width={isSoftwareGl ? 1024 : 2048}
        shadow-mapSize-height={isSoftwareGl ? 1024 : 2048}
        shadow-camera-left={-shadowBounds}
        shadow-camera-right={shadowBounds}
        shadow-camera-top={shadowBounds}
        shadow-camera-bottom={-shadowBounds}
        shadow-camera-near={10}
        shadow-camera-far={planeW * 6}
        shadow-bias={-0.0005}
        shadow-normalBias={0.6}
      />
      <directionalLight
        position={[-planeW * 0.8, planeH * 0.5, -planeW * 0.5]}
        intensity={0.55}
        color="#dbeafe"
      />
      <pointLight
        ref={ledLightRef}
        position={[0, 0, panelFrontZ + Math.max(120, planeH * 0.45)]}
        color={ledColorHex}
        intensity={0}
        distance={planeW * 2.5}
        decay={2}
      />

      <group ref={rootGroupRef}>
        {/* Transparent Shadow-Catcher Plane flush with the photographed facade surface (Z=0) */}
        <mesh position={[0, 0, -0.5]} receiveShadow>
          <planeGeometry args={[planeW * 2.6, planeH * 2.8]} />
          <shadowMaterial
            ref={shadowMatRef}
            transparent
            opacity={project.lighting.shadowOpacity}
            color="#0b0f18"
          />
        </mesh>

        {/* TRUE Silhouette-Matched Backlit Halo Plane */}
        {haloTexture && (
          <mesh
            ref={haloRef}
            position={[0, 0, panelFrontZ + 1.2]}
            visible={false}
            renderOrder={1}
          >
            <planeGeometry args={[planeW + haloPadMm * 2, planeH + haloPadMm * 2]} />
            <meshBasicMaterial
              map={haloTexture}
              transparent
              opacity={0.55}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        )}

        <group ref={signGroupRef}>
          {/* REAL COMPOSITE 3D SIGNAGE BACKING STRUCTURE */}
          <group ref={panelGroupRef} visible={preset.hasBackingPanel}>
            {preset.hasBackingPanel && (
              <mesh position={[0, 0, preset.panelThicknessMm * 0.5]} castShadow receiveShadow>
                <boxGeometry args={[planeW, planeH, preset.panelThicknessMm]} />
                <meshPhysicalMaterial
                  color={preset.panelStyle === 'banner' ? project.materials.bannerColor : project.materials.panelColor}
                  map={panelTexture ?? undefined}
                  metalness={preset.panelMetalness}
                  roughness={
                    project.materials.panelFinish === 'mate'
                      ? Math.min(0.95, preset.panelRoughness + 0.14)
                      : project.materials.panelFinish === 'brillante'
                        ? Math.max(0.12, preset.panelRoughness - 0.25)
                        : preset.panelRoughness
                  }
                  clearcoat={project.materials.panelFinish === 'brillante' ? 0.65 : preset.panelStyle === 'acrylic' ? 0.85 : 0.12}
                  transparent={preset.panelStyle === 'acrylic'}
                  opacity={preset.panelStyle === 'acrylic' ? 0.78 : 1}
                  emissive={preset.panelStyle === 'lightbox' && project.lighting.ledMode === 'on' ? ledColorHex : '#000000'}
                  emissiveIntensity={preset.panelStyle === 'lightbox' && project.lighting.ledMode === 'on' ? 0.75 * project.lighting.ledIntensity : 0}
                />
              </mesh>
            )}

            {/* Real 3D trapezoidal ribs */}
            {ribPositions.map((rx, i) => (
              <mesh
                key={i}
                position={[rx, 0, preset.panelThicknessMm + 3.5]}
                castShadow
                receiveShadow
              >
                <boxGeometry args={[Math.max(12, planeW / (ribPositions.length * 2.6)), planeH * 0.99, 7]} />
                <meshStandardMaterial
                  color={project.materials.panelColor}
                  metalness={0.65}
                  roughness={0.42}
                />
              </mesh>
            ))}

            {/* Perimeter structural aluminum/steel frame (4 distinct beams) */}
            {preset.hasPerimeterFrame && preset.frameWidthMm > 0 && (
              <>
                <mesh position={[0, planeH * 0.5, preset.frameDepthMm * 0.5]} castShadow receiveShadow>
                  <boxGeometry args={[planeW + preset.frameWidthMm * 2, preset.frameWidthMm, preset.frameDepthMm]} />
                  <meshStandardMaterial color={project.materials.frameColor} metalness={0.78} roughness={0.32} />
                </mesh>
                <mesh position={[0, -planeH * 0.5, preset.frameDepthMm * 0.5]} castShadow receiveShadow>
                  <boxGeometry args={[planeW + preset.frameWidthMm * 2, preset.frameWidthMm, preset.frameDepthMm]} />
                  <meshStandardMaterial color={project.materials.frameColor} metalness={0.78} roughness={0.32} />
                </mesh>
                <mesh position={[-planeW * 0.5, 0, preset.frameDepthMm * 0.5]} castShadow receiveShadow>
                  <boxGeometry args={[preset.frameWidthMm, planeH, preset.frameDepthMm]} />
                  <meshStandardMaterial color={project.materials.frameColor} metalness={0.78} roughness={0.32} />
                </mesh>
                <mesh position={[planeW * 0.5, 0, preset.frameDepthMm * 0.5]} castShadow receiveShadow>
                  <boxGeometry args={[preset.frameWidthMm, planeH, preset.frameDepthMm]} />
                  <meshStandardMaterial color={project.materials.frameColor} metalness={0.78} roughness={0.32} />
                </mesh>
              </>
            )}

            {/* Banner tension brackets */}
            {preset.hasTensionHardware && (
              <>
                {[-0.4, -0.2, 0, 0.2, 0.4].map((frac, idx) => (
                  <React.Fragment key={idx}>
                    <mesh position={[planeW * frac, planeH * 0.5 + preset.frameWidthMm * 0.55, preset.frameDepthMm * 0.5]}>
                      <cylinderGeometry args={[6, 6, 16, 10]} />
                      <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.25} />
                    </mesh>
                    <mesh position={[planeW * frac, -planeH * 0.5 - preset.frameWidthMm * 0.55, preset.frameDepthMm * 0.5]}>
                      <cylinderGeometry args={[6, 6, 16, 10]} />
                      <meshStandardMaterial color="#94a3b8" metalness={0.9} roughness={0.25} />
                    </mesh>
                  </React.Fragment>
                ))}
              </>
            )}
          </group>

          {/* Horizontal structural metal mounting rails behind letters (bastidor metálico) */}
          {preset.hasMetalRails && (
            <>
              <mesh position={[0, planeH * 0.22, 10]} castShadow receiveShadow>
                <boxGeometry args={[planeW * 0.92, Math.max(16, planeH * 0.035), 20]} />
                <meshStandardMaterial color={project.materials.frameColor} metalness={0.85} roughness={0.32} />
              </mesh>
              <mesh position={[0, -planeH * 0.22, 10]} castShadow receiveShadow>
                <boxGeometry args={[planeW * 0.92, Math.max(16, planeH * 0.035), 20]} />
                <meshStandardMaterial color={project.materials.frameColor} metalness={0.85} roughness={0.32} />
              </mesh>
            </>
          )}

          {/* REAL CAD LETTERS (exact buffers from GeneratedLetterResult, zero substitution!) */}
          {instances.map((inst) => {
            const geos = letterGeos.get(inst.letter.letterId);
            if (!geos) return null;
            const isSelected = selectedLetterId === inst.letter.letterId;
            const zScale = Math.max(0.4, Math.min(2.5, project.composition.depthMultiplier));
            const acBase = getAcrylicMaterialParams(
              project.materials.acrylicStyle,
              project.materials.acrylicColor,
              preset.supportsFrontLit && hasAnyRealLeds && project.lighting.ledMode === 'on',
              ledColorHex,
              project.lighting.ledIntensity,
              project.materials.acrylicDiffusion
            );

            // Real cylindrical stainless-steel standoffs placed behind each letter
            const showStandoffs = inst.standoffMm >= 6;
            const standoffRadius = Math.max(3.5, Math.min(9, inst.nativeHeightMm * inst.scale * 0.022));
            const soOffsets: Array<[number, number]> = [
              [-inst.nativeWidthMm * inst.scale * 0.22, inst.nativeHeightMm * inst.scale * 0.22],
              [inst.nativeWidthMm * inst.scale * 0.22, inst.nativeHeightMm * inst.scale * 0.22],
              [0, -inst.nativeHeightMm * inst.scale * 0.24],
            ];

            return (
              <group
                key={inst.letter.letterId}
                ref={(el) => {
                  if (el) letterRefs.current.set(inst.letter.letterId, el);
                  else letterRefs.current.delete(inst.letter.letterId);
                }}
                position={[inst.centerXMm, inst.centerYMm, panelFrontZ + inst.standoffMm]}
                rotation={[0, 0, THREE.MathUtils.degToRad(inst.rotationDeg)]}
              >
                {/* Standoff spacers between panel/wall and rear base of letter */}
                {showStandoffs &&
                  soOffsets.map(([sx, sy], si) => (
                    <mesh
                      key={si}
                      position={[sx, sy, -inst.standoffMm * 0.5]}
                      rotation={[Math.PI / 2, 0, 0]}
                      castShadow
                    >
                      <cylinderGeometry args={[standoffRadius, standoffRadius, inst.standoffMm, 12]} />
                      <meshStandardMaterial color="#cbd5e1" metalness={0.92} roughness={0.22} />
                    </mesh>
                  ))}

                {/* Exact CAD mesh group */}
                <group
                  scale={[inst.scale, inst.scale, inst.scale * zScale]}
                >
                  <group position={[-inst.meshLocalCenterX, -inst.meshLocalCenterY, 0]}>
                    {geos.body && (
                      <mesh geometry={geos.body} castShadow receiveShadow>
                        <meshPhysicalMaterial
                          color={bodyMat.color}
                          roughness={bodyMat.roughness}
                          metalness={bodyMat.metalness}
                          clearcoat={bodyMat.clearcoat}
                          clearcoatRoughness={bodyMat.clearcoatRoughness}
                          envMapIntensity={bodyMat.envMapIntensity}
                          bumpMap={fdmBump ?? undefined}
                          bumpScale={fdmBump ? bodyMat.bumpScale : 0}
                          transparent={needsTransparentMat}
                          opacity={effectiveOpacity}
                          emissive={isSelected ? '#38bdf8' : '#000000'}
                          emissiveIntensity={isSelected ? 0.14 : 0}
                        />
                      </mesh>
                    )}
                    {geos.base && (
                      <mesh geometry={geos.base} castShadow receiveShadow>
                        <meshPhysicalMaterial
                          color={baseMat.color}
                          roughness={baseMat.roughness}
                          metalness={baseMat.metalness}
                          clearcoat={baseMat.clearcoat}
                          clearcoatRoughness={baseMat.clearcoatRoughness}
                          transparent={needsTransparentMat}
                          opacity={effectiveOpacity}
                        />
                      </mesh>
                    )}
                    {geos.acrylic && (
                      <mesh name="acrylic_mesh" geometry={geos.acrylic} castShadow={!acBase.transparent} receiveShadow>
                        <meshPhysicalMaterial
                          color={acBase.color}
                          roughness={acBase.roughness}
                          metalness={acBase.metalness}
                          transmission={isSoftwareGl || needsTransparentMat ? 0 : acBase.transmission}
                          transparent={acBase.transparent || needsTransparentMat}
                          opacity={needsTransparentMat ? effectiveOpacity * acBase.opacity : acBase.opacity}
                          ior={acBase.ior}
                          thickness={acBase.thickness}
                          emissive={acBase.emissiveColor}
                          emissiveIntensity={acBase.emissiveIntensity}
                          envMapIntensity={acBase.envMapIntensity}
                        />
                      </mesh>
                    )}
                    {geos.retainer && (
                      <mesh geometry={geos.retainer} castShadow receiveShadow>
                        <meshStandardMaterial color="#475569" roughness={0.5} metalness={0.08} />
                      </mesh>
                    )}
                  </group>
                </group>
              </group>
            );
          })}
        </group>
      </group>
    </>
  );
};

export const CommercialViewport = forwardRef<CommercialViewportHandle, CommercialViewportProps>(
  (
    {
      project,
      params,
      pose,
      instances,
      overflowsArea,
      activeStep,
      compareMode,
      splitPercent,
      onSplitPercentChange,
      selectedLetterId,
      onSelectLetter,
      isPlaying,
      animProgress,
      onChangeQuad,
      onChangeRulerPoints,
      onNudgeSignGlobal,
      onNudgeLetter,
      onDropImageFile,
      onAnimStageLabel,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const sceneApiRef = useRef<SceneApi | null>(null);
    const imgRef = useRef<HTMLImageElement | null>(null);
    const [box, setBox] = useState({ w: 800, h: 450 });
    const [isSoftwareGl, setIsSoftwareGl] = useState(false);
    const [dragState, setDragState] = useState<{
      kind: 'corner' | 'poly' | 'ruler-p1' | 'ruler-p2' | 'split' | 'sign' | 'letter';
      index?: number;
      letterId?: string;
      startClientX: number;
      startClientY: number;
      startQuad: QuadPoints;
      startRuler: [Vec2, Vec2];
    } | null>(null);

    // Track container size to keep photo, WebGL canvas & SVG overlay 100% locked
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const update = () => {
        const r = el.getBoundingClientRect();
        if (r.width > 10 && r.height > 10) setBox({ w: r.width, h: r.height });
      };
      update();
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }, []);

    // Compute exact letterbox contain rectangle matching photo aspect
    const photoW = project.photo?.width ?? 1600;
    const photoH = project.photo?.height ?? 900;
    const photoAspect = photoW / Math.max(1, photoH);
    const containerAspect = box.w / Math.max(1, box.h);

    const frameRect = useMemo(() => {
      let fw = box.w;
      let fh = box.h;
      if (containerAspect > photoAspect) {
        fh = box.h;
        fw = fh * photoAspect;
      } else {
        fw = box.w;
        fh = fw / photoAspect;
      }
      return { w: Math.max(120, fw), h: Math.max(90, fh) };
    }, [box.w, box.h, containerAspect, photoAspect]);

    // Helper: composites graded real facade photo + WebGL render frame into a single crisp canvas
    const compositeToCanvas = (
      targetCtx: CanvasRenderingContext2D,
      outW: number,
      outH: number,
      opts: {
        useAnimState?: boolean;
        progressOverride?: number;
        overrideTod01?: number;
        overrideLed01?: number;
        overrideYawDeg?: number;
        overridePitchDeg?: number;
        overrideZoom?: number;
        includeCaption?: boolean;
        captionOverride?: { badge: string; title: string; subtitle?: string };
        photoOnly?: boolean;
      }
    ) => {
      const img = imgRef.current;
      const anim = opts.useAnimState
        ? evaluateCommercialAnimationAt(
            opts.progressOverride ?? animProgress,
            project.animation,
            project.lighting.timeOfDay,
            instances.some((i) => i.letter.leds.length > 0) && project.lighting.ledMode === 'on',
            Math.max(60, params.totalDepthMm * 2.5)
          )
        : null;

      const tod01 = opts.overrideTod01 ?? anim?.timeOfDay01 ?? timeOfDayToScalar(project.lighting.timeOfDay);
      const zoom = opts.overrideZoom ?? anim?.camZoom ?? 1;
      const panX = anim?.camPanX ?? 0;
      const panY = anim?.camPanY ?? 0;

      targetCtx.fillStyle = '#0b1020';
      targetCtx.fillRect(0, 0, outW, outH);

      if (img && img.complete && img.naturalWidth > 0) {
        // Cover-fit photo to export aspect ratio preserving natural proportions
        const ia = img.naturalWidth / img.naturalHeight;
        const oa = outW / Math.max(1, outH);
        let drawW = outW;
        let drawH = outH;
        if (oa > ia) {
          drawW = outW * zoom;
          drawH = (outW / ia) * zoom;
        } else {
          drawH = outH * zoom;
          drawW = outH * ia * zoom;
        }
        const dx = (outW - drawW) * 0.5 + panX * outW;
        const dy = (outH - drawH) * 0.5 + panY * outH;

        targetCtx.save();
        targetCtx.filter = opts.photoOnly ? 'none' : getPhotoCssFilter(tod01);
        targetCtx.drawImage(img, dx, dy, drawW, drawH);
        targetCtx.restore();

        // Draw animated quad calibration highlight if installation step 2
        if (anim && anim.areaOutlineAlpha > 0.02 && !opts.photoOnly) {
          targetCtx.save();
          targetCtx.translate(dx, dy);
          drawQuadOverlayOnCanvas(targetCtx, project.quad, drawW, drawH, anim.areaOutlineAlpha);
          targetCtx.restore();
        }

        if (!opts.photoOnly && sceneApiRef.current) {
          const webglCanvas = sceneApiRef.current.renderRawWebgl(
            Math.max(256, Math.round(drawW / zoom)),
            Math.max(180, Math.round(drawH / zoom)),
            {
              useAnimState: opts.useAnimState,
              progressOverride: opts.progressOverride,
              overrideTod01: tod01,
              overrideLed01: opts.overrideLed01,
              overrideYawDeg: opts.overrideYawDeg,
              overridePitchDeg: opts.overridePitchDeg,
              overrideZoom: 1,
            }
          );
          targetCtx.drawImage(webglCanvas, dx, dy, drawW, drawH);
        }
      }

      if (opts.includeCaption) {
        const cap = opts.captionOverride ?? {
          badge: anim?.stageBadge ?? 'ESCENARIO COMERCIAL',
          title: anim?.stageTitle ?? project.name,
          subtitle:
            anim?.stageSubtitle ??
            `${(project.calibration.widthMm / 10).toFixed(0)} × ${(project.calibration.heightMm / 10).toFixed(0)} cm · ${params.printMaterial}`,
        };
        drawCaptionBar(
          targetCtx,
          outW,
          outH,
          cap.badge,
          cap.title,
          cap.subtitle,
          'META PIXEL · CORPOREO 3D'
        );
      }
    };

    // Imperative export handle
    useImperativeHandle(ref, () => ({
      exportStill: async ({ width, height, format, quality, includeCaption }) => {
        const comp = document.createElement('canvas');
        comp.width = width;
        comp.height = height;
        const ctx = comp.getContext('2d');
        if (!ctx) throw new Error('No se pudo crear el lienzo de exportación.');
        compositeToCanvas(ctx, width, height, { useAnimState: false, includeCaption });
        const { bytes, mimeType, ext } = await exportStillBytes(comp, format, quality);
        const prefix = sanitizeFilePrefix(project.name || 'ESCENARIO');
        return { bytes, fileName: `${prefix}_FOTOMONTAJE_${width}x${height}.${ext}`, mimeType };
      },
      exportBeforeAfter: async ({ width, height, format, quality }) => {
        const comp = document.createElement('canvas');
        comp.width = width;
        comp.height = height;
        const ctx = comp.getContext('2d');
        if (!ctx) throw new Error('No se pudo crear el lienzo de comparación.');

        // Draw left half (original photo) and right half (3D photomontage)
        compositeToCanvas(ctx, width, height, { useAnimState: false, photoOnly: true });
        ctx.save();
        ctx.beginPath();
        ctx.rect(width * 0.5, 0, width * 0.5, height);
        ctx.clip();
        compositeToCanvas(ctx, width, height, { useAnimState: false });
        ctx.restore();

        // Crisp center divider line & labels
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(width * 0.5 - 2, 0, 4, height);
        ctx.fillStyle = 'rgba(11,16,32,0.82)';
        ctx.fillRect(20, 20, 110, 32);
        ctx.fillRect(width - 140, 20, 120, 32);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ANTES', 75, 36);
        ctx.fillText('DESPUÉS 3D', width - 80, 36);

        const { bytes, mimeType, ext } = await exportStillBytes(comp, format, quality);
        const prefix = sanitizeFilePrefix(project.name || 'ESCENARIO');
        return { bytes, fileName: `${prefix}_ANTES_DESPUES.${ext}`, mimeType };
      },
      exportMultiAngleZip: async ({ width, height, format, quality }) => {
        const comp = document.createElement('canvas');
        comp.width = width;
        comp.height = height;
        const ctx = comp.getContext('2d');
        if (!ctx) throw new Error('No se pudo crear el lienzo.');
        const views = [
          { label: '01_DIA', tod: 0, led: 0, yaw: 0, zoom: 1 },
          { label: '02_ATARDECER', tod: 0.5, led: 0.75, yaw: 0, zoom: 1.04 },
          { label: '03_NOCHE_LED', tod: 1.0, led: 1.1, yaw: 0, zoom: 1.04 },
          { label: '04_DETALLE_3D', tod: 0.85, led: 1.0, yaw: -2.2, zoom: 1.24 },
        ];
        const prefix = sanitizeFilePrefix(project.name || 'ESCENARIO');
        const items: Array<{ fileName: string; bytes: Uint8Array }> = [];
        for (const v of views) {
          compositeToCanvas(ctx, width, height, {
            useAnimState: false,
            overrideTod01: v.tod,
            overrideLed01: v.led,
            overrideYawDeg: v.yaw,
            overrideZoom: v.zoom,
          });
          const { bytes, ext } = await exportStillBytes(comp, format, quality);
          items.push({ fileName: `${prefix}_${v.label}.${ext}`, bytes });
        }
        const zipBytes = await bundleImagesToZip(items);
        return { bytes: zipBytes, fileName: `${prefix}_SERIE_COMERCIAL.zip`, mimeType: 'application/zip' };
      },
      exportAnimation: async (onProgress) => {
        const a = project.animation;
        const prefix = sanitizeFilePrefix(project.name || 'ESCENARIO');
        const renderFrame = (_idx: number, _total: number, p01: number, ctx: CanvasRenderingContext2D) => {
          compositeToCanvas(ctx, ctx.canvas.width, ctx.canvas.height, {
            useAnimState: true,
            progressOverride: p01,
            includeCaption: a.includeCaption,
          });
        };
        if (a.format === 'gif') {
          return exportAnimationGif({
            width: a.width,
            height: a.height,
            durationSec: a.durationSec,
            fps: a.fps,
            filePrefix: prefix,
            renderFrame,
            onProgress,
          });
        }
        if (a.format === 'png-seq') {
          return exportPngSequenceZip({
            width: a.width,
            height: a.height,
            durationSec: a.durationSec,
            fps: a.fps,
            filePrefix: prefix,
            renderFrame,
            onProgress,
          });
        }
        return exportAnimationMp4OrWebm({
          width: a.width,
          height: a.height,
          durationSec: a.durationSec,
          fps: a.fps,
          quality: a.quality,
          filePrefix: prefix,
          renderFrame,
          onProgress,
        });
      },
      captureRenderDataUrl: (width, height) => {
        const comp = document.createElement('canvas');
        comp.width = width;
        comp.height = height;
        const ctx = comp.getContext('2d');
        if (!ctx) return null;
        compositeToCanvas(ctx, width, height, { useAnimState: false });
        return comp.toDataURL('image/jpeg', 0.9);
      },
    }));

    // Live animation state for CSS photo filter matching
    const liveAnim =
      isPlaying || animProgress > 0.0005
        ? evaluateCommercialAnimationAt(
            animProgress,
            project.animation,
            project.lighting.timeOfDay,
            instances.some((i) => i.letter.leds.length > 0) && project.lighting.ledMode === 'on',
            Math.max(60, params.totalDepthMm * 2.5)
          )
        : null;

    const activeTod01 = liveAnim?.timeOfDay01 ?? timeOfDayToScalar(project.lighting.timeOfDay);
    const activeZoom = (liveAnim?.camZoom ?? 1) * (project.photo?.zoom ?? 1);
    const activePanX = (liveAnim?.camPanX ?? 0) + (project.photo?.panX ?? 0);
    const activePanY = (liveAnim?.camPanY ?? 0) + (project.photo?.panY ?? 0);

    // Perspective-correct grid lines over the user's quad
    const gridLines = useMemo(
      () => (project.camera.showGrid ? buildHomographyGridLines(project.quad, 8, 3) : []),
      [project.camera.showGrid, project.quad]
    );

    // Project letter drag anchors into normalized image space for direct manipulation
    const HNorm = useMemo(
      () =>
        computeHomography(
          [
            [-pose.planeWidthMm * 0.5, pose.planeHeightMm * 0.5],
            [pose.planeWidthMm * 0.5, pose.planeHeightMm * 0.5],
            [pose.planeWidthMm * 0.5, -pose.planeHeightMm * 0.5],
            [-pose.planeWidthMm * 0.5, -pose.planeHeightMm * 0.5],
          ],
          project.quad
        ),
      [pose.planeWidthMm, pose.planeHeightMm, project.quad]
    );

    // Handle pointer move/up globally while dragging quad corners, ruler, split bar, or letters
    useEffect(() => {
      if (!dragState) return;
      const onMove = (e: PointerEvent) => {
        const dxNorm = (e.clientX - dragState.startClientX) / Math.max(1, frameRect.w * activeZoom);
        const dyNorm = (e.clientY - dragState.startClientY) / Math.max(1, frameRect.h * activeZoom);

        if (dragState.kind === 'split') {
          const rect = containerRef.current?.getBoundingClientRect();
          if (!rect) return;
          const pct = Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100));
          onSplitPercentChange(pct);
          return;
        }
        if (dragState.kind === 'corner' && dragState.index !== undefined) {
          const next = dragState.startQuad.map((pt) => [pt[0], pt[1]] as Vec2) as QuadPoints;
          next[dragState.index] = [
            Math.max(0.01, Math.min(0.99, dragState.startQuad[dragState.index][0] + dxNorm)),
            Math.max(0.01, Math.min(0.99, dragState.startQuad[dragState.index][1] + dyNorm)),
          ];
          onChangeQuad(next);
          return;
        }
        if (dragState.kind === 'poly') {
          const next = dragState.startQuad.map(
            (pt) =>
              [
                Math.max(0.01, Math.min(0.99, pt[0] + dxNorm)),
                Math.max(0.01, Math.min(0.99, pt[1] + dyNorm)),
              ] as Vec2
          ) as QuadPoints;
          onChangeQuad(next);
          return;
        }
        if (dragState.kind === 'ruler-p1') {
          onChangeRulerPoints(
            [
              Math.max(0.01, Math.min(0.99, dragState.startRuler[0][0] + dxNorm)),
              Math.max(0.01, Math.min(0.99, dragState.startRuler[0][1] + dyNorm)),
            ],
            dragState.startRuler[1]
          );
          return;
        }
        if (dragState.kind === 'ruler-p2') {
          onChangeRulerPoints(dragState.startRuler[0], [
            Math.max(0.01, Math.min(0.99, dragState.startRuler[1][0] + dxNorm)),
            Math.max(0.01, Math.min(0.99, dragState.startRuler[1][1] + dyNorm)),
          ]);
          return;
        }
        if (dragState.kind === 'sign' && !project.composition.locked) {
          const dxMm = (e.movementX / Math.max(1, frameRect.w * activeZoom)) * pose.planeWidthMm * 1.4;
          const dyMm = -(e.movementY / Math.max(1, frameRect.h * activeZoom)) * pose.planeHeightMm * 1.4;
          onNudgeSignGlobal(dxMm, dyMm);
          return;
        }
        if (dragState.kind === 'letter' && dragState.letterId && !project.composition.locked) {
          const dxMm = (e.movementX / Math.max(1, frameRect.w * activeZoom)) * pose.planeWidthMm * 1.4;
          const dyMm = -(e.movementY / Math.max(1, frameRect.h * activeZoom)) * pose.planeHeightMm * 1.4;
          onNudgeLetter(dragState.letterId, dxMm, dyMm);
        }
      };
      const onUp = () => setDragState(null);
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      return () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
    }, [
      dragState,
      frameRect,
      activeZoom,
      pose.planeWidthMm,
      pose.planeHeightMm,
      project.composition.locked,
      onChangeQuad,
      onChangeRulerPoints,
      onNudgeSignGlobal,
      onNudgeLetter,
      onSplitPercentChange,
    ]);

    const showEditingQuad =
      activeStep === 'area' || (project.camera.showAreaOutline && compareMode !== 'original');

    return (
      <div
        ref={containerRef}
        className="flex-1 relative bg-[#070B16] flex items-center justify-center overflow-hidden select-none min-w-0 min-h-0"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f && /^image\/(jpe?g|png|webp)$/i.test(f.type)) {
            onDropImageFile(f);
          }
        }}
      >
        {!project.photo ? (
          <div className="p-8 text-center space-y-2 border border-dashed border-[rgba(148,163,184,0.28)] rounded-xl max-w-md">
            <p className="text-sm font-semibold text-[#F8FAFC]">Arrastrá una fotografía de fachada</p>
            <p className="text-xs text-[#94A3B8]">
              Soporta JPG, PNG y WEBP. Usá el panel derecho para subir una foto o elegir una fachada de ejemplo.
            </p>
          </div>
        ) : (
          <div
            className="relative overflow-hidden shadow-2xl border border-[rgba(148,163,184,0.16)]"
            style={{
              width: `${frameRect.w}px`,
              height: `${frameRect.h}px`,
            }}
          >
            {/* Transformed viewport frame (shared identically by photo, WebGL & SVG handles) */}
            <div
              className="absolute inset-0 origin-center"
              style={{
                transform: `translate(${activePanX * frameRect.w}px, ${activePanY * frameRect.h}px) scale(${activeZoom}) rotate(${project.photo.rotationDeg}deg)`,
              }}
            >
              {/* Layer 1: Real Facade Photograph with photographic time-of-day grading */}
              <img
                ref={imgRef}
                src={project.photo.dataUrl}
                alt={project.photo.fileName}
                referrerPolicy="no-referrer"
                draggable={false}
                className="w-full h-full object-fill pointer-events-none"
                style={{
                  filter: compareMode === 'original' ? 'none' : getPhotoCssFilter(activeTod01),
                }}
              />

              {/* Layer 2: 3D Calibrated Signage WebGL Canvas (clipped in split compare mode) */}
              {compareMode !== 'original' && (
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={
                    compareMode === 'split'
                      ? { clipPath: `inset(0 0 0 ${splitPercent}%)` }
                      : undefined
                  }
                >
                  <Canvas
                    shadows={!isSoftwareGl}
                    dpr={isSoftwareGl ? 1 : [1, 2]}
                    gl={{
                      alpha: true,
                      antialias: !isSoftwareGl,
                      preserveDrawingBuffer: true,
                      toneMapping: THREE.ACESFilmicToneMapping,
                      toneMappingExposure: 1.05,
                      outputColorSpace: THREE.SRGBColorSpace,
                      powerPreference: 'high-performance',
                    }}
                    camera={{ fov: pose.fovDeg, near: 5, far: 40000 }}
                    onCreated={({ gl }) => {
                      setIsSoftwareGl(detectSoftwareWebGL(gl.getContext()));
                    }}
                  >
                    <CommercialSceneContent
                      project={project}
                      params={params}
                      pose={pose}
                      instances={instances}
                      isSoftwareGl={isSoftwareGl}
                      isPlaying={isPlaying}
                      animProgress={animProgress}
                      selectedLetterId={selectedLetterId}
                      sceneApiRef={sceneApiRef}
                      onAnimStageLabel={onAnimStageLabel}
                    />
                  </Canvas>
                </div>
              )}

              {/* Layer 3: Untouched Original Half for Split Comparison */}
              {compareMode === 'split' && (
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{ clipPath: `inset(0 ${100 - splitPercent}% 0 0)` }}
                >
                  <img
                    src={project.photo.dataUrl}
                    alt="Original sin cartel"
                    draggable={false}
                    className="w-full h-full object-fill"
                  />
                </div>
              )}

              {/* Layer 4: Interactive SVG Calibration Quad, Grid, Ruler & Letter Handles */}
              <svg
                className="absolute inset-0 w-full h-full"
                viewBox={`0 0 ${frameRect.w} ${frameRect.h}`}
              >
                {/* Animated installation area highlight */}
                {liveAnim && liveAnim.areaOutlineAlpha > 0.02 && (
                  <polygon
                    points={project.quad.map((p) => `${p[0] * frameRect.w},${p[1] * frameRect.h}`).join(' ')}
                    fill="rgba(56,189,248,0.14)"
                    stroke="#38bdf8"
                    strokeWidth={2.5}
                    strokeDasharray="8 6"
                    opacity={liveAnim.areaOutlineAlpha}
                  />
                )}

                {/* Perspective-correct homography grid */}
                {gridLines.map(([a, b], idx) => (
                  <line
                    key={idx}
                    x1={a[0] * frameRect.w}
                    y1={a[1] * frameRect.h}
                    x2={b[0] * frameRect.w}
                    y2={b[1] * frameRect.h}
                    stroke="rgba(56,189,248,0.45)"
                    strokeWidth={1}
                  />
                ))}

                {/* Interactive Quad Area Editor */}
                {showEditingQuad && (
                  <>
                    <polygon
                      points={project.quad.map((p) => `${p[0] * frameRect.w},${p[1] * frameRect.h}`).join(' ')}
                      fill={activeStep === 'area' ? 'rgba(56,189,248,0.10)' : 'transparent'}
                      stroke={pose.valid ? '#38bdf8' : '#f43f5e'}
                      strokeWidth={activeStep === 'area' ? 2 : 1.25}
                      strokeDasharray={activeStep === 'area' ? '7 4' : '4 5'}
                      className={activeStep === 'area' ? 'cursor-move' : 'pointer-events-none'}
                      onPointerDown={(e) => {
                        if (activeStep !== 'area') return;
                        e.stopPropagation();
                        setDragState({
                          kind: 'poly',
                          startClientX: e.clientX,
                          startClientY: e.clientY,
                          startQuad: project.quad,
                          startRuler: [project.calibration.ruler.p1, project.calibration.ruler.p2],
                        });
                      }}
                    />

                    {activeStep === 'area' &&
                      project.quad.map((pt, i) => {
                        const cx = pt[0] * frameRect.w;
                        const cy = pt[1] * frameRect.h;
                        const labels = ['SI', 'SD', 'ID', 'II'];
                        return (
                          <g
                            key={i}
                            className="cursor-grab active:cursor-grabbing"
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setDragState({
                                kind: 'corner',
                                index: i,
                                startClientX: e.clientX,
                                startClientY: e.clientY,
                                startQuad: project.quad,
                                startRuler: [project.calibration.ruler.p1, project.calibration.ruler.p2],
                              });
                            }}
                          >
                            <circle cx={cx} cy={cy} r={14} fill="rgba(56,189,248,0.16)" />
                            <circle cx={cx} cy={cy} r={7.5} fill="#0b1020" stroke="#38bdf8" strokeWidth={2.5} />
                            <text
                              x={cx}
                              y={cy - 13}
                              textAnchor="middle"
                              fill="#f8fafc"
                              fontSize="10"
                              fontWeight="700"
                              className="pointer-events-none"
                            >
                              {labels[i]}
                            </text>
                          </g>
                        );
                      })}
                  </>
                )}

                {/* 2-Point Reference Ruler for real-world scale calibration */}
                {(project.camera.showRulerOverlay || (activeStep === 'area' && project.calibration.ruler.enabled)) && (
                  <g>
                    <line
                      x1={project.calibration.ruler.p1[0] * frameRect.w}
                      y1={project.calibration.ruler.p1[1] * frameRect.h}
                      x2={project.calibration.ruler.p2[0] * frameRect.w}
                      y2={project.calibration.ruler.p2[1] * frameRect.h}
                      stroke="#fbbf24"
                      strokeWidth={2.5}
                      strokeDasharray="5 3"
                    />
                    {(['p1', 'p2'] as const).map((key) => {
                      const pt = project.calibration.ruler[key];
                      return (
                        <circle
                          key={key}
                          cx={pt[0] * frameRect.w}
                          cy={pt[1] * frameRect.h}
                          r={8}
                          fill="#0b1020"
                          stroke="#fbbf24"
                          strokeWidth={2.5}
                          className="cursor-grab"
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            setDragState({
                              kind: key === 'p1' ? 'ruler-p1' : 'ruler-p2',
                              startClientX: e.clientX,
                              startClientY: e.clientY,
                              startQuad: project.quad,
                              startRuler: [project.calibration.ruler.p1, project.calibration.ruler.p2],
                            });
                          }}
                        />
                      );
                    })}
                  </g>
                )}

                {/* Direct letter selection & drag handles on photo plane (Step 3 / Step 4) */}
                {(activeStep === 'cartel' || activeStep === 'estilo') &&
                  !project.composition.locked &&
                  HNorm &&
                  instances.map((inst) => {
                    const p = applyHomography(HNorm, [inst.centerXMm, inst.centerYMm]);
                    const cx = p[0] * frameRect.w;
                    const cy = p[1] * frameRect.h;
                    const sel = selectedLetterId === inst.letter.letterId;
                    return (
                      <g
                        key={inst.letter.letterId}
                        className="cursor-move"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          onSelectLetter(inst.letter.letterId);
                          setDragState({
                            kind: 'letter',
                            letterId: inst.letter.letterId,
                            startClientX: e.clientX,
                            startClientY: e.clientY,
                            startQuad: project.quad,
                            startRuler: [project.calibration.ruler.p1, project.calibration.ruler.p2],
                          });
                        }}
                      >
                        <circle
                          cx={cx}
                          cy={cy}
                          r={sel ? 11 : 7}
                          fill={sel ? 'rgba(56,189,248,0.35)' : 'rgba(11,16,32,0.55)'}
                          stroke={sel ? '#38bdf8' : 'rgba(248,250,252,0.75)'}
                          strokeWidth={sel ? 2.5 : 1.5}
                        />
                        {sel && (
                          <text
                            x={cx}
                            y={cy - 15}
                            textAnchor="middle"
                            fill="#7dd3fc"
                            fontSize="10"
                            fontWeight="700"
                          >
                            {inst.letter.letterName}
                          </text>
                        )}
                      </g>
                    );
                  })}
              </svg>
            </div>

            {/* Draggable Before/After Split Bar */}
            {compareMode === 'split' && (
              <div
                className="absolute top-0 bottom-0 z-20 cursor-ew-resize flex items-center justify-center"
                style={{ left: `${splitPercent}%`, width: '24px', marginLeft: '-12px' }}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDragState({
                    kind: 'split',
                    startClientX: e.clientX,
                    startClientY: e.clientY,
                    startQuad: project.quad,
                    startRuler: [project.calibration.ruler.p1, project.calibration.ruler.p2],
                  });
                }}
              >
                <div className="w-[2px] h-full bg-[#38bdf8]" />
                <div className="absolute w-7 h-7 rounded-full bg-[#0b1020] border-2 border-[#38bdf8] text-[#f8fafc] text-[10px] font-bold flex items-center justify-center shadow">
                  ↔
                </div>
              </div>
            )}

            {/* Quiet Top-Left Status Readout (no pill clutter) */}
            <div className="pointer-events-none absolute top-2.5 left-2.5 px-2.5 py-1 rounded bg-[#0B1020]/82 text-[10.5px] text-[#E2E8F0] flex items-center gap-2">
              <span>
                {pose.valid
                  ? project.calibration.status === 'calibrated'
                    ? 'Escala calibrada'
                    : project.calibration.status === 'partial'
                      ? 'Escala parcial'
                      : 'Escala estimada'
                  : 'Área inválida'}
              </span>
              {pose.valid && (
                <>
                  <span className="text-[#64748B]">·</span>
                  <span className="font-mono tabular-nums text-[#94A3B8]">
                    Error ±{pose.meanReprojErrPx.toFixed(1)} px
                  </span>
                </>
              )}
              {liveAnim?.is25DHint && (
                <>
                  <span className="text-[#64748B]">·</span>
                  <span className="text-[#7DD3FC]">Composición 2.5D</span>
                </>
              )}
              {overflowsArea && (
                <>
                  <span className="text-[#64748B]">·</span>
                  <span className="text-amber-300 font-medium">Excede el área</span>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  }
);

CommercialViewport.displayName = 'CommercialViewport';
