import React from 'react';
import { Info, ShieldCheck } from 'lucide-react';

interface FooterBarProps {
  onOpenAbout: () => void;
  highContrast: boolean;
  reducedMotion: boolean;
}

export const FooterBar: React.FC<FooterBarProps> = ({
  onOpenAbout,
  highContrast,
  reducedMotion,
}) => {
  return (
    <footer
      className="min-h-7 bg-[#0D1326]/95 border-t border-[rgba(148,163,184,0.16)] px-3.5 py-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[10px] shrink-0 select-none z-20"
      aria-label="Atribución y estado de privacidad"
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="font-medium text-[#CBD5E1] truncate">
          Creado por <strong className="text-[#F8FAFC]">Mariano Parodi (Rafael)</strong> —{' '}
          <span className="mp-gradient-text font-bold tracking-wider">META PIXEL</span>
        </span>
        <span className="hidden xl:inline font-mono text-[9px] tracking-[0.1em] text-[#94A3B8]">
          // DESIGN // BRANDING // TECHNOLOGY // AI
        </span>
      </div>

      <div className="flex items-center gap-2.5">
        {(highContrast || reducedMotion) && (
          <span className="hidden sm:inline font-mono text-[9px] px-1.5 py-0.5 rounded-full bg-[#7B61FF]/20 border border-[#38BDF8]/35 text-[#F8FAFC]">
            {highContrast ? 'Alto contraste' : ''}
            {highContrast && reducedMotion ? ' · ' : ''}
            {reducedMotion ? 'Mov. reducido' : ''}
          </span>
        )}
        <span className="hidden md:flex items-center gap-1 text-[#94A3B8]">
          <ShieldCheck className="w-3 h-3 text-emerald-400" />
          <span>100 % local · sin envío externo</span>
        </span>
        <button
          type="button"
          onClick={onOpenAbout}
          className="flex items-center gap-1 text-[#7DD3FC] hover:text-white underline-offset-2 hover:underline cursor-pointer"
        >
          <Info className="w-3 h-3" />
          <span>Acerca de / Créditos</span>
        </button>
      </div>
    </footer>
  );
};
