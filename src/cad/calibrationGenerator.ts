import type { Manifold } from 'manifold-3d';
import type { CorporeoParams, TransferableMeshData } from '../types/corporeo';
import { MATERIAL_ENGINEERING_PROFILES, PRINTER_PROFILES } from './materialProfiles';
import { extractMeshData, getManifold } from './manifoldInstance';
import { buildTaperedSnapTabProfile } from './snapFitEngine';

export interface CalibrationSlotSpec {
  index: number; // 1..4 (matches number of tactile edge notches)
  label: string;
  deltaMm: number;
  clearanceMm: number;
  slotWidthMm: number;
  notches: number;
}

export interface CalibrationCouponResult {
  mesh: TransferableMeshData;
  exportMesh: TransferableMeshData;
  slots: CalibrationSlotSpec[];
  docText: string;
  nominalTabWidthMm: number;
  estimatedPrintNotes: string;
}

export const CALIBRATION_CLEARANCE_DELTAS = [-0.1, 0.0, 0.1, 0.2] as const;

export const PHYSICAL_TEST_PROTOCOL: string[] = [
  '1. Imprimir PROBETAS_CALIBRACION.stl plano en Z=0 con el mismo filamento, boquilla, altura de capa y ventilación del lote final.',
  '2. Dejar enfriar completamente la cama antes de retirar para evitar deformación térmica del brazo elástico.',
  '3. Probar la lengüeta de prueba en las 4 ranuras (identificadas por 1 a 4 muescas frontales) y registrar la ranura con encastre firme y sin atasco.',
  '4. Verificar el ciclo de montaje y desmontaje del gancho ahusado en el bloque de alojamiento usando la muesca trasera de liberación (mínimo 10 ciclos).',
  '5. Inspeccionar la raíz de la pestaña con buena luz buscando blanqueamiento por tensión (stress whitening) o grietas entre capas Z.',
  '6. Confirmar con el recorte real de acrílico (en la ranura de espesor) que entra suave sin flexión forzada ni juego excesivo.',
  '7. Cargar la holgura ganadora en el perfil de fabricación local y regenerar las piezas antes de imprimir el lote completo.',
];

function unionSafe(wasm: Awaited<ReturnType<typeof getManifold>>, parts: Manifold[]): Manifold {
  if (parts.length === 0) {
    throw new Error('No se generaron sólidos para la probeta de calibración.');
  }
  const combined = wasm.Manifold.union(parts);
  for (const p of parts) {
    if (p !== combined) p.delete();
  }
  return combined;
}

function subtractSafe(
  wasm: Awaited<ReturnType<typeof getManifold>>,
  base: Manifold,
  cuts: Manifold[]
): Manifold {
  if (cuts.length === 0) return base;
  const cutter = cuts.length === 1 ? cuts[0] : unionSafe(wasm, cuts);
  const res = base.subtract(cutter);
  base.delete();
  cutter.delete();
  return res;
}

/**
 * Builds a single manifold STL plate containing:
 * - 4 graduated clearance slots (notch-coded 1..4) for guide/tab calibration
 * - A test snap-fit cantilever plug matching active tab parameters
 * - A matching pocket + pry-notch wall block
 * - A test acrylic thickness slot
 * All pieces sit flat at Z = 0 for immediate slicing without supports.
 */
export async function generateCalibrationCoupons(
  params: CorporeoParams,
  baseClearanceOverrideMm?: number
): Promise<CalibrationCouponResult> {
  const wasm = await getManifold();
  const baseClr = Math.max(0.15, baseClearanceOverrideMm ?? params.snapClearanceMm);

  const testTongueThick = Math.max(1.2, params.wallThicknessMm);
  const slots: CalibrationSlotSpec[] = CALIBRATION_CLEARANCE_DELTAS.map((delta, idx) => {
    const clr = Math.max(0.05, Number((baseClr + delta).toFixed(2)));
    return {
      index: idx + 1,
      label: `Ranura ${idx + 1} (${clr.toFixed(2)} mm)`,
      deltaMm: delta,
      clearanceMm: clr,
      slotWidthMm: Number((testTongueThick + clr * 2).toFixed(3)),
      notches: idx + 1,
    };
  });

  // --- Piece 1: 4-slot graduated clearance gauge block (flat at Z = 0) ---
  const gaugeW = 68;
  const gaugeD = 26;
  const gaugeH = 7.0;
  let gauge = wasm.Manifold.cube([gaugeW, gaugeD, gaugeH], false);

  const slotLen = 14;
  const gaugeCuts: Manifold[] = [];
  slots.forEach((slot, idx) => {
    const xCenter = 12 + idx * 14.5;
    // Main clearance channel cut vertically from Y=gaugeD-slotLen to Y=gaugeD+1
    const ch = wasm.Manifold.cube([slot.slotWidthMm, slotLen + 1.5, gaugeH + 2], false).translate([
      xCenter - slot.slotWidthMm * 0.5,
      gaugeD - slotLen,
      -1,
    ]);
    gaugeCuts.push(ch);

    // Tactile identification notches on front edge (Y = 0): 1..4 triangular-like notches
    for (let n = 0; n < slot.notches; n++) {
      const spread = (slot.notches - 1) * 2.1;
      const nx = xCenter - spread * 0.5 + n * 2.1;
      const notch = wasm.Manifold.cube([1.1, 2.2, gaugeH + 2], false).translate([
        nx - 0.55,
        -0.5,
        -1,
      ]);
      gaugeCuts.push(notch);
    }
  });

  // Acrylic thickness test slot on the left face edge
  const acrSlotW = Math.max(1.5, params.acrylicThicknessMm + params.acrylicLateralClearanceMm * 2);
  const acrCut = wasm.Manifold.cube([acrSlotW, 11, gaugeH + 2], false).translate([
    2.5,
    4.0,
    -1,
  ]);
  // Move acrylic slot to right-side extension so it never crowds Slot 1
  acrCut.delete();
  const extW = 14 + acrSlotW;
  const extBlock = wasm.Manifold.cube([extW, gaugeD, gaugeH], false).translate([gaugeW - 1, 0, 0]);
  gauge = unionSafe(wasm, [gauge, extBlock]);

  const acrCutReal = wasm.Manifold.cube([acrSlotW, 15, gaugeH + 2], false).translate([
    gaugeW + 6,
    gaugeD - 14.5,
    -1,
  ]);
  gaugeCuts.push(acrCutReal);

  // Small V-notch marker next to acrylic slot so user distinguishes it from clearance slots
  const acrMarker = wasm.Manifold.cube([1.4, 3.5, gaugeH + 2], false).translate([
    gaugeW + 6 + acrSlotW * 0.5 - 0.7,
    -0.5,
    -1,
  ]);
  gaugeCuts.push(acrMarker);

  gauge = subtractSafe(wasm, gauge, gaugeCuts);

  // --- Piece 2: Test plug matching gauge tongue width (flat at Z = 0) ---
  const plugBase = wasm.Manifold.cube([18, 12, gaugeH - 1], false).translate([0, 34, 0]);
  const plugTongue = wasm.Manifold.cube([testTongueThick, 12, gaugeH - 1], false).translate([
    9 - testTongueThick * 0.5,
    45,
    0,
  ]);
  const plug = unionSafe(wasm, [plugBase, plugTongue]);

  // --- Piece 3: Tapered Snap-Fit Tab Coupon (flat on its side so cantilever prints in XY!) ---
  const tabLen = Math.max(7.0, Math.min(18, params.snapTabLengthMm));
  const tabWidth = Math.max(5.0, Math.min(14, params.snapTabWidthMm));
  const tabThick = Math.max(0.8, Math.min(2.6, params.snapTabThicknessMm));
  const taper = Math.max(1.0, Math.min(1.8, params.snapRootTaperRatio));
  const rootThick = tabThick * taper;
  const retentionH = Math.max(0.35, Math.min(2.0, params.snapRetentionHeightMm));

  const tabSpec = buildTaperedSnapTabProfile({
    zRoot: 0,
    tabLen,
    tipThick: tabThick,
    taperRatio: taper,
    filletH: params.snapRootFilletMm,
    hookH: retentionH,
    entryAngleDeg: params.snapEntryAngleDeg,
    releaseAngleDeg: params.snapReleaseAngleDeg,
  });
  // Map (r, z) -> (z, r) so beam extends along +X from the handle at X=0 (optimal XY print layers!)
  const flatTabPoly: Array<[number, number]> = tabSpec.profile.map(([r, z]) => [z, r]);
  const cs = new wasm.CrossSection([flatTabPoly]);
  const tabBeam = cs.extrude(tabWidth);
  cs.delete();
  const handle = wasm.Manifold.cube([14, 12, tabWidth], false).translate([-14, -6, 0]);
  const tabCoupon = unionSafe(wasm, [handle, tabBeam]).translate([42, 40, 0]);

  // --- Piece 4: Pocket + Wall Housing Coupon matching the tab (flat at Z = 0) ---
  const wallT = Math.max(2.0, params.wallThicknessMm);
  const pocketD = Math.max(0.5, Math.min(wallT - 0.55, params.snapPocketDepthMm));
  const housingBlock = wasm.Manifold.cube([18, 12 + wallT, tabWidth + 2], false);
  const pocketCut = wasm.Manifold.cube([tabLen * 0.48 + 0.5, pocketD + 0.25, tabWidth + 1.0], false).translate([
    6.5,
    wallT - pocketD + 0.1,
    0.5,
  ]);
  const housingCavity = wasm.Manifold.cube([18, 12, tabWidth + 4], false).translate([0, wallT, -1]);
  const pryNotch = wasm.Manifold.cube([Math.min(7, params.releaseSlotWidthMm), 1.8, 2.2], false).translate([
    6,
    wallT - 0.2,
    -0.5,
  ]);
  // Put back floor on pocket block so it sits solid
  const pocketBase = wasm.Manifold.cube([18, wallT + 6, 2.0], false);
  const housingWall = subtractSafe(wasm, housingBlock, [housingCavity, pocketCut, pryNotch]);
  const housingCoupon = unionSafe(wasm, [housingWall, pocketBase]).translate([62, 34, 0]);

  // Combine all pieces cleanly separated on one plate at Z = 0
  const kit = unionSafe(wasm, [gauge, plug, tabCoupon, housingCoupon]);
  const mesh = extractMeshData(kit);
  kit.delete();

  const mat = MATERIAL_ENGINEERING_PROFILES[params.printMaterial];
  const printer = PRINTER_PROFILES[params.printerProfile];

  const docLines = [
    'CORPOREO 3D — KIT DE PROBETAS DE CALIBRACIÓN FDM',
    '================================================',
    `Material configurado: ${params.printMaterial} (${mat.label})`,
    `Perfil de impresora: ${printer.label}`,
    `Boquilla: Ø${params.nozzleDiameterMm.toFixed(2)} mm · Ancho extrusión: ${params.extrusionWidthMm.toFixed(2)} mm · Capa: ${params.layerHeightMm.toFixed(2)} mm`,
    `Perímetros: ${params.perimetersCount} · Relleno: ${params.infillPercent}%`,
    '',
    'CONTENIDO DE PROBETAS_CALIBRACION.stl (todo plano en Z=0, sin soportes)',
    '----------------------------------------------------------------------',
    '1. Peine de 4 ranuras calibradas (identificadas por 1 a 4 muescas en el frente):',
    ...slots.map(
      (s) =>
        `   - ${s.notches} muesca(s): Holgura ${s.clearanceMm.toFixed(2)} mm (Δ ${s.deltaMm >= 0 ? '+' : ''}${s.deltaMm.toFixed(2)} mm) · Ancho ranura ${s.slotWidthMm.toFixed(2)} mm`
    ),
    `2. Ranura extrema derecha (1 muesca gruesa centrada): Prueba de espesor de acrílico (${params.acrylicThicknessMm.toFixed(2)} mm, ranura ${acrSlotW.toFixed(2)} mm).`,
    `3. Lengüeta patrón: Espesor ${testTongueThick.toFixed(2)} mm (para probar en las 4 ranuras).`,
    `4. Pestaña Snap-Fit ahusada (impresa plana en XY): Largo ${tabLen.toFixed(2)} mm · Punta ${tabThick.toFixed(2)} mm · Raíz ${rootThick.toFixed(2)} mm · Retención ${retentionH.toFixed(2)} mm.`,
    `5. Bloque de alojamiento con muesca de liberación trasera (profundidad cavidad ${pocketD.toFixed(2)} mm).`,
    '',
    'PROTOCOLO DE ENSAYO FÍSICO (7 PASOS)',
    '------------------------------------',
    ...PHYSICAL_TEST_PROTOCOL.map((s) => `  ${s}`),
    '',
    'AVISO IMPORTANTE',
    '----------------',
    'Los cálculos del software son estimaciones teóricas conservadoras para FDM.',
    'Las pruebas físicas con esta probeta validan la holgura real de tu impresora,',
    'tu lote de filamento, tu boquilla y tus parámetros de corte.',
  ];

  return {
    mesh,
    exportMesh: mesh,
    slots,
    docText: docLines.join('\n'),
    nominalTabWidthMm: tabWidth,
    estimatedPrintNotes: `Volumen aprox. ${(mesh.volumeMm3 / 1000).toFixed(1)} cm³ · Imprimir plano en Z=0 sin soportes.`,
  };
}
