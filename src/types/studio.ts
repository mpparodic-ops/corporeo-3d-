import type { Vec3 } from './corporeo';

export type WorkspaceMode =
  | 'bento'
  | 'cad'
  | 'commercial'
  | 'assembly'
  | 'studio'
  | 'manufacturing';
export type StudioSubTab = 'animacion' | 'foto';

export type AssemblyStageId =
  | 'presentacion'
  | 'preparacion-base'
  | 'instalacion-leds'
  | 'union-base-cuerpo'
  | 'instalacion-acrilico'
  | 'cierre-bloqueo'
  | 'producto-terminado';

export type AssemblyNodeId =
  | 'CUERPO'
  | 'BASE'
  | 'ACRILICO'
  | 'RETENEDOR'
  | 'LEDS'
  | 'TORNILLOS'
  | 'PESTANAS';

export interface AssemblyPartNode {
  id: AssemblyNodeId;
  label: string;
  count: number;
  dependsOn: AssemblyNodeId[];
  axis: Vec3;
  insertionDirection: Vec3;
  confidence: 'exacto' | 'aproximado';
  note: string;
}

export interface AssemblyStageSpec {
  id: AssemblyStageId;
  index: number; // 1-based sequential index after adaptive filtering
  nominalStageNumber: number; // 1..7 nominal stage
  title: string;
  shortTitle: string;
  description: string;
  focusParts: AssemblyNodeId[];
  durationWeight: number;
  startProgress: number; // 0..1 normalized
  endProgress: number; // 0..1 normalized
  confidence: 'exacto' | 'aproximado';
  confidenceNote: string;
}

export interface AssemblySequencePlan {
  letterName: string;
  assemblySystem: 'mixed-screws' | 'snap-fit' | 'hybrid';
  hasAcrylic: boolean;
  hasRetainer: boolean;
  retainerLabel: 'RETENEDOR' | 'COMPONENTES_AUXILIARES' | null;
  hasLeds: boolean;
  hasScrews: boolean;
  hasSnapTabs: boolean;
  nodes: AssemblyPartNode[];
  topologicalOrder: AssemblyNodeId[];
  hasCycles: boolean;
  stages: AssemblyStageSpec[];
  omittedStages: Array<{ nominalStageNumber: number; reason: string }>;
  totalPullDistanceMm: number;
  letterDepthMm: number;
  letterMaxDimMm: number;
}

export interface AssemblyLabelAnchor {
  id: string;
  title: string;
  detail: string;
  position: Vec3; // World position in letter mm (already offset)
  confidence: 'exacto' | 'aproximado';
}

export interface AssemblyFrameState {
  progress: number;
  exploded: boolean;
  activeStage: AssemblyStageSpec;
  stageLocalProgress: number; // 0..1 within activeStage
  bodyOffset: Vec3;
  baseOffset: Vec3;
  acrylicOffset: Vec3;
  retainerOffset: Vec3;
  ledOffsets: Vec3[]; // relative to base position!
  screwOffsets: Vec3[]; // relative to final body/base position!
  snapTabFlexFactor: number; // 0..1 subtle visual flex pulse during engagement
  ledPowerFactor: number; // 0..1 (always 0 if hasLeds is false)
  baseHighlightFactor: number; // 0..1 highlight mounting/LED zones during Stage 2
  orbitYawOffsetDeg: number; // subtle presentation turntable in final stage
  labels: AssemblyLabelAnchor[];
}

export type BodyFinish = 'mate' | 'satinado' | 'brillante';
export type AcrylicStyle = 'opal' | 'transparent' | 'translucent' | 'color';
export type LedTempPreset = 'cool' | 'neutral' | 'warm' | 'rgb';
export type StudioScenario = 'studio-neutral' | 'wall' | 'commercial' | 'technical';
export type StudioBgTone = 'white' | 'gray' | 'black';
export type StudioCameraPreset =
  | 'front'
  | 'side'
  | 'top'
  | 'isometric'
  | 'three-quarter'
  | 'detail';

export interface StudioRenderSettings {
  // Apariencia del cuerpo
  bodyColor: string;
  bodyFinish: BodyFinish;
  // Apariencia de la base posterior
  baseColor: string;
  baseFinish: BodyFinish;
  // Textura procedural FDM
  showLayerLines: boolean;
  // Acrílico frontal
  acrylicStyle: AcrylicStyle;
  acrylicColor: string;
  acrylicDiffusion: number; // 0..1
  // Iluminación LED (solo activa si la letra tiene módulos LED reales)
  ledsEnabled: boolean;
  ledTempPreset: LedTempPreset;
  ledCustomColor: string;
  ledIntensity: number; // 0.1..2.0
  // Escenario y fondo
  scenario: StudioScenario;
  bgTone: StudioBgTone;
  wallColor: string;
  // Cámara
  cameraPreset: StudioCameraPreset;
  fovDeg: number; // 24..60
  // Anotaciones en animación
  showLabels: boolean;
}

export type AnimationExportFormat = 'mp4' | 'gif' | 'png-seq';
export type StillExportFormat = 'png' | 'jpeg';

export interface AnimationExportSettings {
  format: AnimationExportFormat;
  width: number;
  height: number;
  durationSec: number;
  fps: number;
  quality: number; // 0.5..1.0
  includeLabels: boolean;
  includeCaptions: boolean;
  cameraPreset: StudioCameraPreset | 'current';
  bgToneOverride: StudioBgTone | 'scenario';
}

export interface StillExportSettings {
  format: StillExportFormat;
  width: number;
  height: number;
  quality: number; // 0.6..1.0
  includeCaption: boolean;
}

export interface SavedStudioView {
  id: string;
  name: string;
  position: Vec3;
  target: Vec3;
  fovDeg: number;
  scenario: StudioScenario;
  createdAt: string;
}

export const DEFAULT_STUDIO_SETTINGS: StudioRenderSettings = {
  bodyColor: '#1f242b',
  bodyFinish: 'satinado',
  baseColor: '#2c333d',
  baseFinish: 'mate',
  showLayerLines: true,
  acrylicStyle: 'opal',
  acrylicColor: '#f8fafc',
  acrylicDiffusion: 0.85,
  ledsEnabled: true,
  ledTempPreset: 'neutral',
  ledCustomColor: '#38bdf8',
  ledIntensity: 1.0,
  scenario: 'studio-neutral',
  bgTone: 'gray',
  wallColor: '#d9d6cf',
  cameraPreset: 'three-quarter',
  fovDeg: 35,
  showLabels: true,
};

export const DEFAULT_ANIMATION_EXPORT_SETTINGS: AnimationExportSettings = {
  format: 'mp4',
  width: 1280,
  height: 720,
  durationSec: 12,
  fps: 24,
  quality: 0.88,
  includeLabels: true,
  includeCaptions: true,
  cameraPreset: 'three-quarter',
  bgToneOverride: 'scenario',
};

export const DEFAULT_STILL_EXPORT_SETTINGS: StillExportSettings = {
  format: 'png',
  width: 1920,
  height: 1080,
  quality: 0.92,
  includeCaption: false,
};

export const STUDIO_RESOLUTION_PRESETS: Array<{ label: string; width: number; height: number }> = [
  { label: 'HD (1280×720)', width: 1280, height: 720 },
  { label: 'Full HD (1920×1080)', width: 1920, height: 1080 },
  { label: 'QHD (2560×1440)', width: 2560, height: 1440 },
  { label: '4K UHD (3840×2160)', width: 3840, height: 2160 },
];
