import React, { useRef } from 'react';
import {
  FolderOpen,
  Info,
  LayoutGrid,
  Loader2,
  RotateCcw,
  Save,
  Sparkles,
  Wrench,
} from 'lucide-react';
import { SAMPLE_DXFS } from '../samples/sampleDxfs';
import type { WorkspaceMode } from '../types/studio';
import { MetaPixelLogo } from './ui/MetaPixelLogo';

interface HeaderBarProps {
  workspaceMode: WorkspaceMode;
  onWorkspaceModeChange: (mode: WorkspaceMode) => void;
  isGenerating: boolean;
  generationTimeMs: number | null;
  hasProject: boolean;
  onLoadSample: (sampleId: string) => void;
  onSaveProjectFile: () => void;
  onLoadProjectFile: (file: File) => void;
  onResetAll: () => void;
  onOpenAbout: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  workspaceMode,
  onWorkspaceModeChange,
  isGenerating,
  generationTimeMs,
  hasProject,
  onLoadSample,
  onSaveProjectFile,
  onLoadProjectFile,
  onResetAll,
  onOpenAbout,
}) => {
  const projectInputRef = useRef<HTMLInputElement>(null);

  return (
    <header className="min-h-12 mp-surface-glass mp-pixel-edge border-b border-[rgba(148,163,184,0.18)] px-3 py-1.5 flex flex-wrap items-center justify-between shrink-0 select-none gap-2 relative z-20">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => onWorkspaceModeChange('bento')}
          className="cursor-pointer rounded-[10px] focus-visible:outline-2 focus-visible:outline-[#38BDF8]"
          title="Ir al Resumen Bento — META PIXEL"
        >
          <MetaPixelLogo variant="inline" size="sm" showTagline appLabel="CORPOREO 3D" />
        </button>

        {/* Accessible 3-way Workspace Mode Switcher */}
        <nav
          role="tablist"
          aria-label="Modos del espacio de trabajo"
          className="flex items-center bg-[#0B1020]/90 border border-[rgba(148,163,184,0.18)] rounded-[10px] p-0.5 shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={workspaceMode === 'bento'}
            onClick={() => onWorkspaceModeChange('bento')}
            className={`h-7 px-2.5 rounded-[8px] text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
              workspaceMode === 'bento'
                ? 'mp-gradient-active'
                : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#7B61FF]/15'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Resumen</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceMode === 'cad'}
            onClick={() => onWorkspaceModeChange('cad')}
            className={`h-7 px-2.5 rounded-[8px] text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
              workspaceMode === 'cad'
                ? 'mp-gradient-active'
                : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#7B61FF]/15'
            }`}
          >
            <Wrench className="w-3.5 h-3.5" />
            <span>CAD</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={workspaceMode === 'studio'}
            onClick={() => onWorkspaceModeChange('studio')}
            className={`h-7 px-2.5 rounded-[8px] text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-all ${
              workspaceMode === 'studio'
                ? 'mp-gradient-active'
                : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#7B61FF]/15'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Presentación y Montaje</span>
            <span className="md:hidden">Estudio</span>
          </button>
        </nav>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2">
        <div aria-live="polite" className="hidden sm:flex items-center">
          {isGenerating ? (
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#7B61FF]/15 border border-[#38BDF8]/40 text-[#F8FAFC] text-[10.5px]">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38BDF8]" />
              <span>Generando...</span>
            </div>
          ) : generationTimeMs !== null ? (
            <span className="text-[10px] font-mono text-[#CBD5E1] px-2.5 py-1 rounded-full bg-[#0B1020]/80 border border-[rgba(148,163,184,0.18)]">
              {generationTimeMs.toFixed(0)} ms
            </span>
          ) : null}
        </div>

        <select
          aria-label="Cargar DXF de ejemplo"
          value=""
          onChange={(e) => {
            if (e.target.value) onLoadSample(e.target.value);
          }}
          className="h-8 px-2.5 rounded-[9px] bg-[#182240]/85 border border-[rgba(148,163,184,0.2)] text-[11px] text-[#F8FAFC] hover:border-[#38BDF8]/60 hover:bg-[#7B61FF]/15 outline-none cursor-pointer transition-colors max-w-[140px] sm:max-w-none"
        >
          <option value="" disabled>
            DXF de prueba...
          </option>
          {SAMPLE_DXFS.map((s) => (
            <option key={s.id} value={s.id} className="bg-[#121A33] text-[#F8FAFC]">
              {s.label} — {s.description}
            </option>
          ))}
        </select>

        <input
          ref={projectInputRef}
          type="file"
          accept=".json,.corporeo.json"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onLoadProjectFile(file);
            e.target.value = '';
          }}
        />

        <button
          type="button"
          onClick={() => projectInputRef.current?.click()}
          title="Abrir proyecto guardado (.corporeo.json)"
          aria-label="Abrir proyecto"
          className="h-8 px-2.5 rounded-[9px] bg-[#182240]/85 border border-[rgba(148,163,184,0.2)] hover:border-[#38BDF8]/60 hover:bg-[#7B61FF]/15 text-[11px] text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <FolderOpen className="w-3.5 h-3.5 text-[#38BDF8]" />
          <span className="hidden lg:inline">Abrir</span>
        </button>

        <button
          type="button"
          disabled={!hasProject}
          onClick={onSaveProjectFile}
          title="Guardar proyecto (.corporeo.json)"
          aria-label="Guardar proyecto"
          className="h-8 px-2.5 rounded-[9px] bg-[#182240]/85 border border-[rgba(148,163,184,0.2)] hover:border-[#38BDF8]/60 hover:bg-[#7B61FF]/15 disabled:opacity-40 text-[11px] text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Save className="w-3.5 h-3.5 text-[#A855F7]" />
          <span className="hidden lg:inline">Guardar</span>
        </button>

        <button
          type="button"
          onClick={onResetAll}
          title="Reiniciar parámetros y proyecto"
          aria-label="Reiniciar proyecto"
          className="h-8 px-2 rounded-[9px] bg-[#182240]/85 border border-[rgba(148,163,184,0.2)] hover:border-rose-400/60 hover:bg-rose-500/15 text-[11px] text-[#CBD5E1] flex items-center gap-1 cursor-pointer transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#94A3B8]" />
        </button>

        <button
          type="button"
          onClick={onOpenAbout}
          title="Acerca de / Créditos, Privacidad y Accesibilidad"
          aria-label="Acerca de, Créditos, Privacidad y Accesibilidad"
          className="h-8 px-2.5 rounded-[9px] bg-[#182240]/85 border border-[rgba(148,163,184,0.2)] hover:border-[#E040FB]/60 hover:bg-[#7B61FF]/20 text-[11px] text-[#F8FAFC] flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Info className="w-3.5 h-3.5 text-[#7DD3FC]" />
          <span className="hidden xl:inline">Créditos</span>
        </button>
      </div>
    </header>
  );
};
