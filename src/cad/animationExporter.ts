import { applyPalette, GIFEncoder, quantize } from 'gifenc';
import JSZip from 'jszip';
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';

export interface RgbaFrame {
  data: Uint8ClampedArray | Uint8Array;
}

export interface VideoExportResult {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string;
  format: 'mp4' | 'webm' | 'gif' | 'zip';
  usedFallback: boolean;
  note?: string;
}

export interface FrameRenderCallback {
  (frameIndex: number, totalFrames: number, progress01: number, targetCtx: CanvasRenderingContext2D): void;
}

function makeEven(n: number): number {
  const rounded = Math.max(2, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

/**
 * Pure Node/Browser helper that encodes RGBA pixel buffers into a valid GIF89a binary.
 * Exported directly so automated unit tests can validate real GIF headers & bytes without WebGL.
 */
export function encodeRgbaFramesToGif(
  frames: RgbaFrame[],
  width: number,
  height: number,
  delayMs: number
): Uint8Array {
  if (frames.length === 0) {
    throw new Error('No hay fotogramas para codificar el GIF.');
  }
  const gif = GIFEncoder();
  const safeDelay = Math.max(20, Math.round(delayMs));

  for (let i = 0; i < frames.length; i++) {
    const rgba = frames[i].data;
    const palette = quantize(rgba, 256, { format: 'rgb565' });
    const indexed = applyPalette(rgba, palette, 'rgb565');
    gif.writeFrame(indexed, width, height, {
      palette,
      delay: safeDelay,
      repeat: i === 0 ? 0 : undefined,
      first: i === 0,
    });
  }

  gif.finish();
  return gif.bytes();
}

export async function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/png' | 'image/jpeg',
  quality = 0.92
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error('No se pudo convertir el lienzo a imagen.'));
      },
      mimeType,
      quality
    );
  });
}

export async function exportStillBytes(
  canvas: HTMLCanvasElement,
  format: 'png' | 'jpeg',
  quality = 0.92
): Promise<{ bytes: Uint8Array; mimeType: string; ext: string }> {
  const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png';
  const blob = await canvasToBlob(canvas, mimeType, quality);
  const buffer = await blob.arrayBuffer();
  return {
    bytes: new Uint8Array(buffer),
    mimeType,
    ext: format === 'jpeg' ? 'jpg' : 'png',
  };
}

/**
 * Draws a crisp, subtle technical caption overlay along the bottom of an export canvas.
 */
export function drawCaptionBar(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  stageBadge: string,
  title: string,
  subtitle?: string,
  confidenceLabel?: string
): void {
  const pad = Math.max(12, Math.round(width * 0.018));
  const barHeight = Math.max(46, Math.round(height * 0.095));
  const y = height - barHeight;

  const grad = ctx.createLinearGradient(0, y - 16, 0, height);
  grad.addColorStop(0, 'rgba(10, 12, 16, 0.0)');
  grad.addColorStop(0.32, 'rgba(10, 12, 16, 0.72)');
  grad.addColorStop(1, 'rgba(10, 12, 16, 0.9)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, y - 16, width, barHeight + 16);

  const fontSizeTitle = Math.max(13, Math.round(height * 0.025));
  const fontSizeSub = Math.max(10, Math.round(height * 0.017));

  ctx.textBaseline = 'middle';
  ctx.font = `700 ${fontSizeSub}px Inter, system-ui, sans-serif`;
  const badgeText = stageBadge.toUpperCase();
  const badgeWidth = ctx.measureText(badgeText).width + pad * 1.1;
  const badgeH = fontSizeSub + 10;
  const badgeY = y + (barHeight - badgeH) * 0.5;

  ctx.fillStyle = 'rgba(37, 99, 235, 0.88)';
  ctx.beginPath();
  ctx.roundRect(pad, badgeY, badgeWidth, badgeH, 4);
  ctx.fill();

  ctx.fillStyle = '#f8fafc';
  ctx.fillText(badgeText, pad + pad * 0.55, badgeY + badgeH * 0.5 + 0.5);

  const textX = pad + badgeWidth + pad * 0.8;
  ctx.font = `600 ${fontSizeTitle}px Inter, system-ui, sans-serif`;
  ctx.fillStyle = '#f1f5f9';
  ctx.fillText(title, textX, subtitle ? y + barHeight * 0.36 : y + barHeight * 0.5);

  if (subtitle) {
    ctx.font = `400 ${fontSizeSub}px Inter, system-ui, sans-serif`;
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText(subtitle, textX, y + barHeight * 0.7);
  }

  if (confidenceLabel) {
    ctx.font = `500 ${Math.max(9, fontSizeSub - 1)}px Inter, system-ui, sans-serif`;
    const cw = ctx.measureText(confidenceLabel).width;
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(confidenceLabel, width - pad - cw, y + barHeight * 0.5);
  }
}

async function checkH264Support(
  width: number,
  height: number,
  bitrate: number,
  fps: number
): Promise<string | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    return null;
  }
  const candidates = ['avc1.4d002a', 'avc1.42001f', 'avc1.42E01E'];
  for (const codec of candidates) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate,
        framerate: fps,
      });
      if (res.supported) return codec;
    } catch {
      // Try next profile
    }
  }
  return null;
}

function pickMediaRecorderMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  const types = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const t of types) {
    if (MediaRecorder.isTypeSupported(t)) return t;
  }
  return null;
}

/**
 * Exports real H.264 MP4 via WebCodecs + mp4-muxer when supported by the browser.
 * Automatically falls back to honest WebM (MediaRecorder) when WebCodecs H.264 is unavailable.
 */
export async function exportAnimationMp4OrWebm(options: {
  width: number;
  height: number;
  durationSec: number;
  fps: number;
  quality: number;
  filePrefix: string;
  renderFrame: FrameRenderCallback;
  onProgress?: (fraction: number, status: string) => void;
}): Promise<VideoExportResult> {
  const width = makeEven(options.width);
  const height = makeEven(options.height);
  const fps = Math.max(10, Math.min(60, Math.round(options.fps)));
  const totalFrames = Math.max(12, Math.round(options.durationSec * fps));
  const bitrate = Math.round(width * height * fps * (0.09 + options.quality * 0.14));

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const ctx = compCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el contexto 2D para exportación.');
  }

  const supportedCodec = await checkH264Support(width, height, bitrate, fps);

  if (supportedCodec) {
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: {
        codec: 'avc',
        width,
        height,
      },
      fastStart: 'in-memory',
    });

    let encoderError: Error | null = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (err) => {
        encoderError = err instanceof Error ? err : new Error(String(err));
      },
    });

    encoder.configure({
      codec: supportedCodec,
      width,
      height,
      bitrate,
      framerate: fps,
    });

    const frameDurationUs = Math.round(1_000_000 / fps);
    for (let i = 0; i < totalFrames; i++) {
      if (encoderError) throw encoderError;
      const p01 = totalFrames > 1 ? i / (totalFrames - 1) : 1;
      options.renderFrame(i, totalFrames, p01, ctx);

      const frame = new VideoFrame(compCanvas, {
        timestamp: i * frameDurationUs,
        duration: frameDurationUs,
      });
      encoder.encode(frame, { keyFrame: i % Math.max(1, fps * 2) === 0 });
      frame.close();

      if (i % 2 === 0 || i === totalFrames - 1) {
        options.onProgress?.(
          (i + 1) / totalFrames,
          `Codificando MP4 (${i + 1}/${totalFrames})...`
        );
        await new Promise((r) => setTimeout(r, 0));
      }
    }

    await encoder.flush();
    encoder.close();
    muxer.finalize();

    return {
      bytes: new Uint8Array(target.buffer),
      fileName: `${options.filePrefix}_MONTAJE.mp4`,
      mimeType: 'video/mp4',
      format: 'mp4',
      usedFallback: false,
      note: `MP4 H.264 real codificado con WebCodecs (${width}×${height} @ ${fps} fps).`,
    };
  }

  // Honest WebM fallback via MediaRecorder when H.264 WebCodecs is unavailable
  const mime = pickMediaRecorderMime();
  if (!mime) {
    throw new Error(
      'Este navegador no soporta codificación MP4 (WebCodecs) ni WebM (MediaRecorder). Exportá en GIF o Secuencia PNG.'
    );
  }

  const stream = compCanvas.captureStream(fps);
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: bitrate,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const donePromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
    recorder.onerror = () => reject(new Error('Error durante la grabación WebM.'));
  });

  recorder.start();
  const frameIntervalMs = 1000 / fps;
  for (let i = 0; i < totalFrames; i++) {
    const p01 = totalFrames > 1 ? i / (totalFrames - 1) : 1;
    options.renderFrame(i, totalFrames, p01, ctx);
    options.onProgress?.(
      (i + 1) / totalFrames,
      `Grabando WebM de respaldo (${i + 1}/${totalFrames})...`
    );
    await new Promise((r) => setTimeout(r, Math.max(8, frameIntervalMs * 0.55)));
  }
  recorder.stop();
  const blob = await donePromise;
  const buf = await blob.arrayBuffer();

  return {
    bytes: new Uint8Array(buf),
    fileName: `${options.filePrefix}_MONTAJE.webm`,
    mimeType: 'video/webm',
    format: 'webm',
    usedFallback: true,
    note: 'Tu navegador no habilita codificación H.264 MP4 local; se exportó en WebM real como alternativa compatible.',
  };
}

/**
 * Exports a real animated GIF using `gifenc`.
 * Caps GIF pixel size sensibly to keep memory & palette quantization responsive.
 */
export async function exportAnimationGif(options: {
  width: number;
  height: number;
  durationSec: number;
  fps: number;
  filePrefix: string;
  renderFrame: FrameRenderCallback;
  onProgress?: (fraction: number, status: string) => void;
}): Promise<VideoExportResult> {
  const maxGifSide = 960;
  const aspect = options.width / Math.max(1, options.height);
  const width = options.width > maxGifSide ? maxGifSide : Math.max(160, Math.round(options.width));
  const height = Math.max(120, Math.round(width / aspect));
  const fps = Math.max(6, Math.min(18, Math.round(options.fps)));
  const totalFrames = Math.max(10, Math.min(140, Math.round(options.durationSec * fps)));
  const delayMs = Math.round(1000 / fps);

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const ctx = compCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo para GIF.');
  }

  const gif = GIFEncoder();
  for (let i = 0; i < totalFrames; i++) {
    const p01 = totalFrames > 1 ? i / (totalFrames - 1) : 1;
    options.renderFrame(i, totalFrames, p01, ctx);
    const imgData = ctx.getImageData(0, 0, width, height);
    const palette = quantize(imgData.data, 256, { format: 'rgb565' });
    const indexed = applyPalette(imgData.data, palette, 'rgb565');
    gif.writeFrame(indexed, width, height, {
      palette,
      delay: delayMs,
      repeat: i === 0 ? 0 : undefined,
      first: i === 0,
    });

    if (i % 2 === 0 || i === totalFrames - 1) {
      options.onProgress?.(
        (i + 1) / totalFrames,
        `Generando GIF animado (${i + 1}/${totalFrames})...`
      );
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  gif.finish();
  return {
    bytes: gif.bytes(),
    fileName: `${options.filePrefix}_MONTAJE.gif`,
    mimeType: 'image/gif',
    format: 'gif',
    usedFallback: false,
    note: `GIF89a real (${width}×${height}, ${totalFrames} fotogramas @ ${fps} fps).`,
  };
}

/**
 * Exports a ZIP containing numbered PNG frames (`frame_0001.png` ...).
 */
export async function exportPngSequenceZip(options: {
  width: number;
  height: number;
  durationSec: number;
  fps: number;
  filePrefix: string;
  renderFrame: FrameRenderCallback;
  onProgress?: (fraction: number, status: string) => void;
}): Promise<VideoExportResult> {
  const width = Math.max(160, Math.round(options.width));
  const height = Math.max(120, Math.round(options.height));
  const fps = Math.max(6, Math.min(30, Math.round(options.fps)));
  const totalFrames = Math.max(8, Math.min(180, Math.round(options.durationSec * fps)));

  const compCanvas = document.createElement('canvas');
  compCanvas.width = width;
  compCanvas.height = height;
  const ctx = compCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('No se pudo inicializar el lienzo para secuencia PNG.');
  }

  const zip = new JSZip();
  const folder = zip.folder(`${options.filePrefix}_FRAMES`)!;

  for (let i = 0; i < totalFrames; i++) {
    const p01 = totalFrames > 1 ? i / (totalFrames - 1) : 1;
    options.renderFrame(i, totalFrames, p01, ctx);
    const blob = await canvasToBlob(compCanvas, 'image/png', 1);
    const num = String(i + 1).padStart(4, '0');
    folder.file(`frame_${num}.png`, blob);

    if (i % 2 === 0 || i === totalFrames - 1) {
      options.onProgress?.(
        ((i + 1) / totalFrames) * 0.88,
        `Capturando PNG (${i + 1}/${totalFrames})...`
      );
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  options.onProgress?.(0.94, 'Comprimiendo archivo ZIP...');
  const zipBytes = await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
  return {
    bytes: zipBytes,
    fileName: `${options.filePrefix}_SECUENCIA_PNG.zip`,
    mimeType: 'application/zip',
    format: 'zip',
    usedFallback: false,
    note: `${totalFrames} imágenes PNG (${width}×${height}) empaquetadas en ZIP.`,
  };
}

/**
 * Packages multiple named angle renders into a single ZIP file.
 */
export async function bundleImagesToZip(
  items: Array<{ fileName: string; bytes: Uint8Array }>
): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const item of items) {
    zip.file(item.fileName, item.bytes);
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
