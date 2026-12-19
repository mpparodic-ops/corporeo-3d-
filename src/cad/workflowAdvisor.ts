import type { CorporeoParams, DxfParseResult, GeneratedLetterResult } from '../types/corporeo';
import type { WorkspaceMode } from '../types/studio';

export interface WorkflowSuggestion {
  id: string;
  title: string;
  reason: string;
  actionLabel: string;
  severity: 'info' | 'warn' | 'tip';
  sourceRule: string;
  patch?: Partial<CorporeoParams>;
  targetMode?: WorkspaceMode;
  sampleId?: string;
}

/**
 * Pure deterministic local rule engine that inspects the current CAD project state
 * and proposes transparent, reversible workflow optimizations.
 * Runs 100% locally in the browser (no external AI/API calls).
 */
export function buildWorkflowSuggestions(
  dxfResult: DxfParseResult | null,
  generated: GeneratedLetterResult | null,
  params: CorporeoParams
): WorkflowSuggestion[] {
  const suggestions: WorkflowSuggestion[] = [];

  if (!dxfResult || dxfResult.letters.length === 0) {
    suggestions.push({
      id: 'load-sample-b',
      title: 'Probar con la letra B (curvas + contraformas)',
      reason:
        'Aún no hay un archivo DXF cargado. Cargar una muestra permite inspeccionar sólidos Manifold, LEDs y la animación de montaje al instante.',
      actionLabel: 'Cargar Letra B',
      severity: 'info',
      sourceRule: 'sin-proyecto',
      sampleId: 'sample-b',
      targetMode: 'cad',
    });
    suggestions.push({
      id: 'load-sample-sol',
      title: 'Explorar palabra completa (SOL)',
      reason:
        'Ideal para verificar la detección automática de múltiples letras y la exportación en lote por carpeta.',
      actionLabel: 'Cargar SOL',
      severity: 'tip',
      sourceRule: 'demo-multiletra',
      sampleId: 'sample-sol',
      targetMode: 'cad',
    });
    return suggestions;
  }

  // 1. Check snap-fit material fatigue risk (PLA is brittle under repeated flex)
  if (
    (params.assemblySystem === 'snap-fit' || params.assemblySystem === 'hybrid') &&
    params.printMaterial === 'PLA'
  ) {
    suggestions.push({
      id: 'snap-prefer-petg',
      title: 'Usar PETG para encastres flexibles Snap-Fit',
      reason:
        'El material actual es PLA (más rígido y propenso a fatiga en lengüetas). PETG ofrece mayor elongación elástica y mejor retención en desmontajes.',
      actionLabel: 'Cambiar a PETG',
      severity: 'warn',
      sourceRule: 'regla-material-snap',
      patch: {
        printMaterial: 'PETG',
        nozzleTempC: 245,
        bedTempC: 75,
        coolingFanPercent: 45,
      },
    });
  }

  // 2. Check bed overflow vs configured printer
  if (generated) {
    const exceedsW = generated.bbox2D.width > params.bedWidthMm - 8;
    const exceedsH = generated.bbox2D.height > params.bedDepthMm - 8;
    if ((exceedsW || exceedsH) && params.printerModel === 'bambu-p1s') {
      suggestions.push({
        id: 'switch-neptune-bed',
        title: 'Cambiar a Elegoo Neptune 4 Plus (cama 320×320 mm)',
        reason: `La letra actual mide ${generated.bbox2D.width.toFixed(0)}×${generated.bbox2D.height.toFixed(0)} mm y se acerca o excede la cama útil de la Bambu Lab P1S (${params.bedWidthMm}×${params.bedDepthMm} mm).`,
        actionLabel: 'Usar Neptune 4 Plus',
        severity: 'warn',
        sourceRule: 'regla-volumen-cama',
        patch: {
          printerModel: 'elegoo-neptune-4-plus',
          bedWidthMm: 320,
          bedDepthMm: 320,
          maxPrintHeightMm: 385,
        },
        targetMode: 'manufacturing',
      });
    }
  }

  // 3. Check exterior protection without gasket
  if (params.environmentMode === 'exterior-rain' && params.gasketType === 'none') {
    suggestions.push({
      id: 'add-silicone-gasket',
      title: 'Activar burlete de silicona para exterior expuesto',
      reason:
        'El modo está configurado en exterior con lluvia, pero no hay junta de sellado seleccionada.',
      actionLabel: 'Activar silicona',
      severity: 'warn',
      sourceRule: 'regla-sellado-exterior',
      patch: { gasketType: 'silicone-cord' },
    });
  }

  // 4. Open contours hint
  if (dxfResult.openChains.length > 0 && params.autoCloseGapMm <= 0) {
    suggestions.push({
      id: 'close-small-gaps',
      title: 'Cerrar micro-aberturas del DXF automáticamente',
      reason: `Se detectaron ${dxfResult.openChains.length} cadena(s) abierta(s). Una tolerancia de cierre de 0.8 mm suele recuperar contornos vectoriales casi cerrados.`,
      actionLabel: 'Probar cierre 0.8 mm',
      severity: 'info',
      sourceRule: 'regla-contornos-abiertos',
      patch: { autoCloseGapMm: 0.8 },
    });
  }

  // 5. Suggest presentation & assembly animation once valid geometry exists
  if (generated && generated.bodyMesh && generated.bodyMesh.triangleCount > 0) {
    suggestions.push({
      id: 'open-studio-presentation',
      title: 'Revisar render PBR y secuencia de montaje',
      reason: `La letra ${generated.letterName} tiene sólidos válidos (${generated.leds.length} LED(s)). Podés presentar el producto terminado o revisar el armado paso a paso.`,
      actionLabel: 'Abrir Presentación',
      severity: 'tip',
      sourceRule: 'regla-modelo-listo',
      targetMode: 'studio',
    });
  }

  return suggestions.slice(0, 4);
}
