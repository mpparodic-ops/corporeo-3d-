import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { processDxfFile } from '../src/cad/contourBuilder';
import { exportPolygonsToDxf } from '../src/cad/dxfExporter';
import { generateLetterAssembly } from '../src/cad/pipeline';
import { exportBinaryStl, verifyBinaryStl } from '../src/cad/stlExporter';
import {
  buildHardwareReportText,
  exportLetterPackageZip,
  exportTo3mf,
  getExportFileNames,
} from '../src/cad/threeMfExporter';
import { SAMPLE_DXFS, THIN_LETTER_I_DXF } from '../src/samples/sampleDxfs';
import type { CorporeoParams } from '../src/types/corporeo';
import { DEFAULT_PARAMS } from '../src/types/defaults';

const SNAP_PARAMS: CorporeoParams = {
  ...DEFAULT_PARAMS,
  assemblySystem: 'snap-fit',
  printMaterial: 'PETG',
  wallThicknessMm: 2.4, // ensures >= 0.85 mm light-tight outer skin behind acrylic release slots
};

function makeBoxLetterDxf(width: number, height = 100, hole?: { x: number; y: number; w: number; h: number }): string {
  const outer = [
    '0', 'LWPOLYLINE', '8', '0', '90', '4', '70', '1',
    '10', '0', '20', '0',
    '10', String(width), '20', '0',
    '10', String(width), '20', String(height),
    '10', '0', '20', String(height),
  ];
  const inner = hole
    ? [
        '0', 'LWPOLYLINE', '8', '0', '90', '4', '70', '1',
        '10', String(hole.x), '20', String(hole.y),
        '10', String(hole.x + hole.w), '20', String(hole.y),
        '10', String(hole.x + hole.w), '20', String(hole.y + hole.h),
        '10', String(hole.x), '20', String(hole.y + hole.h),
      ]
    : [];
  return [
    '0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '4', '0', 'ENDSEC',
    '0', 'SECTION', '2', 'ENTITIES',
    ...outer,
    ...inner,
    '0', 'ENDSEC', '0', 'EOF', '',
  ].join('\n');
}

describe('CORPOREO 3D — Sistema 100% Encastrable (Snap-Fit sin tornillos)', () => {
  for (const sampleId of ['sample-a', 'sample-b', 'sample-o', 'sample-r', 'sample-i'] as const) {
    it(`genera cuerpo, base y retenedores Snap-Fit válidos y sin tornillos para ${sampleId}`, async () => {
      const sample = SAMPLE_DXFS.find((s) => s.id === sampleId)!;
      const parsed = processDxfFile(sample.fileName, sample.dxfText, {
        scaleMode: 'targetHeight',
        targetHeightMm: SNAP_PARAMS.targetHeightMm,
        snapToleranceMm: SNAP_PARAMS.snapToleranceMm,
        autoCloseGapMm: 0,
        curveResolution: SNAP_PARAMS.curveResolution,
      });

      expect(parsed.letters.length).toBeGreaterThan(0);
      const letter = parsed.letters[0];
      const res = await generateLetterAssembly(letter, SNAP_PARAMS, false);

      expect(res.assemblySystem).toBe('snap-fit');
      expect(res.screws.length).toBe(0);
      expect(res.screwHardwareMesh).toBeNull();
      expect(res.canExportStl).toBe(true);
      expect(res.overallStatus).not.toBe('red');

      // Closed manifold STL integrity
      expect(res.bodyMesh?.isManifold).toBe(true);
      expect(res.bodyMesh?.volumeMm3).toBeGreaterThan(0);
      expect(res.baseMesh?.isManifold).toBe(true);
      expect(res.baseMesh?.volumeMm3).toBeGreaterThan(0);
      expect(res.baseExportMesh?.isManifold).toBe(true);

      // Snap-fit tabs & acrylic retainers placed and matched
      expect(res.snapTabs.length).toBeGreaterThanOrEqual(2);
      expect(res.acrylicRetainers.length).toBeGreaterThanOrEqual(2);
      expect(res.virtualAssembly).not.toBeNull();
      expect(res.virtualAssembly!.compatible).toBe(true);
      expect(res.virtualAssembly!.matchedTabsCount).toBe(res.snapTabs.length);
      expect(res.virtualAssembly!.insertionDepthOk).toBe(true);
      expect(res.virtualAssembly!.interferenceFree).toBe(true);
      expect(res.virtualAssembly!.disassemblyFeasible).toBe(true);

      // Verify NO overlapping snap-fit tabs
      for (let i = 0; i < res.snapTabs.length; i++) {
        for (let j = i + 1; j < res.snapTabs.length; j++) {
          const a = res.snapTabs[i];
          const b = res.snapTabs[j];
          const dist = Math.hypot(a.position[0] - b.position[0], a.position[1] - b.position[1]);
          expect(dist).toBeGreaterThanOrEqual(a.widthMm);
        }
      }

      // Verify acrylic retainers do not invade light window (acrylicStepWidthMm)
      for (const ret of res.acrylicRetainers) {
        expect(SNAP_PARAMS.acrylicLateralClearanceMm + ret.retentionHeightMm).toBeLessThan(
          SNAP_PARAMS.acrylicStepWidthMm
        );
      }

      // Verify binary STL export validity
      const bodyStl = exportBinaryStl(res.bodyExportMesh ?? res.bodyMesh!, `${sampleId}_CUERPO_SNAPFIT`);
      const baseStl = exportBinaryStl(res.baseExportMesh ?? res.baseMesh!, `${sampleId}_BASE_SNAPFIT`);
      expect(verifyBinaryStl(bodyStl).valid).toBe(true);
      expect(verifyBinaryStl(baseStl).valid).toBe(true);
    });
  }

  it('maneja letras curvas (S en SOL), letras gruesas y letras con contraformas pequeñas', async () => {
    // 1. Curved S from SOL
    const sol = SAMPLE_DXFS.find((s) => s.id === 'sample-sol')!;
    const parsedSol = processDxfFile(sol.fileName, sol.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 32,
    });
    const resS = await generateLetterAssembly(parsedSol.letters[0], SNAP_PARAMS, false);
    expect(resS.canExportStl).toBe(true);
    expect(resS.snapTabs.some((t) => t.adaptedToCurve)).toBe(true);

    // 2. Thick letter block (42x100 mm)
    const thickDxf = makeBoxLetterDxf(42, 100);
    const parsedThick = processDxfFile('THICK.dxf', thickDxf, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 24,
    });
    const resThick = await generateLetterAssembly(parsedThick.letters[0], SNAP_PARAMS, false);
    expect(resThick.canExportStl).toBe(true);
    expect(resThick.snapTabs.length).toBeGreaterThanOrEqual(4);

    // 3. Letter with small counterform (70x100 with 10x14 inner hole)
    const smallHoleDxf = makeBoxLetterDxf(70, 100, { x: 30, y: 45, w: 10, h: 14 });
    const parsedHole = processDxfFile('SMALL_HOLE.dxf', smallHoleDxf, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 24,
    });
    const resHole = await generateLetterAssembly(parsedHole.letters[0], SNAP_PARAMS, false);
    expect(resHole.canExportStl).toBe(true);
    expect(resHole.bodyMesh!.isManifold).toBe(true);
    expect(resHole.baseMesh!.isManifold).toBe(true);
  });

  it('detecta letras demasiado delgadas (7 mm) e impide exportar encastres inviables', async () => {
    const parsedThin = processDxfFile('THIN_I.dxf', THIN_LETTER_I_DXF, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 24,
    });
    const resThin = await generateLetterAssembly(parsedThin.letters[0], SNAP_PARAMS, false);
    expect(resThin.overallStatus).toBe('red');
    expect(resThin.canExportStl).toBe(false);
  });

  it('advierte fatiga en PLA y bloquea deformación excesiva sobre límite de fractura', async () => {
    const sampleA = SAMPLE_DXFS.find((s) => s.id === 'sample-a')!;
    const parsed = processDxfFile(sampleA.fileName, sampleA.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 32,
    });
    const letter = parsed.letters[0];

    const resPla = await generateLetterAssembly(
      letter,
      { ...SNAP_PARAMS, printMaterial: 'PLA' },
      false
    );
    expect(resPla.validationIssues.some((i) => i.id === 'snap-pla-fatigue' && i.severity === 'yellow')).toBe(
      true
    );

    // Short, overly thick tab with large retention in PLA -> fracture strain!
    const resBrittle = await generateLetterAssembly(
      letter,
      {
        ...SNAP_PARAMS,
        printMaterial: 'PLA',
        snapTabLengthMm: 5.0,
        snapTabThicknessMm: 2.5,
        snapRetentionHeightMm: 1.5,
      },
      false
    );
    expect(resBrittle.overallStatus).toBe('red');
    expect(resBrittle.canExportStl).toBe(false);
  });

  it('los parámetros Snap-Fit modifican realmente la geometría 3D generada', async () => {
    const sampleO = SAMPLE_DXFS.find((s) => s.id === 'sample-o')!;
    const parsed = processDxfFile(sampleO.fileName, sampleO.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 32,
    });
    const letter = parsed.letters[0];

    const baseRun = await generateLetterAssembly(letter, SNAP_PARAMS, false);
    const modifiedRun = await generateLetterAssembly(
      letter,
      {
        ...SNAP_PARAMS,
        snapTabCount: 10,
        snapTabSpacingMm: 20,
        snapTabLengthMm: 13.5,
        snapTabWidthMm: 10,
        snapTabThicknessMm: 1.4,
        acrylicRetainerCount: 8,
        acrylicRetainerSpacingMm: 20,
      },
      false
    );

    expect(modifiedRun.snapTabs.length).toBeGreaterThan(baseRun.snapTabs.length);
    expect(modifiedRun.acrylicRetainers.length).toBeGreaterThanOrEqual(baseRun.acrylicRetainers.length);
    expect(modifiedRun.baseMesh!.volumeMm3).not.toBeCloseTo(baseRun.baseMesh!.volumeMm3, 1);
    expect(modifiedRun.bodyMesh!.volumeMm3).not.toBeCloseTo(baseRun.bodyMesh!.volumeMm3, 1);
  });

  it('exporta correctamente archivos reales para Sistema Mixto y Sistema Snap-Fit sin tornillos', async () => {
    const outDir = join(process.cwd(), 'samples-export');
    mkdirSync(outDir, { recursive: true });

    const sampleA = SAMPLE_DXFS.find((s) => s.id === 'sample-a')!;
    const parsed = processDxfFile(sampleA.fileName, sampleA.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 32,
    });
    const letter = parsed.letters[0];

    const resSnap = await generateLetterAssembly(letter, SNAP_PARAMS, false);
    expect(resSnap.canExportStl).toBe(true);

    const names = getExportFileNames('LETRA_A', 'snap-fit');
    expect(names.bodyStl).toBe('LETRA_A_CUERPO_SNAPFIT.stl');
    expect(names.baseStl).toBe('LETRA_A_BASE_SNAPFIT.stl');
    expect(names.acrylicDxf).toBe('LETRA_A_ACRILICO.dxf');

    const bodyPath = join(outDir, names.bodyStl);
    const basePath = join(outDir, names.baseStl);
    const dxfPath = join(outDir, names.acrylicDxf);
    const threeMfPath = join(outDir, names.threeMf);
    const docPath = join(outDir, names.docTxt);

    const bodyForStl = resSnap.bodyExportMesh ?? resSnap.bodyMesh!;
    const baseForStl = resSnap.baseExportMesh ?? resSnap.baseMesh!;

    writeFileSync(bodyPath, exportBinaryStl(bodyForStl, names.bodyObjName));
    writeFileSync(basePath, exportBinaryStl(baseForStl, names.baseObjName));
    writeFileSync(dxfPath, exportPolygonsToDxf(resSnap.acrylicPolygons));
    writeFileSync(
      threeMfPath,
      await exportTo3mf([
        { name: names.bodyObjName, mesh: bodyForStl },
        { name: names.baseObjName, mesh: baseForStl },
      ])
    );
    const docText = buildHardwareReportText(
      resSnap,
      SNAP_PARAMS.screwStandard,
      SNAP_PARAMS.screwDiameterMm,
      SNAP_PARAMS.insertDiameterMm,
      SNAP_PARAMS.insertDepthMm,
      SNAP_PARAMS.useHeatSetInserts,
      SNAP_PARAMS.ledVoltageV,
      SNAP_PARAMS.ledPowerW,
      SNAP_PARAMS
    );
    writeFileSync(docPath, docText);

    expect(verifyBinaryStl(new Uint8Array(readFileSync(bodyPath))).valid).toBe(true);
    expect(verifyBinaryStl(new Uint8Array(readFileSync(basePath))).valid).toBe(true);
    expect(docText).toContain('SISTEMA 100% ENCASTRABLE');
    expect(docText).toContain('ORDEN DE MONTAJE');
    expect(docText).toContain('ORDEN DE DESMONTAJE');
    expect(docText).toContain('NINGUNO (0 unidades)');

    const zipBytes = await exportLetterPackageZip(resSnap, {
      screwStandard: SNAP_PARAMS.screwStandard,
      screwDiameterMm: SNAP_PARAMS.screwDiameterMm,
      insertDiameterMm: SNAP_PARAMS.insertDiameterMm,
      insertDepthMm: SNAP_PARAMS.insertDepthMm,
      useHeatSetInserts: SNAP_PARAMS.useHeatSetInserts,
      ledVoltageV: SNAP_PARAMS.ledVoltageV,
      ledPowerW: SNAP_PARAMS.ledPowerW,
      params: SNAP_PARAMS,
    });
    expect(zipBytes.byteLength).toBeGreaterThan(500);
  });
});
