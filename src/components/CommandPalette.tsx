import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Box,
  Film,
  FlaskConical,
  Home,
  Info,
  Layers,
  Moon,
  Printer,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Store,
  Sun,
  Wrench,
} from 'lucide-react';
import { SAMPLE_DXFS } from '../samples/sampleDxfs';
import { useLicense } from '../license/LicenseContext';
import type { AssemblySystem, RightTabId } from '../types/corporeo';
import type { UiTheme } from '../types/preferences';
import type { WorkspaceMode } from '../types/studio';

export interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onSwitchWorkspace: (mode: WorkspaceMode) => void;
  onOpenDesignTab: (tab: RightTabId) => void;
  onLoadSample: (sampleId: string) => void;
  onSelectAssemblySystem: (sys: AssemblySystem) => void;
  onOpenCalibration: () => void;
  onSaveProject: () => void;
  onOpenAbout: () => void;
  onResetAll: () => void;
  hasProject: boolean;
  theme?: UiTheme;
  onToggleTheme?: () => void;
}

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  open,
  onClose,
  onSwitchWorkspace,
  onOpenDesignTab,
  onLoadSample,
  onSelectAssemblySystem,
  onOpenCalibration,
  onSaveProject,
  onOpenAbout,
  onResetAll,
  hasProject,
  theme = 'light',
  onToggleTheme,
}) => {
  const { isTrial, availableCreditsCount, totalProFeatures, openLicenseModal } = useLicense();
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: 'ws-home',
        group: 'Espacios de trabajo',
        label: 'Ir a Resumen del proyecto',
        hint: 'Vista general y flujo de trabajo',
        icon: <Home className="w-4 h-4" />,
        run: () => onSwitchWorkspace('bento'),
      },
      {
        id: 'ws-cad',
        group: 'Espacios de trabajo',
        label: 'Ir a Diseño (CAD 3D)',
        hint: 'DXF, geometría, paredes, base y acrílico',
        icon: <Box className="w-4 h-4" />,
        run: () => onSwitchWorkspace('cad'),
      },
      {
        id: 'ws-commercial',
        group: 'Espacios de trabajo',
        label: 'Ir a Escenario Comercial',
        hint: 'Fotomontaje 3D sobre fotografía real de fachada',
        icon: <Store className="w-4 h-4" />,
        run: () => onSwitchWorkspace('commercial'),
      },
      {
        id: 'ws-assembly',
        group: 'Espacios de trabajo',
        label: 'Ir a Montaje y secuencia',
        hint: 'Vista explosionada y animación paso a paso',
        icon: <Film className="w-4 h-4" />,
        run: () => onSwitchWorkspace('assembly'),
      },
      {
        id: 'ws-studio',
        group: 'Espacios de trabajo',
        label: 'Ir a Presentación (Render PBR)',
        hint: 'Materiales, iluminación, cámaras e imágenes HD/4K',
        icon: <Sparkles className="w-4 h-4" />,
        run: () => onSwitchWorkspace('studio'),
      },
      {
        id: 'ws-mfg',
        group: 'Espacios de trabajo',
        label: 'Ir a Fabricación',
        hint: 'Bambu Lab P1S, Neptune 4 Plus, cama, validación y STL/3MF',
        icon: <Printer className="w-4 h-4" />,
        run: () => onSwitchWorkspace('manufacturing'),
      },
      {
        id: 'tab-geom',
        group: 'Herramientas de diseño',
        label: 'Editar geometría y altura',
        hint: 'Diseño → Geometría',
        icon: <Box className="w-4 h-4" />,
        run: () => {
          onSwitchWorkspace('cad');
          onOpenDesignTab('geometria');
        },
      },
      {
        id: 'tab-walls',
        group: 'Herramientas de diseño',
        label: 'Editar paredes y contornos',
        hint: 'Diseño → Paredes',
        icon: <Layers className="w-4 h-4" />,
        run: () => {
          onSwitchWorkspace('cad');
          onOpenDesignTab('paredes');
        },
      },
      {
        id: 'tab-base',
        group: 'Herramientas de diseño',
        label: 'Editar base posterior y encastres',
        hint: 'Diseño → Base y encastre',
        icon: <Wrench className="w-4 h-4" />,
        run: () => {
          onSwitchWorkspace('cad');
          onOpenDesignTab('base');
        },
      },
      {
        id: 'tab-acrylic',
        group: 'Herramientas de diseño',
        label: 'Editar acrílico frontal y retenedores',
        hint: 'Diseño → Acrílico',
        icon: <Layers className="w-4 h-4" />,
        run: () => {
          onSwitchWorkspace('cad');
          onOpenDesignTab('acrilico');
        },
      },
      {
        id: 'tab-led',
        group: 'Herramientas de diseño',
        label: 'Configurar módulos LED',
        hint: 'Diseño → LED',
        icon: <Sparkles className="w-4 h-4" />,
        run: () => {
          onSwitchWorkspace('cad');
          onOpenDesignTab('led');
        },
      },
      {
        id: 'sys-mixed',
        group: 'Sistemas de ensamblaje',
        label: 'Cambiar a Opción A · Mixto con tornillos',
        hint: 'Encastre perimetral + insertos térmicos',
        icon: <Wrench className="w-4 h-4" />,
        run: () => onSelectAssemblySystem('mixed-screws'),
      },
      {
        id: 'sys-snap',
        group: 'Sistemas de ensamblaje',
        label: 'Cambiar a Opción B · 100 % Snap-Fit',
        hint: 'Sin tornillos · pestañas elásticas ahusadas',
        icon: <Layers className="w-4 h-4" />,
        run: () => onSelectAssemblySystem('snap-fit'),
      },
      {
        id: 'sys-hybrid',
        group: 'Sistemas de ensamblaje',
        label: 'Cambiar a Opción C · Híbrido',
        hint: 'Guiado + Snap-Fit + tornillos de seguridad',
        icon: <Layers className="w-4 h-4" />,
        run: () => onSelectAssemblySystem('hybrid'),
      },
      {
        id: 'act-cal',
        group: 'Acciones',
        label: 'Abrir probetas de calibración FDM',
        hint: 'Ajustar holguras reales por impresora y filamento',
        icon: <FlaskConical className="w-4 h-4" />,
        run: onOpenCalibration,
      },
      ...(hasProject
        ? [
            {
              id: 'act-save',
              group: 'Acciones',
              label: 'Guardar respaldo del proyecto (.json)',
              hint: 'Descargar estado actual en disco',
              icon: <Save className="w-4 h-4" />,
              run: onSaveProject,
            },
          ]
        : []),
      ...(onToggleTheme
        ? [
            {
              id: 'act-theme',
              group: 'Acciones',
              label: theme === 'dark' ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro',
              hint: 'Alternar apariencia del estudio entre claro y oscuro',
              icon:
                theme === 'dark' ? (
                  <Sun className="w-4 h-4" />
                ) : (
                  <Moon className="w-4 h-4" />
                ),
              run: onToggleTheme,
            },
          ]
        : []),
      {
        id: 'act-license',
        group: 'Acciones',
        label: isTrial ? 'Ver estado de licencia y créditos diarios' : 'Ver estado de licencia',
        hint: isTrial
          ? `Versión de prueba · ${availableCreditsCount}/${totalProFeatures} disponibles`
          : 'Versión completa sin límites',
        icon: <ShieldCheck className="w-4 h-4" />,
        run: () => openLicenseModal('status'),
      },
      {
        id: 'act-about',
        group: 'Acciones',
        label: 'Acerca de, créditos y accesibilidad',
        hint: 'Alto contraste, movimiento reducido y privacidad local',
        icon: <Info className="w-4 h-4" />,
        run: onOpenAbout,
      },
      {
        id: 'act-reset',
        group: 'Acciones',
        label: 'Reiniciar proyecto y parámetros',
        hint: 'Volver a valores iniciales',
        icon: <RotateCcw className="w-4 h-4" />,
        run: onResetAll,
      },
      ...SAMPLE_DXFS.map((s) => ({
        id: `sample-${s.id}`,
        group: 'Diseños DXF de prueba',
        label: `Cargar ${s.label}`,
        hint: s.description,
        icon: <Box className="w-4 h-4" />,
        run: () => {
          onLoadSample(s.id);
          onSwitchWorkspace('cad');
        },
      })),
    ];
    return base;
  }, [
    hasProject,
    onLoadSample,
    onOpenAbout,
    onOpenCalibration,
    onOpenDesignTab,
    onResetAll,
    onSaveProject,
    onSelectAssemblySystem,
    onSwitchWorkspace,
    availableCreditsCount,
    isTrial,
    onToggleTheme,
    openLicenseModal,
    theme,
    totalProFeatures,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.hint.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  if (!open) return null;

  const execute = (item: CommandItem | undefined) => {
    if (!item) return;
    item.run();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-[2px] flex items-start justify-center pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Buscador de herramientas y acciones"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg bg-white border border-[rgba(15,23,42,0.14)] rounded-[12px] shadow-[0_24px_64px_rgba(15,23,42,0.22)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[rgba(15,23,42,0.08)]">
          <Search className="w-4 h-4 text-[#64748B] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter') {
                e.preventDefault();
                execute(filtered[activeIdx]);
              }
            }}
            placeholder="Buscar espacio, herramienta, DXF o acción..."
            className="flex-1 bg-transparent text-[13.5px] text-[#0F172A] placeholder:text-[#94A3B8] outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="text-[11px] font-mono text-[#64748B] hover:text-[#0F172A] cursor-pointer"
          >
            Esc
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto py-1.5">
          {filtered.length === 0 ? (
            <div className="px-4 py-8 text-center text-[12.5px] text-[#64748B]">
              No hay coincidencias para «{query}».
            </div>
          ) : (
            filtered.map((item, idx) => {
              const showGroup = idx === 0 || filtered[idx - 1].group !== item.group;
              const isActive = idx === activeIdx;
              return (
                <React.Fragment key={item.id}>
                  {showGroup && (
                    <div className="px-4 pt-2.5 pb-1 text-[10.5px] font-semibold text-[#64748B]">
                      {item.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIdx(idx)}
                    onClick={() => execute(item)}
                    className={`w-full px-4 py-2 text-left flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                      isActive ? 'bg-[#F4F5F7] text-[#0F172A]' : 'text-[#334155]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className={isActive ? 'text-[#0B5CAD]' : 'text-[#64748B]'}>
                        {item.icon}
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-medium truncate">{item.label}</div>
                        <div className="text-[11px] text-[#64748B] truncate">{item.hint}</div>
                      </div>
                    </div>
                    {isActive && <ArrowRight className="w-3.5 h-3.5 text-[#0B5CAD] shrink-0" />}
                  </button>
                </React.Fragment>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
