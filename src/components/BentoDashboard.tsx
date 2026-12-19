import React, { useRef } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  RotateCcw,
  Upload,
} from 'lucide-react';
import { PRINTER_HARDWARE_SPECS } from '../cad/materialProfiles';
import { buildWorkflowSuggestions, type WorkflowSuggestion } from '../cad/workflowAdvisor';
import { SAMPLE_DXFS } from '../samples/sampleDxfs';
import type {
  AssemblySystem,
  CorporeoParams,
  DxfParseResult,
  GeneratedLetterResult,
} from '../types/corporeo';
import type { WorkspaceMode } from '../types/studio';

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

const FLOW_STAGES: Array<{
  num: string;
  label: string;
  desc: string;
  target: WorkspaceMode | 'import';
}> = [
  { num: '01', label: 'Importar', desc: 'Archivo DXF 2D', target: 'import' },
  { num: '02', label: 'Diseñar', desc: 'Geometría y encastres', target: 'cad' },
  { num: '03', label: 'Ensamblar', desc: 'Explosionado y secuencia', target: 'assembly' },
  { num: '04', label: 'Escenario', desc: 'Fotomontaje en fachada', target: 'commercial' },
  { num: '05', label: 'Presentar', desc: 'Render PBR e iluminación', target: 'studio' },
  { num: '06', label: 'Fabricar', desc: 'Perfiles, cama y 3MF', target: 'manufacturing' },
];

const SYSTEMS: Array<{ id: AssemblySystem; title: string; desc: string }> = [
  {
    id: 'mixed-screws',
    title: 'Mixto con tornillos',
    desc: 'Encastre perimetral con insertos térmicos o tornillería.',
  },
  {
    id: 'snap-fit',
    title: '100 % encastrable',
    desc: 'Sin tornillos, con guiado escalonado y pestañas ahusadas.',
  },
  {
    id: 'hybrid',
    title: 'Híbrido reforzado',
    desc: 'Snap-fit más bloqueo radial de seguridad para exterior.',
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

  const statusLabel =
    generated?.overallStatus === 'green'
      ? 'Apta para exportar'
      : generated?.overallStatus === 'yellow'
        ? 'Con advertencias'
        : generated?.overallStatus === 'red'
          ? 'Requiere revisión'
          : 'Sin validar';

  return (
    <main
      id="main-content"
      className="flex-1 overflow-y-auto bg-[#F4F5F7] px-5 py-8 md:px-10 md:py-10 min-h-0"
      aria-label="Inicio del estudio CORPOREO 3D"
    >
      <div className="max-w-6xl mx-auto space-y-10">
        {/* Hero Band — quiet editorial lead with single primary CTA */}
        <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-[rgba(15,23,42,0.1)]">
          <div className="space-y-3 max-w-2xl">
            <div className="flex items-center gap-2 text-[12px] font-medium text-[#64748B]">
              <span>Estudio digital de cartelería corpórea</span>
              <span aria-hidden="true">·</span>
              <span>META PIXEL</span>
            </div>
            <h1 className="text-[clamp(1.75rem,3vw,2.5rem)] font-bold tracking-[-0.025em] leading-[1.12] text-[#0F172A] [text-wrap:balance]">
              Del trazo DXF al cartel instalado y listo para imprimir.
            </h1>
            <p className="text-[14.5px] leading-relaxed text-[#475569] max-w-xl">
              {generated
                ? `Proyecto activo: letra ${generated.letterName} (${generated.bbox2D.width.toFixed(0)} × ${generated.bbox2D.height.toFixed(0)} mm, profundidad ${params.totalDepthMm} mm). Elegí un espacio para continuar.`
                : 'Importá un archivo DXF o elegí una letra de ejemplo para generar sólidos reales, probar encastres, montar sobre fotografía de fachada y preparar archivos 3MF.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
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
              className="h-10 px-5 rounded-[8px] st-btn-accent text-[13px] font-semibold flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-4 h-4" />
              <span>Importar DXF</span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchMode('cad')}
              className="h-10 px-4 rounded-[8px] st-btn-secondary text-[13px] font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <span>Abrir Diseño</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </section>

        {/* Connected 6-Stage Workflow Rail */}
        <section aria-label="Flujo de trabajo completo">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 border border-[rgba(15,23,42,0.1)] rounded-[12px] bg-white overflow-hidden divide-y sm:divide-y-0 sm:divide-x divide-[rgba(15,23,42,0.08)]">
            {FLOW_STAGES.map((st) => (
              <button
                key={st.num}
                type="button"
                onClick={() => {
                  if (st.target === 'import') fileRef.current?.click();
                  else onSwitchMode(st.target);
                }}
                className="group p-4 text-left hover:bg-[#F8FAFC] transition-colors flex flex-col gap-1 cursor-pointer"
              >
                <span className="font-mono text-[11px] tabular-nums text-[#64748B] group-hover:text-[#0B5CAD] transition-colors">
                  {st.num}
                </span>
                <span className="text-[13.5px] font-semibold text-[#0F172A] group-hover:text-[#0B5CAD] transition-colors">
                  {st.label}
                </span>
                <span className="text-[11.5px] text-[#64748B] leading-snug">{st.desc}</span>
              </button>
            ))}
          </div>
        </section>

        {/* Clean Two-Column Project Snapshot & Setup */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10">
          {/* Left 7 cols: Current state & rule-based local advisor */}
          <section className="lg:col-span-7 space-y-6">
            <div className="space-y-3">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-[14px] font-semibold text-[#0F172A]">
                  Estado del proyecto
                </h2>
                {generated && (
                  <span
                    className={`text-[12px] font-medium ${
                      generated.overallStatus === 'green'
                        ? 'text-[#0F766E]'
                        : generated.overallStatus === 'yellow'
                          ? 'text-[#B45309]'
                          : 'text-[#BE123C]'
                    }`}
                  >
                    {statusLabel}
                  </span>
                )}
              </div>

              {isGenerating ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3" aria-busy="true">
                  <div className="h-16 rounded-[8px] mp-skeleton" />
                  <div className="h-16 rounded-[8px] mp-skeleton" />
                  <div className="h-16 rounded-[8px] mp-skeleton" />
                  <div className="h-16 rounded-[8px] mp-skeleton" />
                </div>
              ) : generated ? (
                <dl className="grid grid-cols-2 sm:grid-cols-4 border-t border-b border-[rgba(15,23,42,0.1)] divide-x divide-[rgba(15,23,42,0.08)] bg-white">
                  <div className="p-3.5">
                    <dt className="text-[11px] text-[#64748B]">Letra activa</dt>
                    <dd className="text-[18px] font-semibold font-mono tabular-nums text-[#0F172A] mt-0.5">
                      {generated.letterName}
                    </dd>
                  </div>
                  <div className="p-3.5">
                    <dt className="text-[11px] text-[#64748B]">Dimensiones</dt>
                    <dd className="text-[14px] font-semibold font-mono tabular-nums text-[#0F172A] mt-1">
                      {generated.bbox2D.width.toFixed(0)} × {generated.bbox2D.height.toFixed(0)} mm
                    </dd>
                  </div>
                  <div className="p-3.5">
                    <dt className="text-[11px] text-[#64748B]">Módulos LED</dt>
                    <dd className="text-[18px] font-semibold font-mono tabular-nums text-[#0F172A] mt-0.5">
                      {generated.leds.length}
                    </dd>
                  </div>
                  <div className="p-3.5">
                    <dt className="text-[11px] text-[#64748B]">Impresora</dt>
                    <dd className="text-[13px] font-semibold text-[#0F172A] mt-1 truncate">
                      {printerSpec.shortName}
                    </dd>
                  </div>
                </dl>
              ) : (
                <div className="py-5 px-4 bg-white border border-[rgba(15,23,42,0.1)] rounded-[10px] text-[13px] text-[#64748B]">
                  Todavía no hay geometría generada. Cargá un archivo DXF o elegí una muestra en la biblioteca inferior.
                </div>
              )}
            </div>

            {/* Quiet local workflow recommendations */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[14px] font-semibold text-[#0F172A]">
                  Próximas verificaciones
                </h2>
                {canUndoSuggestion && (
                  <button
                    type="button"
                    onClick={onUndoSuggestion}
                    title={lastAppliedLabel ? `Revertir: ${lastAppliedLabel}` : 'Revertir último ajuste'}
                    className="text-[12px] font-medium text-[#0B5CAD] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Revertir ajuste</span>
                  </button>
                )}
              </div>

              {!showContextualHints ? (
                <p className="text-[12.5px] text-[#64748B]">
                  Sugerencias ocultas. Podés reactivarlas desde «Acerca de».
                </p>
              ) : suggestions.length === 0 ? (
                <div className="flex items-center gap-2 text-[12.5px] text-[#0F766E] py-2">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>Sin alertas pendientes en la configuración actual.</span>
                </div>
              ) : (
                <div className="divide-y divide-[rgba(15,23,42,0.08)] border-t border-b border-[rgba(15,23,42,0.08)] bg-white">
                  {suggestions.map((sg) => (
                    <div
                      key={sg.id}
                      className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="flex items-center gap-1.5 text-[13px] font-medium text-[#0F172A]">
                          {sg.severity === 'warn' && (
                            <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                          )}
                          <span>{sg.title}</span>
                        </div>
                        <p className="text-[12px] text-[#64748B] leading-snug">{sg.reason}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onApplySuggestion(sg)}
                        className="h-8 px-3 rounded-[7px] st-btn-secondary text-[12px] font-medium flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
                      >
                        <span>{sg.actionLabel}</span>
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>

          {/* Right 5 cols: Assembly System & Printer Quick Setup */}
          <section className="lg:col-span-5 space-y-6">
            <div className="space-y-2.5">
              <h2 className="text-[14px] font-semibold text-[#0F172A]">Sistema constructivo</h2>
              <div className="divide-y divide-[rgba(15,23,42,0.08)] border border-[rgba(15,23,42,0.1)] rounded-[10px] bg-white overflow-hidden">
                {SYSTEMS.map((sys) => {
                  const active = params.assemblySystem === sys.id;
                  return (
                    <button
                      key={sys.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectAssemblySystem(sys.id)}
                      className={`w-full px-4 py-3 text-left flex items-start justify-between gap-3 cursor-pointer transition-colors ${
                        active ? 'bg-[#F0F6FC]' : 'hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <div className="space-y-0.5">
                        <div
                          className={`text-[13px] font-semibold ${
                            active ? 'text-[#0B5CAD]' : 'text-[#0F172A]'
                          }`}
                        >
                          {sys.title}
                        </div>
                        <div className="text-[11.5px] text-[#64748B] leading-snug">{sys.desc}</div>
                      </div>
                      <span
                        className={`text-[11px] font-medium shrink-0 mt-0.5 ${
                          active ? 'text-[#0B5CAD]' : 'text-[#94A3B8]'
                        }`}
                      >
                        {active ? 'Activo' : 'Elegir'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2.5">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[14px] font-semibold text-[#0F172A]">Equipo de impresión</h2>
                <button
                  type="button"
                  onClick={() => onSwitchMode('manufacturing')}
                  className="text-[12px] font-medium text-[#0B5CAD] hover:underline cursor-pointer"
                >
                  Configurar en Fabricación
                </button>
              </div>
              <div className="bg-white border border-[rgba(15,23,42,0.1)] rounded-[10px] p-4 flex items-center justify-between gap-4">
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[13.5px] font-semibold text-[#0F172A] truncate">
                    {printerSpec.name}
                  </div>
                  <div className="text-[12px] text-[#64748B] font-mono tabular-nums">
                    {params.printMaterial === 'PLA_PLUS' ? 'PLA Plus' : params.printMaterial} ·{' '}
                    {params.bedWidthMm}×{params.bedDepthMm} mm · capa {params.layerHeightMm.toFixed(2)} mm
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onOpenCalibration}
                  className="h-8 px-3 rounded-[7px] st-btn-secondary text-[12px] font-medium flex items-center gap-1.5 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <FlaskConical className="w-3.5 h-3.5" />
                  <span>Calibrar</span>
                </button>
              </div>
            </div>
          </section>
        </div>

        {/* Sample Library — clean open hairline grid */}
        <section className="space-y-3 pt-2 border-t border-[rgba(15,23,42,0.1)]">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-[14px] font-semibold text-[#0F172A]">
              Diseños DXF de prueba
            </h2>
            <span className="text-[12px] text-[#64748B]">
              {SAMPLE_DXFS.length} plantillas listas para abrir
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            {SAMPLE_DXFS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  onLoadSample(s.id);
                  onSwitchMode('cad');
                }}
                className="group p-3.5 rounded-[10px] bg-white border border-[rgba(15,23,42,0.1)] hover:border-[#0B5CAD] text-left flex flex-col gap-1 cursor-pointer transition-colors"
              >
                <span className="text-[13px] font-semibold text-[#0F172A] group-hover:text-[#0B5CAD] transition-colors">
                  {s.label}
                </span>
                <span className="text-[11px] text-[#64748B] leading-snug line-clamp-2">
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
