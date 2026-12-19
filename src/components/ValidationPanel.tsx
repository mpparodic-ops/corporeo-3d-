import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FlaskConical,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import type {
  DistributionDiagnostic,
  MechanicalEvaluationReport,
  ThicknessMeasurement,
  ValidationIssue,
  ValidationSeverity,
  VirtualAssemblyReport,
} from '../types/corporeo';

interface ValidationPanelProps {
  issues: ValidationIssue[];
  overallStatus: ValidationSeverity;
  virtualAssembly?: VirtualAssemblyReport | null;
  mechanicalReport?: MechanicalEvaluationReport | null;
  thicknessMeasurements?: ThicknessMeasurement[];
  distributionDiagnostics?: DistributionDiagnostic[];
}

const TierBadge: React.FC<{ label: string; status: ValidationSeverity | 'pending-physical-test' }> = ({
  label,
  status,
}) => {
  const styles =
    status === 'pending-physical-test'
      ? 'bg-sky-950/50 border-sky-700/60 text-sky-300'
      : status === 'green'
        ? 'bg-emerald-950/50 border-emerald-700/60 text-emerald-300'
        : status === 'yellow'
          ? 'bg-amber-950/50 border-amber-700/60 text-amber-300'
          : 'bg-rose-950/60 border-rose-700/60 text-rose-300';

  const text =
    status === 'pending-physical-test'
      ? 'PENDIENTE'
      : status === 'green'
        ? 'OK'
        : status === 'yellow'
          ? 'AVISOS'
          : 'ERROR';

  return (
    <div className={`px-1.5 py-1 rounded border text-center flex flex-col gap-0.5 ${styles}`}>
      <span className="text-[8.5px] uppercase tracking-wider opacity-80 leading-none">{label}</span>
      <span className="text-[9.5px] font-mono font-bold leading-none">{text}</span>
    </div>
  );
};

export const ValidationPanel: React.FC<ValidationPanelProps> = ({
  issues,
  overallStatus,
  virtualAssembly,
  mechanicalReport,
  thicknessMeasurements = [],
  distributionDiagnostics = [],
}) => {
  const [showProtocol, setShowProtocol] = useState(false);

  const statusBanner = {
    green: {
      bg: 'bg-emerald-950/40 border-emerald-700/50 text-emerald-300',
      label: 'GEOMETRÍA APTA · VERIFICAR CON PROBETA',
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
        className={`flex items-center gap-2 px-2.5 py-2 rounded border text-[10.5px] font-semibold tracking-wide ${statusBanner.bg}`}
      >
        {statusBanner.icon}
        <span>{statusBanner.label}</span>
      </div>

      {/* 3-Tier Validation Summary */}
      {virtualAssembly && (
        <div className="grid grid-cols-3 gap-1">
          <TierBadge label="Geométrica" status={virtualAssembly.geometricStatus} />
          <TierBadge label="Mec. Estimada" status={virtualAssembly.mechanicalStatus} />
          <TierBadge label="Física Real" status={virtualAssembly.physicalStatus} />
        </div>
      )}

      {/* Mechanical Evaluation Metrics */}
      {mechanicalReport && (
        <div className="p-2 rounded bg-[#12161e] border border-[#293244] text-[9.5px] font-mono flex flex-col gap-1 text-[#b7c2d2]">
          <div className="flex items-center justify-between font-sans text-[10px] font-semibold uppercase tracking-wider text-[#93c5fd]">
            <span>Evaluación Mecánica ({mechanicalReport.material})</span>
            <span className="text-[8.5px] px-1 py-0.5 rounded bg-black/30 text-amber-300">
              Incert.: {mechanicalReport.uncertaintyLevel}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
            <span>ε nom. / ef.:</span>
            <span className="text-right text-[#e2e8f0]">
              {mechanicalReport.baseTabStrainNominalPct.toFixed(2)}% /{' '}
              {mechanicalReport.baseTabStrainEffectivePct.toFixed(2)}%
            </span>
            <span>Factor seg. (base):</span>
            <span
              className={`text-right font-bold ${
                mechanicalReport.baseTabSafetyFactor >= 1.35
                  ? 'text-emerald-300'
                  : mechanicalReport.baseTabSafetyFactor >= 1.0
                    ? 'text-amber-300'
                    : 'text-rose-400'
              }`}
            >
              {mechanicalReport.baseTabSafetyFactor.toFixed(2)}
            </span>
            <span>Kt / Ahusado:</span>
            <span className="text-right text-[#e2e8f0]">
              {mechanicalReport.stressConcentrationKt.toFixed(2)} /{' '}
              {mechanicalReport.taperReductionFactor.toFixed(2)}
            </span>
            <span>Riesgo delaminación:</span>
            <span
              className={`text-right uppercase font-bold ${
                mechanicalReport.baseTabDelaminationRisk === 'alto'
                  ? 'text-rose-400'
                  : mechanicalReport.baseTabDelaminationRisk === 'medio'
                    ? 'text-amber-300'
                    : 'text-emerald-300'
              }`}
            >
              {mechanicalReport.baseTabDelaminationRisk}
            </span>
            <span>Ret. acrílico ({mechanicalReport.acrylicRetainerOrientation}):</span>
            <span className="text-right text-[#e2e8f0]">
              FS {mechanicalReport.acrylicRetainerSafetyFactor.toFixed(2)}
            </span>
          </div>
        </div>
      )}

      {/* Residual Wall Thickness Probe */}
      {thicknessMeasurements.length > 0 && (
        <div className="p-2 rounded bg-[#12161e] border border-[#293244] flex flex-col gap-1">
          <span className="text-[9.5px] font-semibold uppercase tracking-wider text-[#93c5fd]">
            Espesores Residuales (Post-sustracción)
          </span>
          {thicknessMeasurements.map((m) => (
            <div key={m.id} className="flex items-center justify-between text-[9.5px] font-mono gap-1">
              <span className="text-[#b7c2d2] truncate">{m.label}</span>
              <span className={m.passed ? 'text-emerald-300 shrink-0' : 'text-rose-400 font-bold shrink-0'}>
                {m.measuredMm.toFixed(2)}/{m.requiredMinMm.toFixed(2)} mm
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Virtual Assembly Checks */}
      {virtualAssembly && (
        <div className="p-2 rounded bg-[#12161e] border border-[#293244] flex flex-col gap-1.5">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[#93c5fd]">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5" />
              Ensamblaje Virtual
            </span>
            <span
              className={`font-mono text-[9px] px-1.5 py-0.5 rounded ${
                virtualAssembly.compatible
                  ? 'bg-emerald-950/70 text-emerald-300 border border-emerald-700/50'
                  : 'bg-amber-950/70 text-amber-300 border border-amber-700/50'
              }`}
            >
              {virtualAssembly.compatible ? 'COMPATIBLE' : 'OBSERVACIONES'}
            </span>
          </div>

          <div className="flex flex-col gap-1 max-h-40 overflow-y-auto pr-1">
            {virtualAssembly.checks.map((chk) => (
              <div
                key={chk.id}
                className="flex items-start gap-1.5 text-[9.5px] leading-snug text-[#b7c2d2]"
              >
                <span
                  className={`mt-1 w-1.5 h-1.5 rounded-full shrink-0 ${
                    chk.category === 'physical'
                      ? 'bg-sky-400'
                      : chk.passed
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

          {virtualAssembly.physicalProtocol.length > 0 && (
            <div className="pt-1 border-t border-[#232b38]">
              <button
                type="button"
                onClick={() => setShowProtocol((v) => !v)}
                className="w-full flex items-center justify-between text-[9.5px] text-sky-300 hover:text-sky-200 cursor-pointer"
              >
                <span className="flex items-center gap-1 font-semibold">
                  <FlaskConical className="w-3 h-3" />
                  Protocolo físico pendiente (7 pasos)
                </span>
                {showProtocol ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
              {showProtocol && (
                <div className="mt-1.5 flex flex-col gap-1 text-[9px] text-[#9fb0c7] leading-snug">
                  {virtualAssembly.physicalProtocol.map((s, idx) => (
                    <div key={idx}>{s}</div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {distributionDiagnostics.length > 0 && (
        <div className="p-2 rounded bg-[#12161e] border border-[#293244] text-[9.5px] text-[#9fb0c7]">
          <span className="font-semibold text-[#cbd5e1]">
            Diagnóstico distribución ({distributionDiagnostics.length} zonas descartadas):
          </span>{' '}
          {Object.entries(
            distributionDiagnostics.reduce<Record<string, number>>((acc, d) => {
              acc[d.reason] = (acc[d.reason] ?? 0) + 1;
              return acc;
            }, {})
          )
            .map(([k, v]) => `${k}: ${v}`)
            .join(' · ')}
        </div>
      )}

      <div className="flex flex-col gap-1.5 max-h-56 overflow-y-auto pr-1">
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
            <div key={issue.id} className={`p-2 rounded border text-[10.5px] ${badgeStyle}`}>
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <div className="flex items-center gap-1.5 font-medium">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                  <span>{issue.title}</span>
                </div>
                <span className="text-[8.5px] uppercase font-mono px-1.5 py-0.5 rounded bg-black/30 text-[#9aa5b5] shrink-0">
                  {issue.component}
                </span>
              </div>
              <p className="text-[9.5px] opacity-85 leading-relaxed pl-3.5">{issue.detail}</p>
              {issue.recommendation && (
                <p className="text-[9px] text-sky-200/85 pl-3.5 mt-0.5">
                  → {issue.recommendation}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
};
