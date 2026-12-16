import DxfParser, {
  type IArcEntity,
  type ICircleEntity,
  type IDxf,
  type IEllipseEntity,
  type IEntity,
  type IInsertEntity,
  type ILineEntity,
  type ILwpolylineEntity,
  type IPolylineEntity,
  type ISplineEntity,
} from 'dxf-parser';
import type { DxfUnitCode, Vec2 } from '../types/corporeo';
import { UNIT_TO_MM } from '../types/defaults';

export interface SampledPrimitive {
  id: string;
  entityType: string;
  points: Vec2[];
  closed: boolean;
  layer?: string;
}

export interface DxfRawExtraction {
  detectedUnit: DxfUnitCode;
  insunitsRaw: number | undefined;
  recommendedScaleToMm: number;
  entityCounts: Record<string, number>;
  unsupportedEntities: string[];
  primitives: SampledPrimitive[];
  warnings: string[];
}

function mapInsunits(raw: unknown): DxfUnitCode {
  if (typeof raw !== 'number') return 'unknown';
  switch (raw) {
    case 1:
      return 'in';
    case 2:
      return 'ft';
    case 4:
      return 'mm';
    case 5:
      return 'cm';
    case 6:
      return 'm';
    default:
      return 'unknown';
  }
}

function sampleBulgeArc(p1: Vec2, p2: Vec2, bulge: number, curveResolution: number): Vec2[] {
  const dx = p2[0] - p1[0];
  const dy = p2[1] - p1[1];
  const chordLen = Math.hypot(dx, dy);
  if (chordLen < 1e-9 || Math.abs(bulge) < 1e-7) {
    return [p2];
  }

  const theta = 4 * Math.atan(bulge);
  const r = (chordLen / 2) * ((1 + bulge * bulge) / (2 * Math.abs(bulge)));
  const sagittaShift = (chordLen / 2) * ((1 - bulge * bulge) / (2 * bulge));
  const mx = (p1[0] + p2[0]) / 2;
  const my = (p1[1] + p2[1]) / 2;
  const nx = -dy / chordLen;
  const ny = dx / chordLen;

  const cx = mx + nx * sagittaShift;
  const cy = my + ny * sagittaShift;
  const startAngle = Math.atan2(p1[1] - cy, p1[0] - cx);

  const steps = Math.max(2, Math.ceil((Math.abs(theta) / (2 * Math.PI)) * curveResolution));
  const pts: Vec2[] = [];
  for (let i = 1; i < steps; i++) {
    const angle = startAngle + (i / steps) * theta;
    pts.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
  }
  pts.push(p2);
  return pts;
}

function samplePolylineVertices(
  vertices: Array<{ x: number; y: number; bulge?: number }>,
  closed: boolean,
  curveResolution: number
): Vec2[] {
  if (vertices.length === 0) return [];
  const pts: Vec2[] = [[vertices[0].x, vertices[0].y]];

  const segCount = closed ? vertices.length : vertices.length - 1;
  for (let i = 0; i < segCount; i++) {
    const curr = vertices[i];
    const next = vertices[(i + 1) % vertices.length];
    const p1: Vec2 = [curr.x, curr.y];
    const p2: Vec2 = [next.x, next.y];
    const bulge = curr.bulge ?? 0;

    if (Math.abs(bulge) > 1e-7) {
      const arcPts = sampleBulgeArc(p1, p2, bulge, curveResolution);
      // Avoid duplicating final point if closing loop onto vertex 0
      if (closed && i === segCount - 1) {
        for (let k = 0; k < arcPts.length - 1; k++) {
          pts.push(arcPts[k]);
        }
      } else {
        pts.push(...arcPts);
      }
    } else if (!(closed && i === segCount - 1)) {
      pts.push(p2);
    }
  }
  return pts;
}

/**
 * Evaluates a B-spline at parameter u using De Boor's algorithm.
 */
function evaluateBSplinePoint(
  u: number,
  degree: number,
  knots: number[],
  controlPoints: Array<{ x: number; y: number }>
): Vec2 {
  const n = controlPoints.length - 1;
  if (n < 0) return [0, 0];
  if (degree <= 0 || knots.length < n + degree + 2) {
    const idx = Math.min(n, Math.max(0, Math.round(u * n)));
    return [controlPoints[idx].x, controlPoints[idx].y];
  }

  // Find knot span k in [degree, n]
  let k = degree;
  if (u >= knots[n + 1]) {
    k = n;
  } else {
    for (let i = degree; i <= n; i++) {
      if (u >= knots[i] && u < knots[i + 1]) {
        k = i;
        break;
      }
    }
  }

  const d: Vec2[] = [];
  for (let j = 0; j <= degree; j++) {
    const idx = Math.min(n, Math.max(0, k - degree + j));
    d.push([controlPoints[idx].x, controlPoints[idx].y]);
  }

  for (let r = 1; r <= degree; r++) {
    for (let j = degree; j >= r; j--) {
      const leftKnot = knots[j + k - degree];
      const rightKnot = knots[j + 1 + k - r];
      const denom = rightKnot - leftKnot;
      const alpha = Math.abs(denom) < 1e-12 ? 0 : (u - leftKnot) / denom;
      d[j] = [
        (1 - alpha) * d[j - 1][0] + alpha * d[j][0],
        (1 - alpha) * d[j - 1][1] + alpha * d[j][1],
      ];
    }
  }

  return d[degree];
}

function sampleCatmullRom(fitPoints: Array<{ x: number; y: number }>, closed: boolean, stepsPerSeg: number): Vec2[] {
  if (fitPoints.length < 2) return fitPoints.map((p) => [p.x, p.y]);
  const pts: Vec2[] = [];
  const n = fitPoints.length;
  const segCount = closed ? n : n - 1;

  for (let i = 0; i < segCount; i++) {
    const p0 = fitPoints[closed ? (i - 1 + n) % n : Math.max(0, i - 1)];
    const p1 = fitPoints[i];
    const p2 = fitPoints[(i + 1) % n];
    const p3 = fitPoints[closed ? (i + 2) % n : Math.min(n - 1, i + 2)];

    for (let s = 0; s < stepsPerSeg; s++) {
      const t = s / stepsPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const x =
        0.5 *
        (2 * p1.x +
          (-p0.x + p2.x) * t +
          (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
          (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3);
      const y =
        0.5 *
        (2 * p1.y +
          (-p0.y + p2.y) * t +
          (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
          (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3);
      pts.push([x, y]);
    }
  }
  if (!closed) {
    pts.push([fitPoints[n - 1].x, fitPoints[n - 1].y]);
  }
  return pts;
}

function sampleSpline(entity: ISplineEntity, curveResolution: number): { points: Vec2[]; closed: boolean } {
  const closed = Boolean(entity.closed || entity.periodic);
  const ctrl = entity.controlPoints;
  const fit = entity.fitPoints;

  if (ctrl && ctrl.length >= 2) {
    const degree = entity.degreeOfSplineCurve ?? 3;
    let knots = entity.knotValues;
    if (!knots || knots.length < ctrl.length + degree + 1) {
      // Synthesize uniform clamped knot vector
      const m = ctrl.length + degree + 1;
      knots = [];
      for (let i = 0; i < m; i++) {
        if (i <= degree) knots.push(0);
        else if (i >= m - degree - 1) knots.push(ctrl.length - degree);
        else knots.push(i - degree);
      }
    }

    const uMin = knots[degree];
    const uMax = knots[ctrl.length];
    const totalSamples = Math.max(16, Math.ceil((ctrl.length * curveResolution) / 4));
    const pts: Vec2[] = [];

    for (let i = 0; i <= totalSamples; i++) {
      if (closed && i === totalSamples) break;
      const u = uMin + ((uMax - uMin) * i) / totalSamples;
      pts.push(evaluateBSplinePoint(u, degree, knots, ctrl));
    }
    return { points: pts, closed };
  }

  if (fit && fit.length >= 2) {
    const stepsPerSeg = Math.max(4, Math.ceil(curveResolution / 4));
    return { points: sampleCatmullRom(fit, closed, stepsPerSeg), closed };
  }

  return { points: [], closed: false };
}

function transformPoint2D(
  p: Vec2,
  tx: number,
  ty: number,
  sx: number,
  sy: number,
  rotDeg: number
): Vec2 {
  const rad = (rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const x = p[0] * sx;
  const y = p[1] * sy;
  return [x * cos - y * sin + tx, x * sin + y * cos + ty];
}

function extractEntitiesRecursive(
  entities: IEntity[],
  dxf: IDxf,
  curveResolution: number,
  entityCounts: Record<string, number>,
  unsupportedSet: Set<string>,
  primitives: SampledPrimitive[],
  warnings: string[],
  transform: { tx: number; ty: number; sx: number; sy: number; rotDeg: number },
  depth = 0
): void {
  if (depth > 8) {
    warnings.push('Se alcanzó el límite de profundidad de bloques INSERT anidados.');
    return;
  }

  for (let idx = 0; idx < entities.length; idx++) {
    const entity = entities[idx];
    const type = entity.type;
    entityCounts[type] = (entityCounts[type] ?? 0) + 1;

    const pushPrimitive = (rawPts: Vec2[], closed: boolean) => {
      if (rawPts.length < 2) return;
      const transformed = rawPts.map((pt) =>
        transformPoint2D(pt, transform.tx, transform.ty, transform.sx, transform.sy, transform.rotDeg)
      );
      primitives.push({
        id: `prim_${primitives.length}`,
        entityType: type,
        points: transformed,
        closed,
        layer: entity.layer,
      });
    };

    switch (type) {
      case 'LINE': {
        const line = entity as ILineEntity;
        if (line.vertices && line.vertices.length >= 2) {
          pushPrimitive(
            [
              [line.vertices[0].x, line.vertices[0].y],
              [line.vertices[1].x, line.vertices[1].y],
            ],
            false
          );
        }
        break;
      }

      case 'LWPOLYLINE': {
        const poly = entity as ILwpolylineEntity;
        if (poly.vertices && poly.vertices.length >= 2) {
          const mirrorX = poly.extrusionDirectionZ !== undefined && poly.extrusionDirectionZ < 0 ? -1 : 1;
          const verts = poly.vertices.map((v) => ({
            x: v.x * mirrorX,
            y: v.y,
            bulge: (v.bulge ?? 0) * mirrorX,
          }));
          const pts = samplePolylineVertices(verts, Boolean(poly.shape), curveResolution);
          pushPrimitive(pts, Boolean(poly.shape));
        }
        break;
      }

      case 'POLYLINE': {
        const poly = entity as IPolylineEntity;
        if (poly.vertices && poly.vertices.length >= 2) {
          const verts = poly.vertices.map((v) => ({
            x: v.x,
            y: v.y,
            bulge: v.bulge ?? 0,
          }));
          const pts = samplePolylineVertices(verts, Boolean(poly.shape), curveResolution);
          pushPrimitive(pts, Boolean(poly.shape));
        }
        break;
      }

      case 'CIRCLE': {
        const circle = entity as ICircleEntity;
        if (circle.center && circle.radius > 0) {
          const steps = Math.max(16, curveResolution);
          const pts: Vec2[] = [];
          for (let i = 0; i < steps; i++) {
            const angle = (i / steps) * 2 * Math.PI;
            pts.push([
              circle.center.x + circle.radius * Math.cos(angle),
              circle.center.y + circle.radius * Math.sin(angle),
            ]);
          }
          pushPrimitive(pts, true);
        }
        break;
      }

      case 'ARC': {
        const arc = entity as IArcEntity;
        if (arc.center && arc.radius > 0) {
          const mirrorX = arc.extrusionDirectionZ !== undefined && arc.extrusionDirectionZ < 0 ? -1 : 1;
          const start = arc.startAngle ?? 0;
          let end = arc.endAngle ?? Math.PI * 2;
          let sweep = end - start;
          if (sweep <= 0) sweep += Math.PI * 2;
          const steps = Math.max(4, Math.ceil((sweep / (2 * Math.PI)) * curveResolution));
          const pts: Vec2[] = [];
          for (let i = 0; i <= steps; i++) {
            const a = start + (i / steps) * sweep;
            pts.push([
              (arc.center.x + arc.radius * Math.cos(a)) * mirrorX,
              arc.center.y + arc.radius * Math.sin(a),
            ]);
          }
          pushPrimitive(pts, false);
        }
        break;
      }

      case 'ELLIPSE': {
        const ell = entity as IEllipseEntity;
        if (ell.center && ell.majorAxisEndPoint) {
          const mx = ell.majorAxisEndPoint.x;
          const my = ell.majorAxisEndPoint.y;
          const ratio = ell.axisRatio || 1;
          const minorX = -my * ratio;
          const minorY = mx * ratio;
          const start = ell.startAngle ?? 0;
          const end = ell.endAngle ?? Math.PI * 2;
          let sweep = end - start;
          if (sweep <= 0) sweep += Math.PI * 2;
          const isFull = Math.abs(sweep - Math.PI * 2) < 1e-4;
          const steps = Math.max(12, Math.ceil((sweep / (2 * Math.PI)) * curveResolution));
          const pts: Vec2[] = [];
          for (let i = 0; i <= (isFull ? steps - 1 : steps); i++) {
            const t = start + (i / steps) * sweep;
            pts.push([
              ell.center.x + mx * Math.cos(t) + minorX * Math.sin(t),
              ell.center.y + my * Math.cos(t) + minorY * Math.sin(t),
            ]);
          }
          pushPrimitive(pts, isFull);
        }
        break;
      }

      case 'SPLINE': {
        const spline = entity as ISplineEntity;
        const { points, closed } = sampleSpline(spline, curveResolution);
        if (points.length >= 2) {
          pushPrimitive(points, closed);
        }
        break;
      }

      case 'INSERT': {
        const insert = entity as IInsertEntity;
        const block = dxf.blocks?.[insert.name];
        if (block && block.entities?.length) {
          const cols = Math.max(1, insert.columnCount ?? 1);
          const rows = Math.max(1, insert.rowCount ?? 1);
          const colSp = insert.columnSpacing ?? 0;
          const rowSp = insert.rowSpacing ?? 0;
          for (let r = 0; r < rows; r++) {
            for (let c = 0; c < cols; c++) {
              const bx = (insert.position?.x ?? 0) + c * colSp;
              const by = (insert.position?.y ?? 0) + r * rowSp;
              const childPt = transformPoint2D(
                [bx, by],
                transform.tx,
                transform.ty,
                transform.sx,
                transform.sy,
                transform.rotDeg
              );
              extractEntitiesRecursive(
                block.entities,
                dxf,
                curveResolution,
                entityCounts,
                unsupportedSet,
                primitives,
                warnings,
                {
                  tx: childPt[0],
                  ty: childPt[1],
                  sx: transform.sx * (insert.xScale ?? 1),
                  sy: transform.sy * (insert.yScale ?? 1),
                  rotDeg: transform.rotDeg + (insert.rotation ?? 0),
                },
                depth + 1
              );
            }
          }
        } else {
          warnings.push(`Bloque INSERT "${insert.name}" sin geometría o no encontrado.`);
        }
        break;
      }

      default: {
        unsupportedSet.add(type);
        break;
      }
    }
  }
}

/**
 * Parses raw DXF text, detects units, and samples all supported 2D geometric entities.
 */
export function parseDxfEntities(dxfText: string, curveResolution = 32): DxfRawExtraction {
  const parser = new DxfParser();
  const dxf = parser.parseSync(dxfText);
  if (!dxf) {
    throw new Error('No se pudo analizar el archivo DXF (resultado vacío o formato inválido).');
  }

  const insunitsRaw = typeof dxf.header?.$INSUNITS === 'number' ? dxf.header.$INSUNITS : undefined;
  const detectedUnit = mapInsunits(insunitsRaw);
  const recommendedScaleToMm = UNIT_TO_MM[detectedUnit];

  const entityCounts: Record<string, number> = {};
  const unsupportedSet = new Set<string>();
  const primitives: SampledPrimitive[] = [];
  const warnings: string[] = [];

  if (detectedUnit === 'unknown') {
    warnings.push(
      'El archivo DXF no especifica unidad ($INSUNITS). Confirma si el dibujo está en mm, cm, m o pulgadas.'
    );
  }

  extractEntitiesRecursive(
    dxf.entities ?? [],
    dxf,
    curveResolution,
    entityCounts,
    unsupportedSet,
    primitives,
    warnings,
    { tx: 0, ty: 0, sx: 1, sy: 1, rotDeg: 0 }
  );

  const unsupportedEntities = Array.from(unsupportedSet);
  if (unsupportedEntities.length > 0) {
    warnings.push(
      `Entidades omitidas (convertir a curvas antes de exportar desde CorelDRAW/CAD): ${unsupportedEntities.join(', ')}`
    );
  }

  return {
    detectedUnit,
    insunitsRaw,
    recommendedScaleToMm,
    entityCounts,
    unsupportedEntities,
    primitives,
    warnings,
  };
}
