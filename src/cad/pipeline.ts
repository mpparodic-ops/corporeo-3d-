import type { CorporeoParams, DetectedLetter, GeneratedLetterResult } from '../types/corporeo';
import { generateAcrylic } from './acrylicGenerator';
import { findCableExitPoint, generateBase } from './baseGenerator';
import { generateBody } from './bodyGenerator';
import { planFasteners } from './fastenerGenerator';
import { validateLetterGeometry } from './geometryValidator';
import { distributeLeds } from './ledDistributor';
import { extractMeshData, getManifold } from './manifoldInstance';
import { buildLetterCrossSection, safeOffset } from './offsetEngine';

/**
 * Executes the complete parametric CAD generation pipeline for one detected letter:
 * 2D CrossSection -> Acrylic -> Fasteners -> Cable Exit -> LEDs -> Body -> Base -> Validation.
 */
export async function generateLetterAssembly(
  letter: DetectedLetter,
  params: CorporeoParams,
  hasOpenContoursInDxf = false
): Promise<GeneratedLetterResult> {
  const t0 = performance.now();
  const wasm = await getManifold();

  const letterCS = buildLetterCrossSection(wasm, letter.allPolygons);

  if (letterCS.isEmpty()) {
    letterCS.delete();
    return {
      letterId: letter.id,
      letterName: letter.name,
      bbox2D: letter.bbox,
      cavityDepthMm: 0,
      bodyMesh: null,
      bodyExportMesh: null,
      baseMesh: null,
      baseExportMesh: null,
      acrylicMesh: null,
      acrylicPolygons: [],
      acrylicAreaMm2: 0,
      acrylicSupportAreaMm2: 0,
      screws: [],
      screwHardwareMesh: null,
      leds: [],
      ledTotalPowerW: 0,
      ledTotalCurrentA: 0,
      cableExitPoint: null,
      validationIssues: [
        {
          id: 'letter-empty-cs',
          component: 'dxf',
          severity: 'red',
          title: 'Geometría 2D vacía',
          detail: 'No se pudo construir una región 2D válida a partir de los contornos de esta letra.',
        },
      ],
      overallStatus: 'red',
      canExportStl: false,
      generationTimeMs: performance.now() - t0,
    };
  }

  const acrylicRes = generateAcrylic(letterCS, params);
  const fasteners = planFasteners(wasm, letterCS, params);

  const flangeInnerCS = safeOffset(
    letterCS,
    -(params.wallThicknessMm + params.interlockClearanceMm + params.interlockWidthMm),
    params.curveResolution,
    0.015
  );
  const cableSafeCS = flangeInnerCS.subtract(fasteners.exclusionCS);
  const cableExit = findCableExitPoint(wasm, cableSafeCS, params);
  cableSafeCS.delete();
  flangeInnerCS.delete();

  const ledRes = distributeLeds(wasm, letterCS, fasteners, cableExit.point, params);
  const bodyRes = generateBody(wasm, letterCS, acrylicRes.windowCS, fasteners, params);
  const baseRes = generateBase(
    wasm,
    letterCS,
    bodyRes.outerRimThicknessMm,
    fasteners,
    ledRes.placements,
    cableExit,
    params
  );

  const bodyMesh = bodyRes.bodySolid ? extractMeshData(bodyRes.bodySolid) : null;
  const bodyExportMesh = bodyRes.bodyExportSolid ? extractMeshData(bodyRes.bodyExportSolid) : null;
  const baseMesh = baseRes.baseSolid ? extractMeshData(baseRes.baseSolid) : null;
  const baseExportMesh = baseRes.baseExportSolid ? extractMeshData(baseRes.baseExportSolid) : null;
  const acrylicMesh = acrylicRes.visualSolid ? extractMeshData(acrylicRes.visualSolid) : null;
  const screwHardwareMesh = fasteners.hardwareSolid ? extractMeshData(fasteners.hardwareSolid) : null;

  // Clean up WASM memory immediately
  letterCS.delete();
  acrylicRes.acrylicCS.delete();
  acrylicRes.windowCS.delete();
  acrylicRes.supportStepCS.delete();
  acrylicRes.visualSolid?.delete();
  fasteners.exclusionCS.delete();
  fasteners.hardwareSolid?.delete();
  ledRes.visualSolid?.delete();
  bodyRes.cavityCS.delete();
  bodyRes.bodySolid?.delete();
  bodyRes.bodyExportSolid?.delete();
  baseRes.usefulLedBaseCS.delete();
  baseRes.baseSolid?.delete();
  baseRes.baseExportSolid?.delete();

  const cavityDepthMm = Math.max(
    0,
    params.totalDepthMm - params.baseThicknessMm - (params.acrylicLipHeightMm + params.acrylicRebateDepthMm)
  );

  const validation = validateLetterGeometry({
    letter,
    params,
    bodyMesh,
    baseMesh,
    baseExportMesh,
    outerRimThicknessMm: bodyRes.outerRimThicknessMm,
    acrylicAreaMm2: acrylicRes.acrylicAreaMm2,
    windowAreaMm2: acrylicRes.windowAreaMm2,
    acrylicSupportAreaMm2: acrylicRes.supportAreaMm2,
    screws: fasteners.placements,
    skippedScrewsCount: fasteners.skippedCount,
    leds: ledRes.placements,
    ledUsableAreaMm2: ledRes.usableAreaMm2,
    cableExitValid: cableExit.valid,
    hasOpenContoursInDxf,
  });

  return {
    letterId: letter.id,
    letterName: letter.name,
    bbox2D: letter.bbox,
    cavityDepthMm,
    bodyMesh,
    bodyExportMesh,
    baseMesh,
    baseExportMesh,
    acrylicMesh,
    acrylicPolygons: acrylicRes.acrylicPolygons,
    acrylicAreaMm2: acrylicRes.acrylicAreaMm2,
    acrylicSupportAreaMm2: acrylicRes.supportAreaMm2,
    screws: fasteners.placements,
    screwHardwareMesh,
    leds: ledRes.placements,
    ledTotalPowerW: ledRes.totalPowerW,
    ledTotalCurrentA: ledRes.totalCurrentA,
    cableExitPoint: cableExit.point,
    validationIssues: validation.issues,
    overallStatus: validation.overallStatus,
    canExportStl: validation.canExportStl,
    generationTimeMs: performance.now() - t0,
  };
}
