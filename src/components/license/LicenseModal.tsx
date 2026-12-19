import React, { useEffect } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import { FREE_FEATURES, PRO_FEATURES, PRO_FEATURE_MAP } from '../../license/editionConfig';
import { useLicense } from '../../license/LicenseContext';

/**
 * Clean, non-intrusive modal shown when a TRIAL user attempts to use a PRO
 * feature whose independent 24h credit has already been consumed.
 */
export const CreditBlockedModal: React.FC = () => {
  const {
    isTrial,
    blockedFeatureId,
    dismissBlockedModal,
    openLicenseModal,
    getFeatureStatus,
    availableCreditsCount,
    totalProFeatures,
  } = useLicense();

  useEffect(() => {
    if (!blockedFeatureId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissBlockedModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [blockedFeatureId, dismissBlockedModal]);

  if (!isTrial || !blockedFeatureId) return null;

  const feature = PRO_FEATURE_MAP[blockedFeatureId];
  const status = getFeatureStatus(blockedFeatureId);

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#0F172A]/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="credit-blocked-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) dismissBlockedModal();
      }}
    >
      <div className="w-full max-w-md bg-white border border-[rgba(15,23,42,0.12)] rounded-[14px] shadow-[0_24px_64px_rgba(15,23,42,0.22)] overflow-hidden text-[#0F172A]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#FFFBEB] border-b border-[#B45309]/25 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Clock className="w-4 h-4 text-[#B45309] shrink-0" />
            <h2 id="credit-blocked-title" className="text-[13.5px] font-semibold text-[#0F172A]">
              Crédito diario utilizado
            </h2>
          </div>
          <button
            type="button"
            onClick={dismissBlockedModal}
            aria-label="Cerrar aviso"
            className="w-7 h-7 rounded-[7px] hover:bg-black/5 flex items-center justify-center text-[#64748B] hover:text-[#0F172A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          <div className="space-y-1.5">
            <p className="text-[13.5px] font-semibold text-[#0F172A]">{feature.blockedTitle}</p>
            <p className="text-[12px] text-[#475569] leading-relaxed">{feature.includes}</p>
          </div>

          <div className="rounded-[10px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.1)] p-3.5 flex items-center justify-between gap-3">
            <span className="text-[12px] text-[#475569]">Podrás volver a usarla en:</span>
            <span className="text-[14px] font-mono font-semibold tabular-nums text-[#B45309]">
              {status.remainingFormatted}
            </span>
          </div>

          <p className="text-[11.5px] text-[#64748B] leading-relaxed">
            Tus demás créditos son independientes: todavía tenés{' '}
            <strong className="text-[#0F172A] tabular-nums">
              {availableCreditsCount}/{totalProFeatures}
            </strong>{' '}
            créditos disponibles hoy y podés seguir diseñando sin límites.
          </p>

          <div className="rounded-[10px] bg-[#EFF6FF] border border-[#0B5CAD]/25 p-3.5 space-y-1">
            <div className="text-[12.5px] font-semibold text-[#0F172A]">
              ¿Necesitás trabajar sin límites?
            </div>
            <p className="text-[11.5px] text-[#475569]">
              Conocé <strong>CORP3D MP FULL</strong> y desbloqueá todas las herramientas sin
              créditos ni tiempos de espera.
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-t border-[rgba(15,23,42,0.08)] flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
          <button
            type="button"
            onClick={dismissBlockedModal}
            className="h-9 px-3.5 rounded-[8px] st-btn-secondary text-[12px] font-medium cursor-pointer"
          >
            Continuar diseñando
          </button>
          <button
            type="button"
            onClick={() => openLicenseModal('upgrade')}
            className="h-9 px-4 rounded-[8px] st-btn-accent text-[12px] font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Conocer CORP3D MP FULL</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

/**
 * Complete License & Credits status dialog adapting automatically between FULL and TRIAL.
 */
export const LicenseModal: React.FC = () => {
  const {
    editionInfo,
    isFull,
    isTrial,
    statuses,
    availableCreditsCount,
    totalProFeatures,
    hasIntegrityWarning,
    hasClockRollbackWarning,
    licenseModalOpen,
    licenseModalTab,
    setLicenseModalTab,
    closeLicenseModal,
  } = useLicense();

  useEffect(() => {
    if (!licenseModalOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeLicenseModal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [licenseModalOpen, closeLicenseModal]);

  if (!licenseModalOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-[#0F172A]/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="license-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeLicenseModal();
      }}
    >
      <div className="w-full max-w-2xl max-h-[90vh] bg-white border border-[rgba(15,23,42,0.12)] rounded-[14px] shadow-[0_24px_64px_rgba(15,23,42,0.22)] flex flex-col overflow-hidden text-[#0F172A]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[rgba(15,23,42,0.08)] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {isFull ? (
              <ShieldCheck className="w-4 h-4 text-[#0F766E] shrink-0" />
            ) : (
              <Clock className="w-4 h-4 text-[#B45309] shrink-0" />
            )}
            <div>
              <h2 id="license-modal-title" className="text-[13.5px] font-semibold text-[#0F172A]">
                Estado de la licencia — {editionInfo.productName}
              </h2>
              <p className="text-[11px] text-[#64748B] font-mono">{editionInfo.appId}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={closeLicenseModal}
            aria-label="Cerrar estado de licencia"
            className="w-8 h-8 rounded-[8px] hover:bg-[#EEF0F4] flex items-center justify-center text-[#64748B] hover:text-[#0F172A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab bar (only shown in TRIAL so FULL has zero upgrade noise) */}
        {isTrial && (
          <div className="flex border-b border-[rgba(15,23,42,0.08)] bg-white px-5 gap-6">
            <button
              type="button"
              onClick={() => setLicenseModalTab('status')}
              className={`relative py-2.5 text-[12.5px] cursor-pointer transition-colors ${
                licenseModalTab === 'status'
                  ? 'font-semibold text-[#0F172A]'
                  : 'font-medium text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <span>Estado y créditos diarios</span>
              {licenseModalTab === 'status' && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#0B5CAD]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setLicenseModalTab('upgrade')}
              className={`relative py-2.5 text-[12.5px] cursor-pointer transition-colors flex items-center gap-1.5 ${
                licenseModalTab === 'upgrade'
                  ? 'font-semibold text-[#0F172A]'
                  : 'font-medium text-[#64748B] hover:text-[#0F172A]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-[#0B5CAD]" />
              <span>CORP3D MP FULL</span>
              {licenseModalTab === 'upgrade' && (
                <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-[#0B5CAD]" />
              )}
            </button>
          </div>
        )}

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-5 flex-1">
          {isFull ? (
            <div className="space-y-4">
              <div className="rounded-[12px] bg-[#F0FDFA] border border-[#0F766E]/25 p-5 flex items-start gap-3.5">
                <CheckCircle2 className="w-5 h-5 text-[#0F766E] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-[14px] font-semibold text-[#0F172A]">
                    Modalidad: Versión completa
                  </div>
                  <p className="text-[12.5px] text-[#475569] leading-relaxed">
                    Todas las funcionalidades de <strong>CORP3D MP</strong> están desbloqueadas de
                    forma permanente. Sin límites de créditos diarios, sin restricciones de
                    exportación y sin tiempos de espera.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {[
                  'Exportaciones STL, DXF y 3MF ilimitadas',
                  'Paquetes ZIP y lotes de letras ilimitados',
                  'Animaciones de montaje MP4/GIF/PNG ilimitadas',
                  'Renders PBR HD/4K y series multiángulo',
                  'Fotomontaje, video y ficha PDF comercial',
                  'Actualizaciones y soporte de estudio',
                ].map((line) => (
                  <div
                    key={line}
                    className="rounded-[9px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.08)] px-3 py-2.5 flex items-center gap-2 text-[12px] text-[#334155]"
                  >
                    <Unlock className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                    <span>{line}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : licenseModalTab === 'upgrade' ? (
            <div className="space-y-4">
              <div className="rounded-[12px] bg-[#EFF6FF] border border-[#0B5CAD]/25 p-5 space-y-2">
                <div className="flex items-center gap-2 text-[14.5px] font-semibold text-[#0F172A]">
                  <Sparkles className="w-4 h-4 text-[#0B5CAD]" />
                  <span>CORP3D MP FULL — Sin límites</span>
                </div>
                <p className="text-[12.5px] text-[#475569] leading-relaxed">
                  Pasá de la versión de prueba a la edición completa para trabajar a ritmo de taller
                  comercial, exportar proyectos completos sin esperas y entregar propuestas a tus
                  clientes sin restricciones.
                </p>
              </div>

              <div className="border border-[rgba(15,23,42,0.1)] rounded-[10px] overflow-hidden text-[12px]">
                <div className="grid grid-cols-[1fr_92px_92px] bg-[#F8FAFC] border-b border-[rgba(15,23,42,0.08)] px-3.5 py-2 font-semibold text-[#475569]">
                  <span>Capacidad</span>
                  <span className="text-center">Trial</span>
                  <span className="text-center text-[#0B5CAD]">FULL</span>
                </div>
                {[
                  ['Diseño CAD, DXF, 3D y vistas previas', 'Ilimitado', 'Ilimitado'],
                  ['Exportación STL (piezas y probetas)', '1 / 24 h', 'Ilimitado'],
                  ['Exportación DXF vectorial de acrílico', '1 / 24 h', 'Ilimitado'],
                  ['Archivos .3MF, bambu/orca y ZIPs', '1 / 24 h', 'Ilimitado'],
                  ['Animación de montaje (MP4/GIF/PNG)', '1 / 24 h', 'Ilimitado'],
                  ['Render PBR HD/4K y serie 4 vistas', '1 / 24 h', 'Ilimitado'],
                  ['Entregables de Escenario Comercial', '1 / 24 h', 'Ilimitado'],
                  ['Indicadores de créditos y avisos', 'Visibles', 'Ninguno'],
                ].map(([cap, trialVal, fullVal]) => (
                  <div
                    key={cap}
                    className="grid grid-cols-[1fr_92px_92px] px-3.5 py-2 border-b last:border-b-0 border-[rgba(15,23,42,0.07)] items-center"
                  >
                    <span className="text-[#0F172A]">{cap}</span>
                    <span className="text-center text-[#64748B] font-mono text-[11px]">
                      {trialVal}
                    </span>
                    <span className="text-center text-[#0F766E] font-semibold flex items-center justify-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      <span>{fullVal}</span>
                    </span>
                  </div>
                ))}
              </div>

              <div className="rounded-[10px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.1)] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-[12.5px] font-semibold text-[#0F172A]">
                    Solicitar licencia CORP3D MP FULL
                  </div>
                  <div className="text-[11.5px] text-[#475569] font-mono flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-[#0B5CAD]" />
                    <span>{editionInfo.upgradeEmail}</span>
                  </div>
                </div>
                <span className="text-[11px] text-[#64748B]">
                  Atribución: {editionInfo.authorLabel}
                </span>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {/* Summary Strip */}
              <div className="rounded-[12px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.1)] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="text-[13px] font-semibold text-[#0F172A]">
                    Modalidad: Versión de prueba (TRIAL)
                  </div>
                  <p className="text-[11.5px] text-[#64748B]">
                    Cada función PRO tiene su propio crédito independiente renovable cada 24 horas.
                  </p>
                </div>
                <div className="px-3 py-1.5 rounded-[8px] bg-white border border-[rgba(15,23,42,0.12)] text-right">
                  <div className="text-[15px] font-mono font-semibold tabular-nums text-[#0F172A]">
                    {availableCreditsCount}/{totalProFeatures}
                  </div>
                  <div className="text-[10.5px] text-[#64748B]">disponibles hoy</div>
                </div>
              </div>

              {(hasIntegrityWarning || hasClockRollbackWarning) && (
                <div className="rounded-[9px] bg-[#FFFBEB] border border-[#B45309]/30 p-3 flex items-start gap-2.5 text-[11.5px] text-[#92400E]">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    {hasClockRollbackWarning
                      ? 'Se detectó un cambio hacia atrás en el reloj del sistema. Los tiempos de renovación se mantienen protegidos hasta recuperar la hora correcta.'
                      : 'Se detectó una alteración en el registro local de créditos y se restauró el estado verificado.'}
                  </span>
                </div>
              )}

              {/* PRO Features independent credits list */}
              <section className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Funciones PRO (1 crédito cada 24 horas por función)
                </h3>
                <div className="divide-y divide-[rgba(15,23,42,0.08)] border border-[rgba(15,23,42,0.1)] rounded-[10px] bg-white overflow-hidden">
                  {PRO_FEATURES.map((feat) => {
                    const st = statuses.find((s) => s.featureId === feat.id);
                    const available = st?.available ?? true;
                    const pct =
                      st && !available && st.renewalMs > 0
                        ? Math.max(4, Math.min(100, ((st.renewalMs - st.remainingMs) / st.renewalMs) * 100))
                        : 100;
                    return (
                      <div key={feat.id} className="p-3.5 flex flex-col gap-2">
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="text-[12.5px] font-semibold text-[#0F172A] flex items-center gap-1.5">
                              {available ? (
                                <Unlock className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
                              ) : (
                                <Lock className="w-3.5 h-3.5 text-[#B45309] shrink-0" />
                              )}
                              <span>{feat.label}</span>
                            </div>
                            <p className="text-[11px] text-[#64748B] mt-0.5 leading-snug">
                              {feat.includes}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 px-2 py-1 rounded-[6px] text-[10.5px] font-mono font-semibold tabular-nums ${
                              available
                                ? 'bg-[#F0FDFA] text-[#0F766E] border border-[#0F766E]/25'
                                : 'bg-[#FFFBEB] text-[#B45309] border border-[#B45309]/25'
                            }`}
                          >
                            {available ? '1/1 disponible' : st?.remainingFormatted}
                          </span>
                        </div>
                        {!available && (
                          <div className="h-1.5 rounded-full bg-[#EEF0F4] overflow-hidden">
                            <div
                              className="h-full bg-[#B45309] transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>

              {/* FREE Unlimited Features */}
              <section className="space-y-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                  Funciones gratuitas ilimitadas
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {FREE_FEATURES.map((item) => (
                    <div
                      key={item.label}
                      className="rounded-[9px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.08)] p-2.5 flex items-start gap-2"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#0F766E] shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <div className="text-[11.5px] font-semibold text-[#0F172A]">
                          {item.label}
                        </div>
                        <div className="text-[10.5px] text-[#64748B] leading-snug">
                          {item.detail}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              <p className="text-[11px] text-[#64748B] leading-relaxed">
                Los créditos se guardan localmente en este equipo y funcionan sin conexión a
                Internet. No se reinician al cambiar de proyecto, cerrar la aplicación ni reiniciar
                la computadora. Las operaciones fallidas o canceladas nunca consumen créditos.
              </p>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[rgba(15,23,42,0.08)] flex items-center justify-between gap-3">
          {isTrial && licenseModalTab === 'status' ? (
            <button
              type="button"
              onClick={() => setLicenseModalTab('upgrade')}
              className="h-8 px-3.5 rounded-[8px] st-btn-accent text-[12px] font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Conocer CORP3D MP FULL</span>
            </button>
          ) : (
            <span className="text-[11px] text-[#64748B]">{editionInfo.authorLabel}</span>
          )}
          <button
            type="button"
            onClick={closeLicenseModal}
            className="h-8 px-4 rounded-[8px] st-btn-primary text-[12px] font-medium cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
