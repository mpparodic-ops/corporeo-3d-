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

const TierBadge: React.FC<{
  label: string;
  status: ValidationSeverity | 'pending-physical-test';
}> = ({ label, status }) => {
  const styles =
    status === 'pending-physical-test'
      ? 'bg-[#EFF6FF] border-[#0B5CAD]/25 text-[#0B5CAD]'
      : status === 'green'
        ? 'bg-[#F0FDFA] border-[#0F766E]/25 text-[#0F766E]'
        : status === 'yellow'
          ? 'bg-[#FFFBEB] border-[#B45309]/25 text-[#B45309]'
          : 'bg-[#FFF1F2] border-[#BE123C]/25 text-[#BE123C]';

  const text =
    status === 'pending-physical-test'
      ? 'Pendiente'
      : status === 'green'
        ? 'OK'
        : status === 'yellow'
          ? 'Avisos'
          : 'Error';

  return (
    <div className={`px-2 py-2 rounded-[8px] border text-center flex flex-col gap-0.5 ${styles}`}>
      <span className="text-[10px] font-medium opacity-80 leading-none">{label}</span>
      <span className="text-[11.5px] font-mono font-semibold leading-none">{text}</span>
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
      bg: 'bg-[#F0FDFA] border-[#0F766E]/30 text-[#0F766E]',
      label: 'Geometría apta · Verificar con probeta física',
      icon: <CheckCircle2 className="w-4 h-4 shrink-0" />,
    },
    yellow: {
      bg: 'bg-[#FFFBEB] border-[#B45309]/30 text-[#B45309]',
      label: 'Advertencias · Revisar antes de imprimir',
      icon: <AlertTriangle className="w-4 h-4 shrink-0" />,
    },
    red: {
      bg: 'bg-[#FFF1F2] border-[#BE123C]/30 text-[#BE123C]',
      label: 'Error crítico · Exportación STL bloqueada',
      icon: <XCircle className="w-4 h-4 shrink-0" />,
    },
  }[overallStatus];

  return (
    <div className="flex flex-col gap-2.5 text-[#0F172A]">
      <div
        className={`flex items-center gap-2 px-3 py-2.5 rounded-[8px] border text-[12px] font-semibold ${statusBanner.bg}`}
      >
        {statusBanner.icon}
        <span>{statusBanner.label}</span>
      </div>

      {/* 3-Tier Validation Summary */}
      {virtualAssembly && (
        <div className="grid grid-cols-3 gap-1.5">
          <TierBadge label="Geométrica" status={virtualAssembly.geometricStatus} />
          <TierBadge label="Mec. estimada" status={virtualAssembly.mechanicalStatus} />
          <TierBadge label="Física real" status={virtualAssembly.physicalStatus} />
        </div>
      )}

      {/* Mechanical Evaluation Metrics */}
      {mechanicalReport && (
        <div className="p-3 rounded-[9px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.09)] text-[11px] font-mono tabular-nums flex flex-col gap-1.5 text-[#475569]">
          <div className="flex items-center justify-between font-sans text-[11px] font-semibold text-[#0F172A]">
            <span>Evaluación mecánica ({mechanicalReport.material})</span>
            <span className="text-[10.5px] font-normal text-[#B45309]">
              Incert.: {mechanicalReport.uncertaintyLevel}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1">
            <span>ε nom. / ef.</span>
            <span className="text-right text-[#0F172A] font-medium">
              {mechanicalReport.baseTabStrainNominalPct.toFixed(2)}% /{' '}
              {mechanicalReport.baseTabStrainEffectivePct.toFixed(2)}%
            </span>
            <span>Factor seg. (base)</span>
            <span
              className={`text-right font-semibold ${
                mechanicalReport.baseTabSafetyFactor >= 1.35
                  ? 'text-[#0F766E]'
                  : mechanicalReport.baseTabSafetyFactor >= 1.0
                    ? 'text-[#B45309]'
                    : 'text-[#BE123C]'
              }`}
            >
              {mechanicalReport.baseTabSafetyFactor.toFixed(2)}
            </span>
            <span>Kt / Ahusado</span>
            <span className="text-right text-[#0F172A] font-medium">
              {mechanicalReport.stressConcentrationKt.toFixed(2)} /{' '}
              {mechanicalReport.taperReductionFactor.toFixed(2)}
            </span>
            <span>Riesgo delaminación</span>
            <span
              className={`text-right uppercase font-semibold ${
                mechanicalReport.baseTabDelaminationRisk === 'alto'
                  ? 'text-[#BE123C]'
                  : mechanicalReport.baseTabDelaminationRisk === 'medio'
                    ? 'text-[#B45309]'
                    : 'text-[#0F766E]'
              }`}
            >
              {mechanicalReport.baseTabDelaminationRisk}
            </span>
            <span>Ret. acrílico ({mechanicalReport.acrylicRetainerOrientation})</span>
            <span className="text-right text-[#0F172A] font-medium">
              FS {mechanicalReport.acrylicRetainerSafetyFactor.toFixed(2)}
            </span>
          </div>
        </div>
      )}

      {/* Residual Wall Thickness Probe */}
      {thicknessMeasurements.length > 0 && (
        <div className="p-3 rounded-[9px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.09)] flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold text-[#0F172A]">
            Espesores residuales (post-sustracción)
          </span>
          {thicknessMeasurements.map((m) => (
            <div
              key={m.id}
              className="flex items-center justify-between text-[11px] font-mono tabular-nums gap-2"
            >
              <span className="text-[#475569] font-sans truncate">{m.label}</span>
              <span
                className={
                  m.passed ? 'text-[#0F766E] font-medium shrink-0' : 'text-[#BE123C] font-semibold shrink-0'
                }
              >
                {m.measuredMm.toFixed(2)} / {m.requiredMinMm.toFixed(2)} mm
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Virtual Assembly Checks */}
      {virtualAssembly && (
        <div className="p-3 rounded-[9px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.09)] flex flex-col gap-2">
          <div className="flex items-center justify-between text-[11px] font-semibold text-[#0F172A]">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0B5CAD]" />
              Ensamblaje virtual
            </span>
            <span
              className={`font-mono text-[10.5px] font-semibold ${
                virtualAssembly.compatible ? 'text-[#0F766E]' : 'text-[#B45309]'
              }`}
            >
              {virtualAssembly.compatible ? 'Compatible' : 'Observaciones'}
            </span>
          </div>

          <div className="flex flex-col gap-1.5 max-h-44 overflow-y-auto pr-1">
            {virtualAssembly.checks.map((chk) => (
              <div
                key={chk.id}
                className="flex items-start gap-2 text-[11px] leading-snug text-[#475569]"
              >
                <span
                  className={`mt-1.5 w-1.5 h-1.5 rounded-full shrink-0 ${
                    chk.category === 'physical'
                      ? 'bg-[#0B5CAD]'
                      : chk.passed
                        ? 'bg-[#0F766E]'
                        : chk.severity === 'red'
                          ? 'bg-[#BE123C]'
                          : 'bg-[#B45309]'
                  }`}
                />
                <div>
                  <span className="font-medium text-[#0F172A]">{chk.label}: </span>
                  <span>{chk.detail}</span>
                </div>
              </div>
            ))}
          </div>

          {virtualAssembly.physicalProtocol.length > 0 && (
            <div className="pt-2 border-t border-[rgba(15,23,42,0.08)]">
              <button
                type="button"
                onClick={() => setShowProtocol((v) => !v)}
                className="w-full flex items-center justify-between text-[11px] text-[#0B5CAD] hover:underline cursor-pointer"
              >
                <span className="flex items-center gap-1.5 font-medium">
                  <FlaskConical className="w-3.5 h-3.5" />
                  Protocolo físico pendiente (7 pasos)
                </span>
                {showProtocol ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
              {showProtocol && (
                <div className="mt-2 flex flex-col gap-1 text-[10.5px] text-[#475569] leading-snug">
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
        <div className="p-2.5 rounded-[8px] bg-[#F8FAFC] border border-[rgba(15,23,42,0.08)] text-[10.5px] text-[#475569]">
          <span className="font-semibold text-[#0F172A]">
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

      <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto pr-1">
        {issues.map((issue) => {
          const badgeStyle =
            issue.severity === 'red'
              ? 'border-[#BE123C]/25 bg-[#FFF1F2] text-[#881337]'
              : issue.severity === 'yellow'
                ? 'border-[#B45309]/25 bg-[#FFFBEB] text-[#78350F]'
                : 'border-[#0F766E]/20 bg-[#F0FDFA] text-[#115E59]';

          const dotColor =
            issue.severity === 'red'
              ? 'bg-[#BE123C]'
              : issue.severity === 'yellow'
                ? 'bg-[#B45309]'
                : 'bg-[#0F766E]';

          return (
            <div key={issue.id} className={`p-2.5 rounded-[8px] border text-[11.5px] ${badgeStyle}`}>
              <div className="flex items-center justify-between gap-2 mb-0.5">
                <div className="flex items-center gap-2 font-medium">
                  <span className={`w-2 h-2 rounded-full shrink-0 ${dotColor}`} />
                  <span>{issue.title}</span>
                </div>
                <span className="text-[10px] font-mono text-[#64748B] shrink-0">
                  {issue.component}
                </span>
              </div>
              <p className="text-[11px] opacity-90 leading-relaxed pl-4">{issue.detail}</p>
              {issue.recommendation && (
                <p className="text-[10.5px] font-medium pl-4 mt-0.5 opacity-90">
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
