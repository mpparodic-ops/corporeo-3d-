import type { Manifold, ManifoldToplevel } from 'manifold-3d';
import type { CorporeoParams, ReleasePoint, SnapTabPlacement } from '../types/corporeo';
import { createCylinderBetween } from './manifoldInstance';
import { sweepProfileAlongCurve, type CurveStation } from './snapFitEngine';

export interface ReleaseAccessResult {
  baseNotchCutSolids: Manifold[]; // pry notches carved into base rear edge for flat screwdriver/pick
  bodyWindowCutSolids: Manifold[]; // optional external release windows (ONLY if user enables)
  releasePoints: ReleasePoint[];
  releaseHighlightSolid: Manifold | null;
}

/**
 * ReleaseAccessSystem:
 * Guarantees non-destructive disassembly of the base without breaking snap-fit tabs.
 * Always creates subtle rear pry notches aligned with tabs on the base edge.
 * External through-wall release windows are NEVER cut silently — only when the user
 * explicitly enables `allowExternalReleaseWindows`.
 */
export function planReleaseAccess(
  wasm: ManifoldToplevel,
  tabs: SnapTabPlacement[],
  tabStationsList: CurveStation[][],
  params: CorporeoParams
): ReleaseAccessResult {
  const baseNotchCutSolids: Manifold[] = [];
  const bodyWindowCutSolids: Manifold[] = [];
  const releasePoints: ReleasePoint[] = [];
  const highlightParts: Manifold[] = [];

  if (tabs.length === 0) {
    return {
      baseNotchCutSolids,
      bodyWindowCutSolids,
      releasePoints,
      releaseHighlightSolid: null,
    };
  }

  const slotW = Math.max(3.5, params.releaseSlotWidthMm);
  const slotDepth = Math.max(0.8, Math.min(params.baseThicknessMm - 0.5, params.releaseSlotDepthMm));

  for (let i = 0; i < tabs.length; i++) {
    const tab = tabs[i];
    const stations = tabStationsList[i];
    const nx = tab.normal[0];
    const ny = tab.normal[1];
    const tx = tab.tangent[0];
    const ty = tab.tangent[1];

    // 1. Rear pry/tool notch on the outer underside of the base edge aligned with the tab
    // Allows inserting a flat blade / plastic spudger from the rear seam to pop the tab loose
    const notchLen = Math.min(slotW, tab.widthMm * 0.9);
    const pLeft: [number, number] = [
      tab.position[0] - tx * notchLen * 0.5,
      tab.position[1] - ty * notchLen * 0.5,
    ];
    const pRight: [number, number] = [
      tab.position[0] + tx * notchLen * 0.5,
      tab.position[1] + ty * notchLen * 0.5,
    ];
    const notchStations: CurveStation[] = [
      { point: pLeft, normal: tab.normal, tangent: tab.tangent },
      { point: pRight, normal: tab.normal, tangent: tab.tangent },
    ];
    const notchProfile: Array<[number, number]> = [
      [-tab.thicknessMm - 0.8, -0.1],
      [params.wallThicknessMm * 0.55 + params.snapClearanceMm, -0.1],
      [params.wallThicknessMm * 0.55 + params.snapClearanceMm, slotDepth],
      [-tab.thicknessMm - 0.2, slotDepth],
    ];
    const notchSolid = sweepProfileAlongCurve(wasm, notchStations, notchProfile);
    if (notchSolid) {
      baseNotchCutSolids.push(notchSolid);
      highlightParts.push(notchSolid.translate([0, 0, 0]));
    }

    releasePoints.push({
      id: `rel_pry_${i + 1}`,
      kind: 'pry-notch',
      position: [tab.position[0], tab.position[1], slotDepth * 0.5],
      normal: tab.normal,
      widthMm: notchLen,
      depthMm: slotDepth,
      description: `Muesca trasera p/ púa o destornillador plano (${notchLen.toFixed(1)}×${slotDepth.toFixed(1)} mm) alineada con ${tab.id}.`,
    });

    // 2. Optional EXPLICIT external push-release window through the side wall
    if (params.allowExternalReleaseWindows && stations && stations.length >= 2) {
      const winZBot = Math.max(params.baseThicknessMm + 0.6, tab.zCatchMm - 0.2);
      const winZTop = Math.min(params.totalDepthMm - params.acrylicLipHeightMm - 1.5, tab.zTipMm - 0.3);
      if (winZTop - winZBot >= 1.5) {
        const winStart: [number, number, number] = [
          tab.position[0] + nx * (params.snapClearanceMm - 0.2),
          tab.position[1] + ny * (params.snapClearanceMm - 0.2),
          (winZBot + winZTop) * 0.5,
        ];
        const winEnd: [number, number, number] = [
          tab.position[0] + nx * (params.snapClearanceMm + params.wallThicknessMm + 1.5),
          tab.position[1] + ny * (params.snapClearanceMm + params.wallThicknessMm + 1.5),
          (winZBot + winZTop) * 0.5,
        ];
        const pinRadius = Math.min(1.6, (winZTop - winZBot) * 0.35);
        const winSolid = createCylinderBetween(wasm, winStart, winEnd, pinRadius, 16);
        bodyWindowCutSolids.push(winSolid);
        highlightParts.push(winSolid.translate([0, 0, 0]));

        releasePoints.push({
          id: `rel_win_${i + 1}`,
          kind: 'external-window',
          position: [
            tab.position[0] + nx * (params.wallThicknessMm + params.snapClearanceMm),
            tab.position[1] + ny * (params.wallThicknessMm + params.snapClearanceMm),
            (winZBot + winZTop) * 0.5,
          ],
          normal: tab.normal,
          widthMm: pinRadius * 2,
          depthMm: params.wallThicknessMm,
          description: `Ventana lateral Ø${(pinRadius * 2).toFixed(1)} mm habilitada explícitamente para liberar ${tab.id}.`,
        });
      }
    }
  }

  let releaseHighlightSolid: Manifold | null = null;
  if (highlightParts.length > 0) {
    try {
      releaseHighlightSolid = wasm.Manifold.union(highlightParts);
    } catch {
      releaseHighlightSolid = null;
    }
    for (const h of highlightParts) h.delete();
  }

  return {
    baseNotchCutSolids,
    bodyWindowCutSolids,
    releasePoints,
    releaseHighlightSolid,
  };
}
