import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  FolderOpen,
  Info,
  Loader2,
  Moon,
  RotateCcw,
  Save,
  Search,
  Sun,
} from 'lucide-react';
import { SAMPLE_DXFS } from '../samples/sampleDxfs';
import { useLicense } from '../license/LicenseContext';
import type { UiTheme } from '../types/preferences';
import type { WorkspaceMode } from '../types/studio';
import { MetaPixelLogo } from './ui/MetaPixelLogo';

interface HeaderBarProps {
  workspaceMode: WorkspaceMode;
  onWorkspaceModeChange: (mode: WorkspaceMode) => void;
  isGenerating: boolean;
  generationTimeMs: number | null;
  hasProject: boolean;
  activeFileName: string | null;
  canUndo: boolean;
  onUndo: () => void;
  onOpenCommandPalette: () => void;
  onLoadSample: (sampleId: string) => void;
  onSaveProjectFile: () => void;
  onLoadProjectFile: (file: File) => void;
  onResetAll: () => void;
  onOpenAbout: () => void;
  theme: UiTheme;
  onToggleTheme: () => void;
}

const WORKSPACES: Array<{ id: WorkspaceMode; label: string }> = [
  { id: 'cad', label: 'Diseño' },
  { id: 'commercial', label: 'Escenario' },
  { id: 'assembly', label: 'Montaje' },
  { id: 'studio', label: 'Presentación' },
  { id: 'manufacturing', label: 'Fabricación' },
];

export const HeaderBar: React.FC<HeaderBarProps> = ({
  workspaceMode,
  onWorkspaceModeChange,
  isGenerating,
  hasProject,
  activeFileName,
  onOpenCommandPalette,
  onLoadSample,
  onSaveProjectFile,
  onLoadProjectFile,
  onResetAll,
  onOpenAbout,
  theme,
  onToggleTheme,
}) => {
  const { isTrial, availableCreditsCount, totalProFeatures, openLicenseModal } = useLicense();
  const projectInputRef = useRef<HTMLInputElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  return (
    <header className="h-13 bg-white border-b border-[rgba(15,23,42,0.09)] px-4 lg:px-6 flex items-center justify-between gap-4 lg:gap-8 shrink-0 select-none relative z-30">
      {/* Zone 1: Single clean brand wordmark + optional discrete TRIAL badge */}
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => onWorkspaceModeChange('bento')}
          title="Volver al inicio del estudio"
          className="flex items-center gap-2 shrink-0 cursor-pointer rounded-[7px] py-1 px-1 -ml-1 hover:bg-[#F4F5F7] transition-colors whitespace-nowrap"
        >
          <MetaPixelLogo variant="inline" size="sm" tone="light" appLabel="CORP3D MP" />
        </button>
        {isTrial && (
          <button
            type="button"
            onClick={() => openLicenseModal('status')}
            title={`Versión de prueba · ${availableCreditsCount}/${totalProFeatures} créditos diarios disponibles`}
            className="h-5 px-1.5 rounded-[5px] bg-[#FFFBEB] border border-[#B45309]/30 text-[#B45309] text-[10px] font-mono font-semibold tracking-wider cursor-pointer hover:border-[#B45309] transition-colors whitespace-nowrap shrink-0"
          >
            TRIAL
          </button>
        )}
      </div>

      {/* Zone 2: Five clean single-line workspace underline tabs */}
      <nav
        role="tablist"
        aria-label="Espacios de trabajo"
        className="flex items-center gap-1 sm:gap-2 lg:gap-6 h-full overflow-x-auto no-scrollbar min-w-0"
      >
        {WORKSPACES.map((ws) => {
          const active = workspaceMode === ws.id;
          return (
            <button
              key={ws.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onWorkspaceModeChange(ws.id)}
              className={`relative h-full px-2 sm:px-1.5 text-[13px] whitespace-nowrap shrink-0 flex items-center cursor-pointer transition-colors ${
                active
                  ? 'font-semibold text-[#0F172A]'
                  : 'font-medium text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <span>{ws.label}</span>
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#0B5CAD]"
                />
              )}
            </button>
          );
        })}
      </nav>

      {/* Zone 3: Single compact action zone (Search + Project Menu) */}
      <div className="flex items-center gap-2 shrink-0">
        {isGenerating && (
          <span
            aria-live="polite"
            className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium text-[#475569] mr-1 whitespace-nowrap"
          >
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#0B5CAD]" />
            <span>Actualizando</span>
          </span>
        )}

        <button
          type="button"
          onClick={onOpenCommandPalette}
          title="Buscar herramientas y acciones (Ctrl+K)"
          aria-label="Buscar herramientas y acciones"
          className="h-8 px-2.5 rounded-[8px] border border-[rgba(15,23,42,0.12)] bg-[#F8FAFC] hover:bg-[#EEF0F4] text-[12px] text-[#475569] hover:text-[#0F172A] flex items-center gap-2 cursor-pointer transition-colors whitespace-nowrap shrink-0"
        >
          <Search className="w-3.5 h-3.5" />
          <span className="hidden lg:inline">Buscar</span>
          <kbd className="hidden xl:inline font-mono text-[10px] text-[#64748B] pl-1">Ctrl K</kbd>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          aria-label={theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
          aria-pressed={theme === 'dark'}
          className="h-8 w-8 rounded-[8px] border border-[rgba(15,23,42,0.12)] bg-[#F8FAFC] hover:bg-[#EEF0F4] text-[#475569] hover:text-[#0F172A] flex items-center justify-center cursor-pointer transition-colors shrink-0"
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5" />
          ) : (
            <Moon className="w-3.5 h-3.5" />
          )}
        </button>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            className="h-8 px-3 rounded-[8px] st-btn-primary text-[12px] font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
          >
            <span className="hidden sm:inline max-w-[130px] truncate">
              {activeFileName ? activeFileName.replace(/\.dxf$/i, '') : 'Proyecto'}
            </span>
            <span className="sm:hidden">Proyecto</span>
            <ChevronDown className="w-3.5 h-3.5 opacity-80" />
          </button>

          <input
            ref={projectInputRef}
            type="file"
            accept=".json,.corporeo.json"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onLoadProjectFile(file);
              e.target.value = '';
              setMenuOpen(false);
            }}
          />

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-1.5 w-64 bg-white border border-[rgba(15,23,42,0.12)] rounded-[10px] shadow-[0_12px_32px_rgba(15,23,42,0.14)] py-1.5 z-50 text-[12px]"
            >
              <div className="px-3 py-1.5 text-[10.5px] font-semibold text-[#64748B]">
                Archivo de proyecto
              </div>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  projectInputRef.current?.click();
                }}
                className="w-full px-3 py-2 text-left text-[#0F172A] hover:bg-[#F4F5F7] flex items-center gap-2.5 cursor-pointer"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#475569]" />
                <span>Abrir proyecto (.json)</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!hasProject}
                onClick={() => {
                  onSaveProjectFile();
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2 text-left text-[#0F172A] hover:bg-[#F4F5F7] disabled:opacity-40 flex items-center gap-2.5 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5 text-[#475569]" />
                <span>Guardar respaldo (.json)</span>
              </button>

              <div className="my-1.5 border-t border-[rgba(15,23,42,0.08)]" />
              <div className="px-3 py-1 text-[10.5px] font-semibold text-[#64748B]">
                Cargar diseño DXF de prueba
              </div>
              <div className="max-h-44 overflow-y-auto">
                {SAMPLE_DXFS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onLoadSample(s.id);
                      setMenuOpen(false);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-[#F4F5F7] flex flex-col cursor-pointer"
                  >
                    <span className="text-[12px] font-medium text-[#0F172A]">{s.label}</span>
                    <span className="text-[10.5px] text-[#64748B] truncate">{s.description}</span>
                  </button>
                ))}
              </div>

              <div className="my-1.5 border-t border-[rgba(15,23,42,0.08)]" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onOpenAbout();
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2 text-left text-[#0F172A] hover:bg-[#F4F5F7] flex items-center gap-2.5 cursor-pointer"
              >
                <Info className="w-3.5 h-3.5 text-[#475569]" />
                <span>Créditos y accesibilidad</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onResetAll();
                  setMenuOpen(false);
                }}
                className="w-full px-3 py-2 text-left text-[#BE123C] hover:bg-[#FFF1F2] flex items-center gap-2.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reiniciar proyecto</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
