import * as THREE from 'three';
import { jsPDF } from 'jspdf';
import type { ComposedLetterInstance } from './signCompositionEngine';
import { getSignagePreset } from './signagePresetLibrary';
import { mmToDisplayUnit, type CommercialProject } from '../types/commercial';

/**
 * Builds a TRUE silhouette-matched backlit halo texture from the REAL 2D CAD contours
 * (including counterforms via `evenodd` rule) of every composed letter.
 * Zero rectangular glow decals behind whole words!
 */
export function createSilhouetteHaloTexture(
  instances: ComposedLetterInstance[],
  planeWidthMm: number,
  planeHeightMm: number,
  spreadMm: number,
  colorHex: string
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined' || instances.length === 0) return null;

  const padMm = Math.max(40, spreadMm * 2.4);
  const totalW = planeWidthMm + padMm * 2;
  const totalH = planeHeightMm + padMm * 2;
  const maxTexW = 768;
  const texW = maxTexW;
  const texH = Math.max(128, Math.min(768, Math.round((totalH / totalW) * texW)));
  const pxPerMm = texW / totalW;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = texW;
  maskCanvas.height = texH;
  const mctx = maskCanvas.getContext('2d');
  if (!mctx) return null;

  // Draw exact real CAD outer contours & counterforms using evenodd fill
  mctx.clearRect(0, 0, texW, texH);
  mctx.fillStyle = colorHex;

  for (const inst of instances) {
    const polys = inst.letter.acrylicPolygons;
    mctx.save();
    const cx = (inst.centerXMm + totalW * 0.5) * pxPerMm;
    const cy = (totalH * 0.5 - inst.centerYMm) * pxPerMm;
    mctx.translate(cx, cy);
    mctx.rotate(-THREE.MathUtils.degToRad(inst.rotationDeg));
    mctx.scale(inst.scale * pxPerMm, -inst.scale * pxPerMm);
    mctx.translate(-inst.meshLocalCenterX, -inst.meshLocalCenterY);

    if (polys && polys.length > 0) {
      mctx.beginPath();
      for (const ring of polys) {
        if (ring.length < 3) continue;
        mctx.moveTo(ring[0][0], ring[0][1]);
        for (let i = 1; i < ring.length; i++) {
          mctx.lineTo(ring[i][0], ring[i][1]);
        }
        mctx.closePath();
      }
      mctx.fill('evenodd');
    } else if (inst.letter.bodyMesh) {
      // Fallback: project real body mesh front triangles directly
      const pos = inst.letter.bodyMesh.positions;
      const idx = inst.letter.bodyMesh.indices;
      const maxZ = inst.letter.bodyMesh.bbox.max[2];
      mctx.beginPath();
      for (let i = 0; i < idx.length; i += 3) {
        const i0 = idx[i] * 3;
        const i1 = idx[i + 1] * 3;
        const i2 = idx[i + 2] * 3;
        if (pos[i0 + 2] < maxZ - 4 && pos[i1 + 2] < maxZ - 4 && pos[i2 + 2] < maxZ - 4) continue;
        mctx.moveTo(pos[i0], pos[i0 + 1]);
        mctx.lineTo(pos[i1], pos[i1 + 1]);
        mctx.lineTo(pos[i2], pos[i2 + 1]);
        mctx.closePath();
      }
      mctx.fill();
    }
    mctx.restore();
  }

  // Blur mask onto output canvas in multi-pass feathered layers for smooth architectural halo
  const outCanvas = document.createElement('canvas');
  outCanvas.width = texW;
  outCanvas.height = texH;
  const octx = outCanvas.getContext('2d');
  if (!octx) return null;

  const blurPx = Math.max(4, Math.min(36, spreadMm * pxPerMm * 0.72));
  octx.clearRect(0, 0, texW, texH);
  octx.filter = `blur(${blurPx * 0.5}px)`;
  octx.globalAlpha = 0.85;
  octx.drawImage(maskCanvas, 0, 0);
  octx.filter = `blur(${blurPx}px)`;
  octx.globalAlpha = 0.7;
  octx.drawImage(maskCanvas, 0, 0);
  octx.filter = `blur(${blurPx * 1.7}px)`;
  octx.globalAlpha = 0.4;
  octx.drawImage(maskCanvas, 0, 0);
  octx.filter = 'none';

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates procedural signage panel texture (brushed ACM, woven banner, matte PVC, ribbed sheet).
 */
export function createSignagePanelTexture(
  style: 'acm' | 'flat-sheet' | 'trapezoidal' | 'pvc' | 'acrylic' | 'banner' | 'lightbox',
  baseHex: string
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, w, h);

  let seed = 9001;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  if (style === 'acm' || style === 'flat-sheet') {
    // Subtle brushed horizontal aluminum sheen
    for (let y = 0; y < h; y += 1) {
      const a = 0.015 + rand() * 0.02;
      ctx.fillStyle = rand() > 0.5 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a})`;
      ctx.fillRect(0, y, w, 1);
    }
    // Subtle panel seam joint lines
    ctx.strokeStyle = 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(w / 3, 0);
    ctx.lineTo(w / 3, h);
    ctx.moveTo((w * 2) / 3, 0);
    ctx.lineTo((w * 2) / 3, h);
    ctx.stroke();
  } else if (style === 'trapezoidal') {
    const ribW = 24;
    for (let x = 0; x < w; x += ribW) {
      const g = ctx.createLinearGradient(x, 0, x + ribW, 0);
      g.addColorStop(0.0, 'rgba(0,0,0,0.34)');
      g.addColorStop(0.22, 'rgba(255,255,255,0.12)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.04)');
      g.addColorStop(0.78, 'rgba(0,0,0,0.22)');
      g.addColorStop(1.0, 'rgba(0,0,0,0.34)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, ribW, h);
    }
  } else if (style === 'banner') {
    // Fine vinyl canvas weave
    ctx.fillStyle = 'rgba(0,0,0,0.035)';
    for (let y = 0; y < h; y += 4) ctx.fillRect(0, y, w, 1);
    for (let x = 0; x < w; x += 4) ctx.fillRect(x, 0, 1, h);
    // Subtle perimeter grommet shadow dots
    ctx.fillStyle = 'rgba(30,41,59,0.45)';
    for (let x = 24; x < w; x += 64) {
      ctx.beginPath();
      ctx.arc(x, 10, 3.2, 0, Math.PI * 2);
      ctx.arc(x, h - 10, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (style === 'pvc') {
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.028)';
      ctx.fillRect(rand() * w, rand() * h, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Exports a clean client-ready Commercial Proposal PDF using jsPDF.
 */
export async function exportCommercialProposalPdf(params: {
  project: CommercialProject;
  renderDataUrl: string;
  originalDataUrl: string | null;
  letterNames: string[];
  totalLeds: number;
  depthMm: number;
  printMaterial: string;
}): Promise<Uint8Array> {
  const { project, renderDataUrl, originalDataUrl, letterNames, totalLeds, depthMm, printMaterial } = params;
  const preset = getSignagePreset(project.signageType);
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();

  // Header band (META PIXEL dark navy)
  doc.setFillColor(11, 16, 32);
  doc.rect(0, 0, pageW, 24, 'F');
  doc.setFillColor(41, 182, 255);
  doc.rect(0, 24, pageW * 0.4, 1.2, 'F');
  doc.setFillColor(123, 97, 255);
  doc.rect(pageW * 0.4, 24, pageW * 0.35, 1.2, 'F');
  doc.setFillColor(224, 64, 251);
  doc.rect(pageW * 0.75, 24, pageW * 0.25, 1.2, 'F');

  doc.setTextColor(248, 250, 252);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('META PIXEL — CORPOREO 3D', 12, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(148, 163, 184);
  doc.text('Propuesta visual de cartelería comercial · Fotomontaje 3D calibrado', 12, 17.5);

  doc.setTextColor(226, 232, 240);
  doc.setFontSize(9);
  doc.text(
    `Proyecto: ${project.name}${project.clientName ? ` · Cliente: ${project.clientName}` : ''}`,
    pageW - 12,
    11,
    { align: 'right' }
  );
  doc.setTextColor(148, 163, 184);
  doc.setFontSize(8);
  doc.text(`Fecha: ${new Date().toLocaleDateString('es-AR')}`, pageW - 12, 17.5, { align: 'right' });

  // Main photomontage image
  const imgX = 12;
  const imgY = 30;
  const imgW = pageW - 24;
  const imgH = 122;
  doc.setFillColor(18, 26, 51);
  doc.rect(imgX - 0.5, imgY - 0.5, imgW + 1, imgH + 1, 'F');
  try {
    doc.addImage(renderDataUrl, 'JPEG', imgX, imgY, imgW, imgH, undefined, 'FAST');
  } catch {
    // Fallback if format mismatch
    doc.addImage(renderDataUrl, 'PNG', imgX, imgY, imgW, imgH);
  }

  // Technical spec footer row (clean table, no clutter)
  const unit = project.calibration.displayUnit;
  const wVal = mmToDisplayUnit(project.calibration.widthMm, unit).toFixed(unit === 'm' ? 2 : 1);
  const hVal = mmToDisplayUnit(project.calibration.heightMm, unit).toFixed(unit === 'm' ? 2 : 1);

  const infoY = 160;
  doc.setTextColor(15, 23, 42);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('Especificaciones del cartel propuesto', 12, infoY);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  const col1 = [
    `Tipo de cartel: ${preset.name}`,
    `Dimensiones área: ${wVal} × ${hVal} ${unit} (${project.calibration.status === 'calibrated' ? 'Escala calibrada' : project.calibration.status === 'partial' ? 'Escala parcial' : 'Escala estimada'})`,
    `Profundidad cuerpo 3D: ${depthMm.toFixed(0)} mm · Separación: ${project.composition.mountStandoffMm} mm`,
  ];
  const col2 = [
    `Material impresión: ${printMaterial} · Acabado: ${project.materials.bodyFinish}`,
    `Acrílico frontal: ${project.materials.acrylicStyle} · Color cuerpo: ${project.materials.bodyColor}`,
    `Iluminación LED: ${totalLeds > 0 ? `${totalLeds} módulos (${project.lighting.ledMode === 'on' ? 'Encendida' : 'Apagada'}, ${project.lighting.ledTempPreset})` : 'Sin módulos LED'}`,
  ];
  const col3 = [
    `Letras / elementos 3D: ${letterNames.length} (${letterNames.join(', ').slice(0, 38)})`,
    `Escena: ${project.lighting.timeOfDay === 'day' ? 'Día' : project.lighting.timeOfDay === 'sunset' ? 'Atardecer' : 'Noche'}`,
    `Modo: ${project.workMode === 'empty-facade' ? 'Fachada vacía' : 'Diseño de referencia'}`,
  ];

  col1.forEach((line, i) => doc.text(line, 12, infoY + 7 + i * 5.2));
  col2.forEach((line, i) => doc.text(line, 108, infoY + 7 + i * 5.2));
  col3.forEach((line, i) => doc.text(line, 204, infoY + 7 + i * 5.2));

  // Optional Page 2: Before vs After comparison
  if (originalDataUrl) {
    doc.addPage('a4', 'landscape');
    doc.setFillColor(11, 16, 32);
    doc.rect(0, 0, pageW, 18, 'F');
    doc.setTextColor(248, 250, 252);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Comparación Antes / Después', 12, 11.5);

    const cw = (pageW - 30) * 0.5;
    const ch = 112;
    doc.setTextColor(30, 41, 59);
    doc.setFontSize(9.5);
    doc.text('ANTES — Fotografía original', 12, 28);
    doc.text('DESPUÉS — Propuesta con cartel 3D instalado', 18 + cw, 28);

    try {
      doc.addImage(originalDataUrl, 'JPEG', 12, 32, cw, ch, undefined, 'FAST');
    } catch {
      doc.addImage(originalDataUrl, 'PNG', 12, 32, cw, ch);
    }
    try {
      doc.addImage(renderDataUrl, 'JPEG', 18 + cw, 32, cw, ch, undefined, 'FAST');
    } catch {
      doc.addImage(renderDataUrl, 'PNG', 18 + cw, 32, cw, ch);
    }

    if (project.notes) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8.5);
      doc.text(`Notas: ${project.notes}`, 12, 156, { maxWidth: pageW - 24 });
    }
  }

  // Quiet attribution footer on all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(7.5);
    doc.text(
      `Creado por Mariano Parodi (MP) — META PIXEL · Página ${p} de ${totalPages}`,
      pageW * 0.5,
      pageH - 7,
      { align: 'center' }
    );
  }

  return new Uint8Array(doc.output('arraybuffer'));
}
