import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FlaskConical,
  Printer,
  ShieldCheck,
  SlidersHorizontal,
} from 'lucide-react';
import {
  MATERIAL_ENGINEERING_PROFILES,
  PRINTER_HARDWARE_SPECS,
  combinedProfileToParamsPatch,
} from '../cad/materialProfiles';
import { computePlateLayout } from '../cad/plateLayout';
import { collectPrintableParts } from '../cad/threeMfExporter';
import type {
  CombinedManufacturingProfile,
  CorporeoParams,
  DxfParseResult,
  GeneratedLetterResult,
  PrintMaterial,
  PrinterModelId,
} from '../types/corporeo';
import { ManufacturingConfigPanel } from './ManufacturingConfigPanel';
import { SlicerExportPanel } from './SlicerExportPanel';
import { ValidationPanel } from './ValidationPanel';

interface ManufacturingWorkspaceProps {
  params: CorporeoParams;
  dxfResult: DxfParseResult | null;
  generated: GeneratedLetterResult | null;
  combinedProfiles: CombinedManufacturingProfile[];
  isExportingAll: boolean;
  onUpdateParams: (patch: Partial<CorporeoParams>) => void;
  onProfilesChange: (next: CombinedManufacturingProfile[]) => void;
  onOpenCalibration: () => void;
  onOpenDesign: () => void;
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

const PRINTER_CARDS: Array<{
  id: PrinterModelId;
  title: string;
  subtitle: string;
  volume: string;
}> = [
  {
    id: 'bambu-p1s',
    title: 'Bambu Lab P1S',
    subtitle: 'CoreXY · Cámara cerrada',
    volume: '256 × 256 × 256 mm',
  },
  {
    id: 'elegoo-neptune-4-plus',
    title: 'Elegoo Neptune 4 Plus',
    subtitle: 'Gran formato · Abierta',
    volume: '320 × 320 × 385 mm',
  },
  {
    id: 'custom',
    title: 'Personalizada',
    subtitle: 'Dimensiones y tolerancias libres',
    volume: 'Configurable',
  },
];

const FILAMENT_SWATCHES: Array<{
  id: PrintMaterial;
  label: string;
  color: string;
  note: string;
}> = [
  { id: 'PETG', label: 'PETG', color: '#0F766E', note: 'Snap-Fit' },
  { id: 'PLA_PLUS', label: 'PLA+', color: '#0B5CAD', note: 'Rígido' },
  { id: 'PLA', label: 'PLA', color: '#475569', note: 'Interior' },
  { id: 'ASA', label: 'ASA', color: '#B45309', note: 'Exterior UV' },
  { id: 'ABS', label: 'ABS', color: '#334155', note: 'Alta temp.' },
];

const PART_COLORS = ['#38BDF8', '#10B981', '#F59E0B', '#A78BFA'];

export const ManufacturingWorkspace: React.FC<ManufacturingWorkspaceProps> = ({
  params,
  dxfResult,
  generated,
  combinedProfiles,
  isExportingAll,
  onUpdateParams,
  onProfilesChange,
  onOpenCalibration,
  onOpenDesign,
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
  const [rightMode, setRightMode] = useState<'export' | 'params'>('export');
  const spec = PRINTER_HARDWARE_SPECS[params.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
  const matProfile = MATERIAL_ENGINEERING_PROFILES[params.printMaterial];

  const layout = useMemo(() => {
    if (!generated) return null;
    const parts = collectPrintableParts(generated, params);
    if (parts.length === 0) return null;
    return computePlateLayout(parts, params);
  }, [generated, params]);

  const applySelection = (printerModel: PrinterModelId, material: PrintMaterial) => {
    const match = combinedProfiles.find(
      (p) => p.printerModel === printerModel && p.material === material
    );
    if (match) {
      onUpdateParams(combinedProfileToParamsPatch(match));
      return;
    }
    const nextSpec = PRINTER_HARDWARE_SPECS[printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
    onUpdateParams({
      printerModel,
      printMaterial: material,
      printerProfile:
        printerModel === 'bambu-p1s'
          ? 'bambu-p1s'
          : printerModel === 'elegoo-neptune-4-plus'
            ? 'elegoo-neptune-4-plus'
            : 'custom',
      bedWidthMm: nextSpec.bedWidthMm,
      bedDepthMm: nextSpec.bedDepthMm,
      maxPrintHeightMm: nextSpec.maxPrintHeightMm,
      activeProfileId: `custom-${printerModel}-${material}`,
    });
  };

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden bg-[#F4F5F7] text-[#0F172A]">
      {/* Left Column: Visual Printer & Filament Selector */}
      <aside className="w-full lg:w-[278px] xl:w-[292px] bg-white border-b lg:border-b-0 lg:border-r border-[rgba(15,23,42,0.09)] flex flex-col shrink-0 overflow-y-auto p-4 gap-5">
        <div>
          <h1 className="text-[14px] font-semibold text-[#0F172A] flex items-center gap-2">
            <Printer className="w-4 h-4 text-[#0B5CAD]" />
            <span>Fabricación FDM</span>
          </h1>
          <p className="text-[11.5px] text-[#64748B] mt-0.5">
            Seleccioná impresora y filamento para ajustar cama, tolerancias y salida 3MF.
          </p>
        </div>

        {/* Visual Printer Cards */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Impresora activa
          </h2>
          <div className="flex flex-col gap-2">
            {PRINTER_CARDS.map((card) => {
              const active = params.printerModel === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => applySelection(card.id, params.printMaterial)}
                  className={`p-3 rounded-[10px] border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#0F172A] border-[#0F172A] text-white'
                      : 'bg-[#F8FAFC] border-[rgba(15,23,42,0.1)] text-[#0F172A] hover:border-[rgba(15,23,42,0.25)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold">{card.title}</span>
                    {active && <CheckCircle2 className="w-3.5 h-3.5 text-[#7DD3FC] shrink-0" />}
                  </div>
                  <div
                    className={`text-[11px] mt-0.5 ${active ? 'text-[#CBD5E1]' : 'text-[#64748B]'}`}
                  >
                    {card.subtitle}
                  </div>
                  <div
                    className={`text-[10.5px] font-mono tabular-nums mt-1.5 ${
                      active ? 'text-[#7DD3FC]' : 'text-[#475569]'
                    }`}
                  >
                    {card.id === 'custom'
                      ? `${params.bedWidthMm} × ${params.bedDepthMm} × ${params.maxPrintHeightMm} mm`
                      : card.volume}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Visual Filament Swatches */}
        <section className="space-y-2">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
            Material / filamento
          </h2>
          <div className="grid grid-cols-2 gap-1.5">
            {FILAMENT_SWATCHES.map((sw) => {
              const active = params.printMaterial === sw.id;
              return (
                <button
                  key={sw.id}
                  type="button"
                  onClick={() => applySelection(params.printerModel, sw.id)}
                  className={`p-2 rounded-[8px] border text-left flex items-center gap-2 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#EFF6FF] border-[#0B5CAD] text-[#0F172A]'
                      : 'bg-white border-[rgba(15,23,42,0.1)] text-[#334155] hover:border-[rgba(15,23,42,0.22)]'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                    style={{ backgroundColor: sw.color }}
                  />
                  <div className="min-w-0">
                    <div className="text-[11.5px] font-semibold leading-tight">{sw.label}</div>
                    <div className="text-[10px] text-[#64748B] truncate">{sw.note}</div>
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-[10.5px] text-[#64748B] leading-snug">
            Boquilla <span className="font-mono">{params.nozzleTempC}°C</span> · Cama{' '}
            <span className="font-mono">{params.bedTempC}°C</span> · ε adm. Z{' '}
            <span className="font-mono">{matProfile.allowableStrainPercent}%</span>
          </p>
        </section>

        {/* Quick Calibration Action */}
        <div className="pt-2 border-t border-[rgba(15,23,42,0.08)] mt-auto">
          <button
            type="button"
            onClick={onOpenCalibration}
            className="w-full h-9 px-3 rounded-[8px] st-btn-secondary text-[#0B5CAD] text-[12px] font-medium flex items-center justify-center gap-2 cursor-pointer"
          >
            <FlaskConical className="w-4 h-4" />
            <span>Laboratorio de calibración</span>
          </button>
        </div>
      </aside>

      {/* Center Wide Stage: Large 2D Print Bed Plate Preview + 3-Level Validation */}
      <main className="flex-1 min-w-0 overflow-y-auto p-4 lg:p-6 flex flex-col gap-5">
        {!generated ? (
          <div className="flex-1 bg-white border border-[rgba(15,23,42,0.09)] rounded-[12px] flex flex-col items-center justify-center text-center p-10 gap-3">
            <Printer className="w-7 h-7 text-[#94A3B8]" />
            <h2 className="text-[15px] font-semibold text-[#0F172A]">
              Sin pieza activa para preparar en cama
            </h2>
            <p className="text-[12.5px] text-[#64748B] max-w-md leading-relaxed">
              Importá un archivo DXF en el espacio de Diseño para inspeccionar la distribución en la
              cama de {spec.name}, validar encastres y exportar a Bambu Studio u OrcaSlicer.
            </p>
            <button
              type="button"
              onClick={onOpenDesign}
              className="mt-1 h-9 px-4 rounded-[8px] st-btn-primary text-[12.5px] font-medium flex items-center gap-1.5 cursor-pointer"
            >
              <span>Ir a Diseño</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <>
            {/* Large 2D Bed Preview Card */}
            <section className="bg-white border border-[rgba(15,23,42,0.09)] rounded-[12px] p-4 lg:p-5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[14px] font-semibold text-[#0F172A]">
                    Cama de impresión — {spec.name}
                  </h2>
                  <p className="text-[11.5px] text-[#64748B]">
                    Distribución automática 3MF en milímetros para la letra{' '}
                    <strong className="text-[#0F172A]">{generated.letterName}</strong>
                  </p>
                </div>
                {layout && (
                  <div className="flex items-center gap-3 text-[11.5px] font-mono tabular-nums">
                    <span className="text-[#475569]">
                      Ocupado: {layout.usedWidthMm.toFixed(0)} × {layout.usedDepthMm.toFixed(0)} mm
                    </span>
                    <span
                      className={`font-sans font-semibold ${
                        layout.allFitInBed && !layout.hasCollisions
                          ? 'text-[#0F766E]'
                          : 'text-[#B45309]'
                      }`}
                    >
                      {layout.allFitInBed && !layout.hasCollisions
                        ? 'Listo para laminar'
                        : 'Revisar dimensiones'}
                    </span>
                  </div>
                )}
              </div>

              {layout && (
                <div className="rounded-[10px] bg-[#14181F] border border-[rgba(15,23,42,0.16)] p-4 flex items-center justify-center">
                  <svg
                    viewBox={`0 0 ${layout.bedWidthMm} ${layout.bedDepthMm}`}
                    className="w-full max-w-[460px] max-h-[340px] rounded-[6px] bg-[#0F131A] border border-[rgba(255,255,255,0.14)]"
                  >
                    {/* Subtle drafting grid lines */}
                    {[0.25, 0.5, 0.75].map((f) => (
                      <React.Fragment key={f}>
                        <line
                          x1={layout.bedWidthMm * f}
                          y1={0}
                          x2={layout.bedWidthMm * f}
                          y2={layout.bedDepthMm}
                          stroke="#1E293B"
                          strokeWidth={1}
                        />
                        <line
                          x1={0}
                          y1={layout.bedDepthMm * f}
                          x2={layout.bedWidthMm}
                          y2={layout.bedDepthMm * f}
                          stroke="#1E293B"
                          strokeWidth={1}
                        />
                      </React.Fragment>
                    ))}
                    {layout.items.map((item, idx) => {
                      const svgY = layout.bedDepthMm - item.plateY - item.depthMm;
                      const color = item.fitsInBed
                        ? PART_COLORS[idx % PART_COLORS.length]
                        : '#F43F5E';
                      return (
                        <g key={item.name}>
                          <rect
                            x={item.plateX}
                            y={svgY}
                            width={item.widthMm}
                            height={item.depthMm}
                            fill={color}
                            fillOpacity={0.28}
                            stroke={color}
                            strokeWidth={Math.max(1.4, layout.bedWidthMm / 150)}
                          />
                          <text
                            x={item.plateX + item.widthMm * 0.5}
                            y={svgY + item.depthMm * 0.5}
                            fill="#F8FAFC"
                            fontSize={Math.max(10, Math.min(20, item.widthMm * 0.16))}
                            textAnchor="middle"
                            dominantBaseline="central"
                            fontFamily="IBM Plex Mono, monospace"
                          >
                            {item.label}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}

              {layout && layout.warnings.length > 0 && (
                <div className="space-y-1">
                  {layout.warnings.map((w, i) => (
                    <div
                      key={i}
                      className="text-[11.5px] text-[#92400E] bg-[#FFFBEB] border border-[#B45309]/25 rounded-[7px] px-3 py-2 flex items-start gap-2"
                    >
                      <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Full 3-Level Technical Validation Card */}
            <section className="bg-white border border-[rgba(15,23,42,0.09)] rounded-[12px] p-4 lg:p-5 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#0B5CAD]" />
                <h2 className="text-[14px] font-semibold text-[#0F172A]">
                  Validación técnica en 3 niveles
                </h2>
              </div>
              <ValidationPanel
                issues={generated.validationIssues}
                overallStatus={generated.overallStatus}
                virtualAssembly={generated.virtualAssembly}
                mechanicalReport={generated.mechanicalReport}
                thicknessMeasurements={generated.thicknessMeasurements}
                distributionDiagnostics={generated.distributionDiagnostics}
              />
            </section>
          </>
        )}
      </main>

      {/* Right Column: Export Actions & Fine Parameters */}
      <aside className="w-full lg:w-[348px] xl:w-[368px] bg-white border-t lg:border-t-0 lg:border-l border-[rgba(15,23,42,0.09)] flex flex-col shrink-0 min-h-0">
        <div
          role="tablist"
          aria-label="Opciones de fabricación"
          className="grid grid-cols-2 border-b border-[rgba(15,23,42,0.09)] px-2 bg-white shrink-0"
        >
          <button
            type="button"
            role="tab"
            aria-selected={rightMode === 'export'}
            onClick={() => setRightMode('export')}
            className={`relative py-3 text-[12px] flex items-center justify-center gap-1.5 cursor-pointer ${
              rightMode === 'export'
                ? 'font-semibold text-[#0F172A]'
                : 'font-medium text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Salida y 3MF</span>
            {rightMode === 'export' && (
              <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-[#0B5CAD]" />
            )}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={rightMode === 'params'}
            onClick={() => setRightMode('params')}
            className={`relative py-3 text-[12px] flex items-center justify-center gap-1.5 cursor-pointer ${
              rightMode === 'params'
                ? 'font-semibold text-[#0F172A]'
                : 'font-medium text-[#64748B] hover:text-[#0F172A]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Parámetros</span>
            {rightMode === 'params' && (
              <span className="absolute bottom-0 left-2 right-2 h-[2px] bg-[#0B5CAD]" />
            )}
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {rightMode === 'export' ? (
            <SlicerExportPanel
              params={params}
              dxfResult={dxfResult}
              generated={generated}
              isExportingAll={isExportingAll}
              hideBedPreview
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
          ) : (
            <ManufacturingConfigPanel
              params={params}
              generated={generated}
              profiles={combinedProfiles}
              onProfilesChange={onProfilesChange}
              onUpdateParams={onUpdateParams}
              onOpenCalibration={onOpenCalibration}
            />
          )}
        </div>
      </aside>
    </div>
  );
};
