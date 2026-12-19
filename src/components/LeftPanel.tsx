import React, { useRef } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  FileCode2,
  Layers,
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
        ? `${(generated.bodyMesh.volumeMm3 / 1000).toFixed(1)} cm³ · STL`
        : 'Sin generar',
      swatch: 'bg-[#64748b]',
    },
    {
      id: 'base',
      label: 'Base posterior',
      meta: generated?.baseMesh
        ? `${(generated.baseMesh.volumeMm3 / 1000).toFixed(1)} cm³ · STL`
        : 'Sin generar',
      swatch: 'bg-[#3b82f6]',
    },
    {
      id: 'acrilico',
      label: 'Acrílico frontal (Ref.)',
      meta: generated ? `${generated.acrylicAreaMm2.toFixed(0)} mm² · DXF` : 'Solo DXF',
      swatch: 'bg-[#e2e8f0]',
    },
    ...(generated?.retainerMesh && generated.retainerPartName
      ? [
          {
            id: 'retenedor' as ComponentId,
            label:
              generated.retainerPartName === 'RETENEDOR'
                ? 'Aro Retenedor (XY)'
                : 'Retenedores Aux. (XY)',
            meta: `${(generated.retainerMesh.volumeMm3 / 1000).toFixed(1)} cm³ · STL`,
            swatch: 'bg-[#10b981]',
          },
        ]
      : []),
    ...(isSnapLike
      ? [
          {
            id: 'pestanas' as ComponentId,
            label: 'Pestañas Snap-Fit (Base)',
            meta: generated ? `${generated.snapTabs.length} uds. ahusadas` : '0 uds.',
            swatch: 'bg-[#22d3ee]',
          },
          {
            id: 'alojamientos' as ComponentId,
            label: 'Alojamientos (Cuerpo)',
            meta: generated ? `${generated.snapTabs.length} cavidades` : '0 uds.',
            swatch: 'bg-[#c084fc]',
          },
          ...(generated && generated.acrylicRetainers.length > 0 && !generated.retainerMesh
            ? [
                {
                  id: 'retenedores' as ComponentId,
                  label: 'Retenedores Acrílico',
                  meta: `${generated.acrylicRetainers.length} clips integrados`,
                  swatch: 'bg-[#f59e0b]',
                },
              ]
            : []),
          {
            id: 'guiado' as ComponentId,
            label: 'Guiado escalonado',
            meta: params.guideEnabled ? `prof. ${params.guideDepthMm.toFixed(1)} mm` : 'Desactivado',
            swatch: 'bg-[#38bdf8]',
          },
          {
            id: 'liberacion' as ComponentId,
            label: 'Puntos liberación',
            meta: generated ? `${generated.releasePoints.length} accesos` : '0 uds.',
            swatch: 'bg-[#fb7185]',
          },
        ]
      : []),
    ...(isScrewedLike
      ? [
          {
            id: 'tornillos' as ComponentId,
            label: params.assemblySystem === 'hybrid' ? 'Tornillos seguridad' : 'Tornillería',
            meta: generated ? `${generated.screws.length} × ${params.screwStandard}` : '0 uds.',
            swatch: 'bg-[#94a3b8]',
          },
        ]
      : []),
    ...(params.environmentMode !== 'interior' || params.gasketType !== 'none'
      ? [
          {
            id: 'sellado' as ComponentId,
            label: 'Sellado / Drenaje',
            meta:
              params.environmentMode === 'exterior-rain'
                ? `${params.drainageSlotCount} dren. · no IP65`
                : params.gasketType,
            swatch: 'bg-[#14b8a6]',
          },
        ]
      : []),
    {
      id: 'leds',
      label: 'Módulos LED',
      meta: generated
        ? `${generated.leds.length} uds. · ${generated.ledTotalPowerW.toFixed(2)} W`
        : '0 uds.',
      swatch: 'bg-[#facc15]',
    },
  ];

  return (
    <aside className="w-full lg:w-72 bg-[#121A33]/92 mp-pixel-edge border-r border-[rgba(148,163,184,0.18)] flex flex-col shrink-0 overflow-hidden select-none">
      <div className="px-3 py-2.5 border-b border-[rgba(148,163,184,0.18)] flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-wider uppercase text-[#94a3b8]">
          Proyecto y Componentes
        </span>
        {dxfResult && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Volver a importar archivo DXF"
              className="p-1 rounded hover:bg-[#232832] text-[#94a3b8] hover:text-[#F8FAFC] cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onDeleteProject}
              title="Eliminar proyecto actual"
              className="p-1 rounded hover:bg-rose-950/50 text-[#94a3b8] hover:text-rose-400 cursor-pointer"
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

      <div className="p-3 border-b border-[rgba(148,163,184,0.18)]">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="w-full py-2 px-3 rounded mp-gradient-btn text-white text-[12px] font-semibold tracking-wide flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          <span>IMPORTAR DXF</span>
        </button>

        {dxfResult && (
          <div className="mt-2.5 p-2 rounded bg-[#0B1020] border border-[rgba(148,163,184,0.16)] flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5 text-[11px] text-[#F8FAFC] font-medium truncate">
              <FileCode2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
              <span className="truncate" title={dxfResult.fileName}>
                {dxfResult.fileName}
              </span>
            </div>

            <div className="flex items-center justify-between gap-2 text-[10px] text-[#8b96a8]">
              <span>Unidades DXF:</span>
              <select
                value={params.unitOverride}
                onChange={(e) => onUnitChange(e.target.value as DxfUnitCode)}
                className="bg-[#1b1f26] border border-[#2d333f] rounded px-1.5 py-0.5 text-[10px] text-[#dbe4f0] outline-none cursor-pointer"
              >
                {(Object.keys(UNIT_LABELS) as DxfUnitCode[]).map((u) => (
                  <option key={u} value={u}>
                    {u === 'unknown' ? 'Sin definir (mm)' : u}
                    {dxfResult.detectedUnit === u ? ' (detectada)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between text-[10px] font-mono text-[#94A3B8]">
              <span>Dibujo:</span>
              <span>
                {dxfResult.overallBBox.width.toFixed(1)} × {dxfResult.overallBBox.height.toFixed(1)} mm
              </span>
            </div>

            {dxfResult.openChains.length > 0 && (
              <div className="mt-1 p-1.5 rounded bg-amber-950/35 border border-amber-700/50 text-amber-200 text-[10px] flex flex-col gap-1">
                <div className="flex items-center gap-1 font-medium">
                  <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
                  <span>{dxfResult.openChains.length} contorno(s) abierto(s)</span>
                </div>
                <button
                  type="button"
                  onClick={() => onRepairSmallGaps(0.5)}
                  className="text-left underline text-amber-300 hover:text-amber-100 cursor-pointer"
                >
                  Cerrar brechas ≤ 0.5 mm
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Letras detectadas */}
      <div className="flex-1 overflow-y-auto flex flex-col divide-y divide-[#232830]">
        <div className="p-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8490a3]">
              Letras detectadas ({dxfResult?.letters.length ?? 0})
            </span>
          </div>

          {!dxfResult ? (
            <p className="text-[11px] text-[#6a7688] leading-relaxed">
              Importa un archivo DXF 2D (CorelDRAW / AutoCAD) o selecciona un DXF de prueba arriba.
            </p>
          ) : dxfResult.letters.length === 0 ? (
            <p className="text-[11px] text-rose-400 leading-relaxed">
              No se detectaron contornos cerrados válidos. Revisa las advertencias en el visor 2D.
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              {dxfResult.letters.map((letter) => {
                const active = letter.id === selectedLetterId;
                return (
                  <button
                    key={letter.id}
                    type="button"
                    onClick={() => onSelectLetter(letter.id)}
                    className={`w-full text-left px-2.5 py-1.5 rounded border text-[11px] transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#7B61FF]/20 border-[#38BDF8]/70 text-[#F8FAFC]'
                        : 'bg-[#0B1020]/70 border-[rgba(148,163,184,0.16)] text-[#a7b2c2] hover:border-[#37404f]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="font-medium truncate">{letter.name}</span>
                      <span className="text-[10px] font-mono text-[#7c8aa0] shrink-0">
                        {letter.bbox.width.toFixed(0)}×{letter.bbox.height.toFixed(0)}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Componentes generados */}
        <div className="p-3">
          <div className="flex items-center gap-1.5 mb-2">
            <Layers className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8490a3]">
              Componentes del conjunto
            </span>
          </div>

          <div className="flex flex-col gap-1">
            {componentRows.map((comp) => {
              const isVisible = visibility[comp.id];
              const isSelected = selectedComponent === comp.id;

              return (
                <div
                  key={comp.id}
                  className={`flex items-center justify-between gap-1.5 px-2 py-1.5 rounded border text-[11px] transition-colors ${
                    isSelected
                      ? 'bg-[#7B61FF]/16 border-[#38BDF8]/70/60'
                      : 'bg-[#0B1020]/60 border-[rgba(148,163,184,0.16)] hover:border-[#343c4a]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectComponent(isSelected ? null : comp.id)}
                    className="flex items-center gap-2 text-left flex-1 min-w-0 cursor-pointer"
                  >
                    <span className={`w-2.5 h-2.5 rounded-sm shrink-0 ${comp.swatch}`} />
                    <div className="flex flex-col min-w-0">
                      <span className="text-[#dce4ef] font-medium truncate">{comp.label}</span>
                      <span className="text-[10px] font-mono text-[#768295] truncate">{comp.meta}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onToggleVisibility(comp.id)}
                    title={isVisible ? 'Ocultar componente' : 'Mostrar componente'}
                    className="p-1 rounded hover:bg-[#232832] text-[#8d99ab] hover:text-[#F8FAFC] cursor-pointer"
                  >
                    {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5 opacity-45" />}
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
