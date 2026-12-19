import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Download,
  Eye,
  EyeOff,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Loader2,
  Lock,
  Pause,
  Play,
  Redo2,
  RefreshCw,
  RotateCcw,
  Ruler,
  Save,
  ScanSearch,
  Sun,
  Trash2,
  Undo2,
  Unlock,
  Upload,
} from 'lucide-react';
import { exportCommercialProposalPdf } from '../cad/commercialPdfExporter';
import {
  calibrateScaleFromRuler,
  decomposeHomographyToCameraPose,
  detectCandidateSignPlane,
  estimatePhotoLighting,
  estimateQuadAspectRatio,
} from '../cad/perspectiveCalibration';
import { computeSignComposition } from '../cad/signCompositionEngine';
import {
  getSignagePreset,
  SIGNAGE_CATEGORIES,
  SIGNAGE_PRESETS,
} from '../cad/signagePresetLibrary';
import { sanitizeFilePrefix } from '../cad/threeMfExporter';
import {
  deleteCommercialProject,
  listCommercialProjects,
  parseCommercialProjectJson,
  saveCommercialProject,
  serializeCommercialProject,
} from '../storage/commercialProjectStorage';
import { downloadBlob } from '../storage/projectStorage';
import { useLicense } from '../license/LicenseContext';
import { CreditBadge } from './license/CreditBadge';
import {
  createNewCommercialProject,
  DEFAULT_QUAD,
  displayUnitToMm,
  mmToDisplayUnit,
  SAMPLE_FACADES,
  type CameraMovePreset,
  type CommercialAnimationKind,
  type CommercialCompareMode,
  type CommercialProject,
  type CommercialStepId,
  type CommercialVideoFormat,
  type DimensionUnit,
  type ExportAspectPreset,
  type SignageCategoryId,
  type SignageFormatId,
  type TimeOfDayPreset,
} from '../types/commercial';
import type { CorporeoParams, DxfParseResult, GeneratedLetterResult } from '../types/corporeo';
import type { AcrylicStyle, BodyFinish, LedTempPreset } from '../types/studio';
import {
  CommercialViewport,
  type CommercialViewportHandle,
} from './CommercialViewport';

interface CommercialScenePanelProps {
  dxfResult: DxfParseResult | null;
  activeGenerated: GeneratedLetterResult | null;
  allGeneratedLetters: GeneratedLetterResult[];
  isGeneratingLetters: boolean;
  onRefreshLetters: () => void;
  params: CorporeoParams;
  sourceFileName: string | null;
}

const STEPS: Array<{ id: CommercialStepId; label: string }> = [
  { id: 'foto', label: '1. Foto' },
  { id: 'area', label: '2. Área y escala' },
  { id: 'cartel', label: '3. Cartel y letras' },
  { id: 'estilo', label: '4. Luz y estilo' },
  { id: 'exportar', label: '5. Animar y exportar' },
];

const ASPECT_PRESETS: Array<{ id: ExportAspectPreset; label: string; w: number; h: number }> = [
  { id: '16:9', label: '16:9 HD', w: 1280, h: 720 },
  { id: '9:16', label: '9:16 Reels', w: 720, h: 1280 },
  { id: '1:1', label: '1:1 Cuadrado', w: 1080, h: 1080 },
  { id: 'custom', label: 'Personalizado', w: 1920, h: 1080 },
];

function readFileAsDataUrl(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result);
      const img = new Image();
      img.onload = () =>
        resolve({ dataUrl, width: img.naturalWidth || 1280, height: img.naturalHeight || 720 });
      img.onerror = () => reject(new Error('No se pudo leer las dimensiones de la imagen.'));
      img.src = dataUrl;
    };
    reader.onerror = () => reject(new Error('No se pudo cargar el archivo de imagen.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (/^https?:\/\//i.test(src)) {
      img.crossOrigin = 'anonymous';
    }
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('No se pudo analizar la fotografía.'));
    img.src = src;
  });
}

export const CommercialScenePanel: React.FC<CommercialScenePanelProps> = ({
  dxfResult,
  activeGenerated,
  allGeneratedLetters,
  isGeneratingLetters,
  onRefreshLetters,
  params,
  sourceFileName,
}) => {
  const { executeLicensed } = useLicense();
  const viewportRef = useRef<CommercialViewportHandle | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const projectJsonInputRef = useRef<HTMLInputElement>(null);

  const [project, setProject] = useState<CommercialProject>(() =>
    createNewCommercialProject('Propuesta comercial', SAMPLE_FACADES[0])
  );
  const [undoStack, setUndoStack] = useState<CommercialProject[]>([]);
  const [redoStack, setRedoStack] = useState<CommercialProject[]>([]);

  const [activeStep, setActiveStep] = useState<CommercialStepId>('area');
  const [activeCategory, setActiveCategory] = useState<SignageCategoryId>('letras');
  const [compareMode, setCompareMode] = useState<CommercialCompareMode>('3d');
  const [splitPercent, setSplitPercent] = useState(50);
  const [selectedLetterId, setSelectedLetterId] = useState<string | null>(null);

  // Saved projects drawer state
  const [savedProjects, setSavedProjects] = useState<CommercialProject[]>([]);
  const [showSavedList, setShowSavedList] = useState(false);

  // Animation playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [animProgress, setAnimProgress] = useState(0);
  const [animReadout, setAnimReadout] = useState({ badge: '', title: '', subtitle: '', is25D: false });

  // Export state
  const [stillRes, setStillRes] = useState<'1280x720' | '1920x1080' | '3840x2160'>('1920x1080');
  const [stillFormat, setStillFormat] = useState<'png' | 'jpeg'>('png');
  const [stillCaption, setStillCaption] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'warn' | 'err'; text: string } | null>(null);

  // Real CAD letters to compose (all generated letters from DXF, or active single letter fallback)
  const sourceLetters = useMemo(() => {
    if (allGeneratedLetters.length > 0) return allGeneratedLetters;
    return activeGenerated ? [activeGenerated] : [];
  }, [allGeneratedLetters, activeGenerated]);

  useEffect(() => {
    void listCommercialProjects().then(setSavedProjects);
  }, []);

  // Push snapshot helper for Undo/Redo
  const mutateProject = useCallback(
    (updater: (prev: CommercialProject) => CommercialProject, recordHistory = true) => {
      setProject((prev) => {
        const next = updater(prev);
        if (recordHistory) {
          setUndoStack((s) => [...s.slice(-24), prev]);
          setRedoStack([]);
        }
        return next;
      });
    },
    []
  );

  const handleUndo = () => {
    setUndoStack((prev) => {
      if (prev.length === 0) return prev;
      const last = prev[prev.length - 1];
      setRedoStack((r) => [...r.slice(-24), project]);
      setProject(last);
      return prev.slice(0, -1);
    });
  };

  const handleRedo = () => {
    setRedoStack((prev) => {
      if (prev.length === 0) return prev;
      const next = prev[prev.length - 1];
      setUndoStack((u) => [...u.slice(-24), project]);
      setProject(next);
      return prev.slice(0, -1);
    });
  };

  // Real homography camera pose decomposition
  const pose = useMemo(() => {
    const imgW = project.photo?.width ?? 1408;
    const imgH = project.photo?.height ?? 768;
    return decomposeHomographyToCameraPose(
      project.quad,
      imgW,
      imgH,
      project.calibration.widthMm,
      project.calibration.heightMm,
      project.camera.fovDeg,
      {
        yawDeg: project.camera.yawAdjustDeg,
        pitchDeg: project.camera.pitchAdjustDeg,
        rollDeg: project.camera.rollAdjustDeg,
      }
    );
  }, [
    project.quad,
    project.photo?.width,
    project.photo?.height,
    project.calibration.widthMm,
    project.calibration.heightMm,
    project.camera.fovDeg,
    project.camera.yawAdjustDeg,
    project.camera.pitchAdjustDeg,
    project.camera.rollAdjustDeg,
  ]);

  // Real multi-letter CAD composition layout inside calibrated area
  const compositionLayout = useMemo(
    () =>
      computeSignComposition(
        sourceLetters,
        project.composition,
        pose.planeWidthMm,
        pose.planeHeightMm
      ),
    [sourceLetters, project.composition, pose.planeWidthMm, pose.planeHeightMm]
  );

  const totalLeds = useMemo(
    () => compositionLayout.instances.reduce((acc, i) => acc + i.letter.leds.length, 0),
    [compositionLayout.instances]
  );

  // Playback animation loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();
    const durationMs = Math.max(3000, project.animation.durationSec * 1000);
    const tick = (now: number) => {
      const dt = Math.min(100, now - lastTs);
      lastTs = now;
      setAnimProgress((prev) => {
        const next = prev + dt / durationMs;
        return next >= 1 ? 1 : next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, project.animation.durationSec]);

  useEffect(() => {
    if (isPlaying && animProgress >= 1) {
      setIsPlaying(false);
    }
  }, [isPlaying, animProgress]);

  const handleLoadPhotoFile = async (file: File) => {
    try {
      const { dataUrl, width, height } = await readFileAsDataUrl(file);
      mutateProject((prev) => ({
        ...prev,
        photo: {
          id: `photo-${Date.now()}`,
          fileName: file.name,
          dataUrl,
          width,
          height,
          isBundledSample: false,
          zoom: 1,
          panX: 0,
          panY: 0,
          rotationDeg: 0,
        },
        sourceDxfName: sourceFileName ?? prev.sourceDxfName,
      }));
      setNotice({ kind: 'ok', text: `Fotografía "${file.name}" cargada (${width}×${height} px).` });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleSelectSampleFacade = (sampleId: string) => {
    const s = SAMPLE_FACADES.find((f) => f.id === sampleId);
    if (!s) return;
    mutateProject((prev) => ({
      ...prev,
      photo: {
        id: `photo-${s.id}`,
        fileName: `${s.id}.jpg`,
        dataUrl: s.url,
        width: s.width,
        height: s.height,
        isBundledSample: true,
        sampleId: s.id,
        zoom: 1,
        panX: 0,
        panY: 0,
        rotationDeg: 0,
      },
      quad: s.defaultQuad.map((p) => [p[0], p[1]] as [number, number]) as typeof prev.quad,
      calibration: {
        ...prev.calibration,
        widthMm: s.defaultWidthMm,
        heightMm: s.defaultHeightMm,
        knownWidth: true,
        knownHeight: true,
        status: 'calibrated',
      },
      lighting: {
        ...prev.lighting,
        shadowAzimuthDeg: s.defaultShadowAzimuthDeg,
        shadowElevationDeg: s.defaultShadowElevationDeg,
      },
      camera: { ...prev.camera, fovDeg: s.defaultFovDeg },
    }));
    setNotice({ kind: 'ok', text: `Fachada de ejemplo "${s.label}" cargada.` });
  };

  const handleAutoDetectSurface = async () => {
    if (!project.photo) return;
    try {
      const img = await loadImageElement(project.photo.dataUrl);
      const detected = detectCandidateSignPlane(img);
      const light = estimatePhotoLighting(img);
      mutateProject((prev) => ({
        ...prev,
        quad: detected,
        lighting: {
          ...prev.lighting,
          shadowAzimuthDeg: light.azimuthDeg,
          shadowElevationDeg: light.elevationDeg,
          photoAmbientMatch: light.ambientMatch,
        },
        calibration: { ...prev.calibration, status: 'estimated' },
      }));
      setActiveStep('area');
      setNotice({
        kind: 'warn',
        text: 'Superficie propuesta automáticamente por contraste de bordes. Ajustá las 4 esquinas manualmente para precisión exacta.',
      });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleApplyRulerCalibration = () => {
    if (!project.photo) return;
    const res = calibrateScaleFromRuler(
      project.calibration.ruler,
      project.quad,
      project.photo.width,
      project.photo.height,
      project.calibration.widthMm,
      project.calibration.heightMm
    );
    if (!res) {
      setNotice({ kind: 'err', text: 'No se pudo calibrar con la regla. Verificá que el área sea válida.' });
      return;
    }
    mutateProject((prev) => ({
      ...prev,
      calibration: {
        ...prev.calibration,
        widthMm: res.widthMm,
        heightMm: res.heightMm,
        knownWidth: true,
        knownHeight: true,
        status: 'calibrated',
      },
    }));
    setNotice({
      kind: 'ok',
      text: `Escala calibrada con regla: ${(res.widthMm / 10).toFixed(0)} × ${(res.heightMm / 10).toFixed(0)} cm.`,
    });
  };

  const handleSaveProject = async () => {
    const stamped = { ...project, sourceDxfName: sourceFileName ?? project.sourceDxfName };
    await saveCommercialProject(stamped);
    const list = await listCommercialProjects();
    setSavedProjects(list);
    setNotice({ kind: 'ok', text: `Escenario "${stamped.name}" guardado en el navegador.` });
  };

  const handleExportProjectJson = () => {
    const prefix = sanitizeFilePrefix(project.name || 'ESCENARIO');
    downloadBlob(serializeCommercialProject(project), `${prefix}.escenario.json`, 'application/json');
  };

  const handleImportProjectJson = async (file: File) => {
    try {
      const parsed = parseCommercialProjectJson(await file.text());
      mutateProject(() => parsed);
      setNotice({ kind: 'ok', text: `Proyecto "${parsed.name}" importado.` });
    } catch (err) {
      setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    }
  };

  const handleExportStill = async () => {
    if (!viewportRef.current) return;
    await executeLicensed('export_commercial_pack', async () => {
      const [w, h] = stillRes.split('x').map(Number);
      setIsExporting(true);
      setExportStatus(`Generando imagen ${w}×${h}...`);
      setNotice(null);
      try {
        const res = await viewportRef.current!.exportStill({
          width: w,
          height: h,
          format: stillFormat,
          quality: 0.92,
          includeCaption: stillCaption,
        });
        downloadBlob(res.bytes, res.fileName, res.mimeType);
        setNotice({ kind: 'ok', text: `${res.fileName} descargado.` });
        return true;
      } catch (err) {
        setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
        return false;
      } finally {
        setIsExporting(false);
        setExportStatus(null);
      }
    });
  };

  const handleExportBeforeAfter = async () => {
    if (!viewportRef.current) return;
    await executeLicensed('export_commercial_pack', async () => {
      const [w, h] = stillRes.split('x').map(Number);
      setIsExporting(true);
      setExportStatus('Generando imagen Antes / Después...');
      try {
        const res = await viewportRef.current!.exportBeforeAfter({
          width: w,
          height: h,
          format: stillFormat,
          quality: 0.92,
        });
        downloadBlob(res.bytes, res.fileName, res.mimeType);
        setNotice({ kind: 'ok', text: `${res.fileName} descargado.` });
        return true;
      } catch (err) {
        setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
        return false;
      } finally {
        setIsExporting(false);
        setExportStatus(null);
      }
    });
  };

  const handleExportMultiAngle = async () => {
    if (!viewportRef.current) return;
    await executeLicensed('export_commercial_pack', async () => {
      setIsExporting(true);
      setExportStatus('Generando serie de 4 vistas (ZIP)...');
      try {
        const res = await viewportRef.current!.exportMultiAngleZip({
          width: 1920,
          height: 1080,
          format: stillFormat,
          quality: 0.92,
        });
        downloadBlob(res.bytes, res.fileName, res.mimeType);
        setNotice({ kind: 'ok', text: `${res.fileName} descargado.` });
        return true;
      } catch (err) {
        setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
        return false;
      } finally {
        setIsExporting(false);
        setExportStatus(null);
      }
    });
  };

  const handleExportVideo = async () => {
    if (!viewportRef.current) return;
    await executeLicensed('export_commercial_pack', async () => {
      setIsPlaying(false);
      setIsExporting(true);
      setExportProgress(0);
      setExportStatus('Preparando video comercial...');
      setNotice(null);
      try {
        const res = await viewportRef.current!.exportAnimation((frac, st) => {
          setExportProgress(frac);
          setExportStatus(st);
        });
        downloadBlob(res.bytes, res.fileName, res.mimeType);
        setNotice({
          kind: res.usedFallback ? 'warn' : 'ok',
          text: res.note ? `${res.fileName} descargado. ${res.note}` : `${res.fileName} descargado.`,
        });
        return true;
      } catch (err) {
        setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
        return false;
      } finally {
        setIsExporting(false);
        setExportStatus(null);
      }
    });
  };

  const handleExportPdf = async () => {
    if (!viewportRef.current) return;
    await executeLicensed('export_commercial_pack', async () => {
      setIsExporting(true);
      setExportStatus('Armando ficha comercial PDF...');
      try {
        const renderDataUrl = viewportRef.current!.captureRenderDataUrl(1600, 900);
        if (!renderDataUrl) throw new Error('No se pudo capturar la imagen 3D.');
        let origUrl: string | null = null;
        if (project.photo) {
          try {
            const img = await loadImageElement(project.photo.dataUrl);
            const c = document.createElement('canvas');
            c.width = 1280;
            c.height = 720;
            const ctx = c.getContext('2d');
            if (ctx) {
              ctx.drawImage(img, 0, 0, 1280, 720);
              origUrl = c.toDataURL('image/jpeg', 0.86);
            }
          } catch {
            origUrl = null;
          }
        }
        const pdfBytes = await exportCommercialProposalPdf({
          project,
          renderDataUrl,
          originalDataUrl: origUrl,
          letterNames: compositionLayout.instances.map((i) => i.letter.letterName),
          totalLeds,
          depthMm: params.totalDepthMm,
          printMaterial: params.printMaterial,
        });
        const prefix = sanitizeFilePrefix(project.name || 'PROPUESTA');
        downloadBlob(pdfBytes, `${prefix}_FICHA_COMERCIAL.pdf`, 'application/pdf');
        setNotice({ kind: 'ok', text: `${prefix}_FICHA_COMERCIAL.pdf generado.` });
        return true;
      } catch (err) {
        setNotice({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
        return false;
      } finally {
        setIsExporting(false);
        setExportStatus(null);
      }
    });
  };

  const applyFormatPreset = (format: SignageFormatId) => {
    const w = project.calibration.widthMm;
    let h = project.calibration.heightMm;
    if (format === 'horizontal') h = Math.round(w / 3.2);
    else if (format === 'vertical') h = Math.round(w * 1.45);
    else if (format === 'square') h = w;
    else if (format === 'panoramic') h = Math.round(w / 5.0);
    mutateProject((prev) => ({
      ...prev,
      calibration: { ...prev.calibration, format, heightMm: Math.max(200, h) },
    }));
  };

  const unit = project.calibration.displayUnit;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#F4F5F7]">
      {/* Compact Light Studio Guided Workflow & Action Bar */}
      <div className="bg-white border-b border-[rgba(15,23,42,0.09)] px-3.5 py-1.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
        {/* Guided 5-step stepper */}
        <div
          className="flex items-center gap-1 overflow-x-auto no-scrollbar"
          role="tablist"
          aria-label="Flujo de escenario comercial"
        >
          {STEPS.map((st) => (
            <button
              key={st.id}
              type="button"
              role="tab"
              aria-selected={activeStep === st.id}
              onClick={() => {
                setActiveStep(st.id);
                if (st.id !== 'exportar') setIsPlaying(false);
              }}
              className={`h-7 px-2.5 rounded-[7px] text-[11.5px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                activeStep === st.id
                  ? 'bg-[#0F172A] text-white'
                  : 'text-[#64748B] hover:text-[#0F172A] hover:bg-[#F4F5F7]'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        {/* Utility controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Compare segmented control */}
          <div className="flex items-center bg-[#F4F5F7] border border-[rgba(15,23,42,0.1)] rounded-[7px] p-0.5">
            {(
              [
                { id: '3d', label: '3D' },
                { id: 'original', label: 'Original' },
                { id: 'split', label: 'Antes/Después' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setCompareMode(m.id)}
                className={`h-6 px-2 rounded-[5px] text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                  compareMode === m.id
                    ? 'bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.1)]'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            disabled={undoStack.length === 0}
            onClick={handleUndo}
            title="Deshacer"
            aria-label="Deshacer"
            className="h-7 w-7 rounded-[7px] bg-white border border-[rgba(15,23,42,0.12)] disabled:opacity-35 text-[#475569] hover:text-[#0F172A] flex items-center justify-center cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={redoStack.length === 0}
            onClick={handleRedo}
            title="Rehacer"
            aria-label="Rehacer"
            className="h-7 w-7 rounded-[7px] bg-white border border-[rgba(15,23,42,0.12)] disabled:opacity-35 text-[#475569] hover:text-[#0F172A] flex items-center justify-center cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() =>
              mutateProject((prev) => ({
                ...prev,
                composition: { ...prev.composition, locked: !prev.composition.locked },
              }))
            }
            title={project.composition.locked ? 'Desbloquear posición' : 'Bloquear posición'}
            className={`h-7 px-2 rounded-[7px] border text-[11px] font-medium flex items-center gap-1 cursor-pointer whitespace-nowrap ${
              project.composition.locked
                ? 'bg-[#FFFBEB] border-[#B45309]/35 text-[#B45309]'
                : 'bg-white border-[rgba(15,23,42,0.12)] text-[#475569] hover:text-[#0F172A]'
            }`}
          >
            {project.composition.locked ? (
              <Lock className="w-3 h-3" />
            ) : (
              <Unlock className="w-3 h-3" />
            )}
            <span className="hidden xl:inline">{project.composition.locked ? 'Fijo' : 'Libre'}</span>
          </button>
          <button
            type="button"
            onClick={() => void handleSaveProject()}
            className="h-7 px-2.5 rounded-[7px] st-btn-primary text-[11px] font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3 h-3" />
            <span className="hidden sm:inline">Guardar</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left/Center Wide Photo + 3D Photomontage Canvas */}
        <div className="flex-1 flex flex-col min-w-0 min-h-0 relative">
          <CommercialViewport
            ref={viewportRef}
            project={project}
            params={params}
            pose={pose}
            instances={compositionLayout.instances}
            overflowsArea={compositionLayout.overflowsArea}
            activeStep={activeStep}
            compareMode={compareMode}
            splitPercent={splitPercent}
            onSplitPercentChange={setSplitPercent}
            selectedLetterId={selectedLetterId}
            onSelectLetter={setSelectedLetterId}
            isPlaying={isPlaying}
            animProgress={animProgress}
            onChangeQuad={(quad) =>
              mutateProject((prev) => ({ ...prev, quad }), false)
            }
            onChangeRulerPoints={(p1, p2) =>
              mutateProject(
                (prev) => ({
                  ...prev,
                  calibration: { ...prev.calibration, ruler: { ...prev.calibration.ruler, p1, p2 } },
                }),
                false
              )
            }
            onNudgeSignGlobal={(dxMm, dyMm) =>
              mutateProject(
                (prev) => ({
                  ...prev,
                  composition: {
                    ...prev.composition,
                    globalOffsetXMm: prev.composition.globalOffsetXMm + dxMm,
                    globalOffsetYMm: prev.composition.globalOffsetYMm + dyMm,
                  },
                }),
                false
              )
            }
            onNudgeLetter={(letterId, dxMm, dyMm) =>
              mutateProject(
                (prev) => {
                  const cur = prev.composition.perLetter[letterId] ?? {
                    letterId,
                    letterName:
                      sourceLetters.find((l) => l.letterId === letterId)?.letterName ?? letterId,
                    visible: true,
                    offsetXMm: 0,
                    offsetYMm: 0,
                    scale: 1,
                    rotationDeg: 0,
                    standoffMm: prev.composition.mountStandoffMm,
                    lineIndex: 0,
                  };
                  return {
                    ...prev,
                    composition: {
                      ...prev.composition,
                      perLetter: {
                        ...prev.composition.perLetter,
                        [letterId]: {
                          ...cur,
                          offsetXMm: cur.offsetXMm + dxMm,
                          offsetYMm: cur.offsetYMm + dyMm,
                        },
                      },
                    },
                  };
                },
                false
              )
            }
            onDropImageFile={(f) => void handleLoadPhotoFile(f)}
            onAnimStageLabel={(badge, title, subtitle, is25D) =>
              setAnimReadout({ badge, title, subtitle, is25D })
            }
          />

          {/* Compact Animation Player Bar (only in Step 5) */}
          {activeStep === 'exportar' && (
            <div className="bg-white border-t border-[rgba(15,23,42,0.09)] px-3.5 py-2.5 flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  if (!isPlaying && animProgress >= 0.999) setAnimProgress(0);
                  setIsPlaying((p) => !p);
                }}
                className="h-8 px-3 rounded-[7px] st-btn-primary text-[11.5px] font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Pausar' : 'Reproducir'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAnimProgress(0);
                  setIsPlaying(true);
                }}
                className="h-8 w-8 rounded-[7px] bg-white border border-[rgba(15,23,42,0.12)] text-[#475569] hover:text-[#0F172A] flex items-center justify-center cursor-pointer"
                title="Reiniciar"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.004}
                value={animProgress}
                onChange={(e) => {
                  setIsPlaying(false);
                  setAnimProgress(Number(e.target.value));
                }}
                aria-label="Línea de tiempo comercial"
                className="flex-1 accent-[#0B5CAD] cursor-pointer"
              />
              <span className="font-mono tabular-nums text-[11px] text-[#475569] w-10 text-right">
                {Math.round(animProgress * 100)}%
              </span>
              {animReadout.title && (
                <span className="hidden md:inline text-[11px] text-[#334155] truncate max-w-[200px]">
                  {animReadout.title}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right Contextual Inspector */}
        <aside className="w-full lg:w-[340px] max-h-[45vh] lg:max-h-none shrink-0 bg-[#121A33] border-t lg:border-t-0 lg:border-l border-[rgba(148,163,184,0.18)] flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5 text-[11px]">
            {notice && (
              <div
                className={`rounded-lg border px-2.5 py-2 text-[10.5px] leading-snug ${
                  notice.kind === 'ok'
                    ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                    : notice.kind === 'warn'
                      ? 'bg-amber-950/50 border-amber-700/60 text-amber-200'
                      : 'bg-rose-950/50 border-rose-700/60 text-rose-200'
                }`}
              >
                {notice.text}
              </div>
            )}

            {/* STEP 1: FOTO & MODO */}
            {activeStep === 'foto' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <h3 className="text-[11px] font-semibold text-[#F8FAFC]">Modo de trabajo</h3>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'empty-facade', label: 'A. Fachada vacía' },
                        { id: 'reference-design', label: 'B. Diseño referencia' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => mutateProject((prev) => ({ ...prev, workMode: m.id }))}
                        className={`py-2 px-2 rounded-lg border text-[10.5px] font-medium cursor-pointer ${
                          project.workMode === m.id
                            ? 'bg-[#7B61FF]/20 border-[#38BDF8] text-[#F8FAFC]'
                            : 'bg-[#0B1020] border-[rgba(148,163,184,0.18)] text-[#94A3B8]'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px] text-[#94A3B8] leading-snug">
                    {project.workMode === 'empty-facade'
                      ? 'Colocá el cartel 3D real sobre una fotografía sin cartel.'
                      : 'Superponé las letras 3D reales sobre un fotomontaje o diseño previo (ej. CorelDRAW).'}
                  </p>
                </div>

                <div className="pt-2 border-t border-[rgba(148,163,184,0.15)] space-y-2">
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void handleLoadPhotoFile(f);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => photoInputRef.current?.click()}
                    className="w-full h-9 rounded-lg mp-gradient-btn text-[11px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{project.photo ? 'Reemplazar fotografía' : 'Subir fotografía'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleAutoDetectSurface()}
                    className="w-full h-8 rounded-lg bg-[#182240] hover:bg-[#1E2A4D] border border-[rgba(148,163,184,0.22)] text-[#E2E8F0] text-[10.5px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <ScanSearch className="w-3.5 h-3.5 text-[#38BDF8]" />
                    <span>Detectar superficie y luz asistida</span>
                  </button>
                </div>

                <div className="pt-2 border-t border-[rgba(148,163,184,0.15)] space-y-1.5">
                  <span className="text-[10.5px] font-semibold text-[#CBD5E1]">Fachadas de ejemplo</span>
                  <div className="space-y-1.5">
                    {SAMPLE_FACADES.map((sf) => (
                      <button
                        key={sf.id}
                        type="button"
                        onClick={() => handleSelectSampleFacade(sf.id)}
                        className={`w-full p-2 rounded-lg border text-left flex items-center gap-2.5 cursor-pointer ${
                          project.photo?.sampleId === sf.id
                            ? 'bg-[#182240] border-[#38BDF8]'
                            : 'bg-[#0B1020] border-[rgba(148,163,184,0.16)] hover:border-[#38BDF8]/50'
                        }`}
                      >
                        <img
                          src={sf.url}
                          alt={sf.label}
                          referrerPolicy="no-referrer"
                          className="w-14 h-9 object-cover rounded shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="text-[10.5px] font-semibold text-[#F8FAFC] truncate">
                            {sf.label}
                          </div>
                          <div className="text-[9.5px] text-[#94A3B8] line-clamp-1">{sf.description}</div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Framing controls */}
                {project.photo && (
                  <div className="pt-2 border-t border-[rgba(148,163,184,0.15)] space-y-2">
                    <span className="text-[10.5px] font-semibold text-[#CBD5E1]">Encuadre de foto</span>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[10px] text-[#94A3B8]">
                        <span>Zoom</span>
                        <span className="font-mono tabular-nums">{project.photo.zoom.toFixed(2)}×</span>
                      </div>
                      <input
                        type="range"
                        min={1}
                        max={2.4}
                        step={0.05}
                        value={project.photo.zoom}
                        onChange={(e) =>
                          mutateProject(
                            (prev) =>
                              prev.photo
                                ? { ...prev, photo: { ...prev.photo, zoom: Number(e.target.value) } }
                                : prev,
                            false
                          )
                        }
                        className="w-full"
                      />
                    </label>
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[10px] text-[#94A3B8]">
                        <span>Rotación</span>
                        <span className="font-mono tabular-nums">{project.photo.rotationDeg.toFixed(1)}°</span>
                      </div>
                      <input
                        type="range"
                        min={-8}
                        max={8}
                        step={0.2}
                        value={project.photo.rotationDeg}
                        onChange={(e) =>
                          mutateProject(
                            (prev) =>
                              prev.photo
                                ? { ...prev, photo: { ...prev.photo, rotationDeg: Number(e.target.value) } }
                                : prev,
                            false
                          )
                        }
                        className="w-full"
                      />
                    </label>
                  </div>
                )}

                {/* Project metadata & saved list */}
                <div className="pt-2 border-t border-[rgba(148,163,184,0.15)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-semibold text-[#CBD5E1]">Proyecto</span>
                    <button
                      type="button"
                      onClick={() => setShowSavedList((v) => !v)}
                      className="text-[10px] text-[#7DD3FC] hover:underline cursor-pointer"
                    >
                      {showSavedList ? 'Ocultar guardados' : `Guardados (${savedProjects.length})`}
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="Nombre del proyecto"
                    value={project.name}
                    onChange={(e) => mutateProject((p) => ({ ...p, name: e.target.value }), false)}
                    className="w-full h-7 px-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] text-[10.5px] text-[#F8FAFC]"
                  />
                  <input
                    type="text"
                    placeholder="Cliente (opcional)"
                    value={project.clientName}
                    onChange={(e) => mutateProject((p) => ({ ...p, clientName: e.target.value }), false)}
                    className="w-full h-7 px-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] text-[10.5px] text-[#F8FAFC]"
                  />
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={handleExportProjectJson}
                      className="h-7 rounded bg-[#182240] border border-[rgba(148,163,184,0.2)] text-[10px] text-[#CBD5E1] cursor-pointer"
                    >
                      Exportar JSON
                    </button>
                    <input
                      ref={projectJsonInputRef}
                      type="file"
                      accept=".json,.escenario.json"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) void handleImportProjectJson(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => projectJsonInputRef.current?.click()}
                      className="h-7 rounded bg-[#182240] border border-[rgba(148,163,184,0.2)] text-[10px] text-[#CBD5E1] flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3 h-3" />
                      Importar JSON
                    </button>
                  </div>

                  {showSavedList && savedProjects.length > 0 && (
                    <div className="space-y-1 max-h-36 overflow-y-auto pt-1">
                      {savedProjects.map((sp) => (
                        <div
                          key={sp.id}
                          className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.16)]"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              mutateProject(() => sp);
                              setNotice({ kind: 'ok', text: `Proyecto "${sp.name}" restaurado.` });
                            }}
                            className="text-[10px] text-[#E2E8F0] hover:text-[#7DD3FC] truncate text-left flex-1 cursor-pointer"
                          >
                            {sp.name}
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteCommercialProject(sp.id);
                              setSavedProjects(await listCommercialProjects());
                            }}
                            className="text-[#94A3B8] hover:text-rose-400 cursor-pointer"
                            title="Eliminar"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* STEP 2: ÁREA Y ESCALA */}
            {activeStep === 'area' && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <h3 className="text-[11px] font-semibold text-[#F8FAFC]">Área de instalación (4 puntos)</h3>
                  <p className="text-[10px] text-[#94A3B8] leading-snug">
                    Arrastrá las esquinas SI, SD, ID, II sobre la fotografía para alinear el plano en perspectiva.
                    Las letras conservan su geometría 3D sin deformarse.
                  </p>
                  {!pose.valid && (
                    <p className="text-[10px] text-rose-300 font-medium">{pose.reason}</p>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => mutateProject((p) => ({ ...p, quad: DEFAULT_QUAD }))}
                    className="h-7 px-2.5 rounded bg-[#182240] border border-[rgba(148,163,184,0.2)] text-[10px] text-[#CBD5E1] cursor-pointer"
                  >
                    Reiniciar puntos
                  </button>
                  <label className="h-7 px-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.16)] flex items-center gap-1.5 text-[10px] text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={project.camera.showGrid}
                      onChange={(e) =>
                        mutateProject(
                          (p) => ({ ...p, camera: { ...p.camera, showGrid: e.target.checked } }),
                          false
                        )
                      }
                    />
                    Cuadrícula
                  </label>
                  <label className="h-7 px-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.16)] flex items-center gap-1.5 text-[10px] text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={project.camera.showAreaOutline}
                      onChange={(e) =>
                        mutateProject(
                          (p) => ({ ...p, camera: { ...p.camera, showAreaOutline: e.target.checked } }),
                          false
                        )
                      }
                    />
                    Contorno
                  </label>
                </div>

                {/* Format & Real Dimensions */}
                <div className="pt-2 border-t border-[rgba(148,163,184,0.15)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-semibold text-[#CBD5E1]">Dimensiones reales</span>
                    <select
                      value={unit}
                      onChange={(e) =>
                        mutateProject((p) => ({
                          ...p,
                          calibration: { ...p.calibration, displayUnit: e.target.value as DimensionUnit },
                        }))
                      }
                      className="h-6 px-1.5 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] text-[10px] text-[#F8FAFC]"
                    >
                      <option value="mm">mm</option>
                      <option value="cm">cm</option>
                      <option value="m">m</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-5 gap-1">
                    {(
                      [
                        { id: 'horizontal', label: 'Horiz.' },
                        { id: 'vertical', label: 'Vert.' },
                        { id: 'square', label: 'Cuad.' },
                        { id: 'panoramic', label: 'Panor.' },
                        { id: 'custom', label: 'Libre' },
                      ] as const
                    ).map((fp) => (
                      <button
                        key={fp.id}
                        type="button"
                        onClick={() => applyFormatPreset(fp.id)}
                        className={`py-1 rounded text-[9.5px] border cursor-pointer ${
                          project.calibration.format === fp.id
                            ? 'bg-[#7B61FF]/25 border-[#38BDF8] text-white'
                            : 'bg-[#0B1020] border-[rgba(148,163,184,0.18)] text-[#94A3B8]'
                        }`}
                      >
                        {fp.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#94A3B8]">Ancho ({unit})</span>
                      <input
                        type="number"
                        step={unit === 'm' ? 0.1 : 1}
                        value={Number(mmToDisplayUnit(project.calibration.widthMm, unit).toFixed(unit === 'm' ? 2 : 0))}
                        onChange={(e) => {
                          const valMm = Math.max(100, displayUnitToMm(Number(e.target.value) || 0, unit));
                          mutateProject((p) => {
                            const aspect =
                              p.photo && !p.calibration.knownHeight
                                ? estimateQuadAspectRatio(p.quad, p.photo.width, p.photo.height, p.camera.fovDeg)
                                : null;
                            return {
                              ...p,
                              calibration: {
                                ...p.calibration,
                                widthMm: valMm,
                                heightMm: aspect ? Math.round(valMm / aspect) : p.calibration.heightMm,
                                knownWidth: true,
                                status: p.calibration.knownHeight ? 'calibrated' : 'partial',
                              },
                            };
                          });
                        }}
                        className="w-full h-7 px-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] font-mono tabular-nums text-[10.5px] text-[#F8FAFC]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] text-[#94A3B8]">Alto ({unit})</span>
                      <input
                        type="number"
                        step={unit === 'm' ? 0.1 : 1}
                        value={Number(mmToDisplayUnit(project.calibration.heightMm, unit).toFixed(unit === 'm' ? 2 : 0))}
                        onChange={(e) => {
                          const valMm = Math.max(100, displayUnitToMm(Number(e.target.value) || 0, unit));
                          mutateProject((p) => ({
                            ...p,
                            calibration: {
                              ...p.calibration,
                              heightMm: valMm,
                              knownHeight: true,
                              status: p.calibration.knownWidth ? 'calibrated' : 'partial',
                            },
                          }));
                        }}
                        className="w-full h-7 px-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] font-mono tabular-nums text-[10.5px] text-[#F8FAFC]"
                      />
                    </label>
                  </div>
                </div>

                {/* Reference Ruler */}
                <div className="pt-2 border-t border-[rgba(148,163,184,0.15)] space-y-2">
                  <label className="flex items-center justify-between text-[10.5px] font-semibold text-[#CBD5E1] cursor-pointer">
                    <span className="flex items-center gap-1.5">
                      <Ruler className="w-3.5 h-3.5 text-amber-300" />
                      Regla de escala (objeto conocido)
                    </span>
                    <input
                      type="checkbox"
                      checked={project.calibration.ruler.enabled}
                      onChange={(e) =>
                        mutateProject((p) => ({
                          ...p,
                          calibration: {
                            ...p.calibration,
                            ruler: { ...p.calibration.ruler, enabled: e.target.checked },
                          },
                          camera: { ...p.camera, showRulerOverlay: e.target.checked },
                        }))
                      }
                    />
                  </label>
                  {project.calibration.ruler.enabled && (
                    <div className="space-y-1.5">
                      <p className="text-[9.5px] text-[#94A3B8]">
                        Ubicá los 2 puntos amarillos sobre una puerta, ventana o panel de medida conocida.
                      </p>
                      <div className="flex gap-1.5">
                        <input
                          type="number"
                          value={Math.round(project.calibration.ruler.realLengthMm / 10)}
                          onChange={(e) =>
                            mutateProject((p) => ({
                              ...p,
                              calibration: {
                                ...p.calibration,
                                ruler: {
                                  ...p.calibration.ruler,
                                  realLengthMm: Math.max(100, (Number(e.target.value) || 0) * 10),
                                },
                              },
                            }))
                          }
                          className="flex-1 h-7 px-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] font-mono tabular-nums text-[10.5px] text-[#F8FAFC]"
                        />
                        <span className="self-center text-[10px] text-[#94A3B8]">cm</span>
                        <button
                          type="button"
                          onClick={handleApplyRulerCalibration}
                          className="h-7 px-2.5 rounded bg-amber-500/20 border border-amber-400/50 text-amber-200 text-[10px] font-medium cursor-pointer"
                        >
                          Calibrar
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Camera perspective fine tuning */}
                <div className="pt-2 border-t border-[rgba(148,163,184,0.15)] space-y-2">
                  <span className="text-[10.5px] font-semibold text-[#CBD5E1]">Perspectiva y lente</span>
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[10px] text-[#94A3B8]">
                      <span>Lente (FOV vertical)</span>
                      <span className="font-mono tabular-nums">{project.camera.fovDeg}°</span>
                    </div>
                    <input
                      type="range"
                      min={24}
                      max={68}
                      step={1}
                      value={project.camera.fovDeg}
                      onChange={(e) =>
                        mutateProject(
                          (p) => ({ ...p, camera: { ...p.camera, fovDeg: Number(e.target.value) } }),
                          false
                        )
                      }
                      className="w-full"
                    />
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { key: 'yawAdjustDeg', label: 'Yaw' },
                        { key: 'pitchAdjustDeg', label: 'Pitch' },
                        { key: 'rollAdjustDeg', label: 'Roll' },
                      ] as const
                    ).map((ax) => (
                      <label key={ax.key} className="space-y-0.5">
                        <span className="text-[9.5px] text-[#94A3B8]">
                          {ax.label} ({project.camera[ax.key].toFixed(0)}°)
                        </span>
                        <input
                          type="range"
                          min={-15}
                          max={15}
                          step={0.5}
                          value={project.camera[ax.key]}
                          onChange={(e) =>
                            mutateProject(
                              (p) => ({
                                ...p,
                                camera: { ...p.camera, [ax.key]: Number(e.target.value) },
                              }),
                              false
                            )
                          }
                          className="w-full"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* STEP 3: CARTEL Y LETRAS */}
            {activeStep === 'cartel' && (
              <div className="space-y-3">
                {/* 5-Category Signage Selector */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <h3 className="text-[11px] font-semibold text-[#F8FAFC]">Tipo de cartelería</h3>
                    <span className="text-[10px] text-[#7DD3FC]">
                      {getSignagePreset(project.signageType).badgeText}
                    </span>
                  </div>
                  <div className="flex gap-1 overflow-x-auto pb-0.5">
                    {SIGNAGE_CATEGORIES.map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setActiveCategory(cat.id)}
                        className={`px-2 py-1 rounded text-[9.5px] whitespace-nowrap border cursor-pointer ${
                          activeCategory === cat.id
                            ? 'bg-[#7B61FF]/25 border-[#38BDF8] text-white'
                            : 'bg-[#0B1020] border-[rgba(148,163,184,0.16)] text-[#94A3B8]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>
                  <div className="space-y-1.5 max-h-44 overflow-y-auto">
                    {SIGNAGE_PRESETS.filter((sp) => sp.category === activeCategory).map((sp) => (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() =>
                          mutateProject((p) => ({
                            ...p,
                            signageType: sp.id,
                            composition: {
                              ...p.composition,
                              mountStandoffMm: sp.defaultStandoffMm,
                            },
                            materials: {
                              ...p.materials,
                              panelColor: sp.defaultPanelColor,
                              frameColor: sp.defaultFrameColor,
                              panelFinish: sp.defaultPanelFinish,
                            },
                          }))
                        }
                        className={`w-full p-2 rounded-lg border text-left cursor-pointer ${
                          project.signageType === sp.id
                            ? 'bg-[#182240] border-[#38BDF8]'
                            : 'bg-[#0B1020] border-[rgba(148,163,184,0.14)] hover:border-[#38BDF8]/40'
                        }`}
                      >
                        <div className="text-[10.5px] font-semibold text-[#F8FAFC]">{sp.name}</div>
                        <div className="text-[9.5px] text-[#94A3B8] leading-snug">{sp.shortDesc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Real CAD Letters Composition */}
                <div className="pt-2 border-t border-[rgba(148,163,184,0.15)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[10.5px] font-semibold text-[#CBD5E1] flex items-center gap-1.5">
                      <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
                      Letras CAD reales ({sourceLetters.length})
                    </span>
                    <button
                      type="button"
                      disabled={isGeneratingLetters || !dxfResult}
                      onClick={onRefreshLetters}
                      className="text-[10px] text-[#7DD3FC] flex items-center gap-1 cursor-pointer disabled:opacity-40"
                    >
                      <RefreshCw className={`w-3 h-3 ${isGeneratingLetters ? 'animate-spin' : ''}`} />
                      Sincronizar
                    </button>
                  </div>

                  {sourceLetters.length === 0 ? (
                    <p className="text-[10px] text-amber-200 bg-amber-950/40 border border-amber-700/50 rounded p-2">
                      Todavía no hay letras generadas. Cargá un DXF o elegí un ejemplo desde la barra superior.
                    </p>
                  ) : (
                    <>
                      <label className="flex items-center gap-2 text-[10px] text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={project.composition.preserveDxfRelative}
                          onChange={(e) =>
                            mutateProject((p) => ({
                              ...p,
                              composition: { ...p.composition, preserveDxfRelative: e.target.checked },
                            }))
                          }
                        />
                        Respetar posiciones relativas originales del DXF
                      </label>

                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-[10px] text-[#94A3B8]">
                          <span>Escala global</span>
                          <span className="font-mono tabular-nums">
                            {Math.round(project.composition.globalScale * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.25}
                          max={2.2}
                          step={0.02}
                          value={project.composition.globalScale}
                          onChange={(e) =>
                            mutateProject(
                              (p) => ({
                                ...p,
                                composition: { ...p.composition, globalScale: Number(e.target.value) },
                              }),
                              false
                            )
                          }
                          className="w-full"
                        />
                      </label>

                      {!project.composition.preserveDxfRelative && (
                        <div className="space-y-1.5">
                          <label className="block space-y-0.5">
                            <div className="flex justify-between text-[10px] text-[#94A3B8]">
                              <span>Separación entre letras</span>
                              <span className="font-mono tabular-nums">{project.composition.letterSpacingMm} mm</span>
                            </div>
                            <input
                              type="range"
                              min={-20}
                              max={120}
                              step={2}
                              value={project.composition.letterSpacingMm}
                              onChange={(e) =>
                                mutateProject(
                                  (p) => ({
                                    ...p,
                                    composition: { ...p.composition, letterSpacingMm: Number(e.target.value) },
                                  }),
                                  false
                                )
                              }
                              className="w-full"
                            />
                          </label>
                          <div className="grid grid-cols-3 gap-1">
                            {(['left', 'center', 'right'] as const).map((al) => (
                              <button
                                key={al}
                                type="button"
                                onClick={() =>
                                  mutateProject((p) => ({
                                    ...p,
                                    composition: { ...p.composition, alignment: al },
                                  }))
                                }
                                className={`py-1 rounded text-[9.5px] border cursor-pointer ${
                                  project.composition.alignment === al
                                    ? 'bg-[#7B61FF]/25 border-[#38BDF8] text-white'
                                    : 'bg-[#0B1020] border-[rgba(148,163,184,0.16)] text-[#94A3B8]'
                                }`}
                              >
                                {al === 'left' ? 'Izquierda' : al === 'center' ? 'Centro' : 'Derecha'}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-[#94A3B8]">
                            Separación pared ({project.composition.mountStandoffMm} mm)
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={60}
                            step={2}
                            value={project.composition.mountStandoffMm}
                            onChange={(e) =>
                              mutateProject(
                                (p) => ({
                                  ...p,
                                  composition: { ...p.composition, mountStandoffMm: Number(e.target.value) },
                                }),
                                false
                              )
                            }
                            className="w-full"
                          />
                        </label>
                        <label className="space-y-0.5">
                          <span className="text-[10px] text-[#94A3B8]">
                            Profundidad ({project.composition.depthMultiplier.toFixed(1)}×)
                          </span>
                          <input
                            type="range"
                            min={0.5}
                            max={2.0}
                            step={0.1}
                            value={project.composition.depthMultiplier}
                            onChange={(e) =>
                              mutateProject(
                                (p) => ({
                                  ...p,
                                  composition: { ...p.composition, depthMultiplier: Number(e.target.value) },
                                }),
                                false
                              )
                            }
                            className="w-full"
                          />
                        </label>
                      </div>

                      {/* Mode B Reference alignment opacity */}
                      {project.workMode === 'reference-design' && (
                        <label className="block space-y-0.5 pt-1">
                          <div className="flex justify-between text-[10px] text-[#7DD3FC]">
                            <span>Transparencia guía (Modo B)</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(project.materials.tempLetterOpacity * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.15}
                            max={1}
                            step={0.05}
                            value={project.materials.tempLetterOpacity}
                            onChange={(e) =>
                              mutateProject(
                                (p) => ({
                                  ...p,
                                  materials: { ...p.materials, tempLetterOpacity: Number(e.target.value) },
                                }),
                                false
                              )
                            }
                            className="w-full"
                          />
                        </label>
                      )}

                      {/* Individual letter list */}
                      <div className="space-y-1 max-h-36 overflow-y-auto pt-1">
                        {sourceLetters.map((l) => {
                          const ov = project.composition.perLetter[l.letterId];
                          const visible = ov ? ov.visible : true;
                          const isSel = selectedLetterId === l.letterId;
                          return (
                            <div
                              key={l.letterId}
                              className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded border ${
                                isSel
                                  ? 'bg-[#182240] border-[#38BDF8]'
                                  : 'bg-[#0B1020] border-[rgba(148,163,184,0.14)]'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setSelectedLetterId(l.letterId)}
                                className="flex-1 text-left text-[10.5px] text-[#F8FAFC] truncate cursor-pointer"
                              >
                                {l.letterName}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  mutateProject((p) => {
                                    const cur = p.composition.perLetter[l.letterId] ?? {
                                      letterId: l.letterId,
                                      letterName: l.letterName,
                                      visible: true,
                                      offsetXMm: 0,
                                      offsetYMm: 0,
                                      scale: 1,
                                      rotationDeg: 0,
                                      standoffMm: p.composition.mountStandoffMm,
                                      lineIndex: 0,
                                    };
                                    return {
                                      ...p,
                                      composition: {
                                        ...p.composition,
                                        perLetter: {
                                          ...p.composition.perLetter,
                                          [l.letterId]: { ...cur, visible: !cur.visible },
                                        },
                                      },
                                    };
                                  })
                                }
                                className="text-[#94A3B8] hover:text-white cursor-pointer"
                                title={visible ? 'Ocultar' : 'Mostrar'}
                              >
                                {visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </>
                  )}
                </div>
              </div>
            )}

            {/* STEP 4: LUZ Y ESTILO */}
            {activeStep === 'estilo' && (
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <h3 className="text-[11px] font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                    <Sun className="w-3.5 h-3.5 text-amber-300" />
                    Escena e iluminación LED
                  </h3>
                  <div className="grid grid-cols-3 gap-1">
                    {(
                      [
                        { id: 'day', label: 'Día' },
                        { id: 'sunset', label: 'Atardecer' },
                        { id: 'night', label: 'Noche' },
                      ] as Array<{ id: TimeOfDayPreset; label: string }>
                    ).map((tod) => (
                      <button
                        key={tod.id}
                        type="button"
                        onClick={() =>
                          mutateProject((p) => ({ ...p, lighting: { ...p.lighting, timeOfDay: tod.id } }))
                        }
                        className={`py-1.5 rounded text-[10px] font-medium border cursor-pointer ${
                          project.lighting.timeOfDay === tod.id
                            ? 'bg-[#7B61FF]/25 border-[#38BDF8] text-white'
                            : 'bg-[#0B1020] border-[rgba(148,163,184,0.16)] text-[#94A3B8]'
                        }`}
                      >
                        {tod.label}
                      </button>
                    ))}
                  </div>

                  {totalLeds === 0 ? (
                    <p className="text-[9.5px] text-[#94A3B8]">
                      Las letras activas tienen 0 LEDs reales; no se simula luz artificial.
                    </p>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-1.5 pt-1">
                        {(['off', 'on'] as const).map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() =>
                              mutateProject((p) => ({ ...p, lighting: { ...p.lighting, ledMode: mode } }))
                            }
                            className={`py-1 rounded text-[10px] font-medium border cursor-pointer ${
                              project.lighting.ledMode === mode
                                ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                                : 'bg-[#0B1020] border-[rgba(148,163,184,0.16)] text-[#94A3B8]'
                            }`}
                          >
                            {mode === 'on' ? 'LED encendido' : 'LED apagado'}
                          </button>
                        ))}
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {(
                          [
                            { id: 'cool', label: '6500K' },
                            { id: 'neutral', label: '4500K' },
                            { id: 'warm', label: '3000K' },
                            { id: 'rgb', label: 'RGB' },
                          ] as Array<{ id: LedTempPreset; label: string }>
                        ).map((lp) => (
                          <button
                            key={lp.id}
                            type="button"
                            onClick={() =>
                              mutateProject((p) => ({
                                ...p,
                                lighting: { ...p.lighting, ledTempPreset: lp.id },
                              }))
                            }
                            className={`py-1 rounded text-[9.5px] border cursor-pointer ${
                              project.lighting.ledTempPreset === lp.id
                                ? 'bg-[#7B61FF]/25 border-[#38BDF8] text-white'
                                : 'bg-[#0B1020] border-[rgba(148,163,184,0.16)] text-[#94A3B8]'
                            }`}
                          >
                            {lp.label}
                          </button>
                        ))}
                      </div>
                      {project.lighting.ledTempPreset === 'rgb' && (
                        <label className="flex items-center justify-between">
                          <span className="text-[10px] text-[#94A3B8]">Color LED</span>
                          <input
                            type="color"
                            value={project.lighting.ledCustomColor}
                            onChange={(e) =>
                              mutateProject(
                                (p) => ({
                                  ...p,
                                  lighting: { ...p.lighting, ledCustomColor: e.target.value },
                                }),
                                false
                              )
                            }
                            className="w-8 h-5 rounded cursor-pointer bg-transparent"
                          />
                        </label>
                      )}
                      <label className="flex items-center gap-2 text-[10px] text-[#CBD5E1] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={project.lighting.haloEnabled}
                          onChange={(e) =>
                            mutateProject((p) => ({
                              ...p,
                              lighting: { ...p.lighting, haloEnabled: e.target.checked },
                            }))
                          }
                        />
                        Halo posterior por silueta exacta
                      </label>
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-[10px] text-[#94A3B8]">
                          <span>Intensidad LED</span>
                          <span className="font-mono tabular-nums">{project.lighting.ledIntensity.toFixed(2)}×</span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={2}
                          step={0.05}
                          value={project.lighting.ledIntensity}
                          onChange={(e) =>
                            mutateProject(
                              (p) => ({
                                ...p,
                                lighting: { ...p.lighting, ledIntensity: Number(e.target.value) },
                              }),
                              false
                            )
                          }
                          className="w-full"
                        />
                      </label>
                      <label className="block space-y-0.5">
                        <div className="flex justify-between text-[10px] text-[#94A3B8]">
                          <span>Difusión del halo</span>
                          <span className="font-mono tabular-nums">{project.lighting.haloSpreadMm} mm</span>
                        </div>
                        <input
                          type="range"
                          min={14}
                          max={72}
                          step={2}
                          value={project.lighting.haloSpreadMm}
                          onChange={(e) =>
                            mutateProject(
                              (p) => ({
                                ...p,
                                lighting: { ...p.lighting, haloSpreadMm: Number(e.target.value) },
                              }),
                              false
                            )
                          }
                          className="w-full"
                        />
                      </label>
                    </>
                  )}
                </div>

                {/* Shadows */}
                <div className="pt-2 border-t border-[rgba(148,163,184,0.15)] space-y-1.5">
                  <span className="text-[10.5px] font-semibold text-[#CBD5E1]">Sombras sobre fachada</span>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#94A3B8]">
                        Dirección ({project.lighting.shadowAzimuthDeg}°)
                      </span>
                      <input
                        type="range"
                        min={-80}
                        max={80}
                        step={2}
                        value={project.lighting.shadowAzimuthDeg}
                        onChange={(e) =>
                          mutateProject(
                            (p) => ({
                              ...p,
                              lighting: { ...p.lighting, shadowAzimuthDeg: Number(e.target.value) },
                            }),
                            false
                          )
                        }
                        className="w-full"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#94A3B8]">
                        Opacidad ({Math.round(project.lighting.shadowOpacity * 100)}%)
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={0.9}
                        step={0.05}
                        value={project.lighting.shadowOpacity}
                        onChange={(e) =>
                          mutateProject(
                            (p) => ({
                              ...p,
                              lighting: { ...p.lighting, shadowOpacity: Number(e.target.value) },
                            }),
                            false
                          )
                        }
                        className="w-full"
                      />
                    </label>
                  </div>
                </div>

                {/* Materials */}
                <div className="pt-2 border-t border-[rgba(148,163,184,0.15)] space-y-2">
                  <span className="text-[10.5px] font-semibold text-[#CBD5E1]">
                    Materiales ({params.printMaterial})
                  </span>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#94A3B8]">Cuerpo</span>
                      <input
                        type="color"
                        value={project.materials.bodyColor}
                        onChange={(e) =>
                          mutateProject(
                            (p) => ({ ...p, materials: { ...p.materials, bodyColor: e.target.value } }),
                            false
                          )
                        }
                        className="w-full h-6 rounded cursor-pointer bg-transparent"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#94A3B8]">Panel</span>
                      <input
                        type="color"
                        value={project.materials.panelColor}
                        onChange={(e) =>
                          mutateProject(
                            (p) => ({ ...p, materials: { ...p.materials, panelColor: e.target.value } }),
                            false
                          )
                        }
                        className="w-full h-6 rounded cursor-pointer bg-transparent"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#94A3B8]">Marco</span>
                      <input
                        type="color"
                        value={project.materials.frameColor}
                        onChange={(e) =>
                          mutateProject(
                            (p) => ({ ...p, materials: { ...p.materials, frameColor: e.target.value } }),
                            false
                          )
                        }
                        className="w-full h-6 rounded cursor-pointer bg-transparent"
                      />
                    </label>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['mate', 'satinado', 'brillante'] as BodyFinish[]).map((fin) => (
                      <button
                        key={fin}
                        type="button"
                        onClick={() =>
                          mutateProject((p) => ({
                            ...p,
                            materials: { ...p.materials, bodyFinish: fin },
                          }))
                        }
                        className={`py-1 rounded text-[9.5px] capitalize border cursor-pointer ${
                          project.materials.bodyFinish === fin
                            ? 'bg-[#7B61FF]/25 border-[#38BDF8] text-white'
                            : 'bg-[#0B1020] border-[rgba(148,163,184,0.16)] text-[#94A3B8]'
                        }`}
                      >
                        {fin}
                      </button>
                    ))}
                  </div>
                  <select
                    value={project.materials.acrylicStyle}
                    onChange={(e) =>
                      mutateProject((p) => ({
                        ...p,
                        materials: { ...p.materials, acrylicStyle: e.target.value as AcrylicStyle },
                      }))
                    }
                    className="w-full h-7 px-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] text-[10.5px] text-[#F8FAFC]"
                  >
                    <option value="opal">Acrílico blanco opal</option>
                    <option value="transparent">Acrílico transparente</option>
                    <option value="translucent">Acrílico translúcido</option>
                    <option value="color">Acrílico color</option>
                  </select>
                </div>
              </div>
            )}

            {/* STEP 5: ANIMAR Y EXPORTAR */}
            {activeStep === 'exportar' && (
              <div className="space-y-3">
                {/* Still & Proposal PDF */}
                <div className="space-y-2">
                  <h3 className="text-[11px] font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                    <ImageIcon className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Imágenes y ficha comercial
                  </h3>
                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={stillRes}
                      onChange={(e) => setStillRes(e.target.value as typeof stillRes)}
                      className="h-7 px-1.5 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] text-[10px] text-[#F8FAFC]"
                    >
                      <option value="1280x720">HD (1280×720)</option>
                      <option value="1920x1080">Full HD (1920×1080)</option>
                      <option value="3840x2160">4K (3840×2160)</option>
                    </select>
                    <select
                      value={stillFormat}
                      onChange={(e) => setStillFormat(e.target.value as 'png' | 'jpeg')}
                      className="h-7 px-1.5 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] text-[10px] text-[#F8FAFC]"
                    >
                      <option value="png">PNG</option>
                      <option value="jpeg">JPG</option>
                    </select>
                  </div>
                  <label className="flex items-center gap-1.5 text-[10px] text-[#CBD5E1] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={stillCaption}
                      onChange={(e) => setStillCaption(e.target.checked)}
                    />
                    Incluir pie con medidas
                  </label>
                  <button
                    type="button"
                    disabled={isExporting || !project.photo}
                    onClick={() => void handleExportStill()}
                    className="w-full h-8 rounded-lg mp-gradient-btn disabled:opacity-45 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar fotomontaje</span>
                    <CreditBadge featureId="export_commercial_pack" tone="onSolid" />
                  </button>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      disabled={isExporting || !project.photo}
                      onClick={() => void handleExportBeforeAfter()}
                      className="h-7 rounded bg-[#182240] border border-[rgba(148,163,184,0.2)] text-[10px] text-[#E2E8F0] cursor-pointer disabled:opacity-45"
                    >
                      Antes / Después
                    </button>
                    <button
                      type="button"
                      disabled={isExporting || !project.photo}
                      onClick={() => void handleExportMultiAngle()}
                      className="h-7 rounded bg-[#182240] border border-[rgba(148,163,184,0.2)] text-[10px] text-[#E2E8F0] cursor-pointer disabled:opacity-45"
                    >
                      Serie 4 vistas (ZIP)
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={isExporting || !project.photo}
                    onClick={() => void handleExportPdf()}
                    className="w-full h-8 rounded-lg bg-[#182240] hover:bg-[#1E2A4D] border border-[#38BDF8]/40 text-[#E2E8F0] text-[10.5px] font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-45"
                  >
                    <FileText className="w-3.5 h-3.5 text-[#7DD3FC]" />
                    <span>Generar ficha comercial (PDF)</span>
                    <CreditBadge featureId="export_commercial_pack" tone="onSolid" />
                  </button>
                </div>

                {/* Video Animation */}
                <div className="pt-2 border-t border-[rgba(148,163,184,0.15)] space-y-2">
                  <h3 className="text-[11px] font-semibold text-[#F8FAFC] flex items-center gap-1.5">
                    <Film className="w-3.5 h-3.5 text-[#A855F7]" />
                    Animación comercial (2.5D / Instalación)
                  </h3>
                  <select
                    value={project.animation.kind}
                    onChange={(e) =>
                      mutateProject((p) => ({
                        ...p,
                        animation: { ...p.animation, kind: e.target.value as CommercialAnimationKind },
                      }))
                    }
                    className="w-full h-7 px-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] text-[10.5px] text-[#F8FAFC]"
                  >
                    <option value="installation">Secuencia de instalación</option>
                    <option value="cinematic">Presentación cinematográfica 2.5D</option>
                    <option value="day-night">Comparación día / noche</option>
                    <option value="led-turn-on">Encendido progresivo LED</option>
                  </select>

                  {project.animation.kind === 'cinematic' && (
                    <select
                      value={project.animation.cameraMove}
                      onChange={(e) =>
                        mutateProject((p) => ({
                          ...p,
                          animation: { ...p.animation, cameraMove: e.target.value as CameraMovePreset },
                        }))
                      }
                      className="w-full h-7 px-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] text-[10.5px] text-[#F8FAFC]"
                    >
                      <option value="push-in">Acercamiento progresivo</option>
                      <option value="lateral-pan">Desplazamiento lateral</option>
                      <option value="perspective-shift">Cambio de perspectiva</option>
                      <option value="detail-thickness">Detalle de espesor</option>
                      <option value="facade-wide">Vista general de fachada</option>
                    </select>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    <select
                      value={project.animation.aspect}
                      onChange={(e) => {
                        const preset = ASPECT_PRESETS.find((a) => a.id === e.target.value) ?? ASPECT_PRESETS[0];
                        mutateProject((p) => ({
                          ...p,
                          animation: { ...p.animation, aspect: preset.id, width: preset.w, height: preset.h },
                        }));
                      }}
                      className="h-7 px-1.5 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] text-[10px] text-[#F8FAFC]"
                    >
                      {ASPECT_PRESETS.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={project.animation.format}
                      onChange={(e) =>
                        mutateProject((p) => ({
                          ...p,
                          animation: { ...p.animation, format: e.target.value as CommercialVideoFormat },
                        }))
                      }
                      className="h-7 px-1.5 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] text-[10px] text-[#F8FAFC]"
                    >
                      <option value="mp4">MP4 / WebM</option>
                      <option value="gif">GIF animado</option>
                      <option value="png-seq">Secuencia PNG</option>
                    </select>
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#94A3B8]">Duración (s)</span>
                      <input
                        type="number"
                        min={4}
                        max={24}
                        value={project.animation.durationSec}
                        onChange={(e) =>
                          mutateProject((p) => ({
                            ...p,
                            animation: {
                              ...p.animation,
                              durationSec: Math.max(4, Math.min(24, Number(e.target.value) || 10)),
                            },
                          }))
                        }
                        className="w-full h-7 px-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] font-mono tabular-nums text-[10px] text-[#F8FAFC]"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[9.5px] text-[#94A3B8]">FPS</span>
                      <input
                        type="number"
                        min={8}
                        max={30}
                        value={project.animation.fps}
                        onChange={(e) =>
                          mutateProject((p) => ({
                            ...p,
                            animation: {
                              ...p.animation,
                              fps: Math.max(8, Math.min(30, Number(e.target.value) || 24)),
                            },
                          }))
                        }
                        className="w-full h-7 px-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.2)] font-mono tabular-nums text-[10px] text-[#F8FAFC]"
                      />
                    </label>
                  </div>

                  {isExporting && (
                    <div className="space-y-1">
                      <div className="h-1.5 rounded bg-[#0B1020] overflow-hidden">
                        <div
                          className="h-full mp-gradient-bar"
                          style={{ width: `${Math.round(exportProgress * 100)}%` }}
                        />
                      </div>
                      <p className="text-[9.5px] text-[#7DD3FC]">{exportStatus}</p>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={isExporting || !project.photo}
                    onClick={() => void handleExportVideo()}
                    className="w-full h-9 rounded-lg mp-gradient-btn disabled:opacity-45 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {isExporting ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Camera className="w-3.5 h-3.5" />
                    )}
                    <span>Exportar video</span>
                    <CreditBadge featureId="export_commercial_pack" tone="onSolid" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
};
