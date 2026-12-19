import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FlaskConical,
  FolderArchive,
  Info,
  ShieldAlert,
  X,
} from 'lucide-react';
import { PRINTER_HARDWARE_SPECS, assessOrientationRisk } from '../cad/materialProfiles';
import { computePlateLayout } from '../cad/plateLayout';
import {
  collectPrintableParts,
  getExportFileNames,
  sanitizeFilePrefix,
} from '../cad/threeMfExporter';
import type { CorporeoParams, DxfParseResult, GeneratedLetterResult } from '../types/corporeo';
import { CreditBadge } from './license/CreditBadge';

interface SlicerExportPanelProps {
  params: CorporeoParams;
  dxfResult: DxfParseResult | null;
  generated: GeneratedLetterResult | null;
  isExportingAll: boolean;
  hideBedPreview?: boolean;
  onOpenCalibration: () => void;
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

const PART_COLORS = ['#38BDF8', '#10B981', '#F59E0B', '#A78BFA'];

export const SlicerExportPanel: React.FC<SlicerExportPanelProps> = ({
  params,
  dxfResult,
  generated,
  isExportingAll,
  hideBedPreview = false,
  onOpenCalibration,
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
  const [slicerGuide, setSlicerGuide] = useState<{
    slicer: 'Bambu Studio' | 'OrcaSlicer';
    fileName: string;
  } | null>(null);
  const [busySlicer, setBusySlicer] = useState(false);

  const spec = PRINTER_HARDWARE_SPECS[params.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
  const orientation = assessOrientationRisk(params);
  const activePrefix = generated
    ? sanitizeFilePrefix(generated.letterName || generated.letterId)
    : 'PIEZA';
  const exportNames = getExportFileNames(
    activePrefix,
    params.assemblySystem,
    generated?.retainerPartName
  );

  const layout = useMemo(() => {
    if (!generated) return null;
    const parts = collectPrintableParts(generated, params);
    if (parts.length === 0) return null;
    return computePlateLayout(parts, params);
  }, [generated, params]);

  const warningCount = generated
    ? generated.validationIssues.filter((i) => i.severity !== 'green').length
    : 0;

  const handleLaunch = async (slicer: 'Bambu Studio' | 'OrcaSlicer') => {
    if (!generated?.canExportStl) return;
    setBusySlicer(true);
    try {
      const fileName = await onOpenInSlicer(slicer);
      if (fileName) {
        setSlicerGuide({ slicer, fileName });
      }
    } finally {
      setBusySlicer(false);
    }
  };

  return (
    <div className="flex flex-col gap-3 text-[#0F172A]">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
        Exportar para impresión 3D
      </h3>

      {generated && (
        <div className="p-3 rounded-[9px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.09)] text-[11px] flex flex-col gap-1.5">
          <div className="flex justify-between">
            <span className="text-[#64748B]">Impresora</span>
            <span className="text-[#0F172A] font-semibold">{spec.name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#64748B]">Filamento</span>
            <span className="text-[#0F766E] font-medium">
              {params.printMaterial === 'PLA_PLUS' ? 'PLA Plus' : params.printMaterial}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#64748B]">Letra (2D × prof.)</span>
            <span className="font-mono tabular-nums text-[#0F172A]">
              {generated.bbox2D.width.toFixed(0)}×{generated.bbox2D.height.toFixed(0)}×
              {params.totalDepthMm.toFixed(0)} mm
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#64748B]">Piezas / avisos</span>
            <span className="font-mono tabular-nums text-[#0F172A]">
              {layout?.items.length ?? 0} STL · {warningCount} aviso{warningCount === 1 ? '' : 's'}
            </span>
          </div>
          {layout && (
            <div className="flex justify-between">
              <span className="text-[#64748B]">
                Cama ({layout.bedWidthMm}×{layout.bedDepthMm})
              </span>
              <span
                className={
                  layout.allFitInBed && !layout.hasCollisions
                    ? 'text-[#0F766E] font-semibold'
                    : 'text-[#B45309] font-semibold'
                }
              >
                {layout.allFitInBed && !layout.hasCollisions
                  ? 'Cabe sin colisiones'
                  : 'Revisar tamaño'}
              </span>
            </div>
          )}
          <div className="text-[10.5px] text-[#64748B] pt-1 border-t border-[rgba(15,23,42,0.07)]">
            Orientación: {orientation.recommendedBodyOrientation}
          </div>
        </div>
      )}

      {/* Optional compact 2D Bed Preview SVG (hidden when displayed large in ManufacturingWorkspace) */}
      {!hideBedPreview && layout && (
        <div className="p-2.5 rounded-[9px] bg-[#14181F] border border-[rgba(15,23,42,0.14)] flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10.5px] text-[#94A3B8]">
            <span>Vista previa cama 3MF ({spec.shortName})</span>
            <span className="font-mono tabular-nums text-[#E2E8F0]">
              {layout.usedWidthMm.toFixed(0)}×{layout.usedDepthMm.toFixed(0)} mm
            </span>
          </div>
          <svg
            viewBox={`0 0 ${layout.bedWidthMm} ${layout.bedDepthMm}`}
            className="w-full max-h-40 rounded-[6px] bg-[#0F131A] border border-[rgba(255,255,255,0.1)]"
          >
            <rect
              x={0}
              y={0}
              width={layout.bedWidthMm}
              height={layout.bedDepthMm}
              fill="none"
              stroke="#334155"
              strokeWidth={Math.max(1, layout.bedWidthMm / 120)}
            />
            {layout.items.map((item, idx) => {
              const svgY = layout.bedDepthMm - item.plateY - item.depthMm;
              const color = item.fitsInBed ? PART_COLORS[idx % PART_COLORS.length] : '#F43F5E';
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
                    strokeWidth={Math.max(1.2, layout.bedWidthMm / 140)}
                  />
                  <text
                    x={item.plateX + item.widthMm * 0.5}
                    y={svgY + item.depthMm * 0.5}
                    fill="#F8FAFC"
                    fontSize={Math.max(9, Math.min(18, item.widthMm * 0.16))}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontFamily="monospace"
                  >
                    {item.label}
                  </text>
                </g>
              );
            })}
          </svg>
          {layout.warnings.map((w, i) => (
            <div key={i} className="text-[10px] text-[#FDE68A] flex items-start gap-1 leading-snug">
              <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {generated && !generated.canExportStl && (
        <div className="p-2.5 rounded-[8px] bg-[#FFF1F2] border border-[#BE123C]/25 text-[#BE123C] text-[11px] flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 shrink-0" />
          <span>Corrige los errores críticos antes de exportar STL/3MF.</span>
        </div>
      )}

      {/* Slicer Direct Flow Buttons */}
      <div className="grid grid-cols-1 gap-1.5">
        <button
          type="button"
          disabled={!generated?.canExportStl || busySlicer}
          onClick={() => void handleLaunch('Bambu Studio')}
          className="w-full h-9 px-3.5 rounded-[8px] bg-[#0F766E] hover:bg-[#0D625B] disabled:opacity-40 text-[12px] font-semibold text-white flex items-center justify-between cursor-pointer transition-colors"
        >
          <span>Abrir en Bambu Studio (.3mf)</span>
          <span className="flex items-center gap-1.5 shrink-0">
            <CreditBadge featureId="export_3mf_pack" tone="onSolid" />
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </span>
        </button>

        <button
          type="button"
          disabled={!generated?.canExportStl || busySlicer}
          onClick={() => void handleLaunch('OrcaSlicer')}
          className="w-full h-9 px-3.5 rounded-[8px] bg-[#0B5CAD] hover:bg-[#094A8C] disabled:opacity-40 text-[12px] font-semibold text-white flex items-center justify-between cursor-pointer transition-colors"
        >
          <span>Abrir en OrcaSlicer (.3mf)</span>
          <span className="flex items-center gap-1.5 shrink-0">
            <CreditBadge featureId="export_3mf_pack" tone="onSolid" />
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </span>
        </button>
      </div>

      {/* Honest Browser-to-Slicer Instructions Card */}
      {slicerGuide && (
        <div className="p-3 rounded-[9px] bg-[#EFF6FF] border border-[#0B5CAD]/25 text-[11px] text-[#1E3A8A] flex flex-col gap-1.5">
          <div className="flex items-center justify-between font-semibold text-[#0F172A]">
            <span className="flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 text-[#0B5CAD]" />
              Archivo descargado para {slicerGuide.slicer}
            </span>
            <button
              type="button"
              onClick={() => setSlicerGuide(null)}
              className="text-[#64748B] hover:text-[#0F172A] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="font-mono text-[10.5px] text-[#0B5CAD] truncate">
            {slicerGuide.fileName}
          </div>
          <p className="leading-snug text-[#334155]">
            Los navegadores no pueden lanzar apps locales directamente. Abrí{' '}
            <strong>{slicerGuide.slicer}</strong> y arrastrá el archivo <code>.3mf</code>{' '}
            descargado.
          </p>
        </div>
      )}

      {/* Full Organized Project Export */}
      <button
        type="button"
        disabled={!generated?.canExportStl}
        onClick={onExportFullProjectZip}
        className="w-full h-10 px-3.5 rounded-[8px] st-btn-primary disabled:opacity-40 text-[12px] font-medium flex items-center justify-center gap-2 cursor-pointer"
      >
        <FolderArchive className="w-4 h-4 shrink-0" />
        <span>Proyecto completo (PDF + 3MF + STL)</span>
        <CreditBadge featureId="export_3mf_pack" tone="onSolid" />
      </button>

      {/* Individual files */}
      <div className="flex flex-col gap-1.5 pt-2 border-t border-[rgba(15,23,42,0.08)]">
        <button
          type="button"
          disabled={!generated?.canExportStl}
          onClick={onExportBodyStl}
          className="w-full h-8 px-3 rounded-[7px] bg-white hover:bg-[#F8FAFC] border border-[rgba(15,23,42,0.12)] disabled:opacity-40 text-[11.5px] font-medium text-[#0F172A] flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="truncate">{exportNames.bodyStl}</span>
          <span className="flex items-center gap-1.5 shrink-0">
            <CreditBadge featureId="export_stl" />
            <Download className="w-3.5 h-3.5 text-[#0B5CAD] shrink-0" />
          </span>
        </button>

        <button
          type="button"
          disabled={!generated?.canExportStl}
          onClick={onExportBaseStl}
          className="w-full h-8 px-3 rounded-[7px] bg-white hover:bg-[#F8FAFC] border border-[rgba(15,23,42,0.12)] disabled:opacity-40 text-[11.5px] font-medium text-[#0F172A] flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="truncate">{exportNames.baseStl}</span>
          <span className="flex items-center gap-1.5 shrink-0">
            <CreditBadge featureId="export_stl" />
            <Download className="w-3.5 h-3.5 text-[#0B5CAD] shrink-0" />
          </span>
        </button>

        {generated?.retainerExportMesh && generated.retainerPartName && (
          <button
            type="button"
            disabled={!generated.canExportStl}
            onClick={onExportRetainerStl}
            className="w-full h-8 px-3 rounded-[7px] bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#0F766E]/25 disabled:opacity-40 text-[11.5px] font-medium text-[#0F766E] flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="truncate">{exportNames.retainerStl}</span>
            <span className="flex items-center gap-1.5 shrink-0">
              <CreditBadge featureId="export_stl" />
              <Download className="w-3.5 h-3.5 shrink-0" />
            </span>
          </button>
        )}

        <button
          type="button"
          disabled={!generated || generated.acrylicPolygons.length === 0}
          onClick={onExportAcrylicDxf}
          className="w-full h-8 px-3 rounded-[7px] bg-white hover:bg-[#F8FAFC] border border-[rgba(15,23,42,0.12)] disabled:opacity-40 text-[11.5px] font-medium text-[#0F172A] flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="truncate">{exportNames.acrylicDxf}</span>
          <span className="flex items-center gap-1.5 shrink-0">
            <CreditBadge featureId="export_dxf" />
            <Download className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
          </span>
        </button>

        <button
          type="button"
          disabled={!generated?.canExportStl}
          onClick={onExport3mf}
          className="w-full h-8 px-3 rounded-[7px] bg-white hover:bg-[#F8FAFC] border border-[rgba(15,23,42,0.12)] disabled:opacity-40 text-[11.5px] font-medium text-[#0F172A] flex items-center justify-between gap-2 cursor-pointer"
        >
          <span className="truncate">{exportNames.threeMf}</span>
          <span className="flex items-center gap-1.5 shrink-0">
            <CreditBadge featureId="export_3mf_pack" />
            <CheckCircle2 className="w-3.5 h-3.5 text-[#0B5CAD] shrink-0" />
          </span>
        </button>

        <button
          type="button"
          disabled={!generated}
          onClick={onExportHardwareTxt}
          className="w-full h-8 px-3 rounded-[7px] bg-white hover:bg-[#F8FAFC] border border-[rgba(15,23,42,0.12)] disabled:opacity-40 text-[11.5px] font-medium text-[#0F172A] flex items-center justify-between cursor-pointer"
        >
          <span className="truncate">Memoria técnica y protocolo (.txt)</span>
          <FileSpreadsheet className="w-3.5 h-3.5 text-[#64748B] shrink-0" />
        </button>

        <button
          type="button"
          onClick={onOpenCalibration}
          className="w-full h-8 px-3 rounded-[7px] bg-[#EFF6FF] hover:bg-[#DBEAFE] border border-[#0B5CAD]/25 text-[#0B5CAD] text-[11.5px] font-medium flex items-center justify-between cursor-pointer"
        >
          <span className="truncate">Probetas de calibración (.stl)</span>
          <FlaskConical className="w-3.5 h-3.5 shrink-0" />
        </button>

        <button
          type="button"
          disabled={!generated?.canExportStl}
          onClick={onExportLetterZip}
          className="w-full h-8 px-3 rounded-[7px] bg-[#F8FAFC] hover:bg-[#EEF0F4] border border-[rgba(15,23,42,0.1)] disabled:opacity-40 text-[11.5px] font-medium text-[#334155] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Archive className="w-3.5 h-3.5" />
          <span>ZIP rápido (STL + DXF + 3MF + TXT)</span>
          <CreditBadge featureId="export_3mf_pack" />
        </button>

        {dxfResult && dxfResult.letters.length > 1 && (
          <button
            type="button"
            disabled={isExportingAll}
            onClick={onExportAllLettersZip}
            className="w-full h-9 px-3 rounded-[8px] st-btn-secondary disabled:opacity-45 text-[11.5px] font-semibold text-[#0B5CAD] flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <span>
              {isExportingAll
                ? 'Generando ZIP completo...'
                : `Exportar todas las letras (${dxfResult.letters.length})`}
            </span>
            <CreditBadge featureId="export_3mf_pack" />
          </button>
        )}
      </div>
    </div>
  );
};
