import modernFacadeUrl from '../assets/images/facade_modern_storefront_1797697253772.jpg';
import brickFacadeUrl from '../assets/images/facade_brick_cafe_1797697255129.jpg';
import type { Vec2, Vec3 } from './corporeo';
import type { AcrylicStyle, BodyFinish, LedTempPreset } from './studio';

export type CommercialWorkMode = 'empty-facade' | 'reference-design';

export type CommercialStepId =
  | 'foto'
  | 'area'
  | 'cartel'
  | 'estilo'
  | 'exportar';

export type DimensionUnit = 'mm' | 'cm' | 'm';

export type ScaleCalibrationStatus = 'calibrated' | 'partial' | 'estimated';

export type SignageCategoryId =
  | 'letras'
  | 'paneles'
  | 'lonas'
  | 'luminosos'
  | 'especiales';

export type SignageTypeId =
  | 'letters-halo'
  | 'letters-frontlit'
  | 'letters-unlit'
  | 'letters-standoffs'
  | 'panel-acm'
  | 'panel-flat-sheet'
  | 'panel-trapezoidal'
  | 'panel-pvc-forex'
  | 'panel-acrylic'
  | 'banner-tensioned'
  | 'banner-frame'
  | 'lightbox-acrylic'
  | 'backlit-sign'
  | 'combo-acm-letters'
  | 'letters-metal-frame'
  | 'mixed-lighting-sign';

export type SignageFormatId =
  | 'horizontal'
  | 'vertical'
  | 'square'
  | 'panoramic'
  | 'custom';

export type TimeOfDayPreset = 'day' | 'sunset' | 'night';
export type LedDisplayMode = 'off' | 'on';
export type CommercialCompareMode = '3d' | 'original' | 'split';

export type CommercialAnimationKind =
  | 'installation'
  | 'cinematic'
  | 'day-night'
  | 'led-turn-on';

export type CameraMovePreset =
  | 'push-in'
  | 'lateral-pan'
  | 'perspective-shift'
  | 'detail-thickness'
  | 'facade-wide';

export type ExportAspectPreset = '16:9' | '9:16' | '1:1' | 'custom';
export type CommercialVideoFormat = 'mp4' | 'gif' | 'png-seq';

/**
 * 4 corners in normalized photo space [0..1, 0..1], origin top-left:
 * [0] TL, [1] TR, [2] BR, [3] BL.
 */
export type QuadPoints = [Vec2, Vec2, Vec2, Vec2];

export interface ReferenceRuler {
  enabled: boolean;
  p1: Vec2; // normalized image coords [0..1]
  p2: Vec2;
  realLengthMm: number;
  label: string;
}

export interface DimensionCalibration {
  widthMm: number;
  heightMm: number;
  displayUnit: DimensionUnit;
  knownWidth: boolean;
  knownHeight: boolean;
  status: ScaleCalibrationStatus;
  format: SignageFormatId;
  ruler: ReferenceRuler;
}

export interface CommercialPhotoState {
  id: string;
  fileName: string;
  dataUrl: string; // data URL or bundled asset URL
  width: number;
  height: number;
  isBundledSample: boolean;
  sampleId?: string;
  zoom: number;
  panX: number; // normalized fraction offset
  panY: number;
  rotationDeg: number;
}

export interface CommercialLetterPlacement {
  letterId: string;
  letterName: string;
  visible: boolean;
  offsetXMm: number; // relative offset from auto/base layout
  offsetYMm: number;
  scale: number; // multiplier around letter center
  rotationDeg: number;
  standoffMm: number; // distance from mounting plane
  lineIndex: number; // 0 = first line, 1 = second line, etc.
}

export type CompositionAlignment = 'left' | 'center' | 'right';

export interface CommercialComposition {
  letterIds: string[];
  preserveDxfRelative: boolean;
  globalOffsetXMm: number;
  globalOffsetYMm: number;
  globalScale: number;
  letterSpacingMm: number;
  wordGapMm: number;
  lineHeightFactor: number;
  alignment: CompositionAlignment;
  depthMultiplier: number; // visual depth fine-tune (default 1.0 = exact CAD depth)
  mountStandoffMm: number; // default standoff behind letters
  locked: boolean;
  perLetter: Record<string, CommercialLetterPlacement>;
}

export interface CommercialMaterialSettings {
  bodyColor: string;
  bodyFinish: BodyFinish;
  baseColor: string;
  baseFinish: BodyFinish;
  acrylicStyle: AcrylicStyle;
  acrylicColor: string;
  acrylicDiffusion: number;
  panelColor: string;
  panelFinish: BodyFinish;
  frameColor: string;
  bannerColor: string;
  showLayerLines: boolean;
  tempLetterOpacity: number; // 0.15..1 for aligning against reference design (Mode B)
}

export interface CommercialLightingSettings {
  timeOfDay: TimeOfDayPreset;
  ledMode: LedDisplayMode;
  ledTempPreset: LedTempPreset;
  ledCustomColor: string;
  ledIntensity: number; // 0.1..2.0
  haloEnabled: boolean;
  haloIntensity: number; // 0..2.0
  haloSpreadMm: number; // 12..80 mm
  shadowAzimuthDeg: number; // -180..180
  shadowElevationDeg: number; // 15..85
  shadowOpacity: number; // 0..0.9
  aoStrength: number; // 0..1
  photoAmbientMatch: number; // 0..1
}

export interface CommercialCameraSettings {
  fovDeg: number; // 24..68 (matches lens perspective)
  yawAdjustDeg: number; // manual fine correction -20..20
  pitchAdjustDeg: number; // -20..20
  rollAdjustDeg: number; // -15..15
  showGrid: boolean;
  showAreaOutline: boolean;
  showRulerOverlay: boolean;
}

export interface CommercialAnimationSettings {
  kind: CommercialAnimationKind;
  cameraMove: CameraMovePreset;
  durationSec: number;
  fps: number;
  aspect: ExportAspectPreset;
  width: number;
  height: number;
  format: CommercialVideoFormat;
  quality: number; // 0.5..1.0
  includeCaption: boolean;
}

export interface CommercialProject {
  version: 1;
  id: string;
  name: string;
  clientName: string;
  notes: string;
  createdAt: string;
  updatedAt: string;
  workMode: CommercialWorkMode;
  photo: CommercialPhotoState | null;
  quad: QuadPoints;
  calibration: DimensionCalibration;
  signageType: SignageTypeId;
  composition: CommercialComposition;
  materials: CommercialMaterialSettings;
  lighting: CommercialLightingSettings;
  camera: CommercialCameraSettings;
  animation: CommercialAnimationSettings;
  sourceDxfName: string | null;
}

export interface SignagePresetSpec {
  id: SignageTypeId;
  category: SignageCategoryId;
  name: string;
  shortDesc: string;
  hasBackingPanel: boolean;
  panelThicknessMm: number;
  panelStyle: 'none' | 'acm' | 'flat-sheet' | 'trapezoidal' | 'pvc' | 'acrylic' | 'banner' | 'lightbox';
  hasPerimeterFrame: boolean;
  frameWidthMm: number;
  frameDepthMm: number;
  hasMetalRails: boolean;
  hasTensionHardware: boolean;
  defaultStandoffMm: number;
  supportsHalo: boolean;
  supportsFrontLit: boolean;
  defaultPanelColor: string;
  defaultFrameColor: string;
  defaultPanelFinish: BodyFinish;
  panelMetalness: number;
  panelRoughness: number;
  badgeText: string;
}

export interface SolvedCameraPose {
  valid: boolean;
  position: Vec3; // Camera position in sign-plane mm space (sign centered at [0,0,0], normal +Z)
  quaternion: [number, number, number, number]; // [x,y,z,w]
  fovDeg: number;
  planeWidthMm: number;
  planeHeightMm: number;
  meanReprojErrPx: number;
  homography: number[]; // 3x3 row-major: plane (mm centered) -> image pixels
  invHomography: number[]; // 3x3 row-major: image pixels -> plane (mm centered)
  isConvex: boolean;
  reason?: string;
}

export interface SampleFacadeOption {
  id: string;
  label: string;
  description: string;
  url: string;
  width: number;
  height: number;
  defaultQuad: QuadPoints;
  defaultWidthMm: number;
  defaultHeightMm: number;
  defaultShadowAzimuthDeg: number;
  defaultShadowElevationDeg: number;
  defaultFovDeg: number;
}

export const SAMPLE_FACADES: SampleFacadeOption[] = [
  {
    id: 'modern-storefront',
    label: 'Fachada moderna (travertino)',
    description: 'Cenefa clara en hormigón y travertino con perspectiva 3/4.',
    url: modernFacadeUrl,
    width: 1408,
    height: 768,
    defaultQuad: [
      [0.193, 0.289],
      [0.728, 0.095],
      [0.728, 0.284],
      [0.193, 0.436],
    ],
    defaultWidthMm: 4800,
    defaultHeightMm: 1050,
    defaultShadowAzimuthDeg: -32,
    defaultShadowElevationDeg: 52,
    defaultFovDeg: 38,
  },
  {
    id: 'brick-boutique',
    label: 'Local urbano (ladrillo y cenefa oscura)',
    description: 'Panel oscuro liso entre columnas de ladrillo vista.',
    url: brickFacadeUrl,
    width: 1408,
    height: 768,
    defaultQuad: [
      [0.258, 0.029],
      [0.723, 0.245],
      [0.723, 0.44],
      [0.258, 0.305],
    ],
    defaultWidthMm: 3600,
    defaultHeightMm: 950,
    defaultShadowAzimuthDeg: 28,
    defaultShadowElevationDeg: 58,
    defaultFovDeg: 40,
  },
];

export const DEFAULT_QUAD: QuadPoints = [
  [0.22, 0.24],
  [0.78, 0.24],
  [0.78, 0.46],
  [0.22, 0.46],
];

export const DEFAULT_COMMERCIAL_CALIBRATION: DimensionCalibration = {
  widthMm: 3600,
  heightMm: 950,
  displayUnit: 'cm',
  knownWidth: true,
  knownHeight: false,
  status: 'partial',
  format: 'horizontal',
  ruler: {
    enabled: false,
    p1: [0.32, 0.5],
    p2: [0.32, 0.85],
    realLengthMm: 2100,
    label: 'Altura de puerta',
  },
};

export const DEFAULT_COMMERCIAL_COMPOSITION: CommercialComposition = {
  letterIds: [],
  preserveDxfRelative: true,
  globalOffsetXMm: 0,
  globalOffsetYMm: 0,
  globalScale: 1,
  letterSpacingMm: 22,
  wordGapMm: 75,
  lineHeightFactor: 1.28,
  alignment: 'center',
  depthMultiplier: 1.0,
  mountStandoffMm: 18,
  locked: false,
  perLetter: {},
};

export const DEFAULT_COMMERCIAL_MATERIALS: CommercialMaterialSettings = {
  bodyColor: '#1b2029',
  bodyFinish: 'satinado',
  baseColor: '#2c333d',
  baseFinish: 'mate',
  acrylicStyle: 'opal',
  acrylicColor: '#f8fafc',
  acrylicDiffusion: 0.85,
  panelColor: '#1f252f',
  panelFinish: 'mate',
  frameColor: '#374151',
  bannerColor: '#f8fafc',
  showLayerLines: false,
  tempLetterOpacity: 1.0,
};

export const DEFAULT_COMMERCIAL_LIGHTING: CommercialLightingSettings = {
  timeOfDay: 'day',
  ledMode: 'on',
  ledTempPreset: 'neutral',
  ledCustomColor: '#38bdf8',
  ledIntensity: 1.15,
  haloEnabled: true,
  haloIntensity: 0.9,
  haloSpreadMm: 32,
  shadowAzimuthDeg: -30,
  shadowElevationDeg: 52,
  shadowOpacity: 0.52,
  aoStrength: 0.45,
  photoAmbientMatch: 0.72,
};

export const DEFAULT_COMMERCIAL_CAMERA: CommercialCameraSettings = {
  fovDeg: 38,
  yawAdjustDeg: 0,
  pitchAdjustDeg: 0,
  rollAdjustDeg: 0,
  showGrid: false,
  showAreaOutline: true,
  showRulerOverlay: false,
};

export const DEFAULT_COMMERCIAL_ANIMATION: CommercialAnimationSettings = {
  kind: 'installation',
  cameraMove: 'push-in',
  durationSec: 10,
  fps: 24,
  aspect: '16:9',
  width: 1280,
  height: 720,
  format: 'mp4',
  quality: 0.88,
  includeCaption: true,
};

export function createNewCommercialProject(
  name = 'Nuevo Escenario Comercial',
  sample?: SampleFacadeOption
): CommercialProject {
  const now = new Date().toISOString();
  const s = sample ?? SAMPLE_FACADES[0];
  return {
    version: 1,
    id: `escenario-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name,
    clientName: '',
    notes: '',
    createdAt: now,
    updatedAt: now,
    workMode: 'empty-facade',
    photo: {
      id: `photo-${s.id}`,
      fileName: `${s.id}.jpg`,
      dataUrl: s.url,
      width: s.width,
      height: s.height,
      isBundledSample: true,
      sampleId: s.id,
      zoom: 1,
      panX: 0,
      panY: 0,
      rotationDeg: 0,
    },
    quad: s.defaultQuad.map((pt) => [pt[0], pt[1]] as Vec2) as QuadPoints,
    calibration: {
      ...DEFAULT_COMMERCIAL_CALIBRATION,
      widthMm: s.defaultWidthMm,
      heightMm: s.defaultHeightMm,
      knownWidth: true,
      knownHeight: true,
      status: 'calibrated',
    },
    signageType: 'letters-halo',
    composition: { ...DEFAULT_COMMERCIAL_COMPOSITION, perLetter: {} },
    materials: { ...DEFAULT_COMMERCIAL_MATERIALS },
    lighting: {
      ...DEFAULT_COMMERCIAL_LIGHTING,
      shadowAzimuthDeg: s.defaultShadowAzimuthDeg,
      shadowElevationDeg: s.defaultShadowElevationDeg,
    },
    camera: {
      ...DEFAULT_COMMERCIAL_CAMERA,
      fovDeg: s.defaultFovDeg,
    },
    animation: { ...DEFAULT_COMMERCIAL_ANIMATION },
    sourceDxfName: null,
  };
}

export function mmToDisplayUnit(mm: number, unit: DimensionUnit): number {
  if (unit === 'm') return mm / 1000;
  if (unit === 'cm') return mm / 10;
  return mm;
}

export function displayUnitToMm(val: number, unit: DimensionUnit): number {
  if (unit === 'm') return val * 1000;
  if (unit === 'cm') return val * 10;
  return val;
}
