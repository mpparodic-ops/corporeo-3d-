import JSZip from 'jszip';
import type {
  CorporeoParams,
  GeneratedLetterResult,
  PlateLayoutReport,
  TransferableMeshData,
} from '../types/corporeo';
import {
  MATERIAL_ENGINEERING_PROFILES,
  PRINTER_HARDWARE_SPECS,
  assessOrientationRisk,
} from './materialProfiles';
import { exportPolygonsToDxf } from './dxfExporter';
import { generateFabricationReportPdf } from './pdfReportGenerator';
import { computePlateLayout } from './plateLayout';
import { exportBinaryStl } from './stlExporter';

function meshTo3mfObjectXml(id: number, name: string, mesh: TransferableMeshData): string {
  const verts: string[] = [];
  for (let i = 0; i < mesh.vertexCount; i++) {
    const o = i * 3;
    verts.push(
      `        <vertex x="${mesh.positions[o].toFixed(5)}" y="${mesh.positions[o + 1].toFixed(5)}" z="${mesh.positions[o + 2].toFixed(5)}" />`
    );
  }
  const tris: string[] = [];
  for (let t = 0; t < mesh.triangleCount; t++) {
    const o = t * 3;
    tris.push(
      `        <triangle v1="${mesh.indices[o]}" v2="${mesh.indices[o + 1]}" v3="${mesh.indices[o + 2]}" />`
    );
  }

  return [
    `    <object id="${id}" name="${name}" type="model">`,
    `      <mesh>`,
    `        <vertices>`,
    ...verts,
    `        </vertices>`,
    `        <triangles>`,
    ...tris,
    `        </triangles>`,
    `      </mesh>`,
    `    </object>`,
  ].join('\n');
}

/**
 * Exports manifold solids into a valid 3MF Core Spec (2015/02) package in millimeters.
 * Optional per-item translation (tx, ty, tz) places each object flat and non-overlapping
 * on the selected printer's build plate for Bambu Studio and OrcaSlicer.
 * NOTE: Contains geometry, mm units, object names, and build-plate transforms ONLY —
 * does NOT embed proprietary slicer print profiles.
 */
export async function exportTo3mf(
  parts: Array<{
    name: string;
    mesh: TransferableMeshData;
    translate?: [number, number, number];
  }>
): Promise<Uint8Array> {
  const validParts = parts.filter((p) => p.mesh.isManifold && p.mesh.triangleCount > 0);
  if (validParts.length === 0) {
    throw new Error('No hay piezas válidas para exportar a 3MF.');
  }

  const objectsXml = validParts
    .map((p, idx) => meshTo3mfObjectXml(idx + 1, p.name, p.mesh))
    .join('\n');
  const buildItemsXml = validParts
    .map((p, idx) => {
      if (p.translate) {
        const [tx, ty, tz] = p.translate;
        return `    <item objectid="${idx + 1}" transform="1 0 0 0 1 0 0 0 1 ${tx.toFixed(5)} ${ty.toFixed(5)} ${tz.toFixed(5)}" />`;
      }
      return `    <item objectid="${idx + 1}" />`;
    })
    .join('\n');

  const modelXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<model unit="millimeter" xml:lang="es-AR" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02">',
    '  <resources>',
    objectsXml,
    '  </resources>',
    '  <build>',
    buildItemsXml,
    '  </build>',
    '</model>',
  ].join('\n');

  const contentTypesXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
    '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml" />',
    '  <Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml" />',
    '</Types>',
  ].join('\n');

  const relsXml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
    '  <Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2015/02/3dmodel" />',
    '</Relationships>',
  ].join('\n');

  const zip = new JSZip();
  zip.file('[Content_Types].xml', contentTypesXml);
  zip.file('_rels/.rels', relsXml);
  zip.file('3D/3dmodel.model', modelXml);

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

export function buildHardwareReportText(
  result: GeneratedLetterResult,
  screwStandard: string,
  screwDiameterMm: number,
  insertDiameterMm: number,
  insertDepthMm: number,
  useHeatSetInserts: boolean,
  ledVoltageV: number,
  ledPowerW: number,
  params?: CorporeoParams
): string {
  const matProfile = params ? MATERIAL_ENGINEERING_PROFILES[params.printMaterial] : null;
  const sysLabel =
    result.assemblySystem === 'snap-fit'
      ? 'OPCIÓN B — SISTEMA 100% ENCASTRABLE SIN TORNILLERÍA'
      : result.assemblySystem === 'hybrid'
        ? 'OPCIÓN C — SISTEMA HÍBRIDO (GUIADO + SNAP-FIT + TORNILLOS DE SEGURIDAD)'
        : 'OPCIÓN A — SISTEMA MIXTO CON TORNILLOS';

  const mech = result.mechanicalReport;
  const va = result.virtualAssembly;
  const isSnapLike = result.assemblySystem === 'snap-fit' || result.assemblySystem === 'hybrid';
  const isScrewedLike = result.assemblySystem === 'mixed-screws' || result.assemblySystem === 'hybrid';

  const lines: string[] = [
    `CORPOREO 3D — DOCUMENTACIÓN TÉCNICA DE FABRICACIÓN Y ENSAMBLAJE`,
    `================================================================`,
    `Pieza: ${result.letterName}`,
    `Sistema constructivo: ${sysLabel}`,
    `Modo de retención de acrílico: ${result.acrylicRetentionMode}`,
    `Protección ambiental configurada: ${params?.environmentMode ?? 'interior'} (NO certificado IP65)`,
    `Dimensiones 2D: ${result.bbox2D.width.toFixed(2)} mm × ${result.bbox2D.height.toFixed(2)} mm`,
    `Profundidad libre interior: ${result.cavityDepthMm.toFixed(2)} mm`,
    ``,
    `1. MATERIAL, PARÁMETROS FDM Y TOLERANCIAS`,
    `-----------------------------------------`,
    `Material: ${params?.printMaterial ?? 'PETG'}${matProfile ? ` — ${matProfile.label}` : ''}`,
    ...(matProfile
      ? [
          `Fuente de propiedades: ${matProfile.source}`,
          `Condiciones de referencia: ${matProfile.testConditions}`,
          `Nivel de incertidumbre estimado: ${matProfile.uncertaintyLevel.toUpperCase()}`,
          `Orientación recomendada: ${matProfile.recommendedOrientation}`,
        ]
      : []),
    ...(params
      ? [
          `Perfil de impresora: ${params.printerProfile} · Tolerancia base: ±${params.printerToleranceMm.toFixed(2)} mm · Contracción: ${params.shrinkageCompMm.toFixed(2)} mm`,
          `Boquilla: Ø${params.nozzleDiameterMm.toFixed(2)} mm · Extrusión: ${params.extrusionWidthMm.toFixed(2)} mm · Capa: ${params.layerHeightMm.toFixed(2)} mm · Perímetros: ${params.perimetersCount} · Relleno: ${params.infillPercent}%`,
          `Espesor de pared: ${params.wallThicknessMm.toFixed(2)} mm · Espesor de base: ${params.baseThicknessMm.toFixed(2)} mm`,
          `Temperatura de servicio: ${params.serviceTempC}°C · Ciclos estimados: ${params.expectedCycles} · FS objetivo: ${params.safetyFactorTarget.toFixed(2)}`,
        ]
      : []),
    ``,
  ];

  if (isSnapLike) {
    lines.push(
      `2. UNIÓN BASE ↔ CUERPO (GUIADO ESCALONADO + SNAP-FIT AHUSADO)`,
      `-------------------------------------------------------------`,
      ...(result.assemblySystem === 'snap-fit'
        ? [`Tornillos / tuercas / insertos: NINGUNO (0 unidades)`]
        : []),
      `Guiado perimetral (machihembrado): ${params?.guideEnabled ? `Sí (prof. ${params.guideDepthMm.toFixed(2)} mm, chaflán ${params.guideChamferMm.toFixed(2)} mm, holgura lat. ${params.guideLateralClearanceMm.toFixed(2)} mm, ranura de alivio ${params.guideReliefGrooveMm.toFixed(2)} mm)` : 'Desactivado'}`,
      `Pestañas Snap-Fit generadas: ${result.snapTabs.length} / ${params?.snapTabCount ?? result.snapTabs.length}`,
      ...(params
        ? [
            `Geometría pestaña: Largo ${params.snapTabLengthMm.toFixed(2)} mm × Ancho ${params.snapTabWidthMm.toFixed(2)} mm · Punta ${params.snapTabThicknessMm.toFixed(2)} mm · Relación raíz ${params.snapRootTaperRatio.toFixed(2)}× · Filete raíz ${params.snapRootFilletMm.toFixed(2)} mm`,
            `Retención: ${params.snapRetentionHeightMm.toFixed(2)} mm · Alojamiento: ${params.snapPocketDepthMm.toFixed(2)} mm · Ángulos: ${params.snapEntryAngleDeg}° / ${params.snapReleaseAngleDeg}°`,
            `Holgura encastre: ${params.snapClearanceMm.toFixed(2)} mm · Ventanas externas de liberación: ${params.allowExternalReleaseWindows ? 'HABILITADAS (perforación explícita)' : 'Desactivadas (solo muescas internas/traseras)'}`,
          ]
        : []),
      ...result.snapTabs.map(
        (t) =>
          `  - ${t.id}: (${t.position[0].toFixed(1)}, ${t.position[1].toFixed(1)}, Z=${t.zCatchMm.toFixed(1)}) | ε_eff=${t.effectiveStrainPercent.toFixed(2)}% | FS=${t.safetyFactor.toFixed(2)} | Delaminación=${t.delaminationRisk} | ${t.statusNote}`
      ),
      ``,
      `Puntos de liberación / desmontaje (${result.releasePoints.length}):`,
      ...result.releasePoints.map(
        (rp) => `  - ${rp.id} [${rp.kind}]: (${rp.position[0].toFixed(1)}, ${rp.position[1].toFixed(1)}, Z=${rp.position[2].toFixed(1)}) — ${rp.description}`
      ),
      ``,
      `ORDEN DE MONTAJE`,
      `----------------`,
      `  1. Introducir el acrílico frontal desde la parte posterior del cuerpo sin flexionarlo.`,
      `  2. Asentar el retenedor (${result.retainerPartName ? `${result.retainerPartName}.stl impreso en XY` : 'retenedores elásticos integrados'}).`,
      `  3. Instalar los ${result.leds.length} módulos LED en la base y pasar el cable por la salida trasera.`,
      `  4. Alinear la base con el guiado escalonado y presionar hasta el encastre de las ${result.snapTabs.length} pestañas${result.assemblySystem === 'hybrid' ? ` y colocar los ${result.screws.length} tornillos de seguridad` : ''}.`,
      ``,
      `ORDEN DE DESMONTAJE (MANTENIMIENTO)`,
      `-----------------------------------`,
      `  1. ${result.assemblySystem === 'hybrid' ? 'Retirar los tornillos radiales de seguridad. ' : ''}Liberar las pestañas perimetrales desde las muescas traseras de liberación.`,
      `  2. Retirar la base posterior para mantenimiento/sustitución de LEDs.`,
      `  3. Liberar el retenedor de acrílico y deslizar el acrílico hacia atrás sin flexionarlo.`,
      ``
    );
  }

  if (isScrewedLike) {
    lines.push(
      `${isSnapLike ? '3' : '2'}. TORNILLERÍA Y FIJACIONES DE SEGURIDAD`,
      `-----------------------------------------`,
      `Cantidad de tornillos: ${result.screws.length}`,
      `Norma / Diámetro: ${screwStandard} (Ø${screwDiameterMm.toFixed(2)} mm)${params ? ` · Avellanado: ${params.screwCountersinkMm.toFixed(2)} mm` : ''}`,
      `Sistema de alojamiento: ${useHeatSetInserts ? `Inserto térmico Ø${insertDiameterMm.toFixed(2)} mm × ${insertDepthMm.toFixed(1)} mm` : `Rosca directa Ø${(screwDiameterMm * 0.85).toFixed(2)} mm`}`,
      ...result.screws.map(
        (s) =>
          `  - ${s.id}: X=${s.position[0].toFixed(2)} mm, Y=${s.position[1].toFixed(2)} mm, Z=${s.position[2].toFixed(2)} mm`
      ),
      ``
    );
  }

  lines.push(
    `UNIÓN ACRÍLICO FRONTAL ↔ CUERPO`,
    `-------------------------------`,
    `Modo: ${result.acrylicRetentionMode}`,
    `Pieza separada de retención: ${result.retainerPartName ? `${result.retainerPartName}.stl (impresa plana en XY, Z=0)` : 'No requerida'}`,
    `Retenedores / pestañas: ${result.acrylicRetainers.length}`,
    ...(params
      ? [
          `Acrílico: Espesor ${params.acrylicThicknessMm.toFixed(2)} mm · Escalón apoyo ${params.acrylicStepWidthMm.toFixed(2)} mm · Holgura lat. ${params.acrylicLateralClearanceMm.toFixed(2)} mm · Comp. kerf ${params.acrylicDimensionalCompMm.toFixed(2)} mm`,
        ]
      : []),
    ``,
    `SELLADO, DRENAJE Y PROTECCIÓN AMBIENTAL`,
    `---------------------------------------`,
    `Modo: ${params?.environmentMode ?? 'interior'} · Junta: ${params?.gasketType ?? 'none'}`,
    `Ranura junta base: ${params && params.gasketType !== 'none' ? `${params.sealGasketGrooveMm.toFixed(2)} mm` : 'No aplica'}`,
    `Drenajes inferiores previstos: ${params?.environmentMode === 'exterior-rain' ? params.drainageSlotCount : 0} · Ventilación superior: ${params?.environmentMode === 'exterior-rain' ? params.ventilationSlotCount : 0}`,
    `IMPORTANTE: El diseño incorpora medidas constructivas pasivas pero NO garantiza ni declara certificación IP65/IP67.`,
    ``
  );

  if (mech) {
    lines.push(
      `EVALUACIÓN MECÁNICA ESTIMADA (NO EQUIVALE A ENSAYO FÍSICO)`,
      `----------------------------------------------------------`,
      `Deformación nominal base: ${mech.baseTabStrainNominalPct.toFixed(2)}% · Efectiva (c/ ahusado y Kt): ${mech.baseTabStrainEffectivePct.toFixed(2)}%`,
      `Factor de seguridad (base): ${mech.baseTabSafetyFactor.toFixed(2)} · Riesgo delaminación Z: ${mech.baseTabDelaminationRisk.toUpperCase()}`,
      `Concentración de tensiones Kt: ${mech.stressConcentrationKt.toFixed(2)} · Reducción por ahusado: ${mech.taperReductionFactor.toFixed(2)}`,
      `Factores de reducción: Temperatura=${mech.tempDeratingFactor.toFixed(2)} · Ciclos=${mech.cycleDeratingFactor.toFixed(2)} · Anisotropía Z=${mech.anisotropyFactor.toFixed(2)}`,
      `Retenedor acrílico: orientación=${mech.acrylicRetainerOrientation} · ε=${mech.acrylicRetainerStrainPct.toFixed(2)}% · FS=${mech.acrylicRetainerSafetyFactor.toFixed(2)}`,
      ...mech.warnings.map((w) => `  ! ${w}`),
      ``
    );
  }

  if (result.thicknessMeasurements.length > 0) {
    lines.push(
      `ESPESORES RESIDUALES MEDIDOS (POST-SUSTRACCIÓN)`,
      `-----------------------------------------------`,
      ...result.thicknessMeasurements.map(
        (m) =>
          `  - ${m.label}: ${m.measuredMm.toFixed(2)} mm (mín. req. ${m.requiredMinMm.toFixed(2)} mm) [${m.passed ? 'OK' : 'BAJO'}] — ${m.note}`
      ),
      ``
    );
  }

  lines.push(
    `ILUMINACIÓN LED`,
    `---------------`,
    `Cantidad de módulos LED: ${result.leds.length}`,
    `Tensión nominal: ${ledVoltageV.toFixed(1)} V · Potencia unitaria: ${ledPowerW.toFixed(2)} W`,
    `Consumo total estimado: ${result.ledTotalPowerW.toFixed(2)} W (${result.ledTotalCurrentA.toFixed(2)} A)`,
    `Salida de cable: ${result.cableExitPoint ? `X=${result.cableExitPoint[0].toFixed(2)} mm, Y=${result.cableExitPoint[1].toFixed(2)} mm` : 'No definida'}`,
    ``,
    `ESTADO DE VALIDACIÓN (3 NIVELES)`,
    `--------------------------------`,
    `1) Geométrica: ${va?.geometricStatus.toUpperCase() ?? result.overallStatus.toUpperCase()}`,
    `2) Mecánica Estimada: ${va?.mechanicalStatus.toUpperCase() ?? result.overallStatus.toUpperCase()}`,
    `3) Física Real: PENDIENTE DE ENSAYO FÍSICO (nunca simulado)`,
    ...result.validationIssues.map(
      (iss) => `[${iss.severity.toUpperCase()}${iss.category ? `/${iss.category.toUpperCase()}` : ''}] ${iss.title}: ${iss.detail}`
    ),
    ``,
    `PROTOCOLO DE ENSAYO FÍSICO RECOMENDADO`,
    `--------------------------------------`,
    ...(va?.physicalProtocol ?? [
      '1. Imprimir PROBETAS_CALIBRACION.stl con los mismos parámetros del lote final.',
      '2. Comprobar encastre y desmontaje real antes de imprimir la letra completa.',
    ]).map((s) => `  ${s}`)
  );

  return lines.join('\n');
}

export function sanitizeFilePrefix(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toUpperCase();
}

export function getExportFileNames(
  prefix: string,
  assemblySystem: GeneratedLetterResult['assemblySystem'],
  retainerPartName?: GeneratedLetterResult['retainerPartName']
) {
  const retSuffix = retainerPartName ?? 'RETENEDOR';
  if (assemblySystem === 'snap-fit') {
    return {
      bodyStl: `${prefix}_CUERPO_SNAPFIT.stl`,
      baseStl: `${prefix}_BASE_SNAPFIT.stl`,
      retainerStl: `${prefix}_${retSuffix}.stl`,
      retainerObjName: `${prefix}_${retSuffix}`,
      acrylicDxf: `${prefix}_ACRILICO.dxf`,
      threeMf: `${prefix}_ENSAMBLAJE_SNAPFIT.3mf`,
      docTxt: `${prefix}_MANUAL_SNAPFIT.txt`,
      zip: `${prefix}_FABRICACION_SNAPFIT.zip`,
      bodyObjName: `${prefix}_CUERPO_SNAPFIT`,
      baseObjName: `${prefix}_BASE_SNAPFIT`,
    };
  }
  if (assemblySystem === 'hybrid') {
    return {
      bodyStl: `${prefix}_CUERPO_HIBRIDO.stl`,
      baseStl: `${prefix}_BASE_HIBRIDO.stl`,
      retainerStl: `${prefix}_${retSuffix}.stl`,
      retainerObjName: `${prefix}_${retSuffix}`,
      acrylicDxf: `${prefix}_ACRILICO.dxf`,
      threeMf: `${prefix}_ENSAMBLAJE_HIBRIDO.3mf`,
      docTxt: `${prefix}_MANUAL_HIBRIDO.txt`,
      zip: `${prefix}_FABRICACION_HIBRIDO.zip`,
      bodyObjName: `${prefix}_CUERPO_HIBRIDO`,
      baseObjName: `${prefix}_BASE_HIBRIDO`,
    };
  }
  return {
    bodyStl: `${prefix}_CUERPO.stl`,
    baseStl: `${prefix}_BASE.stl`,
    retainerStl: `${prefix}_${retSuffix}.stl`,
    retainerObjName: `${prefix}_${retSuffix}`,
    acrylicDxf: `${prefix}_ACRILICO.dxf`,
    threeMf: `${prefix}_ENSAMBLAJE.3mf`,
    docTxt: `${prefix}_TORNILLERIA.txt`,
    zip: `${prefix}_FABRICACION.zip`,
    bodyObjName: `${prefix}_CUERPO`,
    baseObjName: `${prefix}_BASE`,
  };
}

/**
 * Bundles STL (body, base, optional standalone retainer/auxiliary clips), DXF, 3MF, and technical report.
 */
export async function exportLetterPackageZip(
  result: GeneratedLetterResult,
  meta: {
    screwStandard: string;
    screwDiameterMm: number;
    insertDiameterMm: number;
    insertDepthMm: number;
    useHeatSetInserts: boolean;
    ledVoltageV: number;
    ledPowerW: number;
    params?: CorporeoParams;
  }
): Promise<Uint8Array> {
  if (!result.canExportStl || !result.bodyMesh || !result.baseMesh) {
    throw new Error('La pieza tiene errores de validación críticos y no puede exportarse.');
  }

  const prefix = sanitizeFilePrefix(result.letterName || result.letterId);
  const names = getExportFileNames(prefix, result.assemblySystem, result.retainerPartName);
  const zip = new JSZip();

  const bodyForStl = result.bodyExportMesh ?? result.bodyMesh;
  zip.file(names.bodyStl, exportBinaryStl(bodyForStl, names.bodyObjName));
  const baseForStl = result.baseExportMesh ?? result.baseMesh;
  zip.file(names.baseStl, exportBinaryStl(baseForStl, names.baseObjName));

  const partsFor3mf: Array<{ name: string; mesh: TransferableMeshData }> = [
    { name: names.bodyObjName, mesh: bodyForStl },
    { name: names.baseObjName, mesh: baseForStl },
  ];

  const retForStl = result.retainerExportMesh ?? result.retainerMesh;
  if (retForStl && retForStl.isManifold && retForStl.triangleCount > 0 && result.retainerPartName) {
    zip.file(names.retainerStl, exportBinaryStl(retForStl, names.retainerObjName));
    partsFor3mf.push({ name: names.retainerObjName, mesh: retForStl });
  }

  if (result.acrylicPolygons.length > 0) {
    zip.file(names.acrylicDxf, exportPolygonsToDxf(result.acrylicPolygons));
  }

  const threeMf = await exportTo3mf(partsFor3mf);
  zip.file(names.threeMf, threeMf);

  zip.file(
    names.docTxt,
    buildHardwareReportText(
      result,
      meta.screwStandard,
      meta.screwDiameterMm,
      meta.insertDiameterMm,
      meta.insertDepthMm,
      meta.useHeatSetInserts,
      meta.ledVoltageV,
      meta.ledPowerW,
      meta.params
    )
  );

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

/**
 * Collects all printable export solids of a generated letter using consistent names.
 */
export function collectPrintableParts(
  result: GeneratedLetterResult,
  params: Pick<CorporeoParams, 'orientBaseFlatForExport'>
): Array<{ name: string; label: string; mesh: TransferableMeshData }> {
  const parts: Array<{ name: string; label: string; mesh: TransferableMeshData }> = [];
  const bodyMesh = params.orientBaseFlatForExport
    ? (result.bodyExportMesh ?? result.bodyMesh)
    : result.bodyMesh;
  const baseMesh = result.baseExportMesh ?? result.baseMesh;
  const retMesh = result.retainerExportMesh ?? result.retainerMesh;

  if (bodyMesh && bodyMesh.isManifold && bodyMesh.triangleCount > 0) {
    parts.push({ name: 'CUERPO', label: 'CUERPO', mesh: bodyMesh });
  }
  if (baseMesh && baseMesh.isManifold && baseMesh.triangleCount > 0) {
    parts.push({ name: 'BASE', label: 'BASE', mesh: baseMesh });
  }
  if (retMesh && retMesh.isManifold && retMesh.triangleCount > 0 && result.retainerPartName) {
    parts.push({
      name: result.retainerPartName,
      label: result.retainerPartName,
      mesh: retMesh,
    });
  }
  return parts;
}

/**
 * Generates a bed-arranged, mm-unit, multi-object 3MF file tailored to the selected
 * printer bed (Bambu Lab P1S 256×256 or Elegoo Neptune 4 Plus 320×320).
 */
export async function exportArranged3mfForSlicer(
  result: GeneratedLetterResult,
  params: CorporeoParams
): Promise<{ bytes: Uint8Array; layout: PlateLayoutReport; fileName: string }> {
  if (!result.canExportStl || !result.bodyMesh || !result.baseMesh) {
    throw new Error('La pieza tiene errores críticos de validación y no puede exportarse a 3MF.');
  }

  const parts = collectPrintableParts(result, params);
  const layout = computePlateLayout(parts, params);
  const byName = new Map(layout.items.map((it) => [it.name, it]));

  const bytes = await exportTo3mf(
    parts.map((p) => {
      const placed = byName.get(p.name);
      return {
        name: p.name,
        mesh: p.mesh,
        translate: placed ? [placed.translateX, placed.translateY, placed.translateZ] : undefined,
      };
    })
  );

  const prefix = sanitizeFilePrefix(result.letterName || result.letterId);
  return {
    bytes,
    layout,
    fileName: `CORPOREO_${prefix}_PROYECTO.3mf`,
  };
}

export function buildSlicerInstructionsText(
  slicerName: 'Bambu Studio' | 'OrcaSlicer',
  fileName: string,
  params: CorporeoParams,
  layout: PlateLayoutReport
): string {
  const printer = PRINTER_HARDWARE_SPECS[params.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
  return [
    `CORPOREO 3D — GUÍA DE APERTURA EN ${slicerName.toUpperCase()}`,
    `========================================================`,
    `Archivo generado: ${fileName}`,
    `Impresora objetivo: ${printer.name} (${layout.bedWidthMm}×${layout.bedDepthMm}×${layout.maxPrintHeightMm} mm)`,
    `Material: ${params.printMaterial === 'PLA_PLUS' ? 'PLA Plus' : params.printMaterial} (${params.filamentBrand})`,
    '',
    'QUÉ INCLUYE EL ARCHIVO 3MF',
    '--------------------------',
    '✓ Geometría manifold cerrada en milímetros (mm)',
    `✓ Piezas separadas con nombres claros: ${layout.items.map((i) => i.name).join(', ')}`,
    '✓ Posicionamiento automático plano en Z=0 sin colisiones sobre la cama virtual',
    '',
    'QUÉ NO INCLUYE (LIMITACIÓN HONESTA)',
    '-----------------------------------',
    '× El 3MF estándar (Core Spec) NO incrusta perfiles internos propietarios de laminación',
    '  (temperaturas, velocidades, relleno, soportes). Deben seleccionarse en tu laminador:',
    `  - Boquilla: Ø${params.nozzleDiameterMm.toFixed(2)} mm · Capa: ${params.layerHeightMm.toFixed(2)} mm · Perímetros: ${params.perimetersCount} · Relleno: ${params.infillPercent}%`,
    `  - Temperaturas: Boquilla ${params.nozzleTempC} °C / Cama ${params.bedTempC} °C`,
    `  - Velocidad: ${params.printSpeedMmS} mm/s · Aceleración: ${params.accelerationMmS2} mm/s² · Ventilación: ${params.coolingFanPercent}%`,
    `  - Retracción: ${params.retractionMm.toFixed(2)} mm · Perfil ref.: ${params.slicerProfileName}`,
    '',
    'CÓMO ABRIRLO DESDE EL NAVEGADOR',
    '-------------------------------',
    'Por seguridad, los navegadores web no pueden ejecutar programas locales arbitrarios',
    'ni leer rutas file:// directamente. Por eso CORPOREO 3D descarga el archivo compatible:',
    '',
    '• Windows:',
    `  1. Abrí ${slicerName} o hacé clic derecho en "${fileName}" → "Abrir con" → "${slicerName}".`,
    `  2. Para apertura con doble clic, activá la asociación de archivos .3mf en Windows.`,
    '  3. También podés arrastrar el archivo descargado directo sobre la placa de impresión.',
    '',
    '• macOS:',
    `  1. Abrí ${slicerName} y arrastrá "${fileName}" dentro de la ventana de Preparar.`,
    `  2. O en Finder: clic derecho → "Abrir con" → "${slicerName}".`,
    '  3. Nota: Si tenés Bambu Studio y OrcaSlicer instalados juntos, ambos disputan el esquema',
    '     URI "bambustudioopen://" en macOS/Windows; abrir el archivo .3mf evita ese conflicto.',
    '',
    '• Opcional (flujo automatizado local):',
    '  Un pequeño helper local (CLI / agente de escritorio) instalado por el usuario podría',
    `  recibir el .3mf y lanzarlo en ${slicerName}, fuera del sandbox del navegador.`,
  ].join('\n');
}

/**
 * Exports the complete organized project folder:
 *   CORPOREO_<NAME>/
 *     CUERPO.stl
 *     BASE.stl
 *     RETENEDOR.stl | COMPONENTES_AUXILIARES.stl (when applicable)
 *     ACRILICO.dxf
 *     PROYECTO.3mf (bed-arranged multi-object assembly in mm)
 *     INFORME_FABRICACION.pdf
 *     PERFIL_IMPRESORA.json
 *     PERFIL_MATERIAL.json
 *     PARAMETROS_MECANICOS.json
 *     README_LAMINADORES.txt
 */
export async function exportFullProjectPackageZip(
  result: GeneratedLetterResult,
  meta: {
    params: CorporeoParams;
  }
): Promise<{ bytes: Uint8Array; zipFileName: string; folderName: string; layout: PlateLayoutReport }> {
  if (!result.canExportStl || !result.bodyMesh || !result.baseMesh) {
    throw new Error('La pieza tiene errores críticos de validación y no puede exportarse.');
  }

  const { params } = meta;
  const prefix = sanitizeFilePrefix(result.letterName || result.letterId);
  const folderName = `CORPOREO_${prefix}`;
  const zip = new JSZip();
  const folder = zip.folder(folderName)!;

  const parts = collectPrintableParts(result, params);
  const layout = computePlateLayout(parts, params);
  const byName = new Map(layout.items.map((it) => [it.name, it]));

  for (const part of parts) {
    folder.file(`${part.name}.stl`, exportBinaryStl(part.mesh, part.name));
  }

  if (result.acrylicPolygons.length > 0) {
    folder.file('ACRILICO.dxf', exportPolygonsToDxf(result.acrylicPolygons));
  }

  const threeMfBytes = await exportTo3mf(
    parts.map((p) => {
      const placed = byName.get(p.name);
      return {
        name: p.name,
        mesh: p.mesh,
        translate: placed ? [placed.translateX, placed.translateY, placed.translateZ] : undefined,
      };
    })
  );
  folder.file('PROYECTO.3mf', threeMfBytes);

  const pdfBytes = generateFabricationReportPdf(result, params, layout);
  folder.file('INFORME_FABRICACION.pdf', pdfBytes);

  const printerSpec = PRINTER_HARDWARE_SPECS[params.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
  const matProfile = MATERIAL_ENGINEERING_PROFILES[params.printMaterial];
  const orientation = assessOrientationRisk(params);

  folder.file(
    'PERFIL_IMPRESORA.json',
    JSON.stringify(
      {
        hardware: printerSpec,
        activeSettings: {
          nozzleDiameterMm: params.nozzleDiameterMm,
          extrusionWidthMm: params.extrusionWidthMm,
          layerHeightMm: params.layerHeightMm,
          perimetersCount: params.perimetersCount,
          infillPercent: params.infillPercent,
          nozzleTempC: params.nozzleTempC,
          bedTempC: params.bedTempC,
          printSpeedMmS: params.printSpeedMmS,
          accelerationMmS2: params.accelerationMmS2,
          coolingFanPercent: params.coolingFanPercent,
          retractionMm: params.retractionMm,
          slicerProfileName: params.slicerProfileName,
        },
        plateLayout: layout,
        orientationAssessment: orientation,
      },
      null,
      2
    )
  );

  folder.file(
    'PERFIL_MATERIAL.json',
    JSON.stringify(
      {
        materialId: params.printMaterial,
        brand: params.filamentBrand,
        engineeringReference: matProfile,
        activeProfileId: params.activeProfileId,
        note: 'Los valores mecánicos son estimaciones teóricas conservadoras pendientes de calibración física con probetas.',
      },
      null,
      2
    )
  );

  folder.file(
    'PARAMETROS_MECANICOS.json',
    JSON.stringify(
      {
        assemblySystem: result.assemblySystem,
        acrylicRetentionMode: result.acrylicRetentionMode,
        environmentMode: params.environmentMode,
        gasketType: params.gasketType,
        tolerancesAndClearances: {
          printerToleranceMm: params.printerToleranceMm,
          snapClearanceMm: params.snapClearanceMm,
          guideLateralClearanceMm: params.guideLateralClearanceMm,
          guideAxialClearanceMm: params.guideAxialClearanceMm,
          acrylicLateralClearanceMm: params.acrylicLateralClearanceMm,
          slidingClearanceMm: params.slidingClearanceMm,
          shrinkageCompMm: params.shrinkageCompMm,
        },
        dimensionalCompensationXYZ: {
          xMm: params.dimCompXMm,
          yMm: params.dimCompYMm,
          zMm: params.dimCompZMm,
          note: 'Separada explícitamente de las holguras funcionales de encastre.',
        },
        mechanicalReport: result.mechanicalReport,
        thicknessMeasurements: result.thicknessMeasurements,
        snapTabsCount: result.snapTabs.length,
        acrylicRetainersCount: result.acrylicRetainers.length,
        screwsCount: result.screws.length,
        ledsCount: result.leds.length,
        ledTotalPowerW: result.ledTotalPowerW,
        validationSummary: {
          geometricStatus: result.virtualAssembly?.geometricStatus ?? result.overallStatus,
          mechanicalStatus: result.virtualAssembly?.mechanicalStatus ?? result.overallStatus,
          physicalStatus: 'pending-physical-test',
          warnings: result.validationIssues.filter((i) => i.severity !== 'green'),
        },
      },
      null,
      2
    )
  );

  folder.file(
    'README_LAMINADORES.txt',
    buildSlicerInstructionsText('Bambu Studio', 'PROYECTO.3mf', params, layout) +
      '\n\n---\n\n' +
      buildSlicerInstructionsText('OrcaSlicer', 'PROYECTO.3mf', params, layout)
  );

  const bytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return {
    bytes,
    zipFileName: `${folderName}.zip`,
    folderName,
    layout,
  };
}
