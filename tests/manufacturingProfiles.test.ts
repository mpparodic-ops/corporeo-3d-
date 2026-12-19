import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { generateCalibrationCoupons } from '../src/cad/calibrationGenerator';
import { processDxfFile } from '../src/cad/contourBuilder';
import {
  DEFAULT_COMBINED_PROFILES,
  PRINTER_HARDWARE_SPECS,
  combinedProfileToParamsPatch,
} from '../src/cad/materialProfiles';
import { generateLetterAssembly } from '../src/cad/pipeline';
import { computePlateLayout } from '../src/cad/plateLayout';
import {
  collectPrintableParts,
  exportArranged3mfForSlicer,
  exportFullProjectPackageZip,
} from '../src/cad/threeMfExporter';
import { SAMPLE_DXFS } from '../src/samples/sampleDxfs';
import { DEFAULT_PARAMS } from '../src/types/defaults';
import type { CorporeoParams } from '../src/types/corporeo';

function getSampleLetterA(targetHeightMm = 100) {
  const sample = SAMPLE_DXFS.find((s) => s.id === 'letra-a') ?? SAMPLE_DXFS[0];
  const parsed = processDxfFile(sample.fileName, sample.dxfText, {
    scaleMode: 'targetHeight',
    targetHeightMm,
    snapToleranceMm: 0.05,
    autoCloseGapMm: 0,
    curveResolution: 24,
  });
  return parsed.letters[0];
}

describe('Perfiles reales de impresora y filamento (6 combinaciones)', () => {
  it('incluye especificaciones verificadas de Bambu Lab P1S y Elegoo Neptune 4 Plus', () => {
    const p1s = PRINTER_HARDWARE_SPECS['bambu-p1s'];
    expect(p1s.bedWidthMm).toBe(256);
    expect(p1s.bedDepthMm).toBe(256);
    expect(p1s.maxPrintHeightMm).toBe(256);
    expect(p1s.enclosure).toBe('enclosed');
    expect(p1s.kinematics).toContain('CoreXY');

    const n4p = PRINTER_HARDWARE_SPECS['elegoo-neptune-4-plus'];
    expect(n4p.bedWidthMm).toBe(320);
    expect(n4p.bedDepthMm).toBe(320);
    expect(n4p.maxPrintHeightMm).toBe(385);
    expect(n4p.enclosure).toBe('open');
  });

  it('genera geometría válida y parámetros distintos para las 6 combinaciones máquina+filamento', async () => {
    expect(DEFAULT_COMBINED_PROFILES).toHaveLength(6);
    const letter = getSampleLetterA(90);

    const results = new Map<string, { volume: number; tabCount: number; wall: number; clr: number }>();

    for (const profile of DEFAULT_COMBINED_PROFILES) {
      const params: CorporeoParams = {
        ...DEFAULT_PARAMS,
        ...combinedProfileToParamsPatch(profile),
        assemblySystem: 'snap-fit',
        acrylicRetentionMode: 'retaining-frame',
        curveResolution: 20,
      };
      const res = await generateLetterAssembly(letter, params);
      expect(res.bodyMesh?.isManifold, `${profile.name} body manifold`).toBe(true);
      expect(res.baseMesh?.isManifold, `${profile.name} base manifold`).toBe(true);
      expect(res.retainerMesh?.isManifold, `${profile.name} retainer manifold`).toBe(true);

      results.set(profile.id, {
        volume: res.bodyMesh!.volumeMm3,
        tabCount: res.snapTabs.length,
        wall: params.wallThicknessMm,
        clr: params.snapClearanceMm,
      });
    }

    // P1S + PETG (wall 2.2) vs Neptune 4 Plus + PETG (wall 2.4) must produce genuinely different body volume
    expect(results.get('p1s-petg')!.volume).not.toBeCloseTo(results.get('n4p-petg')!.volume, 0);
    // PETG vs PLA clearances differ within the same printer
    expect(results.get('p1s-petg')!.clr).not.toBeCloseTo(results.get('p1s-pla-plus')!.clr, 3);
  });

  it('aplica compensación dimensional X/Y/Z independientemente de las holguras de encastre', async () => {
    const letter = getSampleLetterA(100);
    const baseParams: CorporeoParams = {
      ...DEFAULT_PARAMS,
      assemblySystem: 'snap-fit',
      acrylicRetentionMode: 'retaining-frame',
      dimCompXMm: 0,
      dimCompYMm: 0,
      dimCompZMm: 0,
      curveResolution: 20,
    };
    const compParams: CorporeoParams = {
      ...baseParams,
      dimCompXMm: 1.5,
      dimCompYMm: -1.0,
      dimCompZMm: 0.6,
    };

    const resBase = await generateLetterAssembly(letter, baseParams);
    const resComp = await generateLetterAssembly(letter, compParams);

    const [bx, by, bz] = resBase.bodyExportMesh!.bbox.size;
    const [cx, cy, cz] = resComp.bodyExportMesh!.bbox.size;

    expect(cx).toBeGreaterThan(bx + 1.0);
    expect(cy).toBeLessThan(by - 0.6);
    expect(cz).toBeGreaterThan(bz + 0.3);
    // Seated cleanly at Z=0 after compensation
    expect(Math.abs(resComp.bodyExportMesh!.bbox.min[2])).toBeLessThan(0.01);
    // Joint clearance param remained untouched
    expect(compParams.snapClearanceMm).toBe(baseParams.snapClearanceMm);
    expect(resComp.validationIssues.some((i) => i.id === 'dim-comp-active')).toBe(true);
  });

  it('emite advertencias específicas por impresora/material (open-frame ABS, PLA+, PETG cooling)', async () => {
    const letter = getSampleLetterA(90);

    const n4pAbs = await generateLetterAssembly(letter, {
      ...DEFAULT_PARAMS,
      printerModel: 'elegoo-neptune-4-plus',
      printMaterial: 'ABS',
      assemblySystem: 'snap-fit',
      acrylicRetentionMode: 'retaining-frame',
      curveResolution: 20,
    });
    expect(n4pAbs.validationIssues.some((i) => i.id === 'printer-open-warping')).toBe(true);

    const p1sPlaPlus = await generateLetterAssembly(letter, {
      ...DEFAULT_PARAMS,
      printerModel: 'bambu-p1s',
      printMaterial: 'PLA_PLUS',
      assemblySystem: 'snap-fit',
      acrylicRetentionMode: 'retaining-frame',
      curveResolution: 20,
    });
    expect(p1sPlaPlus.validationIssues.some((i) => i.id === 'snap-pla-plus-brand')).toBe(true);
    expect(p1sPlaPlus.validationIssues.some((i) => i.id === 'printer-enclosed-pla-heat')).toBe(true);

    const highCoolPetg = await generateLetterAssembly(letter, {
      ...DEFAULT_PARAMS,
      printMaterial: 'PETG',
      coolingFanPercent: 85,
      assemblySystem: 'snap-fit',
      acrylicRetentionMode: 'retaining-frame',
      curveResolution: 20,
    });
    expect(highCoolPetg.validationIssues.some((i) => i.id === 'petg-high-cooling')).toBe(true);
  });
});

describe('Probetas de calibración por combinación', () => {
  it('incluye 4 ranuras, 3 variantes de espesor de pestaña y metadata de impresora+filamento', async () => {
    const n4pProfile = DEFAULT_COMBINED_PROFILES.find((p) => p.id === 'n4p-pla-plus')!;
    const params: CorporeoParams = {
      ...DEFAULT_PARAMS,
      ...combinedProfileToParamsPatch(n4pProfile),
    };
    const coupon = await generateCalibrationCoupons(params);
    expect(coupon.mesh.isManifold).toBe(true);
    expect(coupon.slots).toHaveLength(4);
    expect(coupon.tabVariants).toHaveLength(3);
    expect(coupon.tabVariants[0].thicknessMm).toBeLessThan(coupon.tabVariants[1].thicknessMm);
    expect(coupon.tabVariants[1].thicknessMm).toBeLessThan(coupon.tabVariants[2].thicknessMm);
    expect(coupon.docText).toContain('Elegoo Neptune 4 Plus');
    expect(coupon.docText).toContain('PLA Plus');
  });
});

describe('Disposición en cama, exportación 3MF y paquete completo PDF/ZIP', () => {
  it('ordena piezas sin colisiones en cama P1S y detecta desbordamiento cuando excede 256×256', async () => {
    const smallLetter = getSampleLetterA(95);
    const p1sParams: CorporeoParams = {
      ...DEFAULT_PARAMS,
      printerModel: 'bambu-p1s',
      bedWidthMm: 256,
      bedDepthMm: 256,
      maxPrintHeightMm: 256,
      assemblySystem: 'snap-fit',
      acrylicRetentionMode: 'retaining-frame',
      curveResolution: 20,
    };
    const resSmall = await generateLetterAssembly(smallLetter, p1sParams);
    const partsSmall = collectPrintableParts(resSmall, p1sParams);
    const layoutP1s = computePlateLayout(partsSmall, p1sParams);
    expect(layoutP1s.allFitInBed).toBe(true);
    expect(layoutP1s.hasCollisions).toBe(false);

    // Oversized letter (280mm tall) overflows P1S 256×256 bed, fits individually in Neptune 4 Plus 320×320
    const bigLetter = getSampleLetterA(280);
    const resBig = await generateLetterAssembly(bigLetter, p1sParams);
    const partsBig = collectPrintableParts(resBig, p1sParams);
    const overflowP1s = computePlateLayout(partsBig, p1sParams);
    expect(overflowP1s.allFitInBed).toBe(false);
    expect(overflowP1s.warnings.length).toBeGreaterThan(0);

    const n4pLayout = computePlateLayout(partsBig, {
      ...p1sParams,
      printerModel: 'elegoo-neptune-4-plus',
      bedWidthMm: 320,
      bedDepthMm: 320,
      maxPrintHeightMm: 385,
    });
    expect(n4pLayout.items.every((it) => it.widthMm <= 320 && it.depthMm <= 320)).toBe(true);
  });

  it('exporta 3MF válido en milímetros con nombres de pieza y transforms sin colisiones', async () => {
    const letter = getSampleLetterA(95);
    const params: CorporeoParams = {
      ...DEFAULT_PARAMS,
      assemblySystem: 'snap-fit',
      acrylicRetentionMode: 'retaining-frame',
      curveResolution: 20,
    };
    const res = await generateLetterAssembly(letter, params);
    const { bytes, layout } = await exportArranged3mfForSlicer(res, params);

    const zip = await JSZip.loadAsync(bytes);
    const modelXml = await zip.file('3D/3dmodel.model')!.async('string');

    expect(modelXml).toContain('unit="millimeter"');
    expect(modelXml).toContain('name="CUERPO"');
    expect(modelXml).toContain('name="BASE"');
    expect(modelXml).toContain('name="RETENEDOR"');
    expect(modelXml).toContain('transform="1 0 0 0 1 0 0 0 1 ');
    expect(layout.hasCollisions).toBe(false);
    expect(layout.allFitInBed).toBe(true);
  });

  it('genera EXPORTAR PROYECTO COMPLETO con carpeta CORPOREO_<LETRA>/, PDF válido y JSONs', async () => {
    const letter = getSampleLetterA(95);
    const params: CorporeoParams = {
      ...DEFAULT_PARAMS,
      assemblySystem: 'snap-fit',
      acrylicRetentionMode: 'retaining-frame',
      curveResolution: 20,
    };
    const res = await generateLetterAssembly(letter, params);
    const { bytes, folderName } = await exportFullProjectPackageZip(res, { params });

    const zip = await JSZip.loadAsync(bytes);
    const paths = Object.keys(zip.files).filter((k) => !zip.files[k].dir);

    expect(paths).toContain(`${folderName}/CUERPO.stl`);
    expect(paths).toContain(`${folderName}/BASE.stl`);
    expect(paths).toContain(`${folderName}/RETENEDOR.stl`);
    expect(paths).toContain(`${folderName}/ACRILICO.dxf`);
    expect(paths).toContain(`${folderName}/PROYECTO.3mf`);
    expect(paths).toContain(`${folderName}/INFORME_FABRICACION.pdf`);
    expect(paths).toContain(`${folderName}/PERFIL_IMPRESORA.json`);
    expect(paths).toContain(`${folderName}/PERFIL_MATERIAL.json`);
    expect(paths).toContain(`${folderName}/PARAMETROS_MECANICOS.json`);
    expect(paths).toContain(`${folderName}/README_LAMINADORES.txt`);

    // Verify valid PDF signature
    const pdfBytes = await zip.file(`${folderName}/INFORME_FABRICACION.pdf`)!.async('uint8array');
    const pdfHeader = new TextDecoder().decode(pdfBytes.slice(0, 5));
    expect(pdfHeader).toBe('%PDF-');

    // Verify JSON parses cleanly
    const printerJson = JSON.parse(
      await zip.file(`${folderName}/PERFIL_IMPRESORA.json`)!.async('string')
    );
    expect(printerJson.hardware.name).toBe('Bambu Lab P1S');
  });
});
