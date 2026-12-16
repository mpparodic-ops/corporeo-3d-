import React from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import type {
  ValidationIssue,
  ValidationSeverity,
  VirtualAssemblyReport,
} from '../types/corporeo';

interface ValidationPanelProps {
  issues: ValidationIssue[];
  overallStatus: ValidationSeverity;
  virtualAssembly?: VirtualAssemblyReport | null;
}

export const ValidationPanel: React.FC<ValidationPanelProps> = ({
  issues,
  overallStatus,
  virtualAssembly,
}) => {
  const statusBanner = {
    green: {
      bg: 'bg-emerald-950/40 border-emerald-700/50 text-emerald-300',
      label: 'VALIDADO · APTO PARA FABRICACIÓN',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />,
    },
    yellow: {
      bg: 'bg-amber-950/40 border-amber-700/50 text-amber-300',
      label: 'ADVERTENCIAS · REVISAR ANTES DE IMPRIMIR',
      icon: <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />,
    },
    red: {
      bg: 'bg-rose-950/50 border-rose-700/60 text-rose-300',
      label: 'ERROR CRÍTICO · EXPORTACIÓN STL BLOQUEADA',
      icon: <XCircle className="w-4 h-4 text-rose-400 shrink-0" />,
    },
  }[overallStatus];

  return (
    <div className="flex flex-col gap-2">
      <div
        className={`flex items-center gap-2 px-2.5 py-2 rounded border text-[11px] font-semibold tracking-wide ${statusBanner.bg}`}
      >
        {statusBanner.icon}
        <span>{statusBanner.label}</span>
      </div>

      {virtualAssembly && (
        <div className="p-2 rounded bg-[#12161e] border border-[#293244] flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#93c5fd]">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Prueba Virtual de Ensamblaje
            </span>
            <span
              className={`font-mono text-[9.5px] px-1.5 py-0.5 rounded ${
                virtualAssembly.compatible
                  ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-700/50'
                  : 'bg-amber-950/70 text-amber-300 border border-amber-700/50'
              }`}
            >
              {virtualAssembly.compatible ? 'COMPATIBLE' : 'OBSERVACIONES'}
            </span>
          </div>

          <div className="flex flex-col gap-1">
            {virtualAssembly.checks.map((chk) => (
              <div
                key={chk.id}
                className="flex items-start gap-1.5 text-[10px] leading-snug text-[#b7c2d2]"
              >
                <span
                  className={`mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${
                    chk.passed
                      ? 'bg-emerald-400'
                      : chk.severity === 'red'
                        ? 'bg-rose-500'
                        : 'bg-amber-400'
                  }`}
                />
                <div>
                  <span className="font-medium text-[#e2e8f0]">{chk.label}: </span>
                  <span className="opacity-85">{chk.detail}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto pr-1">
        {issues.map((issue) => {
          const badgeStyle =
            issue.severity === 'red'
              ? 'border-rose-800/60 bg-rose-950/30 text-rose-200'
              : issue.severity === 'yellow'
                ? 'border-amber-800/50 bg-amber-950/25 text-amber-200'
                : 'border-emerald-900/50 bg-emerald-950/20 text-emerald-200';

          const dotColor =
            issue.severity === 'red'
              ? 'bg-rose-500'
              : issue.severity === 'yellow'
                ? 'bg-amber-400'
                : 'bg-emerald-400';

          return (
            <div key={issue.id} className={`p-2 rounded border text-[11px] ${badgeStyle}`}>
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <div className="flex items-center gap-1.5 font-medium">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                  <span>{issue.title}</span>
                </div>
                <span className="text-[9px] uppercase font-mono px-1.5 py-0.5 rounded bg-black/30 text-[#9aa5b5]">
                  {issue.component}
                </span>
              </div>
              <p className="text-[10px] opacity-85 leading-relaxed pl-3.5">{issue.detail}</p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
