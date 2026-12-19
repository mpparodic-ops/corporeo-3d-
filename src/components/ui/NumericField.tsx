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
    <div className="flex flex-col gap-1.5 py-2 border-b border-[rgba(15,23,42,0.07)] last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <label className="text-[12px] font-medium text-[#334155] leading-snug" title={hint}>
          {label}
        </label>
        <div className="flex items-center bg-[#F8FAFC] border border-[rgba(15,23,42,0.14)] rounded-[7px] px-2 py-1 focus-within:border-[#0B5CAD] focus-within:bg-white hover:border-[rgba(15,23,42,0.28)] transition-colors">
          <input
            type="number"
            value={Number.isFinite(value) ? Number(value.toFixed(3)) : 0}
            min={min}
            max={max}
            step={step}
            disabled={disabled}
            onChange={handleNumberChange}
            className="w-16 bg-transparent text-right text-[12px] font-mono tabular-nums text-[#0F172A] outline-none disabled:opacity-45"
          />
          {unit && (
            <span className="ml-1 text-[10.5px] font-mono text-[#64748B] select-none">{unit}</span>
          )}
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
          className="w-full h-1.5 bg-[#E2E8F0] rounded-full appearance-none cursor-pointer accent-[#0B5CAD] disabled:opacity-40"
        />
      )}

      {hint && <span className="text-[11px] text-[#64748B] leading-snug">{hint}</span>}
    </div>
  );
};
