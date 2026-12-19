import React from 'react';

interface NumericFieldProps {
  label: string;
  value: number;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  slider?: boolean;
  disabled?: boolean;
  hint?: string;
  onChange: (value: number) => void;
}

export const NumericField: React.FC<NumericFieldProps> = ({
  label,
  value,
  unit = 'mm',
  min = 0,
  max = 500,
  step = 0.5,
  slider = false,
  disabled = false,
  hint,
  onChange,
}) => {
  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = parseFloat(e.target.value);
    if (!Number.isNaN(raw)) {
      onChange(Math.min(max, Math.max(min, raw)));
    }
  };

  return (
    <div className="flex flex-col gap-1 py-1.5 border-b border-[rgba(148,163,184,0.12)] last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[11px] font-medium text-[#CBD5E1] leading-tight" title={hint}>
          {label}
        </label>
        <div className="flex items-center bg-[#0B1020]/90 border border-[rgba(148,163,184,0.2)] rounded-[8px] px-2 py-0.5 focus-within:border-[#38BDF8] hover:border-[#7B61FF]/55 transition-colors">
          <input
            type="number"
            value={Number.isFinite(value) ? Number(value.toFixed(3)) : 0}
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            onChange={handleNumberChange}
            className="w-16 bg-transparent text-right text-[11px] font-mono text-[#F8FAFC] outline-none disabled:opacity-50"
          />
          {unit && <span className="ml-1 text-[10px] font-mono text-[#94A3B8] select-none">{unit}</span>}
        </div>
      </div>

      {slider && (
        <input
          type="range"
          min={min}
          max={max}
          step={step}
          value={Math.min(max, Math.max(min, value))}
          disabled={disabled}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          className="w-full h-1.5 bg-[#1E293B] rounded-full appearance-none cursor-pointer accent-[#38BDF8] disabled:opacity-40"
        />
      )}

      {hint && <span className="text-[10px] text-[#94A3B8] leading-snug">{hint}</span>}
    </div>
  );
};
