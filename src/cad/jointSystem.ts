import type { CrossSection, Manifold, ManifoldToplevel } from 'manifold-3d';
import type {
  CorporeoParams,
  LedPlacement,
  SnapTabPlacement,
  Vec2,
  VirtualAssemblyCheckItem,
  VirtualAssemblyReport,
} from '../types/corporeo';
import type { AcrylicRetentionResult } from './acrylicRetention';
import { type FastenerPlan, planFasteners } from './fastenerGenerator';
import { safeOffset } from './offsetEngine';
import {
  computeCantileverStrainPercent,
  extractContourCandidates,
  getMaterialAllowableStrain,
  sweepProfileAlongCurve,
} from './snapFitEngine';

export interface JointSystemPlan {
  mode: 'mixed-screws' | 'snap-fit';
  fasteners: FastenerPlan; // populated in mixed-screws
  snapTabs: SnapTabPlacement[]; // populated in snap-fit
  requestedSnapTabsCount: number;
  baseTabAddSolids: Manifold[];
  baseFlangeReliefSolids: Manifold[];
  bodyPocketCutSolids: Manifold[];
  tabsHighlightSolid: Manifold | null;
  housingsHighlightSolid: Manifold | null;
  exclusionCS: CrossSection; // XY exclusion for LEDs and cable exit
  skippedCount: number;
}

/**
 * OPCIÓN A — JointSystemScrewed: wraps the existing radial-perimeter / axial-rear screw fastener system.
 */
export function planJointSystemScrewed(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  params: CorporeoParams
): JointSystemPlan {
  const fasteners = planFasteners(wasm, letterCS, params);
  return {
    mode: 'mixed-screws',
    fasteners,
    snapTabs: [],
    requestedSnapTabsCount: 0,
    baseTabAddSolids: [],
    baseFlangeReliefSolids: [],
    bodyPocketCutSolids: [],
    tabsHighlightSolid: null,
    housingsHighlightSolid: null,
    exclusionCS: fasteners.exclusionCS,
    skippedCount: fasteners.skippedCount,
  };
}

/**
 * OPCIÓN B — JointSystemSnapFit: perimeter cantilever snap-fit tabs on the base
 * matched with curved, FDM-printable retention pockets in the body wall.
 */
export function planJointSystemSnapFit(
  wasm: ManifoldToplevel,
  letterCS: CrossSection,
  acrylicRes: AcrylicRetentionResult,
  params: CorporeoParams
): JointSystemPlan {
  const emptyFasteners: FastenerPlan = {
    placements: [],
    bossRadiusMm: 0,
    screwZMm: 0,
    exclusionCS: new wasm.CrossSection([]),
    hardwareSolid: null,
    skippedCount: 0,
  };

  const clearance = Math.max(0.05, params.snapClearanceMm);
  const flangeOuterCS = safeOffset(
    letterCS,
    -(params.wallThicknessMm + clearance),
    params.curveResolution,
    0.015
  );

  const requestedCount = Math.max(2, Math.round(params.snapTabCount));
  const tabW = Math.max(3.0, params.snapTabWidthMm);
  const tabLen = Math.max(4.0, params.snapTabLengthMm);
  const tabThick = Math.max(0.6, params.snapTabThicknessMm);
  const hookH = Math.max(0.25, params.snapRetentionHeightMm);
  const pocketDepth = Math.max(0.3, params.snapPocketDepthMm);
  const entryAngle = Math.min(70, Math.max(15, params.snapEntryAngleDeg));
  const releaseAngle = Math.min(89, Math.max(35, params.snapReleaseAngleDeg));
  const minSpacing = Math.max(tabW + 4.0, params.snapTabSpacingMm);
  const minCornerDist = Math.max(0.5, params.snapCornerDistanceMm);

  const zRoot = params.baseThicknessMm;
  const zTip = zRoot + tabLen;

  const entryRunZ = Math.min(tabLen * 0.4, hookH / Math.tan((entryAngle * Math.PI) / 180));
  const plateauZ = 0.55;
  const releaseRunZ = Math.min(tabLen * 0.35, hookH / Math.tan((releaseAngle * Math.PI) / 180));

  const zPeakTop = zTip - entryRunZ;
  const zPeakBot = Math.max(zRoot + 1.5, zPeakTop - plateauZ);
  const zCatchBot = Math.max(zRoot + 0.8, zPeakBot - releaseRunZ);

  const mat = getMaterialAllowableStrain(params.printMaterial);
  const effectiveCantileverLen = Math.max(2.0, zPeakBot - zRoot);
  const strainPercent = computeCantileverStrainPercent(hookH, tabThick, effectiveCantileverLen);

  if (flangeOuterCS.isEmpty()) {
    return {
      mode: 'snap-fit',
      fasteners: emptyFasteners,
      snapTabs: [],
      requestedSnapTabsCount: requestedCount,
      baseTabAddSolids: [],
      baseFlangeReliefSolids: [],
      bodyPocketCutSolids: [],
      tabsHighlightSolid: null,
      housingsHighlightSolid: null,
      exclusionCS: new wasm.CrossSection([]),
      skippedCount: requestedCount,
    };
  }

  const candidates = extractContourCandidates(flangeOuterCS, tabW, 2.5);
  let skippedCount = 0;

  // Filter candidates for corner distance, curvature radius, and inward flexion room
  const flexionProbeDepth = tabThick + hookH + 1.1;
  const validCandidates = candidates.filter((c) => {
    if (c.distToNearestCornerMm < minCornerDist) return false;
    if (c.minCurvatureRadiusMm < tabW * 0.55) return false;

    // Verify full inward flexion space inside flangeOuterCS (no collision with opposite walls/counterforms)
    const probePts: Vec2[] = [];
    for (const st of c.stations) {
      probePts.push([
        st.point[0] - st.normal[0] * (tabThick + 0.3),
        st.point[1] - st.normal[1] * (tabThick + 0.3),
      ]);
      probePts.push([
        st.point[0] - st.normal[0] * flexionProbeDepth,
        st.point[1] - st.normal[1] * flexionProbeDepth,
      ]);
    }
    const winding = flangeOuterCS.windingNumber(probePts);
    return winding.every((w) => w === 1);
  });

  // Distribute smartly across contours (outer perimeter prioritized, counterforms included if spacious)
  const byContour = new Map<number, typeof validCandidates>();
  for (const c of validCandidates) {
    const arr = byContour.get(c.contourIndex) ?? [];
    arr.push(c);
    byContour.set(c.contourIndex, arr);
  }

  const contourGroups = [...byContour.entries()].sort((a, b) => {
    const aIsOuter = a[1][0]?.isCounterform ? 1 : 0;
    const bIsOuter = b[1][0]?.isCounterform ? 1 : 0;
    if (aIsOuter !== bIsOuter) return aIsOuter - bIsOuter;
    return (b[1][0]?.contourLength ?? 0) - (a[1][0]?.contourLength ?? 0);
  });

  const selected: typeof validCandidates = [];

  // Interleaved round-robin or proportional selection across contours for balanced retention
  const totalValidArc = contourGroups.reduce(
    (sum, [, list]) => sum + (list[0]?.contourLength ?? 0),
    0
  );

  for (const [, list] of contourGroups) {
    list.sort((a, b) => a.centerArc - b.centerArc);
    const contourShare =
      totalValidArc > 0
        ? Math.max(1, Math.round((requestedCount * (list[0]?.contourLength ?? 0)) / totalValidArc))
        : requestedCount;

    // Spread picks along this contour evenly
    const stride = Math.max(1, Math.floor(list.length / Math.max(1, contourShare)));
    for (let idx = 0; idx < list.length && selected.length < requestedCount; idx += stride) {
      const cand = list[idx];
      const tooClose = selected.some(
        (prev) => Math.hypot(prev.center[0] - cand.center[0], prev.center[1] - cand.center[1]) < minSpacing
      );
      if (!tooClose) {
        selected.push(cand);
      }
    }
  }

  // Second pass to fill remaining requestedCount if spacing allows
  if (selected.length < requestedCount) {
    for (const [, list] of contourGroups) {
      for (const cand of list) {
        if (selected.length >= requestedCount) break;
        const tooClose = selected.some(
          (prev) =>
            Math.hypot(prev.center[0] - cand.center[0], prev.center[1] - cand.center[1]) < minSpacing
        );
        if (!tooClose) {
          selected.push(cand);
        }
      }
    }
  }

  skippedCount = Math.max(0, requestedCount - selected.length);

  // Build pocket & relief station lookups with appropriate tangential widths
  const pocketW = tabW + clearance * 2.0;
  const reliefW = tabW + 2.8;
  const pocketCandidates = extractContourCandidates(flangeOuterCS, pocketW, 2.5);
  const reliefCandidates = extractContourCandidates(flangeOuterCS, reliefW, 2.5);

  const findClosestSlice = (
    pool: typeof pocketCandidates,
    contourIndex: number,
    center: Vec2
  ) => {
    let best = null as (typeof pocketCandidates)[number] | null;
    let bestD = Infinity;
    for (const item of pool) {
      if (item.contourIndex !== contourIndex) continue;
      const d = Math.hypot(item.center[0] - center[0], item.center[1] - center[1]);
      if (d < bestD) {
        bestD = d;
        best = item;
      }
    }
    return best;
  };

  const snapTabs: SnapTabPlacement[] = [];
  const baseTabAddSolids: Manifold[] = [];
  const baseFlangeReliefSolids: Manifold[] = [];
  const bodyPocketCutSolids: Manifold[] = [];
  const tabHighlights: Manifold[] = [];
  const housingHighlights: Manifold[] = [];
  const exclusionDisks: CrossSection[] = [];

  for (const cand of selected) {
    const tabProfile: Array<[number, number]> = [
      [-tabThick, zRoot - 0.15],
      [0, zRoot - 0.15],
      [0, zCatchBot],
      [hookH, zPeakBot],
      [hookH, zPeakTop],
      [0, zTip],
      [-tabThick, zTip],
    ];

    // Pocket profile in (r, Z) relative to flangeOuterCS
    // Note: body inner wall (cavityCS) sits at r = +clearance; pocket penetrates wall to clearance + pocketDepth
    const pocketOuterR = clearance + pocketDepth;
    const zClear = Math.min(0.2, clearance * 0.7);
    const pocketCatchBotZ = Math.max(zRoot + 0.35, zCatchBot - zClear);
    const pocketPeakBotZ = Math.max(pocketCatchBotZ + 0.25, zPeakBot - zClear);
    const pocketTopFlatZ = zPeakTop + zClear + 0.25;
    const pocketCeilingZ = pocketTopFlatZ + Math.max(0.6, pocketOuterR * 0.9); // 45-48 deg printable roof!

    const pocketProfile: Array<[number, number]> = [
      [-0.45, pocketCatchBotZ],
      [pocketOuterR, pocketPeakBotZ],
      [pocketOuterR, pocketTopFlatZ],
      [-0.45, pocketCeilingZ],
    ];

    const pocketMatch = findClosestSlice(pocketCandidates, cand.contourIndex, cand.center);
    const reliefMatch = findClosestSlice(reliefCandidates, cand.contourIndex, cand.center);

    const tabSolid = sweepProfileAlongCurve(wasm, cand.stations, tabProfile);
    const pocketSolid = sweepProfileAlongCurve(
      wasm,
      pocketMatch?.stations ?? cand.stations,
      pocketProfile
    );

    // Relief slot in base alignment flange so cantilever beam flexes freely from Z=baseThickness
    const reliefProfile: Array<[number, number]> = [
      [-tabThick - 1.5, zRoot - 0.05],
      [clearance + 0.4, zRoot - 0.05],
      [clearance + 0.4, zTip + 2.0],
      [-tabThick - 1.5, zTip + 2.0],
    ];
    const reliefSolid = sweepProfileAlongCurve(
      wasm,
      reliefMatch?.stations ?? cand.stations,
      reliefProfile
    );

    if (tabSolid && pocketSolid) {
      baseTabAddSolids.push(tabSolid);
      bodyPocketCutSolids.push(pocketSolid);
      if (reliefSolid) baseFlangeReliefSolids.push(reliefSolid);

      tabHighlights.push(tabSolid.translate([0, 0, 0]));
      // Keep exact pocket volume for Inspection Mode highlight
      housingHighlights.push(pocketSolid.translate([0, 0, 0]));

      // Exclusion zone in XY so LEDs & cable exit stay clear of inward tab flexion envelope
      const exclRadius = tabW * 0.5 + 1.0;
      const exclCenter: Vec2 = [
        cand.center[0] - cand.normal[0] * (tabThick + hookH + 0.8),
        cand.center[1] - cand.normal[1] * (tabThick + hookH + 0.8),
      ];
      exclusionDisks.push(wasm.CrossSection.circle(exclRadius, 14).translate(exclCenter));

      const pocketMatchesHook = pocketDepth >= Math.max(0.15, hookH - clearance + 0.05);
      const axialClear = zTip < acrylicRes.lowestRetainerZMm - 0.5;
      const strainOk = strainPercent <= mat.fracture;

      const statusParts: string[] = [];
      if (cand.maxDeviationFromChordMm > 0.12) statusParts.push('Adaptada a curvatura');
      else statusParts.push('Tramo recto');
      if (!pocketMatchesHook) statusParts.push('Alojamiento poco profundo');
      if (!axialClear) statusParts.push('Colisión axial c/ retenedores de acrílico');
      if (!strainOk) statusParts.push(`Deformación excesiva (${strainPercent.toFixed(1)}%)`);

      snapTabs.push({
        id: `tab_${snapTabs.length + 1}`,
        position: [cand.center[0], cand.center[1], zPeakBot],
        normal: cand.normal,
        tangent: cand.tangent,
        angleDeg: (Math.atan2(cand.normal[1], cand.normal[0]) * 180) / Math.PI,
        widthMm: tabW,
        lengthMm: tabLen,
        thicknessMm: tabThick,
        retentionHeightMm: hookH,
        pocketDepthMm: pocketDepth,
        clearanceMm: clearance,
        entryAngleDeg: entryAngle,
        releaseAngleDeg: releaseAngle,
        zRootMm: zRoot,
        zTipMm: zTip,
        zCatchMm: zCatchBot,
        strainPercent,
        maxAllowableStrainPercent: mat.allowable,
        adaptedToCurve: cand.maxDeviationFromChordMm > 0.12,
        isCounterform: cand.isCounterform,
        hasHousingMatch: pocketMatchesHook,
        valid: pocketMatchesHook && axialClear && strainOk,
        statusNote: statusParts.join(' · '),
      });
    } else {
      tabSolid?.delete();
      pocketSolid?.delete();
      reliefSolid?.delete();
    }
  }

  let tabsHighlightSolid: Manifold | null = null;
  if (tabHighlights.length > 0) {
    tabsHighlightSolid = wasm.Manifold.union(tabHighlights);
    for (const t of tabHighlights) t.delete();
  }

  let housingsHighlightSolid: Manifold | null = null;
  if (housingHighlights.length > 0) {
    housingsHighlightSolid = wasm.Manifold.union(housingHighlights);
    for (const h of housingHighlights) h.delete();
  }

  const exclusionCS =
    exclusionDisks.length > 0 ? wasm.CrossSection.union(exclusionDisks) : new wasm.CrossSection([]);
  for (const d of exclusionDisks) d.delete();

  flangeOuterCS.delete();

  return {
    mode: 'snap-fit',
    fasteners: emptyFasteners,
    snapTabs,
    requestedSnapTabsCount: requestedCount,
    baseTabAddSolids,
    baseFlangeReliefSolids,
    bodyPocketCutSolids,
    tabsHighlightSolid,
    housingsHighlightSolid,
    exclusionCS,
    skippedCount,
  };
}

/**
 * Virtual Assembly Compatibility Test (Section 7):
 * Evaluates correspondence, insertion depth, clearance, interferences, lock position, and disassembly.
 */
export function runVirtualAssemblyTest(
  params: CorporeoParams,
  jointPlan: JointSystemPlan,
  acrylicRes: AcrylicRetentionResult,
  leds: LedPlacement[]
): VirtualAssemblyReport {
  const mat = getMaterialAllowableStrain(params.printMaterial);
  const checks: VirtualAssemblyCheckItem[] = [];

  const matchedTabs = jointPlan.snapTabs.filter((t) => t.hasHousingMatch).length;
  const totalTabs = jointPlan.snapTabs.length;
  const matchedRetainers = acrylicRes.retainers.filter((r) => r.valid).length;
  const totalRetainers = acrylicRes.retainers.length;

  // 1. Tab-housing correspondence
  const tabMatchOk = totalTabs > 0 && matchedTabs === totalTabs;
  checks.push({
    id: 'va-tab-housing',
    label: 'Correspondencia pestañas ↔ alojamientos',
    passed: tabMatchOk,
    severity: totalTabs === 0 ? 'red' : tabMatchOk ? 'green' : 'yellow',
    detail:
      totalTabs === 0
        ? 'No hay pestañas viables colocadas.'
        : `${matchedTabs}/${totalTabs} pestañas coinciden geométricamente con su alojamiento en el cuerpo (solicitadas: ${jointPlan.requestedSnapTabsCount}).`,
  });

  // 2. Insertion depth
  const zAcrBack = params.totalDepthMm - params.acrylicLipHeightMm - params.acrylicThicknessMm;
  const maxTabTip = jointPlan.snapTabs.reduce((m, t) => Math.max(m, t.zTipMm), 0);
  const insertionDepthOk =
    totalTabs > 0 &&
    maxTabTip < zAcrBack - 0.5 &&
    maxTabTip < acrylicRes.lowestRetainerZMm - 0.4;
  checks.push({
    id: 'va-insertion-depth',
    label: 'Profundidad de inserción libre',
    passed: insertionDepthOk,
    severity: insertionDepthOk ? 'green' : 'red',
    detail: insertionDepthOk
      ? `Punta de pestaña en Z=${maxTabTip.toFixed(1)} mm; libera retenedores de acrílico (Z=${acrylicRes.lowestRetainerZMm.toFixed(1)} mm).`
      : `Las pestañas de la base (Z=${maxTabTip.toFixed(1)} mm) invaden la zona de retenedores/acrílico (Z=${acrylicRes.lowestRetainerZMm.toFixed(1)} mm). Aumenta profundidad total o reduce longitud de pestaña.`,
  });

  // 3. Assembly clearance
  const hookFitOk = params.snapPocketDepthMm >= Math.max(0.15, params.snapRetentionHeightMm - params.snapClearanceMm + 0.05);
  const retainerReleaseOk = params.acrylicReleaseDepthMm >= params.acrylicRetainerHeightMm + 0.05;
  const clearanceOk =
    params.snapClearanceMm >= 0.1 &&
    params.acrylicLateralClearanceMm >= 0.1 &&
    hookFitOk &&
    retainerReleaseOk;
  checks.push({
    id: 'va-clearance',
    label: 'Holguras de montaje y flexión',
    passed: clearanceOk,
    severity: clearanceOk ? 'green' : 'yellow',
    detail: clearanceOk
      ? `Holgura encastre ${params.snapClearanceMm.toFixed(2)} mm · Alojamiento ${params.snapPocketDepthMm.toFixed(2)} mm · Liberación acrílico ${params.acrylicReleaseDepthMm.toFixed(2)} mm.`
      : `Verifica que profundidad de alojamiento (${params.snapPocketDepthMm.toFixed(2)} mm) ≥ retención - holgura y liberación de acrílico (${params.acrylicReleaseDepthMm.toFixed(2)} mm) ≥ retención acrílico (${params.acrylicRetainerHeightMm.toFixed(2)} mm).`,
  });

  // 4. Interference check (acrylic retainers vs windowCS, LED vs tabs)
  const retainerInvadesWindow =
    params.acrylicLateralClearanceMm + params.acrylicRetainerHeightMm >= params.acrylicStepWidthMm;
  const maxLedTopZ = params.baseThicknessMm + params.ledHeightMm;
  const ledHitsAcrylic = maxLedTopZ >= zAcrBack - 1.0;
  const interferenceFree = !retainerInvadesWindow && !ledHitsAcrylic && totalRetainers > 0;
  checks.push({
    id: 'va-interference',
    label: 'Ausencia de interferencias no previstas',
    passed: interferenceFree,
    severity: retainerInvadesWindow ? 'red' : interferenceFree ? 'green' : 'yellow',
    detail: retainerInvadesWindow
      ? `La retención del acrílico (${(params.acrylicLateralClearanceMm + params.acrylicRetainerHeightMm).toFixed(2)} mm) invade la ventana de luz (${params.acrylicStepWidthMm.toFixed(2)} mm).`
      : ledHitsAcrylic
        ? `Los módulos LED (${leds.length} uds.) quedan muy cerca de la cara trasera del acrílico.`
        : `Sin colisiones entre acrílico, retenedores (${totalRetainers}), LEDs (${leds.length}) y pestañas (${totalTabs}).`,
  });

  // 5. Final lock position
  const lockPositionOk =
    totalTabs > 0 &&
    totalRetainers > 0 &&
    params.snapRetentionHeightMm >= 0.3 &&
    params.acrylicRetainerHeightMm >= 0.25;
  checks.push({
    id: 'va-lock-position',
    label: 'Posición final de bloqueo mecánico',
    passed: lockPositionOk,
    severity: lockPositionOk ? 'green' : 'red',
    detail: lockPositionOk
      ? `Base retenida con ${params.snapRetentionHeightMm.toFixed(2)} mm de traba y acrílico retenido con ${params.acrylicRetainerHeightMm.toFixed(2)} mm sobre apoyo frontal.`
      : 'Retención insuficiente para asegurar el bloqueo mecánico de base y/o acrílico.',
  });

  // 6. Disassembly feasibility
  const maxTabStrain = jointPlan.snapTabs.reduce((m, t) => Math.max(m, t.strainPercent), 0);
  const maxRetStrain = acrylicRes.retainers.reduce((m, r) => Math.max(m, r.strainPercent), 0);
  const releaseAngleOk = params.snapReleaseAngleDeg <= 86 || params.snapPocketDepthMm >= params.wallThicknessMm - 0.1;
  const strainSafe = maxTabStrain <= mat.fracture && maxRetStrain <= mat.fracture;
  const disassemblyFeasible = releaseAngleOk && strainSafe && retainerReleaseOk;
  checks.push({
    id: 'va-disassembly',
    label: 'Posibilidad geométrica de desmontaje',
    passed: disassemblyFeasible,
    severity: !strainSafe ? 'red' : disassemblyFeasible ? 'green' : 'yellow',
    detail: !strainSafe
      ? `Deformación calculada (base ${maxTabStrain.toFixed(2)}%, acrílico ${maxRetStrain.toFixed(2)}%) supera límite de fractura de ${params.printMaterial} (${mat.fracture}%).`
      : !releaseAngleOk
        ? `Ángulo de liberación (${params.snapReleaseAngleDeg}°) casi vertical (90°) sin ventana pasante; dificultará el desmontaje sin daño.`
        : `Desmontable sin rotura: ángulo liberación ${params.snapReleaseAngleDeg}°, deformación máx. ${Math.max(maxTabStrain, maxRetStrain).toFixed(2)}% (límite ${params.printMaterial}: ${mat.allowable}%).`,
  });

  return {
    compatible: checks.every((c) => c.passed),
    checks,
    matchedTabsCount: matchedTabs,
    requestedTabsCount: jointPlan.requestedSnapTabsCount,
    matchedRetainersCount: matchedRetainers,
    requestedRetainersCount: acrylicRes.requestedRetainersCount,
    insertionDepthOk,
    clearanceOk,
    interferenceFree,
    lockPositionOk,
    disassemblyFeasible,
  };
}
