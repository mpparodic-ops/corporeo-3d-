import React from 'react';
import { Clock, Loader2 } from 'lucide-react';
import type { ProFeatureId } from '../../license/editionConfig';
import { useLicense } from '../../license/LicenseContext';
import { formatRemainingCompact } from '../../license/licenseManager';

interface CreditBadgeProps {
  featureId: ProFeatureId;
  /** Visual variant for dark/colored buttons vs neutral light buttons */
  tone?: 'auto' | 'onSolid';
  className?: string;
}

/**
 * Compact, unobtrusive inline credit indicator for PRO action buttons.
 * Renders nothing in FULL mode so FULL remains completely clean.
 */
export const CreditBadge: React.FC<CreditBadgeProps> = ({
  featureId,
  tone = 'auto',
  className = '',
}) => {
  const { isTrial, getFeatureStatus } = useLicense();
  if (!isTrial) return null;

  const status = getFeatureStatus(featureId);

  if (status.inFlight) {
    return (
      <span
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-[10px] font-mono tabular-nums shrink-0 ${
          tone === 'onSolid'
            ? 'bg-white/20 text-white'
            : 'bg-[#EFF6FF] text-[#0B5CAD] border border-[#0B5CAD]/25'
        } ${className}`}
      >
        <Loader2 className="w-2.5 h-2.5 animate-spin" />
      </span>
    );
  }

  if (status.available) {
    return (
      <span
        title="1 crédito diario disponible (se renueva cada 24 h)"
        className={`inline-flex items-center px-1.5 py-0.5 rounded-[5px] text-[10px] font-mono font-semibold tabular-nums shrink-0 ${
          tone === 'onSolid'
            ? 'bg-white/20 text-white'
            : 'bg-[#F0FDFA] text-[#0F766E] border border-[#0F766E]/25'
        } ${className}`}
      >
        1/1
      </span>
    );
  }

  return (
    <span
      title={`Crédito diario utilizado. Disponible en ${status.remainingFormatted}`}
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[5px] text-[10px] font-mono font-medium tabular-nums shrink-0 ${
        tone === 'onSolid'
          ? 'bg-black/30 text-[#FDE68A]'
          : 'bg-[#FFFBEB] text-[#B45309] border border-[#B45309]/25'
      } ${className}`}
    >
      <Clock className="w-2.5 h-2.5 shrink-0" />
      <span>{formatRemainingCompact(status.remainingMs)}</span>
    </span>
  );
};
