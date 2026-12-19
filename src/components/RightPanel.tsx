import React, { useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  ChevronUp,
  Cpu,
  Droplets,
  Layers,
  ShieldPlus,
  Wrench,
} from 'lucide-react';
import type {
  AcrylicRetentionMode,
  AssemblySystem,
  CableExitZone,
  CombinedManufacturingProfile,
  ComponentId,
  CorporeoParams,
  DxfParseResult,
  EnvironmentProtectionMode,
  FasteningMode,
  GasketType,
  GeneratedLetterResult,
  LedOrientation,
  RightTabId,
  ScrewStandard,
} from '../types/corporeo';
import { LED_MODULE_PRESETS, SCREW_PRESETS } from '../types/defaults';
import { AssemblySystemSelector } from './AssemblySystemSelector';
import { ManufacturingConfigPanel } from './ManufacturingConfigPanel';
import { SlicerExportPanel } from './SlicerExportPanel';
import { NumericField } from './ui/NumericField';
import { ValidationPanel } from './ValidationPanel';

interface RightPanelProps {
  activeTab: RightTabId;
  params: CorporeoParams;
  dxfResult: DxfParseResult | null;
  generated: GeneratedLetterResult | null;
  combinedProfiles: CombinedManufacturingProfile[];
  isExportingAll: boolean;
  selectedComponent?: ComponentId | null;
  onTabChange: (tab: RightTabId) => void;
  onUpdateParams: (patch: Partial<CorporeoParams>) => void;
  onProfilesChange: (next: CombinedManufacturingProfile[]) => void;
  onSelectAssemblySystem: (sys: AssemblySystem) => void;
  onOpenCalibration: () => void;
  onOpenManufacturing?: () => void;
  onExportBodyStl: () => void;
  onExportBaseStl: () => void;
  onExportRetainerStl: () => void;
  onExportAcrylicDxf: () => void;
  onExport3mf: () => void;
  onExportHardwareTxt: () => void;
  onExportLetterZip: () => void;
  onExportFullProjectZip: () => void;
  onExportAllLettersZip: () => void;
  onOpenInSlicer: (slicer: 'Bambu Studio' | 'OrcaSlicer') => Promise<string | null>;
}

const DESIGN_TABS: Array<{ id: RightTabId; label: string }> = [
  { id: 'geometria', label: 'Geometría' },
  { id: 'paredes', label: 'Paredes' },
  { id: 'base', label: 'Encastre' },
  { id: 'acrilico', label: 'Acrílico' },
  { id: 'led', label: 'LED' },
];

const COMPONENT_LABELS: Partial<Record<ComponentId, string>> = {
  cuerpo: 'Cuerpo perimetral',
  base: 'Base posterior',
  acrilico: 'Acrílico frontal',
  retenedor: 'Aro retenedor XY',
  retenedores: 'Retenedores acrílico',
  pestanas: 'Pestañas Snap-Fit',
  alojamientos: 'Alojamientos Snap-Fit',
  guiado: 'Guiado escalonado',
  liberacion: 'Acceso de liberación',
  sellado: 'Sellado perimetral',
  tornillos: 'Tornillería',
  leds: 'Módulos LED',
};

const SELECT_CLS =
  'bg-white border border-[rgba(15,23,42,0.14)] rounded-[7px] px-2.5 py-1.5 text-[12px] text-[#0F172A] outline-none focus:border-[#0B5CAD] focus:ring-2 focus:ring-[#0B5CAD]/15 transition-colors';

const SECTION_BOX_CLS =
  'p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.08)] flex flex-col gap-2';

export const RightPanel: React.FC<RightPanelProps> = ({
  activeTab,
  params,
  dxfResult,
  generated,
  combinedProfiles,
  isExportingAll,
  selectedComponent,
  onTabChange,
  onUpdateParams,
  onProfilesChange,
  onSelectAssemblySystem,
  onOpenCalibration,
  onOpenManufacturing,
  onExportBodyStl,
  onExportBaseStl,
  onExportRetainerStl,
  onExportAcrylicDxf,
  onExport3mf,
  onExportHardwareTxt,
  onExportLetterZip,
  onExportFullProjectZip,
  onExportAllLettersZip,
  onOpenInSlicer,
}) => {
  const [showSystemCards, setShowSystemCards] = useState(false);
  const [showProtectionInLed, setShowProtectionInLed] = useState(false);
  const isSnapLike = params.assemblySystem === 'snap-fit' || params.assemblySystem === 'hybrid';
  const isScrewedLike =
    params.assemblySystem === 'mixed-screws' || params.assemblySystem === 'hybrid';

  const activeLetter =
    dxfResult?.letters.find((l) => l.id === generated?.letterId) ?? dxfResult?.letters[0];
  const aspectRatio =
    activeLetter && activeLetter.bbox.height > 0
      ? activeLetter.bbox.width / activeLetter.bbox.height
      : 0.8;

  const currentWidth = generated?.bbox2D.width ?? activeLetter?.bbox.width ?? 0;
  const currentHeight =
    generated?.bbox2D.height ?? activeLetter?.bbox.height ?? params.targetHeightMm;

  const isLegacySecondaryTab =
    activeTab === 'proteccion' || activeTab === 'material' || activeTab === 'exportacion';

  return (
    <aside className="w-full lg:w-[328px] xl:w-[348px] bg-white border-l border-[rgba(15,23,42,0.09)] flex flex-col shrink-0 overflow-hidden select-none text-[#0F172A]">
      {/* Compact 3-option constructive system switcher */}
      <div className="bg-[#F8FAFC] border-b border-[rgba(15,23,42,0.08)] px-3 py-2.5 flex flex-col gap-2 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-[#475569]">Sistema constructivo</span>
          <button
            type="button"
            onClick={() => setShowSystemCards((v) => !v)}
            className="text-[11px] font-medium text-[#0B5CAD] hover:underline flex items-center gap-0.5 cursor-pointer"
          >
            <span>{showSystemCards ? 'Ocultar' : 'Esquemas'}</span>
            {showSystemCards ? (
              <ChevronUp className="w-3 h-3" />
            ) : (
              <ChevronDown className="w-3 h-3" />
            )}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              {
                id: 'mixed-screws' as AssemblySystem,
                label: 'A · Mixto',
                icon: <Wrench className="w-3 h-3 shrink-0" />,
              },
              {
                id: 'snap-fit' as AssemblySystem,
                label: 'B · Snap',
                icon: <Layers className="w-3 h-3 shrink-0" />,
              },
              {
                id: 'hybrid' as AssemblySystem,
                label: 'C · Híbrido',
                icon: <ShieldPlus className="w-3 h-3 shrink-0" />,
              },
            ] as const
          ).map((opt) => {
            const active = params.assemblySystem === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectAssemblySystem(opt.id)}
                className={`px-2 py-1.5 rounded-[7px] border text-[11px] font-medium flex items-center justify-center gap-1 transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#0F172A] border-[#0F172A] text-white'
                    : 'bg-white border-[rgba(15,23,42,0.12)] text-[#475569] hover:text-[#0F172A] hover:border-[rgba(15,23,42,0.24)]'
                }`}
              >
                <span className={active ? 'text-[#7DD3FC]' : 'text-[#64748B]'}>{opt.icon}</span>
                <span className="truncate">{opt.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {showSystemCards && (
        <div className="max-h-72 overflow-y-auto shrink-0 border-b border-[rgba(15,23,42,0.08)]">
          <AssemblySystemSelector value={params.assemblySystem} onChange={onSelectAssemblySystem} />
        </div>
      )}

      {/* Contextual editing cue when a component is selected */}
      {selectedComponent && (
        <div className="px-3 py-1.5 bg-[#EFF6FF] border-b border-[#BFDBFE]/80 text-[11px] text-[#0B5CAD] flex items-center justify-between gap-2 shrink-0">
          <span className="truncate">
            Editando:{' '}
            <strong className="font-semibold">
              {COMPONENT_LABELS[selectedComponent] ?? selectedComponent}
            </strong>
          </span>
        </div>
      )}

      {/* 5 clean underline design tabs */}
      <div
        role="tablist"
        aria-label="Propiedades del diseño"
        className="flex items-center border-b border-[rgba(15,23,42,0.09)] px-1 bg-white shrink-0 overflow-x-auto no-scrollbar"
      >
        {DESIGN_TABS.map((tab) => {
          const active = tab.id === activeTab || (tab.id === 'led' && activeTab === 'proteccion');
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onTabChange(tab.id)}
              className={`relative flex-1 min-w-0 py-2.5 px-1.5 text-[11.5px] whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'font-semibold text-[#0F172A]'
                  : 'font-medium text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              {tab.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 left-1 right-1 h-[2px] bg-[#0B5CAD]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Legacy secondary tab strip notice */}
      {isLegacySecondaryTab && activeTab !== 'proteccion' && (
        <div className="px-3 py-2 bg-[#F8FAFC] border-b border-[rgba(15,23,42,0.08)] flex items-center justify-between gap-2 text-[11px]">
          <span className="text-[#475569] font-medium">
            {activeTab === 'material' ? 'Perfil y material FDM' : 'Validación y exportación'}
          </span>
          {onOpenManufacturing && (
            <button
              type="button"
              onClick={onOpenManufacturing}
              className="text-[#0B5CAD] font-semibold hover:underline flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <span>Abrir Fabricación</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>
      )}

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto px-3.5 py-3 flex flex-col gap-2.5">
        {activeTab === 'geometria' && (
          <div className="flex flex-col gap-2.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Dimensiones generales
            </h2>

            <div className="flex flex-col gap-1 pb-2 border-b border-[rgba(15,23,42,0.07)]">
              <label className="text-[11.5px] font-medium text-[#334155]">Modo de escala</label>
              <select
                value={params.scaleMode}
                onChange={(e) =>
                  onUpdateParams({ scaleMode: e.target.value as 'targetHeight' | 'native' })
                }
                className={SELECT_CLS}
              >
                <option value="targetHeight">Altura de referencia (proporcional)</option>
                <option value="native">Escala 1:1 directa del DXF</option>
              </select>
            </div>

            <NumericField
              label="Altura de letra"
              value={params.scaleMode === 'targetHeight' ? params.targetHeightMm : currentHeight}
              min={20}
              max={1000}
              step={1}
              slider
              disabled={params.scaleMode === 'native'}
              hint="Mantiene la proporción exacta del DXF original."
              onChange={(v) => onUpdateParams({ targetHeightMm: v })}
            />

            <NumericField
              label="Ancho de letra (proporcional)"
              value={currentWidth}
              min={5}
              max={1500}
              step={1}
              disabled={params.scaleMode === 'native' || !activeLetter}
              onChange={(newW) => {
                if (aspectRatio > 0.01) {
                  onUpdateParams({ targetHeightMm: Math.max(20, newW / aspectRatio) });
                }
              }}
            />

            <NumericField
              label="Profundidad total"
              value={params.totalDepthMm}
              min={12}
              max={120}
              step={0.5}
              slider
              onChange={(v) => onUpdateParams({ totalDepthMm: v })}
            />

            <div className="flex items-center justify-between text-[11.5px] py-2 px-2.5 rounded-[7px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.08)]">
              <span className="text-[#475569]">Profundidad útil cavidad</span>
              <span className="font-mono font-semibold tabular-nums text-[#0B5CAD]">
                {(generated?.cavityDepthMm ?? 0).toFixed(1)} mm
              </span>
            </div>

            <NumericField
              label="Resolución curvas (seg/360°)"
              value={params.curveResolution}
              unit="seg"
              min={12}
              max={96}
              step={4}
              slider
              onChange={(v) => onUpdateParams({ curveResolution: Math.round(v) })}
            />

            <NumericField
              label="Radio mínimo de geometría"
              value={params.minGeometryRadiusMm}
              min={0.1}
              max={3.0}
              step={0.1}
              onChange={(v) => onUpdateParams({ minGeometryRadiusMm: v })}
            />
          </div>
        )}

        {activeTab === 'paredes' && (
          <div className="flex flex-col gap-2.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Paredes y contornos
            </h2>

            <NumericField
              label="Espesor de pared (fleje)"
              value={params.wallThicknessMm}
              min={0.8}
              max={8}
              step={0.2}
              slider
              hint="Recomendado ≥ 2.4 mm para alojamientos Snap-Fit o insertos térmicos."
              onChange={(v) => onUpdateParams({ wallThicknessMm: v })}
            />

            <NumericField
              label="Tolerancia de costura DXF"
              value={params.snapToleranceMm}
              min={0.005}
              max={1.0}
              step={0.01}
              onChange={(v) => onUpdateParams({ snapToleranceMm: v })}
            />

            <NumericField
              label="Ancho de extrusión real"
              value={params.extrusionWidthMm}
              min={0.25}
              max={1.2}
              step={0.05}
              onChange={(v) => onUpdateParams({ extrusionWidthMm: v })}
            />

            <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.08)] text-[11px] font-mono tabular-nums text-[#475569] flex flex-col gap-1">
              <div className="flex justify-between">
                <span>Pared / extrusión</span>
                <span className="font-semibold text-[#0F172A]">
                  {(params.wallThicknessMm / Math.max(0.2, params.extrusionWidthMm)).toFixed(1)}{' '}
                  líneas
                </span>
              </div>
              <div className="flex justify-between">
                <span>Pared mín. tras cavidad</span>
                <span className="font-semibold text-[#0F172A]">
                  {Math.max(0, params.wallThicknessMm - params.snapPocketDepthMm).toFixed(2)} mm
                </span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'base' && (
          <div className="flex flex-col gap-2.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              {params.assemblySystem === 'hybrid'
                ? 'Base · Guiado, Snap-Fit y seguridad'
                : isSnapLike
                  ? 'Base · Guiado y Snap-Fit ahusado'
                  : 'Base · Encastre y tornillos'}
            </h2>

            <NumericField
              label="Espesor de base"
              value={params.baseThicknessMm}
              min={1.2}
              max={8}
              step={0.25}
              slider
              onChange={(v) => onUpdateParams({ baseThicknessMm: v })}
            />

            {isSnapLike && (
              <div className={SECTION_BOX_CLS}>
                <label className="flex items-center justify-between text-[11.5px] font-semibold text-[#0F172A] cursor-pointer">
                  <span>Guiado escalonado (machihembrado)</span>
                  <input
                    type="checkbox"
                    checked={params.guideEnabled}
                    onChange={(e) => onUpdateParams({ guideEnabled: e.target.checked })}
                    className="accent-[#0B5CAD]"
                  />
                </label>
                {params.guideEnabled && (
                  <>
                    <NumericField
                      label="Profundidad de guía"
                      value={params.guideDepthMm}
                      min={1.0}
                      max={6.0}
                      step={0.2}
                      onChange={(v) => onUpdateParams({ guideDepthMm: v })}
                    />
                    <NumericField
                      label="Chaflán de entrada (45°)"
                      value={params.guideChamferMm}
                      min={0.0}
                      max={1.5}
                      step={0.1}
                      onChange={(v) => onUpdateParams({ guideChamferMm: v })}
                    />
                    <NumericField
                      label="Holgura lateral guía"
                      value={params.guideLateralClearanceMm}
                      min={0.05}
                      max={0.8}
                      step={0.05}
                      onChange={(v) => onUpdateParams({ guideLateralClearanceMm: v })}
                    />
                    <NumericField
                      label="Holgura axial guía"
                      value={params.guideAxialClearanceMm}
                      min={0.0}
                      max={0.6}
                      step={0.05}
                      onChange={(v) => onUpdateParams({ guideAxialClearanceMm: v })}
                    />
                    <NumericField
                      label="Ranura alivio pata elefante"
                      value={params.guideReliefGrooveMm}
                      min={0.0}
                      max={1.0}
                      step={0.05}
                      onChange={(v) => onUpdateParams({ guideReliefGrooveMm: v })}
                    />
                  </>
                )}
              </div>
            )}

            {isSnapLike && (
              <div className={SECTION_BOX_CLS}>
                <div className="flex items-center justify-between text-[11.5px] font-semibold text-[#0F172A]">
                  <span>Pestañas Snap-Fit ahusadas</span>
                  <span className="font-mono text-[11px] tabular-nums text-[#0B5CAD]">
                    {generated?.snapTabs.length ?? 0}/{params.snapTabCount}
                  </span>
                </div>
                {generated && generated.snapTabs.length > 0 && (
                  <div className="flex justify-between font-mono text-[10.5px] tabular-nums text-[#475569] pb-1 border-b border-[rgba(15,23,42,0.07)]">
                    <span>ε ef. / FS</span>
                    <span
                      className={
                        generated.snapTabs[0].safetyFactor >= params.safetyFactorTarget
                          ? 'font-semibold text-[#0F766E]'
                          : generated.snapTabs[0].safetyFactor >= 1.0
                            ? 'font-semibold text-[#B45309]'
                            : 'font-semibold text-[#BE123C]'
                      }
                    >
                      {generated.snapTabs[0].effectiveStrainPercent.toFixed(2)}% · FS{' '}
                      {generated.snapTabs[0].safetyFactor.toFixed(2)}
                    </span>
                  </div>
                )}

                <NumericField
                  label="Cantidad de pestañas"
                  value={params.snapTabCount}
                  unit="uds"
                  min={2}
                  max={24}
                  step={1}
                  slider
                  onChange={(v) => onUpdateParams({ snapTabCount: Math.round(v) })}
                />
                <NumericField
                  label="Longitud de pestañas"
                  value={params.snapTabLengthMm}
                  min={4}
                  max={25}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ snapTabLengthMm: v })}
                />
                <NumericField
                  label="Ancho de pestañas"
                  value={params.snapTabWidthMm}
                  min={3}
                  max={24}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ snapTabWidthMm: v })}
                />
                <NumericField
                  label="Espesor en punta"
                  value={params.snapTabThicknessMm}
                  min={0.6}
                  max={3.5}
                  step={0.1}
                  onChange={(v) => onUpdateParams({ snapTabThicknessMm: v })}
                />
                <NumericField
                  label="Relación ahusado raíz (×)"
                  value={params.snapRootTaperRatio}
                  unit="×"
                  min={1.0}
                  max={1.8}
                  step={0.05}
                  hint="Raíz más gruesa que la punta reduce el pico de tensión."
                  onChange={(v) => onUpdateParams({ snapRootTaperRatio: v })}
                />
                <NumericField
                  label="Transición / filete raíz"
                  value={params.snapRootFilletMm}
                  min={0.0}
                  max={3.0}
                  step={0.1}
                  onChange={(v) => onUpdateParams({ snapRootFilletMm: v })}
                />
                <NumericField
                  label="Altura de retención (traba)"
                  value={params.snapRetentionHeightMm}
                  min={0.25}
                  max={2.5}
                  step={0.05}
                  onChange={(v) => onUpdateParams({ snapRetentionHeightMm: v })}
                />
                <NumericField
                  label="Profundidad de alojamiento"
                  value={params.snapPocketDepthMm}
                  min={0.3}
                  max={4.0}
                  step={0.05}
                  onChange={(v) => onUpdateParams({ snapPocketDepthMm: v })}
                />
                <NumericField
                  label="Ángulo de entrada"
                  value={params.snapEntryAngleDeg}
                  unit="°"
                  min={15}
                  max={65}
                  step={1}
                  onChange={(v) => onUpdateParams({ snapEntryAngleDeg: v })}
                />
                <NumericField
                  label="Ángulo de liberación"
                  value={params.snapReleaseAngleDeg}
                  unit="°"
                  min={35}
                  max={88}
                  step={1}
                  onChange={(v) => onUpdateParams({ snapReleaseAngleDeg: v })}
                />
                <NumericField
                  label="Holgura encastre Snap-Fit"
                  value={params.snapClearanceMm}
                  min={0.05}
                  max={0.8}
                  step={0.05}
                  onChange={(v) => onUpdateParams({ snapClearanceMm: v })}
                />
                <NumericField
                  label="Separación entre pestañas"
                  value={params.snapTabSpacingMm}
                  min={12}
                  max={150}
                  step={2}
                  onChange={(v) => onUpdateParams({ snapTabSpacingMm: v })}
                />
                <NumericField
                  label="Dist. mínima a esquinas"
                  value={params.snapCornerDistanceMm}
                  min={1}
                  max={25}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ snapCornerDistanceMm: v })}
                />

                <div className="pt-2 mt-1 border-t border-[rgba(15,23,42,0.08)] flex flex-col gap-1.5">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-[#BE123C]">
                    Acceso de liberación / desmontaje
                  </span>
                  <NumericField
                    label="Ancho muesca trasera"
                    value={params.releaseSlotWidthMm}
                    min={3}
                    max={14}
                    step={0.5}
                    onChange={(v) => onUpdateParams({ releaseSlotWidthMm: v })}
                  />
                  <NumericField
                    label="Profundidad muesca trasera"
                    value={params.releaseSlotDepthMm}
                    min={0.5}
                    max={4.0}
                    step={0.1}
                    onChange={(v) => onUpdateParams({ releaseSlotDepthMm: v })}
                  />
                  <label className="flex items-start justify-between gap-2 text-[11px] text-[#475569] cursor-pointer">
                    <span>
                      Permitir ventanas externas visibles (perfora la pared lateral exterior)
                    </span>
                    <input
                      type="checkbox"
                      checked={params.allowExternalReleaseWindows}
                      onChange={(e) =>
                        onUpdateParams({ allowExternalReleaseWindows: e.target.checked })
                      }
                      className="accent-[#BE123C] mt-0.5 shrink-0"
                    />
                  </label>
                </div>
              </div>
            )}

            {isScrewedLike && (
              <div className={SECTION_BOX_CLS}>
                <span className="text-[11.5px] font-semibold text-[#0F172A]">
                  {params.assemblySystem === 'hybrid'
                    ? 'Tornillos de seguridad (Bloqueo híbrido)'
                    : 'Encastre perimetral y tornillería'}
                </span>

                {params.assemblySystem === 'mixed-screws' && (
                  <>
                    <NumericField
                      label="Ancho del encastre (pestaña)"
                      value={params.interlockWidthMm}
                      min={0.8}
                      max={5}
                      step={0.2}
                      onChange={(v) => onUpdateParams({ interlockWidthMm: v })}
                    />
                    <NumericField
                      label="Altura del encastre"
                      value={params.interlockHeightMm}
                      min={2}
                      max={15}
                      step={0.5}
                      onChange={(v) => onUpdateParams({ interlockHeightMm: v })}
                    />
                    <NumericField
                      label="Holgura del encastre"
                      value={params.interlockClearanceMm}
                      min={0.05}
                      max={0.8}
                      step={0.05}
                      onChange={(v) => onUpdateParams({ interlockClearanceMm: v })}
                    />
                    <div className="flex flex-col gap-1 py-1">
                      <label className="text-[11px] text-[#475569]">Sistema de fijación</label>
                      <select
                        value={params.fasteningMode}
                        onChange={(e) =>
                          onUpdateParams({ fasteningMode: e.target.value as FasteningMode })
                        }
                        className={SELECT_CLS}
                      >
                        <option value="radial-perimeter">Perimetral al encastre</option>
                        <option value="axial-rear">Axial posterior</option>
                      </select>
                    </div>
                  </>
                )}

                <div className="flex flex-col gap-1 py-1">
                  <label className="text-[11px] text-[#475569]">Tornillo normalizado</label>
                  <select
                    value={params.screwStandard}
                    onChange={(e) => {
                      const std = e.target.value as ScrewStandard;
                      if (std === 'custom') {
                        onUpdateParams({ screwStandard: 'custom' });
                      } else {
                        const p = SCREW_PRESETS[std];
                        onUpdateParams({
                          screwStandard: std,
                          screwDiameterMm: p.screwDiameterMm,
                          insertDiameterMm: params.useHeatSetInserts
                            ? p.insertDiameterMm
                            : p.selfTapDiameterMm,
                          insertDepthMm: p.insertDepthMm,
                        });
                      }
                    }}
                    className={SELECT_CLS}
                  >
                    <option value="M2.5">M2.5 (Estándar mini)</option>
                    <option value="M3">M3 (Recomendado)</option>
                    <option value="M4">M4 (Alta resistencia)</option>
                    <option value="custom">Personalizado</option>
                  </select>
                </div>

                <label className="flex items-center justify-between py-1 text-[11.5px] text-[#334155] cursor-pointer">
                  <span>Inserto térmico</span>
                  <input
                    type="checkbox"
                    checked={params.useHeatSetInserts}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      const preset =
                        params.screwStandard !== 'custom'
                          ? SCREW_PRESETS[params.screwStandard]
                          : null;
                      onUpdateParams({
                        useHeatSetInserts: checked,
                        ...(preset
                          ? {
                              insertDiameterMm: checked
                                ? preset.insertDiameterMm
                                : preset.selfTapDiameterMm,
                            }
                          : {}),
                      });
                    }}
                    className="accent-[#0B5CAD]"
                  />
                </label>

                <NumericField
                  label="Diámetro tornillo"
                  value={params.screwDiameterMm}
                  min={1.5}
                  max={6}
                  step={0.1}
                  onChange={(v) => onUpdateParams({ screwDiameterMm: v, screwStandard: 'custom' })}
                />
                <NumericField
                  label="Avellanado cabeza"
                  value={params.screwCountersinkMm}
                  min={0}
                  max={3}
                  step={0.2}
                  onChange={(v) => onUpdateParams({ screwCountersinkMm: v })}
                />
                <NumericField
                  label="Diámetro alojamiento"
                  value={params.insertDiameterMm}
                  min={1.5}
                  max={8}
                  step={0.1}
                  onChange={(v) => onUpdateParams({ insertDiameterMm: v })}
                />
                <NumericField
                  label="Profundidad alojamiento"
                  value={params.insertDepthMm}
                  min={2}
                  max={14}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ insertDepthMm: v })}
                />
                <NumericField
                  label="Distancia entre tornillos"
                  value={params.screwSpacingMm}
                  min={20}
                  max={200}
                  step={5}
                  onChange={(v) => onUpdateParams({ screwSpacingMm: v })}
                />
                <NumericField
                  label="Margen a paredes"
                  value={params.wallSafetyMarginMm}
                  min={1.0}
                  max={5}
                  step={0.2}
                  onChange={(v) => onUpdateParams({ wallSafetyMarginMm: v })}
                />
              </div>
            )}

            <div className="flex flex-col gap-1.5 pt-2 border-t border-[rgba(15,23,42,0.08)]">
              <label className="text-[11.5px] font-medium text-[#334155]">
                Zona salida de cable
              </label>
              <select
                value={params.cableExitZone}
                onChange={(e) => onUpdateParams({ cableExitZone: e.target.value as CableExitZone })}
                className={SELECT_CLS}
              >
                <option value="bottom">Inferior (recomendado)</option>
                <option value="center">Centro</option>
                <option value="top">Superior</option>
                <option value="left">Izquierda</option>
                <option value="right">Derecha</option>
                <option value="none">Sin perforación</option>
              </select>
            </div>
            <NumericField
              label="Diámetro salida cable"
              value={params.cableHoleDiameterMm}
              min={0}
              max={20}
              step={0.5}
              onChange={(v) => onUpdateParams({ cableHoleDiameterMm: v })}
            />
          </div>
        )}

        {activeTab === 'acrilico' && (
          <div className="flex flex-col gap-2.5">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
              Acrílico frontal y retención
            </h2>

            <div className="flex flex-col gap-1.5 p-2.5 rounded-[8px] bg-[#F0FDFA] border border-[#0F766E]/25">
              <label className="text-[11.5px] font-semibold text-[#0F766E]">
                Mecanismo de retención del acrílico
              </label>
              <select
                value={params.acrylicRetentionMode}
                onChange={(e) =>
                  onUpdateParams({ acrylicRetentionMode: e.target.value as AcrylicRetentionMode })
                }
                className={SELECT_CLS}
              >
                <option value="none-step-only">Solo escalón (clásico / Opción A)</option>
                <option value="retaining-frame">
                  Aro retenedor plano XY (RETENEDOR.stl · Recomendado)
                </option>
                <option value="segmented-retainers">
                  Retenedores segmentados XY (COMPONENTES_AUXILIARES.stl)
                </option>
                <option value="integrated-clips">
                  Clips elásticos integrados en cuerpo (eje Z)
                </option>
              </select>
              <p className="text-[11px] text-[#115E59] leading-snug">
                {params.acrylicRetentionMode === 'retaining-frame'
                  ? 'Pieza independiente impresa plana en XY: evita delaminación Z y conserva intacta la pared exterior.'
                  : params.acrylicRetentionMode === 'segmented-retainers'
                    ? 'Cuñas planas en XY para letras con contraformas estrechas o curvas cerradas.'
                    : params.acrylicRetentionMode === 'integrated-clips'
                      ? 'Clips impresos verticalmente con el cuerpo (mayor riesgo de delaminación Z en PLA).'
                      : 'El acrílico apoya contra el labio frontal; se retiene por la base o silicona.'}
              </p>
            </div>

            <NumericField
              label="Espesor de acrílico"
              value={params.acrylicThicknessMm}
              min={1.5}
              max={10}
              step={0.5}
              slider
              onChange={(v) => onUpdateParams({ acrylicThicknessMm: v })}
            />
            <NumericField
              label="Ancho escalón de apoyo"
              value={params.acrylicStepWidthMm}
              min={0.6}
              max={6}
              step={0.2}
              onChange={(v) => onUpdateParams({ acrylicStepWidthMm: v })}
            />
            <NumericField
              label="Profundidad del rebaje"
              value={params.acrylicRebateDepthMm}
              min={1.5}
              max={12}
              step={0.5}
              onChange={(v) => onUpdateParams({ acrylicRebateDepthMm: v })}
            />
            <NumericField
              label="Altura labio frontal"
              value={params.acrylicLipHeightMm}
              min={0.8}
              max={5}
              step={0.2}
              onChange={(v) => onUpdateParams({ acrylicLipHeightMm: v })}
            />
            <NumericField
              label="Holgura lateral acrílico"
              value={params.acrylicLateralClearanceMm}
              min={0}
              max={1.0}
              step={0.05}
              onChange={(v) => onUpdateParams({ acrylicLateralClearanceMm: v })}
            />
            <NumericField
              label="Compensación láser (kerf)"
              value={params.acrylicDimensionalCompMm}
              min={-0.5}
              max={0.5}
              step={0.05}
              onChange={(v) => onUpdateParams({ acrylicDimensionalCompMm: v })}
            />

            {params.acrylicRetentionMode !== 'none-step-only' && (
              <div className="mt-1 pt-2.5 border-t border-[rgba(15,23,42,0.08)] flex flex-col gap-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#B45309]">
                  Parámetros de retenedores ({generated?.acrylicRetainers.length ?? 0} uds.)
                </h3>
                <NumericField
                  label="Cantidad"
                  value={params.acrylicRetainerCount}
                  unit="uds"
                  min={2}
                  max={24}
                  step={1}
                  onChange={(v) => onUpdateParams({ acrylicRetainerCount: Math.round(v) })}
                />
                <NumericField
                  label="Ancho"
                  value={params.acrylicRetainerWidthMm}
                  min={3}
                  max={20}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ acrylicRetainerWidthMm: v })}
                />
                <NumericField
                  label="Longitud"
                  value={params.acrylicRetainerLengthMm}
                  min={3}
                  max={20}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ acrylicRetainerLengthMm: v })}
                />
                <NumericField
                  label="Altura de retención"
                  value={params.acrylicRetainerHeightMm}
                  min={0.25}
                  max={2.0}
                  step={0.05}
                  onChange={(v) => onUpdateParams({ acrylicRetainerHeightMm: v })}
                />
                <NumericField
                  label="Espesor retenedor"
                  value={params.acrylicRetainerThicknessMm}
                  min={0.45}
                  max={2.5}
                  step={0.05}
                  onChange={(v) => onUpdateParams({ acrylicRetainerThicknessMm: v })}
                />
                <NumericField
                  label="Prof. liberación"
                  value={params.acrylicReleaseDepthMm}
                  min={0.3}
                  max={2.5}
                  step={0.05}
                  onChange={(v) => onUpdateParams({ acrylicReleaseDepthMm: v })}
                />
                <NumericField
                  label="Separación"
                  value={params.acrylicRetainerSpacingMm}
                  min={12}
                  max={150}
                  step={2}
                  onChange={(v) => onUpdateParams({ acrylicRetainerSpacingMm: v })}
                />
              </div>
            )}

            {generated && (
              <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.08)] text-[11px] font-mono tabular-nums flex flex-col gap-1 text-[#475569]">
                <div className="flex justify-between">
                  <span>Área acrílico</span>
                  <span className="font-semibold text-[#0F172A]">
                    {generated.acrylicAreaMm2.toFixed(1)} mm²
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Superficie apoyo</span>
                  <span className="font-semibold text-[#0F172A]">
                    {generated.acrylicSupportAreaMm2.toFixed(1)} mm²
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {(activeTab === 'led' || activeTab === 'proteccion') && (
          <div className="flex flex-col gap-2.5">
            {activeTab === 'led' && (
              <>
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Módulos LED y alimentación
                </h2>
                <select
                  value=""
                  onChange={(e) => {
                    const p = LED_MODULE_PRESETS.find((x) => x.id === e.target.value);
                    if (p) {
                      onUpdateParams({
                        ledLengthMm: p.ledLengthMm,
                        ledWidthMm: p.ledWidthMm,
                        ledHeightMm: p.ledHeightMm,
                        ledPitchMm: p.ledPitchMm,
                        ledVoltageV: p.ledVoltageV,
                        ledPowerW: p.ledPowerW,
                      });
                    }
                  }}
                  className={SELECT_CLS}
                >
                  <option value="" disabled>
                    Aplicar módulo comercial...
                  </option>
                  {LED_MODULE_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>

                <NumericField
                  label="Largo del módulo"
                  value={params.ledLengthMm}
                  min={6}
                  max={100}
                  step={1}
                  onChange={(v) => onUpdateParams({ ledLengthMm: v })}
                />
                <NumericField
                  label="Ancho del módulo"
                  value={params.ledWidthMm}
                  min={4}
                  max={40}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ ledWidthMm: v })}
                />
                <NumericField
                  label="Altura del módulo"
                  value={params.ledHeightMm}
                  min={2}
                  max={20}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ ledHeightMm: v })}
                />
                <NumericField
                  label="Separación mínima"
                  value={params.ledMinSpacingMm}
                  min={1}
                  max={30}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ ledMinSpacingMm: v })}
                />
                <NumericField
                  label="Margen a paredes"
                  value={params.ledWallMarginMm}
                  min={0.5}
                  max={20}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ ledWallMarginMm: v })}
                />
                <NumericField
                  label="Paso entre centros"
                  value={params.ledPitchMm}
                  min={8}
                  max={120}
                  step={2}
                  slider
                  onChange={(v) => onUpdateParams({ ledPitchMm: v })}
                />
                <select
                  value={params.ledOrientation}
                  onChange={(e) =>
                    onUpdateParams({ ledOrientation: e.target.value as LedOrientation })
                  }
                  className={SELECT_CLS}
                >
                  <option value="auto">Automática multi-ángulo</option>
                  <option value="horizontal">Solo horizontal (0°)</option>
                  <option value="vertical">Solo vertical (90°)</option>
                </select>
                <NumericField
                  label="Perforación fijación (0 = adh.)"
                  value={params.ledMountHoleDiameterMm}
                  min={0}
                  max={6}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ ledMountHoleDiameterMm: v })}
                />
                <NumericField
                  label="Tensión nominal"
                  value={params.ledVoltageV}
                  unit="V"
                  min={5}
                  max={24}
                  step={1}
                  onChange={(v) => onUpdateParams({ ledVoltageV: v })}
                />
                <NumericField
                  label="Potencia unitaria"
                  value={params.ledPowerW}
                  unit="W"
                  min={0.05}
                  max={10}
                  step={0.05}
                  onChange={(v) => onUpdateParams({ ledPowerW: v })}
                />

                <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.08)] flex flex-col gap-1 text-[11px] font-mono tabular-nums text-[#475569]">
                  <div className="flex items-center gap-1.5 text-[#0B5CAD] font-sans font-semibold mb-0.5 text-[11.5px]">
                    <Cpu className="w-3.5 h-3.5" />
                    <span>Cálculo eléctrico</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Módulos</span>
                    <span className="font-semibold text-[#0F172A]">
                      {generated?.leds.length ?? 0} uds.
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Potencia total</span>
                    <span className="font-semibold text-[#0F172A]">
                      {(generated?.ledTotalPowerW ?? 0).toFixed(2)} W
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>Corriente ({params.ledVoltageV}V)</span>
                    <span className="font-semibold text-[#0F172A]">
                      {(generated?.ledTotalCurrentA ?? 0).toFixed(2)} A
                    </span>
                  </div>
                </div>
              </>
            )}

            {/* Collapsible / direct Sellado y Protección Ambiental section */}
            <div className="pt-2 border-t border-[rgba(15,23,42,0.09)] flex flex-col gap-2">
              {activeTab === 'led' ? (
                <button
                  type="button"
                  onClick={() => setShowProtectionInLed((v) => !v)}
                  className="flex items-center justify-between text-[11.5px] font-semibold text-[#334155] hover:text-[#0F172A] py-1 cursor-pointer"
                >
                  <span className="flex items-center gap-1.5">
                    <Droplets className="w-3.5 h-3.5 text-[#0F766E]" />
                    <span>Sellado y protección ambiental</span>
                  </span>
                  {showProtectionInLed ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </button>
              ) : (
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Sellado y protección ambiental
                </h2>
              )}

              {(activeTab === 'proteccion' || showProtectionInLed) && (
                <div className="flex flex-col gap-2">
                  <div className="p-2.5 rounded-[8px] bg-[#FFFBEB] border border-[#B45309]/25 text-[#92400E] text-[11px] leading-snug">
                    Medidas constructivas pasivas contra polvo, luz parásita y condensación.{' '}
                    <strong>NO equivale a certificación IP65/IP67.</strong>
                  </div>

                  <div className="flex flex-col gap-1 py-1">
                    <label className="text-[11.5px] font-medium text-[#334155]">
                      Ambiente de instalación
                    </label>
                    <select
                      value={params.environmentMode}
                      onChange={(e) =>
                        onUpdateParams({
                          environmentMode: e.target.value as EnvironmentProtectionMode,
                        })
                      }
                      className={SELECT_CLS}
                    >
                      <option value="interior">Interior (seco)</option>
                      <option value="exterior-protected">Exterior protegido (bajo techo)</option>
                      <option value="exterior-rain">Exterior expuesto a lluvia</option>
                    </select>
                  </div>

                  <div className="flex flex-col gap-1 py-1">
                    <label className="text-[11.5px] font-medium text-[#334155]">
                      Junta perimetral en base
                    </label>
                    <select
                      value={params.gasketType}
                      onChange={(e) =>
                        onUpdateParams({ gasketType: e.target.value as GasketType })
                      }
                      className={SELECT_CLS}
                    >
                      <option value="none">Sin junta</option>
                      <option value="eva-foam">Burlete / espuma EVA</option>
                      <option value="silicone-cord">Cordón de silicona</option>
                    </select>
                  </div>

                  <NumericField
                    label="Solape / laberinto de sellado"
                    value={params.sealLapHeightMm}
                    min={0}
                    max={4.0}
                    step={0.2}
                    onChange={(v) => onUpdateParams({ sealLapHeightMm: v })}
                  />
                  <NumericField
                    label="Profundidad ranura de junta"
                    value={params.sealGasketGrooveMm}
                    min={0.5}
                    max={3.0}
                    step={0.1}
                    onChange={(v) => onUpdateParams({ sealGasketGrooveMm: v })}
                  />
                  <NumericField
                    label="Drenajes inferiores (lluvia)"
                    value={params.drainageSlotCount}
                    unit="uds"
                    min={0}
                    max={8}
                    step={1}
                    disabled={params.environmentMode !== 'exterior-rain'}
                    onChange={(v) => onUpdateParams({ drainageSlotCount: Math.round(v) })}
                  />
                  <NumericField
                    label="Ventilación superior (lluvia)"
                    value={params.ventilationSlotCount}
                    unit="uds"
                    min={0}
                    max={6}
                    step={1}
                    disabled={params.environmentMode !== 'exterior-rain'}
                    onChange={(v) => onUpdateParams({ ventilationSlotCount: Math.round(v) })}
                  />
                </div>
              )}
            </div>
          </div>
        )}

        {activeTab === 'material' && (
          <ManufacturingConfigPanel
            params={params}
            generated={generated}
            profiles={combinedProfiles}
            onProfilesChange={onProfilesChange}
            onUpdateParams={onUpdateParams}
            onOpenCalibration={onOpenCalibration}
          />
        )}

        {activeTab === 'exportacion' && (
          <div className="flex flex-col gap-3">
            {generated ? (
              <ValidationPanel
                issues={generated.validationIssues}
                overallStatus={generated.overallStatus}
                virtualAssembly={generated.virtualAssembly}
                mechanicalReport={generated.mechanicalReport}
                thicknessMeasurements={generated.thicknessMeasurements}
                distributionDiagnostics={generated.distributionDiagnostics}
              />
            ) : (
              <div className="p-3 rounded-[8px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.08)] text-[11.5px] text-[#64748B]">
                Importa un archivo DXF para generar y validar las piezas.
              </div>
            )}

            <SlicerExportPanel
              params={params}
              dxfResult={dxfResult}
              generated={generated}
              isExportingAll={isExportingAll}
              onOpenCalibration={onOpenCalibration}
              onExportBodyStl={onExportBodyStl}
              onExportBaseStl={onExportBaseStl}
              onExportRetainerStl={onExportRetainerStl}
              onExportAcrylicDxf={onExportAcrylicDxf}
              onExport3mf={onExport3mf}
              onExportHardwareTxt={onExportHardwareTxt}
              onExportLetterZip={onExportLetterZip}
              onExportFullProjectZip={onExportFullProjectZip}
              onExportAllLettersZip={onExportAllLettersZip}
              onOpenInSlicer={onOpenInSlicer}
            />
          </div>
        )}
      </div>

      {/* Subtle footer shortcut to dedicated Manufacturing studio */}
      {onOpenManufacturing && !isLegacySecondaryTab && (
        <div className="px-3.5 py-2.5 bg-[#F8FAFC] border-t border-[rgba(15,23,42,0.08)] shrink-0">
          <button
            type="button"
            onClick={onOpenManufacturing}
            className="w-full h-8 px-3 rounded-[8px] border border-[rgba(15,23,42,0.12)] bg-white hover:bg-[#EEF0F4] text-[11.5px] font-medium text-[#0F172A] flex items-center justify-between cursor-pointer transition-colors"
          >
            <span className="truncate">Impresora, validación y exportación</span>
            <ArrowRight className="w-3.5 h-3.5 text-[#0B5CAD] shrink-0" />
          </button>
        </div>
      )}
    </aside>
  );
};
