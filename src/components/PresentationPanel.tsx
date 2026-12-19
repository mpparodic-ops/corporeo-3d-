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
import { useLicense } from '../license/LicenseContext';
import { CreditBadge } from './license/CreditBadge';

interface PresentationPanelProps {
  generated: GeneratedLetterResult | null;
  params: CorporeoParams;
  /** Dedicated workspace mode: hides redundant sub-tab switcher when supplied by HeaderBar */
  mode?: 'assembly' | 'presentation';
}

const CAMERA_PRESETS: Array<{ id: StudioCameraPreset; label: string }> = [
  { id: 'three-quarter', label: '3/4' },
  { id: 'front', label: 'Frontal' },
  { id: 'side', label: 'Lateral' },
  { id: 'top', label: 'Superior' },
  { id: 'isometric', label: 'Iso' },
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

const SELECT_CLS =
  'w-full h-8 px-2 rounded-[7px] bg-white border border-[rgba(15,23,42,0.14)] text-[11.5px] text-[#0F172A] outline-none focus:border-[#0B5CAD]';

const CARD_CLS =
  'rounded-[10px] border border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] p-3 space-y-2';

export const PresentationPanel: React.FC<PresentationPanelProps> = ({
  generated,
  params,
  mode,
}) => {
  const { executeLicensed } = useLicense();
  const viewportRef = useRef<StudioViewportHandle | null>(null);

  const [subTab, setSubTab] = useState<StudioSubTab>(
    mode === 'presentation' ? 'foto' : 'animacion'
  );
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

  // Sync dedicated workspace mode
  useEffect(() => {
    if (mode === 'assembly') {
      setSubTab('animacion');
    } else if (mode === 'presentation') {
      setSubTab('foto');
      setIsPlaying(false);
      setExploded(false);
    }
  }, [mode]);

  const plan = useMemo(
    () => (generated ? buildAssemblySequencePlan(generated, params) : null),
    [generated, params]
  );

  useEffect(() => {
    setIsPlaying(false);
    setProgress(0);
    setExportNotice(null);
  }, [generated?.letterId]);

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
    await executeLicensed('export_assembly_anim', async () => {
      setIsPlaying(false);
      setIsExporting(true);
      setExportProgress(0);
      setExportStatus('Preparando exportación...');
      setExportNotice(null);
      try {
        const res = await viewportRef.current!.exportAnimation(animExport, (frac, st) => {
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
        return true;
      } catch (err) {
        setExportNotice({
          kind: 'err',
          text: err instanceof Error ? err.message : String(err),
        });
        return false;
      } finally {
        setIsExporting(false);
        setExportStatus(null);
      }
    });
  };

  const handleExportStill = async () => {
    if (!viewportRef.current || !generated) return;
    await executeLicensed('export_studio_render', async () => {
      setIsExporting(true);
      setExportStatus(`Renderizando ${stillExport.width}×${stillExport.height}...`);
      setExportNotice(null);
      try {
        const res = await viewportRef.current!.exportStill(stillExport);
        downloadBlob(res.bytes, res.fileName, res.mimeType);
        setExportNotice({
          kind: 'ok',
          text: `Imagen ${res.fileName} generada (${stillExport.width}×${stillExport.height}).`,
        });
        return true;
      } catch (err) {
        setExportNotice({
          kind: 'err',
          text: err instanceof Error ? err.message : String(err),
        });
        return false;
      } finally {
        setIsExporting(false);
        setExportStatus(null);
      }
    });
  };

  const handleExportMultiAngle = async () => {
    if (!viewportRef.current || !generated) return;
    await executeLicensed('export_studio_render', async () => {
      setIsExporting(true);
      setExportStatus('Renderizando serie multiángulo (4 vistas)...');
      setExportNotice(null);
      try {
        const res = await viewportRef.current!.exportMultiAngle(stillExport);
        downloadBlob(res.bytes, res.fileName, res.mimeType);
        setExportNotice({
          kind: 'ok',
          text: `Serie de 4 vistas empaquetada en ${res.fileName}.`,
        });
        return true;
      } catch (err) {
        setExportNotice({
          kind: 'err',
          text: err instanceof Error ? err.message : String(err),
        });
        return false;
      } finally {
        setIsExporting(false);
        setExportStatus(null);
      }
    });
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
    <div className="flex-1 flex flex-col md:flex-row min-h-0 overflow-hidden bg-[#F4F5F7] text-[#0F172A]">
      {/* Main Studio Stage: dark high-contrast viewport + clean light player bar */}
      <div className="flex-1 flex flex-col min-w-0 relative bg-[#14181F]">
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

        {/* Quick camera presets overlaid top-right */}
        {generated && (
          <div className="absolute top-3 right-3 flex items-center gap-0.5 bg-white/95 backdrop-blur-sm border border-[rgba(15,23,42,0.12)] rounded-[8px] p-0.5 shadow-[0_8px_24px_rgba(0,0,0,0.22)]">
            {CAMERA_PRESETS.map((cp) => (
              <button
                key={cp.id}
                type="button"
                onClick={() => {
                  setSettings((prev) => ({ ...prev, cameraPreset: cp.id }));
                  viewportRef.current?.setCameraPreset(cp.id);
                }}
                className={`px-2 py-1 rounded-[6px] text-[11px] font-medium cursor-pointer transition-colors whitespace-nowrap ${
                  settings.cameraPreset === cp.id
                    ? 'bg-[#0F172A] text-white'
                    : 'text-[#475569] hover:bg-[#F4F5F7] hover:text-[#0F172A]'
                }`}
              >
                {cp.label}
              </button>
            ))}
          </div>
        )}

        {/* Bottom Assembly Sequence Player Bar */}
        {subTab === 'animacion' && generated && plan && (
          <div className="bg-white border-t border-[rgba(15,23,42,0.09)] px-4 py-3 flex flex-col gap-2.5 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleTogglePlay}
                className="h-8 px-3.5 rounded-[8px] st-btn-primary text-[12px] font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                title={isPlaying ? 'Pausar' : 'Reproducir'}
              >
                {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{isPlaying ? 'Pausar' : 'Reproducir'}</span>
              </button>
              <button
                type="button"
                onClick={handleRestart}
                className="h-8 w-8 rounded-[7px] bg-white hover:bg-[#F4F5F7] border border-[rgba(15,23,42,0.12)] text-[#475569] hover:text-[#0F172A] flex items-center justify-center cursor-pointer"
                title="Reiniciar animación"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => jumpToStage(activeStageIndex - 1)}
                className="h-8 w-8 rounded-[7px] bg-white hover:bg-[#F4F5F7] border border-[rgba(15,23,42,0.12)] text-[#475569] hover:text-[#0F172A] flex items-center justify-center cursor-pointer"
                title="Etapa anterior"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => jumpToStage(activeStageIndex + 1)}
                className="h-8 w-8 rounded-[7px] bg-white hover:bg-[#F4F5F7] border border-[rgba(15,23,42,0.12)] text-[#475569] hover:text-[#0F172A] flex items-center justify-center cursor-pointer"
                title="Siguiente etapa"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>

              <div className="flex-1 min-w-[140px] flex items-center gap-2.5 px-1">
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
                  className="w-full accent-[#0B5CAD] cursor-pointer h-1.5"
                  aria-label="Línea de tiempo del montaje"
                />
                <span className="text-[11px] font-mono tabular-nums text-[#475569] w-10 text-right">
                  {Math.round(progress * 100)}%
                </span>
              </div>

              <select
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                aria-label="Velocidad de reproducción"
                className="h-8 px-2 rounded-[7px] bg-white border border-[rgba(15,23,42,0.12)] text-[11.5px] font-mono text-[#0F172A] outline-none cursor-pointer"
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
                className={`h-8 px-2.5 rounded-[7px] border text-[11.5px] font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  exploded
                    ? 'bg-[#FFFBEB] border-[#B45309]/40 text-[#B45309]'
                    : 'bg-white border-[rgba(15,23,42,0.12)] text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{exploded ? 'Explosionado' : 'Ensamblado'}</span>
              </button>

              <button
                type="button"
                onClick={() => setSettings((s) => ({ ...s, showLabels: !s.showLabels }))}
                className={`h-8 px-2.5 rounded-[7px] border text-[11.5px] font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
                  settings.showLabels
                    ? 'bg-[#EFF6FF] border-[#0B5CAD]/35 text-[#0B5CAD]'
                    : 'bg-white border-[rgba(15,23,42,0.12)] text-[#475569] hover:text-[#0F172A]'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                <span>Etiquetas</span>
              </button>
            </div>

            {/* Flat architectural stage selector strip */}
            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
              {plan.stages.map((st, idx) => {
                const isActive = !exploded && idx === activeStageIndex;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => jumpToStage(idx)}
                    className={`px-2.5 py-1.5 rounded-[6px] text-[11px] whitespace-nowrap flex items-center gap-1.5 border cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-[#0F172A] border-[#0F172A] text-white font-medium'
                        : 'bg-[#F8FAFC] border-[rgba(15,23,42,0.09)] text-[#475569] hover:text-[#0F172A] hover:border-[rgba(15,23,42,0.2)]'
                    }`}
                  >
                    <span className="font-mono text-[10px] tabular-nums opacity-75">
                      0{st.index}
                    </span>
                    <span>{st.shortTitle}</span>
                    {st.confidence === 'aproximado' && (
                      <span
                        title={st.confidenceNote}
                        className="w-1.5 h-1.5 rounded-full bg-[#B45309]"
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
      <aside className="w-full md:w-[332px] lg:w-[356px] max-h-[44vh] md:max-h-none shrink-0 bg-white border-t md:border-t-0 md:border-l border-[rgba(15,23,42,0.09)] flex flex-col min-h-0">
        {/* Show clean studio title when dedicated mode is supplied, else show switcher */}
        {mode ? (
          <div className="px-4 py-3 border-b border-[rgba(15,23,42,0.08)] flex items-center gap-2 shrink-0">
            {mode === 'assembly' ? (
              <>
                <Film className="w-4 h-4 text-[#0B5CAD]" />
                <div>
                  <h1 className="text-[13.5px] font-semibold text-[#0F172A] leading-tight">
                    Secuencia de montaje
                  </h1>
                  <p className="text-[11px] text-[#64748B]">
                    Vista explosionada, dependencias y video
                  </p>
                </div>
              </>
            ) : (
              <>
                <Camera className="w-4 h-4 text-[#0B5CAD]" />
                <div>
                  <h1 className="text-[13.5px] font-semibold text-[#0F172A] leading-tight">
                    Estudio de presentación
                  </h1>
                  <p className="text-[11px] text-[#64748B]">
                    Materiales PBR, iluminación y render HD/4K
                  </p>
                </div>
              </>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 border-b border-[rgba(15,23,42,0.09)] p-1.5 gap-1 bg-[#F8FAFC] shrink-0">
            <button
              type="button"
              onClick={() => setSubTab('animacion')}
              className={`py-1.5 px-2 rounded-[7px] text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                subTab === 'animacion'
                  ? 'bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.1)]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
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
              className={`py-1.5 px-2 rounded-[7px] text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                subTab === 'foto'
                  ? 'bg-white text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.1)]'
                  : 'text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>Fotorrealista</span>
            </button>
          </div>
        )}

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-3.5 space-y-3 text-[12px]">
          {exportNotice && (
            <div
              className={`rounded-[8px] border px-3 py-2 text-[11px] leading-relaxed ${
                exportNotice.kind === 'ok'
                  ? 'bg-[#F0FDFA] border-[#0F766E]/30 text-[#0F766E]'
                  : exportNotice.kind === 'warn'
                    ? 'bg-[#FFFBEB] border-[#B45309]/30 text-[#92400E]'
                    : 'bg-[#FFF1F2] border-[#BE123C]/30 text-[#BE123C]'
              }`}
            >
              {exportNotice.text}
            </div>
          )}

          {/* MONTAJE */}
          {subTab === 'animacion' && plan && (
            <>
              <div className={CARD_CLS}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold font-mono tabular-nums text-[#0B5CAD]">
                    Etapa {currentStage?.index ?? 1} de {plan.stages.length}
                  </span>
                  <span
                    className={`text-[10.5px] font-medium ${
                      currentStage?.confidence === 'aproximado'
                        ? 'text-[#B45309]'
                        : 'text-[#0F766E]'
                    }`}
                  >
                    {currentStage?.confidence === 'aproximado'
                      ? 'Secuencia aproximada'
                      : 'Geometría exacta'}
                  </span>
                </div>
                <p className="text-[13px] font-semibold text-[#0F172A]">{currentStage?.title}</p>
                <p className="text-[11.5px] text-[#475569] leading-relaxed">
                  {currentStage?.description}
                </p>
                <p className="text-[10.5px] text-[#64748B] italic">{currentStage?.confidenceNote}</p>
                {frameState && (
                  <p className="text-[10.5px] font-mono tabular-nums text-[#64748B] pt-1 border-t border-[rgba(15,23,42,0.07)]">
                    Piezas: {plan.nodes.length} · Sistema: {plan.assemblySystem}
                  </p>
                )}
              </div>

              <div className={CARD_CLS}>
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Orden de dependencias
                </h3>
                <div className="flex flex-wrap items-center gap-1 text-[10.5px]">
                  {plan.topologicalOrder.map((nid, idx) => (
                    <React.Fragment key={nid}>
                      <span className="px-1.5 py-0.5 rounded-[5px] bg-white border border-[rgba(15,23,42,0.1)] text-[#334155] font-mono">
                        {nid}
                      </span>
                      {idx < plan.topologicalOrder.length - 1 && (
                        <span className="text-[#94A3B8]">→</span>
                      )}
                    </React.Fragment>
                  ))}
                </div>
                {plan.omittedStages.length > 0 && (
                  <div className="pt-1.5 border-t border-[rgba(15,23,42,0.07)] space-y-0.5">
                    {plan.omittedStages.map((om) => (
                      <p key={om.nominalStageNumber} className="text-[10.5px] text-[#64748B]">
                        Etapa nominal {om.nominalStageNumber} omitida: {om.reason}
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {/* Export Animation Section */}
              <div className="rounded-[10px] border border-[rgba(15,23,42,0.09)] bg-white overflow-hidden">
                <button
                  type="button"
                  onClick={() => setExportOpen((v) => !v)}
                  className="w-full px-3 py-2.5 flex items-center justify-between text-[12px] font-semibold text-[#0F172A] hover:bg-[#F8FAFC] cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <Download className="w-3.5 h-3.5 text-[#0B5CAD]" />
                    Exportar animación
                  </span>
                  {exportOpen ? (
                    <ChevronDown className="w-3.5 h-3.5 text-[#64748B]" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5 text-[#64748B]" />
                  )}
                </button>

                {exportOpen && (
                  <div className="p-3 pt-2 border-t border-[rgba(15,23,42,0.08)] space-y-2.5">
                    <div className="grid grid-cols-3 gap-1">
                      {(
                        [
                          { id: 'mp4', label: 'MP4' },
                          { id: 'gif', label: 'GIF' },
                          { id: 'png-seq', label: 'PNG ZIP' },
                        ] as Array<{ id: AnimationExportFormat; label: string }>
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAnimExport((a) => ({ ...a, format: opt.id }))}
                          className={`py-1.5 rounded-[7px] text-[11px] font-medium border cursor-pointer ${
                            animExport.format === opt.id
                              ? 'bg-[#0F172A] border-[#0F172A] text-white'
                              : 'bg-white border-[rgba(15,23,42,0.12)] text-[#475569] hover:text-[#0F172A]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <label className="space-y-1">
                        <span className="text-[10.5px] text-[#64748B]">Resolución</span>
                        <select
                          value={`${animExport.width}x${animExport.height}`}
                          onChange={(e) => {
                            const [w, h] = e.target.value.split('x').map(Number);
                            setAnimExport((a) => ({ ...a, width: w, height: h }));
                          }}
                          className={SELECT_CLS}
                        >
                          {STUDIO_RESOLUTION_PRESETS.slice(0, 3).map((r) => (
                            <option key={r.label} value={`${r.width}x${r.height}`}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10.5px] text-[#64748B]">Ángulo</span>
                        <select
                          value={animExport.cameraPreset}
                          onChange={(e) =>
                            setAnimExport((a) => ({
                              ...a,
                              cameraPreset: e.target.value as StudioCameraPreset | 'current',
                            }))
                          }
                          className={SELECT_CLS}
                        >
                          <option value="current">Cámara actual</option>
                          {CAMERA_PRESETS.map((cp) => (
                            <option key={cp.id} value={cp.id}>
                              {cp.label}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10.5px] text-[#64748B]">Duración (s)</span>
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
                          className={`${SELECT_CLS} font-mono tabular-nums`}
                        />
                      </label>
                      <label className="space-y-1">
                        <span className="text-[10.5px] text-[#64748B]">FPS</span>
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
                          className={`${SELECT_CLS} font-mono tabular-nums`}
                        />
                      </label>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-[#334155]">
                      <label className="flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={animExport.includeLabels}
                          onChange={(e) =>
                            setAnimExport((a) => ({ ...a, includeLabels: e.target.checked }))
                          }
                          className="accent-[#0B5CAD]"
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
                          className="accent-[#0B5CAD]"
                        />
                        Pie de etapa
                      </label>
                    </div>

                    {isExporting && (
                      <div className="space-y-1">
                        <div className="h-1.5 rounded bg-[#E2E8F0] overflow-hidden">
                          <div
                            className="h-full bg-[#0B5CAD] transition-all"
                            style={{ width: `${Math.round(exportProgress * 100)}%` }}
                          />
                        </div>
                        <p className="text-[10.5px] text-[#0B5CAD]">{exportStatus}</p>
                      </div>
                    )}

                    <button
                      type="button"
                      disabled={isExporting || !generated}
                      onClick={() => void handleExportAnimation()}
                      className="w-full h-9 rounded-[8px] st-btn-accent disabled:opacity-45 text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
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
                            : 'secuencia PNG'}
                      </span>
                      <CreditBadge featureId="export_assembly_anim" tone="onSolid" />
                    </button>
                    {animExport.format === 'mp4' && (
                      <p className="text-[10.5px] text-[#64748B] leading-snug">
                        Usa H.264 WebCodecs nativo; si el navegador no lo habilita, exporta WebM
                        real automáticamente.
                      </p>
                    )}
                  </div>
                )}
              </div>
            </>
          )}

          {/* PRESENTACIÓN PBR */}
          {subTab === 'foto' && (
            <>
              <button
                type="button"
                disabled={!generated}
                onClick={handleGeneratePhotorealistic}
                className="w-full h-9 rounded-[8px] st-btn-accent disabled:opacity-40 text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Actualizar visualización PBR</span>
              </button>

              <p className="text-[10.5px] text-[#64748B] leading-snug -mt-1">
                Renderizado 3D directo sobre los sólidos exactos de fabricación (no altera la
                tipografía).
              </p>

              {/* Scenarios */}
              <div className={CARD_CLS}>
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Escenario de presentación
                </h3>
                <div className="grid grid-cols-2 gap-1.5">
                  {SCENARIO_OPTIONS.map((sc) => (
                    <button
                      key={sc.id}
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, scenario: sc.id }))}
                      className={`p-2 rounded-[7px] border text-left cursor-pointer transition-colors ${
                        settings.scenario === sc.id
                          ? 'bg-[#0F172A] border-[#0F172A] text-white'
                          : 'bg-white border-[rgba(15,23,42,0.1)] text-[#334155] hover:border-[rgba(15,23,42,0.25)]'
                      }`}
                    >
                      <div className="text-[11.5px] font-semibold">{sc.label}</div>
                      <div
                        className={`text-[10px] leading-tight mt-0.5 ${
                          settings.scenario === sc.id ? 'text-[#CBD5E1]' : 'text-[#64748B]'
                        }`}
                      >
                        {sc.desc}
                      </div>
                    </button>
                  ))}
                </div>

                {settings.scenario === 'studio-neutral' && (
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-[#475569]">Fondo estudio</span>
                    <div className="flex gap-1">
                      {(['white', 'gray', 'black'] as StudioBgTone[]).map((tone) => (
                        <button
                          key={tone}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, bgTone: tone }))}
                          className={`px-2 py-0.5 rounded-[5px] text-[10.5px] border cursor-pointer ${
                            settings.bgTone === tone
                              ? 'border-[#0B5CAD] bg-[#EFF6FF] text-[#0B5CAD] font-medium'
                              : 'border-[rgba(15,23,42,0.12)] bg-white text-[#475569]'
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
                    <span className="text-[11px] text-[#475569]">Color de pared</span>
                    <input
                      type="color"
                      value={settings.wallColor}
                      onChange={(e) => setSettings((s) => ({ ...s, wallColor: e.target.value }))}
                      className="w-8 h-6 rounded cursor-pointer border border-[rgba(15,23,42,0.18)] bg-transparent"
                    />
                  </label>
                )}
              </div>

              {/* Materials PBR */}
              <div className={CARD_CLS}>
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Materiales PBR ({params.printMaterial})
                </h3>

                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] text-[#334155]">Color cuerpo</span>
                  <input
                    type="color"
                    value={settings.bodyColor}
                    onChange={(e) => setSettings((s) => ({ ...s, bodyColor: e.target.value }))}
                    className="w-8 h-6 rounded cursor-pointer border border-[rgba(15,23,42,0.18)] bg-transparent"
                  />
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {FINISH_OPTIONS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, bodyFinish: f.id }))}
                      className={`py-1 rounded-[6px] text-[11px] border cursor-pointer ${
                        settings.bodyFinish === f.id
                          ? 'bg-[#0F172A] border-[#0F172A] text-white font-medium'
                          : 'bg-white border-[rgba(15,23,42,0.12)] text-[#475569]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>

                <div className="pt-2 border-t border-[rgba(15,23,42,0.08)] space-y-1.5">
                  <span className="text-[11.5px] font-medium text-[#334155]">Acrílico frontal</span>
                  <div className="grid grid-cols-2 gap-1">
                    {ACRYLIC_OPTIONS.map((ac) => (
                      <button
                        key={ac.id}
                        type="button"
                        onClick={() => setSettings((s) => ({ ...s, acrylicStyle: ac.id }))}
                        className={`py-1 rounded-[6px] text-[11px] border cursor-pointer ${
                          settings.acrylicStyle === ac.id
                            ? 'bg-[#0F172A] border-[#0F172A] text-white font-medium'
                            : 'bg-white border-[rgba(15,23,42,0.12)] text-[#475569]'
                        }`}
                      >
                        {ac.label}
                      </button>
                    ))}
                  </div>
                  {(settings.acrylicStyle === 'color' ||
                    settings.acrylicStyle === 'translucent') && (
                    <label className="flex items-center justify-between pt-0.5">
                      <span className="text-[11px] text-[#475569]">Tinte acrílico</span>
                      <input
                        type="color"
                        value={settings.acrylicColor}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, acrylicColor: e.target.value }))
                        }
                        className="w-8 h-6 rounded cursor-pointer border border-[rgba(15,23,42,0.18)] bg-transparent"
                      />
                    </label>
                  )}
                  <label className="block space-y-1 pt-0.5">
                    <div className="flex justify-between text-[11px] text-[#475569]">
                      <span>Difusión lumínica</span>
                      <span className="font-mono tabular-nums">
                        {Math.round(settings.acrylicDiffusion * 100)}%
                      </span>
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
                      className="w-full accent-[#0B5CAD]"
                    />
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => setAdvancedMatOpen((v) => !v)}
                  className="w-full pt-2 border-t border-[rgba(15,23,42,0.08)] flex items-center justify-between text-[11px] text-[#475569] hover:text-[#0F172A] cursor-pointer"
                >
                  <span>Base posterior y micro-capas FDM</span>
                  {advancedMatOpen ? (
                    <ChevronDown className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronRight className="w-3.5 h-3.5" />
                  )}
                </button>
                {advancedMatOpen && (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] text-[#334155]">Color base</span>
                      <input
                        type="color"
                        value={settings.baseColor}
                        onChange={(e) => setSettings((s) => ({ ...s, baseColor: e.target.value }))}
                        className="w-8 h-6 rounded cursor-pointer border border-[rgba(15,23,42,0.18)] bg-transparent"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {FINISH_OPTIONS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, baseFinish: f.id }))}
                          className={`py-1 rounded-[6px] text-[10.5px] border cursor-pointer ${
                            settings.baseFinish === f.id
                              ? 'bg-[#0F172A] border-[#0F172A] text-white font-medium'
                              : 'bg-white border-[rgba(15,23,42,0.12)] text-[#475569]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <label className="flex items-center gap-1.5 text-[11px] text-[#334155] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={settings.showLayerLines}
                        onChange={(e) =>
                          setSettings((s) => ({ ...s, showLayerLines: e.target.checked }))
                        }
                        className="accent-[#0B5CAD]"
                      />
                      Simular líneas de capa FDM ({params.layerHeightMm.toFixed(2)} mm)
                    </label>
                  </div>
                )}
              </div>

              {/* LED Lighting */}
              <div className={CARD_CLS}>
                <div className="flex items-center justify-between">
                  <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
                    <Lightbulb className="w-3.5 h-3.5 text-[#B45309]" />
                    Iluminación LED
                  </h3>
                  {hasLeds && (
                    <button
                      type="button"
                      onClick={() => setSettings((s) => ({ ...s, ledsEnabled: !s.ledsEnabled }))}
                      className={`px-2 py-0.5 rounded-[5px] text-[10.5px] font-medium border cursor-pointer ${
                        settings.ledsEnabled
                          ? 'bg-[#FFFBEB] border-[#B45309]/35 text-[#B45309]'
                          : 'bg-white border-[rgba(15,23,42,0.12)] text-[#64748B]'
                      }`}
                    >
                      {settings.ledsEnabled ? 'Encendida' : 'Apagada'}
                    </button>
                  )}
                </div>

                {!hasLeds ? (
                  <p className="text-[11px] text-[#64748B] leading-snug">
                    Esta letra tiene 0 módulos LED reales; no se simula iluminación artificial.
                  </p>
                ) : (
                  <>
                    <div className="grid grid-cols-2 gap-1.5">
                      {LED_PRESETS.map((lp) => (
                        <button
                          key={lp.id}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, ledTempPreset: lp.id }))}
                          className={`px-2 py-1.5 rounded-[7px] border flex items-center gap-2 text-[11px] cursor-pointer ${
                            settings.ledTempPreset === lp.id
                              ? 'bg-[#EFF6FF] border-[#0B5CAD] text-[#0B5CAD] font-medium'
                              : 'bg-white border-[rgba(15,23,42,0.12)] text-[#334155]'
                          }`}
                        >
                          <span
                            className="w-3 h-3 rounded-full border border-[rgba(15,23,42,0.2)] shrink-0"
                            style={{ background: lp.swatch }}
                          />
                          <span>{lp.label}</span>
                        </button>
                      ))}
                    </div>
                    {settings.ledTempPreset === 'rgb' && (
                      <label className="flex items-center justify-between">
                        <span className="text-[11px] text-[#475569]">Color RGB LED</span>
                        <input
                          type="color"
                          value={settings.ledCustomColor}
                          onChange={(e) =>
                            setSettings((s) => ({ ...s, ledCustomColor: e.target.value }))
                          }
                          className="w-8 h-6 rounded cursor-pointer border border-[rgba(15,23,42,0.18)] bg-transparent"
                        />
                      </label>
                    )}
                    <label className="block space-y-1">
                      <div className="flex justify-between text-[11px] text-[#475569]">
                        <span>Intensidad</span>
                        <span className="font-mono tabular-nums">
                          {settings.ledIntensity.toFixed(2)}×
                        </span>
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
                        className="w-full accent-[#B45309]"
                      />
                    </label>
                  </>
                )}
              </div>

              {/* Camera FOV & Saved Views */}
              <div className={CARD_CLS}>
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Cámara y vistas guardadas
                </h3>
                <label className="block space-y-1">
                  <div className="flex justify-between text-[11px] text-[#475569]">
                    <span>Ángulo focal (FOV)</span>
                    <span className="font-mono tabular-nums">{settings.fovDeg}°</span>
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
                    className="w-full accent-[#0B5CAD]"
                  />
                </label>

                <div className="flex gap-1.5">
                  <input
                    type="text"
                    placeholder="Nombre de vista..."
                    value={viewNameInput}
                    onChange={(e) => setViewNameInput(e.target.value)}
                    className={SELECT_CLS}
                  />
                  <button
                    type="button"
                    onClick={handleSaveCurrentView}
                    title="Guardar vista actual"
                    className="h-8 px-2.5 rounded-[7px] st-btn-primary text-white flex items-center justify-center cursor-pointer shrink-0"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                  </button>
                </div>

                {savedViews.length > 0 && (
                  <div className="space-y-1 max-h-28 overflow-y-auto">
                    {savedViews.map((v) => (
                      <div
                        key={v.id}
                        className="flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-[6px] bg-white border border-[rgba(15,23,42,0.1)]"
                      >
                        <button
                          type="button"
                          onClick={() => handleLoadView(v)}
                          className="text-[11px] text-[#334155] hover:text-[#0F172A] truncate text-left flex-1 cursor-pointer"
                        >
                          {v.name}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteView(v.id)}
                          className="text-[#94A3B8] hover:text-[#BE123C] cursor-pointer"
                          title="Eliminar vista"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Still Image & Multi-Angle Export */}
              <div className={CARD_CLS}>
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-[#0B5CAD]" />
                  Exportar imágenes
                </h3>

                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={`${stillExport.width}x${stillExport.height}`}
                    onChange={(e) => {
                      const [w, h] = e.target.value.split('x').map(Number);
                      setStillExport((st) => ({ ...st, width: w, height: h }));
                    }}
                    className={SELECT_CLS}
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
                    className={SELECT_CLS}
                  >
                    <option value="png">PNG sin pérdida</option>
                    <option value="jpeg">JPG alta calidad</option>
                  </select>
                </div>

                <label className="flex items-center gap-1.5 text-[11px] text-[#334155] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={stillExport.includeCaption}
                    onChange={(e) =>
                      setStillExport((st) => ({ ...st, includeCaption: e.target.checked }))
                    }
                    className="accent-[#0B5CAD]"
                  />
                  Incluir ficha técnica al pie
                </label>

                <button
                  type="button"
                  disabled={isExporting || !generated}
                  onClick={() => void handleExportStill()}
                  className="w-full h-9 rounded-[8px] st-btn-primary disabled:opacity-45 text-[12px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {isExporting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Download className="w-3.5 h-3.5" />
                  )}
                  <span>Descargar imagen</span>
                  <CreditBadge featureId="export_studio_render" tone="onSolid" />
                </button>

                <button
                  type="button"
                  disabled={isExporting || !generated}
                  onClick={() => void handleExportMultiAngle()}
                  className="w-full h-8 rounded-[8px] st-btn-secondary disabled:opacity-45 text-[11.5px] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>Exportar serie multiángulo (ZIP)</span>
                  <CreditBadge featureId="export_studio_render" />
                </button>
              </div>
            </>
          )}
        </div>
      </aside>
    </div>
  );
};
