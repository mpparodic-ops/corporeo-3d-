import type {
  CorporeoParams,
  PlateLayoutItem,
  PlateLayoutReport,
  TransferableMeshData,
} from '../types/corporeo';
import { PRINTER_HARDWARE_SPECS } from './materialProfiles';

export interface LayoutPartInput {
  name: string;
  label: string;
  mesh: TransferableMeshData;
}

interface PlacedRect {
  x: number;
  y: number;
  w: number;
  d: number;
}

function rectsOverlap(a: PlacedRect, b: PlacedRect, eps = 0.01): boolean {
  return (
    a.x < b.x + b.w - eps &&
    a.x + a.w > b.x + eps &&
    a.y < b.y + b.d - eps &&
    a.y + a.d > b.y + eps
  );
}

/**
 * Computes a collision-free 2D shelf layout for all printable components
 * centered inside the selected printer's build plate (e.g., 256×256 Bambu P1S
 * or 320×320 Elegoo Neptune 4 Plus).
 * All parts are seated flat at Z = 0. Never auto-splits oversized letters.
 */
export function computePlateLayout(
  parts: LayoutPartInput[],
  params: Pick<
    CorporeoParams,
    'printerModel' | 'bedWidthMm' | 'bedDepthMm' | 'maxPrintHeightMm' | 'bedPartGapMm'
  >
): PlateLayoutReport {
  const spec = PRINTER_HARDWARE_SPECS[params.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
  const bedW = Math.max(50, params.bedWidthMm || spec.bedWidthMm);
  const bedD = Math.max(50, params.bedDepthMm || spec.bedDepthMm);
  const maxZ = Math.max(20, params.maxPrintHeightMm || spec.maxPrintHeightMm);
  const gap = Math.max(2, Math.min(40, params.bedPartGapMm ?? 8));
  const edgeMargin = 4;
  const usableW = Math.max(10, bedW - edgeMargin * 2);

  // Sort tallest-depth first for compact shelf packing
  const sorted = [...parts]
    .filter((p) => p.mesh.triangleCount > 0)
    .sort((a, b) => b.mesh.bbox.size[1] - a.mesh.bbox.size[1]);

  let cursorX = 0;
  let cursorY = 0;
  let rowDepth = 0;
  let maxUsedW = 0;
  let maxUsedD = 0;
  let maxHeight = 0;

  const rawItems: Array<{
    input: LayoutPartInput;
    localX: number;
    localY: number;
    w: number;
    d: number;
    h: number;
    rotated90: boolean;
  }> = [];

  for (const input of sorted) {
    const [sx, sy, sz] = input.mesh.bbox.size;
    // Prefer keeping orientation (never mutate vertices silently — rotate90 flag reserved for reporting)
    const w = sx;
    const d = sy;
    const h = sz;

    if (cursorX > 0 && cursorX + w > usableW) {
      cursorX = 0;
      cursorY += rowDepth + gap;
      rowDepth = 0;
    }

    rawItems.push({
      input,
      localX: cursorX,
      localY: cursorY,
      w,
      d,
      h,
      rotated90: false,
    });

    cursorX += w + gap;
    rowDepth = Math.max(rowDepth, d);
    maxUsedW = Math.max(maxUsedW, cursorX - gap);
    maxUsedD = Math.max(maxUsedD, cursorY + rowDepth);
    maxHeight = Math.max(maxHeight, h);
  }

  // Center the packed block on the printer bed [0..bedW] × [0..bedD]
  const offsetX = (bedW - maxUsedW) * 0.5;
  const offsetY = (bedD - maxUsedD) * 0.5;

  const items: PlateLayoutItem[] = rawItems.map((entry) => {
    const plateX = entry.localX + offsetX;
    const plateY = entry.localY + offsetY;
    const { min } = entry.input.mesh.bbox;
    const fitsXY =
      plateX >= -0.01 &&
      plateY >= -0.01 &&
      plateX + entry.w <= bedW + 0.01 &&
      plateY + entry.d <= bedD + 0.01;
    const fitsZ = entry.h <= maxZ + 0.01;

    return {
      name: entry.input.name,
      label: entry.input.label,
      widthMm: Number(entry.w.toFixed(2)),
      depthMm: Number(entry.d.toFixed(2)),
      heightMm: Number(entry.h.toFixed(2)),
      translateX: Number((plateX - min[0]).toFixed(5)),
      translateY: Number((plateY - min[1]).toFixed(5)),
      translateZ: Number((-min[2]).toFixed(5)),
      plateX: Number(plateX.toFixed(2)),
      plateY: Number(plateY.toFixed(2)),
      rotated90: entry.rotated90,
      fitsInBed: fitsXY && fitsZ,
    };
  });

  // Check pairwise collisions
  let hasCollisions = false;
  for (let i = 0; i < items.length; i++) {
    const a: PlacedRect = { x: items[i].plateX, y: items[i].plateY, w: items[i].widthMm, d: items[i].depthMm };
    for (let j = i + 1; j < items.length; j++) {
      const b: PlacedRect = { x: items[j].plateX, y: items[j].plateY, w: items[j].widthMm, d: items[j].depthMm };
      if (rectsOverlap(a, b)) {
        hasCollisions = true;
      }
    }
  }

  const allFitInBed = items.every((it) => it.fitsInBed);
  const warnings: string[] = [];

  if (!allFitInBed) {
    const oversized = items.filter((it) => !it.fitsInBed);
    warnings.push(
      `La disposición completa excede la cama de ${spec.name} (${bedW}×${bedD}×${maxZ} mm). Piezas afectadas: ${oversized.map((o) => o.label).join(', ')}. Considera imprimirlas en placas separadas, usar la Elegoo Neptune 4 Plus (320×320 mm) o escalar la letra.`
    );
  }
  if (hasCollisions) {
    warnings.push('Se detectó solapamiento entre piezas en la cama virtual. Revisa la separación entre piezas.');
  }

  // Warn if a single part itself exceeds bed size
  for (const it of items) {
    const fitsAlone =
      (it.widthMm <= bedW && it.depthMm <= bedD) ||
      (it.depthMm <= bedW && it.widthMm <= bedD);
    if (!fitsAlone || it.heightMm > maxZ) {
      warnings.push(
        `${it.label} (${it.widthMm.toFixed(1)}×${it.depthMm.toFixed(1)}×${it.heightMm.toFixed(1)} mm) supera individualmente el volumen útil de ${spec.name}. No se divide automáticamente para preservar la integridad estructural.`
      );
    }
  }

  return {
    printerModel: params.printerModel,
    printerName: spec.name,
    bedWidthMm: bedW,
    bedDepthMm: bedD,
    maxPrintHeightMm: maxZ,
    partGapMm: gap,
    items,
    allFitInBed,
    hasCollisions,
    usedWidthMm: Number(maxUsedW.toFixed(2)),
    usedDepthMm: Number(maxUsedD.toFixed(2)),
    maxHeightMm: Number(maxHeight.toFixed(2)),
    warnings,
  };
}
