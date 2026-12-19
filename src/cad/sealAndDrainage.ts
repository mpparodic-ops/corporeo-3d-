import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type { CorporeoParams, Vec2 } from '../types/corporeo';
import { createCylinderBetween } from './manifoldInstance';
import { safeOffset } from './offsetEngine';
import { sweepClosedLoopProfile } from './snapFitEngine';

export interface SealAndDrainageResult {
  bodySealAddSolids: Manifold[]; // optional light-blocking inner overlap skirt
  baseSealCutSolids: Manifold[]; // optional EVA/silicone gasket groove in base flange shoulder
  bodyDrainCutSolids: Manifold[]; // bottom condensation drain slots / top controlled vent baffles
  sealHighlightSolid: Manifold | null;
  notes: string[];
}

/**
 * SealAndDrainageSystem:
 * Optional environmental protection module differentiating:
 *  - 'interior': clean seam (no extra gasket groove or drain required)
 *  - 'exterior-protected': light-blocking overlap + optional EVA foam groove
 *  - 'exterior-rain': silicone cord gasket channel + bottom condensation drain + top vent baffle
 *
 * NOTE: Never claims IP65 or any formal ingress certification without physical lab testing.
 */
export function planSealAndDrainage(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  outerRimThicknessMm: number,
  activeClearanceMm: number,
  params: CorporeoParams
): SealAndDrainageResult {
  const bodySealAddSolids: Manifold[] = [];
  const baseSealCutSolids: Manifold[] = [];
  const bodyDrainCutSolids: Manifold[] = [];
  const highlightParts: Manifold[] = [];
  const notes: string[] = [];

  if (params.environmentMode === 'interior' && params.gasketType === 'none') {
    return {
      bodySealAddSolids,
      baseSealCutSolids,
      bodyDrainCutSolids,
      sealHighlightSolid: null,
      notes: ['Uso interior estándar (sin junta ni drenajes adicionales).'],
    };
  }

  // 1. Gasket groove (EVA foam or silicone cord) cut on the back plate outer perimeter shoulder
  if (params.gasketType !== 'none' && params.sealGasketGrooveMm >= 0.6) {
    const grooveW = Math.min(params.sealGasketGrooveMm, Math.max(0.8, params.wallThicknessMm * 0.5));
    const grooveDepth = Math.min(0.9, params.baseThicknessMm * 0.35);
    const grooveCenterOffset = outerRimThicknessMm + activeClearanceMm + grooveW * 0.65;
    const grooveCS = safeOffset(letterCS, -grooveCenterOffset, params.curveResolution, 0.02);

    const signedArea = (poly: Vec2[]) => {
      let a = 0;
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % poly.length];
        a += p[0] * q[1] - q[0] * p[1];
      }
      return a * 0.5;
    };

    for (const poly of grooveCS.toPolygons()) {
      if (poly.length < 3 || poly.length > 240) continue;
      const isHole = signedArea(poly) < 0;
      const prof: Array<[number, number]> = [
        [-grooveW * 0.5, params.baseThicknessMm - grooveDepth],
        [grooveW * 0.5, params.baseThicknessMm - grooveDepth],
        [grooveW * 0.5, params.baseThicknessMm + 0.05],
        [-grooveW * 0.5, params.baseThicknessMm + 0.05],
      ];
      const cut = sweepClosedLoopProfile(wasm, poly, prof, isHole);
      if (cut) {
        baseSealCutSolids.push(cut);
        highlightParts.push(cut.translate([0, 0, 0]));
      }
    }
    grooveCS.delete();
    notes.push(
      `Canal para junta ${params.gasketType === 'silicone-cord' ? 'de silicona' : 'EVA'} (${grooveW.toFixed(1)}×${grooveDepth.toFixed(1)} mm) — no certifica IP65.`
    );
  }

  // 2. Bottom condensation drainage micro-slots & top controlled ventilation (exterior-rain)
  if (params.environmentMode === 'exterior-rain') {
    const bounds = letterCS.bounds();
    const minX = bounds.min[0];
    const maxX = bounds.max[0];
    const minY = bounds.min[1];
    const maxY = bounds.max[1];
    const midZ = params.baseThicknessMm + Math.max(2.0, Math.min(4.0, (params.totalDepthMm - params.baseThicknessMm) * 0.25));

    // Find lowest exterior wall points for condensation drain holes (Ø2.0 mm angled downward)
    const polys = letterCS.toPolygons();
    const outerPts: Vec2[] = [];
    for (const poly of polys) {
      let a = 0;
      for (let i = 0; i < poly.length; i++) {
        const p = poly[i];
        const q = poly[(i + 1) % poly.length];
        a += p[0] * q[1] - q[0] * p[1];
      }
      if (a > 0) outerPts.push(...poly);
    }

    const drainCount = Math.max(0, Math.min(4, Math.round(params.drainageSlotCount)));
    if (drainCount > 0 && outerPts.length > 0) {
      const bottomBand = outerPts
        .filter((p) => p[1] <= minY + Math.max(8, (maxY - minY) * 0.08))
        .sort((a, b) => a[0] - b[0]);

      if (bottomBand.length > 0) {
        for (let i = 0; i < drainCount; i++) {
          const idx = Math.min(
            bottomBand.length - 1,
            Math.floor(((i + 0.5) / drainCount) * bottomBand.length)
          );
          const p = bottomBand[idx];
          const drain = createCylinderBetween(
            wasm,
            [p[0], p[1] - 1.5, midZ - 0.6],
            [p[0], p[1] + params.wallThicknessMm + 2.5, midZ + 0.6],
            1.0,
            12
          );
          bodyDrainCutSolids.push(drain);
          highlightParts.push(drain.translate([0, 0, 0]));
        }
        notes.push(`${drainCount} drenaje(s) inferior(es) Ø2.0 mm inclinados contra condensación.`);
      }
    }

    // Controlled ventilation at upper face (side wall near top edge)
    const ventCount = Math.max(0, Math.min(4, Math.round(params.ventilationSlotCount)));
    if (ventCount > 0 && outerPts.length > 0) {
      const topBand = outerPts
        .filter((p) => p[1] >= maxY - Math.max(8, (maxY - minY) * 0.08))
        .sort((a, b) => a[0] - b[0]);

      if (topBand.length > 0) {
        const ventZ = Math.max(
          params.baseThicknessMm + 3.0,
          params.totalDepthMm - params.acrylicLipHeightMm - params.acrylicThicknessMm - 3.5
        );
        for (let i = 0; i < ventCount; i++) {
          const idx = Math.min(
            topBand.length - 1,
            Math.floor(((i + 0.5) / ventCount) * topBand.length)
          );
          const p = topBand[idx];
          const vent = createCylinderBetween(
            wasm,
            [p[0], p[1] + 1.5, ventZ - 0.8],
            [p[0], p[1] - params.wallThicknessMm - 2.5, ventZ + 0.8],
            0.85,
            12
          );
          bodyDrainCutSolids.push(vent);
          highlightParts.push(vent.translate([0, 0, 0]));
        }
        notes.push(`${ventCount} ventilación(es) superior(es) Ø1.7 mm con pendiente antigoteo.`);
      }
    }

    if (maxX - minX > 0 && notes.length > 0) {
      notes.push('Diseño orientado a exterior con lluvia: requiere ensayo físico real (no certificado IP65).');
    }
  } else if (params.environmentMode === 'exterior-protected') {
    notes.push('Exterior protegido: priorizar material ASA/ABS y junta perimetral para frenar polvo y fuga de luz.');
  }

  let sealHighlightSolid: Manifold | null = null;
  if (highlightParts.length > 0) {
    try {
      sealHighlightSolid = wasm.Manifold.union(highlightParts);
    } catch {
      sealHighlightSolid = null;
    }
    for (const h of highlightParts) h.delete();
  }

  return {
    bodySealAddSolids,
    baseSealCutSolids,
    bodyDrainCutSolids,
    sealHighlightSolid,
    notes,
  };
}
