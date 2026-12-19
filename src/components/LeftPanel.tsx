import React, { useRef } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  FileCode2,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  ComponentId,
  ComponentVisibility,
  CorporeoParams,
  DxfParseResult,
  DxfUnitCode,
  GeneratedLetterResult,
} from '../types/corporeo';
import { UNIT_LABELS } from '../types/defaults';

interface LeftPanelProps {
  dxfResult: DxfParseResult | null;
  params: CorporeoParams;
  selectedLetterId: string | null;
  selectedComponent: ComponentId | null;
  visibility: ComponentVisibility;
  generated: GeneratedLetterResult | null;
  onImportDxfFile: (file: File) => void;
  onUnitChange: (unit: DxfUnitCode) => void;
  onRepairSmallGaps: (maxGapMm: number) => void;
  onSelectLetter: (letterId: string) => void;
  onSelectComponent: (component: ComponentId | null) => void;
  onToggleVisibility: (component: ComponentId) => void;
  onDeleteProject: () => void;
}

export const LeftPanel: React.FC<LeftPanelProps> = ({
  dxfResult,
  params,
  selectedLetterId,
  selectedComponent,
  visibility,
  generated,
  onImportDxfFile,
  onUnitChange,
  onRepairSmallGaps,
  onSelectLetter,
  onSelectComponent,
  onToggleVisibility,
  onDeleteProject,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isSnapLike = params.assemblySystem === 'snap-fit' || params.assemblySystem === 'hybrid';
  const isScrewedLike =
    params.assemblySystem === 'mixed-screws' || params.assemblySystem === 'hybrid';

  const componentRows: Array<{
    id: ComponentId;
    label: string;
    meta: string;
    swatch: string;
  }> = [
    {
      id: 'cuerpo',
      label: 'Cuerpo perimetral',
      meta: generated?.bodyMesh
        ? `${(generated.bodyMesh.volumeMm3 / 1000).toFixed(1)} cm³`
        : 'Sin generar',
      swatch: 'bg-[#475569]',
    },
    {
      id: 'base',
      label: 'Base posterior',
      meta: generated?.baseMesh
        ? `${(generated.baseMesh.volumeMm3 / 1000).toFixed(1)} cm³`
        : 'Sin generar',
      swatch: 'bg-[#0B5CAD]',
    },
    {
      id: 'acrilico',
      label: 'Acrílico frontal',
      meta: generated ? `${generated.acrylicAreaMm2.toFixed(0)} mm²` : 'Referencia DXF',
      swatch: 'bg-[#CBD5E1] ring-1 ring-slate-400',
    },
    ...(generated?.retainerMesh && generated.retainerPartName
      ? [
          {
            id: 'retenedor' as ComponentId,
            label:
              generated.retainerPartName === 'RETENEDOR'
                ? 'Aro retenedor XY'
                : 'Retenedores aux. XY',
            meta: `${(generated.retainerMesh.volumeMm3 / 1000).toFixed(1)} cm³`,
            swatch: 'bg-[#0F766E]',
          },
        ]
      : []),
    ...(isSnapLike
      ? [
          {
            id: 'pestanas' as ComponentId,
            label: 'Pestañas Snap-Fit',
            meta: generated ? `${generated.snapTabs.length} uds.` : '0 uds.',
            swatch: 'bg-[#0284C7]',
          },
          {
            id: 'alojamientos' as ComponentId,
            label: 'Alojamientos en cuerpo',
            meta: generated ? `${generated.snapTabs.length} cavidades` : '0 uds.',
            swatch: 'bg-[#7C3AED]',
          },
          ...(generated && generated.acrylicRetainers.length > 0 && !generated.retainerMesh
            ? [
                {
                  id: 'retenedores' as ComponentId,
                  label: 'Retenedores acrílico',
                  meta: `${generated.acrylicRetainers.length} clips`,
                  swatch: 'bg-[#D97706]',
                },
              ]
            : []),
          {
            id: 'guiado' as ComponentId,
            label: 'Guiado escalonado',
            meta: params.guideEnabled ? `${params.guideDepthMm.toFixed(1)} mm` : 'Inactivo',
            swatch: 'bg-[#0EA5E9]',
          },
          {
            id: 'liberacion' as ComponentId,
            label: 'Puntos de liberación',
            meta: generated ? `${generated.releasePoints.length} accesos` : '0 uds.',
            swatch: 'bg-[#E11D48]',
          },
        ]
      : []),
    ...(isScrewedLike
      ? [
          {
            id: 'tornillos' as ComponentId,
            label: params.assemblySystem === 'hybrid' ? 'Tornillos seguridad' : 'Tornillería',
            meta: generated ? `${generated.screws.length} × ${params.screwStandard}` : '0 uds.',
            swatch: 'bg-[#64748B]',
          },
        ]
      : []),
    ...(params.environmentMode !== 'interior' || params.gasketType !== 'none'
      ? [
          {
            id: 'sellado' as ComponentId,
            label: 'Sellado y drenaje',
            meta:
              params.environmentMode === 'exterior-rain'
                ? `${params.drainageSlotCount} drenajes`
                : params.gasketType,
            swatch: 'bg-[#0D9488]',
          },
        ]
      : []),
    {
      id: 'leds',
      label: 'Módulos LED',
      meta: generated
        ? `${generated.leds.length} uds. · ${generated.ledTotalPowerW.toFixed(1)} W`
        : '0 uds.',
      swatch: 'bg-[#EAB308]',
    },
  ];

  return (
    <aside className="w-full lg:w-[264px] bg-white border-r border-[rgba(15,23,42,0.09)] flex flex-col shrink-0 overflow-hidden select-none">
      <div className="px-4 py-3 border-b border-[rgba(15,23,42,0.08)] flex items-center justify-between">
        <span className="text-[12px] font-semibold text-[#0F172A]">Estructura</span>
        {dxfResult && (
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Reemplazar archivo DXF"
              aria-label="Reemplazar archivo DXF"
              className="p-1.5 rounded-[6px] hover:bg-[#F4F5F7] text-[#64748B] hover:text-[#0F172A] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDeleteProject}
              title="Quitar diseño actual"
              aria-label="Quitar diseño actual"
              className="p-1.5 rounded-[6px] hover:bg-[#FFF1F2] text-[#64748B] hover:text-[#BE123C] cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".dxf"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportDxfFile(f);
          e.target.value = '';
        }}
      />

      <div className="px-4 py-3 border-b border-[rgba(15,23,42,0.08)] space-y-2.5">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full h-9 rounded-[8px] st-btn-accent text-[12.5px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          <span>Importar DXF</span>
        </button>

        {dxfResult && (
          <div className="space-y-1.5 pt-1 text-[11.5px]">
            <div className="flex items-center gap-1.5 text-[#0F172A] font-medium truncate">
              <FileCode2 className="w-3.5 h-3.5 text-[#0B5CAD] shrink-0" />
              <span className="truncate" title={dxfResult.fileName}>
                {dxfResult.fileName}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-[#64748B]">
              <span>Unidades</span>
              <select
                value={params.unitOverride}
                onChange={(e) => onUnitChange(e.target.value as DxfUnitCode)}
                className="bg-[#F8FAFC] border border-[rgba(15,23,42,0.14)] rounded-[6px] px-1.5 py-0.5 text-[11px] text-[#0F172A] outline-none cursor-pointer"
              >
                {(Object.keys(UNIT_LABELS) as DxfUnitCode[]).map((u) => (
                  <option key={u} value={u}>
                    {u === 'unknown' ? 'Sin definir (mm)' : u}
                    {dxfResult.detectedUnit === u ? ' (auto)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between text-[#64748B]">
              <span>Contorno</span>
              <span className="font-mono tabular-nums text-[#334155]">
                {dxfResult.overallBBox.width.toFixed(0)} × {dxfResult.overallBBox.height.toFixed(0)} mm
              </span>
            </div>

            {dxfResult.openChains.length > 0 && (
              <div className="mt-1 p-2 rounded-[7px] bg-[#FFFBEB] border border-[#FCD34D] text-[#92400E] text-[11px] space-y-1">
                <div className="flex items-center gap-1.5 font-medium">
                  <AlertTriangle className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                  <span>{dxfResult.openChains.length} contorno(s) abierto(s)</span>
                </div>
                <button
                  type="button"
                  onClick={() => onRepairSmallGaps(0.5)}
                  className="text-left underline font-medium hover:text-[#78350F] cursor-pointer"
                >
                  Cerrar brechas ≤ 0.5 mm
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Hierarchical Tree: Letters & Components */}
      <div className="flex-1 overflow-y-auto divide-y divide-[rgba(15,23,42,0.08)]">
        <div className="px-3 py-3 space-y-1.5">
          <div className="px-1 flex items-center justify-between text-[11px] font-semibold text-[#64748B]">
            <span>Letras y trazos</span>
            <span className="font-mono tabular-nums">{dxfResult?.letters.length ?? 0}</span>
          </div>

          {!dxfResult ? (
            <p className="px-1 text-[11.5px] text-[#64748B] leading-relaxed">
              Cargá un DXF 2D o elegí una muestra desde «Proyecto».
            </p>
          ) : dxfResult.letters.length === 0 ? (
            <p className="px-1 text-[11.5px] text-[#BE123C] leading-relaxed">
              No se detectaron contornos cerrados válidos.
            </p>
          ) : (
            <div className="space-y-0.5">
              {dxfResult.letters.map((letter) => {
                const active = letter.id === selectedLetterId;
                return (
                  <button
                    key={letter.id}
                    type="button"
                    onClick={() => onSelectLetter(letter.id)}
                    className={`w-full text-left px-2.5 py-2 rounded-[7px] text-[12px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#EEF4FB] text-[#0B5CAD] font-semibold'
                        : 'text-[#334155] hover:bg-[#F4F5F7]'
                    }`}
                  >
                    <span className="truncate">{letter.name}</span>
                    <span className="text-[10.5px] font-mono tabular-nums text-[#64748B] shrink-0">
                      {letter.bbox.width.toFixed(0)}×{letter.bbox.height.toFixed(0)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="px-3 py-3 space-y-1.5">
          <div className="px-1 text-[11px] font-semibold text-[#64748B]">
            Componentes
          </div>

          <div className="space-y-0.5">
            {componentRows.map((comp) => {
              const isVisible = visibility[comp.id];
              const isSelected = selectedComponent === comp.id;

              return (
                <div
                  key={comp.id}
                  className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded-[7px] transition-colors ${
                    isSelected ? 'bg-[#EEF4FB]' : 'hover:bg-[#F4F5F7]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectComponent(isSelected ? null : comp.id)}
                    className="flex items-center gap-2.5 text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <span className={`w-2.5 h-2.5 rounded-[2px] shrink-0 ${comp.swatch}`} />
                    <div className="flex flex-col min-w-0">
                      <span
                        className={`text-[12px] truncate ${
                          isSelected ? 'text-[#0B5CAD] font-semibold' : 'text-[#1E293B] font-medium'
                        }`}
                      >
                        {comp.label}
                      </span>
                      <span className="text-[10.5px] font-mono tabular-nums text-[#64748B] truncate">
                        {comp.meta}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleVisibility(comp.id)}
                    title={isVisible ? 'Ocultar componente' : 'Mostrar componente'}
                    aria-label={isVisible ? `Ocultar ${comp.label}` : `Mostrar ${comp.label}`}
                    className="p-1.5 rounded-[6px] hover:bg-black/5 text-[#64748B] hover:text-[#0F172A] cursor-pointer shrink-0"
                  >
                    {isVisible ? (
                      <Eye className="w-3.5 h-3.5" />
                    ) : (
                      <EyeOff className="w-3.5 h-3.5 opacity-45" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
};
