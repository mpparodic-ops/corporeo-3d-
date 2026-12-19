import React from 'react';
import { Check } from 'lucide-react';
import type { AssemblySystem } from '../types/corporeo';

interface AssemblySystemSelectorProps {
  value: AssemblySystem;
  onChange: (system: AssemblySystem) => void;
}

const MixedScrewsSchematic: React.FC<{ active: boolean }> = ({ active }) => (
  <svg
    viewBox="0 0 180 68"
    className="w-full h-14 rounded-[7px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.08)]"
  >
    <rect x="26" y="8" width="128" height="8" fill="#CBD5E1" />
    <path
      d="M 14 4 L 38 4 L 38 11 L 24 11 L 24 60 L 14 60 Z"
      fill="#475569"
      stroke={active ? '#0B5CAD' : '#334155'}
      strokeWidth="0.7"
    />
    <path
      d="M 166 4 L 142 4 L 142 11 L 156 11 L 156 60 L 166 60 Z"
      fill="#475569"
      stroke={active ? '#0B5CAD' : '#334155'}
      strokeWidth="0.7"
    />
    <path d="M 20 55 L 160 55 L 160 63 L 20 63 Z" fill="#0B5CAD" fillOpacity="0.88" />
    <rect x="26" y="37" width="10" height="18" fill="#0B5CAD" fillOpacity="0.88" />
    <rect x="144" y="37" width="10" height="18" fill="#0B5CAD" fillOpacity="0.88" />
    <rect x="28" y="43" width="11" height="7" rx="1" fill="#D97706" />
    <line x1="9" y1="46.5" x2="36" y2="46.5" stroke="#0F172A" strokeWidth="2.2" />
    <rect x="8" y="42.5" width="4" height="8" rx="0.8" fill="#334155" />
    <text x="90" y="28" textAnchor="middle" fill="#475569" fontSize="6.5" fontFamily="monospace">
      Acrílico encastrado
    </text>
    <text x="90" y="48" textAnchor="middle" fill="#B45309" fontSize="6.5" fontFamily="monospace">
      Tornillo + inserto
    </text>
  </svg>
);

const SnapFitSchematic: React.FC<{ active: boolean }> = ({ active }) => (
  <svg
    viewBox="0 0 180 68"
    className="w-full h-14 rounded-[7px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.08)]"
  >
    <rect x="26" y="9" width="128" height="8" fill="#CBD5E1" />
    <path
      d="M 14 4 L 38 4 L 38 9 L 24 9 L 24 39 L 19 41 L 19 48 L 24 50 L 24 60 L 14 60 Z"
      fill="#475569"
      stroke={active ? '#0F766E' : '#334155'}
      strokeWidth="0.7"
    />
    <path
      d="M 166 4 L 142 4 L 142 9 L 156 9 L 156 39 L 161 41 L 161 48 L 156 50 L 156 60 L 166 60 Z"
      fill="#475569"
      stroke={active ? '#0F766E' : '#334155'}
      strokeWidth="0.7"
    />
    <rect x="25" y="18" width="11" height="4" rx="0.8" fill="#0F766E" />
    <rect x="144" y="18" width="11" height="4" rx="0.8" fill="#0F766E" />
    <rect x="20" y="55" width="140" height="8" fill="#0B5CAD" fillOpacity="0.88" />
    <polygon points="26,55 30,55 28,38 25.5,38" fill="#0284C7" />
    <polygon points="25.5,42 20.5,45 20.5,48 25.5,50" fill="#0284C7" />
    <polygon points="154,55 150,55 152,38 154.5,38" fill="#0284C7" />
    <polygon points="154.5,42 159.5,45 159.5,48 154.5,50" fill="#0284C7" />
    <text x="90" y="28" textAnchor="middle" fill="#0F766E" fontSize="6.1" fontFamily="monospace">
      Retenedor XY / clips
    </text>
    <text x="90" y="47" textAnchor="middle" fill="#0369A1" fontSize="6.1" fontFamily="monospace">
      Guiado + snap ahusado
    </text>
  </svg>
);

const HybridSchematic: React.FC<{ active: boolean }> = ({ active }) => (
  <svg
    viewBox="0 0 180 68"
    className="w-full h-14 rounded-[7px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.08)]"
  >
    <rect x="26" y="9" width="128" height="8" fill="#CBD5E1" />
    <path
      d="M 14 4 L 38 4 L 38 9 L 24 9 L 24 39 L 19 41 L 19 48 L 24 50 L 24 60 L 14 60 Z"
      fill="#475569"
      stroke={active ? '#B45309' : '#334155'}
      strokeWidth="0.7"
    />
    <path
      d="M 166 4 L 142 4 L 142 9 L 156 9 L 156 39 L 161 41 L 161 48 L 156 50 L 156 60 L 166 60 Z"
      fill="#475569"
      stroke={active ? '#B45309' : '#334155'}
      strokeWidth="0.7"
    />
    <rect x="25" y="18" width="11" height="4" rx="0.8" fill="#0F766E" />
    <rect x="144" y="18" width="11" height="4" rx="0.8" fill="#0F766E" />
    <rect x="20" y="55" width="140" height="8" fill="#0B5CAD" fillOpacity="0.88" />
    <polygon points="26,55 30,55 28,38 25.5,38" fill="#0284C7" />
    <polygon points="25.5,42 20.5,45 20.5,48 25.5,50" fill="#0284C7" />
    <rect x="143" y="37" width="11" height="18" fill="#0B5CAD" fillOpacity="0.9" />
    <rect x="141" y="43" width="11" height="7" rx="1" fill="#D97706" />
    <line x1="145" y1="46.5" x2="171" y2="46.5" stroke="#0F172A" strokeWidth="2.2" />
    <rect x="168" y="42.5" width="4" height="8" rx="0.8" fill="#334155" />
    <text x="90" y="28" textAnchor="middle" fill="#0F766E" fontSize="6.1" fontFamily="monospace">
      Retenedor XY + guía
    </text>
    <text x="90" y="47" textAnchor="middle" fill="#B45309" fontSize="6.1" fontFamily="monospace">
      Snap-fit + seguridad
    </text>
  </svg>
);

export const AssemblySystemSelector: React.FC<AssemblySystemSelectorProps> = ({
  value,
  onChange,
}) => {
  return (
    <div className="p-3 bg-[#F8FAFC] border-b border-[rgba(15,23,42,0.08)] flex flex-col gap-2">
      <div className="text-[11px] font-semibold text-[#475569]">
        Esquemas de sección transversal
      </div>

      <div className="grid grid-cols-1 gap-2">
        <button
          type="button"
          onClick={() => onChange('mixed-screws')}
          className={`text-left p-2.5 rounded-[9px] border transition-colors cursor-pointer bg-white ${
            value === 'mixed-screws'
              ? 'border-[#0B5CAD] bg-[#F0F6FC]'
              : 'border-[rgba(15,23,42,0.1)] hover:border-[rgba(15,23,42,0.28)]'
          }`}
        >
          <div className="flex items-center justify-between gap-1 mb-1.5">
            <span className="text-[12px] font-semibold text-[#0F172A]">
              Opción A · Mixto con tornillos
            </span>
            {value === 'mixed-screws' && <Check className="w-3.5 h-3.5 text-[#0B5CAD] shrink-0" />}
          </div>
          <MixedScrewsSchematic active={value === 'mixed-screws'} />
          <p className="mt-1.5 text-[11px] text-[#64748B] leading-snug">
            Encastre perimetral con tornillos o insertos térmicos y acrílico encastrado.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onChange('snap-fit')}
          className={`text-left p-2.5 rounded-[9px] border transition-colors cursor-pointer bg-white ${
            value === 'snap-fit'
              ? 'border-[#0F766E] bg-[#F0FDFA]'
              : 'border-[rgba(15,23,42,0.1)] hover:border-[rgba(15,23,42,0.28)]'
          }`}
        >
          <div className="flex items-center justify-between gap-1 mb-1.5">
            <span className="text-[12px] font-semibold text-[#0F172A]">
              Opción B · 100 % encastrable
            </span>
            {value === 'snap-fit' && <Check className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />}
          </div>
          <SnapFitSchematic active={value === 'snap-fit'} />
          <p className="mt-1.5 text-[11px] text-[#64748B] leading-snug">
            Sin tornillos: guiado machihembrado, pestañas ahusadas y retenedor XY.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onChange('hybrid')}
          className={`text-left p-2.5 rounded-[9px] border transition-colors cursor-pointer bg-white ${
            value === 'hybrid'
              ? 'border-[#B45309] bg-[#FFFBEB]'
              : 'border-[rgba(15,23,42,0.1)] hover:border-[rgba(15,23,42,0.28)]'
          }`}
        >
          <div className="flex items-center justify-between gap-1 mb-1.5">
            <span className="text-[12px] font-semibold text-[#0F172A]">
              Opción C · Híbrido reforzado
            </span>
            {value === 'hybrid' && <Check className="w-3.5 h-3.5 text-[#B45309] shrink-0" />}
          </div>
          <HybridSchematic active={value === 'hybrid'} />
          <p className="mt-1.5 text-[11px] text-[#64748B] leading-snug">
            Recomendado para exterior y gran formato: snap-fit con bloqueo radial.
          </p>
        </button>
      </div>
    </div>
  );
};
