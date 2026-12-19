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
      className="fixed inset-0 z-50 bg-[#050814]/78 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="about-modal-title"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-xl max-h-[90vh] bg-[#121A33]/96 border border-[#38BDF8]/35 rounded-[18px] shadow-[0_24px_64px_rgba(0,0,0,0.68),0_0_36px_rgba(123,97,255,0.18)] flex flex-col overflow-hidden text-[#F8FAFC]">
        {/* Header */}
        <div className="px-5 py-3.5 bg-[#0D1326] border-b border-[rgba(148,163,184,0.18)] flex items-center justify-between gap-3">
          <h2 id="about-modal-title" className="text-[13px] font-bold tracking-wide text-[#F8FAFC]">
            Acerca de · Créditos, Privacidad y Accesibilidad
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar ventana Acerca de"
            className="w-8 h-8 rounded-[9px] bg-[#182240] hover:bg-[#7B61FF]/25 border border-[rgba(148,163,184,0.2)] flex items-center justify-center text-[#CBD5E1] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="overflow-y-auto p-5 space-y-5">
          {/* Brand & Author Card */}
          <div className="mp-bento-card p-5 flex flex-col items-center text-center gap-3">
            <MetaPixelLogo
              variant="badge"
              size="lg"
              showTagline
              appLabel="CORPOREO 3D · v2.6"
            />
            <div className="w-full pt-3 border-t border-[rgba(148,163,184,0.16)] space-y-1">
              <p className="text-[13px] font-semibold text-[#F8FAFC]">
                Creado por Mariano Parodi (Rafael) — <span className="mp-gradient-text font-bold">META PIXEL</span>
              </p>
              <p className="text-[11px] text-[#94A3B8]">
                Estudio paramétrico CAD/3D, animación técnica de montaje y visualización PBR para letras corpóreas luminosas FDM.
              </p>
              <p className="text-[10px] font-mono text-[#CBD5E1] pt-1">
                Contacto / autoría: mpparodic@gmail.com · Licencia de uso propietario del estudio
              </p>
            </div>
          </div>

          {/* Accessibility Controls (WCAG 2.2 AA) */}
          <section className="space-y-2.5" aria-labelledby="a11y-heading">
            <h3
              id="a11y-heading"
              className="text-[11px] font-bold uppercase tracking-wider text-[#7DD3FC] flex items-center gap-1.5"
            >
              <Accessibility className="w-3.5 h-3.5" />
              Accesibilidad y confort visual (WCAG 2.2 AA)
            </h3>

            <div className="space-y-2">
              <label className="mp-surface-card p-3 flex items-center justify-between gap-3 cursor-pointer hover:border-[#38BDF8]/40 transition-colors">
                <div className="flex items-start gap-2.5">
                  <Eye className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[12px] font-semibold text-[#F8FAFC]">
                      Modo de alto contraste
                    </div>
                    <div className="text-[10.5px] text-[#94A3B8]">
                      Refuerza bordes, textos secundarios y profundidad de paneles para máxima legibilidad.
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.highContrast}
                  onChange={(e) => onUpdatePreferences({ highContrast: e.target.checked })}
                  className="w-4 h-4 accent-[#38BDF8] shrink-0 cursor-pointer"
                />
              </label>

              <label className="mp-surface-card p-3 flex items-center justify-between gap-3 cursor-pointer hover:border-[#38BDF8]/40 transition-colors">
                <div className="flex items-start gap-2.5">
                  <Wind className="w-4 h-4 text-[#A855F7] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[12px] font-semibold text-[#F8FAFC]">
                      Movimiento reducido
                    </div>
                    <div className="text-[10.5px] text-[#94A3B8]">
                      Minimiza transiciones y animaciones de interfaz (también respeta la preferencia del sistema).
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.reducedMotion}
                  onChange={(e) => onUpdatePreferences({ reducedMotion: e.target.checked })}
                  className="w-4 h-4 accent-[#38BDF8] shrink-0 cursor-pointer"
                />
              </label>

              <label className="mp-surface-card p-3 flex items-center justify-between gap-3 cursor-pointer hover:border-[#38BDF8]/40 transition-colors">
                <div className="flex items-start gap-2.5">
                  <Sparkles className="w-4 h-4 text-[#E040FB] shrink-0 mt-0.5" />
                  <div>
                    <div className="text-[12px] font-semibold text-[#F8FAFC]">
                      Sugerencias contextuales locales
                    </div>
                    <div className="text-[10.5px] text-[#94A3B8]">
                      Muestra recomendaciones transparentes basadas en reglas geométricas locales (reversibles en 1 clic).
                    </div>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={preferences.showContextualHints}
                  onChange={(e) => onUpdatePreferences({ showContextualHints: e.target.checked })}
                  className="w-4 h-4 accent-[#38BDF8] shrink-0 cursor-pointer"
                />
              </label>
            </div>
          </section>

          {/* Local-Only Privacy Controls */}
          <section className="space-y-2.5" aria-labelledby="privacy-heading">
            <h3
              id="privacy-heading"
              className="text-[11px] font-bold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Privacidad y procesamiento local
            </h3>

            <div className="mp-surface-card p-3.5 space-y-2.5">
              <p className="text-[11px] text-[#CBD5E1] leading-relaxed">
                Tus archivos <strong>DXF</strong>, modelos <strong>STL / 3MF</strong>, renders y videos se procesan <strong>100 % en tu navegador</strong>. No se envían diseños ni telemetría a servidores externos; únicamente se guardan tus preferencias, proyecto activo y vistas de cámara en el almacenamiento local (<span className="font-mono text-[10px]">localStorage</span>).
              </p>

              {clearedBanner && (
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-[8px] bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-[11px]">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Datos locales del navegador eliminados correctamente.</span>
                </div>
              )}

              {!confirmClear ? (
                <button
                  type="button"
                  onClick={() => setConfirmClear(true)}
                  className="h-8 px-3 rounded-[9px] bg-[#182240] hover:bg-rose-500/20 border border-[rgba(148,163,184,0.2)] hover:border-rose-400/50 text-[11px] text-[#CBD5E1] hover:text-rose-100 flex items-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Borrar datos locales guardados</span>
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-[11px] text-rose-200">
                    ¿Eliminar proyecto activo, perfiles y vistas?
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmClear}
                    className="h-7 px-3 rounded-[8px] bg-rose-600 hover:bg-rose-500 text-white text-[11px] font-semibold cursor-pointer"
                  >
                    Sí, borrar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="h-7 px-2.5 rounded-[8px] bg-[#182240] border border-[rgba(148,163,184,0.2)] text-[#CBD5E1] text-[11px] cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              )}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-[#0D1326] border-t border-[rgba(148,163,184,0.16)] flex items-center justify-between gap-2">
          <span className="font-mono text-[9.5px] text-[#94A3B8]">
            // DESIGN // BRANDING // TECHNOLOGY // AI
          </span>
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-[9px] mp-gradient-btn text-[11px] font-semibold cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
};
