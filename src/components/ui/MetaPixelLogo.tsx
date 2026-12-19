import React from 'react';

interface MetaPixelLogoProps {
  variant?: 'inline' | 'badge';
  size?: 'sm' | 'md' | 'lg';
  tone?: 'light' | 'dark';
  showTagline?: boolean;
  appLabel?: string;
}

/**
 * Brand icon "MP" for META PIXEL using the official 3D isometric monogram asset.
 */
export const MetaPixelMark: React.FC<{ className?: string; idSuffix?: string }> = ({
  className = 'w-7 h-7',
}) => {
  return (
    <img
      src="/assets/aistudio/icon_45a4eb5c.png"
      alt="META PIXEL"
      draggable={false}
      className={`${className} object-contain shrink-0 select-none`}
    />
  );
};

export const MetaPixelLogo: React.FC<MetaPixelLogoProps> = ({
  variant = 'inline',
  size = 'md',
  tone = 'light',
  showTagline = false,
  appLabel,
}) => {
  const isDark = tone === 'dark';
  const titleCls = isDark ? 'text-white' : 'text-[#0F172A]';
  const subCls = isDark ? 'text-[#94A3B8]' : 'text-[#64748B]';

  if (variant === 'badge') {
    const iconSize = size === 'lg' ? 'w-16 h-16' : size === 'sm' ? 'w-10 h-10' : 'w-12 h-12';
    return (
      <div className="flex flex-col items-center text-center select-none gap-2">
        <MetaPixelMark className={iconSize} idSuffix={`badge-${size}`} />
        <div className="flex flex-col items-center gap-0.5">
          <div className={`text-[15px] font-bold tracking-[0.14em] leading-none ${titleCls}`}>
            META PIXEL
          </div>
          {appLabel && (
            <span className={`text-[11px] font-medium mt-1 ${subCls}`}>{appLabel}</span>
          )}
          {showTagline && (
            <span className={`text-[10px] tracking-[0.06em] mt-0.5 ${subCls}`}>
              Diseño · Branding · Tecnología · Fabricación
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2 shrink-0 select-none">
      <MetaPixelMark
        className={size === 'sm' ? 'w-7 h-7' : 'w-8 h-8'}
        idSuffix={`inline-${size}`}
      />
      <div className="flex flex-col justify-center leading-none">
        <span className={`text-[13px] font-bold tracking-[0.08em] whitespace-nowrap ${titleCls}`}>
          {appLabel ?? 'META PIXEL'}
        </span>
        {showTagline && (
          <span className={`text-[10px] font-medium mt-0.5 whitespace-nowrap ${subCls}`}>
            META PIXEL
          </span>
        )}
      </div>
    </div>
  );
};
