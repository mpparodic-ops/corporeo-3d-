import { describe, expect, it } from 'vitest';
import { evaluateCommercialAnimationAt } from '../src/cad/commercialAnimationEngine';
import {
  applyHomography,
  buildHomographyGridLines,
  calibrateScaleFromRuler,
  computeHomography,
  decomposeHomographyToCameraPose,
  invert3x3,
  isQuadConvex,
} from '../src/cad/perspectiveCalibration';
import { computeSignComposition } from '../src/cad/signCompositionEngine';
import {
  getSignagePreset,
  SIGNAGE_CATEGORIES,
  SIGNAGE_PRESETS,
} from '../src/cad/signagePresetLibrary';
import {
  DEFAULT_COMMERCIAL_ANIMATION,
  DEFAULT_COMMERCIAL_COMPOSITION,
  SAMPLE_FACADES,
  type QuadPoints,
} from '../src/types/commercial';
import type { GeneratedLetterResult, TransferableMeshData } from '../src/types/corporeo';

function emptyMesh(): TransferableMeshData {
  return {
    positions: new Float32Array(0),
    normals: new Float32Array(0),
    indices: new Uint32Array(0),
    triangleCount: 0,
    vertexCount: 0,
    volumeMm3: 0,
    surfaceAreaMm2: 0,
    bbox: {
      min: [0, 0, 0],
      max: [0, 0, 0],
      size: [0, 0, 0],
    },
    isManifold: true,
    status: 'ok',
    degenerateTriangles: 0,
    invertedNormals: 0,
  };
}

function makeMockLetter(
  letterId: string,
  letterName: string,
  minX: number,
  minY: number,
  width: number,
  height: number,
  ledCount = 0
): GeneratedLetterResult {
  return {
    letterId,
    letterName,
    bodyMesh: emptyMesh(),
    baseMesh: emptyMesh(),
    acrylicMesh: emptyMesh(),
    retainerMesh: null,
    ledsMesh: null,
    leds: Array.from({ length: ledCount }, (_, i) => ({
      x: minX + width * 0.5,
      y: minY + height * 0.5,
      z: 5,
      angleDeg: 0,
      id: `${letterId}-led-${i}`,
    })),
    acrylicPolygons: [],
    outerPolygon: [],
    holes: [],
    bbox2D: {
      minX,
      minY,
      maxX: minX + width,
      maxY: minY + height,
      width,
      height,
    },
    stats: {
      widthMm: width,
      heightMm: height,
      depthMm: 60,
      volumeCm3: 100,
      areaCm2: 50,
      perimeterMm: (width + height) * 2,
      wallThicknessMm: 2.4,
      estimatedWeightG: 120,
      estimatedPrintTimeMin: 60,
      filamentMeters: 15,
      ledCount,
      estimatedWatts: ledCount * 1.2,
      estimatedCostArs: 1000,
    },
    warnings: [],
    snapPins: [],
    cableHoles: [],
    mountHoles: [],
    splitSegments: [],
    fitCheck: null,
  } as unknown as GeneratedLetterResult;
}

describe('perspectiveCalibration', () => {
  it('computes invertible 3x3 homography accurately for frontal and skewed quads', () => {
    const src: QuadPoints = [
      [-100, 50],
      [100, 50],
      [100, -50],
      [-100, -50],
    ];
    const dsts: QuadPoints[] = [
      [
        [0.2, 0.25],
        [0.8, 0.25],
        [0.8, 0.75],
        [0.2, 0.75],
      ],
      [
        [0.18, 0.28],
        [0.74, 0.1],
        [0.76, 0.42],
        [0.2, 0.51],
      ],
    ];

    for (const dst of dsts) {
      const H = computeHomography(src, dst);
      expect(H).not.toBeNull();
      const invH = invert3x3(H!);
      expect(invH).not.toBeNull();

      for (let i = 0; i < 4; i++) {
        const mapped = applyHomography(H!, src[i]);
        expect(Math.hypot(mapped[0] - dst[i][0], mapped[1] - dst[i][1])).toBeLessThan(1e-4);

        const back = applyHomography(invH!, mapped);
        expect(Math.hypot(back[0] - src[i][0], back[1] - src[i][1])).toBeLessThan(1e-4);
      }
    }
  });

  it('detects convex vs concave/self-intersecting quads', () => {
    const convex: QuadPoints = [
      [0.1, 0.2],
      [0.8, 0.1],
      [0.82, 0.5],
      [0.12, 0.55],
    ];
    const bowtie: QuadPoints = [
      [0.1, 0.2],
      [0.8, 0.5],
      [0.8, 0.2],
      [0.1, 0.5],
    ];
    const concave: QuadPoints = [
      [0.1, 0.1],
      [0.9, 0.1],
      [0.35, 0.35],
      [0.1, 0.9],
    ];
    expect(isQuadConvex(convex)).toBe(true);
    expect(isQuadConvex(bowtie)).toBe(false);
    expect(isQuadConvex(concave)).toBe(false);
  });

  it('decomposes frontal rectangle and sample facade quads into valid orthonormal camera poses', () => {
    const frontal: QuadPoints = [
      [0.25, 0.3],
      [0.75, 0.3],
      [0.75, 0.7],
      [0.25, 0.7],
    ];
    const poseFrontal = decomposeHomographyToCameraPose(frontal, 1280, 720, 2000, 900, 38);
    expect(poseFrontal.valid).toBe(true);
    expect(poseFrontal.position[2]).toBeGreaterThan(0);
    expect(poseFrontal.meanReprojErrPx).toBeLessThan(2);
    const qLen = Math.hypot(...poseFrontal.quaternion);
    expect(Math.abs(qLen - 1)).toBeLessThan(1e-4);

    for (const facade of SAMPLE_FACADES) {
      const pose = decomposeHomographyToCameraPose(
        facade.defaultQuad,
        facade.width,
        facade.height,
        facade.defaultWidthMm,
        facade.defaultHeightMm,
        facade.defaultFovDeg
      );
      expect(pose.valid).toBe(true);
      expect(pose.isConvex).toBe(true);
      expect(pose.position[2]).toBeGreaterThan(0);
      expect(Math.abs(Math.hypot(...pose.quaternion) - 1)).toBeLessThan(1e-4);
      expect(Number.isFinite(pose.meanReprojErrPx)).toBe(true);
    }
  });

  it('rejects non-convex quad in camera pose decomposition', () => {
    const bowtie: QuadPoints = [
      [0.2, 0.2],
      [0.8, 0.6],
      [0.8, 0.2],
      [0.2, 0.6],
    ];
    const pose = decomposeHomographyToCameraPose(bowtie, 1280, 720, 2000, 800, 38);
    expect(pose.valid).toBe(false);
    expect(pose.isConvex).toBe(false);
  });

  it('calibrates plane scale accurately from a known 2-point reference ruler', () => {
    const quad: QuadPoints = [
      [0.25, 0.25],
      [0.75, 0.25],
      [0.75, 0.75],
      [0.25, 0.75],
    ];
    // Horizontal span from 0.25 to 0.75 is 0.50 -> currently 2000 mm.
    // A ruler spanning half of that (0.25 to 0.50) declared as 1500 mm should scale the plane by 1.5x -> 3000 mm.
    const result = calibrateScaleFromRuler(
      {
        enabled: true,
        p1: [0.25, 0.5],
        p2: [0.5, 0.5],
        realLengthMm: 1500,
        label: 'Ancho puerta',
      },
      quad,
      1000,
      1000,
      2000,
      1000
    );
    expect(result).not.toBeNull();
    expect(Math.abs(result!.widthMm - 3000)).toBeLessThanOrEqual(2);
    expect(Math.abs(result!.heightMm - 1500)).toBeLessThanOrEqual(2);
    expect(Math.abs(result!.scaleFactor - 1.5)).toBeLessThan(1e-3);
  });

  it('builds perspective grid lines count matching cols and rows', () => {
    const quad: QuadPoints = [
      [0.2, 0.2],
      [0.8, 0.15],
      [0.82, 0.5],
      [0.2, 0.55],
    ];
    const lines = buildHomographyGridLines(quad, 6, 3);
    expect(lines.length).toBe(5 + 2);
  });
});

describe('signagePresetLibrary', () => {
  it('covers all 5 signage categories with valid presets', () => {
    const expected = ['letras', 'paneles', 'lonas', 'luminosos', 'especiales'];
    expect(SIGNAGE_CATEGORIES.map((c) => c.id)).toEqual(expected);

    for (const cat of expected) {
      const matches = SIGNAGE_PRESETS.filter((p) => p.category === cat);
      expect(matches.length).toBeGreaterThan(0);
    }

    for (const preset of SIGNAGE_PRESETS) {
      expect(getSignagePreset(preset.id).id).toBe(preset.id);
    }
  });
});

describe('signCompositionEngine', () => {
  const letters = [
    makeMockLetter('l-s', 'S', 0, 0, 120, 180, 4),
    makeMockLetter('l-o', 'O', 150, 0, 140, 180, 5),
    makeMockLetter('l-l', 'L', 320, 0, 110, 180, 3),
  ];

  it('preserves relative DXF order and fits inside calibrated plane without overflow', () => {
    const layout = computeSignComposition(
      letters,
      { ...DEFAULT_COMMERCIAL_COMPOSITION, preserveDxfRelative: true, globalScale: 1 },
      3600,
      900
    );
    expect(layout.instances.length).toBe(3);
    expect(layout.instances[0].centerXMm).toBeLessThan(layout.instances[1].centerXMm);
    expect(layout.instances[1].centerXMm).toBeLessThan(layout.instances[2].centerXMm);
    expect(layout.overflowsArea).toBe(false);
  });

  it('supports multi-line layout, alignment, and flags overflow when scaled up', () => {
    const multiLeft = computeSignComposition(
      letters,
      {
        ...DEFAULT_COMMERCIAL_COMPOSITION,
        preserveDxfRelative: false,
        alignment: 'left',
        perLetter: {
          'l-s': { letterId: 'l-s', letterName: 'S', visible: true, offsetXMm: 0, offsetYMm: 0, scale: 1, rotationDeg: 0, standoffMm: 15, lineIndex: 0 },
          'l-o': { letterId: 'l-o', letterName: 'O', visible: true, offsetXMm: 0, offsetYMm: 0, scale: 1, rotationDeg: 0, standoffMm: 15, lineIndex: 0 },
          'l-l': { letterId: 'l-l', letterName: 'L', visible: true, offsetXMm: 0, offsetYMm: 0, scale: 1, rotationDeg: 0, standoffMm: 15, lineIndex: 1 },
        },
      },
      2000,
      1200
    );
    expect(multiLeft.instances.length).toBe(3);
    // Line 0 (S, O) sits higher in +Y than line 1 (L)
    expect(multiLeft.instances[0].centerYMm).toBeGreaterThan(multiLeft.instances[2].centerYMm);
    // Left alignment puts L's left edge aligned with S's left edge
    const sLeft = multiLeft.instances[0].centerXMm - (multiLeft.instances[0].nativeWidthMm * multiLeft.instances[0].scale) * 0.5;
    const lLeft = multiLeft.instances[2].centerXMm - (multiLeft.instances[2].nativeWidthMm * multiLeft.instances[2].scale) * 0.5;
    expect(Math.abs(sLeft - lLeft)).toBeLessThan(1);

    const overflow = computeSignComposition(
      letters,
      { ...DEFAULT_COMMERCIAL_COMPOSITION, globalScale: 2.2 },
      2000,
      900
    );
    expect(overflow.overflowsArea).toBe(true);
  });
});

describe('commercialAnimationEngine', () => {
  const kinds = ['installation', 'cinematic', 'day-night', 'led-turn-on'] as const;

  it('respects boundary invariants and keeps ledPower01 strictly 0 when hasLeds is false', () => {
    for (const kind of kinds) {
      for (const p of [-0.2, 0, 0.25, 0.5, 0.75, 1, 1.4]) {
        const frameNoLed = evaluateCommercialAnimationAt(
          p,
          { ...DEFAULT_COMMERCIAL_ANIMATION, kind },
          'night',
          false,
          60
        );
        expect(frameNoLed.progress).toBeGreaterThanOrEqual(0);
        expect(frameNoLed.progress).toBeLessThanOrEqual(1);
        expect(frameNoLed.ledPower01).toBe(0);
        expect(frameNoLed.signAlpha).toBeGreaterThanOrEqual(0);
        expect(frameNoLed.signAlpha).toBeLessThanOrEqual(1);
        expect(frameNoLed.timeOfDay01).toBeGreaterThanOrEqual(0);
        expect(frameNoLed.timeOfDay01).toBeLessThanOrEqual(1);
        expect(frameNoLed.camZoom).toBeGreaterThanOrEqual(0.95);
        expect(frameNoLed.camZoom).toBeLessThanOrEqual(1.4);
      }

      const endWithLed = evaluateCommercialAnimationAt(
        1,
        { ...DEFAULT_COMMERCIAL_ANIMATION, kind },
        'night',
        true,
        60
      );
      expect(endWithLed.signAlpha).toBe(1);
      expect(endWithLed.ledPower01).toBeGreaterThan(0.9);
      expect(endWithLed.lettersOffsetZMm).toBe(0);
    }
  });
});
