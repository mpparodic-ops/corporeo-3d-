import type { Manifold } from 'manifold-3d';
import type { CorporeoParams, TransferableMeshData } from '../types/corporeo';
import {
  MATERIAL_ENGINEERING_PROFILES,
  PRINTER_HARDWARE_SPECS,
  PRINTER_PROFILES,
} from './materialProfiles';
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

export interface CalibrationTabVariantSpec {
  index: number; // 1..3 (number of tactile notches on handle)
  label: string;
  thicknessMm: number;
  rootThicknessMm: number;
  deltaMm: number;
  fitHint: string;
}

export interface CalibrationCouponResult {
  mesh: TransferableMeshData;
  exportMesh: TransferableMeshData;
  slots: CalibrationSlotSpec[];
  tabVariants: CalibrationTabVariantSpec[];
  comboLabel: string;
  docText: string;
  nominalTabWidthMm: number;
  estimatedPrintNotes: string;
}

export const CALIBRATION_CLEARANCE_DELTAS = [-0.1, 0.0, 0.1, 0.2] as const;
export const CALIBRATION_TAB_THICK_DELTAS = [-0.15, 0.0, 0.15] as const;

export const PHYSICAL_TEST_PROTOCOL: string[] = [
  '1. Imprimir PROBETAS_CALIBRACION.stl plano en Z=0 con el mismo filamento, marca, impresora, boquilla, altura de capa y ventilación del lote final.',
  '2. Dejar enfriar completamente la cama antes de retirar para evitar deformación térmica de los brazos elásticos.',
  '3. Probar la lengüeta patrón en las 4 ranuras (identificadas por 1 a 4 muescas frontales): distinguir ajuste apretado (press-fit) vs deslizante.',
  '4. Probar las 3 pestañas de prueba (1 a 3 muescas en el mango: fina, nominal y gruesa) en el bloque de alojamiento usando la muesca trasera de liberación (mín. 10 ciclos).',
  '5. Inspeccionar la raíz de cada pestaña con buena luz buscando blanqueamiento por tensión (stress whitening) o microgrietas entre capas.',
  '6. Medir las dimensiones exteriores del bloque de 82 × 26 mm con calibre para calcular la compensación dimensional X / Y / Z (separada de las holguras).',
  '7. Confirmar con el recorte real de acrílico (en la ranura extrema derecha) y guardar la combinación ganadora en el perfil máquina + filamento antes del lote final.',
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
 * Builds a single manifold STL plate per Printer + Filament combo containing:
 * - 4 graduated clearance slots (notch-coded 1..4) for guide/tab/press-vs-sliding fit calibration
 * - A test tongue plug matching active wall thickness
 * - 3 tapered snap-fit cantilever arms with varied tip thicknesses (-0.15, 0, +0.15 mm) flat in XY
 * - A matching pocket + pry-notch wall block
 * - An acrylic thickness test slot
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

  // --- Piece 1: 4-slot graduated clearance gauge block + acrylic slot (flat at Z = 0) ---
  const gaugeW = 68;
  const gaugeD = 26;
  const gaugeH = 7.0;
  let gauge = wasm.Manifold.cube([gaugeW, gaugeD, gaugeH], false);

  const slotLen = 14;
  const gaugeCuts: Manifold[] = [];
  slots.forEach((slot, idx) => {
    const xCenter = 12 + idx * 14.5;
    const ch = wasm.Manifold.cube([slot.slotWidthMm, slotLen + 1.5, gaugeH + 2], false).translate([
      xCenter - slot.slotWidthMm * 0.5,
      gaugeD - slotLen,
      -1,
    ]);
    gaugeCuts.push(ch);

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

  const acrSlotW = Math.max(1.5, params.acrylicThicknessMm + params.acrylicLateralClearanceMm * 2);
  const extW = 14 + acrSlotW;
  const extBlock = wasm.Manifold.cube([extW, gaugeD, gaugeH], false).translate([gaugeW - 1, 0, 0]);
  gauge = unionSafe(wasm, [gauge, extBlock]);

  const acrCutReal = wasm.Manifold.cube([acrSlotW, 15, gaugeH + 2], false).translate([
    gaugeW + 6,
    gaugeD - 14.5,
    -1,
  ]);
  gaugeCuts.push(acrCutReal);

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

  // --- Piece 3: 3 Tapered Snap-Fit Tab Coupons with varied thickness (flat XY) ---
  const tabLen = Math.max(7.0, Math.min(18, params.snapTabLengthMm));
  const tabWidth = Math.max(5.0, Math.min(12, params.snapTabWidthMm));
  const baseTabThick = Math.max(0.85, Math.min(2.4, params.snapTabThicknessMm));
  const taper = Math.max(1.0, Math.min(1.8, params.snapRootTaperRatio));
  const retentionH = Math.max(0.35, Math.min(2.0, params.snapRetentionHeightMm));

  const tabVariants: CalibrationTabVariantSpec[] = CALIBRATION_TAB_THICK_DELTAS.map((delta, idx) => {
    const t = Math.max(0.7, Number((baseTabThick + delta).toFixed(2)));
    const hint = idx === 0 ? 'Suave / mayor flexión' : idx === 1 ? 'Nominal del perfil' : 'Firme / mayor retención';
    return {
      index: idx + 1,
      label: `Pestaña ${idx + 1} (${t.toFixed(2)} mm)`,
      thicknessMm: t,
      rootThicknessMm: Number((t * taper).toFixed(2)),
      deltaMm: delta,
      fitHint: hint,
    };
  });

  const tabCoupons: Manifold[] = tabVariants.map((variant, idx) => {
    const tabSpec = buildTaperedSnapTabProfile({
      zRoot: 0,
      tabLen,
      tipThick: variant.thicknessMm,
      taperRatio: taper,
      filletH: params.snapRootFilletMm,
      hookH: retentionH,
      entryAngleDeg: params.snapEntryAngleDeg,
      releaseAngleDeg: params.snapReleaseAngleDeg,
    });
    const flatTabPoly: Array<[number, number]> = tabSpec.profile.map(([r, z]) => [z, r]);
    const cs = new wasm.CrossSection([flatTabPoly]);
    const tabBeam = cs.extrude(tabWidth);
    cs.delete();

    let handle = wasm.Manifold.cube([12, 10, tabWidth], false).translate([-12, -5, 0]);
    const notchCuts: Manifold[] = [];
    for (let n = 0; n < variant.index; n++) {
      notchCuts.push(
        wasm.Manifold.cube([1.1, 2.0, tabWidth + 2], false).translate([
          -10 + n * 2.3,
          3.4,
          -1,
        ])
      );
    }
    handle = subtractSafe(wasm, handle, notchCuts);

    return unionSafe(wasm, [handle, tabBeam]).translate([36, 39 + idx * 14, 0]);
  });

  // --- Piece 4: Pocket + Wall Housing Coupon matching the tabs (flat at Z = 0) ---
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
  const pocketBase = wasm.Manifold.cube([18, wallT + 6, 2.0], false);
  const housingWall = subtractSafe(wasm, housingBlock, [housingCavity, pocketCut, pryNotch]);
  const housingCoupon = unionSafe(wasm, [housingWall, pocketBase]).translate([62, 34, 0]);

  const kit = unionSafe(wasm, [gauge, plug, ...tabCoupons, housingCoupon]);
  const mesh = extractMeshData(kit);
  kit.delete();

  const mat = MATERIAL_ENGINEERING_PROFILES[params.printMaterial];
  const printerSpec = PRINTER_HARDWARE_SPECS[params.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
  const printerTolProfile = PRINTER_PROFILES[params.printerProfile];
  const comboLabel = `${printerSpec.name} + ${params.printMaterial === 'PLA_PLUS' ? 'PLA Plus' : params.printMaterial}`;

  const docLines = [
    'CORPOREO 3D — KIT DE PROBETAS DE CALIBRACIÓN POR COMBINACIÓN FDM',
    '================================================================',
    `Combinación: ${comboLabel}`,
    `Impresora: ${printerSpec.name} (${printerSpec.bedWidthMm}×${printerSpec.bedDepthMm}×${printerSpec.maxPrintHeightMm} mm · ${printerSpec.kinematics})`,
    `Perfil tolerancia base: ${printerTolProfile.label}`,
    `Material: ${params.printMaterial} (${mat.label}) · Marca: ${params.filamentBrand}`,
    `Boquilla: Ø${params.nozzleDiameterMm.toFixed(2)} mm · Ancho línea: ${params.extrusionWidthMm.toFixed(2)} mm · Capa: ${params.layerHeightMm.toFixed(2)} mm`,
    `Perímetros: ${params.perimetersCount} · Relleno: ${params.infillPercent}% · Temp.: ${params.nozzleTempC}°C / cama ${params.bedTempC}°C · Vent.: ${params.coolingFanPercent}%`,
    `Compensación X/Y/Z activa: X ${params.dimCompXMm.toFixed(2)} / Y ${params.dimCompYMm.toFixed(2)} / Z ${params.dimCompZMm.toFixed(2)} mm`,
    '',
    'CONTENIDO DE PROBETAS_CALIBRACION.stl (todo plano en Z=0, sin soportes)',
    '----------------------------------------------------------------------',
    '1. Peine de 4 ranuras calibradas (identificadas por 1 a 4 muescas en el frente):',
    ...slots.map(
      (s) =>
        `   - ${s.notches} muesca(s): Holgura ${s.clearanceMm.toFixed(2)} mm (Δ ${s.deltaMm >= 0 ? '+' : ''}${s.deltaMm.toFixed(2)} mm) · Ancho ranura ${s.slotWidthMm.toFixed(2)} mm`
    ),
    `2. Ranura extrema derecha (1 muesca centrada): Prueba de espesor de acrílico (${params.acrylicThicknessMm.toFixed(2)} mm, ranura ${acrSlotW.toFixed(2)} mm).`,
    `3. Lengüeta patrón: Espesor ${testTongueThick.toFixed(2)} mm (distinguir ajuste a presión vs deslizante).`,
    '4. Tres (3) pestañas Snap-Fit ahusadas planas en XY (1 a 3 muescas en el mango):',
    ...tabVariants.map(
      (v) =>
        `   - ${v.index} muesca(s): Punta ${v.thicknessMm.toFixed(2)} mm · Raíz ${v.rootThicknessMm.toFixed(2)} mm (${v.fitHint})`
    ),
    `5. Bloque de alojamiento con muesca de liberación trasera (profundidad cavidad ${pocketD.toFixed(2)} mm).`,
    '',
    'PROTOCOLO DE ENSAYO FÍSICO (7 PASOS)',
    '------------------------------------',
    ...PHYSICAL_TEST_PROTOCOL.map((s) => `  ${s}`),
    '',
    'AVISO IMPORTANTE',
    '----------------',
    'Las tolerancias iniciales del software son estimaciones teóricas conservadoras.',
    'Las pruebas físicas con esta probeta validan la holgura real de tu impresora,',
    'marca/lote de filamento, boquilla y compensación dimensional X/Y/Z.',
  ];

  return {
    mesh,
    exportMesh: mesh,
    slots,
    tabVariants,
    comboLabel,
    docText: docLines.join('\n'),
    nominalTabWidthMm: tabWidth,
    estimatedPrintNotes: `${comboLabel} · Volumen aprox. ${(mesh.volumeMm3 / 1000).toFixed(1)} cm³ · Plano Z=0 sin soportes.`,
  };
}
