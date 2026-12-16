function wrapDxf(entities: string[], insunits = 4): string {
  return [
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
    String(insunits),
    '0',
    'ENDSEC',
    '0',
    'SECTION',
    '2',
    'ENTITIES',
    ...entities,
    '0',
    'ENDSEC',
    '0',
    'EOF',
    '',
  ].join('\n');
}

function lwPolyline(pts: Array<[number, number, number?]>, closed = true): string[] {
  const out = ['0', 'LWPOLYLINE', '8', '0', '90', String(pts.length), '70', closed ? '1' : '0'];
  for (const [x, y, bulge] of pts) {
    out.push('10', x.toFixed(4), '20', y.toFixed(4));
    if (bulge !== undefined && Math.abs(bulge) > 1e-6) {
      out.push('42', bulge.toFixed(6));
    }
  }
  return out;
}

function lineEntity(x1: number, y1: number, x2: number, y2: number): string[] {
  return ['0', 'LINE', '8', '0', '10', x1.toFixed(4), '20', y1.toFixed(4), '11', x2.toFixed(4), '21', y2.toFixed(4)];
}

function ellipseEntity(cx: number, cy: number, mx: number, my: number, ratio: number): string[] {
  return [
    '0',
    'ELLIPSE',
    '8',
    '0',
    '10',
    cx.toFixed(4),
    '20',
    cy.toFixed(4),
    '11',
    mx.toFixed(4),
    '21',
    my.toFixed(4),
    '40',
    ratio.toFixed(6),
    '41',
    '0.0',
    '42',
    (Math.PI * 2).toFixed(6),
  ];
}

function shiftPts(pts: Array<[number, number, number?]>, dx: number, dy = 0): Array<[number, number, number?]> {
  return pts.map(([x, y, b]) => [x + dx, y + dy, b]);
}

// Letter A (84 x 100, 1 triangular counterform, thick bold sans-serif)
function letterAEntities(offsetX = 0): string[] {
  const outer = shiftPts(
    [
      [0, 0],
      [19, 0],
      [25.5, 22],
      [58.5, 22],
      [65, 0],
      [84, 0],
      [52, 100],
      [32, 100],
    ],
    offsetX
  );
  const hole = shiftPts(
    [
      [30.5, 38],
      [53.5, 38],
      [42, 79],
    ],
    offsetX
  );
  return [...lwPolyline(outer, true), ...lwPolyline(hole, true)];
}

// Letter B (76 x 100, 2 counterforms, curved arcs via LWPOLYLINE bulges)
function letterBEntities(offsetX = 0): string[] {
  const outer = shiftPts(
    [
      [0, 0],
      [48, 0, 0.72],
      [74, 28, 0.45],
      [58, 52, 0.45],
      [71, 74, 0.72],
      [45, 100],
      [0, 100],
    ],
    offsetX
  );
  const holeBottom = shiftPts(
    [
      [18, 16],
      [44, 16, 0.75],
      [44, 43],
      [18, 43],
    ],
    offsetX
  );
  const holeTop = shiftPts(
    [
      [18, 59],
      [42, 59, 0.75],
      [42, 84],
      [18, 84],
    ],
    offsetX
  );
  return [...lwPolyline(outer, true), ...lwPolyline(holeBottom, true), ...lwPolyline(holeTop, true)];
}

// Letter O (82 x 100, smooth ELLIPSE outer + ELLIPSE inner counterform)
function letterOEntities(offsetX = 0): string[] {
  return [
    ...ellipseEntity(offsetX + 41, 50, 41, 0, 50 / 41),
    ...ellipseEntity(offsetX + 41, 50, 22, 0, 32 / 22),
  ];
}

// Letter R (76 x 100, 1 counterform + curved bowl + diagonal leg)
function letterREntities(offsetX = 0): string[] {
  const outer = shiftPts(
    [
      [0, 0],
      [19, 0],
      [19, 41],
      [38, 41],
      [56, 0],
      [78, 0],
      [56, 44, 0.55],
      [74, 72, 0.65],
      [46, 100],
      [0, 100],
    ],
    offsetX
  );
  const hole = shiftPts(
    [
      [19, 57],
      [43, 57, 0.78],
      [43, 83],
      [19, 83],
    ],
    offsetX
  );
  return [...lwPolyline(outer, true), ...lwPolyline(hole, true)];
}

// Letter I (bold slab vs thin variant)
function letterIEntities(offsetX = 0, width = 22): string[] {
  const pts = shiftPts(
    [
      [0, 0],
      [width, 0],
      [width, 100],
      [0, 100],
    ],
    offsetX
  );
  return lwPolyline(pts, true);
}

// Letter S (bold 20mm stroke width with smooth bulge arcs)
function letterSEntities(offsetX = 0): string[] {
  const pts = shiftPts(
    [
      [4, 22],
      [20, 26, -0.35],
      [40, 20, -0.25],
      [54, 28, -0.25],
      [44, 38],
      [18, 46, 0.45],
      [6, 74, 0.55],
      [40, 100, 0.45],
      [72, 82],
      [56, 74, -0.3],
      [38, 82, -0.25],
      [26, 74, -0.25],
      [36, 62],
      [62, 54, 0.45],
      [74, 26, 0.55],
      [40, 0, 0.45],
    ],
    offsetX
  );
  return lwPolyline(pts, true);
}

// Letter L built from individual LINE segments (tests endpoint stitching like CorelDRAW R12!)
function letterLStitchedEntities(offsetX = 0): string[] {
  const pts: Array<[number, number]> = [
    [offsetX + 0, 0],
    [offsetX + 64, 0],
    [offsetX + 64, 18],
    [offsetX + 20, 18],
    [offsetX + 20, 100],
    [offsetX + 0, 100],
  ];
  const out: string[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    out.push(...lineEntity(a[0], a[1], b[0], b[1]));
  }
  return out;
}

export interface SampleDxfItem {
  id: string;
  label: string;
  fileName: string;
  description: string;
  dxfText: string;
}

export const SAMPLE_DXFS: SampleDxfItem[] = [
  {
    id: 'sample-a',
    label: 'Letra A',
    fileName: 'LETRA_A.dxf',
    description: 'Contorno exterior + 1 contraforma triangular',
    dxfText: wrapDxf(letterAEntities(0)),
  },
  {
    id: 'sample-b',
    label: 'Letra B',
    fileName: 'LETRA_B.dxf',
    description: 'Curvas con arcos + 2 contraformas interiores',
    dxfText: wrapDxf(letterBEntities(0)),
  },
  {
    id: 'sample-o',
    label: 'Letra O',
    fileName: 'LETRA_O.dxf',
    description: 'Elipses concéntricas + 1 contraforma oval',
    dxfText: wrapDxf(letterOEntities(0)),
  },
  {
    id: 'sample-r',
    label: 'Letra R',
    fileName: 'LETRA_R.dxf',
    description: 'Contorno mixto con pata abierta y contraforma',
    dxfText: wrapDxf(letterREntities(0)),
  },
  {
    id: 'sample-i',
    label: 'Letra I',
    fileName: 'LETRA_I.dxf',
    description: 'Trazo recto compacto (22×100 mm)',
    dxfText: wrapDxf(letterIEntities(0, 22)),
  },
  {
    id: 'sample-sol',
    label: 'Palabra SOL',
    fileName: 'PALABRA_SOL.dxf',
    description: 'Múltiples letras: S curva + O elipse + L en segmentos LINE',
    dxfText: wrapDxf([
      ...letterSEntities(0),
      ...letterOEntities(90),
      ...letterLStitchedEntities(192),
    ]),
  },
];

export const THIN_LETTER_I_DXF = wrapDxf(letterIEntities(0, 7));

export const OPEN_CONTOUR_DXF = wrapDxf([
  ...lineEntity(0, 0, 50, 0),
  ...lineEntity(50, 0, 50, 100),
  ...lineEntity(50, 100, 0, 100),
  // intentionally leaves left vertical segment missing (gap = 100 mm)
]);
