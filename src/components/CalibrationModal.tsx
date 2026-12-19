import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileText,
  FlaskConical,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  generateCalibrationCoupons,
  PHYSICAL_TEST_PROTOCOL,
  type CalibrationCouponResult,
} from '../cad/calibrationGenerator';
import { exportBinaryStl } from '../cad/stlExporter';
import {
  PRINTER_HARDWARE_SPECS,
  combinedProfileToParamsPatch,
} from '../cad/materialProfiles';
import {
  deleteManufacturingProfile,
  downloadBlob,
  loadCombinedProfiles,
  loadManufacturingProfiles,
  saveCombinedProfile,
  saveManufacturingProfile,
} from '../storage/projectStorage';
import type {
  CombinedManufacturingProfile,
  CorporeoParams,
  SavedManufacturingProfile,
} from '../types/corporeo';

interface CalibrationModalProps {
  open: boolean;
  params: CorporeoParams;
  onClose: () => void;
  onApplyClearance: (patch: Partial<CorporeoParams>) => void;
  onProfilesChange?: (next: CombinedManufacturingProfile[]) => void;
}

export const CalibrationModal: React.FC<CalibrationModalProps> = ({
  open,
  params,
  onClose,
  onApplyClearance,
  onProfilesChange,
}) => {
  const [baseClearance, setBaseClearance] = useState(params.snapClearanceMm);
  const [coupon, setCoupon] = useState<CalibrationCouponResult | null>(null);
  const [isBuilding, setIsBuilding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(1);
  const [selectedTabIdx, setSelectedTabIdx] = useState<number>(1);
  const [compX, setCompX] = useState(params.dimCompXMm);
  const [compY, setCompY] = useState(params.dimCompYMm);
  const [compZ, setCompZ] = useState(params.dimCompZMm);
  const [profileName, setProfileName] = useState('');
  const [profileNotes, setProfileNotes] = useState('');
  const [profiles, setProfiles] = useState<SavedManufacturingProfile[]>([]);

  const printerSpec = PRINTER_HARDWARE_SPECS[params.printerModel] ?? PRINTER_HARDWARE_SPECS.custom;
  const comboDisplay = `${printerSpec.name} + ${params.printMaterial === 'PLA_PLUS' ? 'PLA Plus' : params.printMaterial}`;

  useEffect(() => {
    if (open) {
      setBaseClearance(params.snapClearanceMm);
      setCompX(params.dimCompXMm);
      setCompY(params.dimCompYMm);
      setCompZ(params.dimCompZMm);
      setProfiles(loadManufacturingProfiles());
      setProfileName(comboDisplay);
      setErrorMsg(null);
    }
  }, [open, params.snapClearanceMm, params.dimCompXMm, params.dimCompYMm, params.dimCompZMm, comboDisplay]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setIsBuilding(true);
    setErrorMsg(null);
    generateCalibrationCoupons(params, baseClearance)
      .then((res) => {
        if (!cancelled) {
          setCoupon(res);
          setSelectedSlotIdx(1);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setErrorMsg(err instanceof Error ? err.message : String(err));
        }
      })
      .finally(() => {
        if (!cancelled) setIsBuilding(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, baseClearance, params.wallThicknessMm, params.acrylicThicknessMm, params.snapTabLengthMm, params.snapTabWidthMm, params.snapTabThicknessMm, params.snapRootTaperRatio, params.snapRetentionHeightMm, params.printMaterial]);

  if (!open) return null;

  const selectedSlot = coupon?.slots[selectedSlotIdx] ?? null;
  const selectedTabVariant = coupon?.tabVariants[selectedTabIdx] ?? null;

  const handleDownloadStl = () => {
    if (!coupon) return;
    const stl = exportBinaryStl(coupon.exportMesh, 'PROBETAS_CALIBRACION');
    const slug = `${printerSpec.shortName}_${params.printMaterial}`.replace(/\s+/g, '_').toUpperCase();
    downloadBlob(stl, `PROBETAS_${slug}.stl`);
  };

  const handleDownloadManual = () => {
    if (!coupon) return;
    downloadBlob(coupon.docText, 'MANUAL_CALIBRACION.txt', 'text/plain;charset=utf-8');
  };

  const persistIntoActiveCombo = (winningClr: number, winningTabThick: number) => {
    const allCombos = loadCombinedProfiles();
    const target = allCombos.find((p) => p.id === params.activeProfileId);
    if (!target) return null;
    const updated: CombinedManufacturingProfile = {
      ...target,
      snapClearanceMm: winningClr,
      guideLateralClearanceMm: winningClr,
      snapTabThicknessMm: winningTabThick,
      dimCompXMm: compX,
      dimCompYMm: compY,
      dimCompZMm: compZ,
      calibratedPhysically: true,
      notes: profileNotes.trim() || target.notes,
      updatedAt: new Date().toISOString(),
    };
    const nextList = saveCombinedProfile(updated);
    onProfilesChange?.(nextList);
    return updated;
  };

  const handleApplySelected = () => {
    if (!selectedSlot) return;
    const winningTab = selectedTabVariant?.thicknessMm ?? params.snapTabThicknessMm;
    const updated = persistIntoActiveCombo(selectedSlot.clearanceMm, winningTab);
    if (updated) {
      onApplyClearance(combinedProfileToParamsPatch(updated));
    } else {
      onApplyClearance({
        snapClearanceMm: selectedSlot.clearanceMm,
        guideLateralClearanceMm: selectedSlot.clearanceMm,
        interlockClearanceMm: selectedSlot.clearanceMm,
        snapTabThicknessMm: winningTab,
        dimCompXMm: compX,
        dimCompYMm: compY,
        dimCompZMm: compZ,
      });
    }
    onClose();
  };

  const handleSaveProfile = () => {
    if (!selectedSlot) return;
    const winningTab = selectedTabVariant?.thicknessMm ?? params.snapTabThicknessMm;
    persistIntoActiveCombo(selectedSlot.clearanceMm, winningTab);
    const cleanName = profileName.trim() || `${comboDisplay} ${selectedSlot.clearanceMm.toFixed(2)} mm`;
    const next = saveManufacturingProfile({
      id: `${Date.now()}`,
      name: cleanName,
      material: params.printMaterial,
      printerProfile: params.printerProfile,
      printerModel: params.printerModel,
      comboProfileId: params.activeProfileId,
      snapClearanceMm: selectedSlot.clearanceMm,
      guideLateralClearanceMm: selectedSlot.clearanceMm,
      acrylicLateralClearanceMm: params.acrylicLateralClearanceMm,
      printerToleranceMm: params.printerToleranceMm,
      dimCompXMm: compX,
      dimCompYMm: compY,
      dimCompZMm: compZ,
      notes: profileNotes.trim(),
      updatedAt: new Date().toISOString(),
    });
    setProfiles(next);
    setProfileNotes('');
  };

  const handleLoadProfile = (p: SavedManufacturingProfile) => {
    onApplyClearance({
      printMaterial: p.material,
      printerProfile: 'custom',
      snapClearanceMm: p.snapClearanceMm,
      guideLateralClearanceMm: p.guideLateralClearanceMm,
      interlockClearanceMm: p.guideLateralClearanceMm,
      acrylicLateralClearanceMm: p.acrylicLateralClearanceMm,
      printerToleranceMm: p.printerToleranceMm,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050814]/75 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Probetas de calibración y perfil de impresión"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] bg-[#121A33]/96 border border-[#38BDF8]/30 rounded-[16px] shadow-[0_24px_64px_rgba(0,0,0,0.65),0_0_32px_rgba(123,97,255,0.16)] flex flex-col overflow-hidden text-[#F8FAFC]">
        <div className="px-4 py-3 bg-[#101319] border-b border-[#272f3d] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-[#22d3ee]" />
            <div>
              <h2 className="text-[13px] font-bold tracking-wide">
                Kit de Probetas de Calibración FDM
              </h2>
              <div className="text-[10px] font-mono text-[#67e8f9]">{comboDisplay}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[#232a37] text-[#94a3b8] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-4 text-[11px]">
          <p className="text-[#94a3b8] leading-relaxed">
            Genera una placa STL lista para imprimir plana en Z=0 para{' '}
            <span className="text-white font-semibold">{comboDisplay}</span> con{' '}
            <span className="text-[#F8FAFC] font-medium">4 ranuras escalonadas</span> (1 a 4 muescas),
            lengüeta patrón,{' '}
            <span className="text-[#F8FAFC] font-medium">3 pestañas Snap-Fit de distinto espesor</span>{' '}
            impresas en plano XY, bloque de alojamiento con muesca de liberación y ranura de acrílico.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded bg-[#101319] border border-[#242b38]">
            <label className="flex flex-col gap-1">
              <span className="text-[10px] uppercase tracking-wider text-[#8fa1b9] font-semibold">
                Holgura central a probar (mm)
              </span>
              <input
                type="number"
                min={0.15}
                max={0.6}
                step={0.05}
                value={baseClearance}
                onChange={(e) => setBaseClearance(Math.max(0.15, Math.min(0.6, Number(e.target.value) || 0.25)))}
                className="bg-[#181d26] border border-[#2e3748] rounded px-2 py-1.5 font-mono text-[12px] text-white outline-none"
              />
            </label>

            <div className="flex flex-col justify-end gap-1.5">
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!coupon || isBuilding}
                  onClick={handleDownloadStl}
                  className="flex-1 py-1.5 px-2.5 rounded mp-gradient-btn disabled:opacity-45 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isBuilding ? 'Generando...' : 'PROBETAS.stl'}</span>
                </button>
                <button
                  type="button"
                  disabled={!coupon || isBuilding}
                  onClick={handleDownloadManual}
                  className="py-1.5 px-2.5 rounded bg-[#202736] hover:bg-[#2a3346] border border-[#344056] text-[#dce4f0] font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Manual .txt</span>
                </button>
              </div>
              {coupon && (
                <span className="text-[9.5px] font-mono text-[#7c8da6]">
                  {coupon.estimatedPrintNotes}
                </span>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded bg-rose-950/50 border border-rose-700/60 text-rose-200">
              {errorMsg}
            </div>
          )}

          {coupon && (
            <div className="flex flex-col gap-2">
              <span className="text-[10px] uppercase tracking-wider text-[#7DD3FC] font-semibold">
                Seleccionar ranura ganadora tras el ensayo físico
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {coupon.slots.map((slot, idx) => {
                  const active = idx === selectedSlotIdx;
                  return (
                    <button
                      key={slot.index}
                      type="button"
                      onClick={() => setSelectedSlotIdx(idx)}
                      className={`p-2 rounded border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#122d36] border-[#22d3ee] text-white'
                          : 'bg-[#101319] border-[#262e3c] text-[#a5b3c7] hover:border-[#3c485e]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10px] font-mono text-[#67e8f9]">
                        <span>{slot.notches} muesca{slot.notches > 1 ? 's' : ''}</span>
                        {active && <CheckCircle2 className="w-3 h-3 text-[#22d3ee]" />}
                      </div>
                      <div className="text-[13px] font-mono font-bold mt-0.5">
                        {slot.clearanceMm.toFixed(2)} mm
                      </div>
                      <div className="text-[9px] text-[#7c8da6]">
                        Ranura {slot.slotWidthMm.toFixed(2)} mm
                      </div>
                    </button>
                  );
                })}
              </div>

              <span className="text-[10px] uppercase tracking-wider text-[#6ee7b7] font-semibold mt-1">
                Espesor ganador de pestaña Snap-Fit (3 variantes en placa)
              </span>
              <div className="grid grid-cols-3 gap-2">
                {coupon.tabVariants.map((variant, idx) => {
                  const active = idx === selectedTabIdx;
                  return (
                    <button
                      key={variant.index}
                      type="button"
                      onClick={() => setSelectedTabIdx(idx)}
                      className={`p-2 rounded border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#112c24] border-emerald-400 text-white'
                          : 'bg-[#101319] border-[#262e3c] text-[#a5b3c7] hover:border-[#3c485e]'
                      }`}
                    >
                      <div className="text-[10px] font-mono text-emerald-300">
                        {variant.index} muesca{variant.index > 1 ? 's' : ''}
                      </div>
                      <div className="text-[12.5px] font-mono font-bold mt-0.5">
                        {variant.thicknessMm.toFixed(2)} mm
                      </div>
                      <div className="text-[9px] text-[#8fa3b8] truncate">{variant.fitHint}</div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2 p-2 rounded bg-[#101319] border border-[#242b38]">
                <label className="flex flex-col gap-0.5">
                  <span className="text-[9.5px] text-[#7dd3fc] font-semibold">Comp. X (mm)</span>
                  <input
                    type="number"
                    step={0.05}
                    min={-2}
                    max={2}
                    value={compX}
                    onChange={(e) => setCompX(Number(e.target.value) || 0)}
                    className="bg-[#181d26] border border-[#2e3748] rounded px-2 py-1 font-mono text-[11px] text-white outline-none"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[9.5px] text-[#7dd3fc] font-semibold">Comp. Y (mm)</span>
                  <input
                    type="number"
                    step={0.05}
                    min={-2}
                    max={2}
                    value={compY}
                    onChange={(e) => setCompY(Number(e.target.value) || 0)}
                    className="bg-[#181d26] border border-[#2e3748] rounded px-2 py-1 font-mono text-[11px] text-white outline-none"
                  />
                </label>
                <label className="flex flex-col gap-0.5">
                  <span className="text-[9.5px] text-[#7dd3fc] font-semibold">Comp. Z (mm)</span>
                  <input
                    type="number"
                    step={0.05}
                    min={-1}
                    max={1}
                    value={compZ}
                    onChange={(e) => setCompZ(Number(e.target.value) || 0)}
                    className="bg-[#181d26] border border-[#2e3748] rounded px-2 py-1 font-mono text-[11px] text-white outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-1">
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Nombre del perfil (ej. PETG Prusa 0.4)"
                  className="bg-[#101319] border border-[#2c3444] rounded px-2 py-1.5 text-[11px] text-white outline-none"
                />
                <input
                  type="text"
                  value={profileNotes}
                  onChange={(e) => setProfileNotes(e.target.value)}
                  placeholder="Notas (marca filamento, temp, etc.)"
                  className="bg-[#101319] border border-[#2c3444] rounded px-2 py-1.5 text-[11px] text-white outline-none"
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    className="flex-1 py-1.5 px-2 rounded bg-[#1d2838] hover:bg-[#27354b] border border-[#364761] text-[#7DD3FC] font-medium flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Guardar</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleApplySelected}
                    className="flex-1 py-1.5 px-2 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-semibold cursor-pointer"
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            </div>
          )}

          {profiles.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[10px] uppercase tracking-wider text-[#8fa1b9] font-semibold">
                Perfiles de fabricación guardados ({profiles.length})
              </span>
              <div className="flex flex-col gap-1 max-h-32 overflow-y-auto">
                {profiles.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#101319] border border-[rgba(148,163,184,0.15)]"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#F8FAFC] truncate">{p.name}</div>
                      <div className="text-[9.5px] font-mono text-[#7f91aa]">
                        {p.material} · snap/guía {p.snapClearanceMm.toFixed(2)} mm · acrílico{' '}
                        {p.acrylicLateralClearanceMm.toFixed(2)} mm
                        {p.notes ? ` · ${p.notes}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadProfile(p)}
                        className="px-2 py-1 rounded bg-[#212b3d] hover:bg-[#2c3950] text-[#7DD3FC] text-[10px] font-medium cursor-pointer"
                      >
                        Usar
                      </button>
                      <button
                        type="button"
                        onClick={() => setProfiles(deleteManufacturingProfile(p.id))}
                        className="p-1 rounded hover:bg-rose-950/50 text-[#7c8da6] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="p-3 rounded bg-[#101319] border border-[rgba(148,163,184,0.15)] flex flex-col gap-1">
            <span className="text-[10px] uppercase tracking-wider text-amber-300 font-semibold">
              Protocolo físico recomendado (7 pasos)
            </span>
            {PHYSICAL_TEST_PROTOCOL.map((step, i) => (
              <div key={i} className="text-[10px] text-[#9fb0c7] leading-snug">
                {step}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
