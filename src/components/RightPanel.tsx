import React, { useState } from 'react';
import {
  Archive,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  Droplets,
  FileSpreadsheet,
  FlaskConical,
  Layers,
  Lightbulb,
  Printer,
  Ruler,
  ShieldAlert,
  ShieldPlus,
  Square,
  Wrench,
} from 'lucide-react';
import { MATERIAL_ENGINEERING_PROFILES, PRINTER_PROFILES } from '../cad/materialProfiles';
import { getExportFileNames, sanitizeFilePrefix } from '../cad/threeMfExporter';
import type {
  AcrylicRetentionMode,
  AssemblySystem,
  CableExitZone,
  CorporeoParams,
  DxfParseResult,
  EnvironmentProtectionMode,
  FasteningMode,
  GasketType,
  GeneratedLetterResult,
  LedOrientation,
  PrintMaterial,
  PrinterProfileId,
  RightTabId,
  ScrewStandard,
} from '../types/corporeo';
import { LED_MODULE_PRESETS, SCREW_PRESETS } from '../types/defaults';
import { AssemblySystemSelector } from './AssemblySystemSelector';
import { NumericField } from './ui/NumericField';
import { ValidationPanel } from './ValidationPanel';

interface RightPanelProps {
  activeTab: RightTabId;
  params: CorporeoParams;
  dxfResult: DxfParseResult | null;
  generated: GeneratedLetterResult | null;
  isExportingAll: boolean;
  onTabChange: (tab: RightTabId) => void;
  onUpdateParams: (patch: Partial<CorporeoParams>) => void;
  onSelectAssemblySystem: (sys: AssemblySystem) => void;
  onOpenCalibration: () => void;
  onExportBodyStl: () => void;
  onExportBaseStl: () => void;
  onExportRetainerStl: () => void;
  onExportAcrylicDxf: () => void;
  onExport3mf: () => void;
  onExportHardwareTxt: () => void;
  onExportLetterZip: () => void;
  onExportAllLettersZip: () => void;
}

const TABS: Array<{ id: RightTabId; label: string; icon: React.ReactNode }> = [
  { id: 'geometria', label: 'Geometría', icon: <Ruler className="w-3.5 h-3.5" /> },
  { id: 'paredes', label: 'Paredes', icon: <Box className="w-3.5 h-3.5" /> },
  { id: 'base', label: 'Base post.', icon: <Wrench className="w-3.5 h-3.5" /> },
  { id: 'acrilico', label: 'Acrílico', icon: <Square className="w-3.5 h-3.5" /> },
  { id: 'material', label: 'Material', icon: <Printer className="w-3.5 h-3.5" /> },
  { id: 'proteccion', label: 'Protección', icon: <Droplets className="w-3.5 h-3.5" /> },
  { id: 'led', label: 'LED', icon: <Lightbulb className="w-3.5 h-3.5" /> },
  { id: 'exportacion', label: 'Exportar', icon: <Download className="w-3.5 h-3.5" /> },
];

export const RightPanel: React.FC<RightPanelProps> = ({
  activeTab,
  params,
  dxfResult,
  generated,
  isExportingAll,
  onTabChange,
  onUpdateParams,
  onSelectAssemblySystem,
  onOpenCalibration,
  onExportBodyStl,
  onExportBaseStl,
  onExportRetainerStl,
  onExportAcrylicDxf,
  onExport3mf,
  onExportHardwareTxt,
  onExportLetterZip,
  onExportAllLettersZip,
}) => {
  const [showSystemCards, setShowSystemCards] = useState(false);
  const isSnapLike = params.assemblySystem === 'snap-fit' || params.assemblySystem === 'hybrid';
  const isScrewedLike =
    params.assemblySystem === 'mixed-screws' || params.assemblySystem === 'hybrid';
  const matProfile = MATERIAL_ENGINEERING_PROFILES[params.printMaterial];

  const activeLetter =
    dxfResult?.letters.find((l) => l.id === generated?.letterId) ?? dxfResult?.letters[0];
  const aspectRatio =
    activeLetter && activeLetter.bbox.height > 0
      ? activeLetter.bbox.width / activeLetter.bbox.height
      : 0.8;

  const currentWidth = generated?.bbox2D.width ?? activeLetter?.bbox.width ?? 0;
  const currentHeight = generated?.bbox2D.height ?? activeLetter?.bbox.height ?? params.targetHeightMm;
  const activePrefix = generated
    ? sanitizeFilePrefix(generated.letterName || generated.letterId)
    : 'PIEZA';
  const exportNames = getExportFileNames(
    activePrefix,
    params.assemblySystem,
    generated?.retainerPartName
  );

  return (
    <aside className="w-80 lg:w-92 bg-[#16191e] border-l border-[#272c35] flex flex-col shrink-0 overflow-hidden select-none">
      {/* Compact 3-option Assembly System bar */}
      <div className="bg-[#12151b] border-b border-[#272c35] px-2.5 py-2 flex flex-col gap-1.5 shrink-0">
        <div className="flex items-center justify-between gap-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#93c5fd]">
            Sistema de Ensamblaje
          </span>
          <button
            type="button"
            onClick={() => setShowSystemCards((v) => !v)}
            className="text-[10px] text-[#8b98ac] hover:text-white flex items-center gap-0.5 cursor-pointer"
          >
            <span>{showSystemCards ? 'Ocultar' : 'Esquemas'}</span>
            {showSystemCards ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={() => onSelectAssemblySystem('mixed-screws')}
            className={`px-1.5 py-1.5 rounded border text-[9.5px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              params.assemblySystem === 'mixed-screws'
                ? 'bg-[#1d283a] border-[#3b82f6] text-white'
                : 'bg-[#161a21] border-[#272e3a] text-[#8c98ab] hover:text-white'
            }`}
          >
            <Wrench className="w-3 h-3 text-[#60a5fa] shrink-0" />
            <span className="truncate">A · Mixto</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectAssemblySystem('snap-fit')}
            className={`px-1.5 py-1.5 rounded border text-[9.5px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              params.assemblySystem === 'snap-fit'
                ? 'bg-[#132924] border-[#10b981] text-white'
                : 'bg-[#161a21] border-[#272e3a] text-[#8c98ab] hover:text-white'
            }`}
          >
            <Layers className="w-3 h-3 text-[#34d399] shrink-0" />
            <span className="truncate">B · Snap</span>
          </button>
          <button
            type="button"
            onClick={() => onSelectAssemblySystem('hybrid')}
            className={`px-1.5 py-1.5 rounded border text-[9.5px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              params.assemblySystem === 'hybrid'
                ? 'bg-[#2b2210] border-[#f59e0b] text-white'
                : 'bg-[#161a21] border-[#272e3a] text-[#8c98ab] hover:text-white'
            }`}
          >
            <ShieldPlus className="w-3 h-3 text-[#fbbf24] shrink-0" />
            <span className="truncate">C · Híbrido</span>
          </button>
        </div>
      </div>

      {showSystemCards && (
        <div className="max-h-72 overflow-y-auto shrink-0">
          <AssemblySystemSelector
            value={params.assemblySystem}
            onChange={onSelectAssemblySystem}
          />
        </div>
      )}

      {/* 8-tab technical selector */}
      <div className="grid grid-cols-4 gap-px bg-[#242933] border-b border-[#272c35] shrink-0">
        {TABS.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`py-1.5 px-1 flex flex-col items-center justify-center gap-0.5 text-[9.5px] font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-[#1e2532] text-[#60a5fa] border-b-2 border-[#3b82f6]'
                  : 'bg-[#16191e] text-[#8b97a9] hover:text-[#d1dae6] hover:bg-[#1a1e25]'
              }`}
            >
              {tab.icon}
              <span className="truncate max-w-full">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab content */}
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-2.5">
        {activeTab === 'geometria' && (
          <div className="flex flex-col gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              Parámetros Generales
            </h2>

            <div className="flex flex-col gap-1 py-1 border-b border-[#232830]">
              <label className="text-[11px] font-medium text-[#b8c2d0]">Modo de escala</label>
              <select
                value={params.scaleMode}
                onChange={(e) =>
                  onUpdateParams({ scaleMode: e.target.value as 'targetHeight' | 'native' })
                }
                className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[11px] text-[#e2e8f0] outline-none"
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

            <div className="flex items-center justify-between text-[11px] py-1.5 px-2 rounded bg-[#121417] border border-[#242933]">
              <span className="text-[#8e9aad]">Profundidad útil cavidad</span>
              <span className="font-mono text-[#60a5fa]">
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
          <div className="flex flex-col gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              Paredes y Contornos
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

            <div className="p-2 rounded bg-[#121417] border border-[#242933] text-[10px] font-mono text-[#9fb0c7] flex flex-col gap-0.5">
              <div className="flex justify-between">
                <span>Pared / extrusión:</span>
                <span className="text-[#e2e8f0]">
                  {(params.wallThicknessMm / Math.max(0.2, params.extrusionWidthMm)).toFixed(1)} líneas
                </span>
              </div>
              <div className="flex justify-between">
                <span>Pared mín. tras cavidad:</span>
                <span className="text-[#e2e8f0]">
                  {Math.max(0, params.wallThicknessMm - params.snapPocketDepthMm).toFixed(2)} mm
                </span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'base' && (
          <div className="flex flex-col gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              {params.assemblySystem === 'hybrid'
                ? 'Base: Guiado + Snap-Fit + Seguridad'
                : isSnapLike
                  ? 'Base: Guiado + Snap-Fit Ahusado'
                  : 'Base: Encastre y Tornillos'}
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

            {/* Stepped perimeter guide (for Snap-Fit & Hybrid) */}
            {isSnapLike && (
              <div className="p-2 rounded bg-[#101822] border border-[#243448] flex flex-col gap-1.5">
                <label className="flex items-center justify-between text-[10.5px] font-semibold text-[#7dd3fc] cursor-pointer">
                  <span>Guiado escalonado (machihembrado)</span>
                  <input
                    type="checkbox"
                    checked={params.guideEnabled}
                    onChange={(e) => onUpdateParams({ guideEnabled: e.target.checked })}
                    className="accent-[#38bdf8]"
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

            {/* Snap-Fit tabs controls */}
            {isSnapLike && (
              <div className="p-2 rounded bg-[#0f1f24] border border-[#1d3f47] flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-[10px] font-semibold text-[#67e8f9]">
                  <span>Pestañas Snap-Fit ahusadas</span>
                  <span className="font-mono">
                    {generated?.snapTabs.length ?? 0}/{params.snapTabCount} uds.
                  </span>
                </div>
                {generated && generated.snapTabs.length > 0 && (
                  <div className="flex justify-between font-mono text-[9.5px] text-[#cbd5e1]">
                    <span>ε ef. / FS:</span>
                    <span
                      className={
                        generated.snapTabs[0].safetyFactor >= params.safetyFactorTarget
                          ? 'text-emerald-300'
                          : generated.snapTabs[0].safetyFactor >= 1.0
                            ? 'text-amber-300'
                            : 'text-rose-400'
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

                {/* Release / disassembly controls */}
                <div className="pt-1.5 mt-1 border-t border-[#1e3d44] flex flex-col gap-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-rose-300">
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
                  <label className="flex items-start justify-between gap-2 text-[10px] text-[#f4b6c2] cursor-pointer">
                    <span>
                      Permitir ventanas externas visibles (perfora la pared lateral exterior)
                    </span>
                    <input
                      type="checkbox"
                      checked={params.allowExternalReleaseWindows}
                      onChange={(e) =>
                        onUpdateParams({ allowExternalReleaseWindows: e.target.checked })
                      }
                      className="accent-rose-500 mt-0.5 shrink-0"
                    />
                  </label>
                </div>
              </div>
            )}

            {/* Screwed interlock & fasteners (Option A & Option C Hybrid) */}
            {isScrewedLike && (
              <div className="p-2 rounded bg-[#141923] border border-[#2a3345] flex flex-col gap-1.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-[#93c5fd]">
                  {params.assemblySystem === 'hybrid'
                    ? 'Tornillos de seguridad (Bloqueo Híbrido)'
                    : 'Encastre perimetral y Tornillería'}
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
                    <div className="flex flex-col gap-1 py-1 border-b border-[#232830]">
                      <label className="text-[10.5px] text-[#b8c2d0]">Sistema de fijación</label>
                      <select
                        value={params.fasteningMode}
                        onChange={(e) =>
                          onUpdateParams({ fasteningMode: e.target.value as FasteningMode })
                        }
                        className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[10.5px] text-[#e2e8f0] outline-none"
                      >
                        <option value="radial-perimeter">Perimetral al encastre</option>
                        <option value="axial-rear">Axial posterior</option>
                      </select>
                    </div>
                  </>
                )}

                <div className="flex flex-col gap-1 py-1">
                  <label className="text-[10.5px] text-[#b8c2d0]">Tornillo normalizado</label>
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
                    className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[10.5px] text-[#e2e8f0] outline-none"
                  >
                    <option value="M2.5">M2.5 (Estándar mini)</option>
                    <option value="M3">M3 (Recomendado)</option>
                    <option value="M4">M4 (Alta resistencia)</option>
                    <option value="custom">Personalizado</option>
                  </select>
                </div>

                <label className="flex items-center justify-between py-1 text-[10.5px] text-[#c3cddb] cursor-pointer">
                  <span>Inserto térmico</span>
                  <input
                    type="checkbox"
                    checked={params.useHeatSetInserts}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      const preset =
                        params.screwStandard !== 'custom' ? SCREW_PRESETS[params.screwStandard] : null;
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
                    className="accent-[#3b82f6]"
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

            <div className="flex flex-col gap-1 py-1 border-t border-[#232830]">
              <label className="text-[11px] font-medium text-[#b8c2d0]">Zona salida de cable</label>
              <select
                value={params.cableExitZone}
                onChange={(e) => onUpdateParams({ cableExitZone: e.target.value as CableExitZone })}
                className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[11px] text-[#e2e8f0] outline-none"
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
          <div className="flex flex-col gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              Acrílico Frontal y Retención
            </h2>

            <div className="flex flex-col gap-1 p-2 rounded bg-[#10201a] border border-emerald-800/40">
              <label className="text-[10.5px] font-semibold text-emerald-300">
                Mecanismo de retención del acrílico
              </label>
              <select
                value={params.acrylicRetentionMode}
                onChange={(e) =>
                  onUpdateParams({ acrylicRetentionMode: e.target.value as AcrylicRetentionMode })
                }
                className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[10.5px] text-[#e2e8f0] outline-none"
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
              <p className="text-[9.5px] text-[#9ec7b6] leading-snug">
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
              <div className="mt-1 pt-2 border-t border-[#262c36] flex flex-col gap-1.5">
                <h3 className="text-[10px] font-semibold uppercase tracking-wider text-[#fbbf24]">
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
              <div className="p-2 rounded bg-[#121417] border border-[#242933] text-[10px] font-mono flex flex-col gap-0.5 text-[#9aa6b8]">
                <div className="flex justify-between">
                  <span>Área acrílico:</span>
                  <span className="text-[#e2e8f0]">{generated.acrylicAreaMm2.toFixed(1)} mm²</span>
                </div>
                <div className="flex justify-between">
                  <span>Superficie apoyo:</span>
                  <span className="text-[#e2e8f0]">
                    {generated.acrylicSupportAreaMm2.toFixed(1)} mm²
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'material' && (
          <div className="flex flex-col gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              Material, Tolerancias e Impresión FDM
            </h2>

            <button
              type="button"
              onClick={onOpenCalibration}
              className="w-full py-2 px-3 rounded bg-[#112a33] hover:bg-[#163844] border border-[#22d3ee]/45 text-[#67e8f9] text-[11px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <FlaskConical className="w-4 h-4" />
              <span>Generar Probetas de Calibración</span>
            </button>

            <div className="flex flex-col gap-1 py-1 border-b border-[#232830]">
              <label className="text-[11px] font-medium text-[#b8c2d0]">Perfil de impresora</label>
              <select
                value={params.printerProfile}
                onChange={(e) => {
                  const id = e.target.value as PrinterProfileId;
                  const p = PRINTER_PROFILES[id];
                  onUpdateParams({
                    printerProfile: id,
                    printerToleranceMm: p.printerToleranceMm,
                    guideLateralClearanceMm: p.guideLateralClearanceMm,
                    snapClearanceMm: p.snapClearanceMm,
                    acrylicLateralClearanceMm: p.acrylicLateralClearanceMm,
                    slidingClearanceMm: p.slidingClearanceMm,
                    shrinkageCompMm: p.shrinkageCompMm,
                  });
                }}
                className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[10.5px] text-[#e2e8f0] outline-none"
              >
                {(Object.keys(PRINTER_PROFILES) as PrinterProfileId[]).map((pid) => (
                  <option key={pid} value={pid}>
                    {PRINTER_PROFILES[pid].label}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-1 py-1 border-b border-[#232830]">
              <label className="text-[11px] font-medium text-[#b8c2d0]">Material FDM</label>
              <select
                value={params.printMaterial}
                onChange={(e) => onUpdateParams({ printMaterial: e.target.value as PrintMaterial })}
                className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[10.5px] text-[#e2e8f0] outline-none"
              >
                <option value="PETG">PETG (Recomendado Snap-Fit)</option>
                <option value="ASA">ASA (Exterior UV)</option>
                <option value="ABS">ABS (Alta tenacidad térmica)</option>
                <option value="PLA">PLA (Interior — frágil en Z)</option>
              </select>
              <div
                className={`mt-1 p-2 rounded border text-[9.5px] leading-snug ${
                  matProfile.fatigueRisk === 'alto'
                    ? 'bg-amber-950/35 border-amber-700/50 text-amber-200'
                    : 'bg-[#121417] border-[#242933] text-[#9fb0c7]'
                }`}
              >
                <div className="font-semibold">
                  ε adm. Z: {matProfile.allowableStrainPercent}% · XY:{' '}
                  {matProfile.allowableStrainPercentXY}% · Incert.: {matProfile.uncertaintyLevel}
                </div>
                <div className="opacity-85 mt-0.5">{matProfile.source}</div>
              </div>
            </div>

            <NumericField
              label="Tolerancia impresora (±)"
              value={params.printerToleranceMm}
              min={0.05}
              max={0.5}
              step={0.02}
              onChange={(v) => onUpdateParams({ printerToleranceMm: v, printerProfile: 'custom' })}
            />
            <NumericField
              label="Comp. contracción térmica"
              value={params.shrinkageCompMm}
              min={-0.5}
              max={1.0}
              step={0.05}
              onChange={(v) => onUpdateParams({ shrinkageCompMm: v, printerProfile: 'custom' })}
            />
            <NumericField
              label="Holgura deslizante general"
              value={params.slidingClearanceMm}
              min={0.1}
              max={0.8}
              step={0.05}
              onChange={(v) => onUpdateParams({ slidingClearanceMm: v, printerProfile: 'custom' })}
            />
            <NumericField
              label="Temp. de servicio"
              value={params.serviceTempC}
              unit="°C"
              min={10}
              max={85}
              step={2}
              onChange={(v) => onUpdateParams({ serviceTempC: v })}
            />
            <NumericField
              label="Ciclos montaje esperados"
              value={params.expectedCycles}
              unit="ciclos"
              min={1}
              max={200}
              step={5}
              onChange={(v) => onUpdateParams({ expectedCycles: Math.round(v) })}
            />
            <NumericField
              label="Factor de seguridad objetivo"
              value={params.safetyFactorTarget}
              unit="FS"
              min={1.0}
              max={3.0}
              step={0.05}
              onChange={(v) => onUpdateParams({ safetyFactorTarget: v })}
            />

            <div className="pt-2 border-t border-[#232830] flex flex-col gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8fa1b9]">
                Parámetros de máquina FDM
              </span>
              <NumericField
                label="Ancho de cama (X)"
                value={params.bedWidthMm}
                min={100}
                max={1000}
                step={10}
                onChange={(v) => onUpdateParams({ bedWidthMm: v })}
              />
              <NumericField
                label="Largo de cama (Y)"
                value={params.bedDepthMm}
                min={100}
                max={1000}
                step={10}
                onChange={(v) => onUpdateParams({ bedDepthMm: v })}
              />
              <NumericField
                label="Altura máx. (Z)"
                value={params.maxPrintHeightMm}
                min={50}
                max={1000}
                step={10}
                onChange={(v) => onUpdateParams({ maxPrintHeightMm: v })}
              />
              <NumericField
                label="Boquilla"
                value={params.nozzleDiameterMm}
                min={0.2}
                max={1.2}
                step={0.1}
                onChange={(v) => onUpdateParams({ nozzleDiameterMm: v })}
              />
              <NumericField
                label="Altura de capa"
                value={params.layerHeightMm}
                min={0.08}
                max={0.6}
                step={0.04}
                onChange={(v) => onUpdateParams({ layerHeightMm: v })}
              />
              <NumericField
                label="Perímetros"
                value={params.perimetersCount}
                unit="per."
                min={1}
                max={10}
                step={1}
                onChange={(v) => onUpdateParams({ perimetersCount: Math.round(v) })}
              />
              <NumericField
                label="Relleno interior"
                value={params.infillPercent}
                unit="%"
                min={0}
                max={100}
                step={5}
                onChange={(v) => onUpdateParams({ infillPercent: Math.round(v) })}
              />
              <label className="flex items-center justify-between py-1 text-[10.5px] text-[#c3cddb] cursor-pointer">
                <span>Orientar piezas planas en Z=0 al exportar</span>
                <input
                  type="checkbox"
                  checked={params.orientBaseFlatForExport}
                  onChange={(e) => onUpdateParams({ orientBaseFlatForExport: e.target.checked })}
                  className="accent-[#3b82f6]"
                />
              </label>
            </div>
          </div>
        )}

        {activeTab === 'proteccion' && (
          <div className="flex flex-col gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              Sellado y Protección Ambiental
            </h2>

            <div className="p-2 rounded bg-amber-950/35 border border-amber-700/50 text-amber-200 text-[10px] leading-snug">
              Medidas constructivas pasivas contra polvo, luz parásita y condensación.{' '}
              <strong>NO equivale a certificación IP65/IP67.</strong>
            </div>

            <div className="flex flex-col gap-1 py-1 border-b border-[#232830]">
              <label className="text-[11px] font-medium text-[#b8c2d0]">Ambiente de instalación</label>
              <select
                value={params.environmentMode}
                onChange={(e) =>
                  onUpdateParams({ environmentMode: e.target.value as EnvironmentProtectionMode })
                }
                className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[11px] text-[#e2e8f0] outline-none"
              >
                <option value="interior">Interior (seco)</option>
                <option value="exterior-protected">Exterior protegido (bajo techo)</option>
                <option value="exterior-rain">Exterior expuesto a lluvia</option>
              </select>
            </div>

            <div className="flex flex-col gap-1 py-1 border-b border-[#232830]">
              <label className="text-[11px] font-medium text-[#b8c2d0]">Junta perimetral en base</label>
              <select
                value={params.gasketType}
                onChange={(e) => onUpdateParams({ gasketType: e.target.value as GasketType })}
                className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[11px] text-[#e2e8f0] outline-none"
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

        {activeTab === 'led' && (
          <div className="flex flex-col gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              Módulos LED y Alimentación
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
              className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[11px] text-[#e2e8f0] outline-none"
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
              onChange={(e) => onUpdateParams({ ledOrientation: e.target.value as LedOrientation })}
              className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[11px] text-[#e2e8f0] outline-none"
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

            <div className="p-2.5 rounded bg-[#121417] border border-[#263142] flex flex-col gap-0.5 text-[10px] font-mono text-[#b4c0d0]">
              <div className="flex items-center gap-1.5 text-[#60a5fa] font-sans font-semibold mb-0.5 text-[10.5px]">
                <Cpu className="w-3.5 h-3.5" />
                <span>Cálculo eléctrico</span>
              </div>
              <div className="flex justify-between">
                <span>Módulos:</span>
                <span className="text-white">{generated?.leds.length ?? 0} uds.</span>
              </div>
              <div className="flex justify-between">
                <span>Potencia total:</span>
                <span className="text-white">{(generated?.ledTotalPowerW ?? 0).toFixed(2)} W</span>
              </div>
              <div className="flex justify-between">
                <span>Corriente ({params.ledVoltageV}V):</span>
                <span className="text-white">{(generated?.ledTotalCurrentA ?? 0).toFixed(2)} A</span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'exportacion' && (
          <div className="flex flex-col gap-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              Validación 3 Niveles y Exportación
            </h2>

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
              <div className="p-3 rounded bg-[#121417] border border-[#252b35] text-[11px] text-[#7c889b]">
                Importa un archivo DXF para generar y validar las piezas.
              </div>
            )}

            <div className="flex flex-col gap-1.5 pt-2 border-t border-[#252b35]">
              {generated && !generated.canExportStl && (
                <div className="p-2 rounded bg-rose-950/40 border border-rose-700/60 text-rose-200 text-[10px] flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>Corrige los errores críticos (ROJO) antes de exportar STL.</span>
                </div>
              )}

              <button
                type="button"
                disabled={!generated?.canExportStl}
                onClick={onExportBodyStl}
                className="w-full py-1.5 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[11px] font-medium text-[#e2e8f0] flex items-center justify-between cursor-pointer"
              >
                <span className="truncate">{exportNames.bodyStl}</span>
                <Download className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
              </button>

              <button
                type="button"
                disabled={!generated?.canExportStl}
                onClick={onExportBaseStl}
                className="w-full py-1.5 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[11px] font-medium text-[#e2e8f0] flex items-center justify-between cursor-pointer"
              >
                <span className="truncate">{exportNames.baseStl}</span>
                <Download className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
              </button>

              {generated?.retainerExportMesh && generated.retainerPartName && (
                <button
                  type="button"
                  disabled={!generated.canExportStl}
                  onClick={onExportRetainerStl}
                  className="w-full py-1.5 px-3 rounded bg-[#142c24] hover:bg-[#1a3a2f] border border-emerald-700/50 disabled:opacity-40 text-[11px] font-medium text-emerald-200 flex items-center justify-between cursor-pointer"
                >
                  <span className="truncate">{exportNames.retainerStl}</span>
                  <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                </button>
              )}

              <button
                type="button"
                disabled={!generated || generated.acrylicPolygons.length === 0}
                onClick={onExportAcrylicDxf}
                className="w-full py-1.5 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[11px] font-medium text-[#e2e8f0] flex items-center justify-between cursor-pointer"
              >
                <span className="truncate">{exportNames.acrylicDxf}</span>
                <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              </button>

              <button
                type="button"
                disabled={!generated?.canExportStl}
                onClick={onExport3mf}
                className="w-full py-1.5 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[11px] font-medium text-[#e2e8f0] flex items-center justify-between cursor-pointer"
              >
                <span className="truncate">{exportNames.threeMf}</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
              </button>

              <button
                type="button"
                disabled={!generated}
                onClick={onExportHardwareTxt}
                className="w-full py-1.5 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[11px] font-medium text-[#e2e8f0] flex items-center justify-between cursor-pointer"
              >
                <span className="truncate">Memoria Técnica & Protocolo (.txt)</span>
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#94a3b8] shrink-0" />
              </button>

              <button
                type="button"
                onClick={onOpenCalibration}
                className="w-full py-1.5 px-3 rounded bg-[#112a33] hover:bg-[#163844] border border-[#22d3ee]/45 text-[#67e8f9] text-[11px] font-semibold flex items-center justify-between cursor-pointer"
              >
                <span className="truncate">PROBETAS_CALIBRACION.stl</span>
                <FlaskConical className="w-3.5 h-3.5 shrink-0" />
              </button>

              <button
                type="button"
                disabled={!generated?.canExportStl}
                onClick={onExportLetterZip}
                className="w-full mt-1 py-2.5 px-3 rounded bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-40 text-[12px] font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <Archive className="w-4 h-4" />
                <span>Descargar Paquete ZIP</span>
              </button>

              {dxfResult && dxfResult.letters.length > 1 && (
                <button
                  type="button"
                  disabled={isExportingAll}
                  onClick={onExportAllLettersZip}
                  className="w-full py-2 px-3 rounded bg-[#1b2230] hover:bg-[#232d40] border border-[#334155] disabled:opacity-45 text-[11px] font-medium text-[#93c5fd] cursor-pointer"
                >
                  {isExportingAll
                    ? 'Generando ZIP completo...'
                    : `Exportar TODAS las letras (${dxfResult.letters.length})`}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
