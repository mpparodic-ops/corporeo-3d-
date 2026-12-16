import { describe, expect, it } from 'vitest';
import { processDxfFile } from '../src/cad/contourBuilder';
import { OPEN_CONTOUR_DXF, SAMPLE_DXFS, THIN_LETTER_I_DXF } from '../src/samples/sampleDxfs';

describe('DXF Importer & Contour Reconstruction', () => {
  it('detecta unidades mm ($INSUNITS = 4) y reconstruye Letra A con 1 contraforma', () => {
    const sampleA = SAMPLE_DXFS.find((s) => s.id === 'sample-a')!;
    const res = processDxfFile(sampleA.fileName, sampleA.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 32,
    });

    expect(res.errors).toHaveLength(0);
    expect(res.detectedUnit).toBe('mm');
    expect(res.letters).toHaveLength(1);
    expect(res.letters[0].counterformCount).toBe(1);
    expect(res.letters[0].bbox.height).toBeCloseTo(100, 1);
    expect(res.letters[0].bbox.width).toBeCloseTo(84, 1);
  });

  it('reconstruye Letra B con curvas y 2 contraformas interiores', () => {
    const sampleB = SAMPLE_DXFS.find((s) => s.id === 'sample-b')!;
    const res = processDxfFile(sampleB.fileName, sampleB.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 32,
    });

    expect(res.errors).toHaveLength(0);
    expect(res.letters).toHaveLength(1);
    expect(res.letters[0].counterformCount).toBe(2);
    expect(res.letters[0].outerContours).toHaveLength(1);
    expect(res.letters[0].holeContours).toHaveLength(2);
  });

  it('reconstruye Letra O desde entidades ELLIPSE conservando la contraforma', () => {
    const sampleO = SAMPLE_DXFS.find((s) => s.id === 'sample-o')!;
    const res = processDxfFile(sampleO.fileName, sampleO.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 120,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 36,
    });

    expect(res.errors).toHaveLength(0);
    expect(res.letters).toHaveLength(1);
    expect(res.letters[0].counterformCount).toBe(1);
    expect(res.letters[0].bbox.height).toBeCloseTo(120, 0);
  });

  it('separa correctamente una palabra de múltiples letras (SOL) incluyendo costura de líneas LINE', () => {
    const sampleSol = SAMPLE_DXFS.find((s) => s.id === 'sample-sol')!;
    const res = processDxfFile(sampleSol.fileName, sampleSol.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 32,
    });

    expect(res.errors).toHaveLength(0);
    expect(res.openChains).toHaveLength(0);
    expect(res.letters).toHaveLength(3);
    expect(res.letters[0].counterformCount).toBe(0); // S
    expect(res.letters[1].counterformCount).toBe(1); // O
    expect(res.letters[2].counterformCount).toBe(0); // L stitched from LINE entities
  });

  it('detecta contornos abiertos sin cerrarlos de forma arbitraria', () => {
    const res = processDxfFile('OPEN.dxf', OPEN_CONTOUR_DXF, {
      scaleMode: 'native',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 32,
    });

    expect(res.openChains.length).toBeGreaterThan(0);
    expect(res.openChains[0].gapDistance).toBeCloseTo(100, 1);
    expect(res.letters).toHaveLength(0);
    expect(res.errors.length).toBeGreaterThan(0);
  });

  it('procesa una SPLINE cúbica cerrada correctamente', () => {
    const splineDxf = [
      '0',
      'SECTION',
      '2',
      'HEADER',
      '9',
      '$INSUNITS',
      '70',
      '4',
      '0',
      'ENDSEC',
      '0',
      'SECTION',
      '2',
      'ENTITIES',
      '0',
      'SPLINE',
      '8',
      '0',
      '70',
      '1',
      '71',
      '3',
      '72',
      '10',
      '73',
      '6',
      '40',
      '0',
      '40',
      '0',
      '40',
      '0',
      '40',
      '0',
      '40',
      '0.3333',
      '40',
      '0.6666',
      '40',
      '1',
      '40',
      '1',
      '40',
      '1',
      '40',
      '1',
      '10',
      '0',
      '20',
      '0',
      '10',
      '40',
      '20',
      '0',
      '10',
      '60',
      '20',
      '50',
      '10',
      '40',
      '20',
      '100',
      '10',
      '0',
      '20',
      '100',
      '10',
      '0',
      '20',
      '0',
      '0',
      'ENDSEC',
      '0',
      'EOF',
    ].join('\n');

    const res = processDxfFile('SPLINE_TEST.dxf', splineDxf, {
      scaleMode: 'native',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 24,
    });

    expect(res.errors).toHaveLength(0);
    expect(res.letters).toHaveLength(1);
    expect(res.letters[0].bbox.height).toBeGreaterThan(85);
    expect(res.letters[0].bbox.height).toBeLessThanOrEqual(100.1);
  });

  it('conserva dimensiones reales para tipografía delgada (Letra I 7 mm)', () => {
    const res = processDxfFile('THIN_I.dxf', THIN_LETTER_I_DXF, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 24,
    });

    expect(res.errors).toHaveLength(0);
    expect(res.letters).toHaveLength(1);
    expect(res.letters[0].bbox.width).toBeCloseTo(7, 1);
    expect(res.letters[0].bbox.height).toBeCloseTo(100, 1);
  });
});
