import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Download,
  FlaskConical,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  MATERIAL_ENGINEERING_PROFILES,
  PRINTER_HARDWARE_SPECS,
  assessOrientationRisk,
  combinedProfileToParamsPatch,
} from '../cad/materialProfiles';
import {
  deleteCombinedProfile,
  downloadBlob,
  duplicateCombinedProfile,
  exportCombinedProfilesJson,
  importCombinedProfilesJson,
  saveCombinedProfile,
} from '../storage/projectStorage';
import type {
  CombinedManufacturingProfile,
  CorporeoParams,
  GeneratedLetterResult,
  PrintMaterial,
  PrinterModelId,
} from '../types/corporeo';
import { NumericField } from './ui/NumericField';

interface ManufacturingConfigPanelProps {
  params: CorporeoParams;
  generated: GeneratedLetterResult | null;
  profiles: CombinedManufacturingProfile[];
  onProfilesChange: (next: CombinedManufacturingProfile[]) => void;
  onUpdateParams: (patch: Partial<CorporeoParams>) => void;
  onOpenCalibration: () => void;
}

const MATERIAL_LABELS: Record<PrintMaterial, string> = {
  PETG: 'PETG (Recomendado Snap-Fit)',
  PLA_PLUS: 'PLA Plus (Editable según marca)',
  PLA: 'PLA (Interior — frágil en Z)',
  ASA: 'ASA (Exterior UV — cámara cerrada)',
  ABS: 'ABS (Alta temp. — cámara cerrada)',
};

export const ManufacturingConfigPanel: React.FC<ManufacturingConfigPanelProps> = ({
  params,
  generated,
  profiles,
  onProfilesChange,
  onUpdateParams,
  onOpenCalibration,
}) => {
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const spec = PRINTER_HARDWARE_SPECS[params.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
  const matProfile = MATERIAL_ENGINEERING_PROFILES[params.printMaterial];
  const orientation = assessOrientationRisk(params);
  const activeProfile = profiles.find((p) => p.id === params.activeProfileId) ?? profiles[0];

  const notify = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback(null), 3200);
  };

  const applyComboForSelection = (printerModel: PrinterModelId, material: PrintMaterial) => {
    const match = profiles.find((p) => p.printerModel === printerModel && p.material === material);
    if (match) {
      onUpdateParams(combinedProfileToParamsPatch(match));
      notify(`Perfil cargado: ${match.name}`);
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

  const snapshotCurrentProfile = (base?: CombinedManufacturingProfile): CombinedManufacturingProfile => ({
    id: base?.id ?? params.activeProfileId,
    name:
      base?.name ??
      `${spec.name} + ${params.printMaterial === 'PLA_PLUS' ? 'PLA Plus' : params.printMaterial}`,
    isBuiltIn: base?.isBuiltIn ?? false,
    printerModel: params.printerModel,
    material: params.printMaterial,
    filamentBrand: params.filamentBrand,
    slicerProfileName: params.slicerProfileName,
    nozzleDiameterMm: params.nozzleDiameterMm,
    extrusionWidthMm: params.extrusionWidthMm,
    layerHeightMm: params.layerHeightMm,
    perimetersCount: params.perimetersCount,
    infillPercent: params.infillPercent,
    nozzleTempC: params.nozzleTempC,
    bedTempC: params.bedTempC,
    printSpeedMmS: params.printSpeedMmS,
    accelerationMmS2: params.accelerationMmS2,
    coolingFanPercent: params.coolingFanPercent,
    retractionMm: params.retractionMm,
    printerToleranceMm: params.printerToleranceMm,
    snapClearanceMm: params.snapClearanceMm,
    guideLateralClearanceMm: params.guideLateralClearanceMm,
    guideAxialClearanceMm: params.guideAxialClearanceMm,
    acrylicLateralClearanceMm: params.acrylicLateralClearanceMm,
    slidingClearanceMm: params.slidingClearanceMm,
    shrinkageCompMm: params.shrinkageCompMm,
    dimCompXMm: params.dimCompXMm,
    dimCompYMm: params.dimCompYMm,
    dimCompZMm: params.dimCompZMm,
    snapTabThicknessMm: params.snapTabThicknessMm,
    snapTabLengthMm: params.snapTabLengthMm,
    snapRetentionHeightMm: params.snapRetentionHeightMm,
    snapRootTaperRatio: params.snapRootTaperRatio,
    snapRootFilletMm: params.snapRootFilletMm,
    wallThicknessMm: params.wallThicknessMm,
    notes: base?.notes ?? 'Ajustado por el usuario.',
    calibratedPhysically: base?.calibratedPhysically ?? false,
    updatedAt: new Date().toISOString(),
  });

  const handleSaveCurrent = () => {
    const snap = snapshotCurrentProfile(activeProfile);
    const next = saveCombinedProfile(snap);
    onProfilesChange(next);
    notify(`Guardado: ${snap.name}`);
  };

  const handleDuplicate = () => {
    const snap = snapshotCurrentProfile(activeProfile);
    const { created, profiles: next } = duplicateCombinedProfile(snap);
    onProfilesChange(next);
    onUpdateParams({ activeProfileId: created.id });
    notify(`Duplicado: ${created.name}`);
  };

  const handleDeleteOrReset = () => {
    if (!activeProfile) return;
    const next = deleteCombinedProfile(activeProfile.id);
    onProfilesChange(next);
    const fallback = next.find((p) => p.id === activeProfile.id) ?? next[0];
    if (fallback) {
      onUpdateParams(combinedProfileToParamsPatch(fallback));
    }
    notify(activeProfile.isBuiltIn ? 'Perfil restaurado a valores de fábrica' : 'Perfil eliminado');
  };

  const handleExportJson = () => {
    downloadBlob(
      exportCombinedProfilesJson(profiles),
      'CORPOREO3D_PERFILES_FABRICACION.json',
      'application/json'
    );
    notify('Perfiles exportados en JSON');
  };

  const handleImportJson = async (file: File) => {
    try {
      const text = await file.text();
      const next = importCombinedProfilesJson(text);
      onProfilesChange(next);
      notify(`Importados ${next.length} perfiles`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al importar JSON');
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[#94a3b8]">
          Configuración de Fabricación
        </h2>
        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#1d2738] text-[#7DD3FC] border border-[#2f415d]">
          {activeProfile?.calibratedPhysically ? 'CALIBRADO' : 'EST. INICIAL'}
        </span>
      </div>

      {feedback && (
        <div className="px-2 py-1 rounded bg-emerald-950/60 border border-emerald-700/50 text-emerald-200 text-[10px]">
          {feedback}
        </div>
      )}

      {/* Printer + Filament Quick Select */}
      <div className="p-2 rounded bg-[#10141b] border border-[#263041] flex flex-col gap-2">
        <div className="flex flex-col gap-1">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-[#7dd3fc]">
            Impresora 3D
          </label>
          <select
            value={params.printerModel}
            onChange={(e) =>
              applyComboForSelection(e.target.value as PrinterModelId, params.printMaterial)
            }
            className="bg-[#151a23] border border-[#2f3b4f] rounded px-2 py-1.5 text-[11px] font-semibold text-white outline-none"
          >
            <option value="bambu-p1s">Bambu Lab P1S (CoreXY · 256×256×256 mm)</option>
            <option value="elegoo-neptune-4-plus">
              Elegoo Neptune 4 Plus (320×320×385 mm)
            </option>
            <option value="custom">Impresora Personalizada</option>
          </select>
        </div>

        <div className="text-[9.5px] leading-snug text-[#94a3b8] bg-[#141922] rounded px-2 py-1.5 border border-[#232b38]">
          <div className="font-mono text-[#cbd5e1]">
            {spec.kinematics} · {spec.bedWidthMm}×{spec.bedDepthMm}×{spec.maxPrintHeightMm} mm
          </div>
          <div>{spec.enclosureLabel}</div>
          <div className="opacity-75 mt-0.5">
            Máx.: {spec.maxNozzleTempC}°C boquilla / {spec.maxBedTempC}°C cama · {spec.maxSpeedMmS} mm/s
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-[#6ee7b7]">
            Filamento
          </label>
          <select
            value={params.printMaterial}
            onChange={(e) =>
              applyComboForSelection(params.printerModel, e.target.value as PrintMaterial)
            }
            className="bg-[#151a23] border border-[#2f3b4f] rounded px-2 py-1.5 text-[11px] font-semibold text-white outline-none"
          >
            {(Object.keys(MATERIAL_LABELS) as PrintMaterial[]).map((m) => (
              <option key={m} value={m}>
                {MATERIAL_LABELS[m]}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          <input
            type="text"
            value={params.filamentBrand}
            onChange={(e) => onUpdateParams({ filamentBrand: e.target.value })}
            placeholder="Marca / lote (ej. eSUN PLA+ Negro)"
            className="bg-[#151a23] border border-[#2a3344] rounded px-2 py-1 text-[10.5px] text-[#F8FAFC] outline-none"
          />
          <input
            type="text"
            value={params.slicerProfileName}
            onChange={(e) => onUpdateParams({ slicerProfileName: e.target.value })}
            placeholder="Perfil de laminación de referencia"
            className="bg-[#151a23] border border-[#2a3344] rounded px-2 py-1 text-[10.5px] text-[#F8FAFC] outline-none"
          />
        </div>
      </div>

      {/* Combined Profile CRUD */}
      <div className="p-2 rounded bg-[#12151c] border border-[#262d3a] flex flex-col gap-1.5">
        <label className="text-[10px] font-semibold uppercase tracking-wider text-[#9fb0c7]">
          Perfil combinado ({profiles.length})
        </label>
        <select
          value={params.activeProfileId}
          onChange={(e) => {
            const found = profiles.find((p) => p.id === e.target.value);
            if (found) {
              onUpdateParams(combinedProfileToParamsPatch(found));
              notify(`Perfil aplicado: ${found.name}`);
            }
          }}
          className="bg-[#171c26] border border-[#2e384b] rounded px-2 py-1 text-[10.5px] text-[#F8FAFC] outline-none"
        >
          {profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
              {p.isBuiltIn ? '' : ' [Custom]'}
              {p.calibratedPhysically ? ' ✓' : ''}
            </option>
          ))}
        </select>

        <div className="grid grid-cols-5 gap-1">
          <button
            type="button"
            title="Guardar cambios en perfil actual"
            onClick={handleSaveCurrent}
            className="py-1 rounded bg-[#1d2d45] hover:bg-[#273d5d] border border-[#34507a] text-[#7DD3FC] flex items-center justify-center cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Duplicar perfil"
            onClick={handleDuplicate}
            className="py-1 rounded bg-[#1b2230] hover:bg-[#252f42] border border-[#313d52] text-[#cbd5e1] flex items-center justify-center cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title={activeProfile?.isBuiltIn ? 'Restaurar fábrica' : 'Eliminar perfil'}
            onClick={handleDeleteOrReset}
            className="py-1 rounded bg-[#1b2230] hover:bg-rose-950/60 border border-[#313d52] text-[#cbd5e1] hover:text-rose-300 flex items-center justify-center cursor-pointer"
          >
            {activeProfile?.isBuiltIn ? (
              <RotateCcw className="w-3.5 h-3.5" />
            ) : (
              <Trash2 className="w-3.5 h-3.5" />
            )}
          </button>
          <button
            type="button"
            title="Exportar perfiles JSON"
            onClick={handleExportJson}
            className="py-1 rounded bg-[#1b2230] hover:bg-[#252f42] border border-[#313d52] text-[#cbd5e1] flex items-center justify-center cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Importar perfiles JSON"
            onClick={() => fileInputRef.current?.click()}
            className="py-1 rounded bg-[#1b2230] hover:bg-[#252f42] border border-[#313d52] text-[#cbd5e1] flex items-center justify-center cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImportJson(f);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {/* Calibration CTA */}
      <button
        type="button"
        onClick={onOpenCalibration}
        className="w-full py-2 px-3 rounded bg-[#112a33] hover:bg-[#163844] border border-[#22d3ee]/45 text-[#67e8f9] text-[11px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
      >
        <FlaskConical className="w-4 h-4" />
        <span>Calibrar {spec.shortName} + {params.printMaterial === 'PLA_PLUS' ? 'PLA+' : params.printMaterial}</span>
      </button>

      {/* Mechanical / Material Alert Box */}
      <div
        className={`p-2 rounded border text-[9.5px] leading-snug ${
          matProfile.fatigueRisk === 'alto' || orientation.interlaminarRisk === 'alto' || orientation.warpingRisk === 'alto'
            ? 'bg-amber-950/35 border-amber-700/50 text-amber-200'
            : 'bg-[#12161d] border-[#263041] text-[#a5b4c9]'
        }`}
      >
        <div className="font-semibold flex items-center gap-1">
          {orientation.interlaminarRisk === 'alto' || orientation.warpingRisk === 'alto' ? (
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          )}
          <span>
            Delaminación Z: {orientation.interlaminarRisk.toUpperCase()} · Warping:{' '}
            {orientation.warpingRisk.toUpperCase()}
          </span>
        </div>
        <div className="mt-1">
          ε adm. Z: {matProfile.allowableStrainPercent}% · XY: {matProfile.allowableStrainPercentXY}% ·{' '}
          {generated?.mechanicalReport
            ? `FS est.: ${generated.mechanicalReport.baseTabSafetyFactor.toFixed(2)}`
            : `Incert.: ${matProfile.uncertaintyLevel}`}
        </div>
        <div className="opacity-80 mt-0.5">{matProfile.source}</div>
        <div className="opacity-75 mt-0.5 italic">
          Estimaciones teóricas conservadoras — NO reemplazan ensayo físico.
        </div>
      </div>

      {/* Print Parameters */}
      <div className="pt-1.5 border-t border-[rgba(148,163,184,0.14)] flex flex-col gap-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8fa1b9]">
          Parámetros de Impresión (Laminador)
        </span>
        <NumericField
          label="Boquilla"
          value={params.nozzleDiameterMm}
          min={0.2}
          max={1.2}
          step={0.1}
          onChange={(v) => onUpdateParams({ nozzleDiameterMm: v })}
        />
        <NumericField
          label="Ancho de línea"
          value={params.extrusionWidthMm}
          min={0.25}
          max={1.2}
          step={0.02}
          onChange={(v) => onUpdateParams({ extrusionWidthMm: v })}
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
          label="Perímetros / Paredes"
          value={params.perimetersCount}
          unit="par."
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
        <NumericField
          label="Temp. boquilla"
          value={params.nozzleTempC}
          unit="°C"
          min={170}
          max={spec.maxNozzleTempC}
          step={5}
          onChange={(v) => onUpdateParams({ nozzleTempC: Math.round(v) })}
        />
        <NumericField
          label="Temp. cama"
          value={params.bedTempC}
          unit="°C"
          min={25}
          max={spec.maxBedTempC}
          step={5}
          onChange={(v) => onUpdateParams({ bedTempC: Math.round(v) })}
        />
        <NumericField
          label="Velocidad impresión"
          value={params.printSpeedMmS}
          unit="mm/s"
          min={20}
          max={spec.maxSpeedMmS}
          step={10}
          onChange={(v) => onUpdateParams({ printSpeedMmS: Math.round(v) })}
        />
        <NumericField
          label="Aceleración"
          value={params.accelerationMmS2}
          unit="mm/s²"
          min={500}
          max={spec.maxAccelerationMmS2}
          step={500}
          onChange={(v) => onUpdateParams({ accelerationMmS2: Math.round(v) })}
        />
        <NumericField
          label="Ventilación de capa"
          value={params.coolingFanPercent}
          unit="%"
          min={0}
          max={100}
          step={5}
          onChange={(v) => onUpdateParams({ coolingFanPercent: Math.round(v) })}
        />
        <NumericField
          label="Retracción"
          value={params.retractionMm}
          min={0}
          max={6}
          step={0.1}
          onChange={(v) => onUpdateParams({ retractionMm: v })}
        />
      </div>

      {/* Independent X / Y / Z Dimensional Compensation */}
      <div className="p-2 rounded bg-[#101822] border border-[#243952] flex flex-col gap-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#7dd3fc]">
          Compensación Dimensional X / Y / Z
        </span>
        <p className="text-[9.5px] text-[#8fa5c0] leading-snug">
          Escala fina por eje para calibrar pasos/contracción. Es independiente de las holguras de encastre.
        </p>
        <NumericField
          label="Compensación X"
          value={params.dimCompXMm}
          min={-2}
          max={2}
          step={0.05}
          onChange={(v) => onUpdateParams({ dimCompXMm: v })}
        />
        <NumericField
          label="Compensación Y"
          value={params.dimCompYMm}
          min={-2}
          max={2}
          step={0.05}
          onChange={(v) => onUpdateParams({ dimCompYMm: v })}
        />
        <NumericField
          label="Compensación Z"
          value={params.dimCompZMm}
          min={-1}
          max={1}
          step={0.05}
          onChange={(v) => onUpdateParams({ dimCompZMm: v })}
        />
      </div>

      {/* Joint Clearances (Explicitly separate) */}
      <div className="p-2 rounded bg-[#11151d] border border-[#262e3d] flex flex-col gap-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#a5b4c9]">
          Tolerancias y Holguras de Encastre
        </span>
        <NumericField
          label="Tolerancia impresora (±)"
          value={params.printerToleranceMm}
          min={0.05}
          max={0.5}
          step={0.02}
          onChange={(v) => onUpdateParams({ printerToleranceMm: v })}
        />
        <NumericField
          label="Holgura deslizante gral."
          value={params.slidingClearanceMm}
          min={0.1}
          max={0.8}
          step={0.05}
          onChange={(v) => onUpdateParams({ slidingClearanceMm: v })}
        />
        <NumericField
          label="Comp. contracción ref."
          value={params.shrinkageCompMm}
          min={-0.5}
          max={1.0}
          step={0.05}
          onChange={(v) => onUpdateParams({ shrinkageCompMm: v })}
        />
        <NumericField
          label="Temp. servicio (LED)"
          value={params.serviceTempC}
          unit="°C"
          min={10}
          max={85}
          step={2}
          onChange={(v) => onUpdateParams({ serviceTempC: v })}
        />
        <NumericField
          label="Ciclos montaje"
          value={params.expectedCycles}
          unit="cic."
          min={1}
          max={200}
          step={5}
          onChange={(v) => onUpdateParams({ expectedCycles: Math.round(v) })}
        />
        <NumericField
          label="Factor seguridad obj."
          value={params.safetyFactorTarget}
          unit="FS"
          min={1.0}
          max={3.0}
          step={0.05}
          onChange={(v) => onUpdateParams({ safetyFactorTarget: v })}
        />
      </div>

      {/* Bed Dimensions */}
      <div className="pt-1 border-t border-[rgba(148,163,184,0.14)] flex flex-col gap-1">
        <span className="text-[10px] font-semibold uppercase tracking-wider text-[#8fa1b9]">
          Volumen de Cama y Exportación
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
          label="Profundidad cama (Y)"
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
          label="Separación entre piezas"
          value={params.bedPartGapMm}
          min={2}
          max={30}
          step={1}
          onChange={(v) => onUpdateParams({ bedPartGapMm: v })}
        />
        <label className="flex items-center justify-between py-1 text-[10.5px] text-[#c3cddb] cursor-pointer">
          <span>Orientar piezas planas en Z=0 al exportar</span>
          <input
            type="checkbox"
            checked={params.orientBaseFlatForExport}
            onChange={(e) => onUpdateParams({ orientBaseFlatForExport: e.target.checked })}
            className="accent-[#38BDF8]"
          />
        </label>
      </div>
    </div>
  );
};
