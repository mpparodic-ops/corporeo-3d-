import type { Vec2 } from '../types/corporeo';

/**
 * Exports 2D closed polygons (in real millimeters) as a standard ASCII DXF file ($INSUNITS = 4 = mm)
 * using closed LWPOLYLINE entities compatible with CorelDRAW, AutoCAD, and laser/CNC cutters.
 */
export function exportPolygonsToDxf(polygons: Vec2[][], layerName = 'ACRILICO_CORTE'): string {
  if (polygons.length === 0) {
    throw new Error('No hay contornos de acrílico válidos para exportar a DXF.');
  }

  let minX = Infinity,
    minY = Infinity,
    maxX = -Infinity,
    maxY = -Infinity;

  for (const poly of polygons) {
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  const lines: string[] = [
    '0',
    'SECTION',
    '2',
    'HEADER',
    '9',
    '$ACADVER',
    '1',
    'AC1015',
    '9',
    '$INSUNITS',
    '70',
    '4',
    '9',
    '$MEASUREMENT',
    '70',
    '1',
    '9',
    '$EXTMIN',
    '10',
    minX.toFixed(6),
    '20',
    minY.toFixed(6),
    '30',
    '0.0',
    '9',
    '$EXTMAX',
    '10',
    maxX.toFixed(6),
    '20',
    maxY.toFixed(6),
    '30',
    '0.0',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'TABLES',
    '0',
    'TABLE',
    '2',
    'LAYER',
    '70',
    '1',
    '0',
    'LAYER',
    '2',
    layerName,
    '70',
    '0',
    '62',
    '3',
    '6',
    'CONTINUOUS',
    '0',
    'ENDTAB',
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
  ];

  for (const poly of polygons) {
    if (poly.length < 3) continue;
    lines.push(
      '0',
      'LWPOLYLINE',
      '8',
      layerName,
      '90',
      String(poly.length),
      '70',
      '1' // 1 = Closed polyline
    );
    for (const [x, y] of poly) {
      lines.push('10', x.toFixed(6), '20', y.toFixed(6));
    }
  }

  lines.push('0', 'ENDSEC', '0', 'EOF', '');
  return lines.join('\n');
}
