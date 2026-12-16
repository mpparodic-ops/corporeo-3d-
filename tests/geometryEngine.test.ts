import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { processDxfFile } from '../src/cad/contourBuilder';
import { exportPolygonsToDxf } from '../src/cad/dxfExporter';
import { generateLetterAssembly } from '../src/cad/pipeline';
import { exportBinaryStl, verifyBinaryStl } from '../src/cad/stlExporter';
import { buildHardwareReportText, exportTo3mf } from '../src/cad/threeMfExporter';
import { SAMPLE_DXFS, THIN_LETTER_I_DXF } from '../src/samples/sampleDxfs';
import { DEFAULT_PARAMS } from '../src/types/defaults';

describe('CORPOREO 3D Parametric CAD Engine (End-to-End)', () => {
  for (const sample of SAMPLE_DXFS) {
    it(`genera sólidos manifold, LEDs, tornillería y exporta STL/DXF válidos para ${sample.label}`, async () => {
      const parsed = processDxfFile(sample.fileName, sample.dxfText, {
        scaleMode: 'targetHeight',
        targetHeightMm: DEFAULT_PARAMS.targetHeightMm,
        snapToleranceMm: DEFAULT_PARAMS.snapToleranceMm,
        autoCloseGapMm: 0,
        curveResolution: DEFAULT_PARAMS.curveResolution,
      });

      expect(parsed.letters.length).toBeGreaterThan(0);

      for (const letter of parsed.letters) {
        const res = await generateLetterAssembly(letter, DEFAULT_PARAMS, parsed.openChains.length > 0);

        expect(res.bodyMesh).not.toBeNull();
        expect(res.baseMesh).not.toBeNull();
        expect(res.baseExportMesh).not.toBeNull();
        expect(res.canExportStl).toBe(true);
        expect(res.overallStatus).not.toBe('red');

        // Verify Manifold integrity and real dimensions in mm
        expect(res.bodyMesh!.isManifold).toBe(true);
        expect(res.bodyMesh!.volumeMm3).toBeGreaterThan(0);
        expect(res.bodyMesh!.bbox.size[1]).toBeCloseTo(letter.bbox.height, 0);
        expect(res.bodyMesh!.bbox.size[2]).toBeCloseTo(DEFAULT_PARAMS.totalDepthMm, 1);

        expect(res.baseMesh!.isManifold).toBe(true);
        expect(res.baseMesh!.volumeMm3).toBeGreaterThan(0);

        // Verify acrylic support and DXF export
        expect(res.acrylicAreaMm2).toBeGreaterThan(0);
        expect(res.acrylicSupportAreaMm2).toBeGreaterThan(0);
        const acrylicDxf = exportPolygonsToDxf(res.acrylicPolygons);
        expect(acrylicDxf).toContain('LWPOLYLINE');
        expect(acrylicDxf).toContain('$INSUNITS');

        // Verify Binary STL serialization and round-trip geometry integrity
        const bodyStl = exportBinaryStl(res.bodyMesh!, `${sample.id}_CUERPO`);
        const bodyInspect = verifyBinaryStl(bodyStl);
        expect(bodyInspect.valid).toBe(true);
        expect(bodyInspect.triangleCount).toBe(res.bodyMesh!.triangleCount);
        expect(bodyInspect.signedVolumeMm3).toBeGreaterThan(0);
        expect(bodyInspect.size[2]).toBeCloseTo(DEFAULT_PARAMS.totalDepthMm, 1);

        const baseStl = exportBinaryStl(res.baseExportMesh!, `${sample.id}_BASE`);
        const baseInspect = verifyBinaryStl(baseStl);
        expect(baseInspect.valid).toBe(true);
        expect(baseInspect.min[2]).toBeCloseTo(0, 1);
        expect(baseInspect.signedVolumeMm3).toBeGreaterThan(0);

        // Verify 3MF export
        const threeMf = await exportTo3mf([
          { name: 'CUERPO', mesh: res.bodyMesh! },
          { name: 'BASE', mesh: res.baseExportMesh! },
        ]);
        expect(threeMf.byteLength).toBeGreaterThan(200);

        // Verify LED distribution & screws for standard 100mm letters
        expect(res.leds.length).toBeGreaterThan(0);
        expect(res.ledTotalPowerW).toBeCloseTo(res.leds.length * DEFAULT_PARAMS.ledPowerW, 4);
        expect(res.screws.length).toBeGreaterThan(0);
      }
    });
  }

  it('todos los parámetros modifican verdaderamente la geometría generada', async () => {
    const sampleA = SAMPLE_DXFS.find((s) => s.id === 'sample-a')!;
    const parsed = processDxfFile(sampleA.fileName, sampleA.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 32,
    });
    const letter = parsed.letters[0];

    const resDefault = await generateLetterAssembly(letter, DEFAULT_PARAMS, false);
    const resDeepThick = await generateLetterAssembly(
      letter,
      {
        ...DEFAULT_PARAMS,
        totalDepthMm: 50,
        wallThicknessMm: 3.0,
        baseThicknessMm: 4.0,
      },
      false
    );

    expect(resDeepThick.bodyMesh!.bbox.size[2]).toBeCloseTo(50, 1);
    expect(resDeepThick.bodyMesh!.volumeMm3).toBeGreaterThan(resDefault.bodyMesh!.volumeMm3 * 1.4);
    expect(resDeepThick.baseMesh!.volumeMm3).toBeGreaterThan(resDefault.baseMesh!.volumeMm3);

    const resSparseLed = await generateLetterAssembly(
      letter,
      { ...DEFAULT_PARAMS, ledPitchMm: 90 },
      false
    );
    expect(resSparseLed.leds.length).toBeLessThan(resDefault.leds.length);
  });

  it('detecta zonas estrechas (Letra I 7 mm) e impide exportar geometría inválida con errores ROJOS claros', async () => {
    const parsed = processDxfFile('THIN_I.dxf', THIN_LETTER_I_DXF, {
      scaleMode: 'targetHeight',
      targetHeightMm: 100,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 24,
    });

    // With wall=2mm + step=1.6mm -> total 7.2mm > 7mm stroke -> acrylic/window collapses!
    const res = await generateLetterAssembly(parsed.letters[0], DEFAULT_PARAMS, false);
    expect(res.overallStatus).toBe('red');
    expect(res.canExportStl).toBe(false);
    expect(res.validationIssues.some((i) => i.severity === 'red')).toBe(true);
  });

  it('advierte cuando la letra excede el volumen de cama de impresión configurado', async () => {
    const sampleO = SAMPLE_DXFS.find((s) => s.id === 'sample-o')!;
    const parsed = processDxfFile(sampleO.fileName, sampleO.dxfText, {
      scaleMode: 'targetHeight',
      targetHeightMm: 260,
      snapToleranceMm: 0.05,
      autoCloseGapMm: 0,
      curveResolution: 24,
    });

    const res = await generateLetterAssembly(
      parsed.letters[0],
      {
        ...DEFAULT_PARAMS,
        targetHeightMm: 260,
        bedWidthMm: 220,
        bedDepthMm: 220,
      },
      false
    );

    expect(res.validationIssues.some((i) => i.component === 'impresion' && i.severity === 'yellow')).toBe(
      true
    );
  });

  it('escribe archivos STL, DXF, 3MF y TXT reales en disco y verifica su lectura binaria', async () => {
    const outDir = join(process.cwd(), 'samples-export');
    mkdirSync(outDir, { recursive: true });

    for (const id of ['sample-a', 'sample-b'] as const) {
      const sample = SAMPLE_DXFS.find((s) => s.id === id)!;
      const prefix = id === 'sample-a' ? 'LETRA_A' : 'LETRA_B';
      const parsed = processDxfFile(sample.fileName, sample.dxfText, {
        scaleMode: 'targetHeight',
        targetHeightMm: DEFAULT_PARAMS.targetHeightMm,
        snapToleranceMm: DEFAULT_PARAMS.snapToleranceMm,
        autoCloseGapMm: 0,
        curveResolution: DEFAULT_PARAMS.curveResolution,
      });

      const res = await generateLetterAssembly(parsed.letters[0], DEFAULT_PARAMS, false);
      expect(res.canExportStl).toBe(true);

      const bodyStlPath = join(outDir, `${prefix}_CUERPO.stl`);
      const baseStlPath = join(outDir, `${prefix}_BASE.stl`);
      const dxfPath = join(outDir, `${prefix}_ACRILICO.dxf`);
      const txtPath = join(outDir, `${prefix}_TORNILLERIA.txt`);
      const threeMfPath = join(outDir, `${prefix}_ENSAMBLAJE.3mf`);

      writeFileSync(bodyStlPath, exportBinaryStl(res.bodyExportMesh ?? res.bodyMesh!, `${prefix} CUERPO`));
      writeFileSync(baseStlPath, exportBinaryStl(res.baseExportMesh ?? res.baseMesh!, `${prefix} BASE`));
      writeFileSync(dxfPath, exportPolygonsToDxf(res.acrylicPolygons));
      writeFileSync(
        txtPath,
        buildHardwareReportText(
          res,
          DEFAULT_PARAMS.screwStandard,
          DEFAULT_PARAMS.screwDiameterMm,
          DEFAULT_PARAMS.insertDiameterMm,
          DEFAULT_PARAMS.insertDepthMm,
          DEFAULT_PARAMS.useHeatSetInserts,
          DEFAULT_PARAMS.ledVoltageV,
          DEFAULT_PARAMS.ledPowerW
        )
      );
      writeFileSync(
        threeMfPath,
        await exportTo3mf([
          { name: `${prefix}_CUERPO`, mesh: res.bodyExportMesh ?? res.bodyMesh! },
          { name: `${prefix}_BASE`, mesh: res.baseExportMesh ?? res.baseMesh! },
        ])
      );

      const diskBody = verifyBinaryStl(new Uint8Array(readFileSync(bodyStlPath)));
      const diskBase = verifyBinaryStl(new Uint8Array(readFileSync(baseStlPath)));
      expect(diskBody.valid).toBe(true);
      expect(diskBody.size[2]).toBeCloseTo(DEFAULT_PARAMS.totalDepthMm, 1);
      expect(diskBase.valid).toBe(true);
      expect(diskBase.min[2]).toBeCloseTo(0, 1);
    }
  });
});
