import type {
  AcrylicRetainerPlacement,
  CorporeoParams,
  DetectedLetter,
  LedPlacement,
  MechanicalEvaluationReport,
  ScrewPlacement,
  SnapTabPlacement,
  ThicknessMeasurement,
  TransferableMeshData,
  ValidationIssue,
  ValidationSeverity,
  VirtualAssemblyReport,
} from '../types/corporeo';
import { MATERIAL_ENGINEERING_PROFILES, PRINTER_HARDWARE_SPECS } from './materialProfiles';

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
  thicknessMeasurements: ThicknessMeasurement[];
  mechanicalReport: MechanicalEvaluationReport | null;
  virtualAssembly: VirtualAssemblyReport | null;
  leds: LedPlacement[];
  ledUsableAreaMm2: number;
  cableExitValid: boolean;
  hasOpenContoursInDxf: boolean;
}

/**
 * Validates geometric, manufacturing, snap-fit mechanics, residual wall thickness,
 * anisotropy, manifold integrity, and 3D-printing constraints.
 * Clearly separates Geometric / Mechanical Estimated / Physical Pending statuses.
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
      category: 'geometric',
      severity: 'yellow',
      title: 'Contornos abiertos en el DXF',
      detail:
        'El archivo original contiene trazos abiertos que no fueron cerrados automáticamente. Revisa la vista 2D si falta alguna parte.',
      confidence: 'alta',
    });
  } else {
    push({
      id: 'contours-closed',
      component: 'dxf',
      category: 'geometric',
      severity: 'green',
      title: 'Contornos cerrados verificados',
      detail: `${letter.outerContours.length} contorno(s) exterior(es) y ${letter.counterformCount} contraforma(s) preservada(s).`,
      confidence: 'alta',
    });
  }

  // 2. Wall thickness vs nozzle diameter
  const minPrintableWall = params.nozzleDiameterMm * 2;
  if (params.wallThicknessMm < params.nozzleDiameterMm) {
    push({
      id: 'wall-below-nozzle',
      component: 'cuerpo',
      category: 'geometric',
      severity: 'red',
      title: 'Espesor de pared menor al diámetro de boquilla',
      detail: `Pared (${params.wallThicknessMm.toFixed(2)} mm) < boquilla (${params.nozzleDiameterMm.toFixed(2)} mm). Imposible imprimir.`,
      measured: `${params.wallThicknessMm.toFixed(2)} mm`,
      required: `≥ ${params.nozzleDiameterMm.toFixed(2)} mm`,
      confidence: 'alta',
    });
  } else if (params.wallThicknessMm < minPrintableWall) {
    push({
      id: 'wall-thin',
      component: 'cuerpo',
      category: 'geometric',
      severity: 'yellow',
      title: 'Pared delgada para FDM',
      detail: `Pared de ${params.wallThicknessMm.toFixed(2)} mm; se recomiendan al menos ${minPrintableWall.toFixed(2)} mm (2 perímetros).`,
      measured: `${params.wallThicknessMm.toFixed(2)} mm`,
      required: `≥ ${minPrintableWall.toFixed(2)} mm`,
      confidence: 'alta',
    });
  } else {
    push({
      id: 'wall-ok',
      component: 'cuerpo',
      category: 'geometric',
      severity: 'green',
      title: 'Espesor de pared apto para FDM',
      detail: `Pared de ${params.wallThicknessMm.toFixed(2)} mm (${Math.floor(params.wallThicknessMm / params.nozzleDiameterMm)} perímetros efectivos).`,
      confidence: 'alta',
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
      category: 'geometric',
      severity: 'red',
      title: 'Profundidad total insuficiente',
      detail: `La profundidad (${params.totalDepthMm} mm) no alcanza para alojar el labio frontal (${params.acrylicLipHeightMm} mm) y la base (${params.baseThicknessMm} mm).`,
      confidence: 'alta',
    });
  } else if (params.acrylicRebateDepthMm < params.acrylicThicknessMm) {
    push({
      id: 'rebate-too-shallow',
      component: 'acrilico',
      category: 'geometric',
      severity: 'yellow',
      title: 'Rebaje menor al espesor del acrílico',
      detail: `El rebaje (${params.acrylicRebateDepthMm.toFixed(2)} mm) es menor al acrílico (${params.acrylicThicknessMm.toFixed(2)} mm).`,
      confidence: 'alta',
    });
  }

  if (params.baseThicknessMm < params.layerHeightMm * 4) {
    push({
      id: 'base-too-thin',
      component: 'base',
      category: 'geometric',
      severity: 'yellow',
      title: 'Espesor de base muy delgado',
      detail: `Base de ${params.baseThicknessMm.toFixed(2)} mm equivale a pocas capas (${params.layerHeightMm} mm/capa).`,
      confidence: 'alta',
    });
  }

  if (ctx.outerRimThicknessMm > 0 && ctx.outerRimThicknessMm < params.nozzleDiameterMm * 1.8) {
    push({
      id: 'rim-thin',
      component: 'cuerpo',
      category: 'geometric',
      severity: 'yellow',
      title: 'Pestaña receptora trasera delgada',
      detail: `El borde exterior de recepción mide ${ctx.outerRimThicknessMm.toFixed(2)} mm. Aumenta el espesor de pared a >= 2.2 mm para mayor rigidez.`,
      measured: `${ctx.outerRimThicknessMm.toFixed(2)} mm`,
      required: `≥ ${(params.nozzleDiameterMm * 1.8).toFixed(2)} mm`,
      confidence: 'alta',
    });
  }

  // 4. Acrylic geometry, light window & support step
  if (ctx.acrylicAreaMm2 <= 1) {
    push({
      id: 'acrylic-empty',
      component: 'acrilico',
      category: 'geometric',
      severity: 'red',
      title: 'Acrílico inválido o colapsado',
      detail:
        'La letra es demasiado estrecha para el espesor de pared y la holgura lateral configurados; no queda superficie de acrílico.',
      confidence: 'alta',
    });
  } else if (ctx.windowAreaMm2 <= 1) {
    push({
      id: 'window-collapsed',
      component: 'acrilico',
      category: 'geometric',
      severity: 'red',
      title: 'Ventana frontal de iluminación cerrada',
      detail:
        'El espesor de pared más el ancho del escalón superan el ancho del trazo y cierran el paso de luz frontal.',
      confidence: 'alta',
    });
  } else if (ctx.acrylicSupportAreaMm2 <= 0.5) {
    push({
      id: 'acrylic-no-support',
      component: 'acrilico',
      category: 'geometric',
      severity: 'red',
      title: 'Sin superficie de apoyo para el acrílico',
      detail:
        'El escalón frontal no tiene apoyo efectivo. Incrementa el ancho del escalón o reduce la holgura lateral.',
      confidence: 'alta',
    });
  } else {
    push({
      id: 'acrylic-ok',
      component: 'acrilico',
      category: 'geometric',
      severity: 'green',
      title: 'Acrílico y escalón de apoyo válidos',
      detail: `Área de acrílico: ${ctx.acrylicAreaMm2.toFixed(1)} mm², superficie de apoyo frontal: ${ctx.acrylicSupportAreaMm2.toFixed(1)} mm².`,
      confidence: 'alta',
    });
  }

  // 5. System-specific mechanical joint checks
  const isSnapFamily = params.assemblySystem === 'snap-fit' || params.assemblySystem === 'hybrid';
  if (params.assemblySystem === 'mixed-screws' || params.assemblySystem === 'hybrid') {
    if (ctx.screws.length === 0) {
      push({
        id: 'screws-none',
        component: 'tornillos',
        category: 'geometric',
        severity: 'yellow',
        title: 'Sin alojamientos para tornillos válidos',
        detail:
          'No se encontró espacio suficiente dentro de la cavidad para alojar tornillos con el margen de seguridad requerido.',
        confidence: 'alta',
      });
    } else {
      push({
        id: 'screws-ok',
        component: 'tornillos',
        category: 'geometric',
        severity: 'green',
        title: `${ctx.screws.length} punto(s) de fijación ${params.assemblySystem === 'hybrid' ? 'de seguridad (híbrido)' : 'válidos'}`,
        detail:
          params.fasteningMode === 'radial-perimeter' || params.assemblySystem === 'hybrid'
            ? `Fijación radial perimetral ${params.screwStandard} sin obstruir el ingreso del acrílico.`
            : `Fijación axial posterior ${params.screwStandard}.`,
        confidence: 'alta',
      });
    }

    if (params.assemblySystem === 'mixed-screws' && params.fasteningMode === 'axial-rear' && ctx.screws.length > 0) {
      push({
        id: 'axial-acrylic-conflict',
        component: 'tornillos',
        category: 'geometric',
        severity: 'yellow',
        title: 'Posible interferencia de torretas axiales con ingreso trasero del acrílico',
        detail:
          'En modo axial posterior, las torretas internas sobresalen de la pared trasera. Usa modo "Perimetral al encastre" si el acrílico entra desde atrás.',
        confidence: 'alta',
      });
    }
  }

  if (isSnapFamily) {
    const mat = MATERIAL_ENGINEERING_PROFILES[params.printMaterial];

    if (params.printMaterial === 'PLA') {
      push({
        id: 'snap-pla-fatigue',
        component: 'impresion',
        category: 'mechanical',
        severity: 'yellow',
        title: 'PLA presenta fatiga y fluencia lenta en encastres Snap-Fit',
        detail:
          'El PLA es rígido y propenso a fracturarse o perder retención con el tiempo/calor de LEDs. Se recomienda PETG, ASA o ABS para las pestañas flexibles.',
        recommendation: 'Cambiar a PETG (interior) o ASA (exterior), o usar retenedor independiente en plano XY.',
        confidence: 'media',
      });
    } else if (params.printMaterial === 'PLA_PLUS') {
      push({
        id: 'snap-pla-plus-brand',
        component: 'impresion',
        category: 'mechanical',
        severity: 'yellow',
        title: 'PLA Plus varía ampliamente según marca en encastres Snap-Fit',
        detail:
          'El PLA+ mejora ligeramente frente a PLA estándar, pero su módulo elástico y HDT cambian según fabricante. Vigila el calor de LEDs (> 45 °C).',
        recommendation: 'Validar flexibilidad y retención con PROBETAS_CALIBRACION.stl del mismo carrete.',
        confidence: 'baja',
      });
    }

    // Base Snap-Fit Tabs
    if (ctx.snapTabs.length === 0) {
      push({
        id: 'snap-tabs-none',
        component: 'pestanas',
        category: 'geometric',
        severity: 'red',
        title: 'Sin pestañas Snap-Fit viables en el perímetro',
        detail:
          'La geometría de la letra es demasiado estrecha o con esquinas muy próximas para alojar pestañas flexibles con espacio de flexión. Reduce el ancho/espesor de pestaña o la distancia a esquinas.',
        confidence: 'alta',
      });
    } else if (ctx.snapTabs.length < ctx.requestedSnapTabsCount) {
      push({
        id: 'snap-tabs-partial',
        component: 'pestanas',
        category: 'geometric',
        severity: 'yellow',
        title: `${ctx.snapTabs.length} de ${ctx.requestedSnapTabsCount} pestañas Snap-Fit ubicadas`,
        detail:
          'Se omitieron ubicaciones en zonas estrechas, esquinas o radios cerrados para evitar rigidez excesiva o interferencia entre paredes.',
        confidence: 'alta',
      });
    } else {
      push({
        id: 'snap-tabs-ok',
        component: 'pestanas',
        category: 'geometric',
        severity: 'green',
        title: `${ctx.snapTabs.length} pestañas Snap-Fit ahusadas distribuidas`,
        detail: `Equilibrio espacial · Raíz ${params.snapRootTaperRatio.toFixed(2)}× · Altura retención ${params.snapRetentionHeightMm.toFixed(2)} mm · Muescas de liberación integradas.`,
        confidence: 'alta',
      });
    }

    // Mechanical strain & anisotropy check on Base tabs
    const maxTabStrain = ctx.snapTabs.reduce((m, t) => Math.max(m, t.effectiveStrainPercent), 0);
    const minSF = ctx.snapTabs.reduce((m, t) => Math.min(m, t.safetyFactor), 99);
    if (ctx.snapTabs.length > 0) {
      if (maxTabStrain > mat.fractureStrainPercent) {
        push({
          id: 'snap-strain-fracture',
          component: 'pestanas',
          category: 'mechanical',
          severity: 'red',
          title: 'Riesgo crítico de rotura en pestañas de la base',
          detail: `Deformación efectiva (${maxTabStrain.toFixed(2)}%, incl. Kt y ahusamiento) supera el límite de fractura de ${params.printMaterial} (${mat.fractureStrainPercent}%). Aumenta longitud, reduce espesor o traba.`,
          measured: `${maxTabStrain.toFixed(2)}%`,
          required: `≤ ${mat.fractureStrainPercent}%`,
          confidence: mat.uncertaintyLevel === 'media' ? 'media' : 'baja',
        });
      } else if (maxTabStrain > mat.allowableStrainPercent || minSF < 1.0) {
        push({
          id: 'snap-strain-yield',
          component: 'pestanas',
          category: 'mechanical',
          severity: 'yellow',
          title: 'Pestañas muy exigidas (deformación plástica / fatiga FDM)',
          detail: `Deformación efectiva (${maxTabStrain.toFixed(2)}%) o FS=${minSF.toFixed(2)} fuera del rango seguro de ${params.printMaterial} (${mat.allowableStrainPercent}%).`,
          measured: `ε=${maxTabStrain.toFixed(2)}% · FS=${minSF.toFixed(2)}`,
          required: `ε ≤ ${mat.allowableStrainPercent}% · FS ≥ ${params.safetyFactorTarget}`,
          confidence: mat.uncertaintyLevel === 'media' ? 'media' : 'baja',
        });
      } else {
        push({
          id: 'snap-strain-ok',
          component: 'pestanas',
          category: 'mechanical',
          severity: 'green',
          title: 'Flexión elástica estimada dentro de rango seguro',
          detail: `Deformación efectiva máx. ${maxTabStrain.toFixed(2)}% ≤ ${mat.allowableStrainPercent}% (FS=${minSF.toFixed(2)}). Estimación teórica pendiente de ensayo físico.`,
          confidence: mat.uncertaintyLevel === 'media' ? 'media' : 'baja',
        });
      }
    }

    if (params.snapTabThicknessMm < params.nozzleDiameterMm * 1.8) {
      push({
        id: 'snap-tab-too-thin',
        component: 'pestanas',
        category: 'geometric',
        severity: 'yellow',
        title: 'Espesor de pestaña delgado para boquilla',
        detail: `Espesor ${params.snapTabThicknessMm.toFixed(2)} mm (< 2 perímetros de ${params.nozzleDiameterMm} mm).`,
        confidence: 'alta',
      });
    }

    if (params.snapEntryAngleDeg > 52) {
      push({
        id: 'snap-entry-steep',
        component: 'pestanas',
        category: 'mechanical',
        severity: 'yellow',
        title: 'Ángulo de entrada muy pronunciado',
        detail: `Ángulo de entrada de ${params.snapEntryAngleDeg}° aumenta la fuerza necesaria al insertar la base (recomendado 25°–40°).`,
        confidence: 'media',
      });
    }

    if (params.snapPocketDepthMm >= params.wallThicknessMm - 0.3) {
      push({
        id: 'snap-pocket-through',
        component: 'alojamientos',
        category: 'geometric',
        severity: 'yellow',
        title: 'Alojamiento pasante / pared exterior muy fina',
        detail: `La profundidad de alojamiento (${params.snapPocketDepthMm.toFixed(2)} mm) alcanza casi todo el espesor de pared (${params.wallThicknessMm.toFixed(2)} mm) creando ventana visible al exterior.`,
        confidence: 'alta',
      });
    }

    // Acrylic Retainers checks
    if (ctx.acrylicRetainers.length === 0) {
      push({
        id: 'acrylic-retainers-none',
        component: 'retenedores',
        category: 'geometric',
        severity: 'red',
        title: 'Sin retenedores viables para el acrílico',
        detail:
          'No hay espacio axial o perimetral suficiente para retener el acrílico. Aumenta la profundidad total o reduce la longitud/espesor del retenedor.',
        confidence: 'alta',
      });
    } else if (ctx.acrylicRetainers.length < ctx.requestedRetainersCount) {
      push({
        id: 'acrylic-retainers-partial',
        component: 'retenedores',
        category: 'geometric',
        severity: 'yellow',
        title: `${ctx.acrylicRetainers.length} de ${ctx.requestedRetainersCount} puntos de retención colocados`,
        detail: 'Cantidad ajustada automáticamente para no invadir contraformas ni esquinas cerradas.',
        confidence: 'alta',
      });
    } else {
      const modeDesc =
        params.acrylicRetentionMode === 'retaining-frame'
          ? 'Marco independiente RETENEDOR.stl (impreso plano en XY, reutilizable)'
          : params.acrylicRetentionMode === 'segmented-retainers'
            ? 'Retenedores segmentados COMPONENTES_AUXILIARES.stl (planos en XY)'
            : `Clips integrados con ranuras de liberación (${params.acrylicReleaseDepthMm.toFixed(2)} mm)`;
      push({
        id: 'acrylic-retainers-ok',
        component: 'retenedores',
        category: 'geometric',
        severity: 'green',
        title: `${ctx.acrylicRetainers.length} punto(s) de retención de acrílico`,
        detail: modeDesc,
        confidence: 'alta',
      });
    }

    if (ctx.acrylicOuterSkinThicknessMm < 0.35) {
      push({
        id: 'acrylic-skin-critical',
        component: 'retenedores',
        category: 'geometric',
        severity: 'red',
        title: 'Ranura de liberación perfora pared exterior',
        detail: `Pared restante detrás del retenedor (${ctx.acrylicOuterSkinThicknessMm.toFixed(2)} mm) es crítica. Aumenta espesor de pared o usa Marco Retenedor independiente.`,
        measured: `${ctx.acrylicOuterSkinThicknessMm.toFixed(2)} mm`,
        required: `≥ 0.65 mm`,
        confidence: 'alta',
      });
    } else if (ctx.acrylicOuterSkinThicknessMm < params.nozzleDiameterMm * 1.9) {
      push({
        id: 'acrylic-skin-thin',
        component: 'retenedores',
        category: 'geometric',
        severity: 'yellow',
        title: 'Pared exterior delgada en zona de retenedores',
        detail: `Quedan ${ctx.acrylicOuterSkinThicknessMm.toFixed(2)} mm detrás de la ranura. Sugerido: aumentar pared o usar RETENEDOR.stl independiente.`,
        measured: `${ctx.acrylicOuterSkinThicknessMm.toFixed(2)} mm`,
        required: `≥ ${(params.nozzleDiameterMm * 2).toFixed(2)} mm`,
        confidence: 'alta',
      });
    }

    // Virtual assembly checks summary (any red check blocks STL export)
    if (ctx.virtualAssembly) {
      for (const chk of ctx.virtualAssembly.checks) {
        if (!chk.passed && chk.severity === 'red') {
          push({
            id: chk.id,
            component: 'general',
            category: chk.category,
            severity: 'red',
            title: `Falla prueba virtual: ${chk.label}`,
            detail: chk.detail,
            measured: chk.measured,
            required: chk.required,
            recommendation: chk.recommendation,
            confidence: chk.confidence,
          });
        }
      }
    }
  }

  // 5b. Residual Wall Thickness Summary Warnings
  for (const tm of ctx.thicknessMeasurements) {
    if (!tm.passed && tm.id !== 'tm-rear-rim' && tm.id !== 'tm-acrylic-skin') {
      push({
        id: tm.id,
        component: 'cuerpo',
        category: 'geometric',
        severity: 'yellow',
        title: `Espesor residual bajo: ${tm.label}`,
        detail: `${tm.measuredMm.toFixed(2)} mm medidos (recomendado ≥ ${tm.requiredMinMm.toFixed(2)} mm). ${tm.note}`,
        measured: `${tm.measuredMm.toFixed(2)} mm`,
        required: `≥ ${tm.requiredMinMm.toFixed(2)} mm`,
        location: tm.location,
        confidence: 'alta',
      });
    }
  }

  // 5c. Seal / Exterior notice (never falsely claims IP65!)
  if (params.environmentMode === 'exterior-rain') {
    push({
      id: 'seal-no-ip-claim',
      component: 'sellado',
      category: 'physical',
      severity: 'yellow',
      title: 'Uso exterior con lluvia — requiere ensayo de estanqueidad real',
      detail:
        'Se incluyen drenaje de condensación y ventilación controlada. Este diseño NO cuenta con certificación IP65 ni reemplaza sellado/ensayo físico.',
      confidence: 'sin-ensayo',
    });
  }

  // 6. LEDs & cable exit
  if (cavityDepthMm < params.ledHeightMm + 2) {
    push({
      id: 'led-depth-low',
      component: 'leds',
      category: 'geometric',
      severity: 'yellow',
      title: 'Cámara óptica justa para módulos LED',
      detail: `Espacio libre entre acrílico y base (${cavityDepthMm.toFixed(1)} mm) es ajustado para módulos de ${params.ledHeightMm.toFixed(1)} mm (riesgo de puntos calientes de luz).`,
      confidence: 'alta',
    });
  }

  if (ctx.leds.length === 0) {
    push({
      id: 'leds-zero',
      component: 'leds',
      category: 'geometric',
      severity: 'yellow',
      title: 'Ningún módulo LED cabe en el área útil',
      detail: `Área útil interior: ${ctx.ledUsableAreaMm2.toFixed(1)} mm². Reduce las dimensiones del módulo o el margen respecto a paredes.`,
      confidence: 'alta',
    });
  } else {
    push({
      id: 'leds-ok',
      component: 'leds',
      category: 'geometric',
      severity: 'green',
      title: `${ctx.leds.length} módulo(s) LED distribuidos`,
      detail: `Consumo estimado: ${(ctx.leds.length * params.ledPowerW).toFixed(2)} W a ${params.ledVoltageV} V.`,
      confidence: 'alta',
    });
  }

  if (params.cableExitZone !== 'none' && params.cableHoleDiameterMm > 0.5 && !ctx.cableExitValid) {
    push({
      id: 'cable-exit-invalid',
      component: 'base',
      category: 'geometric',
      severity: 'yellow',
      title: 'Sin espacio seguro para salida de cable',
      detail: `No se pudo perforar salida de Ø${params.cableHoleDiameterMm} mm en la zona "${params.cableExitZone}" sin invadir paredes o fijaciones.`,
      confidence: 'alta',
    });
  }

  // 7. Manifold & mesh integrity checks (CRITICAL for STL export)
  const checkMesh = (mesh: TransferableMeshData | null, comp: 'cuerpo' | 'base', label: string) => {
    if (!mesh || mesh.triangleCount === 0) {
      push({
        id: `${comp}-empty`,
        component: comp,
        category: 'geometric',
        severity: 'red',
        title: `${label} no generado`,
        detail: `No se pudo construir un sólido cerrado para ${label}. Revisa los espesores y la geometría DXF.`,
        confidence: 'alta',
      });
      return;
    }
    if (!mesh.isManifold || mesh.status !== 'NoError') {
      push({
        id: `${comp}-not-manifold`,
        component: comp,
        category: 'geometric',
        severity: 'red',
        title: `${label} no es manifold`,
        detail: `Estado Manifold: ${mesh.status}. No se permite exportar STL defectuoso.`,
        confidence: 'alta',
      });
      return;
    }
    if (mesh.volumeMm3 <= 0) {
      push({
        id: `${comp}-zero-vol`,
        component: comp,
        category: 'geometric',
        severity: 'red',
        title: `${label} con volumen nulo o negativo`,
        detail: `Volumen calculado: ${mesh.volumeMm3.toFixed(3)} mm³.`,
        confidence: 'alta',
      });
      return;
    }
    if (mesh.degenerateTriangles > 0 || mesh.invertedNormals > 0) {
      push({
        id: `${comp}-mesh-warnings`,
        component: comp,
        category: 'geometric',
        severity: 'yellow',
        title: `Triángulos degenerados o normales en ${label}`,
        detail: `Degenerados: ${mesh.degenerateTriangles}, Normales inconsistentes: ${mesh.invertedNormals}.`,
        confidence: 'alta',
      });
    } else {
      push({
        id: `${comp}-manifold-ok`,
        component: comp,
        category: 'geometric',
        severity: 'green',
        title: `${label} manifold válido`,
        detail: `${mesh.triangleCount.toLocaleString()} triángulos · Volumen ${(mesh.volumeMm3 / 1000).toFixed(2)} cm³.`,
        confidence: 'alta',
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
        category: 'geometric',
        severity: 'yellow',
        title: `${label} excede el volumen de impresión`,
        detail: `Pieza: ${sx.toFixed(1)}×${sy.toFixed(1)}×${sz.toFixed(1)} mm · Cama: ${params.bedWidthMm}×${params.bedDepthMm}×${params.maxPrintHeightMm} mm. Reduce la altura de letra o divide en tu laminador.`,
        confidence: 'alta',
      });
    }
  };

  checkBed(bodyMesh, 'Cuerpo');
  checkBed(baseExportMesh ?? baseMesh, 'Base');

  // 9. Printer Hardware + Filament Compatibility Checks
  const printerSpec = PRINTER_HARDWARE_SPECS[params.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
  if (
    printerSpec.enclosure === 'open' &&
    (params.printMaterial === 'ABS' || params.printMaterial === 'ASA')
  ) {
    push({
      id: 'printer-open-warping',
      component: 'impresion',
      category: 'mechanical',
      severity: 'yellow',
      title: `${params.printMaterial} en impresora abierta (${printerSpec.name})`,
      detail:
        'Sin cámara cerrada existe riesgo elevado de warping, contracción irregular y delaminación entre capas en letras medianas o grandes.',
      recommendation: 'Utilizar Bambu Lab P1S (cámara cerrada) o cambiar a PETG.',
      confidence: 'alta',
    });
  }
  if (
    printerSpec.enclosure === 'enclosed' &&
    (params.printMaterial === 'PLA' || params.printMaterial === 'PLA_PLUS')
  ) {
    push({
      id: 'printer-enclosed-pla-heat',
      component: 'impresion',
      category: 'mechanical',
      severity: 'green',
      title: `Nota de cámara cerrada (${printerSpec.name}) con ${params.printMaterial === 'PLA_PLUS' ? 'PLA Plus' : 'PLA'}`,
      detail:
        'Mantener puerta o tapa superior entreabierta para evitar exceso de temperatura en cámara (> 35 °C) y atascos por heat-creep.',
      confidence: 'alta',
    });
  }
  if (params.printMaterial === 'PETG' && params.coolingFanPercent > 55) {
    push({
      id: 'petg-high-cooling',
      component: 'impresion',
      category: 'mechanical',
      severity: 'yellow',
      title: `Ventilación alta (${params.coolingFanPercent}%) para PETG`,
      detail:
        'El enfriamiento excesivo reduce drásticamente la adhesión interlaminar Z en las pestañas de encastre.',
      recommendation: 'Ajustar ventilación entre 25% y 45% en Bambu Studio / OrcaSlicer.',
      confidence: 'media',
    });
  }
  if (params.nozzleTempC > printerSpec.maxNozzleTempC || params.bedTempC > printerSpec.maxBedTempC) {
    push({
      id: 'printer-temp-exceeded',
      component: 'impresion',
      category: 'geometric',
      severity: 'red',
      title: 'Temperatura excede el límite del hardware configurado',
      detail: `Boquilla ${params.nozzleTempC}/${printerSpec.maxNozzleTempC} °C · Cama ${params.bedTempC}/${printerSpec.maxBedTempC} °C.`,
      confidence: 'alta',
    });
  }
  if (
    Math.abs(params.dimCompXMm) > 1e-4 ||
    Math.abs(params.dimCompYMm) > 1e-4 ||
    Math.abs(params.dimCompZMm) > 1e-4
  ) {
    push({
      id: 'dim-comp-active',
      component: 'impresion',
      category: 'geometric',
      severity: 'green',
      title: 'Compensación dimensional X/Y/Z activa',
      detail: `Aplicada independientemente de las holguras de encastre: X ${params.dimCompXMm >= 0 ? '+' : ''}${params.dimCompXMm.toFixed(2)} mm · Y ${params.dimCompYMm >= 0 ? '+' : ''}${params.dimCompYMm.toFixed(2)} mm · Z ${params.dimCompZMm >= 0 ? '+' : ''}${params.dimCompZMm.toFixed(2)} mm.`,
      confidence: 'alta',
    });
  }

  const hasRed = issues.some((i) => i.severity === 'red');
  const hasYellow = issues.some((i) => i.severity === 'yellow');
  const overallStatus: ValidationSeverity = hasRed ? 'red' : hasYellow ? 'yellow' : 'green';

  return {
    issues,
    overallStatus,
    canExportStl: !hasRed && Boolean(bodyMesh?.isManifold) && Boolean(baseMesh?.isManifold),
  };
}
