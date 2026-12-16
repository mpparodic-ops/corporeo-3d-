import JSZip from 'jszip';
import type { GeneratedLetterResult, TransferableMeshData } from '../types/corporeo';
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
  ledPowerW: number
): string {
  const lines: string[] = [
    `CORPOREO 3D — HOJA DE FABRICACIÓN Y TORNILLERÍA`,
    `================================================`,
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

/**
 * Bundles STL, DXF, 3MF, and hardware spec into a single downloadable ZIP archive.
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
  }
): Promise<Uint8Array> {
  if (!result.canExportStl || !result.bodyMesh || !result.baseMesh) {
    throw new Error('La pieza tiene errores de validación críticos y no puede exportarse.');
  }

  const prefix = sanitizeFilePrefix(result.letterName || result.letterId);
  const zip = new JSZip();

  const bodyForStl = result.bodyExportMesh ?? result.bodyMesh;
  zip.file(`${prefix}_CUERPO.stl`, exportBinaryStl(bodyForStl, `${prefix} CUERPO`));
  const baseForStl = result.baseExportMesh ?? result.baseMesh;
  zip.file(`${prefix}_BASE.stl`, exportBinaryStl(baseForStl, `${prefix} BASE`));

  if (result.acrylicPolygons.length > 0) {
    zip.file(`${prefix}_ACRILICO.dxf`, exportPolygonsToDxf(result.acrylicPolygons));
  }

  const threeMf = await exportTo3mf([
    { name: `${prefix}_CUERPO`, mesh: bodyForStl },
    { name: `${prefix}_BASE`, mesh: baseForStl },
  ]);
  zip.file(`${prefix}_ENSAMBLAJE.3mf`, threeMf);

  zip.file(
    `${prefix}_TORNILLERIA.txt`,
    buildHardwareReportText(
      result,
      meta.screwStandard,
      meta.screwDiameterMm,
      meta.insertDiameterMm,
      meta.insertDepthMm,
      meta.useHeatSetInserts,
      meta.ledVoltageV,
      meta.ledPowerW
    )
  );

  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
