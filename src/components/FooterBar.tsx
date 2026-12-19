import React from 'react';

interface FooterBarProps {
  onOpenAbout: () => void;
  highContrast: boolean;
  reducedMotion: boolean;
  autosaved?: boolean;
}

export const FooterBar: React.FC<FooterBarProps> = ({
  onOpenAbout,
  highContrast,
  reducedMotion,
  autosaved,
}) => {
  return (
    <footer
      className="h-7 bg-white border-t border-[rgba(15,23,42,0.08)] px-4 lg:px-6 flex items-center justify-between gap-4 text-[11px] text-[#64748B] shrink-0 select-none z-20"
      aria-label="Atribución y estado del proyecto"
    >
      <div className="flex items-center gap-2 min-w-0 truncate">
        <span className="truncate">
          Creado por <strong className="font-semibold text-[#334155]">Mariano Parodi (MP)</strong> — META PIXEL
        </span>
        {autosaved && (
          <>
            <span aria-hidden="true" className="hidden sm:inline text-[#CBD5E1]">·</span>
            <span className="hidden sm:inline text-[#64748B]">Guardado local automático</span>
          </>
        )}
      </div>

      <div className="flex items-center gap-3 shrink-0">
        {(highContrast || reducedMotion) && (
          <span className="hidden sm:inline text-[#334155] font-medium">
            {highContrast ? 'Alto contraste' : ''}
            {highContrast && reducedMotion ? ' · ' : ''}
            {reducedMotion ? 'Movimiento reducido' : ''}
          </span>
        )}
        <button
          type="button"
          onClick={onOpenAbout}
          className="text-[#475569] hover:text-[#0F172A] hover:underline underline-offset-2 cursor-pointer whitespace-nowrap"
        >
          Acerca de
        </button>
      </div>
    </footer>
  );
};
