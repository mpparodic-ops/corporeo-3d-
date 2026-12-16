import React from 'react';
import { Check, Layers, Wrench } from 'lucide-react';
import type { AssemblySystem } from '../types/corporeo';

interface AssemblySystemSelectorProps {
  value: AssemblySystem;
  onChange: (system: AssemblySystem) => void;
}

const MixedScrewsSchematic: React.FC<{ active: boolean }> = ({ active }) => (
  <svg viewBox="0 0 180 76" className="w-full h-16 rounded bg-[#0d1014] border border-[#232934]">
    {/* Front acrylic */}
    <rect x="26" y="8" width="128" height="10" fill="#e2e8f0" fillOpacity="0.85" />
    {/* Body outer wall + front lip */}
    <path
      d="M 14 4 L 38 4 L 38 11 L 24 11 L 24 68 L 14 68 Z"
      fill="#64748b"
      stroke={active ? '#93c5fd' : '#475569'}
      strokeWidth="0.8"
    />
    <path
      d="M 166 4 L 142 4 L 142 11 L 156 11 L 156 68 L 166 68 Z"
      fill="#64748b"
      stroke={active ? '#93c5fd' : '#475569'}
      strokeWidth="0.8"
    />
    {/* Base plate + continuous interlock flange */}
    <path
      d="M 20 62 L 160 62 L 160 71 L 20 71 Z"
      fill="#2563eb"
      fillOpacity="0.85"
      stroke="#60a5fa"
      strokeWidth="0.7"
    />
    <rect x="26" y="42" width="10" height="20" fill="#2563eb" fillOpacity="0.85" />
    <rect x="144" y="42" width="10" height="20" fill="#2563eb" fillOpacity="0.85" />
    {/* Screw + heat-set insert */}
    <rect x="28" y="48" width="11" height="7" rx="1" fill="#f59e0b" fillOpacity="0.85" />
    <line x1="9" y1="51.5" x2="36" y2="51.5" stroke="#e2e8f0" strokeWidth="2.4" />
    <rect x="8" y="47.5" width="4" height="8" rx="0.8" fill="#cbd5e1" />
    {/* Labels */}
    <text x="90" y="31" textAnchor="middle" fill="#94a3b8" fontSize="6.5" fontFamily="monospace">
      Acrílico encastrado
    </text>
    <text x="90" y="54" textAnchor="middle" fill="#fbbf24" fontSize="6.5" fontFamily="monospace">
      Tornillo + Inserto
    </text>
  </svg>
);

const SnapFitSchematic: React.FC<{ active: boolean }> = ({ active }) => (
  <svg viewBox="0 0 180 76" className="w-full h-16 rounded bg-[#0d1014] border border-[#232934]">
    {/* Front acrylic (rigid) */}
    <rect x="26" y="10" width="128" height="9" fill="#e2e8f0" fillOpacity="0.9" />
    {/* Body wall with front lip + acrylic relief pocket + base retention pocket */}
    <path
      d="M 14 4 L 38 4 L 38 10 L 24 10 L 24 44 L 19 46 L 19 54 L 24 56 L 24 68 L 14 68 Z"
      fill="#64748b"
      stroke={active ? '#34d399' : '#475569'}
      strokeWidth="0.8"
    />
    <path
      d="M 166 4 L 142 4 L 142 10 L 156 10 L 156 44 L 161 46 L 161 54 L 156 56 L 156 68 L 166 68 Z"
      fill="#64748b"
      stroke={active ? '#34d399' : '#475569'}
      strokeWidth="0.8"
    />
    {/* Body elastic acrylic retainer clip + rear release slot */}
    <path d="M 21 10 L 24 10 L 24 22 L 30 22 L 24 26 L 24 31 L 21 31 Z" fill="#f59e0b" />
    <path d="M 159 10 L 156 10 L 156 22 L 150 22 L 156 26 L 156 31 L 159 31 Z" fill="#f59e0b" />
    {/* Base plate + flexible cantilever snap-fit tabs */}
    <rect x="20" y="62" width="140" height="8" fill="#2563eb" fillOpacity="0.85" />
    <path d="M 26 62 L 26 42 L 21 48 L 21 53 L 26 55 L 26 62 Z" fill="#22d3ee" />
    <path d="M 154 62 L 154 42 L 159 48 L 159 53 L 154 55 L 154 62 Z" fill="#22d3ee" />
    {/* Labels */}
    <text x="90" y="29" textAnchor="middle" fill="#fbbf24" fontSize="6.3" fontFamily="monospace">
      Retenedor elástico (cuerpo)
    </text>
    <text x="90" y="52" textAnchor="middle" fill="#22d3ee" fontSize="6.3" fontFamily="monospace">
      Snap-Fit + Alojamiento
    </text>
  </svg>
);

export const AssemblySystemSelector: React.FC<AssemblySystemSelectorProps> = ({ value, onChange }) => {
  return (
    <div className="p-2.5 bg-[#12151b] border-b border-[#272c35] flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[#93c5fd]">
          Sistema de Ensamblaje
        </span>
        <span className="text-[9px] font-mono text-[#7a879a] px-1.5 py-0.5 rounded bg-[#181c24] border border-[#28303e]">
          {value === 'snap-fit' ? '0 tornillos' : 'Con tornillería'}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-1.5">
        {/* OPCIÓN A */}
        <button
          type="button"
          onClick={() => onChange('mixed-screws')}
          className={`text-left p-2 rounded border transition-colors cursor-pointer ${
            value === 'mixed-screws'
              ? 'bg-[#1c2434] border-[#3b82f6] shadow-[inset_0_0_0_1px_rgba(59,130,246,0.25)]'
              : 'bg-[#16191f] border-[#262c36] hover:border-[#394252]'
          }`}
        >
          <div className="flex items-center justify-between gap-1 mb-1">
            <div className="flex items-center gap-1.5">
              <Wrench className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />
              <span className="text-[11px] font-semibold text-[#eef2f7]">
                Opción A · Mixto con tornillos
              </span>
            </div>
            {value === 'mixed-screws' && <Check className="w-3.5 h-3.5 text-[#60a5fa] shrink-0" />}
          </div>
          <MixedScrewsSchematic active={value === 'mixed-screws'} />
          <p className="mt-1 text-[9.5px] text-[#8d99ab] leading-snug">
            Encastre perimetral + tornillos de seguridad / insertos térmicos y acrílico encastrado.
          </p>
        </button>

        {/* OPCIÓN B */}
        <button
          type="button"
          onClick={() => onChange('snap-fit')}
          className={`text-left p-2 rounded border transition-colors cursor-pointer ${
            value === 'snap-fit'
              ? 'bg-[#142624] border-[#10b981] shadow-[inset_0_0_0_1px_rgba(16,185,129,0.25)]'
              : 'bg-[#16191f] border-[#262c36] hover:border-[#394252]'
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
            Sin tornillos ni adhesivos: pestañas elásticas, alojamientos y retenedores desmontables para LEDs.
          </p>
        </button>
      </div>
    </div>
  );
};
