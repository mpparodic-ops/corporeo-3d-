import React, { useEffect, useState } from 'react';
import {
  Accessibility,
  CheckCircle2,
  Eye,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wind,
  X,
} from 'lucide-react';
import { clearAllLocalAppData, type UiPreferences } from '../types/preferences';
import { useLicense } from '../license/LicenseContext';
import { MetaPixelLogo } from './ui/MetaPixelLogo';

interface AboutModalProps {
  open: boolean;
  preferences: UiPreferences;
  onUpdatePreferences: (patch: Partial<UiPreferences>) => void;
  onClose: () => void;
  onLocalDataCleared: () => void;
}

export const AboutModal: React.FC<AboutModalProps> = ({
  open,
  preferences,
  onUpdatePreferences,
  onClose,
  onLocalDataCleared,
}) => {
  const { editionInfo, isTrial, availableCreditsCount, totalProFeatures, openLicenseModal } =
    useLicense();
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearedBanner, setClearedBanner] = useState(false);

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      setClearedBanner(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleConfirmClear = () => {
    clearAllLocalAppData();
    setConfirmClear(false);
    setClearedBanner(true);
    onLocalDataCleared();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#0F172A]/40 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90vh] bg-white border border-[rgba(15,23,42,0.12)] rounded-[14px] shadow-[0_24px_64px_rgba(15,23,42,0.2)] flex flex-col overflow-hidden text-[#0F172A]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#F8FAFC] border-b border-[rgba(15,23,42,0.08)] flex items-center justify-between gap-3">
          <h2 id="about-modal-title" className="text-[13.5px] font-semibold text-[#0F172A]">
            Acerca de · Créditos, privacidad y accesibilidad
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana Acerca de"
            className="w-8 h-8 rounded-[8px] hover:bg-[#EEF0F4] border border-transparent hover:border-[rgba(15,23,42,0.1)] flex items-center justify-center text-[#64748B] hover:text-[#0F172A] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-5">
          {/* Brand & Author Card */}
          <div className="rounded-[12px] border border-[rgba(15,23,42,0.09)] bg-[#F8FAFC] p-5 flex flex-col items-center text-center gap-3">
            <MetaPixelLogo
              variant="badge"
              size="lg"
              tone="light"
              appLabel={`${editionInfo.productName} · v${editionInfo.version}`}
            />
            <div className="w-full pt-3 border-t border-[rgba(15,23,42,0.08)] space-y-1">
              <p className="text-[13px] font-semibold text-[#0F172A]">
                Creado por Mariano Parodi (MP) — META PIXEL
              </p>
              <p className="text-[12px] text-[#475569] leading-relaxed">
                Estudio digital de diseño paramétrico CAD 3D, animación técnica de montaje,
                fotomontaje comercial y fabricación FDM de letras corpóreas luminosas.
              </p>
              <p className="text-[11px] font-mono text-[#64748B] pt-1">
                Contacto: mpparodic@gmail.com · Licencia de uso propietario del estudio
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                onClose();
                openLicenseModal('status');
              }}
              className="mt-1 h-8 px-3.5 rounded-[8px] st-btn-secondary text-[11.5px] font-medium cursor-pointer"
            >
              {isTrial
                ? `Estado de licencia: Trial (${availableCreditsCount}/${totalProFeatures} créditos)`
                : 'Estado de licencia: Versión completa'}
            </button>
          </div>

          {/* Accessibility Controls (WCAG 2.2 AA) */}
          <section className="space-y-2.5" aria-labelledby="a11y-heading">
            <h3
              id="a11y-heading"
              className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5"
            >
              <Accessibility className="w-3.5 h-3.5 text-[#0B5CAD]" />
              Accesibilidad y confort visual
            </h3>

            <div className="space-y-2">
              <label className="rounded-[10px] border border-[rgba(15,23,42,0.1)] bg-white p-3 flex items-center justify-between gap-3 cursor-pointer hover:border-[rgba(15,23,42,0.22)] transition-colors">
                <div className="flex items-start gap-2.5">
                  <Eye className="w-4 h-4 text-[#0B5CAD] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[12.5px] font-medium text-[#0F172A]">
                      Modo de alto contraste
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      Refuerza bordes y textos secundarios para máxima legibilidad.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.highContrast}
                  onChange={(e) => onUpdatePreferences({ highContrast: e.target.checked })}
                  className="w-4 h-4 accent-[#0B5CAD] shrink-0 cursor-pointer"
                />
              </label>

              <label className="rounded-[10px] border border-[rgba(15,23,42,0.1)] bg-white p-3 flex items-center justify-between gap-3 cursor-pointer hover:border-[rgba(15,23,42,0.22)] transition-colors">
                <div className="flex items-start gap-2.5">
                  <Wind className="w-4 h-4 text-[#0F766E] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[12.5px] font-medium text-[#0F172A]">
                      Movimiento reducido
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      Minimiza transiciones y animaciones de interfaz.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.reducedMotion}
                  onChange={(e) => onUpdatePreferences({ reducedMotion: e.target.checked })}
                  className="w-4 h-4 accent-[#0B5CAD] shrink-0 cursor-pointer"
                />
              </label>

              <label className="rounded-[10px] border border-[rgba(15,23,42,0.1)] bg-white p-3 flex items-center justify-between gap-3 cursor-pointer hover:border-[rgba(15,23,42,0.22)] transition-colors">
                <div className="flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-[#B45309] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[12.5px] font-medium text-[#0F172A]">
                      Sugerencias contextuales locales
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      Muestra recomendaciones geométricas locales reversibles en 1 clic.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.showContextualHints}
                  onChange={(e) => onUpdatePreferences({ showContextualHints: e.target.checked })}
                  className="w-4 h-4 accent-[#0B5CAD] shrink-0 cursor-pointer"
                />
              </label>
            </div>
          </section>

          {/* Local-Only Privacy Controls */}
          <section className="space-y-2.5" aria-labelledby="privacy-heading">
            <h3
              id="privacy-heading"
              className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E]" />
              Privacidad y procesamiento local
            </h3>

            <div className="rounded-[10px] border border-[rgba(15,23,42,0.1)] bg-[#F8FAFC] p-3.5 space-y-2.5">
              <p className="text-[11.5px] text-[#475569] leading-relaxed">
                Tus archivos <strong>DXF</strong>, modelos <strong>STL / 3MF</strong>, renders y
                videos se procesan <strong>100 % en tu navegador</strong>. No se envían diseños a
                servidores externos; el proyecto activo y las preferencias se almacenan localmente
                en <span className="font-mono text-[10.5px]">localStorage</span>.
              </p>

              {clearedBanner && (
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[7px] bg-[#F0FDFA] border border-[#0F766E]/25 text-[#0F766E] text-[11px]">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Datos locales del navegador eliminados correctamente.</span>
                </div>
              )}

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="h-8 px-3 rounded-[8px] bg-white hover:bg-[#FFF1F2] border border-[rgba(15,23,42,0.12)] hover:border-[#BE123C]/30 text-[11.5px] text-[#334155] hover:text-[#BE123C] flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Borrar datos locales guardados</span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[11.5px] text-[#BE123C] font-medium">
                    ¿Eliminar proyecto activo, perfiles y vistas?
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmClear}
                    className="h-7 px-3 rounded-[7px] bg-[#BE123C] hover:bg-[#9F1239] text-white text-[11px] font-medium cursor-pointer"
                  >
                    Sí, borrar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="h-7 px-2.5 rounded-[7px] bg-white border border-[rgba(15,23,42,0.14)] text-[#475569] text-[11px] cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#F8FAFC] border-t border-[rgba(15,23,42,0.08)] flex items-center justify-between gap-2">
          <span className="text-[11px] text-[#64748B]">
            Diseño · Branding · Tecnología · Fabricación
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-[8px] st-btn-primary text-[12px] font-medium cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
