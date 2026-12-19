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

export type AssemblySystem = 'mixed-screws' | 'snap-fit' | 'hybrid';
export type FasteningMode = 'radial-perimeter' | 'axial-rear';
export type ScrewStandard = 'M2.5' | 'M3' | 'M4' | 'custom';
export type LedOrientation = 'auto' | 'horizontal' | 'vertical';
export type CableExitZone = 'bottom' | 'center' | 'top' | 'left' | 'right' | 'none';
export type PrintMaterial = 'PLA' | 'PLA_PLUS' | 'PETG' | 'ABS' | 'ASA';
export type PrinterModelId = 'bambu-p1s' | 'elegoo-neptune-4-plus' | 'custom';
export type PrinterProfileId =
  | 'bambu-p1s'
  | 'elegoo-neptune-4-plus'
  | 'standard-fdm'
  | 'precision-corexy'
  | 'draft-fast'
  | 'custom';
export type AcrylicRetentionMode =
  | 'none-step-only'
  | 'integrated-clips'
  | 'retaining-frame'
  | 'segmented-retainers';
export type EnvironmentProtectionMode = 'interior' | 'exterior-protected' | 'exterior-rain';
export type GasketType = 'none' | 'eva-foam' | 'silicone-cord';

export interface CorporeoParams {
  // Sistema constructivo
  assemblySystem: AssemblySystem;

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

  // Acrílico frontal y retención
  acrylicThicknessMm: number;
  acrylicStepWidthMm: number;
  acrylicRebateDepthMm: number;
  acrylicLipHeightMm: number;
  acrylicLateralClearanceMm: number;
  acrylicDimensionalCompMm: number;
  acrylicRetentionMode: AcrylicRetentionMode;

  // Retenedores elásticos / independientes del acrílico
  acrylicRetainerCount: number;
  acrylicRetainerWidthMm: number;
  acrylicRetainerLengthMm: number;
  acrylicRetainerHeightMm: number;
  acrylicRetainerThicknessMm: number;
  acrylicReleaseDepthMm: number;
  acrylicRetainerSpacingMm: number;

  // Guiado perimetral escalonado (machihembrado Base <-> Cuerpo)
  guideEnabled: boolean;
  guideDepthMm: number;
  guideChamferMm: number;
  guideLateralClearanceMm: number;
  guideAxialClearanceMm: number;
  guideReliefGrooveMm: number;

  // Base posterior, encastre y tornillos (Sistema Mixto / Híbrido)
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
  screwCountersinkMm: number;
  orientBaseFlatForExport: boolean;

  // Sistema Snap-Fit Perimetral (Base <-> Cuerpo)
  snapTabCount: number;
  snapTabLengthMm: number;
  snapTabWidthMm: number;
  snapTabThicknessMm: number;
  snapRetentionHeightMm: number;
  snapPocketDepthMm: number;
  snapEntryAngleDeg: number;
  snapReleaseAngleDeg: number;
  snapClearanceMm: number;
  snapTabSpacingMm: number;
  snapCornerDistanceMm: number;
  snapRootTaperRatio: number; // 1.0 = uniform, 1.35 = root 35% thicker than flex tip (reduces peak stress)
  snapRootFilletMm: number; // stepped fillet transition height at cantilever root

  // Sistema de acceso de liberación y desmontaje
  releaseSlotWidthMm: number;
  releaseSlotDepthMm: number;
  allowExternalReleaseWindows: boolean;

  // Sellado, protección exterior, drenaje y ventilación
  environmentMode: EnvironmentProtectionMode;
  gasketType: GasketType;
  sealLapHeightMm: number;
  sealGasketGrooveMm: number;
  drainageSlotCount: number;
  ventilationSlotCount: number;

  // Tolerancias independientes y perfil de fabricación
  printerProfile: PrinterProfileId;
  printerToleranceMm: number;
  shrinkageCompMm: number;
  slidingClearanceMm: number;
  safetyFactorTarget: number;
  serviceTempC: number;
  expectedCycles: number;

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

  // Impresión 3D y perfil real máquina + filamento
  printerModel: PrinterModelId;
  activeProfileId: string;
  filamentBrand: string;
  slicerProfileName: string;
  bedWidthMm: number;
  bedDepthMm: number;
  maxPrintHeightMm: number;
  printMaterial: PrintMaterial;
  nozzleDiameterMm: number;
  extrusionWidthMm: number;
  layerHeightMm: number;
  perimetersCount: number;
  infillPercent: number;
  nozzleTempC: number;
  bedTempC: number;
  printSpeedMmS: number;
  accelerationMmS2: number;
  coolingFanPercent: number;
  retractionMm: number;
  // Compensación dimensional independiente por eje (separada de las holguras de encastre)
  dimCompXMm: number;
  dimCompYMm: number;
  dimCompZMm: number;
  bedPartGapMm: number;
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

export interface SnapTabPlacement {
  id: string;
  position: Vec3; // center at base of hook
  normal: Vec2; // outward direction toward wall
  tangent: Vec2; // tangent along perimeter
  angleDeg: number;
  widthMm: number;
  lengthMm: number;
  thicknessMm: number;
  rootThicknessMm: number;
  retentionHeightMm: number;
  pocketDepthMm: number;
  clearanceMm: number;
  entryAngleDeg: number;
  releaseAngleDeg: number;
  zRootMm: number;
  zTipMm: number;
  zCatchMm: number;
  strainPercent: number;
  effectiveStrainPercent: number; // incl. Kt, taper & deflection adjustment
  maxAllowableStrainPercent: number;
  safetyFactor: number;
  delaminationRisk: 'bajo' | 'medio' | 'alto';
  adaptedToCurve: boolean;
  isCounterform: boolean;
  hasHousingMatch: boolean;
  valid: boolean;
  statusNote: string;
}

export interface AcrylicRetainerPlacement {
  id: string;
  position: Vec3; // center at hook engagement Z
  normal: Vec2; // outward direction into body wall
  tangent: Vec2;
  angleDeg: number;
  widthMm: number;
  lengthMm: number;
  thicknessMm: number;
  retentionHeightMm: number;
  releaseDepthMm: number;
  zRootMm: number;
  zHookMm: number;
  zTipMm: number;
  strainPercent: number;
  maxAllowableStrainPercent: number;
  safetyFactor: number;
  printOrientation: 'XY' | 'Z';
  adaptedToCurve: boolean;
  valid: boolean;
}

export interface ReleasePoint {
  id: string;
  kind: 'pry-notch' | 'external-window' | 'retainer-release';
  position: Vec3;
  normal: Vec2;
  widthMm: number;
  depthMm: number;
  description: string;
}

export interface DistributionDiagnostic {
  zone: string;
  contourIndex: number;
  isCounterform: boolean;
  reason: 'esquina' | 'curvatura' | 'sin-espacio-flexion' | 'espaciado' | 'profundidad' | 'pared-fina';
  position: Vec2;
  detail: string;
}

export interface ThicknessMeasurement {
  id: string;
  label: string;
  measuredMm: number;
  requiredMinMm: number;
  passed: boolean;
  location: Vec3;
  note: string;
}

export interface MechanicalEvaluationReport {
  material: PrintMaterial;
  sourceNote: string;
  uncertaintyLevel: 'media' | 'alta';
  baseTabStrainNominalPct: number;
  baseTabStrainEffectivePct: number;
  baseTabSafetyFactor: number;
  baseTabDelaminationRisk: 'bajo' | 'medio' | 'alto';
  acrylicRetainerStrainPct: number;
  acrylicRetainerSafetyFactor: number;
  acrylicRetainerOrientation: 'XY' | 'Z' | 'N/A';
  stressConcentrationKt: number;
  taperReductionFactor: number;
  tempDeratingFactor: number;
  cycleDeratingFactor: number;
  anisotropyFactor: number;
  warnings: string[];
}

export interface VirtualAssemblyCheckItem {
  id: string;
  label: string;
  category: 'geometric' | 'mechanical' | 'physical';
  passed: boolean;
  severity: ValidationSeverity;
  measured?: string;
  required?: string;
  recommendation?: string;
  confidence: 'alta' | 'media' | 'baja' | 'sin-ensayo';
  detail: string;
}

export interface VirtualAssemblyReport {
  compatible: boolean;
  geometricStatus: ValidationSeverity;
  mechanicalStatus: ValidationSeverity;
  physicalStatus: 'pending-physical-test';
  checks: VirtualAssemblyCheckItem[];
  matchedTabsCount: number;
  requestedTabsCount: number;
  matchedRetainersCount: number;
  requestedRetainersCount: number;
  insertionDepthOk: boolean;
  clearanceOk: boolean;
  interferenceFree: boolean;
  lockPositionOk: boolean;
  disassemblyFeasible: boolean;
  residualWallsOk: boolean;
  physicalProtocol: string[];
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

export type ComponentId =
  | 'cuerpo'
  | 'base'
  | 'acrilico'
  | 'retenedor'
  | 'tornillos'
  | 'leds'
  | 'pestanas'
  | 'alojamientos'
  | 'retenedores'
  | 'guiado'
  | 'liberacion'
  | 'sellado';

export interface ValidationIssue {
  id: string;
  component: ComponentId | 'dxf' | 'impresion' | 'general';
  category?: 'geometric' | 'mechanical' | 'physical';
  severity: ValidationSeverity;
  title: string;
  detail: string;
  measured?: string;
  required?: string;
  recommendation?: string;
  confidence?: 'alta' | 'media' | 'baja' | 'sin-ensayo';
  location?: Vec3;
}

export interface GeneratedLetterResult {
  letterId: string;
  letterName: string;
  assemblySystem: AssemblySystem;
  acrylicRetentionMode: AcrylicRetentionMode;
  bbox2D: BoundingBox2D;
  cavityDepthMm: number;
  bodyMesh: TransferableMeshData | null;
  bodyExportMesh: TransferableMeshData | null; // front-face-down Z=0 print orientation
  baseMesh: TransferableMeshData | null;
  baseExportMesh: TransferableMeshData | null; // flat-oriented at Z=0 for printing
  acrylicMesh: TransferableMeshData | null; // visual reference only, not STL exported
  acrylicPolygons: Vec2[][]; // exact 2D polygons in mm for DXF export
  acrylicAreaMm2: number;
  acrylicSupportAreaMm2: number;
  retainerMesh: TransferableMeshData | null; // standalone RETENEDOR.stl (frame) or aux clips
  retainerExportMesh: TransferableMeshData | null; // Z=0 flat print orientation (optimal XY layers!)
  retainerPartName: 'RETENEDOR' | 'COMPONENTES_AUXILIARES' | null;
  screws: ScrewPlacement[];
  screwHardwareMesh: TransferableMeshData | null;
  snapTabs: SnapTabPlacement[];
  acrylicRetainers: AcrylicRetainerPlacement[];
  releasePoints: ReleasePoint[];
  distributionDiagnostics: DistributionDiagnostic[];
  thicknessMeasurements: ThicknessMeasurement[];
  mechanicalReport: MechanicalEvaluationReport | null;
  snapTabsHighlightMesh: TransferableMeshData | null;
  snapHousingsHighlightMesh: TransferableMeshData | null;
  acrylicRetainersHighlightMesh: TransferableMeshData | null;
  guideHighlightMesh: TransferableMeshData | null;
  releaseHighlightMesh: TransferableMeshData | null;
  sealHighlightMesh: TransferableMeshData | null;
  virtualAssembly: VirtualAssemblyReport | null;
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
  retenedor: boolean;
  tornillos: boolean;
  leds: boolean;
  pestanas: boolean;
  alojamientos: boolean;
  retenedores: boolean;
  guiado: boolean;
  liberacion: boolean;
  sellado: boolean;
}

export type RightTabId =
  | 'geometria'
  | 'paredes'
  | 'base'
  | 'acrilico'
  | 'material'
  | 'proteccion'
  | 'led'
  | 'exportacion';

export type CameraPreset =
  | 'isometric'
  | 'front'
  | 'back'
  | 'top'
  | 'side'
  | 'tab-detail'
  | 'housing-detail';

export interface PrinterHardwareSpec {
  id: PrinterModelId;
  name: string;
  shortName: string;
  technology: 'FDM';
  kinematics: string;
  extruder: string;
  enclosure: 'enclosed' | 'open' | 'configurable';
  enclosureLabel: string;
  bedWidthMm: number;
  bedDepthMm: number;
  maxPrintHeightMm: number;
  maxNozzleTempC: number;
  maxBedTempC: number;
  maxSpeedMmS: number;
  defaultSpeedMmS: number;
  maxAccelerationMmS2: number;
  defaultNozzleMm: number;
  supportedNozzlesMm: number[];
  sourceNote: string;
  capabilities: string[];
}

export interface CombinedManufacturingProfile {
  id: string;
  name: string;
  isBuiltIn: boolean;
  printerModel: PrinterModelId;
  material: PrintMaterial;
  filamentBrand: string;
  slicerProfileName: string;
  // Impresión / Laminador
  nozzleDiameterMm: number;
  extrusionWidthMm: number;
  layerHeightMm: number;
  perimetersCount: number;
  infillPercent: number;
  nozzleTempC: number;
  bedTempC: number;
  printSpeedMmS: number;
  accelerationMmS2: number;
  coolingFanPercent: number;
  retractionMm: number;
  // Tolerancias y holguras de encastre (independientes de compensación dimensional)
  printerToleranceMm: number;
  snapClearanceMm: number;
  guideLateralClearanceMm: number;
  guideAxialClearanceMm: number;
  acrylicLateralClearanceMm: number;
  slidingClearanceMm: number;
  shrinkageCompMm: number;
  // Compensación dimensional independiente X/Y/Z (mm totales por dimensión o ajuste fino)
  dimCompXMm: number;
  dimCompYMm: number;
  dimCompZMm: number;
  // Adaptación mecánica de encastres
  snapTabThicknessMm: number;
  snapTabLengthMm: number;
  snapRetentionHeightMm: number;
  snapRootTaperRatio: number;
  snapRootFilletMm: number;
  wallThicknessMm: number;
  notes: string;
  calibratedPhysically: boolean;
  updatedAt: string;
}

export interface OrientationRiskAssessment {
  recommendedBodyOrientation: string;
  recommendedBaseOrientation: string;
  recommendedRetainerOrientation: string;
  supportsRequired: boolean;
  interlaminarRisk: 'bajo' | 'medio' | 'alto';
  warpingRisk: 'bajo' | 'medio' | 'alto';
  notes: string[];
}

export interface PlateLayoutItem {
  name: string;
  label: string;
  widthMm: number;
  depthMm: number;
  heightMm: number;
  /** Translation to apply to source mesh so its minX/minY sit at (plateX, plateY) and minZ at 0 */
  translateX: number;
  translateY: number;
  translateZ: number;
  plateX: number;
  plateY: number;
  rotated90: boolean;
  fitsInBed: boolean;
}

export interface PlateLayoutReport {
  printerModel: PrinterModelId;
  printerName: string;
  bedWidthMm: number;
  bedDepthMm: number;
  maxPrintHeightMm: number;
  partGapMm: number;
  items: PlateLayoutItem[];
  allFitInBed: boolean;
  hasCollisions: boolean;
  usedWidthMm: number;
  usedDepthMm: number;
  maxHeightMm: number;
  warnings: string[];
}

export interface SavedManufacturingProfile {
  id: string;
  name: string;
  material: PrintMaterial;
  printerProfile: PrinterProfileId;
  printerModel?: PrinterModelId;
  comboProfileId?: string;
  snapClearanceMm: number;
  guideLateralClearanceMm: number;
  acrylicLateralClearanceMm: number;
  printerToleranceMm: number;
  dimCompXMm?: number;
  dimCompYMm?: number;
  dimCompZMm?: number;
  notes: string;
  updatedAt: string;
}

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
