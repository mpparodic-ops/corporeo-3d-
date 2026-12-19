import type { CorporeoParams, GeneratedLetterResult, Vec3 } from '../types/corporeo';
import type {
  AssemblyFrameState,
  AssemblyLabelAnchor,
  AssemblyNodeId,
  AssemblyPartNode,
  AssemblySequencePlan,
  AssemblyStageId,
  AssemblyStageSpec,
} from '../types/studio';

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function easeInOutCubic(t: number): number {
  const x = clamp01(t);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function easeOutCubic(t: number): number {
  const x = clamp01(t);
  return 1 - Math.pow(1 - x, 3);
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  const s = clamp01(t);
  return [
    a[0] + (b[0] - a[0]) * s,
    a[1] + (b[1] - a[1]) * s,
    a[2] + (b[2] - a[2]) * s,
  ];
}

function topologicalSort(nodes: AssemblyPartNode[]): {
  order: AssemblyNodeId[];
  hasCycles: boolean;
} {
  const nodeMap = new Map<AssemblyNodeId, AssemblyPartNode>();
  const inDegree = new Map<AssemblyNodeId, number>();
  const dependents = new Map<AssemblyNodeId, AssemblyNodeId[]>();

  for (const n of nodes) {
    nodeMap.set(n.id, n);
    inDegree.set(n.id, 0);
    dependents.set(n.id, []);
  }

  for (const n of nodes) {
    for (const dep of n.dependsOn) {
      if (!nodeMap.has(dep)) continue;
      inDegree.set(n.id, (inDegree.get(n.id) ?? 0) + 1);
      dependents.get(dep)!.push(n.id);
    }
  }

  const queue: AssemblyNodeId[] = [];
  for (const [id, deg] of inDegree.entries()) {
    if (deg === 0) queue.push(id);
  }

  const order: AssemblyNodeId[] = [];
  while (queue.length > 0) {
    const curr = queue.shift()!;
    order.push(curr);
    for (const nxt of dependents.get(curr) ?? []) {
      const nd = (inDegree.get(nxt) ?? 1) - 1;
      inDegree.set(nxt, nd);
      if (nd === 0) queue.push(nxt);
    }
  }

  return { order, hasCycles: order.length !== nodes.length };
}

/**
 * Builds an adaptive, acyclic assembly dependency graph and 7-stage timeline
 * strictly derived from the real generated components of `GeneratedLetterResult`.
 *
 * Coordinate convention in CORPOREO 3D:
 *   Z = 0          → rear outer face of the base posterior.
 *   Z = totalDepth → front outer face of the body / acrylic lip.
 *
 * Physical rear-loading insertion order (zero interpenetration):
 *   CUERPO → ACRILICO → RETENEDOR (optional) → BASE (+ LEDs mounted on base) → TORNILLOS (if applicable)
 */
export function buildAssemblySequencePlan(
  generated: GeneratedLetterResult,
  params: CorporeoParams
): AssemblySequencePlan {
  const hasAcrylic = Boolean(generated.acrylicMesh && generated.acrylicMesh.triangleCount > 0);
  const hasRetainer = Boolean(
    generated.retainerMesh && generated.retainerMesh.triangleCount > 0 && generated.retainerPartName
  );
  const hasLeds = generated.leds.length > 0;
  const hasScrews =
    generated.assemblySystem !== 'snap-fit' && generated.screws.length > 0;
  const hasSnapTabs =
    generated.assemblySystem !== 'mixed-screws' && generated.snapTabs.length > 0;

  const letterDepthMm = Math.max(12, params.totalDepthMm || generated.cavityDepthMm + 6);
  const letterMaxDimMm = Math.max(
    generated.bbox2D.width || 100,
    generated.bbox2D.height || 100,
    letterDepthMm
  );
  const totalPullDistanceMm = Math.max(letterDepthMm * 1.65, letterMaxDimMm * 0.42, 42);

  const nodes: AssemblyPartNode[] = [
    {
      id: 'CUERPO',
      label: 'Cuerpo perimetral',
      count: 1,
      dependsOn: [],
      axis: [0, 0, 1],
      insertionDirection: [0, 0, 0],
      confidence: 'exacto',
      note: 'Pieza de referencia fija durante la animación de montaje.',
    },
  ];

  if (hasAcrylic) {
    nodes.push({
      id: 'ACRILICO',
      label: 'Acrílico frontal',
      count: 1,
      dependsOn: ['CUERPO'],
      axis: [0, 0, 1],
      insertionDirection: [0, 0, 1],
      confidence: 'exacto',
      note: 'Inserción lineal desde el lado posterior (-Z) hasta el labio frontal (+Z) sin deformación ni colisión.',
    });
  }

  if (hasRetainer) {
    nodes.push({
      id: 'RETENEDOR',
      label:
        generated.retainerPartName === 'RETENEDOR'
          ? 'Marco retenedor'
          : 'Componentes auxiliares',
      count: 1,
      dependsOn: hasAcrylic ? ['ACRILICO'] : ['CUERPO'],
      axis: [0, 0, 1],
      insertionDirection: [0, 0, 1],
      confidence: 'exacto',
      note: 'Se asienta detrás del acrílico desde -Z hacia +Z para retener el frente.',
    });
  }

  nodes.push({
    id: 'BASE',
    label: 'Base posterior',
    count: 1,
    dependsOn: hasRetainer
      ? ['RETENEDOR']
      : hasAcrylic
        ? ['ACRILICO']
        : ['CUERPO'],
    axis: [0, 0, 1],
    insertionDirection: [0, 0, 1],
    confidence: 'exacto',
    note: 'Acopla sobre el guiado perimetral escalonado desde el lado posterior (-Z → 0).',
  });

  if (hasLeds) {
    nodes.push({
      id: 'LEDS',
      label: 'Módulos LED',
      count: generated.leds.length,
      dependsOn: ['BASE'],
      axis: [0, 0, 1],
      insertionDirection: [0, 0, -1],
      confidence: 'aproximado',
      note: 'Posición real sobre la base; secuencia y altura de descenso aproximadas visualmente.',
    });
  }

  if (hasSnapTabs) {
    nodes.push({
      id: 'PESTANAS',
      label: 'Pestañas snap-fit',
      count: generated.snapTabs.length,
      dependsOn: ['BASE'],
      axis: [0, 0, 1],
      insertionDirection: [0, 0, 1],
      confidence: 'aproximado',
      note: 'Flexión elástica mostrada de forma esquemática al encastrar la base.',
    });
  }

  if (hasScrews) {
    const isAxial = params.fasteningMode === 'axial-rear';
    nodes.push({
      id: 'TORNILLOS',
      label: 'Tornillos de fijación',
      count: generated.screws.length,
      dependsOn: hasLeds ? ['BASE', 'LEDS'] : ['BASE'],
      axis: isAxial ? [0, 0, 1] : [1, 0, 0],
      insertionDirection: isAxial ? [0, 0, 1] : [0, 0, 0],
      confidence: 'exacto',
      note: isAxial
        ? 'Inserción axial secuencial desde el lado posterior (-Z → 0).'
        : 'Inserción radial perimetral secuencial sobre cada normal calculada.',
    });
  }

  const { order: topologicalOrder, hasCycles } = topologicalSort(nodes);

  // Build adaptive 7 stages (omitting stages with no applicable parts)
  const rawStages: Array<{
    id: AssemblyStageId;
    nominalStageNumber: number;
    title: string;
    shortTitle: string;
    description: string;
    focusParts: AssemblyNodeId[];
    durationWeight: number;
    confidence: 'exacto' | 'aproximado';
    confidenceNote: string;
  }> = [];
  const omittedStages: Array<{ nominalStageNumber: number; reason: string }> = [];

  // Stage 1: Presentación de componentes
  rawStages.push({
    id: 'presentacion',
    nominalStageNumber: 1,
    title: 'Presentación de componentes',
    shortTitle: 'Presentación',
    description:
      'Vista explosionada alineada sobre el eje real de montaje posterior (-Z → +Z). Cada pieza refleja exactamente los sólidos CAD generados.',
    focusParts: nodes.map((n) => n.id),
    durationWeight: 1.3,
    confidence: 'exacto',
    confidenceNote: 'Geometría y ordenamiento axial derivados directamente del modelo real.',
  });

  // Stage 2: Preparación de la base
  rawStages.push({
    id: 'preparacion-base',
    nominalStageNumber: 2,
    title: 'Preparación de la base posterior',
    shortTitle: 'Base',
    description: hasLeds
      ? `Inspección de la base posterior, sus alojamientos perimetrales${hasSnapTabs ? ', pestañas snap-fit' : ''}${hasScrews ? ', torres de fijación' : ''} y la zona de montaje para ${generated.leds.length} módulo(s) LED.`
      : `Inspección de la base posterior, sus alojamientos perimetrales${hasSnapTabs ? ', pestañas snap-fit' : ''}${hasScrews ? ' y puntos de fijación' : ''}.`,
    focusParts: hasSnapTabs ? ['BASE', 'PESTANAS'] : ['BASE'],
    durationWeight: 1.0,
    confidence: 'exacto',
    confidenceNote: 'Base real generada por Manifold con rasgos funcionales verificados.',
  });

  // Stage 3: Instalación de iluminación (only if real LEDs exist)
  if (hasLeds) {
    rawStages.push({
      id: 'instalacion-leds',
      nominalStageNumber: 3,
      title: 'Instalación de iluminación LED',
      shortTitle: 'LEDs',
      description: `Colocación secuencial de los ${generated.leds.length} módulo(s) LED sobre sus coordenadas reales en la cara interna de la base posterior.`,
      focusParts: ['BASE', 'LEDS'],
      durationWeight: 1.3,
      confidence: 'aproximado',
      confidenceNote:
        'Posiciones finales exactas; orden y trayectoria de descenso mostrados como secuencia visual aproximada.',
    });
  } else {
    omittedStages.push({
      nominalStageNumber: 3,
      reason: 'Sin módulos LED generados en esta letra.',
    });
  }

  // Stage 4: Instalación del acrílico frontal (+ retenedor si existe)
  if (hasAcrylic || hasRetainer) {
    const focus: AssemblyNodeId[] = ['CUERPO'];
    if (hasAcrylic) focus.push('ACRILICO');
    if (hasRetainer) focus.push('RETENEDOR');
    const retText = hasRetainer
      ? ` A continuación ingresa ${generated.retainerPartName === 'RETENEDOR' ? 'el marco retenedor' : 'el juego de componentes auxiliares'} desde el lado posterior.`
      : '';
    rawStages.push({
      id: 'instalacion-acrilico',
      nominalStageNumber: 4,
      title: hasRetainer
        ? 'Instalación de acrílico y retenedor'
        : 'Instalación del acrílico frontal',
      shortTitle: hasRetainer ? 'Acrílico y ret.' : 'Acrílico',
      description: `La base permanece retirada hacia atrás (-Z) para mostrar el ingreso real del frente acrílico desde el lado posterior hacia el labio frontal (+Z), sin atravesar piezas.${retText}`,
      focusParts: focus,
      durationWeight: hasRetainer ? 1.5 : 1.15,
      confidence: 'exacto',
      confidenceNote:
        'Trayectoria axial lineal (-Z → 0) sin colisiones con la base posterior.',
    });
  } else {
    omittedStages.push({
      nominalStageNumber: 4,
      reason: 'No se generó frente acrílico ni retenedor para esta pieza.',
    });
  }

  // Stage 5: Unión base <-> cuerpo
  rawStages.push({
    id: 'union-base-cuerpo',
    nominalStageNumber: 5,
    title: 'Unión base ↔ cuerpo',
    shortTitle: 'Unión base',
    description: hasSnapTabs
      ? `Alineación e inserción de la base${hasLeds ? ' con LEDs montados' : ''} sobre el guiado perimetral escalonado. Las ${generated.snapTabs.length} pestañas snap-fit encastran progresivamente en sus alojamientos.`
      : `Alineación e inserción axial de la base${hasLeds ? ' con LEDs montados' : ''} dentro del escalón perimetral trasero del cuerpo.`,
    focusParts: hasSnapTabs ? ['CUERPO', 'BASE', 'PESTANAS'] : ['CUERPO', 'BASE'],
    durationWeight: 1.4,
    confidence: hasSnapTabs ? 'aproximado' : 'exacto',
    confidenceNote: hasSnapTabs
      ? 'Trayectoria de inserción exacta; deflexión elástica de pestañas indicada de forma esquemática.'
      : 'Trayectoria lineal axial exacta (-Z → 0) según el guiado geométrico.',
  });

  // Stage 6: Cierre y bloqueo final
  rawStages.push({
    id: 'cierre-bloqueo',
    nominalStageNumber: 6,
    title: hasScrews ? 'Cierre y fijación con tornillos' : 'Cierre y bloqueo final',
    shortTitle: hasScrews ? 'Tornillos' : 'Bloqueo',
    description: hasScrews
      ? generated.assemblySystem === 'hybrid'
        ? `Sistema híbrido: con el encastre snap-fit asentado, se ajustan secuencialmente los ${generated.screws.length} tornillos de refuerzo.`
        : `Ajuste secuencial de los ${generated.screws.length} tornillos (${params.screwStandard}, ${params.fasteningMode === 'axial-rear' ? 'axial posterior' : 'radial perimetral'}).`
      : 'Verificación visual de asentamiento completo, cierre perimetral y pestañas bloqueadas sin tornillería externa.',
    focusParts: hasScrews ? ['CUERPO', 'BASE', 'TORNILLOS'] : ['CUERPO', 'BASE', 'PESTANAS'],
    durationWeight: hasScrews ? 1.45 : 0.9,
    confidence: 'exacto',
    confidenceNote: hasScrews
      ? 'Ejes, normales y posiciones de tornillos extraídos directamente del motor CAD.'
      : 'Verificación geométrica de cierre completo en coordenadas [0, 0, 0].',
  });

  // Stage 7: Producto terminado
  rawStages.push({
    id: 'producto-terminado',
    nominalStageNumber: 7,
    title: 'Producto terminado',
    shortTitle: 'Terminado',
    description: hasLeds
      ? 'Todas las piezas ensambladas en su posición real de fabricación con iluminación LED frontal encendida.'
      : 'Todas las piezas ensambladas en su posición real de fabricación (configuración sin iluminación LED).',
    focusParts: nodes.map((n) => n.id),
    durationWeight: 1.5,
    confidence: 'exacto',
    confidenceNote: 'Ensamblaje final exacto con todas las transformaciones en [0, 0, 0].',
  });

  const totalWeight = rawStages.reduce((acc, s) => acc + s.durationWeight, 0);
  let cursor = 0;
  const stages: AssemblyStageSpec[] = rawStages.map((s, idx) => {
    const start = cursor / totalWeight;
    cursor += s.durationWeight;
    const end = idx === rawStages.length - 1 ? 1 : cursor / totalWeight;
    return {
      ...s,
      index: idx + 1,
      startProgress: start,
      endProgress: end,
    };
  });

  return {
    letterName: generated.letterName,
    assemblySystem: generated.assemblySystem,
    hasAcrylic,
    hasRetainer,
    retainerLabel: generated.retainerPartName,
    hasLeds,
    hasScrews,
    hasSnapTabs,
    nodes,
    topologicalOrder,
    hasCycles,
    stages,
    omittedStages,
    totalPullDistanceMm,
    letterDepthMm,
    letterMaxDimMm,
  };
}

/**
 * Evaluates exact non-intersecting component transforms at normalized `progress` ∈ [0, 1].
 * When `exploded === true`, overrides animation to the clean axial exploded inspection pose.
 */
export function evaluateAssemblyAt(
  plan: AssemblySequencePlan,
  generated: GeneratedLetterResult,
  params: CorporeoParams,
  progress: number,
  exploded: boolean
): AssemblyFrameState {
  const p = clamp01(progress);
  const d = plan.totalPullDistanceMm;
  const isAxialScrew = params.fasteningMode === 'axial-rear';

  // Center of letter for label anchors
  const cx = (generated.bbox2D.minX + generated.bbox2D.maxX) * 0.5;
  const cy = (generated.bbox2D.minY + generated.bbox2D.maxY) * 0.5;
  const zMidBody = plan.letterDepthMm * 0.5;
  const zFront = plan.letterDepthMm;

  const zeroScrews: Vec3[] = generated.screws.map(() => [0, 0, 0]);
  const zeroLeds: Vec3[] = generated.leds.map(() => [0, 0, 0]);

  const screwPullOffset = (idx: number, factor: number): Vec3 => {
    const sc = generated.screws[idx];
    if (!sc || factor <= 0) return [0, 0, 0];
    const dist = Math.max(18, d * 0.42) * factor;
    if (isAxialScrew) {
      return [0, 0, -dist];
    }
    return [sc.normal[0] * dist, sc.normal[1] * dist, 0];
  };

  // Canonical strictly-ordered exploded offsets along Z (Z_base < Z_retainer < Z_acrylic < Z_body)
  const expBody: Vec3 = [0, 0, d * 0.25];
  const expAcrylic: Vec3 = [0, 0, -d * 0.35];
  const expRetainer: Vec3 = [0, 0, -d * 0.68];
  const expBase: Vec3 = [0, 0, -d * 1.15];
  const expLedRelZ = d * 0.28;

  // Helper for labels at current offsets
  const buildLabels = (
    bodyOffset: Vec3,
    baseOffset: Vec3,
    acrylicOffset: Vec3,
    retainerOffset: Vec3,
    ledOffsets: Vec3[],
    screwOffsets: Vec3[],
    focusOnly?: AssemblyNodeId[]
  ): AssemblyLabelAnchor[] => {
    const allow = (id: AssemblyNodeId) => !focusOnly || focusOnly.includes(id);
    const anchors: AssemblyLabelAnchor[] = [];

    if (allow('CUERPO')) {
      anchors.push({
        id: 'CUERPO',
        title: 'Cuerpo perimetral',
        detail: `${plan.letterDepthMm.toFixed(0)} mm · ${params.printMaterial}`,
        position: [cx + bodyOffset[0], generated.bbox2D.maxY + bodyOffset[1] + 6, zMidBody + bodyOffset[2]],
        confidence: 'exacto',
      });
    }

    if (plan.hasAcrylic && allow('ACRILICO')) {
      anchors.push({
        id: 'ACRILICO',
        title: 'Acrílico frontal',
        detail: `Esp. ${params.acrylicThicknessMm.toFixed(1)} mm`,
        position: [cx + acrylicOffset[0], cy + acrylicOffset[1], zFront - params.acrylicLipHeightMm * 0.5 + acrylicOffset[2]],
        confidence: 'exacto',
      });
    }

    if (plan.hasRetainer && allow('RETENEDOR')) {
      anchors.push({
        id: 'RETENEDOR',
        title: plan.retainerLabel === 'RETENEDOR' ? 'Marco retenedor' : 'Componentes aux.',
        detail: 'Inserción posterior',
        position: [
          generated.bbox2D.minX + retainerOffset[0] - 4,
          cy + retainerOffset[1],
          Math.max(4, zFront - params.acrylicThicknessMm - 6) + retainerOffset[2],
        ],
        confidence: 'exacto',
      });
    }

    if (allow('BASE')) {
      anchors.push({
        id: 'BASE',
        title: 'Base posterior',
        detail: `${params.baseThicknessMm.toFixed(1)} mm · ${plan.assemblySystem}`,
        position: [cx + baseOffset[0], generated.bbox2D.minY + baseOffset[1] - 6, baseOffset[2] + params.baseThicknessMm * 0.5],
        confidence: 'exacto',
      });
    }

    if (plan.hasLeds && allow('LEDS') && generated.leds[0]) {
      const l0 = generated.leds[0];
      const o0 = ledOffsets[0] ?? [0, 0, 0];
      anchors.push({
        id: 'LEDS',
        title: `Módulos LED (${generated.leds.length})`,
        detail: 'Sobre base posterior',
        position: [
          l0.center[0] + baseOffset[0] + o0[0],
          l0.center[1] + baseOffset[1] + o0[1] + 5,
          l0.zBase + l0.heightMm + baseOffset[2] + o0[2],
        ],
        confidence: 'aproximado',
      });
    }

    if (plan.hasScrews && allow('TORNILLOS') && generated.screws[0]) {
      const s0 = generated.screws[0];
      const so0 = screwOffsets[0] ?? [0, 0, 0];
      anchors.push({
        id: 'TORNILLOS',
        title: `Tornillos ${params.screwStandard} (${generated.screws.length})`,
        detail: isAxialScrew ? 'Axial posterior' : 'Radial perimetral',
        position: [
          s0.position[0] + so0[0],
          s0.position[1] + so0[1],
          s0.position[2] + so0[2] + 4,
        ],
        confidence: 'exacto',
      });
    }

    if (plan.hasSnapTabs && allow('PESTANAS') && generated.snapTabs[0]) {
      const t0 = generated.snapTabs[0];
      anchors.push({
        id: 'PESTANAS',
        title: `Snap-fit (${generated.snapTabs.length})`,
        detail: 'Flexión aproximada',
        position: [
          t0.position[0] + baseOffset[0],
          t0.position[1] + baseOffset[1],
          t0.zCatchMm + baseOffset[2],
        ],
        confidence: 'aproximado',
      });
    }

    return anchors;
  };

  if (exploded) {
    const ledOff = generated.leds.map(() => [0, 0, expLedRelZ] as Vec3);
    const scOff = generated.screws.map((_, i) => screwPullOffset(i, 1));
    const stage0 = plan.stages[0];
    return {
      progress: p,
      exploded: true,
      activeStage: stage0,
      stageLocalProgress: 0,
      bodyOffset: expBody,
      baseOffset: expBase,
      acrylicOffset: expAcrylic,
      retainerOffset: expRetainer,
      ledOffsets: ledOff,
      screwOffsets: scOff,
      snapTabFlexFactor: 0,
      ledPowerFactor: 0,
      baseHighlightFactor: 0,
      orbitYawOffsetDeg: 0,
      labels: buildLabels(expBody, expBase, expAcrylic, expRetainer, ledOff, scOff),
    };
  }

  // Locate active stage
  const activeStage =
    plan.stages.find((s) => p >= s.startProgress && p <= s.endProgress) ??
    plan.stages[plan.stages.length - 1];
  const span = Math.max(1e-5, activeStage.endProgress - activeStage.startProgress);
  const u = clamp01((p - activeStage.startProgress) / span);

  let bodyOffset: Vec3 = [0, 0, 0];
  let baseOffset: Vec3 = [0, 0, 0];
  let acrylicOffset: Vec3 = [0, 0, 0];
  let retainerOffset: Vec3 = [0, 0, 0];
  let ledOffsets: Vec3[] = zeroLeds;
  let screwOffsets: Vec3[] = zeroScrews;
  let snapTabFlexFactor = 0;
  let ledPowerFactor = 0;
  let baseHighlightFactor = 0;
  let orbitYawOffsetDeg = 0;

  switch (activeStage.id) {
    case 'presentacion': {
      // Gently breathe in exploded showcase posture
      const breathe = Math.sin(u * Math.PI) * 0.08;
      const scale = 1 + breathe;
      bodyOffset = [0, 0, expBody[2] * scale];
      acrylicOffset = [0, 0, expAcrylic[2] * scale];
      retainerOffset = [0, 0, expRetainer[2] * scale];
      baseOffset = [0, 0, expBase[2] * scale];
      ledOffsets = generated.leds.map(() => [0, 0, expLedRelZ * scale]);
      screwOffsets = generated.screws.map((_, i) => screwPullOffset(i, 1));
      break;
    }

    case 'preparacion-base': {
      const e = easeInOutCubic(u);
      bodyOffset = lerpVec3(expBody, [0, 0, d * 0.45], e);
      acrylicOffset = lerpVec3(expAcrylic, [0, 0, -d * 0.15], e);
      retainerOffset = lerpVec3(expRetainer, [0, 0, -d * 0.45], e);
      baseOffset = lerpVec3(expBase, [0, 0, -d * 1.15], e);
      ledOffsets = generated.leds.map(() => [0, 0, expLedRelZ]);
      screwOffsets = generated.screws.map((_, i) => screwPullOffset(i, 1));
      baseHighlightFactor = Math.sin(u * Math.PI);
      break;
    }

    case 'instalacion-leds': {
      bodyOffset = [0, 0, d * 0.45];
      acrylicOffset = [0, 0, -d * 0.15];
      retainerOffset = [0, 0, -d * 0.45];
      baseOffset = [0, 0, -d * 1.15];
      screwOffsets = generated.screws.map((_, i) => screwPullOffset(i, 1));
      baseHighlightFactor = Math.max(0, 1 - u * 1.6);

      const n = Math.max(1, generated.leds.length);
      ledOffsets = generated.leds.map((_, idx) => {
        const start = (idx / n) * 0.68;
        const local = easeOutCubic((u - start) / 0.32);
        return [0, 0, expLedRelZ * (1 - local)];
      });
      break;
    }

    case 'instalacion-acrilico': {
      // Body moves cleanly to origin [0, 0, 0]; base (+ mounted LEDs) stays parked behind at -d*1.15
      // so acrylic & retainer slide straight -Z -> 0 WITHOUT ever touching/passing through the base!
      const moveBody = easeInOutCubic(Math.min(1, u * 2.2));
      bodyOffset = lerpVec3([0, 0, d * 0.45], [0, 0, 0], moveBody);
      baseOffset = [0, 0, -d * 1.15];
      ledOffsets = zeroLeds; // Already seated on base!
      screwOffsets = generated.screws.map((_, i) => screwPullOffset(i, 1));

      if (plan.hasRetainer) {
        const acT = easeInOutCubic(clamp01(u / 0.55));
        const retT = easeInOutCubic(clamp01((u - 0.38) / 0.55));
        acrylicOffset = lerpVec3([0, 0, -d * 0.68], [0, 0, 0], acT);
        retainerOffset = lerpVec3([0, 0, -d * 0.92], [0, 0, 0], retT);
      } else {
        const acT = easeInOutCubic(u);
        acrylicOffset = lerpVec3([0, 0, -d * 0.68], [0, 0, 0], acT);
        retainerOffset = [0, 0, 0];
      }
      break;
    }

    case 'union-base-cuerpo': {
      // Body, acrylic, and retainer are seated cleanly at [0, 0, 0].
      // Base (+ mounted LEDs) enters along the real stepped guide axis (-Z -> 0).
      bodyOffset = [0, 0, 0];
      acrylicOffset = [0, 0, 0];
      retainerOffset = [0, 0, 0];
      ledOffsets = zeroLeds;

      const e = easeInOutCubic(u);
      baseOffset = lerpVec3([0, 0, -d * 1.15], [0, 0, 0], e);
      screwOffsets = generated.screws.map((_, i) => screwPullOffset(i, 1));

      // Subtle schematic flex pulse as snap-fit tabs pass their entry ramp near u ∈ [0.68, 0.96]
      if (plan.hasSnapTabs && u > 0.66 && u < 0.98) {
        snapTabFlexFactor = Math.sin(((u - 0.66) / 0.32) * Math.PI);
      }
      break;
    }

    case 'cierre-bloqueo': {
      bodyOffset = [0, 0, 0];
      acrylicOffset = [0, 0, 0];
      retainerOffset = [0, 0, 0];
      baseOffset = [0, 0, 0];
      ledOffsets = zeroLeds;

      if (plan.hasScrews) {
        const n = Math.max(1, generated.screws.length);
        screwOffsets = generated.screws.map((_, idx) => {
          const start = (idx / n) * 0.68;
          const local = easeOutCubic((u - start) / 0.32);
          return screwPullOffset(idx, 1 - local);
        });
      } else {
        screwOffsets = zeroScrews;
        if (plan.hasSnapTabs) {
          snapTabFlexFactor = Math.sin(u * Math.PI) * 0.35;
        }
      }
      break;
    }

    case 'producto-terminado': {
      bodyOffset = [0, 0, 0];
      acrylicOffset = [0, 0, 0];
      retainerOffset = [0, 0, 0];
      baseOffset = [0, 0, 0];
      ledOffsets = zeroLeds;
      screwOffsets = zeroScrews;
      // Smoothly ramp real LED lighting ONLY when letter has LEDs!
      ledPowerFactor = plan.hasLeds ? easeOutCubic(clamp01(u / 0.45)) : 0;
      orbitYawOffsetDeg = Math.sin(u * Math.PI) * 14;
      break;
    }
  }

  return {
    progress: p,
    exploded: false,
    activeStage,
    stageLocalProgress: u,
    bodyOffset,
    baseOffset,
    acrylicOffset,
    retainerOffset,
    ledOffsets,
    screwOffsets,
    snapTabFlexFactor,
    ledPowerFactor,
    baseHighlightFactor,
    orbitYawOffsetDeg,
    labels: buildLabels(
      bodyOffset,
      baseOffset,
      acrylicOffset,
      retainerOffset,
      ledOffsets,
      screwOffsets,
      activeStage.id === 'producto-terminado' ? undefined : activeStage.focusParts
    ),
  };
}
