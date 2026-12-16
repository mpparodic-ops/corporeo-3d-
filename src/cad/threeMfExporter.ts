import JSZip from 'jszip';
import type { CorporeoParams, GeneratedLetterResult, TransferableMeshData } from '../types/corporeo';
import { MATERIAL_SNAP_PROFILES } from '../types/defaults';
import { exportPolygonsToDxf } from './dxfExporter';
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
 * Exports Cuerpo and Base solids into a valid 3MF package (millimeters, manifold meshes).
 */
export async function exportTo3mf(
  parts: Array<{ name: string; mesh: TransferableMeshData }>
): Promise<Uint8Array> {
  const validParts = parts.filter((p) => p.mesh.isManifold && p.mesh.triangleCount > 0);
  if (validParts.length === 0) {
    throw new Error('No hay piezas válidas para exportar a 3MF.');
  }

  const objectsXml = validParts
    .map((p, idx) => meshTo3mfObjectXml(idx + 1, p.name, p.mesh))
    .join('\n');
  const buildItemsXml = validParts
    .map((_, idx) => `    <item objectid="${idx + 1}" />`)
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
  if (result.assemblySystem === 'snap-fit') {
    const matProfile = params ? MATERIAL_SNAP_PROFILES[params.printMaterial] : null;
    const lines: string[] = [
      `CORPOREO 3D — DOCUMENTACIÓN TÉCNICA SISTEMA 100% ENCASTRABLE (SNAP-FIT)`,
      `========================================================================`,
      `Pieza: ${result.letterName}`,
      `Sistema seleccionado: OPCIÓN B — SISTEMA 100% ENCASTRABLE SIN TORNILLERÍA`,
      `Dimensiones 2D: ${result.bbox2D.width.toFixed(2)} mm × ${result.bbox2D.height.toFixed(2)} mm`,
      `Profundidad libre interior: ${result.cavityDepthMm.toFixed(2)} mm`,
      ``,
      `1. MATERIAL RECOMENDADO Y PARÁMETROS DE IMPRESIÓN FDM`,
      `-----------------------------------------------------`,
      `Material configurado: ${params?.printMaterial ?? 'PETG'}${matProfile ? ` — ${matProfile.label}` : ''}`,
      `Material recomendado para Snap-Fit: PETG (interior/exterior) o ASA (exterior UV). Evitar PLA por fluencia/fatiga.`,
      ...(params
        ? [
            `Boquilla: Ø${params.nozzleDiameterMm.toFixed(2)} mm · Altura de capa: ${params.layerHeightMm.toFixed(2)} mm · Perímetros: ${params.perimetersCount}`,
            `Espesor de pared: ${params.wallThicknessMm.toFixed(2)} mm · Espesor base: ${params.baseThicknessMm.toFixed(2)} mm`,
          ]
        : []),
      ``,
      `2. ENCASTRE PERIMETRAL BASE ↔ CUERPO (SNAP-FIT, 0 TORNILLOS)`,
      `------------------------------------------------------------`,
      `Tornillos / tuercas / insertos: NINGUNO (0 unidades)`,
      `Pestañas generadas: ${result.snapTabs.length}`,
      ...(params
        ? [
            `Dimensiones de pestaña: Largo ${params.snapTabLengthMm.toFixed(2)} mm × Ancho ${params.snapTabWidthMm.toFixed(2)} mm × Espesor ${params.snapTabThicknessMm.toFixed(2)} mm`,
            `Altura de retención: ${params.snapRetentionHeightMm.toFixed(2)} mm · Profundidad de alojamiento: ${params.snapPocketDepthMm.toFixed(2)} mm`,
            `Ángulos: Entrada ${params.snapEntryAngleDeg}° / Liberación ${params.snapReleaseAngleDeg}°`,
            `Holgura de encastre configurada: ${params.snapClearanceMm.toFixed(2)} mm · Dist. mín. a esquinas: ${params.snapCornerDistanceMm.toFixed(1)} mm`,
          ]
        : []),
      ...result.snapTabs.map(
        (t) =>
          `  - ${t.id}: X=${t.position[0].toFixed(2)} mm, Y=${t.position[1].toFixed(2)} mm, Z_traba=${t.position[2].toFixed(2)} mm | ε=${t.strainPercent.toFixed(2)}% | ${t.statusNote}`
      ),
      ``,
      `3. RETENCIÓN MECÁNICA DE ACRÍLICO FRONTAL (SIN TORNILLOS NI ADHESIVOS)`,
      `----------------------------------------------------------------------`,
      `Retenedores elásticos integrados en el cuerpo: ${result.acrylicRetainers.length}`,
      ...(params
        ? [
            `Acrílico: Espesor ${params.acrylicThicknessMm.toFixed(2)} mm · Apoyo frontal ${params.acrylicStepWidthMm.toFixed(2)} mm · Holgura lateral ${params.acrylicLateralClearanceMm.toFixed(2)} mm`,
            `Retenedor: Ancho ${params.acrylicRetainerWidthMm.toFixed(2)} mm × Largo ${params.acrylicRetainerLengthMm.toFixed(2)} mm × Espesor ${params.acrylicRetainerThicknessMm.toFixed(2)} mm`,
            `Retención: ${params.acrylicRetainerHeightMm.toFixed(2)} mm · Ranura de liberación trasera: ${params.acrylicReleaseDepthMm.toFixed(2)} mm`,
          ]
        : []),
      ...result.acrylicRetainers.map(
        (r) =>
          `  - ${r.id}: X=${r.position[0].toFixed(2)} mm, Y=${r.position[1].toFixed(2)} mm, Z_gancho=${r.zHookMm.toFixed(2)} mm | ε=${r.strainPercent.toFixed(2)}%`
      ),
      ``,
      `4. ORDEN DE MONTAJE`,
      `-------------------`,
      `  1. Introducir el acrílico frontal desde la parte posterior del cuerpo (el acrílico NO se flexiona).`,
      `  2. Presionarlo suavemente hacia adelante hasta que apoye contra el labio frontal.`,
      `  3. Comprobar visualmente que los ${result.acrylicRetainers.length} retenedores elásticos del cuerpo hayan encastrado detrás del acrílico.`,
      `  4. Instalar los ${result.leds.length} módulos LED en la base posterior y pasar el cable por la salida trasera.`,
      `  5. Alinear la base posterior e insertarla hasta que las ${result.snapTabs.length} pestañas perimetrales encastren en sus alojamientos.`,
      ``,
      `5. ORDEN DE DESMONTAJE (MANTENIMIENTO)`,
      `--------------------------------------`,
      `  1. Liberar gradualmente las pestañas perimetrales de la base presionando/palanqueando suavemente desde el borde trasero.`,
      `  2. Retirar la base posterior y acceder a los módulos LED para su revisión o reemplazo.`,
      `  3. Si se requiere extraer el acrílico: presionar hacia afuera los retenedores elásticos desde las ranuras de liberación traseras.`,
      `  4. Deslizar el acrílico hacia atrás sin flexionarlo.`,
      ``,
      `6. ILUMINACIÓN LED`,
      `------------------`,
      `Cantidad de módulos LED: ${result.leds.length}`,
      `Tensión nominal: ${ledVoltageV.toFixed(1)} V · Potencia unitaria: ${ledPowerW.toFixed(2)} W`,
      `Consumo total estimado: ${result.ledTotalPowerW.toFixed(2)} W (${result.ledTotalCurrentA.toFixed(2)} A)`,
      `Salida de cable: ${result.cableExitPoint ? `X=${result.cableExitPoint[0].toFixed(2)} mm, Y=${result.cableExitPoint[1].toFixed(2)} mm` : 'No definida'}`,
      ``,
      `7. VALIDACIÓN Y ADVERTENCIAS DE FABRICACIÓN`,
      `-------------------------------------------`,
      ...result.validationIssues.map(
        (iss) => `[${iss.severity.toUpperCase()}] ${iss.title}: ${iss.detail}`
      ),
    ];
    return lines.join('\n');
  }

  const lines: string[] = [
    `CORPOREO 3D — HOJA DE FABRICACIÓN Y TORNILLERÍA`,
    `================================================`,
    `Sistema seleccionado: OPCIÓN A — SISTEMA MIXTO CON TORNILLOS`,
    `Pieza: ${result.letterName}`,
    `Dimensiones 2D: ${result.bbox2D.width.toFixed(2)} mm × ${result.bbox2D.height.toFixed(2)} mm`,
    `Profundidad libre interior: ${result.cavityDepthMm.toFixed(2)} mm`,
    ``,
    `1. TORNILLERÍA Y FIJACIONES`,
    `---------------------------`,
    `Cantidad de tornillos: ${result.screws.length}`,
    `Norma / Diámetro: ${screwStandard} (Ø${screwDiameterMm.toFixed(2)} mm)`,
    `Sistema de alojamiento: ${useHeatSetInserts ? `Inserto térmico Ø${insertDiameterMm.toFixed(2)} mm × ${insertDepthMm.toFixed(1)} mm` : `Rosca directa Ø${(screwDiameterMm * 0.85).toFixed(2)} mm`}`,
    ...result.screws.map(
      (s) =>
        `  - ${s.id}: X=${s.position[0].toFixed(2)} mm, Y=${s.position[1].toFixed(2)} mm, Z=${s.position[2].toFixed(2)} mm`
    ),
    ``,
    `2. ILUMINACIÓN LED`,
    `------------------`,
    `Cantidad de módulos LED: ${result.leds.length}`,
    `Tensión nominal: ${ledVoltageV.toFixed(1)} V`,
    `Potencia unitaria: ${ledPowerW.toFixed(2)} W`,
    `Consumo total estimado: ${result.ledTotalPowerW.toFixed(2)} W (${result.ledTotalCurrentA.toFixed(2)} A)`,
    `Salida de cable: ${result.cableExitPoint ? `X=${result.cableExitPoint[0].toFixed(2)} mm, Y=${result.cableExitPoint[1].toFixed(2)} mm` : 'No definida'}`,
    ``,
    `3. VALIDACIÓN`,
    `-------------`,
    ...result.validationIssues.map((iss) => `[${iss.severity.toUpperCase()}] ${iss.title}: ${iss.detail}`),
  ];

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

export function getExportFileNames(prefix: string, assemblySystem: GeneratedLetterResult['assemblySystem']) {
  if (assemblySystem === 'snap-fit') {
    return {
      bodyStl: `${prefix}_CUERPO_SNAPFIT.stl`,
      baseStl: `${prefix}_BASE_SNAPFIT.stl`,
      acrylicDxf: `${prefix}_ACRILICO.dxf`,
      threeMf: `${prefix}_ENSAMBLAJE_SNAPFIT.3mf`,
      docTxt: `${prefix}_MANUAL_SNAPFIT.txt`,
      zip: `${prefix}_FABRICACION_SNAPFIT.zip`,
      bodyObjName: `${prefix}_CUERPO_SNAPFIT`,
      baseObjName: `${prefix}_BASE_SNAPFIT`,
    };
  }
  return {
    bodyStl: `${prefix}_CUERPO.stl`,
    baseStl: `${prefix}_BASE.stl`,
    acrylicDxf: `${prefix}_ACRILICO.dxf`,
    threeMf: `${prefix}_ENSAMBLAJE.3mf`,
    docTxt: `${prefix}_TORNILLERIA.txt`,
    zip: `${prefix}_FABRICACION.zip`,
    bodyObjName: `${prefix}_CUERPO`,
    baseObjName: `${prefix}_BASE`,
  };
}

/**
 * Bundles STL, DXF, 3MF, and technical documentation into a single downloadable ZIP archive.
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
  const names = getExportFileNames(prefix, result.assemblySystem);
  const zip = new JSZip();

  const bodyForStl = result.bodyExportMesh ?? result.bodyMesh;
  zip.file(names.bodyStl, exportBinaryStl(bodyForStl, names.bodyObjName));
  const baseForStl = result.baseExportMesh ?? result.baseMesh;
  zip.file(names.baseStl, exportBinaryStl(baseForStl, names.baseObjName));

  if (result.acrylicPolygons.length > 0) {
    zip.file(names.acrylicDxf, exportPolygonsToDxf(result.acrylicPolygons));
  }

  const threeMf = await exportTo3mf([
    { name: names.bodyObjName, mesh: bodyForStl },
    { name: names.baseObjName, mesh: baseForStl },
  ]);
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
