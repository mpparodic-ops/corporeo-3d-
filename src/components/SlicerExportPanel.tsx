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

interface SlicerExportPanelProps {
  params: CorporeoParams;
  dxfResult: DxfParseResult | null;
  generated: GeneratedLetterResult | null;
  isExportingAll: boolean;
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

const PART_COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#a855f7'];

export const SlicerExportPanel: React.FC<SlicerExportPanelProps> = ({
  params,
  dxfResult,
  generated,
  isExportingAll,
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
    <div className="flex flex-col gap-2.5 pt-2 border-t border-[#252b35]">
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#7DD3FC]">
        Exportar para Impresión 3D
      </h3>

      {/* Pre-export summary */}
      {generated && (
        <div className="p-2 rounded bg-[#10141b] border border-[#252f3f] text-[10px] flex flex-col gap-1">
          <div className="flex justify-between">
            <span className="text-[#8a9bb3]">Impresora:</span>
            <span className="text-white font-semibold">{spec.name}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8a9bb3]">Filamento:</span>
            <span className="text-[#6ee7b7] font-medium">
              {params.printMaterial === 'PLA_PLUS' ? 'PLA Plus' : params.printMaterial}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8a9bb3]">Letra (2D × prof.):</span>
            <span className="font-mono text-[#F8FAFC]">
              {generated.bbox2D.width.toFixed(0)}×{generated.bbox2D.height.toFixed(0)}×
              {params.totalDepthMm.toFixed(0)} mm
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#8a9bb3]">Piezas / Avisos:</span>
            <span className="font-mono text-[#F8FAFC]">
              {layout?.items.length ?? 0} STL · {warningCount} aviso{warningCount === 1 ? '' : 's'}
            </span>
          </div>
          {layout && (
            <div className="flex justify-between">
              <span className="text-[#8a9bb3]">Cama ({layout.bedWidthMm}×{layout.bedDepthMm}):</span>
              <span
                className={
                  layout.allFitInBed && !layout.hasCollisions
                    ? 'text-emerald-300 font-semibold'
                    : 'text-amber-300 font-semibold'
                }
              >
                {layout.allFitInBed && !layout.hasCollisions ? 'Cabe sin colisiones' : 'Revisar tamaño'}
              </span>
            </div>
          )}
          <div className="text-[9.5px] text-[#8fa1b9] pt-0.5 border-t border-[#1e2633]">
            Orientación: {orientation.recommendedBodyOrientation}
          </div>
        </div>
      )}

      {/* Mini 2D Bed Preview SVG */}
      {layout && (
        <div className="p-2 rounded bg-[#0d1016] border border-[#242c3b] flex flex-col gap-1">
          <div className="flex items-center justify-between text-[9.5px] text-[#8fa1b9]">
            <span>Vista previa cama 3MF ({spec.shortName})</span>
            <span className="font-mono">
              {layout.usedWidthMm.toFixed(0)}×{layout.usedDepthMm.toFixed(0)} mm
            </span>
          </div>
          <svg
            viewBox={`0 0 ${layout.bedWidthMm} ${layout.bedDepthMm}`}
            className="w-full max-h-40 rounded bg-[#141821] border border-[#2d3748]"
          >
            {/* subtle bed grid */}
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
              const color = item.fitsInBed ? PART_COLORS[idx % PART_COLORS.length] : '#ef4444';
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
                    fill="#f8fafc"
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
            <div key={i} className="text-[9.5px] text-amber-300 flex items-start gap-1 leading-snug">
              <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Critical blocker notice */}
      {generated && !generated.canExportStl && (
        <div className="p-2 rounded bg-rose-950/40 border border-rose-700/60 text-rose-200 text-[10px] flex items-center gap-1.5">
          <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0" />
          <span>Corrige los errores críticos (ROJO) antes de exportar STL/3MF.</span>
        </div>
      )}

      {/* Slicer Direct Flow Buttons */}
      <div className="grid grid-cols-1 gap-1.5">
        <button
          type="button"
          disabled={!generated?.canExportStl || busySlicer}
          onClick={() => void handleLaunch('Bambu Studio')}
          className="w-full py-2 px-3 rounded bg-[#007a5a] hover:bg-[#00664b] disabled:opacity-40 text-[11px] font-bold text-white flex items-center justify-between cursor-pointer"
        >
          <span>ABRIR EN BAMBU STUDIO (.3mf)</span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        </button>

        <button
          type="button"
          disabled={!generated?.canExportStl || busySlicer}
          onClick={() => void handleLaunch('OrcaSlicer')}
          className="w-full py-2 px-3 rounded bg-[#1d4ed8] hover:bg-[#1e40af] disabled:opacity-40 text-[11px] font-bold text-white flex items-center justify-between cursor-pointer"
        >
          <span>ABRIR EN ORCASLICER (.3mf)</span>
          <ExternalLink className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>

      {/* Honest Browser-to-Slicer Instructions Card */}
      {slicerGuide && (
        <div className="p-2.5 rounded bg-[#111c29] border border-[#2c4b6e] text-[10px] text-[#cfe0f5] flex flex-col gap-1">
          <div className="flex items-center justify-between font-semibold text-white">
            <span className="flex items-center gap-1">
              <Info className="w-3.5 h-3.5 text-[#38bdf8]" />
              Archivo descargado para {slicerGuide.slicer}
            </span>
            <button
              type="button"
              onClick={() => setSlicerGuide(null)}
              className="text-[#8ba2be] hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="font-mono text-[9.5px] text-[#7dd3fc] truncate">{slicerGuide.fileName}</div>
          <p className="leading-snug text-[#b5c9e3]">
            Los navegadores no pueden lanzar apps locales ni leer rutas <code>file://</code> directamente.
            Abrí <strong>{slicerGuide.slicer}</strong> y arrastrá el <code>.3mf</code> descargado (o usá clic derecho → Abrir con en Windows/macOS).
          </p>
          <p className="leading-snug text-[#94a3b8]">
            El <strong>.3mf</strong> incluye geometría manifold en mm, nombres de pieza y posición en cama sin colisiones.
            Los ajustes de corte (temp., velocidad, relleno) van aparte en los JSON/PDF del proyecto completo.
          </p>
        </div>
      )}

      {/* Full Organized Project Export */}
      <button
        type="button"
        disabled={!generated?.canExportStl}
        onClick={onExportFullProjectZip}
        className="w-full py-2.5 px-3 rounded mp-gradient-btn disabled:opacity-40 text-[11.5px] font-bold text-white flex items-center justify-center gap-2 cursor-pointer"
      >
        <FolderArchive className="w-4 h-4 shrink-0" />
        <span>EXPORTAR PROYECTO COMPLETO (PDF + 3MF + STL)</span>
      </button>

      {/* Individual files */}
      <div className="flex flex-col gap-1 pt-1 border-t border-[rgba(148,163,184,0.14)]">
        <button
          type="button"
          disabled={!generated?.canExportStl}
          onClick={onExportBodyStl}
          className="w-full py-1.5 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[10.5px] font-medium text-[#F8FAFC] flex items-center justify-between cursor-pointer"
        >
          <span className="truncate">{exportNames.bodyStl}</span>
          <Download className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
        </button>

        <button
          type="button"
          disabled={!generated?.canExportStl}
          onClick={onExportBaseStl}
          className="w-full py-1.5 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[10.5px] font-medium text-[#F8FAFC] flex items-center justify-between cursor-pointer"
        >
          <span className="truncate">{exportNames.baseStl}</span>
          <Download className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
        </button>

        {generated?.retainerExportMesh && generated.retainerPartName && (
          <button
            type="button"
            disabled={!generated.canExportStl}
            onClick={onExportRetainerStl}
            className="w-full py-1.5 px-3 rounded bg-[#142c24] hover:bg-[#1a3a2f] border border-emerald-700/50 disabled:opacity-40 text-[10.5px] font-medium text-emerald-200 flex items-center justify-between cursor-pointer"
          >
            <span className="truncate">{exportNames.retainerStl}</span>
            <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          </button>
        )}

        <button
          type="button"
          disabled={!generated || generated.acrylicPolygons.length === 0}
          onClick={onExportAcrylicDxf}
          className="w-full py-1.5 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[10.5px] font-medium text-[#F8FAFC] flex items-center justify-between cursor-pointer"
        >
          <span className="truncate">{exportNames.acrylicDxf}</span>
          <Download className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        </button>

        <button
          type="button"
          disabled={!generated?.canExportStl}
          onClick={onExport3mf}
          className="w-full py-1.5 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[10.5px] font-medium text-[#F8FAFC] flex items-center justify-between cursor-pointer"
        >
          <span className="truncate">{exportNames.threeMf}</span>
          <CheckCircle2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
        </button>

        <button
          type="button"
          disabled={!generated}
          onClick={onExportHardwareTxt}
          className="w-full py-1.5 px-3 rounded bg-[#212733] hover:bg-[#2a3242] border border-[#354054] disabled:opacity-40 text-[10.5px] font-medium text-[#F8FAFC] flex items-center justify-between cursor-pointer"
        >
          <span className="truncate">Memoria Técnica & Protocolo (.txt)</span>
          <FileSpreadsheet className="w-3.5 h-3.5 text-[#94a3b8] shrink-0" />
        </button>

        <button
          type="button"
          onClick={onOpenCalibration}
          className="w-full py-1.5 px-3 rounded bg-[#112a33] hover:bg-[#163844] border border-[#22d3ee]/45 text-[#67e8f9] text-[10.5px] font-semibold flex items-center justify-between cursor-pointer"
        >
          <span className="truncate">PROBETAS_CALIBRACION.stl</span>
          <FlaskConical className="w-3.5 h-3.5 shrink-0" />
        </button>

        <button
          type="button"
          disabled={!generated?.canExportStl}
          onClick={onExportLetterZip}
          className="w-full py-1.5 px-3 rounded bg-[#1e2636] hover:bg-[#273247] border border-[#35435c] disabled:opacity-40 text-[10.5px] font-medium text-[#cbd5e1] flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Archive className="w-3.5 h-3.5" />
          <span>ZIP rápido (STL + DXF + 3MF + TXT)</span>
        </button>

        {dxfResult && dxfResult.letters.length > 1 && (
          <button
            type="button"
            disabled={isExportingAll}
            onClick={onExportAllLettersZip}
            className="w-full py-2 px-3 rounded bg-[#1b2230] hover:bg-[#232d40] border border-[rgba(148,163,184,0.24)] disabled:opacity-45 text-[11px] font-medium text-[#7DD3FC] cursor-pointer"
          >
            {isExportingAll
              ? 'Generando ZIP completo...'
              : `Exportar TODAS las letras (${dxfResult.letters.length})`}
          </button>
        )}
      </div>
    </div>
  );
};
