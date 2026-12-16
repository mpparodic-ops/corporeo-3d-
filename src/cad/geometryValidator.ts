import type {
  AcrylicRetainerPlacement,
  CorporeoParams,
  DetectedLetter,
  LedPlacement,
  ScrewPlacement,
  SnapTabPlacement,
  TransferableMeshData,
  ValidationIssue,
  ValidationSeverity,
  VirtualAssemblyReport,
} from '../types/corporeo';
import { MATERIAL_SNAP_PROFILES } from '../types/defaults';

export interface ValidationContext {
  letter: DetectedLetter;
  params: CorporeoParams;
  bodyMesh: TransferableMeshData | null;
  baseMesh: TransferableMeshData | null;
  baseExportMesh: TransferableMeshData | null;
  outerRimThicknessMm: number;
  acrylicAreaMm2: number;
  windowAreaMm2: number;
  acrylicSupportAreaMm2: number;
  screws: ScrewPlacement[];
  skippedScrewsCount: number;
  snapTabs: SnapTabPlacement[];
  requestedSnapTabsCount: number;
  acrylicRetainers: AcrylicRetainerPlacement[];
  requestedRetainersCount: number;
  acrylicOuterSkinThicknessMm: number;
  virtualAssembly: VirtualAssemblyReport | null;
  leds: LedPlacement[];
  ledUsableAreaMm2: number;
  cableExitValid: boolean;
  hasOpenContoursInDxf: boolean;
}

/**
 * Validates geometric, manufacturing, snap-fit mechanics, manifold, and 3D-printing constraints.
 */
export function validateLetterGeometry(ctx: ValidationContext): {
  issues: ValidationIssue[];
  overallStatus: ValidationSeverity;
  canExportStl: boolean;
} {
  const issues: ValidationIssue[] = [];
  const { letter, params, bodyMesh, baseMesh, baseExportMesh } = ctx;

  const push = (issue: ValidationIssue) => issues.push(issue);

  // 1. Contours & counterforms
  if (ctx.hasOpenContoursInDxf) {
    push({
      id: 'dxf-open-contours',
      component: 'dxf',
      severity: 'yellow',
      title: 'Contornos abiertos en el DXF',
      detail:
        'El archivo original contiene trazos abiertos que no fueron cerrados automáticamente. Revisa la vista 2D si falta alguna parte.',
    });
  } else {
    push({
      id: 'contours-closed',
      component: 'dxf',
      severity: 'green',
      title: 'Contornos cerrados verificados',
      detail: `${letter.outerContours.length} contorno(s) exterior(es) y ${letter.counterformCount} contraforma(s) preservada(s).`,
    });
  }

  // 2. Wall thickness vs nozzle diameter
  const minPrintableWall = params.nozzleDiameterMm * 2;
  if (params.wallThicknessMm < params.nozzleDiameterMm) {
    push({
      id: 'wall-below-nozzle',
      component: 'cuerpo',
      severity: 'red',
      title: 'Espesor de pared menor al diámetro de boquilla',
      detail: `Pared (${params.wallThicknessMm.toFixed(2)} mm) < boquilla (${params.nozzleDiameterMm.toFixed(2)} mm). Imposible imprimir.`,
    });
  } else if (params.wallThicknessMm < minPrintableWall) {
    push({
      id: 'wall-thin',
      component: 'cuerpo',
      severity: 'yellow',
      title: 'Pared delgada para FDM',
      detail: `Pared de ${params.wallThicknessMm.toFixed(2)} mm; se recomiendan al menos ${minPrintableWall.toFixed(2)} mm (2 perímetros).`,
    });
  } else {
    push({
      id: 'wall-ok',
      component: 'cuerpo',
      severity: 'green',
      title: 'Espesor de pared apto para FDM',
      detail: `Pared de ${params.wallThicknessMm.toFixed(2)} mm (${Math.floor(params.wallThicknessMm / params.nozzleDiameterMm)} perímetros efectivos).`,
    });
  }

  // 3. Interlock & depth budget
  const bodyBackZ = params.totalDepthMm - params.baseThicknessMm;
  const frontBudget = params.acrylicLipHeightMm + params.acrylicRebateDepthMm;
  const cavityDepthMm = bodyBackZ - frontBudget;

  if (bodyBackZ <= params.acrylicLipHeightMm + 1) {
    push({
      id: 'depth-insufficient',
      component: 'cuerpo',
      severity: 'red',
      title: 'Profundidad total insuficiente',
      detail: `La profundidad (${params.totalDepthMm} mm) no alcanza para alojar el labio frontal (${params.acrylicLipHeightMm} mm) y la base (${params.baseThicknessMm} mm).`,
    });
  } else if (params.acrylicRebateDepthMm < params.acrylicThicknessMm) {
    push({
      id: 'rebate-too-shallow',
      component: 'acrilico',
      severity: 'yellow',
      title: 'Rebaje menor al espesor del acrílico',
      detail: `El rebaje (${params.acrylicRebateDepthMm.toFixed(2)} mm) es menor al acrílico (${params.acrylicThicknessMm.toFixed(2)} mm).`,
    });
  }

  if (params.baseThicknessMm < params.layerHeightMm * 4) {
    push({
      id: 'base-too-thin',
      component: 'base',
      severity: 'yellow',
      title: 'Espesor de base muy delgado',
      detail: `Base de ${params.baseThicknessMm.toFixed(2)} mm equivale a pocas capas (${params.layerHeightMm} mm/capa).`,
    });
  }

  if (ctx.outerRimThicknessMm > 0 && ctx.outerRimThicknessMm < params.nozzleDiameterMm * 1.8) {
    push({
      id: 'rim-thin',
      component: 'cuerpo',
      severity: 'yellow',
      title: 'Pestaña receptora trasera delgada',
      detail: `El borde exterior de recepción mide ${ctx.outerRimThicknessMm.toFixed(2)} mm. Aumenta el espesor de pared a >= 2.2 mm para mayor rigidez.`,
    });
  }

  // 4. Acrylic geometry, light window & support step
  if (ctx.acrylicAreaMm2 <= 1) {
    push({
      id: 'acrylic-empty',
      component: 'acrilico',
      severity: 'red',
      title: 'Acrílico inválido o colapsado',
      detail:
        'La letra es demasiado estrecha para el espesor de pared y la holgura lateral configurados; no queda superficie de acrílico.',
    });
  } else if (ctx.windowAreaMm2 <= 1) {
    push({
      id: 'window-collapsed',
      component: 'acrilico',
      severity: 'red',
      title: 'Ventana frontal de iluminación cerrada',
      detail:
        'El espesor de pared más el ancho del escalón superan el ancho del trazo y cierran el paso de luz frontal.',
    });
  } else if (ctx.acrylicSupportAreaMm2 <= 0.5) {
    push({
      id: 'acrylic-no-support',
      component: 'acrilico',
      severity: 'red',
      title: 'Sin superficie de apoyo para el acrílico',
      detail:
        'El escalón frontal no tiene apoyo efectivo. Incrementa el ancho del escalón o reduce la holgura lateral.',
    });
  } else {
    push({
      id: 'acrylic-ok',
      component: 'acrilico',
      severity: 'green',
      title: 'Acrílico y escalón de apoyo válidos',
      detail: `Área de acrílico: ${ctx.acrylicAreaMm2.toFixed(1)} mm², superficie de apoyo frontal: ${ctx.acrylicSupportAreaMm2.toFixed(1)} mm².`,
    });
  }

  // 5. System-specific mechanical joint checks
  if (params.assemblySystem === 'mixed-screws') {
    if (ctx.screws.length === 0) {
      push({
        id: 'screws-none',
        component: 'tornillos',
        severity: 'yellow',
        title: 'Sin alojamientos para tornillos válidos',
        detail:
          'No se encontró espacio suficiente dentro de la cavidad para alojar tornillos con el margen de seguridad requerido.',
      });
    } else {
      push({
        id: 'screws-ok',
        component: 'tornillos',
        severity: 'green',
        title: `${ctx.screws.length} punto(s) de fijación válidos`,
        detail:
          params.fasteningMode === 'radial-perimeter'
            ? `Fijación radial perimetral ${params.screwStandard} sin obstruir el ingreso del acrílico.`
            : `Fijación axial posterior ${params.screwStandard}.`,
      });
    }

    if (params.fasteningMode === 'axial-rear' && ctx.screws.length > 0) {
      push({
        id: 'axial-acrylic-conflict',
        component: 'tornillos',
        severity: 'yellow',
        title: 'Posible interferencia de torretas axiales con ingreso trasero del acrílico',
        detail:
          'En modo axial posterior, las torretas internas sobresalen de la pared trasera. Usa modo "Perimetral al encastre" si el acrílico entra desde atrás.',
      });
    }
  } else {
    // OPCIÓN B — SISTEMA 100% SNAP-FIT
    const mat = MATERIAL_SNAP_PROFILES[params.printMaterial];

    if (params.printMaterial === 'PLA') {
      push({
        id: 'snap-pla-fatigue',
        component: 'impresion',
        severity: 'yellow',
        title: 'PLA presenta fatiga y fluencia lenta en encastres Snap-Fit',
        detail:
          'El PLA es rígido y propenso a fracturarse o perder retención con el tiempo/calor de LEDs. Se recomienda PETG, ASA o ABS para las pestañas flexibles.',
      });
    }

    // Base Snap-Fit Tabs
    if (ctx.snapTabs.length === 0) {
      push({
        id: 'snap-tabs-none',
        component: 'pestanas',
        severity: 'red',
        title: 'Sin pestañas Snap-Fit viables en el perímetro',
        detail:
          'La geometría de la letra es demasiado estrecha o con esquinas muy próximas para alojar pestañas flexibles con espacio de flexión. Reduce el ancho/espesor de pestaña o la distancia a esquinas.',
      });
    } else if (ctx.snapTabs.length < ctx.requestedSnapTabsCount) {
      push({
        id: 'snap-tabs-partial',
        component: 'pestanas',
        severity: 'yellow',
        title: `${ctx.snapTabs.length} de ${ctx.requestedSnapTabsCount} pestañas Snap-Fit ubicadas`,
        detail:
          'Se omitieron ubicaciones en zonas estrechas, esquinas o radios cerrados para evitar rigidez excesiva o interferencia entre paredes.',
      });
    } else {
      push({
        id: 'snap-tabs-ok',
        component: 'pestanas',
        severity: 'green',
        title: `${ctx.snapTabs.length} pestañas Snap-Fit distribuidas`,
        detail: `Adaptadas a tramos rectos y curvos · Altura de retención ${params.snapRetentionHeightMm.toFixed(2)} mm · Alojamiento ${params.snapPocketDepthMm.toFixed(2)} mm.`,
      });
    }

    // Mechanical strain check on Base tabs
    const maxTabStrain = ctx.snapTabs.reduce((m, t) => Math.max(m, t.strainPercent), 0);
    if (ctx.snapTabs.length > 0) {
      if (maxTabStrain > mat.fractureStrainPercent) {
        push({
          id: 'snap-strain-fracture',
          component: 'pestanas',
          severity: 'red',
          title: 'Riesgo de rotura en pestañas de la base',
          detail: `Deformación calculada (${maxTabStrain.toFixed(2)}%) supera el límite de fractura de ${params.printMaterial} (${mat.fractureStrainPercent}%). Aumenta longitud de pestaña, reduce espesor o reduce altura de retención.`,
        });
      } else if (maxTabStrain > mat.allowableStrainPercent) {
        push({
          id: 'snap-strain-yield',
          component: 'pestanas',
          severity: 'yellow',
          title: 'Pestañas muy exigidas (deformación plástica / fatiga)',
          detail: `Deformación (${maxTabStrain.toFixed(2)}%) excede el rango elástico seguro de ${params.printMaterial} (${mat.allowableStrainPercent}%).`,
        });
      } else {
        push({
          id: 'snap-strain-ok',
          component: 'pestanas',
          severity: 'green',
          title: 'Flexión elástica de pestañas dentro del rango seguro',
          detail: `Deformación máx. ${maxTabStrain.toFixed(2)}% ≤ límite elástico ${params.printMaterial} (${mat.allowableStrainPercent}%).`,
        });
      }
    }

    if (params.snapTabThicknessMm < params.nozzleDiameterMm * 1.8) {
      push({
        id: 'snap-tab-too-thin',
        component: 'pestanas',
        severity: 'yellow',
        title: 'Espesor de pestaña delgado para boquilla',
        detail: `Espesor ${params.snapTabThicknessMm.toFixed(2)} mm (< 2 perímetros de ${params.nozzleDiameterMm} mm).`,
      });
    }

    if (params.snapEntryAngleDeg > 52) {
      push({
        id: 'snap-entry-steep',
        component: 'pestanas',
        severity: 'yellow',
        title: 'Ángulo de entrada muy pronunciado',
        detail: `Ángulo de entrada de ${params.snapEntryAngleDeg}° aumenta la fuerza necesaria al insertar la base (recomendado 25°–40°).`,
      });
    }

    if (params.snapPocketDepthMm >= params.wallThicknessMm - 0.3) {
      push({
        id: 'snap-pocket-through',
        component: 'alojamientos',
        severity: 'yellow',
        title: 'Alojamiento pasante / pared exterior muy fina',
        detail: `La profundidad de alojamiento (${params.snapPocketDepthMm.toFixed(2)} mm) alcanza casi todo el espesor de pared (${params.wallThicknessMm.toFixed(2)} mm) creando ventana visible al exterior.`,
      });
    }

    // Acrylic Retainers checks
    if (ctx.acrylicRetainers.length === 0) {
      push({
        id: 'acrylic-retainers-none',
        component: 'retenedores',
        severity: 'red',
        title: 'Sin retenedores elásticos viables para el acrílico',
        detail:
          'No hay espacio axial o perimetral suficiente para los retenedores del acrílico. Aumenta la profundidad total o reduce la longitud de retenedores.',
      });
    } else if (ctx.acrylicRetainers.length < ctx.requestedRetainersCount) {
      push({
        id: 'acrylic-retainers-partial',
        component: 'retenedores',
        severity: 'yellow',
        title: `${ctx.acrylicRetainers.length} de ${ctx.requestedRetainersCount} retenedores de acrílico colocados`,
        detail:
          'Cantidad ajustada automáticamente para no invadir contraformas ni esquinas cerradas.',
      });
    } else {
      push({
        id: 'acrylic-retainers-ok',
        component: 'retenedores',
        severity: 'green',
        title: `${ctx.acrylicRetainers.length} retenedores elásticos de acrílico`,
        detail: `Acrílico entra rígido desde atrás; las pestañas del cuerpo flexionan hacia las ranuras de liberación (${params.acrylicReleaseDepthMm.toFixed(2)} mm).`,
      });
    }

    if (ctx.acrylicOuterSkinThicknessMm < 0.35) {
      push({
        id: 'acrylic-skin-critical',
        component: 'retenedores',
        severity: 'red',
        title: 'Ranura de liberación perfora pared exterior',
        detail: `Pared restante detrás del retenedor (${ctx.acrylicOuterSkinThicknessMm.toFixed(2)} mm) es crítica. Aumenta espesor de pared o reduce espesor/liberación del retenedor.`,
      });
    } else if (ctx.acrylicOuterSkinThicknessMm < params.nozzleDiameterMm * 1.9) {
      push({
        id: 'acrylic-skin-thin',
        component: 'retenedores',
        severity: 'yellow',
        title: 'Pared exterior delgada en zona de retenedores',
        detail: `Quedan ${ctx.acrylicOuterSkinThicknessMm.toFixed(2)} mm detrás de la ranura de liberación. Para mayor opacidad LED se sugiere pared ≥ ${(params.acrylicRetainerThicknessMm + params.acrylicReleaseDepthMm + params.nozzleDiameterMm * 2).toFixed(1)} mm.`,
      });
    }

    // Virtual assembly checks summary (any red check blocks STL export)
    if (ctx.virtualAssembly) {
      for (const chk of ctx.virtualAssembly.checks) {
        if (!chk.passed && chk.severity === 'red') {
          push({
            id: chk.id,
            component: 'general',
            severity: 'red',
            title: `Falla prueba virtual: ${chk.label}`,
            detail: chk.detail,
          });
        }
      }
    }
  }

  // 6. LEDs & cable exit
  if (cavityDepthMm < params.ledHeightMm + 2) {
    push({
      id: 'led-depth-low',
      component: 'leds',
      severity: 'yellow',
      title: 'Cámara óptica justa para módulos LED',
      detail: `Espacio libre entre acrílico y base (${cavityDepthMm.toFixed(1)} mm) es ajustado para módulos de ${params.ledHeightMm.toFixed(1)} mm (riesgo de puntos calientes de luz).`,
    });
  }

  if (ctx.leds.length === 0) {
    push({
      id: 'leds-zero',
      component: 'leds',
      severity: 'yellow',
      title: 'Ningún módulo LED cabe en el área útil',
      detail: `Área útil interior: ${ctx.ledUsableAreaMm2.toFixed(1)} mm². Reduce las dimensiones del módulo o el margen respecto a paredes.`,
    });
  } else {
    push({
      id: 'leds-ok',
      component: 'leds',
      severity: 'green',
      title: `${ctx.leds.length} módulo(s) LED distribuidos`,
      detail: `Consumo estimado: ${(ctx.leds.length * params.ledPowerW).toFixed(2)} W a ${params.ledVoltageV} V.`,
    });
  }

  if (params.cableExitZone !== 'none' && params.cableHoleDiameterMm > 0.5 && !ctx.cableExitValid) {
    push({
      id: 'cable-exit-invalid',
      component: 'base',
      severity: 'yellow',
      title: 'Sin espacio seguro para salida de cable',
      detail: `No se pudo perforar salida de Ø${params.cableHoleDiameterMm} mm en la zona "${params.cableExitZone}" sin invadir paredes o fijaciones.`,
    });
  }

  // 7. Manifold & mesh integrity checks (CRITICAL for STL export)
  const checkMesh = (mesh: TransferableMeshData | null, comp: 'cuerpo' | 'base', label: string) => {
    if (!mesh || mesh.triangleCount === 0) {
      push({
        id: `${comp}-empty`,
        component: comp,
        severity: 'red',
        title: `${label} no generado`,
        detail: `No se pudo construir un sólido cerrado para ${label}. Revisa los espesores y la geometría DXF.`,
      });
      return;
    }
    if (!mesh.isManifold || mesh.status !== 'NoError') {
      push({
        id: `${comp}-not-manifold`,
        component: comp,
        severity: 'red',
        title: `${label} no es manifold`,
        detail: `Estado Manifold: ${mesh.status}. No se permite exportar STL defectuoso.`,
      });
      return;
    }
    if (mesh.volumeMm3 <= 0) {
      push({
        id: `${comp}-zero-vol`,
        component: comp,
        severity: 'red',
        title: `${label} con volumen nulo o negativo`,
        detail: `Volumen calculado: ${mesh.volumeMm3.toFixed(3)} mm³.`,
      });
      return;
    }
    if (mesh.degenerateTriangles > 0 || mesh.invertedNormals > 0) {
      push({
        id: `${comp}-mesh-warnings`,
        component: comp,
        severity: 'yellow',
        title: `Triángulos degenerados o normales en ${label}`,
        detail: `Degenerados: ${mesh.degenerateTriangles}, Normales inconsistentes: ${mesh.invertedNormals}.`,
      });
    } else {
      push({
        id: `${comp}-manifold-ok`,
        component: comp,
        severity: 'green',
        title: `${label} manifold válido`,
        detail: `${mesh.triangleCount.toLocaleString()} triángulos · Volumen ${(mesh.volumeMm3 / 1000).toFixed(2)} cm³.`,
      });
    }
  };

  checkMesh(bodyMesh, 'cuerpo', 'Cuerpo perimetral');
  checkMesh(baseMesh, 'base', 'Base posterior');

  // 8. 3D Printer Bed Fit Check
  const checkBed = (mesh: TransferableMeshData | null, label: string) => {
    if (!mesh || mesh.triangleCount === 0) return;
    const [sx, sy, sz] = mesh.bbox.size;
    const fitsXYNormal = sx <= params.bedWidthMm && sy <= params.bedDepthMm;
    const fitsXYRotated = sy <= params.bedWidthMm && sx <= params.bedDepthMm;
    const fitsZ = sz <= params.maxPrintHeightMm;

    if ((!fitsXYNormal && !fitsXYRotated) || !fitsZ) {
      push({
        id: `bed-overflow-${label}`,
        component: 'impresion',
        severity: 'yellow',
        title: `${label} excede el volumen de impresión`,
        detail: `Pieza: ${sx.toFixed(1)}×${sy.toFixed(1)}×${sz.toFixed(1)} mm · Cama: ${params.bedWidthMm}×${params.bedDepthMm}×${params.maxPrintHeightMm} mm. Reduce la altura de letra o divide en tu laminador.`,
      });
    }
  };

  checkBed(bodyMesh, 'Cuerpo');
  checkBed(baseExportMesh ?? baseMesh, 'Base');

  const hasRed = issues.some((i) => i.severity === 'red');
  const hasYellow = issues.some((i) => i.severity === 'yellow');
  const overallStatus: ValidationSeverity = hasRed ? 'red' : hasYellow ? 'yellow' : 'green';

  return {
    issues,
    overallStatus,
    canExportStl: !hasRed && Boolean(bodyMesh?.isManifold) && Boolean(baseMesh?.isManifold),
  };
}
