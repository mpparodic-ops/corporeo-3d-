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
import { useLicense } from '../license/LicenseContext';
import { CreditBadge } from './license/CreditBadge';

interface CalibrationModalProps {
  open: boolean;
  params: CorporeoParams;
  onClose: () => void;
  onApplyClearance: (patch: Partial<CorporeoParams>) => void;
  onProfilesChange?: (next: CombinedManufacturingProfile[]) => void;
}

const INPUT_CLS =
  'bg-white border border-[rgba(15,23,42,0.14)] rounded-[7px] px-2.5 py-1.5 text-[12px] text-[#0F172A] outline-none focus:border-[#0B5CAD]';

export const CalibrationModal: React.FC<CalibrationModalProps> = ({
  open,
  params,
  onClose,
  onApplyClearance,
  onProfilesChange,
}) => {
  const [baseClearance, setBaseClearance] = useState(params.snapClearanceMm);
  const [coupon, setCoupon] = useState<CalibrationCouponResult | null>(null);
  const { executeLicensed } = useLicense();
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
  }, [
    open,
    params.snapClearanceMm,
    params.dimCompXMm,
    params.dimCompYMm,
    params.dimCompZMm,
    comboDisplay,
  ]);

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
  }, [
    open,
    baseClearance,
    params.wallThicknessMm,
    params.acrylicThicknessMm,
    params.snapTabLengthMm,
    params.snapTabWidthMm,
    params.snapTabThicknessMm,
    params.snapRootTaperRatio,
    params.snapRetentionHeightMm,
    params.printMaterial,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const selectedSlot = coupon?.slots[selectedSlotIdx] ?? null;
  const selectedTabVariant = coupon?.tabVariants[selectedTabIdx] ?? null;

  const handleDownloadStl = () => {
    if (!coupon) return;
    void executeLicensed('export_stl', () => {
      const stl = exportBinaryStl(coupon.exportMesh, 'PROBETAS_CALIBRACION');
      const slug = `${printerSpec.shortName}_${params.printMaterial}`
        .replace(/\s+/g, '_')
        .toUpperCase();
      downloadBlob(stl, `PROBETAS_${slug}.stl`);
    });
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
    const cleanName =
      profileName.trim() || `${comboDisplay} ${selectedSlot.clearanceMm.toFixed(2)} mm`;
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
      className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Probetas de calibración y perfil de impresión"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] bg-white border border-[rgba(15,23,42,0.12)] rounded-[14px] shadow-[0_24px_64px_rgba(15,23,42,0.2)] flex flex-col overflow-hidden text-[#0F172A]">
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[rgba(15,23,42,0.08)] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <FlaskConical className="w-4 h-4 text-[#0B5CAD]" />
            <div>
              <h2 className="text-[13.5px] font-semibold text-[#0F172A]">
                Laboratorio de calibración FDM
              </h2>
              <div className="text-[11px] font-mono text-[#0B5CAD]">{comboDisplay}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar calibración"
            className="w-8 h-8 rounded-[8px] hover:bg-[#EEF0F4] flex items-center justify-center text-[#64748B] hover:text-[#0F172A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 flex flex-col gap-4 text-[12px]">
          <p className="text-[#475569] leading-relaxed">
            Genera una placa STL lista para imprimir plana en Z=0 para{' '}
            <strong className="text-[#0F172A]">{comboDisplay}</strong> con{' '}
            <strong className="text-[#0F172A]">4 ranuras escalonadas</strong> (1 a 4 muescas),
            lengüeta patrón,{' '}
            <strong className="text-[#0F172A]">3 pestañas Snap-Fit de distinto espesor</strong>{' '}
            impresas en plano XY, bloque de alojamiento con muesca de liberación y ranura de
            acrílico.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-[10px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.09)]">
            <label className="flex flex-col gap-1">
              <span className="text-[11px] font-semibold text-[#475569]">
                Holgura central a probar (mm)
              </span>
              <input
                type="number"
                min={0.15}
                max={0.6}
                step={0.05}
                value={baseClearance}
                onChange={(e) =>
                  setBaseClearance(Math.max(0.15, Math.min(0.6, Number(e.target.value) || 0.25)))
                }
                className={`${INPUT_CLS} font-mono tabular-nums`}
              />
            </label>

            <div className="flex flex-col justify-end gap-1.5">
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={!coupon || isBuilding}
                  onClick={handleDownloadStl}
                  className="flex-1 h-9 px-3 rounded-[8px] st-btn-accent disabled:opacity-45 font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isBuilding ? 'Generando...' : 'PROBETAS.stl'}</span>
                  <CreditBadge featureId="export_stl" tone="onSolid" />
                </button>
                <button
                  type="button"
                  disabled={!coupon || isBuilding}
                  onClick={handleDownloadManual}
                  className="h-9 px-3 rounded-[8px] st-btn-secondary font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Manual</span>
                </button>
              </div>
              {coupon && (
                <span className="text-[10.5px] font-mono text-[#64748B]">
                  {coupon.estimatedPrintNotes}
                </span>
              )}
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-[8px] bg-[#FFF1F2] border border-[#BE123C]/25 text-[#BE123C]">
              {errorMsg}
            </div>
          )}

          {coupon && (
            <div className="flex flex-col gap-3">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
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
                      className={`p-2.5 rounded-[9px] border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#EFF6FF] border-[#0B5CAD] text-[#0F172A]'
                          : 'bg-white border-[rgba(15,23,42,0.1)] text-[#475569] hover:border-[rgba(15,23,42,0.24)]'
                      }`}
                    >
                      <div className="flex items-center justify-between text-[10.5px] font-mono text-[#0B5CAD]">
                        <span>
                          {slot.notches} muesca{slot.notches > 1 ? 's' : ''}
                        </span>
                        {active && <CheckCircle2 className="w-3.5 h-3.5" />}
                      </div>
                      <div className="text-[14px] font-mono font-semibold tabular-nums mt-0.5 text-[#0F172A]">
                        {slot.clearanceMm.toFixed(2)} mm
                      </div>
                      <div className="text-[10.5px] text-[#64748B]">
                        Ranura {slot.slotWidthMm.toFixed(2)} mm
                      </div>
                    </button>
                  );
                })}
              </div>

              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mt-1">
                Espesor ganador de pestaña Snap-Fit
              </span>
              <div className="grid grid-cols-3 gap-2">
                {coupon.tabVariants.map((variant, idx) => {
                  const active = idx === selectedTabIdx;
                  return (
                    <button
                      key={variant.index}
                      type="button"
                      onClick={() => setSelectedTabIdx(idx)}
                      className={`p-2.5 rounded-[9px] border text-left transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#F0FDFA] border-[#0F766E] text-[#0F172A]'
                          : 'bg-white border-[rgba(15,23,42,0.1)] text-[#475569] hover:border-[rgba(15,23,42,0.24)]'
                      }`}
                    >
                      <div className="text-[10.5px] font-mono text-[#0F766E]">
                        {variant.index} muesca{variant.index > 1 ? 's' : ''}
                      </div>
                      <div className="text-[13.5px] font-mono font-semibold tabular-nums mt-0.5 text-[#0F172A]">
                        {variant.thicknessMm.toFixed(2)} mm
                      </div>
                      <div className="text-[10.5px] text-[#64748B] truncate">{variant.fitHint}</div>
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-3 gap-2.5 p-3 rounded-[9px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.09)]">
                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] font-medium text-[#475569]">Comp. X (mm)</span>
                  <input
                    type="number"
                    step={0.05}
                    min={-2}
                    max={2}
                    value={compX}
                    onChange={(e) => setCompX(Number(e.target.value) || 0)}
                    className={`${INPUT_CLS} font-mono tabular-nums`}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] font-medium text-[#475569]">Comp. Y (mm)</span>
                  <input
                    type="number"
                    step={0.05}
                    min={-2}
                    max={2}
                    value={compY}
                    onChange={(e) => setCompY(Number(e.target.value) || 0)}
                    className={`${INPUT_CLS} font-mono tabular-nums`}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[10.5px] font-medium text-[#475569]">Comp. Z (mm)</span>
                  <input
                    type="number"
                    step={0.05}
                    min={-1}
                    max={1}
                    value={compZ}
                    onChange={(e) => setCompZ(Number(e.target.value) || 0)}
                    className={`${INPUT_CLS} font-mono tabular-nums`}
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 mt-1">
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="Nombre del perfil"
                  className={INPUT_CLS}
                />
                <input
                  type="text"
                  value={profileNotes}
                  onChange={(e) => setProfileNotes(e.target.value)}
                  placeholder="Notas (marca filamento, temp.)"
                  className={INPUT_CLS}
                />
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    className="flex-1 h-9 px-2.5 rounded-[8px] st-btn-secondary font-medium flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Guardar</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleApplySelected}
                    className="flex-1 h-9 px-2.5 rounded-[8px] bg-[#0F766E] hover:bg-[#0D625B] text-white font-semibold cursor-pointer"
                  >
                    Aplicar
                  </button>
                </div>
              </div>
            </div>
          )}

          {profiles.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                Perfiles guardados ({profiles.length})
              </span>
              <div className="flex flex-col gap-1.5 max-h-32 overflow-y-auto">
                {profiles.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-[8px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.09)]"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#0F172A] truncate text-[12px]">
                        {p.name}
                      </div>
                      <div className="text-[10.5px] font-mono text-[#64748B]">
                        {p.material} · snap/guía {p.snapClearanceMm.toFixed(2)} mm · acrílico{' '}
                        {p.acrylicLateralClearanceMm.toFixed(2)} mm
                        {p.notes ? ` · ${p.notes}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleLoadProfile(p)}
                        className="px-2.5 py-1 rounded-[6px] bg-[#EFF6FF] hover:bg-[#DBEAFE] text-[#0B5CAD] text-[11px] font-medium cursor-pointer"
                      >
                        Usar
                      </button>
                      <button
                        type="button"
                        onClick={() => setProfiles(deleteManufacturingProfile(p.id))}
                        className="p-1 rounded hover:bg-[#FFF1F2] text-[#94A3B8] hover:text-[#BE123C] cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="p-3.5 rounded-[10px] bg-[#FFFBEB] border border-[#B45309]/25 flex flex-col gap-1">
            <span className="text-[11px] font-semibold text-[#B45309]">
              Protocolo físico recomendado (7 pasos)
            </span>
            {PHYSICAL_TEST_PROTOCOL.map((step, i) => (
              <div key={i} className="text-[11px] text-[#78350F] leading-snug">
                {step}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
