import React, { useRef } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  CheckCircle2,
  FlaskConical,
  Layers,
  Lightbulb,
  Printer,
  RotateCcw,
  ShieldPlus,
  Sparkles,
  Upload,
  Wrench,
} from 'lucide-react';
import { buildWorkflowSuggestions, type WorkflowSuggestion } from '../cad/workflowAdvisor';
import { PRINTER_HARDWARE_SPECS } from '../cad/materialProfiles';
import { SAMPLE_DXFS } from '../samples/sampleDxfs';
import type {
  AssemblySystem,
  CorporeoParams,
  DxfParseResult,
  GeneratedLetterResult,
} from '../types/corporeo';
import type { WorkspaceMode } from '../types/studio';
import { MetaPixelLogo } from './ui/MetaPixelLogo';

interface BentoDashboardProps {
  dxfResult: DxfParseResult | null;
  generated: GeneratedLetterResult | null;
  params: CorporeoParams;
  isGenerating: boolean;
  showContextualHints: boolean;
  canUndoSuggestion: boolean;
  lastAppliedLabel: string | null;
  onImportDxfFile: (file: File) => void;
  onLoadSample: (sampleId: string) => void;
  onSelectAssemblySystem: (sys: AssemblySystem) => void;
  onSwitchMode: (mode: WorkspaceMode) => void;
  onOpenCalibration: () => void;
  onApplySuggestion: (suggestion: WorkflowSuggestion) => void;
  onUndoSuggestion: () => void;
}

const SYSTEMS: Array<{
  id: AssemblySystem;
  title: string;
  desc: string;
  accent: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'mixed-screws',
    title: 'Opción A · Mixto',
    desc: 'Base desmontable con encastre y tornillos de seguridad.',
    accent: 'border-[#38BDF8]/50 bg-[#38BDF8]/10',
    icon: <Wrench className="w-4 h-4 text-[#38BDF8]" />,
  },
  {
    id: 'snap-fit',
    title: 'Opción B · Snap-Fit',
    desc: '100 % libre de tornillos mediante pestañas elásticas.',
    accent: 'border-emerald-400/50 bg-emerald-400/10',
    icon: <Layers className="w-4 h-4 text-emerald-300" />,
  },
  {
    id: 'hybrid',
    title: 'Opción C · Híbrido',
    desc: 'Guiado + snap-fit reforzado con tornillos de seguridad.',
    accent: 'border-amber-400/50 bg-amber-400/10',
    icon: <ShieldPlus className="w-4 h-4 text-amber-300" />,
  },
];

export const BentoDashboard: React.FC<BentoDashboardProps> = ({
  dxfResult,
  generated,
  params,
  isGenerating,
  showContextualHints,
  canUndoSuggestion,
  lastAppliedLabel,
  onImportDxfFile,
  onLoadSample,
  onSelectAssemblySystem,
  onSwitchMode,
  onOpenCalibration,
  onApplySuggestion,
  onUndoSuggestion,
}) => {
  const fileRef = useRef<HTMLInputElement>(null);
  const suggestions = showContextualHints
    ? buildWorkflowSuggestions(dxfResult, generated, params)
    : [];
  const printerSpec =
    PRINTER_HARDWARE_SPECS[params.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;

  return (
    <main
      id="main-content"
      className="flex-1 overflow-y-auto mp-shell-bg p-4 md:p-6 min-h-0"
      aria-label="Resumen modular Bento del proyecto"
    >
      <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-6 xl:grid-cols-12 gap-4">
        {/* HERO BENTO TILE (asymmetric wide) */}
        <section className="md:col-span-6 xl:col-span-7 mp-bento-card p-5 md:p-6 flex flex-col justify-between gap-5 relative overflow-hidden">
          <div className="pointer-events-none absolute -top-20 -right-16 w-56 h-56 rounded-full bg-[#7B61FF]/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-16 -left-16 w-48 h-48 rounded-full bg-[#29B6FF]/15 blur-3xl" />

          <div className="relative space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <MetaPixelLogo variant="inline" size="sm" appLabel="WORKSPACE 2026" />
              <span className="font-mono text-[9.5px] tracking-[0.12em] text-[#94A3B8]">
                // DESIGN // BRANDING // TECHNOLOGY // AI
              </span>
            </div>

            <h2 className="mp-title-fluid font-bold text-[#F8FAFC]">
              Diseño paramétrico y presentación PBR para{' '}
              <span className="mp-gradient-text">letras corpóreas</span>
            </h2>
            <p className="text-[12.5px] text-[#CBD5E1] max-w-2xl leading-relaxed">
              {generated
                ? `Proyecto activo listo: letra ${generated.letterName} (${generated.bbox2D.width.toFixed(0)}×${generated.bbox2D.height.toFixed(0)} mm, ${params.totalDepthMm} mm de profundidad). Inspeccioná los sólidos CAD o lanzá la animación de montaje y render PBR.`
                : 'Importá un archivo DXF o elegí una letra de prueba para generar sólidos Manifold, encastres paramétricos, disposición en cama, animación de montaje y visualización fotorrealista.'}
            </p>
          </div>

          <div className="relative flex flex-wrap items-center gap-2.5">
            <input
              ref={fileRef}
              type="file"
              accept=".dxf"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  onImportDxfFile(f);
                  onSwitchMode('cad');
                }
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="h-10 px-4 rounded-[10px] mp-gradient-btn text-[12px] font-semibold flex items-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Importar archivo DXF</span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('cad')}
              className="h-10 px-4 rounded-[10px] bg-[#182240] hover:bg-[#7B61FF]/20 border border-[rgba(148,163,184,0.25)] hover:border-[#38BDF8]/60 text-[12px] font-medium text-[#F8FAFC] flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Wrench className="w-4 h-4 text-[#38BDF8]" />
              <span>Abrir Diseño CAD</span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('studio')}
              className="h-10 px-4 rounded-[10px] bg-[#182240] hover:bg-[#E040FB]/15 border border-[rgba(148,163,184,0.25)] hover:border-[#E040FB]/50 text-[12px] font-medium text-[#F8FAFC] flex items-center gap-2 cursor-pointer transition-colors"
            >
              <Sparkles className="w-4 h-4 text-[#E040FB]" />
              <span>Presentación y Montaje</span>
            </button>
          </div>
        </section>

        {/* TRANSPARENT CONTEXTUAL ADVISOR TILE */}
        <section
          className="md:col-span-6 xl:col-span-5 mp-bento-card p-5 flex flex-col gap-3"
          aria-labelledby="advisor-heading"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3
                id="advisor-heading"
                className="text-[12px] font-bold uppercase tracking-wider text-[#F8FAFC] flex items-center gap-1.5"
              >
                <Lightbulb className="w-4 h-4 text-[#38BDF8]" />
                Asistente Contextual Local
              </h3>
              <p className="text-[10px] text-[#94A3B8] mt-0.5">
                Sugerencias basadas en reglas geométricas locales. Vos conservás el control total.
              </p>
            </div>
            {canUndoSuggestion && (
              <button
                type="button"
                onClick={onUndoSuggestion}
                className="h-7 px-2.5 rounded-[8px] bg-[#182240] hover:bg-[#7B61FF]/25 border border-[#38BDF8]/40 text-[10px] font-semibold text-[#7DD3FC] flex items-center gap-1 shrink-0 cursor-pointer"
                title={lastAppliedLabel ? `Revertir: ${lastAppliedLabel}` : 'Revertir último ajuste'}
              >
                <RotateCcw className="w-3 h-3" />
                <span>Revertir</span>
              </button>
            )}
          </div>

          {!showContextualHints ? (
            <p className="text-[11px] text-[#94A3B8] italic py-4">
              Sugerencias contextuales ocultas. Podés reactivarlas desde «Acerca de / Créditos».
            </p>
          ) : suggestions.length === 0 ? (
            <div className="rounded-[12px] bg-emerald-950/35 border border-emerald-500/35 p-3.5 flex items-center gap-2.5 text-[11px] text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Sin alertas pendientes. Tu configuración actual luce equilibrada.</span>
            </div>
          ) : (
            <div className="space-y-2 flex-1">
              {suggestions.map((sg) => (
                <div
                  key={sg.id}
                  className="rounded-[12px] bg-[#0D1326]/80 border border-[rgba(148,163,184,0.16)] p-3 flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-1.5 text-[11.5px] font-semibold text-[#F8FAFC]">
                        {sg.severity === 'warn' && (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                        )}
                        <span>{sg.title}</span>
                      </div>
                      <p className="text-[10.5px] text-[#94A3B8] leading-snug">{sg.reason}</p>
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[9px] text-[#94A3B8]">
                      regla: {sg.sourceRule}
                    </span>
                    <button
                      type="button"
                      onClick={() => onApplySuggestion(sg)}
                      className="h-7 px-3 rounded-[8px] bg-[#182240] hover:bg-[#7B61FF]/30 border border-[#38BDF8]/45 text-[10.5px] font-semibold text-[#F8FAFC] flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <span>{sg.actionLabel}</span>
                      <ArrowRight className="w-3 h-3 text-[#38BDF8]" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* LIVE CAD KPIs TILE */}
        <section className="md:col-span-3 xl:col-span-4 mp-bento-card p-5 space-y-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
            <Box className="w-3.5 h-3.5 text-[#38BDF8]" />
            Estado geométrico actual
          </h3>

          {isGenerating ? (
            <div className="grid grid-cols-2 gap-2.5" aria-busy="true" aria-label="Calculando sólidos">
              <div className="h-16 rounded-[10px] mp-skeleton" />
              <div className="h-16 rounded-[10px] mp-skeleton" />
              <div className="h-16 rounded-[10px] mp-skeleton" />
              <div className="h-16 rounded-[10px] mp-skeleton" />
            </div>
          ) : generated ? (
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-[10px] bg-[#0B1020]/75 border border-[rgba(148,163,184,0.14)] p-3">
                <div className="text-[9.5px] text-[#94A3B8]">Letra activa</div>
                <div className="text-[18px] font-bold font-mono text-[#F8FAFC]">
                  {generated.letterName}
                </div>
              </div>
              <div className="rounded-[10px] bg-[#0B1020]/75 border border-[rgba(148,163,184,0.14)] p-3">
                <div className="text-[9.5px] text-[#94A3B8]">Dimensiones</div>
                <div className="text-[14px] font-bold font-mono text-[#F8FAFC]">
                  {generated.bbox2D.width.toFixed(0)}×{generated.bbox2D.height.toFixed(0)} mm
                </div>
              </div>
              <div className="rounded-[10px] bg-[#0B1020]/75 border border-[rgba(148,163,184,0.14)] p-3">
                <div className="text-[9.5px] text-[#94A3B8]">Módulos LED</div>
                <div className="text-[18px] font-bold font-mono text-[#7DD3FC]">
                  {generated.leds.length}
                </div>
              </div>
              <div className="rounded-[10px] bg-[#0B1020]/75 border border-[rgba(148,163,184,0.14)] p-3">
                <div className="text-[9.5px] text-[#94A3B8]">Validación</div>
                <div
                  className={`text-[13px] font-bold font-mono ${
                    generated.overallStatus === 'green'
                      ? 'text-emerald-300'
                      : generated.overallStatus === 'yellow'
                        ? 'text-amber-300'
                        : 'text-rose-300'
                  }`}
                >
                  {generated.overallStatus === 'green'
                    ? 'Apta'
                    : generated.overallStatus === 'yellow'
                      ? 'Con avisos'
                      : 'Revisar'}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-[12px] bg-[#0B1020]/70 border border-dashed border-[rgba(148,163,184,0.24)] p-5 text-center space-y-1">
              <p className="text-[12px] font-medium text-[#CBD5E1]">Sin sólidos generados</p>
              <p className="text-[10.5px] text-[#94A3B8]">
                Cargá un DXF o elegí una muestra abajo para ver métricas reales.
              </p>
            </div>
          )}
        </section>

        {/* CONSTRUCTIVE SYSTEM TILE */}
        <section className="md:col-span-3 xl:col-span-4 mp-bento-card p-5 space-y-3">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#A855F7]" />
            Sistema de ensamblaje
          </h3>
          <div className="space-y-2">
            {SYSTEMS.map((sys) => {
              const active = params.assemblySystem === sys.id;
              return (
                <button
                  key={sys.id}
                  type="button"
                  onClick={() => onSelectAssemblySystem(sys.id)}
                  aria-pressed={active}
                  className={`w-full p-2.5 rounded-[11px] border text-left flex items-start gap-2.5 cursor-pointer transition-all ${
                    active
                      ? `${sys.accent} text-[#F8FAFC]`
                      : 'bg-[#0B1020]/70 border-[rgba(148,163,184,0.16)] text-[#CBD5E1] hover:border-[#38BDF8]/40'
                  }`}
                >
                  <span className="mt-0.5 shrink-0">{sys.icon}</span>
                  <div>
                    <div className="text-[11.5px] font-semibold text-[#F8FAFC]">{sys.title}</div>
                    <div className="text-[10px] text-[#94A3B8] leading-snug">{sys.desc}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* MANUFACTURING PROFILE TILE */}
        <section className="md:col-span-6 xl:col-span-4 mp-bento-card p-5 flex flex-col justify-between gap-3">
          <div className="space-y-3">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8] flex items-center gap-1.5">
              <Printer className="w-3.5 h-3.5 text-[#E040FB]" />
              Perfil de fabricación activo
            </h3>
            <div className="rounded-[11px] bg-[#0B1020]/75 border border-[rgba(148,163,184,0.16)] p-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[12.5px] font-bold text-[#F8FAFC]">{printerSpec.name}</span>
                <span className="px-2 py-0.5 rounded-full font-mono text-[10px] font-semibold bg-[#7B61FF]/20 border border-[#38BDF8]/40 text-[#7DD3FC]">
                  {params.printMaterial === 'PLA_PLUS' ? 'PLA+' : params.printMaterial}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 pt-1 text-[10px] font-mono text-[#CBD5E1]">
                <div>
                  <span className="block text-[8.5px] text-[#94A3B8]">CAMA</span>
                  {params.bedWidthMm}×{params.bedDepthMm}
                </div>
                <div>
                  <span className="block text-[8.5px] text-[#94A3B8]">CAPA</span>
                  {params.layerHeightMm.toFixed(2)} mm
                </div>
                <div>
                  <span className="block text-[8.5px] text-[#94A3B8]">BOQUILLA</span>
                  {params.nozzleDiameterMm.toFixed(1)} mm
                </div>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenCalibration}
            className="h-9 w-full rounded-[10px] bg-[#182240] hover:bg-[#7B61FF]/25 border border-[rgba(148,163,184,0.22)] hover:border-[#38BDF8]/50 text-[11px] font-semibold text-[#F8FAFC] flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <FlaskConical className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Abrir probetas de calibración</span>
          </button>
        </section>

        {/* SAMPLE DXF QUICK LAUNCH BENTO ROW */}
        <section className="md:col-span-6 xl:col-span-12 mp-bento-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-[#94A3B8]">
              Biblioteca rápida de archivos DXF de prueba
            </h3>
            <span className="font-mono text-[9.5px] text-[#94A3B8]">
              {SAMPLE_DXFS.length} muestras integradas
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {SAMPLE_DXFS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  onLoadSample(s.id);
                  onSwitchMode('cad');
                }}
                className="group p-3 rounded-[12px] bg-[#0B1020]/75 hover:bg-[#182240] border border-[rgba(148,163,184,0.16)] hover:border-[#38BDF8]/60 text-left flex flex-col gap-1 cursor-pointer transition-all"
              >
                <span className="text-[12px] font-bold text-[#F8FAFC] group-hover:text-[#7DD3FC] transition-colors">
                  {s.label}
                </span>
                <span className="text-[9.5px] text-[#94A3B8] leading-snug line-clamp-2">
                  {s.description}
                </span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
};
