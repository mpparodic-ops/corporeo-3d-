import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Camera,
  ChevronDown,
  ChevronRight,
  Download,
  Film,
  Image as ImageIcon,
  Layers,
  Lightbulb,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Tag,
  Trash2,
} from 'lucide-react';
import { buildAssemblySequencePlan } from '../cad/assemblySequence';
import {
  deleteStudioView,
  downloadBlob,
  loadSavedStudioViews,
  saveStudioView,
} from '../storage/projectStorage';
import type { CorporeoParams, GeneratedLetterResult } from '../types/corporeo';
import {
  DEFAULT_ANIMATION_EXPORT_SETTINGS,
  DEFAULT_STILL_EXPORT_SETTINGS,
  DEFAULT_STUDIO_SETTINGS,
  STUDIO_RESOLUTION_PRESETS,
  type AcrylicStyle,
  type AnimationExportFormat,
  type AnimationExportSettings,
  type AssemblyFrameState,
  type BodyFinish,
  type LedTempPreset,
  type SavedStudioView,
  type StillExportSettings,
  type StudioBgTone,
  type StudioCameraPreset,
  type StudioRenderSettings,
  type StudioScenario,
  type StudioSubTab,
} from '../types/studio';
import { StudioViewport, type StudioViewportHandle } from './StudioViewport';

interface PresentationPanelProps {
  generated: GeneratedLetterResult | null;
  params: CorporeoParams;
}

const CAMERA_PRESETS: Array<{ id: StudioCameraPreset; label: string }> = [
  { id: 'three-quarter', label: '3/4' },
  { id: 'front', label: 'Frontal' },
  { id: 'side', label: 'Lateral' },
  { id: 'top', label: 'Superior' },
  { id: 'isometric', label: 'Isométrica' },
  { id: 'detail', label: 'Detalle' },
];

const FINISH_OPTIONS: Array<{ id: BodyFinish; label: string }> = [
  { id: 'mate', label: 'Mate' },
  { id: 'satinado', label: 'Satinado' },
  { id: 'brillante', label: 'Brillante' },
];

const ACRYLIC_OPTIONS: Array<{ id: AcrylicStyle; label: string }> = [
  { id: 'opal', label: 'Blanco opal' },
  { id: 'transparent', label: 'Transparente' },
  { id: 'translucent', label: 'Translúcido' },
  { id: 'color', label: 'Color' },
];

const LED_PRESETS: Array<{ id: LedTempPreset; label: string; swatch: string }> = [
  { id: 'cool', label: 'Frío 6500K', swatch: '#e8f3ff' },
  { id: 'neutral', label: 'Neutro 4500K', swatch: '#fff5e4' },
  { id: 'warm', label: 'Cálido 3000K', swatch: '#ffcf91' },
  { id: 'rgb', label: 'RGB', swatch: 'linear-gradient(90deg,#ef4444,#22c55e,#3b82f6)' },
];

const SCENARIO_OPTIONS: Array<{ id: StudioScenario; label: string; desc: string }> = [
  { id: 'studio-neutral', label: 'Estudio neutro', desc: 'Fondo limpio y sombra suave' },
  { id: 'wall', label: 'Sobre pared', desc: 'Muro texturado con separadores' },
  { id: 'commercial', label: 'Comercial', desc: 'Ambiente oscuro de vitrina' },
  { id: 'technical', label: 'Técnica PBR', desc: 'Grilla métrica y aristas claras' },
];

const SPEED_OPTIONS = [0.5, 1, 1.5, 2];

export const PresentationPanel: React.FC<PresentationPanelProps> = ({ generated, params }) => {
  const viewportRef = useRef<StudioViewportHandle | null>(null);

  const [subTab, setSubTab] = useState<StudioSubTab>('animacion');
  const [settings, setSettings] = useState<StudioRenderSettings>(DEFAULT_STUDIO_SETTINGS);
  const [animExport, setAnimExport] = useState<AnimationExportSettings>(
    DEFAULT_ANIMATION_EXPORT_SETTINGS
  );
  const [stillExport, setStillExport] = useState<StillExportSettings>(
    DEFAULT_STILL_EXPORT_SETTINGS
  );

  // Playback state
  const [progress, setProgress] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [exploded, setExploded] = useState(false);
  const [frameState, setFrameState] = useState<AssemblyFrameState | null>(null);

  // UI collapsibles & feedback
  const [exportOpen, setExportOpen] = useState(true);
  const [advancedMatOpen, setAdvancedMatOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<{
    kind: 'ok' | 'warn' | 'err';
    text: string;
  } | null>(null);

  // Saved camera views
  const [savedViews, setSavedViews] = useState<SavedStudioView[]>(() => loadSavedStudioViews());
  const [viewNameInput, setViewNameInput] = useState('');

  // Derive adaptive sequence plan directly from single source of truth `generated`
  const plan = useMemo(
    () => (generated ? buildAssemblySequencePlan(generated, params) : null),
    [generated, params]
  );

  // Clamp progress when letter/stages change
  useEffect(() => {
    setIsPlaying(false);
    setProgress(0);
    setExportNotice(null);
  }, [generated?.letterId]);

  // Real playback loop (requestAnimationFrame)
  useEffect(() => {
    if (!isPlaying || !plan || subTab !== 'animacion' || exploded) return;
    let rafId = 0;
    let lastTs = performance.now();
    const baseDurationMs = 12000;

    const tick = (now: number) => {
      const dt = Math.min(100, now - lastTs);
      lastTs = now;
      setProgress((prev) => {
        const next = prev + (dt * speed) / baseDurationMs;
        if (next >= 1) {
          setIsPlaying(false);
          return 1;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, plan, speed, subTab, exploded]);

  const activeStageIndex = useMemo(() => {
    if (!plan) return 0;
    const idx = plan.stages.findIndex(
      (s) => progress >= s.startProgress && progress <= s.endProgress
    );
    return idx >= 0 ? idx : plan.stages.length - 1;
  }, [plan, progress]);

  const jumpToStage = (idx: number) => {
    if (!plan) return;
    const clamped = Math.max(0, Math.min(plan.stages.length - 1, idx));
    const st = plan.stages[clamped];
    setExploded(false);
    setProgress(st.startProgress + (st.endProgress - st.startProgress) * 0.12);
  };

  const handleTogglePlay = () => {
    if (exploded) setExploded(false);
    if (!isPlaying && progress >= 0.999) {
      setProgress(0);
    }
    setIsPlaying((p) => !p);
  };

  const handleRestart = () => {
    setExploded(false);
    setProgress(0);
    setIsPlaying(true);
  };

  const handleGeneratePhotorealistic = () => {
    setSubTab('foto');
    setIsPlaying(false);
    setExploded(false);
    setProgress(1);
    viewportRef.current?.setCameraPreset(settings.cameraPreset);
    setExportNotice({
      kind: 'ok',
      text: 'Visualización PBR actualizada con la geometría real exacta y los materiales actuales.',
    });
  };

  const handleExportAnimation = async () => {
    if (!viewportRef.current || !plan || !generated) return;
    setIsPlaying(false);
    setIsExporting(true);
    setExportProgress(0);
    setExportStatus('Preparando exportación...');
    setExportNotice(null);
    try {
      const res = await viewportRef.current.exportAnimation(animExport, (frac, st) => {
        setExportProgress(frac);
        setExportStatus(st);
      });
      downloadBlob(res.bytes, res.fileName, res.mimeType);
      setExportNotice({
        kind: res.usedFallback ? 'warn' : 'ok',
        text: res.note
          ? `${res.fileName} descargado. ${res.note}`
          : `${res.fileName} descargado correctamente.`,
      });
    } catch (err) {
      setExportNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsExporting(false);
      setExportStatus(null);
    }
  };

  const handleExportStill = async () => {
    if (!viewportRef.current || !generated) return;
    setIsExporting(true);
    setExportStatus(`Renderizando ${stillExport.width}×${stillExport.height}...`);
    setExportNotice(null);
    try {
      const res = await viewportRef.current.exportStill(stillExport);
      downloadBlob(res.bytes, res.fileName, res.mimeType);
      setExportNotice({
        kind: 'ok',
        text: `Imagen ${res.fileName} generada (${stillExport.width}×${stillExport.height}).`,
      });
    } catch (err) {
      setExportNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsExporting(false);
      setExportStatus(null);
    }
  };

  const handleExportMultiAngle = async () => {
    if (!viewportRef.current || !generated) return;
    setIsExporting(true);
    setExportStatus('Renderizando serie multiángulo (4 vistas)...');
    setExportNotice(null);
    try {
      const res = await viewportRef.current.exportMultiAngle(stillExport);
      downloadBlob(res.bytes, res.fileName, res.mimeType);
      setExportNotice({
        kind: 'ok',
        text: `Serie de 4 vistas empaquetada en ${res.fileName}.`,
      });
    } catch (err) {
      setExportNotice({
        kind: 'err',
        text: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setIsExporting(false);
      setExportStatus(null);
    }
  };

  const handleSaveCurrentView = () => {
    const cam = viewportRef.current?.getCurrentCameraState();
    if (!cam) return;
    const name = viewNameInput.trim() || `Vista ${savedViews.length + 1} (${settings.scenario})`;
    const next = saveStudioView({
      id: `view-${Date.now()}`,
      name,
      position: cam.position,
      target: cam.target,
      fovDeg: cam.fovDeg,
      scenario: settings.scenario,
      createdAt: new Date().toISOString(),
    });
    setSavedViews(next);
    setViewNameInput('');
  };

  const handleLoadView = (view: SavedStudioView) => {
    setSettings((prev) => ({
      ...prev,
      scenario: view.scenario,
      fovDeg: view.fovDeg,
    }));
    viewportRef.current?.applyCameraState(view.position, view.target, view.fovDeg);
  };

  const handleDeleteView = (id: string) => {
    setSavedViews(deleteStudioView(id));
  };

  const hasLeds = Boolean(generated && generated.leds.length > 0);
  const currentStage = plan?.stages[activeStageIndex] ?? null;

  return (
    <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden bg-[#0B1020]">
      {/* Main Studio Area: Viewport + Floating Timeline Bar in Animation Mode */}
      <div className="flex-1 flex flex-col min-w-0 relative">
        <StudioViewport
          ref={viewportRef}
          generated={generated}
          params={params}
          plan={plan}
          subTab={subTab}
          progress={progress}
          isPlaying={isPlaying}
          exploded={exploded}
          settings={settings}
          onFrameState={setFrameState}
        />

        {/* Quick Camera Pills overlaid top-right */}
        {generated && (
          <div className="absolute top-3 right-3 flex items-center gap-1 mp-surface-glass border border-[rgba(148,163,184,0.2)] rounded-[10px] p-1 shadow-lg">
            {CAMERA_PRESETS.map((cp) => (
              <button
                key={cp.id}
                type="button"
                onClick={() => {
                  setSettings((prev) => ({ ...prev, cameraPreset: cp.id }));
                  viewportRef.current?.setCameraPreset(cp.id);
                }}
                className={`px-2.5 py-1 rounded-[7px] text-[10px] font-semibold cursor-pointer transition-all ${
                  settings.cameraPreset === cp.id
                    ? 'mp-gradient-active'
                    : 'text-[#CBD5E1] hover:bg-[#7B61FF]/20 hover:text-white'
                }`}
              >
                {cp.label}
              </button>
            ))}
          </div>
        )}

        {/* Bottom Interactive Animation Player Bar */}
        {subTab === 'animacion' && generated && plan && (
          <div className="mp-surface-glass border-t border-[rgba(148,163,184,0.18)] px-3.5 py-2.5 flex flex-col gap-2 shrink-0">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="h-7 px-3 rounded-[9px] mp-gradient-btn text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                title={isPlaying ? 'Pausar' : 'Reproducir'}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Pausar' : 'Reproducir'}</span>
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="h-7 w-7 rounded-[8px] bg-[#182240] hover:bg-[#7B61FF]/20 border border-[rgba(148,163,184,0.2)] text-[#CBD5E1] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                title="Reiniciar animación"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => jumpToStage(activeStageIndex - 1)}
                className="h-7 w-7 rounded-[8px] bg-[#182240] hover:bg-[#7B61FF]/20 border border-[rgba(148,163,184,0.2)] text-[#CBD5E1] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                title="Etapa anterior"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => jumpToStage(activeStageIndex + 1)}
                className="h-7 w-7 rounded-[8px] bg-[#182240] hover:bg-[#7B61FF]/20 border border-[rgba(148,163,184,0.2)] text-[#CBD5E1] hover:text-white flex items-center justify-center cursor-pointer transition-colors"
                title="Siguiente etapa"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>

              {/* Progress Scrubber with stage tick dividers */}
              <div className="flex-1 flex items-center gap-2 px-1">
                <div className="relative flex-1 flex items-center">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.002}
                    value={progress}
                    onChange={(e) => {
                      setIsPlaying(false);
                      setExploded(false);
                      setProgress(parseFloat(e.target.value));
                    }}
                    className="w-full accent-[#38BDF8] cursor-pointer h-1.5"
                    aria-label="Línea de tiempo del montaje"
                  />
                </div>
                <span className="text-[10px] font-mono text-[#94a3b8] w-10 text-right">
                  {Math.round(progress * 100)}%
                </span>
              </div>

              <select
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                aria-label="Velocidad de reproducción"
                className="h-7 px-1.5 rounded bg-[#182240]/90 border border-[rgba(148,163,184,0.2)] text-[10px] text-[#cbd5e1] outline-none cursor-pointer"
              >
                {SPEED_OPTIONS.map((sp) => (
                  <option key={sp} value={sp}>
                    {sp}×
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setExploded((e) => !e);
                }}
                className={`h-7 px-2 rounded border text-[10px] font-medium flex items-center gap-1 cursor-pointer ${
                  exploded
                    ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                    : 'bg-[#182240]/90 border-[rgba(148,163,184,0.2)] text-[#cbd5e1] hover:border-[#38BDF8]/50'
                }`}
              >
                <Layers className="w-3 h-3" />
                <span>{exploded ? 'Explosionado' : 'Ensamblado'}</span>
              </button>

              <button
                type="button"
                onClick={() => setSettings((s) => ({ ...s, showLabels: !s.showLabels }))}
                className={`h-7 px-2 rounded border text-[10px] font-medium flex items-center gap-1 cursor-pointer ${
                  settings.showLabels
                    ? 'bg-[#7B61FF]/20 border-[#38BDF8]/50 text-[#7DD3FC]'
                    : 'bg-[#182240]/90 border-[rgba(148,163,184,0.2)] text-[#94a3b8]'
                }`}
              >
                <Tag className="w-3 h-3" />
                <span>Etiquetas</span>
              </button>
            </div>

            {/* Stage Selector Strip */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {plan.stages.map((st, idx) => {
                const isActive = !exploded && idx === activeStageIndex;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => jumpToStage(idx)}
                    className={`px-2.5 py-1 rounded-full text-[10px] whitespace-nowrap flex items-center gap-1 border cursor-pointer transition-all ${
                      isActive
                        ? 'mp-gradient-active border-white/25'
                        : 'bg-[#182240]/75 border-[rgba(148,163,184,0.18)] text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#7B61FF]/15'
                    }`}
                  >
                    <span className="font-mono text-[9px] opacity-85">{st.index}</span>
                    <span>{st.shortTitle}</span>
                    {st.confidence === 'aproximado' && (
                      <span
                        title={st.confidenceNote}
                        className="w-1.5 h-1.5 rounded-full bg-amber-300"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Right Control Panel */}
      <aside className="w-full md:w-[320px] lg:w-[340px] max-h-[44vh] md:max-h-none shrink-0 mp-surface-glass mp-pixel-edge border-t md:border-t-0 md:border-l border-[rgba(148,163,184,0.18)] flex flex-col min-h-0">
        {/* Sub-module switcher */}
        <div className="grid grid-cols-2 border-b border-[rgba(148,163,184,0.18)] p-1.5 gap-1.5 bg-[#0B1020]/70">
          <button
            type="button"
            onClick={() => setSubTab('animacion')}
            className={`py-1.5 px-2 rounded-[9px] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              subTab === 'animacion'
                ? 'mp-gradient-active'
                : 'text-[#94A3B8] hover:bg-[#7B61FF]/15 hover:text-[#F8FAFC]'
            }`}
          >
            <Film className="w-3.5 h-3.5" />
            <span>Montaje</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setSubTab('foto');
              setIsPlaying(false);
            }}
            className={`py-1.5 px-2 rounded-[9px] text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
              subTab === 'foto'
                ? 'mp-gradient-active'
                : 'text-[#94A3B8] hover:bg-[#7B61FF]/15 hover:text-[#F8FAFC]'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>Fotorrealista</span>
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3 space-y-3 text-[11px]">
          {exportNotice && (
            <div
              className={`rounded border px-2.5 py-2 text-[10px] leading-relaxed ${
                exportNotice.kind === 'ok'
                  ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-200'
                  : exportNotice.kind === 'warn'
                    ? 'bg-amber-950/50 border-amber-700/60 text-amber-200'
                    : 'bg-rose-950/50 border-rose-700/60 text-rose-200'
              }`}
            >
              {exportNotice.text}
            </div>
          )}

          {/* SUB-TAB 1: ANIMACIÓN TÉCNICA DE MONTAJE */}
          {subTab === 'animacion' && plan && (
            <>
              <div className="rounded-lg border border-[rgba(148,163,184,0.18)] bg-[#182240]/82 p-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[#38BDF8]">
                    Etapa {currentStage?.index ?? 1} de {plan.stages.length}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-semibold ${
                      currentStage?.confidence === 'aproximado'
                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                        : 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                    }`}
                  >
                    {currentStage?.confidence === 'aproximado'
                      ? 'Secuencia aproximada'
                      : 'Geometría exacta'}
                  </span>
                </div>
                <p className="text-[12px] font-semibold text-[#F8FAFC]">
                  {currentStage?.title}
                </p>
                <p className="text-[10px] text-[#94a3b8] leading-relaxed">
                  {currentStage?.description}
                </p>
                <p className="text-[9px] text-[#94A3B8] italic">
                  {currentStage?.confidenceNote}
                </p>
                {frameState && (
                  <p className="text-[9px] font-mono text-[#94A3B8] pt-0.5">
                    Piezas visibles: {plan.nodes.length} · Sistema: {plan.assemblySystem}
                  </p>
                )}
              </div>

              {/* Dependency Graph & Omitted Stages */}
              <div className="rounded-lg border border-[rgba(148,163,184,0.18)] bg-[#182240]/82 p-2.5 space-y-1.5">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-[#cbd5e1]">
                  Orden real de dependencias (sin colisión)
                </h3>
                <div className="flex flex-wrap items-center gap-1 text-[9px]">
                  {plan.topologicalOrder.map((nid, idx) => (
                    <React.Fragment key={nid}>
                      <span className="px-1.5 py-0.5 rounded bg-[#0B1020]/90 border border-[rgba(148,163,184,0.2)] text-[#cbd5e1] font-mono">
                        {nid}
                      </span>
                      {idx < plan.topologicalOrder.length - 1 && (
                        <span className="text-[#475569]">→</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
                {plan.omittedStages.length > 0 && (
                  <div className="pt-1 border-t border-[rgba(148,163,184,0.15)] space-y-0.5">
                    {plan.omittedStages.map((om) => (
                      <p key={om.nominalStageNumber} className="text-[9px] text-[#94A3B8]">
                        Etapa nominal {om.nominalStageNumber} omitida: {om.reason}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {/* Export Animation Section (collapsible) */}
              <div className="rounded-lg border border-[rgba(148,163,184,0.18)] bg-[#182240]/82 overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExportOpen((v) => !v)}
                  className="w-full px-2.5 py-2 flex items-center justify-between text-[11px] font-semibold text-[#F8FAFC] hover:bg-[#1E2A4D] cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Exportar animación
                  </span>
                  {exportOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[#94A3B8]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#94A3B8]" />
                  )}
                </button>

                {exportOpen && (
                  <div className="p-2.5 pt-1 border-t border-[rgba(148,163,184,0.15)] space-y-2">
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'mp4', label: 'MP4 Video' },
                          { id: 'gif', label: 'GIF' },
                          { id: 'png-seq', label: 'PNG ZIP' },
                        ] as Array<{ id: AnimationExportFormat; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAnimExport((a) => ({ ...a, format: opt.id }))}
                          className={`py-1 rounded text-[10px] font-medium border cursor-pointer ${
                            animExport.format === opt.id
                              ? 'mp-gradient-active border-white/25 text-white'
                              : 'bg-[#0B1020]/90 border-[rgba(148,163,184,0.2)] text-[#cbd5e1]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-0.5">
                        <span className="text-[9px] text-[#94a3b8]">Resolución</span>
                        <select
                          value={`${animExport.width}x${animExport.height}`}
                          onChange={(e) => {
                            const [w, h] = e.target.value.split('x').map(Number);
                            setAnimExport((a) => ({ ...a, width: w, height: h }));
                          }}
                          className="w-full h-7 px-1.5 rounded bg-[#0B1020]/90 border border-[rgba(148,163,184,0.2)] text-[10px] text-[#F8FAFC]"
                        >
                          {STUDIO_RESOLUTION_PRESETS.slice(0, 3).map((r) => (
                            <option key={r.label} value={`${r.width}x${r.height}`}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[9px] text-[#94a3b8]">Ángulo</span>
                        <select
                          value={animExport.cameraPreset}
                          onChange={(e) =>
                            setAnimExport((a) => ({
                              ...a,
                              cameraPreset: e.target.value as StudioCameraPreset | 'current',
                            }))
                          }
                          className="w-full h-7 px-1.5 rounded bg-[#0B1020]/90 border border-[rgba(148,163,184,0.2)] text-[10px] text-[#F8FAFC]"
                        >
                          <option value="current">Cámara actual</option>
                          {CAMERA_PRESETS.map((cp) => (
                            <option key={cp.id} value={cp.id}>
                              {cp.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[9px] text-[#94a3b8]">Duración (s)</span>
                        <input
                          type="number"
                          min={4}
                          max={30}
                          value={animExport.durationSec}
                          onChange={(e) =>
                            setAnimExport((a) => ({
                              ...a,
                              durationSec: Math.max(4, Math.min(30, Number(e.target.value) || 10)),
                            }))
                          }
                          className="w-full h-7 px-2 rounded bg-[#0B1020]/90 border border-[rgba(148,163,184,0.2)] text-[10px] text-[#F8FAFC]"
                        />
                      </label>
                      <label className="space-y-0.5">
                        <span className="text-[9px] text-[#94a3b8]">FPS</span>
                        <input
                          type="number"
                          min={8}
                          max={30}
                          value={animExport.fps}
                          onChange={(e) =>
                            setAnimExport((a) => ({
                              ...a,
                              fps: Math.max(8, Math.min(30, Number(e.target.value) || 24)),
                            }))
                          }
                          className="w-full h-7 px-2 rounded bg-[#0B1020]/90 border border-[rgba(148,163,184,0.2)] text-[10px] text-[#F8FAFC]"
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#cbd5e1]">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={animExport.includeLabels}
                          onChange={(e) =>
                            setAnimExport((a) => ({ ...a, includeLabels: e.target.checked }))
                          }
                          className="accent-[#38BDF8]"
                        />
                        Etiquetas 3D
                      </label>
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={animExport.includeCaptions}
                          onChange={(e) =>
                            setAnimExport((a) => ({ ...a, includeCaptions: e.target.checked }))
                          }
                          className="accent-[#38BDF8]"
                        />
                        Pie de etapa
                      </label>
                    </div>

                    {isExporting && (
                      <div className="space-y-1">
                        <div className="h-1.5 rounded bg-[#0B1020]/90 overflow-hidden">
                          <div
                            className="h-full mp-gradient-bar transition-all"
                            style={{ width: `${Math.round(exportProgress * 100)}%` }}
                          />
                        </div>
                        <p className="text-[9px] text-[#7DD3FC]">{exportStatus}</p>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isExporting || !generated}
                      onClick={() => void handleExportAnimation()}
                      className="w-full h-9 rounded-[10px] mp-gradient-btn disabled:opacity-45 text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {isExporting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      <span>
                        Exportar{' '}
                        {animExport.format === 'mp4'
                          ? 'MP4'
                          : animExport.format === 'gif'
                            ? 'GIF'
                            : 'Secuencia PNG'}
                      </span>
                    </button>
                    {animExport.format === 'mp4' && (
                      <p className="text-[9px] text-[#94A3B8] leading-snug">
                        Usa H.264 WebCodecs nativo; si tu navegador no lo habilita, exporta WebM real automáticamente.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* SUB-TAB 2: VISUALIZACIÓN FOTORREALISTA */}
          {subTab === 'foto' && (
            <>
              <button
                type="button"
                disabled={!generated}
                onClick={handleGeneratePhotorealistic}
                className="w-full h-10 rounded-[12px] mp-gradient-btn disabled:opacity-40 text-[11px] font-bold tracking-[0.06em] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>GENERAR VISUALIZACIÓN FOTORREALISTA</span>
              </button>

              <p className="text-[9px] text-[#94A3B8] leading-snug -mt-1">
                Renderizado 3D PBR directo sobre los sólidos exactos de fabricación (no utiliza IA generativa ni altera la tipografía).
              </p>

              {/* Scenarios */}
              <div className="rounded-lg border border-[rgba(148,163,184,0.18)] bg-[#182240]/82 p-2.5 space-y-2">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-[#cbd5e1]">
                  Escenario de presentación
                </h3>
                <div className="grid grid-cols-2 gap-1.5">
                  {SCENARIO_OPTIONS.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, scenario: sc.id }))}
                      className={`p-1.5 rounded border text-left cursor-pointer ${
                        settings.scenario === sc.id
                          ? 'bg-[#7B61FF]/20 border-[#38BDF8] text-[#F8FAFC]'
                          : 'bg-[#0B1020]/90 border-[rgba(148,163,184,0.2)] text-[#94a3b8] hover:text-[#F8FAFC]'
                      }`}
                    >
                      <div className="text-[10px] font-semibold">{sc.label}</div>
                      <div className="text-[8.5px] opacity-75">{sc.desc}</div>
                    </button>
                  ))}
                </div>

                {settings.scenario === 'studio-neutral' && (
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[10px] text-[#94a3b8]">Fondo estudio:</span>
                    <div className="flex gap-1">
                      {(['white', 'gray', 'black'] as StudioBgTone[]).map((tone) => (
                        <button
                          key={tone}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, bgTone: tone }))}
                          className={`px-2 py-0.5 rounded text-[9px] border cursor-pointer capitalize ${
                            settings.bgTone === tone
                              ? 'border-[#38BDF8] bg-[#2563eb]/25 text-white'
                              : 'border-[rgba(148,163,184,0.2)] bg-[#0B1020]/90 text-[#94a3b8]'
                          }`}
                        >
                          {tone === 'white' ? 'Blanco' : tone === 'gray' ? 'Gris' : 'Negro'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {settings.scenario === 'wall' && (
                  <label className="flex items-center justify-between pt-1">
                    <span className="text-[10px] text-[#94a3b8]">Color de pared:</span>
                    <input
                      type="color"
                      value={settings.wallColor}
                      onChange={(e) => setSettings((s) => ({ ...s, wallColor: e.target.value }))}
                      className="w-8 h-5 rounded cursor-pointer border border-[rgba(148,163,184,0.24)] bg-transparent"
                    />
                  </label>
                )}
              </div>

              {/* Materials: Body, Base & Acrylic */}
              <div className="rounded-lg border border-[rgba(148,163,184,0.18)] bg-[#182240]/82 p-2.5 space-y-2">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-[#cbd5e1]">
                  Materiales PBR ({params.printMaterial})
                </h3>

                <div className="flex items-center justify-between">
                  <span className="text-[10px] text-[#cbd5e1]">Color cuerpo</span>
                  <input
                    type="color"
                    value={settings.bodyColor}
                    onChange={(e) => setSettings((s) => ({ ...s, bodyColor: e.target.value }))}
                    className="w-8 h-5 rounded cursor-pointer border border-[rgba(148,163,184,0.24)] bg-transparent"
                  />
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {FINISH_OPTIONS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, bodyFinish: f.id }))}
                      className={`py-1 rounded text-[9.5px] border cursor-pointer ${
                        settings.bodyFinish === f.id
                          ? 'mp-gradient-active border-white/25 text-white'
                          : 'bg-[#0B1020]/90 border-[rgba(148,163,184,0.2)] text-[#cbd5e1]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                {/* Acrylic Style */}
                <div className="pt-1.5 border-t border-[rgba(148,163,184,0.15)] space-y-1.5">
                  <span className="text-[10px] font-semibold text-[#cbd5e1]">Acrílico frontal</span>
                  <div className="grid grid-cols-2 gap-1">
                    {ACRYLIC_OPTIONS.map((ac) => (
                      <button
                        key={ac.id}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, acrylicStyle: ac.id }))}
                        className={`py-1 rounded text-[9.5px] border cursor-pointer ${
                          settings.acrylicStyle === ac.id
                            ? 'mp-gradient-active border-white/25 text-white'
                            : 'bg-[#0B1020]/90 border-[rgba(148,163,184,0.2)] text-[#cbd5e1]'
                        }`}
                      >
                        {ac.label}
                      </button>
                    ))}
                  </div>
                  {(settings.acrylicStyle === 'color' || settings.acrylicStyle === 'translucent') && (
                    <label className="flex items-center justify-between">
                      <span className="text-[10px] text-[#94a3b8]">Tinte acrílico</span>
                      <input
                        type="color"
                        value={settings.acrylicColor}
                        onChange={(e) => setSettings((s) => ({ ...s, acrylicColor: e.target.value }))}
                        className="w-8 h-5 rounded cursor-pointer border border-[rgba(148,163,184,0.24)] bg-transparent"
                      />
                    </label>
                  )}
                  <label className="block space-y-0.5">
                    <div className="flex justify-between text-[9.5px] text-[#94a3b8]">
                      <span>Difusión lumínica</span>
                      <span className="font-mono">{Math.round(settings.acrylicDiffusion * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.05}
                      value={settings.acrylicDiffusion}
                      onChange={(e) =>
                        setSettings((s) => ({ ...s, acrylicDiffusion: Number(e.target.value) }))
                      }
                      className="w-full accent-[#38BDF8]"
                    />
                  </label>
                </div>

                {/* Collapsible advanced material options */}
                <button
                  type="button"
                  onClick={() => setAdvancedMatOpen((v) => !v)}
                  className="w-full pt-1.5 border-t border-[rgba(148,163,184,0.15)] flex items-center justify-between text-[9.5px] text-[#94a3b8] hover:text-[#F8FAFC] cursor-pointer"
                >
                  <span>Base posterior y micro-capas FDM</span>
                  {advancedMatOpen ? (
                    <ChevronDown className="w-3 h-3" />
                  ) : (
                    <ChevronRight className="w-3 h-3" />
                  )}
                </button>
                {advancedMatOpen && (
                  <div className="space-y-1.5 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] text-[#cbd5e1]">Color base</span>
                      <input
                        type="color"
                        value={settings.baseColor}
                        onChange={(e) => setSettings((s) => ({ ...s, baseColor: e.target.value }))}
                        className="w-8 h-5 rounded cursor-pointer border border-[rgba(148,163,184,0.24)] bg-transparent"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {FINISH_OPTIONS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, baseFinish: f.id }))}
                          className={`py-0.5 rounded text-[9px] border cursor-pointer ${
                            settings.baseFinish === f.id
                              ? 'mp-gradient-active border-white/25 text-white'
                              : 'bg-[#0B1020]/90 border-[rgba(148,163,184,0.2)] text-[#cbd5e1]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <label className="flex items-center gap-1.5 text-[10px] text-[#cbd5e1] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.showLayerLines}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, showLayerLines: e.target.checked }))
                        }
                        className="accent-[#38BDF8]"
                      />
                      Simular líneas de capa FDM ({params.layerHeightMm.toFixed(2)} mm)
                    </label>
                  </div>
                )}
              </div>

              {/* LED Lighting */}
              <div className="rounded-lg border border-[rgba(148,163,184,0.18)] bg-[#182240]/82 p-2.5 space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-[10px] font-bold uppercase tracking-wider text-[#cbd5e1] flex items-center gap-1.5">
                    <Lightbulb className="w-3.5 h-3.5 text-amber-300" />
                    Iluminación LED
                  </h3>
                  {hasLeds && (
                    <button
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, ledsEnabled: !s.ledsEnabled }))}
                      className={`px-2 py-0.5 rounded text-[9px] font-semibold cursor-pointer ${
                        settings.ledsEnabled
                          ? 'bg-amber-500/25 border border-amber-400/50 text-amber-200'
                          : 'bg-[#0B1020]/90 border border-[rgba(148,163,184,0.2)] text-[#94A3B8]'
                      }`}
                    >
                      {settings.ledsEnabled ? 'Encendida' : 'Apagada'}
                    </button>
                  )}
                </div>

                {!hasLeds ? (
                  <p className="text-[9.5px] text-[#94a3b8] leading-snug">
                    Esta letra tiene 0 módulos LED reales; no se simula iluminación artificial.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-1">
                      {LED_PRESETS.map((lp) => (
                        <button
                          key={lp.id}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, ledTempPreset: lp.id }))}
                          className={`px-1.5 py-1 rounded border flex items-center gap-1.5 text-[9.5px] cursor-pointer ${
                            settings.ledTempPreset === lp.id
                              ? 'bg-[#7B61FF]/22 border-[#38BDF8] text-white'
                              : 'bg-[#0B1020]/90 border-[rgba(148,163,184,0.2)] text-[#cbd5e1]'
                          }`}
                        >
                          <span
                            className="w-2.5 h-2.5 rounded-full border border-white/25 shrink-0"
                            style={{ background: lp.swatch }}
                          />
                          <span>{lp.label}</span>
                        </button>
                      ))}
                    </div>
                    {settings.ledTempPreset === 'rgb' && (
                      <label className="flex items-center justify-between">
                        <span className="text-[10px] text-[#94a3b8]">Color RGB LED</span>
                        <input
                          type="color"
                          value={settings.ledCustomColor}
                          onChange={(e) =>
                            setSettings((s) => ({ ...s, ledCustomColor: e.target.value }))
                          }
                          className="w-8 h-5 rounded cursor-pointer border border-[rgba(148,163,184,0.24)] bg-transparent"
                        />
                      </label>
                    )}
                    <label className="block space-y-0.5">
                      <div className="flex justify-between text-[9.5px] text-[#94a3b8]">
                        <span>Intensidad</span>
                        <span className="font-mono">{settings.ledIntensity.toFixed(2)}×</span>
                      </div>
                      <input
                        type="range"
                        min={0.1}
                        max={2}
                        step={0.05}
                        value={settings.ledIntensity}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, ledIntensity: Number(e.target.value) }))
                        }
                        className="w-full accent-amber-400"
                      />
                    </label>
                  </>
                )}
              </div>

              {/* Camera FOV & Saved Views */}
              <div className="rounded-lg border border-[rgba(148,163,184,0.18)] bg-[#182240]/82 p-2.5 space-y-2">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-[#cbd5e1]">
                  Cámara y vistas guardadas
                </h3>
                <label className="block space-y-0.5">
                  <div className="flex justify-between text-[9.5px] text-[#94a3b8]">
                    <span>Ángulo focal (FOV)</span>
                    <span className="font-mono">{settings.fovDeg}°</span>
                  </div>
                  <input
                    type="range"
                    min={24}
                    max={60}
                    step={1}
                    value={settings.fovDeg}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, fovDeg: Number(e.target.value) }))
                    }
                    className="w-full accent-[#38BDF8]"
                  />
                </label>

                <div className="flex gap-1">
                  <input
                    type="text"
                    placeholder="Nombre de vista..."
                    value={viewNameInput}
                    onChange={(e) => setViewNameInput(e.target.value)}
                    className="flex-1 h-7 px-2 rounded bg-[#0B1020]/90 border border-[rgba(148,163,184,0.2)] text-[10px] text-[#F8FAFC] outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleSaveCurrentView}
                    title="Guardar vista actual"
                    className="h-7 px-2 rounded mp-gradient-btn text-white text-[10px] flex items-center gap-1 cursor-pointer"
                  >
                    <Bookmark className="w-3 h-3" />
                  </button>
                </div>

                {savedViews.length > 0 && (
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {savedViews.map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between gap-1 px-2 py-1 rounded bg-[#0B1020]/90 border border-[rgba(148,163,184,0.15)]"
                      >
                        <button
                          type="button"
                          onClick={() => handleLoadView(v)}
                          className="text-[10px] text-[#cbd5e1] hover:text-white truncate text-left flex-1 cursor-pointer"
                        >
                          {v.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteView(v.id)}
                          className="text-[#94A3B8] hover:text-rose-400 cursor-pointer"
                          title="Eliminar vista"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Still Image & Multi-Angle Export */}
              <div className="rounded-lg border border-[rgba(148,163,184,0.18)] bg-[#182240]/82 p-2.5 space-y-2">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-[#cbd5e1] flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#38BDF8]" />
                  Exportar imágenes
                </h3>

                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={`${stillExport.width}x${stillExport.height}`}
                    onChange={(e) => {
                      const [w, h] = e.target.value.split('x').map(Number);
                      setStillExport((st) => ({ ...st, width: w, height: h }));
                    }}
                    className="h-7 px-1.5 rounded bg-[#0B1020]/90 border border-[rgba(148,163,184,0.2)] text-[10px] text-[#F8FAFC]"
                  >
                    {STUDIO_RESOLUTION_PRESETS.map((r) => (
                      <option key={r.label} value={`${r.width}x${r.height}`}>
                        {r.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={stillExport.format}
                    onChange={(e) =>
                      setStillExport((st) => ({
                        ...st,
                        format: e.target.value as 'png' | 'jpeg',
                      }))
                    }
                    className="h-7 px-1.5 rounded bg-[#0B1020]/90 border border-[rgba(148,163,184,0.2)] text-[10px] text-[#F8FAFC]"
                  >
                    <option value="png">PNG sin pérdida</option>
                    <option value="jpeg">JPG alta calidad</option>
                  </select>
                </div>

                <label className="flex items-center gap-1.5 text-[10px] text-[#cbd5e1] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stillExport.includeCaption}
                    onChange={(e) =>
                      setStillExport((st) => ({ ...st, includeCaption: e.target.checked }))
                    }
                    className="accent-[#38BDF8]"
                  />
                  Incluir ficha técnica al pie
                </label>

                <button
                  type="button"
                  disabled={isExporting || !generated}
                  onClick={() => void handleExportStill()}
                  className="w-full h-8 rounded mp-gradient-btn disabled:opacity-45 text-white text-[11px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isExporting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Descargar imagen</span>
                </button>

                <button
                  type="button"
                  disabled={isExporting || !generated}
                  onClick={() => void handleExportMultiAngle()}
                  className="w-full h-7 rounded bg-[#182240]/90 hover:bg-[#1E2A4D] border border-[rgba(148,163,184,0.22)] disabled:opacity-45 text-[#cbd5e1] text-[10px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Layers className="w-3 h-3" />
                  <span>Exportar serie multiángulo (ZIP)</span>
                </button>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};
