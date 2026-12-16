import React, { useState } from 'react';
import {
  Archive,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Cpu,
  Download,
  FileSpreadsheet,
  Layers,
  Lightbulb,
  Printer,
  Ruler,
  ShieldAlert,
  Square,
  Wrench,
} from 'lucide-react';
import { getExportFileNames, sanitizeFilePrefix } from '../cad/threeMfExporter';
import type {
  CableExitZone,
  CorporeoParams,
  DxfParseResult,
  FasteningMode,
  GeneratedLetterResult,
  LedOrientation,
  PrintMaterial,
  RightTabId,
  ScrewStandard,
} from '../types/corporeo';
import {
  LED_MODULE_PRESETS,
  MATERIAL_SNAP_PROFILES,
  SCREW_PRESETS,
} from '../types/defaults';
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
  onExportBodyStl: () => void;
  onExportBaseStl: () => void;
  onExportAcrylicDxf: () => void;
  onExport3mf: () => void;
  onExportHardwareTxt: () => void;
  onExportLetterZip: () => void;
  onExportAllLettersZip: () => void;
}

const TABS: Array<{ id: RightTabId; label: string; icon: React.ReactNode }> = [
  { id: 'geometria', label: 'Geometría', icon: <Ruler className="w-3.5 h-3.5" /> },
  { id: 'acrilico', label: 'Acrílico', icon: <Square className="w-3.5 h-3.5" /> },
  { id: 'paredes', label: 'Paredes', icon: <Box className="w-3.5 h-3.5" /> },
  { id: 'base', label: 'Base post.', icon: <Wrench className="w-3.5 h-3.5" /> },
  { id: 'led', label: 'LED', icon: <Lightbulb className="w-3.5 h-3.5" /> },
  { id: 'impresion', label: 'Impresión', icon: <Printer className="w-3.5 h-3.5" /> },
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
  onExportBodyStl,
  onExportBaseStl,
  onExportAcrylicDxf,
  onExport3mf,
  onExportHardwareTxt,
  onExportLetterZip,
  onExportAllLettersZip,
}) => {
  const [showSystemCards, setShowSystemCards] = useState(true);
  const isSnapFit = params.assemblySystem === 'snap-fit';
  const matSnap = MATERIAL_SNAP_PROFILES[params.printMaterial];

  const activeLetter = dxfResult?.letters.find((l) => l.id === generated?.letterId) ?? dxfResult?.letters[0];
  const aspectRatio =
    activeLetter && activeLetter.bbox.height > 0
      ? activeLetter.bbox.width / activeLetter.bbox.height
      : 0.8;

  const currentWidth = generated?.bbox2D.width ?? activeLetter?.bbox.width ?? 0;
  const currentHeight = generated?.bbox2D.height ?? activeLetter?.bbox.height ?? params.targetHeightMm;
  const activePrefix = generated
    ? sanitizeFilePrefix(generated.letterName || generated.letterId)
    : 'PIEZA';
  const exportNames = getExportFileNames(activePrefix, params.assemblySystem);

  return (
    <aside className="w-80 lg:w-92 bg-[#16191e] border-l border-[#272c35] flex flex-col shrink-0 overflow-hidden select-none">
      {/* Persistent SISTEMA DE ENSAMBLAJE bar + collapsible technical schematics */}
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
            <span>{showSystemCards ? 'Ocultar esquema' : 'Ver esquema'}</span>
            {showSystemCards ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1">
          <button
            type="button"
            onClick={() => onUpdateParams({ assemblySystem: 'mixed-screws' })}
            className={`px-2 py-1.5 rounded border text-[10px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              !isSnapFit
                ? 'bg-[#1d283a] border-[#3b82f6] text-white'
                : 'bg-[#161a21] border-[#272e3a] text-[#8c98ab] hover:text-white'
            }`}
          >
            <Wrench className="w-3 h-3 text-[#60a5fa] shrink-0" />
            <span className="truncate">A · Mixto Tornillos</span>
          </button>
          <button
            type="button"
            onClick={() => onUpdateParams({ assemblySystem: 'snap-fit' })}
            className={`px-2 py-1.5 rounded border text-[10px] font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              isSnapFit
                ? 'bg-[#132924] border-[#10b981] text-white'
                : 'bg-[#161a21] border-[#272e3a] text-[#8c98ab] hover:text-white'
            }`}
          >
            <Layers className="w-3 h-3 text-[#34d399] shrink-0" />
            <span className="truncate">B · 100% Snap-Fit</span>
          </button>
        </div>
      </div>

      {showSystemCards && (
        <div className="max-h-64 overflow-y-auto shrink-0">
          <AssemblySystemSelector
            value={params.assemblySystem}
            onChange={(sys) => onUpdateParams({ assemblySystem: sys })}
          />
        </div>
      )}

      {/* 7-tab technical selector */}
      <div className="grid grid-cols-4 gap-px bg-[#242933] border-b border-[#272c35] shrink-0">
        {TABS.map((tab) => {
          const active = tab.id === activeTab;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={`py-2 px-1.5 flex flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors cursor-pointer ${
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
      <div className="flex-1 overflow-y-auto p-3 flex flex-col gap-3">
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
              hint="Mantiene la proporción exacta del DXF original sin deformar tipografías."
              onChange={(v) => onUpdateParams({ targetHeightMm: v })}
            />

            <NumericField
              label="Ancho de letra (proporcional)"
              value={currentWidth}
              min={5}
              max={1500}
              step={1}
              disabled={params.scaleMode === 'native' || !activeLetter}
              hint="Calculado por relación de aspecto; editarlo escala uniformemente."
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
              <span className="text-[#8e9aad]">Profundidad útil de cavidad</span>
              <span className="font-mono text-[#60a5fa]">
                {(generated?.cavityDepthMm ??
                  Math.max(
                    0,
                    params.totalDepthMm -
                      params.baseThicknessMm -
                      params.acrylicLipHeightMm -
                      params.acrylicRebateDepthMm
                  )
                ).toFixed(1)}{' '}
                mm
              </span>
            </div>

            <NumericField
              label="Tolerancia de fabricación"
              value={params.manufacturingToleranceMm}
              min={0.05}
              max={1.0}
              step={0.05}
              onChange={(v) =>
                onUpdateParams({
                  manufacturingToleranceMm: v,
                  acrylicLateralClearanceMm: v,
                  interlockClearanceMm: v,
                })
              }
            />

            <NumericField
              label="Resolución de curvas (seg/360°)"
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

        {activeTab === 'acrilico' && (
          <div className="flex flex-col gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              Sistema de Acrílico Frontal
            </h2>
            <p className="text-[10px] text-[#7a8699] leading-relaxed">
              El acrílico se inserta desde atrás del cuerpo y apoya sobre el labio frontal. Se exporta
              únicamente como DXF 2D de corte (no como STL).
            </p>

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
              label="Ancho del escalón de apoyo"
              value={params.acrylicStepWidthMm}
              min={0.6}
              max={6}
              step={0.2}
              slider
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
              label="Altura del labio de retención"
              value={params.acrylicLipHeightMm}
              min={0.8}
              max={5}
              step={0.2}
              slider
              onChange={(v) => onUpdateParams({ acrylicLipHeightMm: v })}
            />

            <NumericField
              label="Holgura lateral"
              value={params.acrylicLateralClearanceMm}
              min={0}
              max={1.0}
              step={0.05}
              onChange={(v) => onUpdateParams({ acrylicLateralClearanceMm: v })}
            />

            <NumericField
              label="Compensación dimensional (kerf)"
              value={params.acrylicDimensionalCompMm}
              min={-0.5}
              max={0.5}
              step={0.05}
              hint="Positivo agranda el acrílico para compensar haz láser."
              onChange={(v) => onUpdateParams({ acrylicDimensionalCompMm: v })}
            />

            {isSnapFit && (
              <div className="mt-2 pt-2 border-t border-[#262c36] flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <h3 className="text-[10.5px] font-semibold uppercase tracking-wider text-[#fbbf24]">
                    Retenedores Elásticos (Snap-Fit)
                  </h3>
                  {generated && (
                    <span className="text-[10px] font-mono text-[#fcd34d]">
                      {generated.acrylicRetainers.length}/{params.acrylicRetainerCount} uds.
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-[#7a8699] leading-relaxed">
                  El acrílico entra rígido desde atrás; las pestañas impresas del cuerpo flexionan hacia las
                  ranuras de liberación para retenerlo sin tornillos ni adhesivos.
                </p>

                <NumericField
                  label="Cantidad de retenedores"
                  value={params.acrylicRetainerCount}
                  unit="uds"
                  min={2}
                  max={24}
                  step={1}
                  slider
                  onChange={(v) => onUpdateParams({ acrylicRetainerCount: Math.round(v) })}
                />

                <NumericField
                  label="Ancho de retenedores"
                  value={params.acrylicRetainerWidthMm}
                  min={3}
                  max={20}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ acrylicRetainerWidthMm: v })}
                />

                <NumericField
                  label="Longitud de retenedores"
                  value={params.acrylicRetainerLengthMm}
                  min={3}
                  max={20}
                  step={0.5}
                  onChange={(v) => onUpdateParams({ acrylicRetainerLengthMm: v })}
                />

                <NumericField
                  label="Altura de retención (traba)"
                  value={params.acrylicRetainerHeightMm}
                  min={0.25}
                  max={2.0}
                  step={0.05}
                  onChange={(v) => onUpdateParams({ acrylicRetainerHeightMm: v })}
                />

                <NumericField
                  label="Espesor de pestañas flexibles"
                  value={params.acrylicRetainerThicknessMm}
                  min={0.45}
                  max={2.5}
                  step={0.05}
                  onChange={(v) => onUpdateParams({ acrylicRetainerThicknessMm: v })}
                />

                <NumericField
                  label="Profundidad de liberación"
                  value={params.acrylicReleaseDepthMm}
                  min={0.3}
                  max={2.5}
                  step={0.05}
                  hint="Espacio detrás del retenedor para flexión y desmontaje trasero."
                  onChange={(v) => onUpdateParams({ acrylicReleaseDepthMm: v })}
                />

                <NumericField
                  label="Separación entre retenedores"
                  value={params.acrylicRetainerSpacingMm}
                  min={12}
                  max={150}
                  step={2}
                  slider
                  onChange={(v) => onUpdateParams({ acrylicRetainerSpacingMm: v })}
                />
              </div>
            )}

            {generated && (
              <div className="mt-1 p-2 rounded bg-[#121417] border border-[#242933] text-[10px] font-mono flex flex-col gap-1 text-[#9aa6b8]">
                <div className="flex justify-between">
                  <span>Área acrílico:</span>
                  <span className="text-[#e2e8f0]">{generated.acrylicAreaMm2.toFixed(1)} mm²</span>
                </div>
                <div className="flex justify-between">
                  <span>Superficie de apoyo:</span>
                  <span className="text-[#e2e8f0]">{generated.acrylicSupportAreaMm2.toFixed(1)} mm²</span>
                </div>
              </div>
            )}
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
              hint="Recomendado ≥ 2.0 mm para boquilla 0.4 mm (mínimo 4–5 perímetros)."
              onChange={(v) => onUpdateParams({ wallThicknessMm: v })}
            />

            <NumericField
              label="Tolerancia de costura DXF"
              value={params.snapToleranceMm}
              min={0.005}
              max={1.0}
              step={0.01}
              hint="Distancia máxima entre extremos de líneas/arcos para unir segmentos."
              onChange={(v) => onUpdateParams({ snapToleranceMm: v })}
            />
          </div>
        )}

        {activeTab === 'base' && (
          <div className="flex flex-col gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              {isSnapFit
                ? 'Base Posterior y Snap-Fit Perimetral'
                : 'Base Posterior, Encastre y Tornillos'}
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

            {!isSnapFit ? (
              <>
                <NumericField
                  label="Ancho del encastre (pestaña)"
                  value={params.interlockWidthMm}
                  min={0.8}
                  max={5}
                  step={0.2}
                  slider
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

                <div className="flex flex-col gap-1 py-1.5 border-b border-[#232830]">
                  <label className="text-[11px] font-medium text-[#b8c2d0]">Sistema de fijación</label>
                  <select
                    value={params.fasteningMode}
                    onChange={(e) => onUpdateParams({ fasteningMode: e.target.value as FasteningMode })}
                    className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[11px] text-[#e2e8f0] outline-none"
                  >
                    <option value="radial-perimeter">Perimetral al encastre (sin obstruir acrílico)</option>
                    <option value="axial-rear">Axial posterior (desde cara trasera)</option>
                  </select>
                </div>

                <div className="flex flex-col gap-1 py-1.5 border-b border-[#232830]">
                  <label className="text-[11px] font-medium text-[#b8c2d0]">Tornillo normalizado</label>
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
                    className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[11px] text-[#e2e8f0] outline-none"
                  >
                    <option value="M2.5">M2.5 (Estándar mini)</option>
                    <option value="M3">M3 (Recomendado)</option>
                    <option value="M4">M4 (Alta resistencia)</option>
                    <option value="custom">Personalizado</option>
                  </select>
                </div>

                <label className="flex items-center justify-between py-1 text-[11px] text-[#c3cddb] cursor-pointer">
                  <span>Alojamiento para inserto térmico</span>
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
                  label="Diámetro de tornillo"
                  value={params.screwDiameterMm}
                  min={1.5}
                  max={6}
                  step={0.1}
                  onChange={(v) => onUpdateParams({ screwDiameterMm: v, screwStandard: 'custom' })}
                />

                <NumericField
                  label="Diámetro de alojamiento"
                  value={params.insertDiameterMm}
                  min={1.5}
                  max={8}
                  step={0.1}
                  onChange={(v) => onUpdateParams({ insertDiameterMm: v })}
                />

                <NumericField
                  label="Profundidad de alojamiento"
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
                  slider
                  onChange={(v) => onUpdateParams({ screwSpacingMm: v })}
                />

                <NumericField
                  label="Margen de seguridad a paredes"
                  value={params.wallSafetyMarginMm}
                  min={1.0}
                  max={5}
                  step={0.2}
                  onChange={(v) => onUpdateParams({ wallSafetyMarginMm: v })}
                />
              </>
            ) : (
              <>
                <div className="p-2 rounded bg-[#102024] border border-[#1b4048] text-[10px] text-[#9de6f5] flex flex-col gap-1">
                  <div className="flex items-center justify-between font-semibold">
                    <span>Pestañas Snap-Fit (0 tornillos)</span>
                    <span className="font-mono">
                      {generated?.snapTabs.length ?? 0}/{params.snapTabCount} uds.
                    </span>
                  </div>
                  {generated && generated.snapTabs.length > 0 && (
                    <div className="flex justify-between font-mono text-[9.5px] text-[#cbd5e1]">
                      <span>Deformación máx. ({params.printMaterial}):</span>
                      <span
                        className={
                          generated.snapTabs[0].strainPercent <= matSnap.allowableStrainPercent
                            ? 'text-emerald-300'
                            : generated.snapTabs[0].strainPercent <= matSnap.fractureStrainPercent
                              ? 'text-amber-300'
                              : 'text-rose-400'
                        }
                      >
                        {generated.snapTabs[0].strainPercent.toFixed(2)}% (lím.{' '}
                        {matSnap.allowableStrainPercent}%)
                      </span>
                    </div>
                  )}
                </div>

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
                  slider
                  onChange={(v) => onUpdateParams({ snapTabLengthMm: v })}
                />

                <NumericField
                  label="Ancho de pestañas"
                  value={params.snapTabWidthMm}
                  min={3}
                  max={24}
                  step={0.5}
                  slider
                  onChange={(v) => onUpdateParams({ snapTabWidthMm: v })}
                />

                <NumericField
                  label="Espesor de pestañas"
                  value={params.snapTabThicknessMm}
                  min={0.6}
                  max={3.5}
                  step={0.1}
                  onChange={(v) => onUpdateParams({ snapTabThicknessMm: v })}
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
                  slider
                  onChange={(v) => onUpdateParams({ snapEntryAngleDeg: v })}
                />

                <NumericField
                  label="Ángulo de liberación"
                  value={params.snapReleaseAngleDeg}
                  unit="°"
                  min={35}
                  max={88}
                  step={1}
                  slider
                  onChange={(v) => onUpdateParams({ snapReleaseAngleDeg: v })}
                />

                <NumericField
                  label="Holgura de encastre"
                  value={params.snapClearanceMm}
                  min={0.05}
                  max={0.8}
                  step={0.05}
                  onChange={(v) => onUpdateParams({ snapClearanceMm: v })}
                />

                <NumericField
                  label="Distancia entre pestañas"
                  value={params.snapTabSpacingMm}
                  min={12}
                  max={150}
                  step={2}
                  slider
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
              </>
            )}

            <div className="flex flex-col gap-1 py-1.5 border-b border-[#232830]">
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
              label="Diámetro salida de cable"
              value={params.cableHoleDiameterMm}
              min={0}
              max={20}
              step={0.5}
              onChange={(v) => onUpdateParams({ cableHoleDiameterMm: v })}
            />
          </div>
        )}

        {activeTab === 'led' && (
          <div className="flex flex-col gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              Módulos LED y Alimentación
            </h2>

            <div className="flex flex-col gap-1 py-1 border-b border-[#232830]">
              <label className="text-[11px] font-medium text-[#b8c2d0]">Preset de módulo LED</label>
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
            </div>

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
              label="Separación mínima entre módulos"
              value={params.ledMinSpacingMm}
              min={1}
              max={30}
              step={0.5}
              onChange={(v) => onUpdateParams({ ledMinSpacingMm: v })}
            />

            <NumericField
              label="Margen respecto a paredes"
              value={params.ledWallMarginMm}
              min={0.5}
              max={20}
              step={0.5}
              onChange={(v) => onUpdateParams({ ledWallMarginMm: v })}
            />

            <NumericField
              label="Paso / distancia entre centros"
              value={params.ledPitchMm}
              min={8}
              max={120}
              step={2}
              slider
              onChange={(v) => onUpdateParams({ ledPitchMm: v })}
            />

            <div className="flex flex-col gap-1 py-1.5 border-b border-[#232830]">
              <label className="text-[11px] font-medium text-[#b8c2d0]">Orientación en grilla</label>
              <select
                value={params.ledOrientation}
                onChange={(e) => onUpdateParams({ ledOrientation: e.target.value as LedOrientation })}
                className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[11px] text-[#e2e8f0] outline-none"
              >
                <option value="auto">Automática multi-ángulo (óptima)</option>
                <option value="horizontal">Solo horizontal (0°)</option>
                <option value="vertical">Solo vertical (90°)</option>
              </select>
            </div>

            <NumericField
              label="Perforación p/ fijación (0 = adhesivo)"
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
              label="Potencia por módulo"
              value={params.ledPowerW}
              unit="W"
              min={0.05}
              max={10}
              step={0.05}
              onChange={(v) => onUpdateParams({ ledPowerW: v })}
            />

            <div className="p-2.5 rounded bg-[#121417] border border-[#263142] flex flex-col gap-1 text-[11px]">
              <div className="flex items-center gap-1.5 text-[#60a5fa] font-semibold mb-0.5">
                <Cpu className="w-3.5 h-3.5" />
                <span>Cálculo eléctrico (según datos ingresados)</span>
              </div>
              <div className="flex justify-between font-mono text-[10px] text-[#b4c0d0]">
                <span>Módulos colocados:</span>
                <span className="text-white font-semibold">{generated?.leds.length ?? 0} uds.</span>
              </div>
              <div className="flex justify-between font-mono text-[10px] text-[#b4c0d0]">
                <span>Potencia total:</span>
                <span className="text-white font-semibold">
                  {(generated?.ledTotalPowerW ?? 0).toFixed(2)} W
                </span>
              </div>
              <div className="flex justify-between font-mono text-[10px] text-[#b4c0d0]">
                <span>Corriente ({params.ledVoltageV}V):</span>
                <span className="text-white font-semibold">
                  {(generated?.ledTotalCurrentA ?? 0).toFixed(2)} A
                </span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'impresion' && (
          <div className="flex flex-col gap-2">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              Control de Impresión 3D (FDM)
            </h2>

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
              label="Altura máxima de impresión (Z)"
              value={params.maxPrintHeightMm}
              min={50}
              max={1000}
              step={10}
              onChange={(v) => onUpdateParams({ maxPrintHeightMm: v })}
            />

            <div className="flex flex-col gap-1 py-1.5 border-b border-[#232830]">
              <label className="text-[11px] font-medium text-[#b8c2d0]">Material de impresión</label>
              <select
                value={params.printMaterial}
                onChange={(e) => onUpdateParams({ printMaterial: e.target.value as PrintMaterial })}
                className="bg-[#121417] border border-[#2c323d] rounded px-2 py-1 text-[11px] text-[#e2e8f0] outline-none"
              >
                <option value="PETG">PETG (Recomendado Snap-Fit / LED)</option>
                <option value="ASA">ASA (Exterior UV — Recomendado)</option>
                <option value="PLA">PLA (Interior — baja flexibilidad)</option>
                <option value="ABS">ABS (Alta tenacidad)</option>
              </select>
              <div
                className={`mt-1 p-2 rounded border text-[10px] leading-snug ${
                  matSnap.fatigueRisk === 'alto'
                    ? 'bg-amber-950/35 border-amber-700/50 text-amber-200'
                    : 'bg-[#121417] border-[#242933] text-[#9fb0c7]'
                }`}
              >
                <div className="font-semibold mb-0.5">
                  Flexión admisible Snap-Fit: {matSnap.allowableStrainPercent}% (rotura{' '}
                  {matSnap.fractureStrainPercent}%)
                </div>
                <div>{matSnap.summary}</div>
              </div>
            </div>

            <NumericField
              label="Diámetro de boquilla"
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
              label="Número de perímetros"
              value={params.perimetersCount}
              unit="per."
              min={1}
              max={10}
              step={1}
              onChange={(v) => onUpdateParams({ perimetersCount: Math.round(v) })}
            />

            <label className="flex items-center justify-between py-1.5 text-[11px] text-[#c3cddb] cursor-pointer">
              <span>Orientar piezas planas en Z=0 al exportar STL</span>
              <input
                type="checkbox"
                checked={params.orientBaseFlatForExport}
                onChange={(e) => onUpdateParams({ orientBaseFlatForExport: e.target.checked })}
                className="accent-[#3b82f6]"
              />
            </label>
          </div>
        )}

        {activeTab === 'exportacion' && (
          <div className="flex flex-col gap-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
              Validación Previa y Exportación
            </h2>

            {generated ? (
              <ValidationPanel
                issues={generated.validationIssues}
                overallStatus={generated.overallStatus}
                virtualAssembly={generated.virtualAssembly}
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
                  <span>Corrige los errores críticos (ROJO) antes de exportar archivos STL.</span>
                </div>
              )}

              <button
                type="button"
                disabled={!generated?.canExportStl}
                onClick={onExportBodyStl}
                className="w-full py-2 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[11px] font-medium text-[#e2e8f0] flex items-center justify-between cursor-pointer"
              >
                <span className="truncate">{exportNames.bodyStl}</span>
                <Download className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
              </button>

              <button
                type="button"
                disabled={!generated?.canExportStl}
                onClick={onExportBaseStl}
                className="w-full py-2 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[11px] font-medium text-[#e2e8f0] flex items-center justify-between cursor-pointer"
              >
                <span className="truncate">{exportNames.baseStl}</span>
                <Download className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
              </button>

              <button
                type="button"
                disabled={!generated || generated.acrylicPolygons.length === 0}
                onClick={onExportAcrylicDxf}
                className="w-full py-2 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[11px] font-medium text-[#e2e8f0] flex items-center justify-between cursor-pointer"
              >
                <span className="truncate">{exportNames.acrylicDxf}</span>
                <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              </button>

              <button
                type="button"
                disabled={!generated?.canExportStl}
                onClick={onExport3mf}
                className="w-full py-2 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[11px] font-medium text-[#e2e8f0] flex items-center justify-between cursor-pointer"
              >
                <span className="truncate">{exportNames.threeMf}</span>
                <CheckCircle2 className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
              </button>

              <button
                type="button"
                disabled={!generated}
                onClick={onExportHardwareTxt}
                className="w-full py-2 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[11px] font-medium text-[#e2e8f0] flex items-center justify-between cursor-pointer"
              >
                <span className="truncate">
                  {isSnapFit ? 'Manual Montaje & Snap-Fit (.txt)' : 'Hoja Tornillería & LEDs (.txt)'}
                </span>
                <FileSpreadsheet className="w-3.5 h-3.5 text-[#94a3b8] shrink-0" />
              </button>

              <button
                type="button"
                disabled={!generated?.canExportStl}
                onClick={onExportLetterZip}
                className="w-full mt-1 py-2.5 px-3 rounded bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-40 text-[12px] font-semibold text-white flex items-center justify-center gap-2 cursor-pointer"
              >
                <Archive className="w-4 h-4" />
                <span>Descargar Paquete ZIP (Pieza actual)</span>
              </button>

              {dxfResult && dxfResult.letters.length > 1 && (
                <button
                  type="button"
                  disabled={isExportingAll}
                  onClick={onExportAllLettersZip}
                  className="w-full py-2 px-3 rounded bg-[#1b2230] hover:bg-[#232d40] border border-[#3b82f6]/50 disabled:opacity-50 text-[11px] font-semibold text-[#93c5fd] flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  <span>
                    {isExportingAll
                      ? 'Generando todas las letras...'
                      : `Exportar TODAS las letras (${dxfResult.letters.length}) en ZIP`}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
};
