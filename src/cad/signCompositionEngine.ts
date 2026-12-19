import type { GeneratedLetterResult } from '../types/corporeo';
import type { CommercialComposition } from '../types/commercial';

export interface ComposedLetterInstance {
  letter: GeneratedLetterResult;
  centerXMm: number; // In plane space centered at (0,0)
  centerYMm: number;
  scale: number;
  rotationDeg: number;
  standoffMm: number;
  nativeWidthMm: number;
  nativeHeightMm: number;
  /** Offset needed to move mesh from its raw DXF coordinates to its local center (0,0) */
  meshLocalCenterX: number;
  meshLocalCenterY: number;
}

export interface CompositionLayoutResult {
  instances: ComposedLetterInstance[];
  boundsWidthMm: number;
  boundsHeightMm: number;
  autoFitScale: number;
  overflowsArea: boolean;
}

/**
 * Composes one or more real CAD `GeneratedLetterResult` geometries inside the calibrated
 * installation area (planeWidthMm x planeHeightMm, centered at [0,0]).
 * Preserves exact original DXF relative spacing when `preserveDxfRelative` is true.
 */
export function computeSignComposition(
  letters: GeneratedLetterResult[],
  composition: CommercialComposition,
  planeWidthMm: number,
  planeHeightMm: number,
  safeMarginRatio = 0.82
): CompositionLayoutResult {
  const included = letters.filter((l) => {
    const ov = composition.perLetter[l.letterId];
    return ov ? ov.visible : true;
  });

  if (included.length === 0) {
    return {
      instances: [],
      boundsWidthMm: 0,
      boundsHeightMm: 0,
      autoFitScale: 1,
      overflowsArea: false,
    };
  }

  // Raw layout positions before global auto-fit & user scale
  const rawPositions = new Map<string, { x: number; y: number; localScale: number; rot: number; standoff: number }>();

  if (composition.preserveDxfRelative) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const l of included) {
      minX = Math.min(minX, l.bbox2D.minX);
      maxX = Math.max(maxX, l.bbox2D.maxX);
      minY = Math.min(minY, l.bbox2D.minY);
      maxY = Math.max(maxY, l.bbox2D.maxY);
    }
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    for (const l of included) {
      const ov = composition.perLetter[l.letterId];
      rawPositions.set(l.letterId, {
        x: (l.bbox2D.minX + l.bbox2D.maxX) * 0.5 - cx,
        y: (l.bbox2D.minY + l.bbox2D.maxY) * 0.5 - cy,
        localScale: ov?.scale ?? 1,
        rot: ov?.rotationDeg ?? 0,
        standoff: ov?.standoffMm ?? composition.mountStandoffMm,
      });
    }
  } else {
    // Group by lineIndex so multi-line commercial signs (name + slogan) align cleanly
    const lines = new Map<number, GeneratedLetterResult[]>();
    for (const l of included) {
      const li = composition.perLetter[l.letterId]?.lineIndex ?? 0;
      const list = lines.get(li) ?? [];
      list.push(l);
      lines.set(li, list);
    }
    const sortedLineKeys = Array.from(lines.keys()).sort((a, b) => a - b);
    const lineHeights = sortedLineKeys.map((k) =>
      Math.max(...lines.get(k)!.map((l) => l.bbox2D.height * (composition.perLetter[l.letterId]?.scale ?? 1)))
    );
    const totalStackH =
      lineHeights.reduce((a, b) => a + b, 0) +
      Math.max(0, sortedLineKeys.length - 1) * (Math.max(...lineHeights, 60) * (composition.lineHeightFactor - 1));

    const maxLineWidth = Math.max(
      ...sortedLineKeys.map((k) => {
        const items = lines.get(k)!;
        return (
          items.reduce((acc, l) => acc + l.bbox2D.width * (composition.perLetter[l.letterId]?.scale ?? 1), 0) +
          Math.max(0, items.length - 1) * composition.letterSpacingMm
        );
      })
    );

    let cursorY = totalStackH * 0.5;
    sortedLineKeys.forEach((k, idx) => {
      const items = lines.get(k)!;
      const lh = lineHeights[idx];
      const lineW =
        items.reduce((acc, l) => acc + l.bbox2D.width * (composition.perLetter[l.letterId]?.scale ?? 1), 0) +
        Math.max(0, items.length - 1) * composition.letterSpacingMm;

      let startX = -lineW * 0.5;
      if (composition.alignment === 'left') startX = -maxLineWidth * 0.5;
      else if (composition.alignment === 'right') startX = maxLineWidth * 0.5 - lineW;

      let cursorX = startX;
      for (const l of items) {
        const ov = composition.perLetter[l.letterId];
        const ls = ov?.scale ?? 1;
        const lw = l.bbox2D.width * ls;
        rawPositions.set(l.letterId, {
          x: cursorX + lw * 0.5,
          y: cursorY - lh * 0.5,
          localScale: ls,
          rot: ov?.rotationDeg ?? 0,
          standoff: ov?.standoffMm ?? composition.mountStandoffMm,
        });
        cursorX += lw + composition.letterSpacingMm;
      }
      cursorY -= lh * composition.lineHeightFactor;
    });
  }

  // Compute raw composite bounds
  let bMinX = Infinity;
  let bMaxX = -Infinity;
  let bMinY = Infinity;
  let bMaxY = -Infinity;
  for (const l of included) {
    const p = rawPositions.get(l.letterId)!;
    const hw = l.bbox2D.width * 0.5 * p.localScale;
    const hh = l.bbox2D.height * 0.5 * p.localScale;
    bMinX = Math.min(bMinX, p.x - hw);
    bMaxX = Math.max(bMaxX, p.x + hw);
    bMinY = Math.min(bMinY, p.y - hh);
    bMaxY = Math.max(bMaxY, p.y + hh);
  }
  const rawW = Math.max(10, bMaxX - bMinX);
  const rawH = Math.max(10, bMaxY - bMinY);

  // Auto-fit cleanly inside the calibrated installation area
  const fitW = (planeWidthMm * safeMarginRatio) / rawW;
  const fitH = (planeHeightMm * safeMarginRatio) / rawH;
  const autoFitScale = Math.min(fitW, fitH);
  const finalGlobalScale = autoFitScale * Math.max(0.15, composition.globalScale);

  const instances: ComposedLetterInstance[] = included.map((l) => {
    const p = rawPositions.get(l.letterId)!;
    const ov = composition.perLetter[l.letterId];
    return {
      letter: l,
      centerXMm: p.x * finalGlobalScale + composition.globalOffsetXMm + (ov?.offsetXMm ?? 0),
      centerYMm: p.y * finalGlobalScale + composition.globalOffsetYMm + (ov?.offsetYMm ?? 0),
      scale: finalGlobalScale * p.localScale,
      rotationDeg: p.rot,
      standoffMm: p.standoff,
      nativeWidthMm: l.bbox2D.width,
      nativeHeightMm: l.bbox2D.height,
      meshLocalCenterX: (l.bbox2D.minX + l.bbox2D.maxX) * 0.5,
      meshLocalCenterY: (l.bbox2D.minY + l.bbox2D.maxY) * 0.5,
    };
  });

  // Final bounds check for overflow warning
  let fMinX = Infinity;
  let fMaxX = -Infinity;
  let fMinY = Infinity;
  let fMaxY = -Infinity;
  for (const inst of instances) {
    const hw = inst.nativeWidthMm * 0.5 * inst.scale;
    const hh = inst.nativeHeightMm * 0.5 * inst.scale;
    fMinX = Math.min(fMinX, inst.centerXMm - hw);
    fMaxX = Math.max(fMaxX, inst.centerXMm + hw);
    fMinY = Math.min(fMinY, inst.centerYMm - hh);
    fMaxY = Math.max(fMaxY, inst.centerYMm + hh);
  }
  const halfPW = planeWidthMm * 0.5;
  const halfPH = planeHeightMm * 0.5;
  const overflowsArea =
    fMinX < -halfPW * 1.02 ||
    fMaxX > halfPW * 1.02 ||
    fMinY < -halfPH * 1.02 ||
    fMaxY > halfPH * 1.02;

  return {
    instances,
    boundsWidthMm: fMaxX - fMinX,
    boundsHeightMm: fMaxY - fMinY,
    autoFitScale,
    overflowsArea,
  };
}
