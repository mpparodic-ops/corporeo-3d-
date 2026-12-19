import React from 'react';
import { Check, Layers, ShieldPlus, Wrench } from 'lucide-react';
import type { AssemblySystem } from '../types/corporeo';

interface AssemblySystemSelectorProps {
  value: AssemblySystem;
  onChange: (system: AssemblySystem) => void;
}

const MixedScrewsSchematic: React.FC<{ active: boolean }> = ({ active }) => (
  <svg viewBox="0 0 180 70" className="w-full h-14 rounded bg-[#0d1014] border border-[#232934]">
    <rect x="26" y="8" width="128" height="9" fill="#e2e8f0" fillOpacity="0.85" />
    <path
      d="M 14 4 L 38 4 L 38 11 L 24 11 L 24 62 L 14 62 Z"
      fill="#64748b"
      stroke={active ? '#93c5fd' : '#475569'}
      strokeWidth="0.8"
    />
    <path
      d="M 166 4 L 142 4 L 142 11 L 156 11 L 156 62 L 166 62 Z"
      fill="#64748b"
      stroke={active ? '#93c5fd' : '#475569'}
      strokeWidth="0.8"
    />
    <path
      d="M 20 56 L 160 56 L 160 65 L 20 65 Z"
      fill="#2563eb"
      fillOpacity="0.85"
      stroke="#60a5fa"
      strokeWidth="0.7"
    />
    <rect x="26" y="38" width="10" height="18" fill="#2563eb" fillOpacity="0.85" />
    <rect x="144" y="38" width="10" height="18" fill="#2563eb" fillOpacity="0.85" />
    <rect x="28" y="44" width="11" height="7" rx="1" fill="#f59e0b" fillOpacity="0.85" />
    <line x1="9" y1="47.5" x2="36" y2="47.5" stroke="#e2e8f0" strokeWidth="2.4" />
    <rect x="8" y="43.5" width="4" height="8" rx="0.8" fill="#cbd5e1" />
    <text x="90" y="29" textAnchor="middle" fill="#94a3b8" fontSize="6.5" fontFamily="monospace">
      Acrílico encastrado
    </text>
    <text x="90" y="49" textAnchor="middle" fill="#fbbf24" fontSize="6.5" fontFamily="monospace">
      Tornillo + Inserto
    </text>
  </svg>
);

const SnapFitSchematic: React.FC<{ active: boolean }> = ({ active }) => (
  <svg viewBox="0 0 180 70" className="w-full h-14 rounded bg-[#0d1014] border border-[#232934]">
    <rect x="26" y="9" width="128" height="8.5" fill="#e2e8f0" fillOpacity="0.9" />
    <path
      d="M 14 4 L 38 4 L 38 9 L 24 9 L 24 40 L 19 42 L 19 49 L 24 51 L 24 62 L 14 62 Z"
      fill="#64748b"
      stroke={active ? '#34d399' : '#475569'}
      strokeWidth="0.8"
    />
    <path
      d="M 166 4 L 142 4 L 142 9 L 156 9 L 156 40 L 161 42 L 161 49 L 156 51 L 156 62 L 166 62 Z"
      fill="#64748b"
      stroke={active ? '#34d399' : '#475569'}
      strokeWidth="0.8"
    />
    {/* Independent flat-printed retainer ring (XY) */}
    <rect x="25" y="18.5" width="11" height="4" rx="0.8" fill="#10b981" />
    <rect x="144" y="18.5" width="11" height="4" rx="0.8" fill="#10b981" />
    {/* Base plate + stepped guide + tapered snap tabs */}
    <rect x="20" y="56" width="140" height="8" fill="#2563eb" fillOpacity="0.85" />
    <polygon points="26,56 30,56 28,39 25.5,39" fill="#22d3ee" />
    <polygon points="25.5,43 20.5,46 20.5,49 25.5,51" fill="#22d3ee" />
    <polygon points="154,56 150,56 152,39 154.5,39" fill="#22d3ee" />
    <polygon points="154.5,43 159.5,46 159.5,49 154.5,51" fill="#22d3ee" />
    <text x="90" y="29" textAnchor="middle" fill="#34d399" fontSize="6.1" fontFamily="monospace">
      Retenedor XY / Clips
    </text>
    <text x="90" y="48" textAnchor="middle" fill="#22d3ee" fontSize="6.1" fontFamily="monospace">
      Guiado + Snap Ahusado
    </text>
  </svg>
);

const HybridSchematic: React.FC<{ active: boolean }> = ({ active }) => (
  <svg viewBox="0 0 180 70" className="w-full h-14 rounded bg-[#0d1014] border border-[#232934]">
    <rect x="26" y="9" width="128" height="8.5" fill="#e2e8f0" fillOpacity="0.9" />
    <path
      d="M 14 4 L 38 4 L 38 9 L 24 9 L 24 40 L 19 42 L 19 49 L 24 51 L 24 62 L 14 62 Z"
      fill="#64748b"
      stroke={active ? '#f59e0b' : '#475569'}
      strokeWidth="0.8"
    />
    <path
      d="M 166 4 L 142 4 L 142 9 L 156 9 L 156 40 L 161 42 L 161 49 L 156 51 L 156 62 L 166 62 Z"
      fill="#64748b"
      stroke={active ? '#f59e0b' : '#475569'}
      strokeWidth="0.8"
    />
    <rect x="25" y="18.5" width="11" height="4" rx="0.8" fill="#10b981" />
    <rect x="144" y="18.5" width="11" height="4" rx="0.8" fill="#10b981" />
    {/* Stepped base + snap tab on left + radial safety screw on right */}
    <rect x="20" y="56" width="140" height="8" fill="#2563eb" fillOpacity="0.85" />
    <polygon points="26,56 30,56 28,39 25.5,39" fill="#22d3ee" />
    <polygon points="25.5,43 20.5,46 20.5,49 25.5,51" fill="#22d3ee" />
    <rect x="143" y="38" width="11" height="18" fill="#2563eb" fillOpacity="0.9" />
    <rect x="141" y="44" width="11" height="7" rx="1" fill="#f59e0b" fillOpacity="0.85" />
    <line x1="145" y1="47.5" x2="171" y2="47.5" stroke="#e2e8f0" strokeWidth="2.3" />
    <rect x="168" y="43.5" width="4" height="8" rx="0.8" fill="#cbd5e1" />
    <text x="90" y="29" textAnchor="middle" fill="#34d399" fontSize="6.1" fontFamily="monospace">
      Retenedor XY + Guía
    </text>
    <text x="90" y="48" textAnchor="middle" fill="#fbbf24" fontSize="6.1" fontFamily="monospace">
      Snap-Fit + Tornillos Seg.
    </text>
  </svg>
);

export const AssemblySystemSelector: React.FC<AssemblySystemSelectorProps> = ({ value, onChange }) => {
  return (
    <div className="p-2.5 bg-[#0D1326] border-b border-[rgba(148,163,184,0.18)] flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#7DD3FC]">
          Esquemas de Ensamblaje
        </span>
        <span className="text-[9px] font-mono text-[#7a879a] px-1.5 py-0.5 rounded bg-[#181c24] border border-[#28303e]">
          {value === 'snap-fit'
            ? '0 tornillos'
            : value === 'hybrid'
              ? 'Snap + Seg.'
              : 'Con tornillería'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-1.5">
        <button
          type="button"
          onClick={() => onChange('mixed-screws')}
          className={`text-left p-2 rounded border transition-colors cursor-pointer ${
            value === 'mixed-screws'
              ? 'bg-[#1c2434] border-[#38BDF8] shadow-[inset_0_0_0_1px_rgba(59,130,246,0.25)]'
              : 'bg-[#121A33]/92 border-[#262c36] hover:border-[#394252]'
          }`}
        >
          <div className="flex items-center justify-between gap-1 mb-1">
            <div className="flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
              <span className="text-[11px] font-semibold text-[#eef2f7]">
                Opción A · Mixto con tornillos
              </span>
            </div>
            {value === 'mixed-screws' && <Check className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />}
          </div>
          <MixedScrewsSchematic active={value === 'mixed-screws'} />
          <p className="mt-1 text-[9.5px] text-[#8d99ab] leading-snug">
            Encastre perimetral + tornillos / insertos térmicos y acrílico encastrado.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onChange('snap-fit')}
          className={`text-left p-2 rounded border transition-colors cursor-pointer ${
            value === 'snap-fit'
              ? 'bg-[#142624] border-[#10b981] shadow-[inset_0_0_0_1px_rgba(16,185,129,0.25)]'
              : 'bg-[#121A33]/92 border-[#262c36] hover:border-[#394252]'
          }`}
        >
          <div className="flex items-center justify-between gap-1 mb-1">
            <div className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#34d399] shrink-0" />
              <span className="text-[11px] font-semibold text-[#eef2f7]">
                Opción B · 100% Encastrable (Snap-Fit)
              </span>
            </div>
            {value === 'snap-fit' && <Check className="w-3.5 h-3.5 text-[#34d399] shrink-0" />}
          </div>
          <SnapFitSchematic active={value === 'snap-fit'} />
          <p className="mt-1 text-[9.5px] text-[#8d99ab] leading-snug">
            Sin tornillos: guiado machihembrado, pestañas ahusadas y retenedor independiente XY.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onChange('hybrid')}
          className={`text-left p-2 rounded border transition-colors cursor-pointer ${
            value === 'hybrid'
              ? 'bg-[#282012] border-[#f59e0b] shadow-[inset_0_0_0_1px_rgba(245,158,11,0.25)]'
              : 'bg-[#121A33]/92 border-[#262c36] hover:border-[#394252]'
          }`}
        >
          <div className="flex items-center justify-between gap-1 mb-1">
            <div className="flex items-center gap-1.5">
              <ShieldPlus className="w-3.5 h-3.5 text-[#fbbf24] shrink-0" />
              <span className="text-[11px] font-semibold text-[#eef2f7]">
                Opción C · Híbrido (Snap-Fit + Seguridad)
              </span>
            </div>
            {value === 'hybrid' && <Check className="w-3.5 h-3.5 text-[#fbbf24] shrink-0" />}
          </div>
          <HybridSchematic active={value === 'hybrid'} />
          <p className="mt-1 text-[9.5px] text-[#8d99ab] leading-snug">
            Recomendado exterior/grandes formatos: guía escalonada + pestañas + bloqueo radial con tornillos.
          </p>
        </button>
      </div>
    </div>
  );
};
