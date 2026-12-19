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
  deleteManufacturingProfile,
  downloadBlob,
  loadManufacturingProfiles,
  saveManufacturingProfile,
} from '../storage/projectStorage';
import type { CorporeoParams, SavedManufacturingProfile } from '../types/corporeo';

interface CalibrationModalProps {
  open: boolean;
  params: CorporeoParams;
  onClose: () => void;
  onApplyClearance: (patch: Partial<CorporeoParams>) => void;
}

export const CalibrationModal: React.FC<CalibrationModalProps> = ({
  open,
  params,
  onClose,
  onApplyClearance,
}) => {
  const [baseClearance, setBaseClearance] = useState(params.snapClearanceMm);
  const [coupon, setCoupon] = useState<CalibrationCouponResult | null>(null);
  const [isBuilding, setIsBuilding] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedSlotIdx, setSelectedSlotIdx] = useState<number>(1);
  const [profileName, setProfileName] = useState('');
  const [profileNotes, setProfileNotes] = useState('');
  const [profiles, setProfiles] = useState<SavedManufacturingProfile[]>([]);

  useEffect(() => {
    if (open) {
      setBaseClearance(params.snapClearanceMm);
      setProfiles(loadManufacturingProfiles());
      setProfileName(`${params.printMaterial} · ${params.printerProfile}`);
      setErrorMsg(null);
    }
  }, [open, params.snapClearanceMm, params.printMaterial, params.printerProfile]);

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

  const handleDownloadStl = () => {
    if (!coupon) return;
    const stl = exportBinaryStl(coupon.exportMesh, 'PROBETAS_CALIBRACION');
    downloadBlob(stl, 'PROBETAS_CALIBRACION.stl');
  };

  const handleDownloadManual = () => {
    if (!coupon) return;
    downloadBlob(coupon.docText, 'MANUAL_CALIBRACION.txt', 'text/plain;charset=utf-8');
  };

  const handleApplySelected = () => {
    if (!selectedSlot) return;
    onApplyClearance({
      printerProfile: 'custom',
      snapClearanceMm: selectedSlot.clearanceMm,
      guideLateralClearanceMm: selectedSlot.clearanceMm,
      interlockClearanceMm: selectedSlot.clearanceMm,
    });
    onClose();
  };

  const handleSaveProfile = () => {
    if (!selectedSlot) return;
    const cleanName = profileName.trim() || `${params.printMaterial} ${selectedSlot.clearanceMm.toFixed(2)} mm`;
    const next = saveManufacturingProfile({
      id: `${Date.now()}`,
      name: cleanName,
      material: params.printMaterial,
      printerProfile: 'custom',
      snapClearanceMm: selectedSlot.clearanceMm,
      guideLateralClearanceMm: selectedSlot.clearanceMm,
      acrylicLateralClearanceMm: params.acrylicLateralClearanceMm,
      printerToleranceMm: params.printerToleranceMm,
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
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
      <div className="w-full max-w-2xl max-h-[90vh] bg-[#141820] border border-[#2d3544] rounded-lg shadow-2xl flex flex-col overflow-hidden text-[#e2e8f0]">
        <div className="px-4 py-3 bg-[#101319] border-b border-[#272f3d] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-[#22d3ee]" />
            <h2 className="text-[13px] font-bold tracking-wide">
              Kit de Probetas de Calibración FDM
            </h2>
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
            Genera una placa STL lista para imprimir plana en Z=0 con{' '}
            <span className="text-[#e2e8f0] font-medium">4 ranuras escalonadas</span> (identificadas
            por 1 a 4 muescas táctiles), una lengüeta patrón, una pestaña Snap-Fit ahusada impresa en
            plano XY, un bloque de alojamiento con muesca de liberación y una ranura de espesor de
            acrílico.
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
                  className="flex-1 py-1.5 px-2.5 rounded bg-[#2563eb] hover:bg-[#1d4ed8] disabled:opacity-45 text-white font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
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
              <span className="text-[10px] uppercase tracking-wider text-[#93c5fd] font-semibold">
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
                    className="flex-1 py-1.5 px-2 rounded bg-[#1d2838] hover:bg-[#27354b] border border-[#364761] text-[#93c5fd] font-medium flex items-center justify-center gap-1 cursor-pointer"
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
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#101319] border border-[#252c38]"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#e2e8f0] truncate">{p.name}</div>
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
                        className="px-2 py-1 rounded bg-[#212b3d] hover:bg-[#2c3950] text-[#93c5fd] text-[10px] font-medium cursor-pointer"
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

          <div className="p-3 rounded bg-[#101319] border border-[#252c38] flex flex-col gap-1">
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
