import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { generateCalibrationCoupons } from '../src/cad/calibrationGenerator';
import { processDxfFile } from '../src/cad/contourBuilder';
import { evaluateCantileverMechanics } from '../src/cad/materialProfiles';
import { generateLetterAssembly } from '../src/cad/pipeline';
import { exportBinaryStl, verifyBinaryStl } from '../src/cad/stlExporter';
import { exportLetterPackageZip, getExportFileNames, sanitizeFilePrefix } from '../src/cad/threeMfExporter';
import { SAMPLE_DXFS } from '../src/samples/sampleDxfs';
import type { CorporeoParams } from '../src/types/corporeo';
import { DEFAULT_PARAMS } from '../src/types/defaults';

const LETTER_L_DXF = [
  '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
  '0', 'SECTION', '2', 'ENTITIES',
  '0', 'LWPOLYLINE', '8', '0', '90', '6', '70', '1',
  '10', '0', '20', '0',
  '10', '72', '20', '0',
  '10', '72', '20', '26',
  '10', '26', '20', '26',
  '10', '26', '20', '100',
  '10', '0', '20', '100',
  '0', 'ENDSEC', '0', 'EOF', '',
].join('\n');

const HYBRID_PARAMS: CorporeoParams = {
  ...DEFAULT_PARAMS,
  assemblySystem: 'hybrid',
  acrylicRetentionMode: 'retaining-frame',
  wallThicknessMm: 2.6,
  printMaterial: 'PETG',
  guideEnabled: true,
};

describe('CORPOREO 3D — Reingeniería Mecánica Avanzada', () => {
  it('genera sistema HÍBRIDO (Opción C) con pestañas ahusadas, guiado, retenedor XY y tornillos de seguridad', async () => {
    const sampleA = SAMPLE_DXFS.find((s) => s.id === 'sample-a')!;
    const parsed = processDxfFile(sampleA.fileName, sampleA.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 32,
    });
    const res = await generateLetterAssembly(parsed.letters[0], HYBRID_PARAMS, false);

    expect(res.assemblySystem).toBe('hybrid');
    expect(res.canExportStl).toBe(true);
    expect(res.bodyMesh?.isManifold).toBe(true);
    expect(res.baseMesh?.isManifold).toBe(true);
    expect(res.snapTabs.length).toBeGreaterThanOrEqual(2);
    expect(res.screws.length).toBeGreaterThan(0);
    expect(res.retainerPartName).toBe('RETENEDOR');
    expect(res.retainerMesh?.isManifold).toBe(true);
    expect(res.retainerExportMesh?.isManifold).toBe(true);
    expect(res.retainerExportMesh!.bbox.min[2]).toBeCloseTo(0, 3);
    expect(res.releasePoints.length).toBeGreaterThan(0);
    expect(res.thicknessMeasurements.length).toBeGreaterThanOrEqual(3);
    expect(res.virtualAssembly?.physicalStatus).toBe('pending-physical-test');
    expect(res.virtualAssembly?.physicalProtocol.length).toBe(7);

    // Export package includes RETENEDOR.stl + hybrid naming
    const zipBytes = await exportLetterPackageZip(res, {
      screwStandard: HYBRID_PARAMS.screwStandard,
      screwDiameterMm: HYBRID_PARAMS.screwDiameterMm,
      insertDiameterMm: HYBRID_PARAMS.insertDiameterMm,
      insertDepthMm: HYBRID_PARAMS.insertDepthMm,
      useHeatSetInserts: HYBRID_PARAMS.useHeatSetInserts,
      ledVoltageV: HYBRID_PARAMS.ledVoltageV,
      ledPowerW: HYBRID_PARAMS.ledPowerW,
      params: HYBRID_PARAMS,
    });
    const zip = await JSZip.loadAsync(zipBytes);
    const prefix = sanitizeFilePrefix(res.letterName || res.letterId);
    const names = getExportFileNames(prefix, 'hybrid', 'RETENEDOR');
    expect(zip.file(names.bodyStl)).not.toBeNull();
    expect(zip.file(names.baseStl)).not.toBeNull();
    expect(zip.file(names.retainerStl)).not.toBeNull();
    expect(zip.file(names.docTxt)).not.toBeNull();
  });

  it('genera COMPONENTES_AUXILIARES.stl plano en XY con retenedores segmentados', async () => {
    const parsedL = processDxfFile('LETRA_L.dxf', LETTER_L_DXF, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 24,
    });
    const res = await generateLetterAssembly(
      parsedL.letters[0],
      {
        ...HYBRID_PARAMS,
        assemblySystem: 'snap-fit',
        acrylicRetentionMode: 'segmented-retainers',
      },
      false
    );

    expect(res.canExportStl).toBe(true);
    expect(res.retainerPartName).toBe('COMPONENTES_AUXILIARES');
    expect(res.retainerExportMesh?.isManifold).toBe(true);
    expect(res.retainerExportMesh!.bbox.min[2]).toBeCloseTo(0, 3);
    expect(res.acrylicRetainers.every((r) => r.printOrientation === 'XY')).toBe(true);
  });

  it('aplica protección exterior-rain (junta silicona, drenaje y ventilación) sin declarar IP65 falso', async () => {
    const sampleO = SAMPLE_DXFS.find((s) => s.id === 'sample-o')!;
    const parsed = processDxfFile(sampleO.fileName, sampleO.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 32,
    });

    const indoor = await generateLetterAssembly(parsed.letters[0], HYBRID_PARAMS, false);
    const rain = await generateLetterAssembly(
      parsed.letters[0],
      {
        ...HYBRID_PARAMS,
        environmentMode: 'exterior-rain',
        gasketType: 'silicone-cord',
        drainageSlotCount: 2,
        ventilationSlotCount: 2,
      },
      false
    );

    expect(rain.canExportStl).toBe(true);
    expect(rain.sealHighlightMesh).not.toBeNull();
    expect(rain.baseMesh!.volumeMm3).not.toBeCloseTo(indoor.baseMesh!.volumeMm3, 1);
    const ipWarning = rain.validationIssues.find((i) => i.id === 'seal-no-ip-claim');
    expect(ipWarning).toBeDefined();
    expect(ipWarning!.detail).toContain('NO cuenta con certificación IP65');
  });

  it('solo perfora ventanas externas laterales cuando allowExternalReleaseWindows es true', async () => {
    const sampleB = SAMPLE_DXFS.find((s) => s.id === 'sample-b')!;
    const parsed = processDxfFile(sampleB.fileName, sampleB.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 32,
    });

    const closedWall = await generateLetterAssembly(
      parsed.letters[0],
      { ...HYBRID_PARAMS, allowExternalReleaseWindows: false },
      false
    );
    const openWindows = await generateLetterAssembly(
      parsed.letters[0],
      { ...HYBRID_PARAMS, allowExternalReleaseWindows: true },
      false
    );

    expect(closedWall.releasePoints.some((rp) => rp.kind === 'external-window')).toBe(false);
    expect(openWindows.releasePoints.some((rp) => rp.kind === 'external-window')).toBe(true);
    expect(openWindows.bodyMesh!.volumeMm3).toBeLessThan(closedWall.bodyMesh!.volumeMm3);
  });

  it('verifica que la viga ahusada y la orientación XY mejoran la mecánica estimada', () => {
    const uniformZ = evaluateCantileverMechanics({
      material: 'PETG',
      deflectionMm: 0.85,
      tipThicknessMm: 1.4,
      rootThicknessMm: 1.4,
      lengthMm: 10.5,
      filletHeightMm: 0.2,
      orientation: 'Z',
      layerHeightMm: 0.2,
      perimetersCount: 3,
      extrusionWidthMm: 0.45,
      infillPercent: 25,
      serviceTempC: 32,
      expectedCycles: 15,
      safetyFactorTarget: 1.35,
    });
    const taperedXY = evaluateCantileverMechanics({
      material: 'PETG',
      deflectionMm: 0.85,
      tipThicknessMm: 1.1,
      rootThicknessMm: 1.5,
      lengthMm: 10.5,
      filletHeightMm: 1.4,
      orientation: 'XY',
      layerHeightMm: 0.2,
      perimetersCount: 3,
      extrusionWidthMm: 0.45,
      infillPercent: 25,
      serviceTempC: 32,
      expectedCycles: 15,
      safetyFactorTarget: 1.35,
    });

    expect(taperedXY.taperReductionFactor).toBeLessThan(uniformZ.taperReductionFactor);
    expect(taperedXY.stressConcentrationKt).toBeLessThan(uniformZ.stressConcentrationKt);
    expect(taperedXY.safetyFactor).toBeGreaterThan(uniformZ.safetyFactor);
  });

  it('genera PROBETAS_CALIBRACION.stl manifold válido plano en Z=0 con 4 ranuras codificadas', async () => {
    const coupon = await generateCalibrationCoupons(HYBRID_PARAMS, 0.25);

    expect(coupon.slots.length).toBe(4);
    expect(coupon.slots.map((s) => s.notches)).toEqual([1, 2, 3, 4]);
    expect(coupon.mesh.isManifold).toBe(true);
    expect(coupon.mesh.bbox.min[2]).toBeCloseTo(0, 3);
    expect(coupon.docText).toContain('PROTOCOLO DE ENSAYO FÍSICO');

    const stl = exportBinaryStl(coupon.exportMesh, 'PROBETAS_CALIBRACION');
    expect(verifyBinaryStl(stl).valid).toBe(true);
  });
});
