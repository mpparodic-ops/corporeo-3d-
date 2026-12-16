import type {
  BoundingBox2D,
  ContourNode,
  DetectedLetter,
  DxfParseResult,
  RawPolylineChain,
  Vec2,
} from '../types/corporeo';
import { parseDxfEntities, type SampledPrimitive } from './dxfImporter';

export function computeBBox2D(polygons: Vec2[][]): BoundingBox2D {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const poly of polygons) {
    for (const [x, y] of poly) {
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 };
  }

  return {
    minX,
    minY,
    maxX,
    maxY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

export function signedArea(poly: Vec2[]): number {
  let area = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = poly[i];
    const [x2, y2] = poly[(i + 1) % n];
    area += x1 * y2 - x2 * y1;
  }
  return area * 0.5;
}

export function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  const [px, py] = pt;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-18) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function deduplicatePoints(pts: Vec2[], closed: boolean, eps = 1e-5): Vec2[] {
  if (pts.length === 0) return [];
  const out: Vec2[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const prev = out[out.length - 1];
    if (Math.hypot(pts[i][0] - prev[0], pts[i][1] - prev[1]) > eps) {
      out.push(pts[i]);
    }
  }
  if (closed && out.length > 1) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first[0] - last[0], first[1] - last[1]) <= eps) {
      out.pop();
    }
  }
  return out;
}

function dist(a: Vec2, b: Vec2): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

/**
 * Stitches open primitives whose endpoints meet within snapToleranceMm into closed contours
 * without arbitrarily closing genuinely open paths.
 */
export function stitchPrimitives(
  primitives: SampledPrimitive[],
  unitScaleToMm: number,
  snapToleranceMm: number,
  allowCloseGapMm = 0
): RawPolylineChain[] {
  const chains: RawPolylineChain[] = [];
  const openPool: RawPolylineChain[] = [];

  for (const prim of primitives) {
    const scaled = prim.points.map(([x, y]): Vec2 => [x * unitScaleToMm, y * unitScaleToMm]);
    const cleaned = deduplicatePoints(scaled, prim.closed);
    if (cleaned.length < 2) continue;

    if (prim.closed && cleaned.length >= 3) {
      chains.push({
        id: prim.id,
        points: cleaned,
        closed: true,
        sourceEntityTypes: [prim.entityType],
        gapDistance: 0,
        layer: prim.layer,
      });
    } else {
      const start = cleaned[0];
      const end = cleaned[cleaned.length - 1];
      const gap = dist(start, end);
      if (cleaned.length >= 3 && gap <= snapToleranceMm) {
        cleaned.pop();
        chains.push({
          id: prim.id,
          points: cleaned,
          closed: true,
          sourceEntityTypes: [prim.entityType],
          gapDistance: gap,
          layer: prim.layer,
        });
      } else {
        openPool.push({
          id: prim.id,
          points: cleaned,
          closed: false,
          sourceEntityTypes: [prim.entityType],
          gapDistance: gap,
          layer: prim.layer,
        });
      }
    }
  }

  // Stitch open chains greedily
  const used = new Array<boolean>(openPool.length).fill(false);

  for (let i = 0; i < openPool.length; i++) {
    if (used[i]) continue;
    used[i] = true;

    let current = [...openPool[i].points];
    const entityTypes = new Set(openPool[i].sourceEntityTypes);
    const layer = openPool[i].layer;

    let merged = true;
    while (merged) {
      merged = false;
      const head = current[0];
      const tail = current[current.length - 1];

      let bestIdx = -1;
      let bestDist = snapToleranceMm;
      let mode: 'tail-start' | 'tail-end' | 'head-end' | 'head-start' = 'tail-start';

      for (let j = 0; j < openPool.length; j++) {
        if (used[j]) continue;
        const cand = openPool[j].points;
        const cStart = cand[0];
        const cEnd = cand[cand.length - 1];

        const d1 = dist(tail, cStart);
        if (d1 <= bestDist) {
          bestDist = d1;
          bestIdx = j;
          mode = 'tail-start';
        }
        const d2 = dist(tail, cEnd);
        if (d2 <= bestDist) {
          bestDist = d2;
          bestIdx = j;
          mode = 'tail-end';
        }
        const d3 = dist(head, cEnd);
        if (d3 <= bestDist) {
          bestDist = d3;
          bestIdx = j;
          mode = 'head-end';
        }
        const d4 = dist(head, cStart);
        if (d4 <= bestDist) {
          bestDist = d4;
          bestIdx = j;
          mode = 'head-start';
        }
      }

      if (bestIdx !== -1) {
        used[bestIdx] = true;
        for (const t of openPool[bestIdx].sourceEntityTypes) entityTypes.add(t);
        const seg = openPool[bestIdx].points;
        if (mode === 'tail-start') {
          current.push(...seg.slice(1));
        } else if (mode === 'tail-end') {
          current.push(...[...seg].reverse().slice(1));
        } else if (mode === 'head-end') {
          current = [...seg.slice(0, -1), ...current];
        } else {
          current = [...[...seg].reverse().slice(0, -1), ...current];
        }
        merged = true;
      }
    }

    const gap = dist(current[0], current[current.length - 1]);
    const canClose =
      current.length >= 3 && (gap <= snapToleranceMm || (allowCloseGapMm > 0 && gap <= allowCloseGapMm));

    if (canClose && gap <= snapToleranceMm) {
      current.pop();
    }

    const cleaned = deduplicatePoints(current, canClose);
    chains.push({
      id: `chain_${chains.length}`,
      points: cleaned,
      closed: canClose && cleaned.length >= 3,
      sourceEntityTypes: Array.from(entityTypes),
      gapDistance: canClose ? 0 : gap,
      layer,
    });
  }

  return chains;
}

/**
 * Checks whether a closed polygon self-intersects (non-adjacent segment crossings).
 */
export function hasSelfIntersection(poly: Vec2[]): boolean {
  const n = poly.length;
  if (n < 4) return false;

  const orient = (a: Vec2, b: Vec2, c: Vec2) =>
    (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

  const segmentsIntersect = (a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): boolean => {
    const minAx = Math.min(a1[0], a2[0]),
      maxAx = Math.max(a1[0], a2[0]);
    const minAy = Math.min(a1[1], a2[1]),
      maxAy = Math.max(a1[1], a2[1]);
    const minBx = Math.min(b1[0], b2[0]),
      maxBx = Math.max(b1[0], b2[0]);
    const minBy = Math.min(b1[1], b2[1]),
      maxBy = Math.max(b1[1], b2[1]);

    if (maxAx < minBx || maxBx < minAx || maxAy < minBy || maxBy < minAy) return false;

    const d1 = orient(b1, b2, a1);
    const d2 = orient(b1, b2, a2);
    const d3 = orient(a1, a2, b1);
    const d4 = orient(a1, a2, b2);

    return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) &&
      ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
  };

  for (let i = 0; i < n; i++) {
    const a1 = poly[i];
    const a2 = poly[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue; // adjacent
      const b1 = poly[j];
      const b2 = poly[(j + 1) % n];
      if (segmentsIntersect(a1, a2, b1, b2)) return true;
    }
  }
  return false;
}

/**
 * Builds an inclusion tree (outer perimeter -> holes -> nested islands) from closed contours.
 */
export function buildContourHierarchy(closedChains: RawPolylineChain[]): ContourNode[] {
  const nodes: ContourNode[] = closedChains
    .map((chain) => {
      const sArea = signedArea(chain.points);
      const absArea = Math.abs(sArea);
      return {
        id: chain.id,
        points: chain.points,
        signedArea: sArea,
        absArea,
        bbox: computeBBox2D([chain.points]),
        depth: 0,
        isHole: false,
        parentId: null as string | null,
        childrenIds: [] as string[],
      };
    })
    .filter((n) => n.absArea > 1e-4);

  // Sort largest area first so parents always precede children
  nodes.sort((a, b) => b.absArea - a.absArea);

  for (let i = 0; i < nodes.length; i++) {
    const child = nodes[i];
    // Test multiple sample points from child (vertices & midpoints) against larger contours
    const samplePts: Vec2[] = [child.points[0]];
    if (child.points.length >= 2) {
      samplePts.push([
        (child.points[0][0] + child.points[1][0]) * 0.5,
        (child.points[0][1] + child.points[1][1]) * 0.5,
      ]);
    }
    if (child.points.length >= 3) {
      samplePts.push(child.points[Math.floor(child.points.length / 2)]);
    }

    // Immediate parent is the smallest-area contour that strictly contains child
    for (let j = i - 1; j >= 0; j--) {
      const candParent = nodes[j];
      if (
        child.bbox.minX < candParent.bbox.minX - 1e-5 ||
        child.bbox.maxX > candParent.bbox.maxX + 1e-5 ||
        child.bbox.minY < candParent.bbox.minY - 1e-5 ||
        child.bbox.maxY > candParent.bbox.maxY + 1e-5
      ) {
        continue;
      }

      const insideCount = samplePts.filter((pt) => pointInPolygon(pt, candParent.points)).length;
      if (insideCount >= Math.ceil(samplePts.length / 2)) {
        child.parentId = candParent.id;
        candParent.childrenIds.push(child.id);
        break;
      }
    }
  }

  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const node of nodes) {
    let depth = 0;
    let curr: ContourNode | undefined = node;
    while (curr?.parentId) {
      depth++;
      curr = byId.get(curr.parentId);
    }
    node.depth = depth;
    node.isHole = depth % 2 === 1;

    // Normalize winding: CCW (positive) for outer/island (even depth), CW (negative) for holes (odd depth)
    if (!node.isHole && node.signedArea < 0) {
      node.points = [...node.points].reverse();
      node.signedArea = -node.signedArea;
    } else if (node.isHole && node.signedArea > 0) {
      node.points = [...node.points].reverse();
      node.signedArea = -node.signedArea;
    }
  }

  return nodes;
}

function xOverlapRatio(a: BoundingBox2D, b: BoundingBox2D): number {
  const overlap = Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX));
  const minWidth = Math.max(1e-6, Math.min(a.width, b.width));
  return overlap / minWidth;
}

/**
 * Groups hierarchical contours into logical letters (handling multi-island characters like i, j, ñ).
 */
export function groupContoursIntoLetters(
  nodes: ContourNode[],
  scaleMode: 'targetHeight' | 'native',
  targetHeightMm: number
): { letters: DetectedLetter[]; overallBBox: BoundingBox2D } {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const topOuters = nodes.filter((n) => n.depth === 0);

  if (topOuters.length === 0) {
    return {
      letters: [],
      overallBBox: { minX: 0, minY: 0, maxX: 0, maxY: 0, width: 0, height: 0 },
    };
  }

  const collectTree = (root: ContourNode): ContourNode[] => {
    const out: ContourNode[] = [root];
    for (const cid of root.childrenIds) {
      const child = byId.get(cid);
      if (child) out.push(...collectTree(child));
    }
    return out;
  };

  // Sort top-level outer islands left-to-right
  topOuters.sort((a, b) => a.bbox.minX - b.bbox.minX);

  // Merge vertically stacked accents/dots (i, j, ñ, !) that share horizontal span
  const groups: ContourNode[][] = topOuters.map((outer) => [outer]);
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < groups.length; i++) {
      const boxA = computeBBox2D(groups[i].map((n) => n.points));
      for (let j = i + 1; j < groups.length; j++) {
        const boxB = computeBBox2D(groups[j].map((n) => n.points));
        const overlap = xOverlapRatio(boxA, boxB);
        const verticalGap = Math.max(0, Math.max(boxA.minY, boxB.minY) - Math.min(boxA.maxY, boxB.maxY));
        const maxH = Math.max(boxA.height, boxB.height);
        // Merge if significant horizontal overlap AND one is smaller (dot/accent) or vertically aligned
        const areaA = groups[i].reduce((s, n) => s + n.absArea, 0);
        const areaB = groups[j].reduce((s, n) => s + n.absArea, 0);
        const sizeRatio = Math.min(areaA, areaB) / Math.max(areaA, areaB);

        if (overlap > 0.5 && verticalGap < maxH * 0.7 && sizeRatio < 0.45) {
          groups[i].push(...groups[j]);
          groups.splice(j, 1);
          merged = true;
          break;
        }
      }
      if (merged) break;
    }
  }

  const allRawPolys = nodes.map((n) => n.points);
  const overallRawBBox = computeBBox2D(allRawPolys);

  const uniformScale =
    scaleMode === 'targetHeight' && overallRawBBox.height > 1e-6
      ? targetHeightMm / overallRawBBox.height
      : 1;

  const overallBBox: BoundingBox2D = {
    minX: overallRawBBox.minX * uniformScale,
    minY: overallRawBBox.minY * uniformScale,
    maxX: overallRawBBox.maxX * uniformScale,
    maxY: overallRawBBox.maxY * uniformScale,
    width: overallRawBBox.width * uniformScale,
    height: overallRawBBox.height * uniformScale,
  };

  const letters: DetectedLetter[] = groups.map((rootGroup, idx) => {
    const fullNodes: ContourNode[] = [];
    for (const root of rootGroup) {
      fullNodes.push(...collectTree(root));
    }

    const rawPolygons = fullNodes.map((n) => n.points);
    const rawBox = computeBBox2D(rawPolygons);

    // Normalize each letter's local origin to (0, 0) at bottom-left after uniform scaling
    const scaledPolygons = fullNodes.map((n) =>
      n.points.map(([x, y]): Vec2 => [
        (x - rawBox.minX) * uniformScale,
        (y - rawBox.minY) * uniformScale,
      ])
    );

    const bbox = computeBBox2D(scaledPolygons);
    const outerContours = fullNodes.filter((n) => n.depth === 0);
    const holeContours = fullNodes.filter((n) => n.depth === 1);
    const islandContours = fullNodes.filter((n) => n.depth >= 2);
    const counterformCount = holeContours.length;

    const labelSuffix =
      counterformCount > 0
        ? ` (${counterformCount} contraforma${counterformCount > 1 ? 's' : ''})`
        : outerContours.length > 1
          ? ` (${outerContours.length} islas)`
          : '';

    return {
      id: `letter_${idx + 1}`,
      name: `Letra ${idx + 1}${labelSuffix}`,
      index: idx,
      outerContours,
      holeContours,
      islandContours,
      allPolygons: scaledPolygons,
      rawPolygons,
      bbox,
      counterformCount,
      hasOpenContours: false,
      openContourWarnings: [],
    };
  });

  return { letters, overallBBox };
}

/**
 * Full DXF processing entry point: parses entities, stitches contours, detects open loops,
 * builds containment hierarchy, and groups detected letters.
 */
export function processDxfFile(
  fileName: string,
  dxfText: string,
  options: {
    unitScaleToMmOverride?: number;
    scaleMode: 'targetHeight' | 'native';
    targetHeightMm: number;
    snapToleranceMm: number;
    autoCloseGapMm: number;
    curveResolution: number;
  }
): DxfParseResult {
  const warnings: string[] = [];
  const errors: string[] = [];

  const extraction = parseDxfEntities(dxfText, options.curveResolution);
  warnings.push(...extraction.warnings);

  const unitScale = options.unitScaleToMmOverride ?? extraction.recommendedScaleToMm;

  if (extraction.primitives.length === 0) {
    errors.push('El archivo DXF no contiene entidades vectoriales compatibles (LINE, LWPOLYLINE, POLYLINE, ARC, CIRCLE, ELLIPSE, SPLINE).');
  }

  const rawChains = stitchPrimitives(
    extraction.primitives,
    unitScale,
    options.snapToleranceMm,
    options.autoCloseGapMm
  );

  const openChains = rawChains.filter((c) => !c.closed);
  const closedChains = rawChains.filter((c) => c.closed);

  if (openChains.length > 0) {
    for (const oc of openChains) {
      warnings.push(
        `Contorno abierto detectado (${oc.id}, entidades: ${oc.sourceEntityTypes.join('+')}, brecha de ${oc.gapDistance.toFixed(3)} mm). No se cerró automáticamente.`
      );
    }
  }

  // Check self-intersections
  for (const cc of closedChains) {
    if (hasSelfIntersection(cc.points)) {
      warnings.push(
        `Posible autointersección detectada en contorno ${cc.id} (${cc.sourceEntityTypes.join('+')}). Se regularizará con Manifold CrossSection.`
      );
    }
  }

  const closedContours = buildContourHierarchy(closedChains);
  const { letters, overallBBox } = groupContoursIntoLetters(
    closedContours,
    options.scaleMode,
    options.targetHeightMm
  );

  if (closedContours.length === 0 && extraction.primitives.length > 0) {
    errors.push(
      'No se encontraron contornos cerrados válidos. Verifica que las letras estén convertidas a curvas cerradas.'
    );
  }

  return {
    fileName,
    rawText: dxfText,
    detectedUnit: extraction.detectedUnit,
    insunitsRaw: extraction.insunitsRaw,
    recommendedScaleToMm: extraction.recommendedScaleToMm,
    entityCounts: extraction.entityCounts,
    unsupportedEntities: extraction.unsupportedEntities,
    rawChains,
    openChains,
    closedContours,
    letters,
    overallBBox,
    warnings,
    errors,
  };
}
