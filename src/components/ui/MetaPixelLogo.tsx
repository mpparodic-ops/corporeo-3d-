import React from 'react';

interface MetaPixelLogoProps {
  /** Compact inline mode for header bars, vertical badge mode for empty/splash states */
  variant?: 'inline' | 'badge';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  appLabel?: string;
}

/**
 * Brand icon "MP" for META PIXEL using the user's official 3D isometric
 * luminous channel-letter monogram with transparent background.
 */
export const MetaPixelMark: React.FC<{ className?: string; idSuffix?: string }> = ({
  className = 'w-8 h-8',
}) => {
  return (
    <img
      src="/assets/aistudio/icon_45a4eb5c.png"
      alt="META PIXEL"
      draggable={false}
      className={`${className} object-contain shrink-0 drop-shadow-[0_2px_10px_rgba(123,97,255,0.38)] select-none`}
    />
  );
};

export const MetaPixelLogo: React.FC<MetaPixelLogoProps> = ({
  variant = 'inline',
  size = 'md',
  showTagline = false,
  appLabel,
}) => {
  if (variant === 'badge') {
    const iconSize = size === 'lg' ? 'w-20 h-20' : size === 'sm' ? 'w-12 h-12' : 'w-16 h-16';
    return (
      <div className="flex flex-col items-center text-center select-none gap-2">
        <MetaPixelMark className={iconSize} idSuffix={`badge-${size}`} />
        <div className="flex flex-col items-center gap-0.5">
          <div className="text-[16px] font-bold tracking-[0.22em] text-[#F8FAFC] leading-none">
            META <span className="mp-gradient-text">PIXEL</span>
          </div>
          {showTagline && (
            <span className="font-mono text-[9.5px] tracking-[0.14em] text-[#94A3B8] mt-1">
              // DESIGN // BRANDING // TECHNOLOGY // AI
            </span>
          )}
          {appLabel && (
            <span className="mt-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-mono text-[#CBD5E1] bg-[#182240]/80 border border-[rgba(148,163,184,0.2)]">
              {appLabel}
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 shrink-0 select-none">
      <MetaPixelMark
        className={size === 'sm' ? 'w-8 h-8' : 'w-9 h-9'}
        idSuffix={`inline-${size}`}
      />
      <div className="flex flex-col justify-center leading-none">
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-bold tracking-[0.16em] text-[#F8FAFC]">
            META <span className="mp-gradient-text">PIXEL</span>
          </span>
          {appLabel && (
            <span className="hidden md:inline-block px-1.5 py-0.5 rounded text-[9px] font-mono font-medium tracking-wider text-[#CBD5E1] bg-[#182240]/90 border border-[rgba(148,163,184,0.2)]">
              {appLabel}
            </span>
          )}
        </div>
        {showTagline && (
          <span className="hidden xl:block font-mono text-[8.5px] tracking-[0.11em] text-[#94A3B8] mt-0.5">
            // DESIGN // BRANDING // TECHNOLOGY // AI
          </span>
        )}
      </div>
    </div>
  );
};
