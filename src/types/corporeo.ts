export type Vec2 = [number, number];
export type Vec3 = [number, number, number];

export type DxfUnitCode = 'unknown' | 'mm' | 'cm' | 'm' | 'in' | 'ft';

export interface BoundingBox2D {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
}

export interface BoundingBox3D {
  min: Vec3;
  max: Vec3;
  size: Vec3;
}

export interface RawPolylineChain {
  id: string;
  points: Vec2[];
  closed: boolean;
  sourceEntityTypes: string[];
  gapDistance: number;
  layer?: string;
}

export interface ContourNode {
  id: string;
  points: Vec2[];
  signedArea: number;
  absArea: number;
  bbox: BoundingBox2D;
  depth: number; // 0 = outer perimeter, 1 = counterform hole, 2 = nested island
  isHole: boolean;
  parentId: string | null;
  childrenIds: string[];
}

export interface DetectedLetter {
  id: string;
  name: string;
  index: number;
  outerContours: ContourNode[];
  holeContours: ContourNode[];
  islandContours: ContourNode[];
  allPolygons: Vec2[][]; // normalized & scaled to mm, relative to letter or project origin
  rawPolygons: Vec2[][]; // in DXF units * unitScaleToMm before targetHeight scaling
  bbox: BoundingBox2D;
  counterformCount: number;
  hasOpenContours: boolean;
  openContourWarnings: string[];
}

export interface DxfParseResult {
  fileName: string;
  rawText: string;
  detectedUnit: DxfUnitCode;
  insunitsRaw: number | undefined;
  recommendedScaleToMm: number;
  entityCounts: Record<string, number>;
  unsupportedEntities: string[];
  rawChains: RawPolylineChain[];
  openChains: RawPolylineChain[];
  closedContours: ContourNode[];
  letters: DetectedLetter[];
  overallBBox: BoundingBox2D;
  warnings: string[];
  errors: string[];
}

export type FasteningMode = 'radial-perimeter' | 'axial-rear';
export type ScrewStandard = 'M2.5' | 'M3' | 'M4' | 'custom';
export type LedOrientation = 'auto' | 'horizontal' | 'vertical';
export type CableExitZone = 'bottom' | 'center' | 'top' | 'left' | 'right' | 'none';
export type PrintMaterial = 'PLA' | 'PETG' | 'ABS' | 'ASA';

export interface CorporeoParams {
  // Escala y DXF
  unitOverride: DxfUnitCode;
  unitScaleToMm: number;
  scaleMode: 'targetHeight' | 'native';
  targetHeightMm: number;
  snapToleranceMm: number;
  autoCloseGapMm: number;

  // Geometría general y paredes
  totalDepthMm: number;
  wallThicknessMm: number;
  manufacturingToleranceMm: number;
  curveResolution: number;
  minGeometryRadiusMm: number;

  // Acrílico frontal
  acrylicThicknessMm: number;
  acrylicStepWidthMm: number;
  acrylicRebateDepthMm: number;
  acrylicLipHeightMm: number;
  acrylicLateralClearanceMm: number;
  acrylicDimensionalCompMm: number;

  // Base posterior, encastre y tornillos
  baseThicknessMm: number;
  interlockWidthMm: number;
  interlockHeightMm: number;
  interlockClearanceMm: number;
  fasteningMode: FasteningMode;
  screwStandard: ScrewStandard;
  screwDiameterMm: number;
  insertDiameterMm: number;
  insertDepthMm: number;
  useHeatSetInserts: boolean;
  screwSpacingMm: number;
  wallSafetyMarginMm: number;
  orientBaseFlatForExport: boolean;

  // Iluminación LED
  ledLengthMm: number;
  ledWidthMm: number;
  ledHeightMm: number;
  ledMinSpacingMm: number;
  ledWallMarginMm: number;
  ledPitchMm: number;
  ledOrientation: LedOrientation;
  ledMountHoleDiameterMm: number;
  ledVoltageV: number;
  ledPowerW: number;
  cableExitZone: CableExitZone;
  cableHoleDiameterMm: number;

  // Impresión 3D
  bedWidthMm: number;
  bedDepthMm: number;
  maxPrintHeightMm: number;
  printMaterial: PrintMaterial;
  nozzleDiameterMm: number;
  layerHeightMm: number;
  perimetersCount: number;
}

export interface TransferableMeshData {
  positions: Float32Array;
  indices: Uint32Array;
  normals: Float32Array;
  triangleCount: number;
  vertexCount: number;
  volumeMm3: number;
  surfaceAreaMm2: number;
  bbox: BoundingBox3D;
  isManifold: boolean;
  status: string;
  degenerateTriangles: number;
  invertedNormals: number;
}

export interface ScrewPlacement {
  id: string;
  position: Vec3; // center at screw entry/axis
  normal: Vec2; // outward direction in XY
  angleDeg: number;
  bossRadiusMm: number;
  valid: boolean;
}

export interface LedPlacement {
  id: string;
  center: Vec2;
  zBase: number;
  angleDeg: number;
  lengthMm: number;
  widthMm: number;
  heightMm: number;
}

export type ValidationSeverity = 'green' | 'yellow' | 'red';

export type ComponentId = 'cuerpo' | 'base' | 'acrilico' | 'tornillos' | 'leds';

export interface ValidationIssue {
  id: string;
  component: ComponentId | 'dxf' | 'impresion' | 'general';
  severity: ValidationSeverity;
  title: string;
  detail: string;
  location?: Vec3;
}

export interface GeneratedLetterResult {
  letterId: string;
  letterName: string;
  bbox2D: BoundingBox2D;
  cavityDepthMm: number;
  bodyMesh: TransferableMeshData | null;
  bodyExportMesh: TransferableMeshData | null; // front-face-down Z=0 print orientation
  baseMesh: TransferableMeshData | null;
  baseExportMesh: TransferableMeshData | null; // optionally Z=0 flat-oriented for printing
  acrylicMesh: TransferableMeshData | null; // visual reference only, not STL exported
  acrylicPolygons: Vec2[][]; // exact 2D polygons in mm for DXF export
  acrylicAreaMm2: number;
  acrylicSupportAreaMm2: number;
  screws: ScrewPlacement[];
  screwHardwareMesh: TransferableMeshData | null;
  leds: LedPlacement[];
  ledTotalPowerW: number;
  ledTotalCurrentA: number;
  cableExitPoint: Vec2 | null;
  validationIssues: ValidationIssue[];
  overallStatus: ValidationSeverity;
  canExportStl: boolean;
  generationTimeMs: number;
}

export interface ComponentVisibility {
  cuerpo: boolean;
  base: boolean;
  acrilico: boolean;
  tornillos: boolean;
  leds: boolean;
}

export type RightTabId =
  | 'geometria'
  | 'acrilico'
  | 'paredes'
  | 'base'
  | 'led'
  | 'impresion'
  | 'exportacion';

export type CameraPreset =
  | 'isometric'
  | 'front'
  | 'back'
  | 'top'
  | 'side'
  | 'tab-detail'
  | 'housing-detail';

export interface SavedProject {
  version: 1;
  name: string;
  updatedAt: string;
  fileName: string;
  dxfText: string;
  selectedLetterId: string | null;
  params: CorporeoParams;
  visibility: ComponentVisibility;
}
