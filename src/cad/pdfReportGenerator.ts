import { jsPDF } from 'jspdf';
import type {
  CorporeoParams,
  GeneratedLetterResult,
  PlateLayoutReport,
} from '../types/corporeo';
import {
  MATERIAL_ENGINEERING_PROFILES,
  PRINTER_HARDWARE_SPECS,
  assessOrientationRisk,
} from './materialProfiles';
import { PHYSICAL_TEST_PROTOCOL } from './calibrationGenerator';

/**
 * Generates a structured technical fabrication report PDF (INFORME_FABRICACION.pdf)
 * using jsPDF. All theoretical values are explicitly distinguished from physical tests.
 */
export function generateFabricationReportPdf(
  result: GeneratedLetterResult,
  params: CorporeoParams,
  layout: PlateLayoutReport | null
): Uint8Array {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageW = 210;
  const marginX = 14;
  const contentW = pageW - marginX * 2;
  let y = 16;

  const ensureSpace = (needed = 12) => {
    if (y + needed > 282) {
      doc.addPage();
      y = 16;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(14);
    doc.setFillColor(20, 32, 48);
    doc.rect(marginX, y, contentW, 7, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text(title, marginX + 2.5, y + 4.8);
    doc.setTextColor(25, 32, 42);
    y += 10;
  };

  const addRow = (label: string, value: string) => {
    ensureSpace(6);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(label, marginX + 1, y);
    doc.setFont('helvetica', 'normal');
    const wrapped = doc.splitTextToSize(value, contentW - 56);
    doc.text(wrapped, marginX + 56, y);
    y += Math.max(4.8, wrapped.length * 4.1);
  };

  const addBullet = (text: string, color: [number, number, number] = [35, 45, 60]) => {
    ensureSpace(6);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    const wrapped = doc.splitTextToSize(`• ${text}`, contentW - 4);
    doc.text(wrapped, marginX + 2, y);
    y += Math.max(4.1, wrapped.length * 3.8);
    doc.setTextColor(25, 32, 42);
  };

  const printer = PRINTER_HARDWARE_SPECS[params.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
  const mat = MATERIAL_ENGINEERING_PROFILES[params.printMaterial];
  const orientation = assessOrientationRisk(params);
  const sysLabel =
    result.assemblySystem === 'snap-fit'
      ? 'Opción B — 100% Encastrable (Snap-Fit sin tornillos)'
      : result.assemblySystem === 'hybrid'
        ? 'Opción C — Híbrido (Guiado + Snap-Fit + Tornillos de seguridad)'
        : 'Opción A — Sistema Mixto con tornillos';

  // Header Banner
  doc.setFillColor(14, 23, 38);
  doc.rect(0, 0, pageW, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('CORPOREO 3D — INFORME DE FABRICACIÓN FDM', marginX, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(
    `Pieza: ${result.letterName}  |  Fecha: ${new Date().toLocaleDateString('es-AR')}  |  Sistema: ${sysLabel}`,
    marginX,
    18
  );
  doc.setTextColor(25, 32, 42);
  y = 30;

  // 1. General & Printer/Filament
  addSectionTitle('1. CONFIGURACIÓN DE IMPRESORA Y MATERIAL');
  addRow('Impresora seleccionada:', `${printer.name} (${printer.kinematics}, ${printer.enclosureLabel})`);
  addRow('Volumen útil:', `${params.bedWidthMm} × ${params.bedDepthMm} × ${params.maxPrintHeightMm} mm`);
  addRow('Material / Marca:', `${params.printMaterial === 'PLA_PLUS' ? 'PLA Plus' : params.printMaterial} — ${params.filamentBrand}`);
  addRow('Perfil de laminación:', params.slicerProfileName);
  addRow(
    'Extrusión / Capas:',
    `Boquilla Ø${params.nozzleDiameterMm.toFixed(2)} mm · Ancho línea ${params.extrusionWidthMm.toFixed(2)} mm · Capa ${params.layerHeightMm.toFixed(2)} mm`
  );
  addRow('Estructura:', `${params.perimetersCount} perímetros · Relleno ${params.infillPercent}% · Pared ${params.wallThicknessMm.toFixed(2)} mm`);
  addRow(
    'Temperaturas / Velocidad:',
    `Boquilla ${params.nozzleTempC} °C · Cama ${params.bedTempC} °C · Velocidad ${params.printSpeedMmS} mm/s · Acel. ${params.accelerationMmS2} mm/s²`
  );
  addRow('Refrigeración / Retrac.:', `Ventilador ${params.coolingFanPercent}% · Retracción ${params.retractionMm.toFixed(2)} mm`);
  addRow('Fuente especificaciones:', printer.sourceNote);
  y += 2;

  // 2. Tolerances & Independent X/Y/Z Compensation
  addSectionTitle('2. TOLERANCIAS DE ENCASTRE Y COMPENSACIÓN DIMENSIONAL X / Y / Z');
  addRow('Tolerancia impresora (±):', `±${params.printerToleranceMm.toFixed(2)} mm (estimación inicial salvo calibración)`);
  addRow('Holgura Snap-Fit / Guía:', `Snap ${params.snapClearanceMm.toFixed(2)} mm · Guía lat. ${params.guideLateralClearanceMm.toFixed(2)} mm · Axial ${params.guideAxialClearanceMm.toFixed(2)} mm`);
  addRow('Holgura acrílico / Desliz.:', `Acrílico ${params.acrylicLateralClearanceMm.toFixed(2)} mm · Deslizante ${params.slidingClearanceMm.toFixed(2)} mm`);
  addRow(
    'Comp. dimensional X/Y/Z:',
    `X ${params.dimCompXMm >= 0 ? '+' : ''}${params.dimCompXMm.toFixed(2)} mm · Y ${params.dimCompYMm >= 0 ? '+' : ''}${params.dimCompYMm.toFixed(2)} mm · Z ${params.dimCompZMm >= 0 ? '+' : ''}${params.dimCompZMm.toFixed(2)} mm (independiente de holguras)`
  );
  y += 2;

  // 3. Part & Bed Layout Summary
  addSectionTitle('3. RESUMEN GEOMÉTRICO Y DISPOSICIÓN EN CAMA');
  addRow('Dimensiones letra (2D):', `${result.bbox2D.width.toFixed(1)} × ${result.bbox2D.height.toFixed(1)} mm · Profundidad total ${params.totalDepthMm.toFixed(1)} mm`);
  addRow('Retención acrílico:', `${result.acrylicRetentionMode}${result.retainerPartName ? ` (${result.retainerPartName}.stl)` : ''}`);
  addRow(
    'Componentes:',
    `Cuerpo · Base · ${result.retainerPartName ? `${result.retainerPartName} · ` : ''}Acrílico DXF (${result.leds.length} LEDs, ${(result.ledTotalPowerW).toFixed(2)} W @ ${params.ledVoltageV} V)`
  );
  if (layout) {
    addRow(
      'Disposición cama (3MF):',
      `${layout.usedWidthMm.toFixed(1)} × ${layout.usedDepthMm.toFixed(1)} mm (máx. Z ${layout.maxHeightMm.toFixed(1)} mm) · Cabe en cama: ${layout.allFitInBed ? 'SÍ' : 'NO'} · Colisiones: ${layout.hasCollisions ? 'SÍ' : 'NO'}`
    );
    for (const w of layout.warnings) {
      addBullet(w, [160, 70, 20]);
    }
  }
  y += 2;

  // 4. Mechanical Estimates & Orientation Risk
  addSectionTitle('4. EVALUACIÓN MECÁNICA ESTIMADA Y ORIENTACIÓN');
  addRow('Material referencia:', `${mat.source} (incertidumbre: ${mat.uncertaintyLevel.toUpperCase()})`);
  addRow('Orientación Cuerpo:', orientation.recommendedBodyOrientation);
  addRow('Orientación Base:', orientation.recommendedBaseOrientation);
  addRow('Orientación Retenedor:', orientation.recommendedRetainerOrientation);
  addRow('Riesgos estimados:', `Delaminación Z: ${orientation.interlaminarRisk.toUpperCase()} · Warping: ${orientation.warpingRisk.toUpperCase()} · Soportes: ${orientation.supportsRequired ? 'Posiblemente requeridos' : 'No requeridos'}`);
  if (result.mechanicalReport) {
    addRow(
      'Snap-Fit base (estimado):',
      `ε nom. ${result.mechanicalReport.baseTabStrainNominalPct.toFixed(2)}% · ε eff. ${result.mechanicalReport.baseTabStrainEffectivePct.toFixed(2)}% · FS ${result.mechanicalReport.baseTabSafetyFactor.toFixed(2)} · Kt ${result.mechanicalReport.stressConcentrationKt.toFixed(2)}`
    );
  }
  addRow(
    'Estado 3 niveles:',
    `Geométrica: ${(result.virtualAssembly?.geometricStatus ?? result.overallStatus).toUpperCase()} · Mecánica Est.: ${(result.virtualAssembly?.mechanicalStatus ?? result.overallStatus).toUpperCase()} · Física: PENDIENTE DE ENSAYO`
  );
  y += 2;

  // 5. Warnings & Honest Notices
  const notableIssues = result.validationIssues.filter((i) => i.severity !== 'green');
  if (notableIssues.length > 0) {
    addSectionTitle('5. ADVERTENCIAS Y OBSERVACIONES');
    for (const iss of notableIssues.slice(0, 14)) {
      addBullet(
        `[${iss.severity.toUpperCase()}] ${iss.title}: ${iss.detail}`,
        iss.severity === 'red' ? [170, 30, 30] : [140, 85, 10]
      );
    }
    y += 2;
  }

  // 6. Slicer Notice
  addSectionTitle('6. NOTA DE IMPORTACIÓN EN BAMBU STUDIO / ORCASLICER');
  addBullet('PROYECTO.3mf contiene geometría manifold en milímetros, nombres de componentes y posición sin colisiones en la cama.');
  addBullet('PROYECTO.3mf NO incrusta perfiles internos propietarios de corte (temperaturas, velocidades, relleno). Aplica los parámetros desde PERFIL_IMPRESORA.json / PERFIL_MATERIAL.json o este informe.');
  addBullet('Este diseño NO declara ni certifica grado de estanqueidad IP65/IP67.');
  y += 2;

  // 7. Calibration Protocol
  addSectionTitle('7. PROTOCOLO DE CALIBRACIÓN FÍSICA (7 PASOS)');
  for (const step of PHYSICAL_TEST_PROTOCOL) {
    addBullet(step);
  }

  return new Uint8Array(doc.output('arraybuffer'));
}
