import type { CrossSection, Manifold } from 'manifold-3d';
import type { CorporeoParams, Vec2 } from '../types/corporeo';
import { safeOffset } from './offsetEngine';

export interface AcrylicGenerationResult {
  acrylicCS: CrossSection;
  windowCS: CrossSection;
  supportStepCS: CrossSection;
  acrylicPolygons: Vec2[][];
  acrylicAreaMm2: number;
  windowAreaMm2: number;
  supportAreaMm2: number;
  visualSolid: Manifold | null;
}

/**
 * Generates the front acrylic contour (compensated by clearance & dimensional comp)
 * and verifies that the front retaining lip offers positive seating support.
 * Note: Acrylic is exported exclusively as 2D DXF, never as an STL print part.
 */
export function generateAcrylic(
  letterCS: CrossSection,
  params: CorporeoParams
): AcrylicGenerationResult {
  // Acrylic slides in from the back through the main cavity (offset by -wallThickness),
  // so its outer perimeter is inset by wallThickness + lateralClearance - dimensionalComp.
  const acrylicDelta =
    -(params.wallThicknessMm + params.acrylicLateralClearanceMm) + params.acrylicDimensionalCompMm;
  const acrylicCS = safeOffset(letterCS, acrylicDelta, params.curveResolution, 0.01);

  const windowDelta = -(params.wallThicknessMm + params.acrylicStepWidthMm);
  const windowCS = safeOffset(letterCS, windowDelta, params.curveResolution, 0.01);

  const supportStepCS = acrylicCS.subtract(windowCS);

  const acrylicAreaMm2 = acrylicCS.isEmpty() ? 0 : acrylicCS.area();
  const windowAreaMm2 = windowCS.isEmpty() ? 0 : windowCS.area();
  const supportAreaMm2 = supportStepCS.isEmpty() ? 0 : supportStepCS.area();
  const acrylicPolygons = acrylicCS.isEmpty() ? [] : acrylicCS.toPolygons();

  let visualSolid: Manifold | null = null;
  if (!acrylicCS.isEmpty() && params.acrylicThicknessMm > 0.1) {
    const extruded = acrylicCS.extrude(params.acrylicThicknessMm);
    const acrylicZ = Math.max(
      params.baseThicknessMm,
      params.totalDepthMm - params.acrylicLipHeightMm - params.acrylicThicknessMm
    );
    visualSolid = extruded.translate([0, 0, acrylicZ]);
    extruded.delete();
  }

  return {
    acrylicCS,
    windowCS,
    supportStepCS,
    acrylicPolygons,
    acrylicAreaMm2,
    windowAreaMm2,
    supportAreaMm2,
    visualSolid,
  };
}
