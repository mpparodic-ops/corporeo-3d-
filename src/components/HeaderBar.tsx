import React, { useRef } from 'react';
import { Box, FolderOpen, Loader2, RotateCcw, Save } from 'lucide-react';
import { SAMPLE_DXFS } from '../samples/sampleDxfs';

interface HeaderBarProps {
  isGenerating: boolean;
  generationTimeMs: number | null;
  hasProject: boolean;
  onLoadSample: (sampleId: string) => void;
  onSaveProjectFile: () => void;
  onLoadProjectFile: (file: File) => void;
  onResetAll: () => void;
}

export const HeaderBar: React.FC<HeaderBarProps> = ({
  isGenerating,
  generationTimeMs,
  hasProject,
  onLoadSample,
  onSaveProjectFile,
  onLoadProjectFile,
  onResetAll,
}) => {
  const projectInputRef = useRef<HTMLInputElement>(null);

  return (
    <header className="h-11 bg-[#16191e] border-b border-[#272c35] px-3 flex items-center justify-between shrink-0 select-none">
      <div className="flex items-center gap-2.5">
        <div className="w-7 h-7 rounded bg-[#2563eb]/20 border border-[#3b82f6]/50 flex items-center justify-center">
          <Box className="w-4 h-4 text-[#60a5fa]" />
        </div>
        <div className="flex items-baseline gap-2">
          <h1 className="text-[13px] font-bold tracking-[0.08em] text-[#f1f5f9]">CORPOREO 3D</h1>
          <span className="text-[11px] text-[#788496] hidden sm:inline">
            CAD Paramétrico · Letras Corpóreas FDM
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {isGenerating ? (
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#2563eb]/15 border border-[#3b82f6]/40 text-[#93c5fd] text-[11px]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Generando sólidos Manifold...</span>
          </div>
        ) : generationTimeMs !== null ? (
          <span className="text-[10px] font-mono text-[#7c889b] px-2 py-0.5 rounded bg-[#121417] border border-[#242933]">
            Motor: {generationTimeMs.toFixed(0)} ms
          </span>
        ) : null}

        <select
          aria-label="Cargar DXF de ejemplo"
          value=""
          onChange={(e) => {
            if (e.target.value) onLoadSample(e.target.value);
          }}
          className="h-7 px-2 rounded bg-[#1e232b] border border-[#2e3541] text-[11px] text-[#cbd5e1] hover:border-[#3b82f6]/60 outline-none cursor-pointer"
        >
          <option value="" disabled>
            DXF de prueba...
          </option>
          {SAMPLE_DXFS.map((s) => (
            <option key={s.id} value={s.id}>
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
          className="h-7 px-2 rounded bg-[#1e232b] border border-[#2e3541] hover:border-[#3b82f6]/60 text-[11px] text-[#cbd5e1] flex items-center gap-1.5 cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5 text-[#60a5fa]" />
          <span className="hidden md:inline">Abrir</span>
        </button>

        <button
          type="button"
          disabled={!hasProject}
          onClick={onSaveProjectFile}
          title="Guardar proyecto (.corporeo.json)"
          className="h-7 px-2 rounded bg-[#1e232b] border border-[#2e3541] hover:border-[#3b82f6]/60 disabled:opacity-40 text-[11px] text-[#cbd5e1] flex items-center gap-1.5 cursor-pointer"
        >
          <Save className="w-3.5 h-3.5 text-[#60a5fa]" />
          <span className="hidden md:inline">Guardar</span>
        </button>

        <button
          type="button"
          onClick={onResetAll}
          title="Reiniciar parámetros y proyecto"
          className="h-7 px-2 rounded bg-[#1e232b] border border-[#2e3541] hover:border-rose-500/50 text-[11px] text-[#cbd5e1] flex items-center gap-1 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5 text-[#94a3b8]" />
          <span className="hidden lg:inline">Reiniciar</span>
        </button>
      </div>
    </header>
  );
};
