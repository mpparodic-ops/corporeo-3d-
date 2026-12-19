import React from 'react';

interface MetaPixelLogoProps {
  /** Compact inline mode for header bars, vertical badge mode for empty/splash states */
  variant?: 'inline' | 'badge';
  size?: 'sm' | 'md' | 'lg';
  showTagline?: boolean;
  appLabel?: string;
}

/**
 * Vector isotipo "MP" for META PIXEL:
 * Continuous rounded ribbon monogram folding M into P with upper-right digital pixel fragmentation
 * and electric cyan -> violet -> magenta brand gradient.
 */
export const MetaPixelMark: React.FC<{ className?: string; idSuffix?: string }> = ({
  className = 'w-8 h-8',
  idSuffix = 'hdr',
}) => {
  const gradMain = `mp-grad-main-${idSuffix}`;
  const gradFold = `mp-grad-fold-${idSuffix}`;
  const glowId = `mp-glow-${idSuffix}`;

  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradMain} x1="6" y1="54" x2="58" y2="10" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#29B6FF" />
          <stop offset="52%" stopColor="#7B61FF" />
          <stop offset="100%" stopColor="#E040FB" />
        </linearGradient>
        <linearGradient id={gradFold} x1="16" y1="16" x2="40" y2="44" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0EA5E9" stopOpacity="0.95" />
          <stop offset="100%" stopColor="#5B21B6" stopOpacity="0.85" />
        </linearGradient>
        <filter id={glowId} x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="0" stdDeviation="2.2" floodColor="#7B61FF" floodOpacity="0.45" />
        </filter>
      </defs>

      {/* Dark rounded squircle backing */}
      <rect
        x="2"
        y="2"
        width="60"
        height="60"
        rx="15"
        fill="#0D1326"
        stroke="rgba(148,163,184,0.22)"
        strokeWidth="1.5"
      />

      {/* Continuous ribbon M -> P */}
      <g filter={`url(#${glowId})`}>
        {/* Soft fold shadow under the M apex */}
        <path
          d="M14 45V21.5c0-2.6 3.1-3.9 5-2.1L27 27"
          stroke={`url(#${gradFold})`}
          strokeWidth="6.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          opacity="0.7"
        />
        {/* Main continuous MP ribbon */}
        <path
          d="M13.5 46V21c0-2.8 3.3-4.2 5.4-2.2L26.5 26l7.8-7.2c2.1-1.9 5.5-.4 5.5 2.4V31c0 3.4-2.3 6.2-5.6 6.2H31v9"
          stroke={`url(#${gradMain})`}
          strokeWidth="6.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {/* Upper-right curve fragmenting into floating pixels */}
        <rect x="42.5" y="13" width="6.2" height="6.2" rx="1.4" fill="#38BDF8" />
        <rect x="49.5" y="19.5" width="5.2" height="5.2" rx="1.2" fill="#E040FB" />
        <rect x="45.2" y="27" width="4.4" height="4.4" rx="1" fill="#A855F7" />
        <rect x="52.5" y="12.5" width="3" height="3" rx="0.8" fill="#D946EF" opacity="0.85" />
      </g>

      {/* Subtle 4-point sparkle accent in top-left corner */}
      <path
        d="M13 10.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8.8-2.2z"
        fill="#38BDF8"
        opacity="0.8"
      />
    </svg>
  );
};

export const MetaPixelLogo: React.FC<MetaPixelLogoProps> = ({
  variant = 'inline',
  size = 'md',
  showTagline = false,
  appLabel,
}) => {
  if (variant === 'badge') {
    const iconSize = size === 'lg' ? 'w-16 h-16' : size === 'sm' ? 'w-10 h-10' : 'w-13 h-13';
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
    <div className="flex items-center gap-2.5 shrink-0 select-none">
      <MetaPixelMark
        className={size === 'sm' ? 'w-7 h-7' : 'w-8 h-8'}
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
