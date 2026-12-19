import React, { useCallback, useEffect, useRef, useState } from 'react';
import JSZip from 'jszip';
import { processDxfFile } from './cad/contourBuilder';
import { exportPolygonsToDxf } from './cad/dxfExporter';
import { generateLetterAssembly } from './cad/pipeline';
import { exportBinaryStl } from './cad/stlExporter';
import {
  buildHardwareReportText,
  exportArranged3mfForSlicer,
  exportFullProjectPackageZip,
  exportLetterPackageZip,
  getExportFileNames,
  sanitizeFilePrefix,
} from './cad/threeMfExporter';
import { AboutModal } from './components/AboutModal';
import { BentoDashboard } from './components/BentoDashboard';
import { CalibrationModal } from './components/CalibrationModal';
import { FooterBar } from './components/FooterBar';
import { HeaderBar } from './components/HeaderBar';
import { LeftPanel } from './components/LeftPanel';
import { PresentationPanel } from './components/PresentationPanel';
import { RightPanel } from './components/RightPanel';
import { Viewport3D } from './components/Viewport3D';
import type { WorkflowSuggestion } from './cad/workflowAdvisor';
import { SAMPLE_DXFS } from './samples/sampleDxfs';
import {
  clearProjectFromLocalStorage,
  downloadBlob,
  loadCombinedProfiles,
  loadProjectFromLocalStorage,
  saveProjectToLocalStorage,
} from './storage/projectStorage';
import type {
  AssemblySystem,
  CombinedManufacturingProfile,
  ComponentId,
  ComponentVisibility,
  CorporeoParams,
  DxfParseResult,
  DxfUnitCode,
  GeneratedLetterResult,
  RightTabId,
  SavedProject,
} from './types/corporeo';
import { DEFAULT_PARAMS, DEFAULT_VISIBILITY, UNIT_TO_MM } from './types/defaults';
import {
  DEFAULT_UI_PREFERENCES,
  loadUiPreferences,
  saveUiPreferences,
  type UiPreferences,
} from './types/preferences';
import type { WorkspaceMode } from './types/studio';
import type { WorkerGenerateRequest, WorkerGenerateResponse } from './workers/geometry.worker';

export const App: React.FC = () => {
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('bento');
  const [mobileCadPane, setMobileCadPane] = useState<'left' | 'viewport' | 'right'>('viewport');
  const [aboutOpen, setAboutOpen] = useState(false);
  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(() => loadUiPreferences());
  const [undoParams, setUndoParams] = useState<CorporeoParams | null>(null);
  const [lastAppliedLabel, setLastAppliedLabel] = useState<string | null>(null);
  const [params, setParams] = useState<CorporeoParams>(DEFAULT_PARAMS);
  const [visibility, setVisibility] = useState<ComponentVisibility>(DEFAULT_VISIBILITY);
  const [activeTab, setActiveTab] = useState<RightTabId>('geometria');
  const [selectedComponent, setSelectedComponent] = useState<ComponentId | null>(null);

  const [sourceFileName, setSourceFileName] = useState<string | null>(null);
  const [sourceDxfText, setSourceDxfText] = useState<string | null>(null);
  const [dxfResult, setDxfResult] = useState<DxfParseResult | null>(null);
  const [selectedLetterId, setSelectedLetterId] = useState<string | null>(null);

  const [generated, setGenerated] = useState<GeneratedLetterResult | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isExportingAll, setIsExportingAll] = useState(false);
  const [combinedProfiles, setCombinedProfiles] = useState<CombinedManufacturingProfile[]>(() =>
    loadCombinedProfiles()
  );
  const [calibrationOpen, setCalibrationOpen] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const workerRef = useRef<Worker | null>(null);
  const latestReqIdRef = useRef(0);

  // Initialize Web Worker
  useEffect(() => {
    const worker = new Worker(new URL('./workers/geometry.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = (event: MessageEvent<WorkerGenerateResponse>) => {
      const { requestId, result, error } = event.data;
      if (requestId !== latestReqIdRef.current) return; // Discard stale responses
      setIsGenerating(false);
      if (error) {
        setErrorBanner(`Error en motor geométrico: ${error}`);
      } else if (result) {
        setErrorBanner(null);
        setGenerated(result);
      }
    };
    worker.onerror = (err) => {
      setIsGenerating(false);
      setErrorBanner(`Error inesperado en Worker CAD: ${err.message}`);
    };
    workerRef.current = worker;

    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  // Sync accessibility attributes on root <html> and persist UI preferences
  useEffect(() => {
    const root = document.documentElement;
    if (uiPrefs.highContrast) root.setAttribute('data-contrast', 'high');
    else root.removeAttribute('data-contrast');
    if (uiPrefs.reducedMotion) root.setAttribute('data-motion', 'reduced');
    else root.removeAttribute('data-motion');
    saveUiPreferences(uiPrefs);
  }, [uiPrefs]);

  // Restore saved project from localStorage on initial load
  useEffect(() => {
    const saved = loadProjectFromLocalStorage();
    if (saved) {
      setParams({ ...DEFAULT_PARAMS, ...saved.params });
      setVisibility({ ...DEFAULT_VISIBILITY, ...saved.visibility });
      setSourceFileName(saved.fileName);
      setSourceDxfText(saved.dxfText);
      setSelectedLetterId(saved.selectedLetterId);
      setWorkspaceMode('cad');
    }
  }, []);

  // Re-parse DXF whenever source text or DXF-level parameters change
  useEffect(() => {
    if (!sourceDxfText || !sourceFileName) {
      setDxfResult(null);
      setGenerated(null);
      return;
    }

    try {
      const parsed = processDxfFile(sourceFileName, sourceDxfText, {
        unitScaleToMmOverride: params.unitScaleToMm,
        scaleMode: params.scaleMode,
        targetHeightMm: params.targetHeightMm,
        snapToleranceMm: params.snapToleranceMm,
        autoCloseGapMm: params.autoCloseGapMm,
        curveResolution: params.curveResolution,
      });

      setDxfResult(parsed);

      if (parsed.errors.length > 0 && parsed.letters.length === 0) {
        setErrorBanner(parsed.errors.join(' '));
        setGenerated(null);
      } else {
        setErrorBanner(null);
      }

      if (parsed.letters.length > 0) {
        setSelectedLetterId((prev) =>
          prev && parsed.letters.some((l) => l.id === prev) ? prev : parsed.letters[0].id
        );
      } else {
        setSelectedLetterId(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(`Error al leer archivo DXF: ${msg}`);
      setDxfResult(null);
      setGenerated(null);
    }
  }, [
    sourceDxfText,
    sourceFileName,
    params.unitScaleToMm,
    params.scaleMode,
    params.targetHeightMm,
    params.snapToleranceMm,
    params.autoCloseGapMm,
    params.curveResolution,
  ]);

  // Persist lightweight project metadata + DXF text in localStorage
  useEffect(() => {
    if (!sourceDxfText || !sourceFileName) return;
    const project: SavedProject = {
      version: 1,
      name: sourceFileName.replace(/\.dxf$/i, ''),
      updatedAt: new Date().toISOString(),
      fileName: sourceFileName,
      dxfText: sourceDxfText,
      selectedLetterId,
      params,
      visibility,
    };
    saveProjectToLocalStorage(project);
  }, [sourceDxfText, sourceFileName, selectedLetterId, params, visibility]);

  // Dispatch 3D generation to Web Worker (debounced 70 ms for responsive sliders)
  useEffect(() => {
    if (!dxfResult || !selectedLetterId || !workerRef.current) {
      return;
    }
    const letter = dxfResult.letters.find((l) => l.id === selectedLetterId);
    if (!letter) return;

    setIsGenerating(true);
    const reqId = ++latestReqIdRef.current;

    const timer = window.setTimeout(() => {
      const payload: WorkerGenerateRequest = {
        requestId: reqId,
        letter,
        params,
        hasOpenContoursInDxf: dxfResult.openChains.length > 0,
      };
      workerRef.current?.postMessage(payload);
    }, 70);

    return () => window.clearTimeout(timer);
  }, [dxfResult, selectedLetterId, params]);

  const loadDxfContent = useCallback((fileName: string, text: string) => {
    try {
      // Quick pre-parse to read detected unit before setting state
      const initial = processDxfFile(fileName, text, {
        scaleMode: params.scaleMode,
        targetHeightMm: params.targetHeightMm,
        snapToleranceMm: params.snapToleranceMm,
        autoCloseGapMm: 0,
        curveResolution: params.curveResolution,
      });

      setParams((prev) => ({
        ...prev,
        unitOverride: initial.detectedUnit === 'unknown' ? 'mm' : initial.detectedUnit,
        unitScaleToMm: initial.recommendedScaleToMm,
        autoCloseGapMm: 0,
      }));
      setSourceFileName(fileName);
      setSourceDxfText(text);
      setSelectedLetterId(initial.letters[0]?.id ?? null);
      setErrorBanner(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(`Archivo DXF incompatible: ${msg}`);
    }
  }, [params.scaleMode, params.targetHeightMm, params.snapToleranceMm, params.curveResolution]);

  const handleImportDxfFile = useCallback(
    async (file: File) => {
      const text = await file.text();
      loadDxfContent(file.name, text);
    },
    [loadDxfContent]
  );

  const handleLoadSample = useCallback(
    (sampleId: string) => {
      const sample = SAMPLE_DXFS.find((s) => s.id === sampleId);
      if (sample) {
        loadDxfContent(sample.fileName, sample.dxfText);
      }
    },
    [loadDxfContent]
  );

  const handleUnitChange = useCallback((unit: DxfUnitCode) => {
    setParams((prev) => ({
      ...prev,
      unitOverride: unit,
      unitScaleToMm: UNIT_TO_MM[unit],
    }));
  }, []);

  const handleUpdateParams = useCallback((patch: Partial<CorporeoParams>) => {
    setParams((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUpdateUiPreferences = useCallback((patch: Partial<UiPreferences>) => {
    setUiPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleApplySuggestion = useCallback(
    (suggestion: WorkflowSuggestion) => {
      if (suggestion.sampleId) {
        handleLoadSample(suggestion.sampleId);
      }
      if (suggestion.patch) {
        setUndoParams(params);
        setLastAppliedLabel(suggestion.title);
        setParams((prev) => ({ ...prev, ...suggestion.patch }));
      }
      if (suggestion.targetMode) {
        setWorkspaceMode(suggestion.targetMode);
      }
    },
    [handleLoadSample, params]
  );

  const handleUndoSuggestion = useCallback(() => {
    if (!undoParams) return;
    setParams(undoParams);
    setUndoParams(null);
    setLastAppliedLabel(null);
  }, [undoParams]);

  const handleLocalDataCleared = useCallback(() => {
    setUiPrefs(DEFAULT_UI_PREFERENCES);
    setUndoParams(null);
    setLastAppliedLabel(null);
    setSourceFileName(null);
    setSourceDxfText(null);
    setDxfResult(null);
    setSelectedLetterId(null);
    setGenerated(null);
    setSelectedComponent(null);
    setCombinedProfiles(loadCombinedProfiles());
    setWorkspaceMode('bento');
  }, []);

  const handleSelectAssemblySystem = useCallback((sys: AssemblySystem) => {
    setParams((prev) => {
      if (sys === 'mixed-screws') {
        return {
          ...prev,
          assemblySystem: sys,
          acrylicRetentionMode: 'none-step-only',
        };
      }
      // For Snap-Fit or Hybrid, recommend flat XY retaining-frame when coming from step-only
      const nextAcr =
        prev.acrylicRetentionMode === 'none-step-only'
          ? 'retaining-frame'
          : prev.acrylicRetentionMode;
      return {
        ...prev,
        assemblySystem: sys,
        acrylicRetentionMode: nextAcr,
        guideEnabled: true,
      };
    });
  }, []);

  const handleToggleVisibility = useCallback((comp: ComponentId) => {
    setVisibility((prev) => ({ ...prev, [comp]: !prev[comp] }));
  }, []);

  const handleDeleteProject = useCallback(() => {
    clearProjectFromLocalStorage();
    setSourceFileName(null);
    setSourceDxfText(null);
    setDxfResult(null);
    setSelectedLetterId(null);
    setGenerated(null);
    setSelectedComponent(null);
    setErrorBanner(null);
  }, []);

  const handleResetAll = useCallback(() => {
    handleDeleteProject();
    setParams(DEFAULT_PARAMS);
    setVisibility(DEFAULT_VISIBILITY);
    setActiveTab('geometria');
  }, [handleDeleteProject]);

  const handleSaveProjectFile = useCallback(() => {
    if (!sourceDxfText || !sourceFileName) return;
    const project: SavedProject = {
      version: 1,
      name: sourceFileName.replace(/\.dxf$/i, ''),
      updatedAt: new Date().toISOString(),
      fileName: sourceFileName,
      dxfText: sourceDxfText,
      selectedLetterId,
      params,
      visibility,
    };
    const prefix = sanitizeFilePrefix(project.name);
    downloadBlob(JSON.stringify(project, null, 2), `${prefix}.corporeo.json`, 'application/json');
  }, [sourceDxfText, sourceFileName, selectedLetterId, params, visibility]);

  const handleLoadProjectFile = useCallback(async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as SavedProject;
      if (parsed.version !== 1 || typeof parsed.dxfText !== 'string' || !parsed.params) {
        throw new Error('Formato de proyecto .corporeo.json inválido.');
      }
      setParams({ ...DEFAULT_PARAMS, ...parsed.params });
      setVisibility({ ...DEFAULT_VISIBILITY, ...(parsed.visibility ?? {}) });
      setSourceFileName(parsed.fileName);
      setSourceDxfText(parsed.dxfText);
      setSelectedLetterId(parsed.selectedLetterId);
      setErrorBanner(null);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setErrorBanner(`No se pudo cargar el proyecto: ${msg}`);
    }
  }, []);

  // Exports
  const activePrefix = generated
    ? sanitizeFilePrefix(generated.letterName || generated.letterId)
    : 'PIEZA';
  const activeExportNames = getExportFileNames(
    activePrefix,
    params.assemblySystem,
    generated?.retainerPartName
  );

  const handleExportBodyStl = () => {
    if (!generated?.canExportStl) return;
    const mesh = params.orientBaseFlatForExport
      ? (generated.bodyExportMesh ?? generated.bodyMesh)
      : generated.bodyMesh;
    if (!mesh) return;
    const stl = exportBinaryStl(mesh, activeExportNames.bodyObjName);
    downloadBlob(stl, activeExportNames.bodyStl);
  };

  const handleExportBaseStl = () => {
    if (!generated?.canExportStl) return;
    const mesh = generated.baseExportMesh ?? generated.baseMesh;
    if (!mesh) return;
    const stl = exportBinaryStl(mesh, activeExportNames.baseObjName);
    downloadBlob(stl, activeExportNames.baseStl);
  };

  const handleExportRetainerStl = () => {
    if (!generated?.canExportStl || !generated.retainerPartName) return;
    const mesh = generated.retainerExportMesh ?? generated.retainerMesh;
    if (!mesh) return;
    const stl = exportBinaryStl(mesh, activeExportNames.retainerObjName);
    downloadBlob(stl, activeExportNames.retainerStl);
  };

  const handleExportAcrylicDxf = () => {
    if (!generated || generated.acrylicPolygons.length === 0) return;
    const dxf = exportPolygonsToDxf(generated.acrylicPolygons);
    downloadBlob(dxf, activeExportNames.acrylicDxf, 'application/dxf');
  };

  const handleExport3mf = async () => {
    if (!generated?.canExportStl || !generated.bodyMesh || !generated.baseMesh) return;
    const { bytes, fileName } = await exportArranged3mfForSlicer(generated, params);
    downloadBlob(bytes, fileName, 'model/3mf');
  };

  const handleOpenInSlicer = async (
    slicer: 'Bambu Studio' | 'OrcaSlicer'
  ): Promise<string | null> => {
    if (!generated?.canExportStl || !generated.bodyMesh || !generated.baseMesh) return null;
    try {
      const { bytes, fileName } = await exportArranged3mfForSlicer(generated, params);
      downloadBlob(bytes, fileName, 'model/3mf');
      return fileName;
    } catch (err) {
      setErrorBanner(
        `No se pudo generar el 3MF para ${slicer}: ${err instanceof Error ? err.message : String(err)}`
      );
      return null;
    }
  };

  const handleExportFullProjectZip = async () => {
    if (!generated?.canExportStl) return;
    try {
      const { bytes, zipFileName } = await exportFullProjectPackageZip(generated, { params });
      downloadBlob(bytes, zipFileName, 'application/zip');
    } catch (err) {
      setErrorBanner(
        `Error al exportar proyecto completo: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  };

  const handleExportHardwareTxt = () => {
    if (!generated) return;
    const txt = buildHardwareReportText(
      generated,
      params.screwStandard,
      params.screwDiameterMm,
      params.insertDiameterMm,
      params.insertDepthMm,
      params.useHeatSetInserts,
      params.ledVoltageV,
      params.ledPowerW,
      params
    );
    downloadBlob(txt, activeExportNames.docTxt, 'text/plain;charset=utf-8');
  };

  const handleExportLetterZip = async () => {
    if (!generated?.canExportStl) return;
    const zipBytes = await exportLetterPackageZip(generated, {
      screwStandard: params.screwStandard,
      screwDiameterMm: params.screwDiameterMm,
      insertDiameterMm: params.insertDiameterMm,
      insertDepthMm: params.insertDepthMm,
      useHeatSetInserts: params.useHeatSetInserts,
      ledVoltageV: params.ledVoltageV,
      ledPowerW: params.ledPowerW,
      params,
    });
    downloadBlob(zipBytes, activeExportNames.zip, 'application/zip');
  };

  const handleExportAllLettersZip = async () => {
    if (!dxfResult || dxfResult.letters.length === 0) return;
    setIsExportingAll(true);
    try {
      const masterZip = new JSZip();
      const failedLetters: string[] = [];

      for (const letter of dxfResult.letters) {
        const res = await generateLetterAssembly(letter, params, dxfResult.openChains.length > 0);
        const prefix = sanitizeFilePrefix(res.letterName || res.letterId);
        const names = getExportFileNames(prefix, res.assemblySystem, res.retainerPartName);
        if (!res.canExportStl || !res.bodyMesh || !res.baseMesh) {
          failedLetters.push(res.letterName);
          continue;
        }
        const folder = masterZip.folder(prefix)!;
        const bodyMesh = params.orientBaseFlatForExport
          ? (res.bodyExportMesh ?? res.bodyMesh)
          : res.bodyMesh;
        const baseMesh = res.baseExportMesh ?? res.baseMesh;

        folder.file(names.bodyStl, exportBinaryStl(bodyMesh, names.bodyObjName));
        folder.file(names.baseStl, exportBinaryStl(baseMesh, names.baseObjName));
        const retMesh = res.retainerExportMesh ?? res.retainerMesh;
        if (retMesh && retMesh.isManifold && retMesh.triangleCount > 0 && res.retainerPartName) {
          folder.file(names.retainerStl, exportBinaryStl(retMesh, names.retainerObjName));
        }
        if (res.acrylicPolygons.length > 0) {
          folder.file(names.acrylicDxf, exportPolygonsToDxf(res.acrylicPolygons));
        }
        folder.file(
          names.docTxt,
          buildHardwareReportText(
            res,
            params.screwStandard,
            params.screwDiameterMm,
            params.insertDiameterMm,
            params.insertDepthMm,
            params.useHeatSetInserts,
            params.ledVoltageV,
            params.ledPowerW,
            params
          )
        );
      }

      if (failedLetters.length > 0) {
        setErrorBanner(
          `Algunas letras no pudieron exportarse por errores críticos de validación: ${failedLetters.join(', ')}`
        );
      }

      const zipBytes = await masterZip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
      const baseName = sanitizeFilePrefix(sourceFileName?.replace(/\.dxf$/i, '') ?? 'CORPOREO');
      const suffix =
        params.assemblySystem === 'snap-fit'
          ? '_SNAPFIT'
          : params.assemblySystem === 'hybrid'
            ? '_HIBRIDO'
            : '';
      downloadBlob(zipBytes, `${baseName}_TODAS_LAS_LETRAS${suffix}.zip`, 'application/zip');
    } finally {
      setIsExportingAll(false);
    }
  };

  return (
    <div
      className="w-screen h-screen flex flex-col mp-shell-bg text-[#F8FAFC] overflow-hidden"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files?.[0];
        if (f && f.name.toLowerCase().endsWith('.dxf')) {
          void handleImportDxfFile(f);
          setWorkspaceMode('cad');
        }
      }}
    >
      <a href="#main-content" className="mp-skip-link">
        Saltar al contenido principal
      </a>

      <HeaderBar
        workspaceMode={workspaceMode}
        onWorkspaceModeChange={setWorkspaceMode}
        isGenerating={isGenerating}
        generationTimeMs={generated?.generationTimeMs ?? null}
        hasProject={Boolean(sourceDxfText)}
        onLoadSample={(sid) => {
          handleLoadSample(sid);
          if (workspaceMode === 'bento') setWorkspaceMode('cad');
        }}
        onSaveProjectFile={handleSaveProjectFile}
        onLoadProjectFile={(f) => {
          void handleLoadProjectFile(f);
          setWorkspaceMode('cad');
        }}
        onResetAll={handleResetAll}
        onOpenAbout={() => setAboutOpen(true)}
      />

      {errorBanner && (
        <div
          role="alert"
          className="bg-rose-950/75 border-b border-rose-700/70 px-4 py-1.5 text-[11px] text-rose-200 flex items-center justify-between shrink-0"
        >
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-rose-300 hover:text-white underline ml-4 cursor-pointer"
          >
            Ocultar
          </button>
        </div>
      )}

      {workspaceMode === 'bento' ? (
        <BentoDashboard
          dxfResult={dxfResult}
          generated={generated}
          params={params}
          isGenerating={isGenerating}
          showContextualHints={uiPrefs.showContextualHints}
          canUndoSuggestion={Boolean(undoParams)}
          lastAppliedLabel={lastAppliedLabel}
          onImportDxfFile={handleImportDxfFile}
          onLoadSample={handleLoadSample}
          onSelectAssemblySystem={handleSelectAssemblySystem}
          onSwitchMode={setWorkspaceMode}
          onOpenCalibration={() => setCalibrationOpen(true)}
          onApplySuggestion={handleApplySuggestion}
          onUndoSuggestion={handleUndoSuggestion}
        />
      ) : workspaceMode === 'studio' ? (
        <main id="main-content" className="flex-1 flex min-h-0 overflow-hidden">
          <PresentationPanel generated={generated} params={params} />
        </main>
      ) : (
        <div id="main-content" className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Progressive mobile/compact pane switcher (< lg) */}
          <div
            className="lg:hidden grid grid-cols-3 bg-[#0D1326] border-b border-[rgba(148,163,184,0.18)] p-1 gap-1 shrink-0"
            role="tablist"
            aria-label="Paneles de trabajo en pantalla compacta"
          >
            {(
              [
                { id: 'left', label: 'Archivos y capas' },
                { id: 'viewport', label: 'Lienzo 3D' },
                { id: 'right', label: 'Parámetros' },
              ] as const
            ).map((pane) => (
              <button
                key={pane.id}
                type="button"
                role="tab"
                aria-selected={mobileCadPane === pane.id}
                onClick={() => setMobileCadPane(pane.id)}
                className={`h-8 rounded-[8px] text-[11px] font-semibold cursor-pointer ${
                  mobileCadPane === pane.id
                    ? 'mp-gradient-active'
                    : 'text-[#94A3B8] hover:text-white'
                }`}
              >
                {pane.label}
              </button>
            ))}
          </div>

          <div className="flex-1 flex min-h-0 overflow-hidden">
            <div className={`${mobileCadPane === 'left' ? 'flex w-full' : 'hidden'} lg:flex lg:w-auto min-h-0`}>
              <LeftPanel
                dxfResult={dxfResult}
                params={params}
                selectedLetterId={selectedLetterId}
                selectedComponent={selectedComponent}
                visibility={visibility}
                generated={generated}
                onImportDxfFile={handleImportDxfFile}
                onUnitChange={handleUnitChange}
                onRepairSmallGaps={(maxGapMm) => handleUpdateParams({ autoCloseGapMm: maxGapMm })}
                onSelectLetter={setSelectedLetterId}
                onSelectComponent={setSelectedComponent}
                onToggleVisibility={handleToggleVisibility}
                onDeleteProject={handleDeleteProject}
              />
            </div>

            <div className={`${mobileCadPane === 'viewport' ? 'flex' : 'hidden'} lg:flex flex-1 min-w-0 min-h-0`}>
              <Viewport3D
                dxfResult={dxfResult}
                generated={generated}
                params={params}
                visibility={visibility}
                selectedComponent={selectedComponent}
                isGenerating={isGenerating}
                onSelectComponent={setSelectedComponent}
                onOpenValidationTab={() => {
                  setActiveTab('exportacion');
                  setMobileCadPane('right');
                }}
              />
            </div>

            <div className={`${mobileCadPane === 'right' ? 'flex w-full' : 'hidden'} lg:flex lg:w-auto min-h-0`}>
              <RightPanel
                activeTab={activeTab}
                params={params}
                dxfResult={dxfResult}
                generated={generated}
                combinedProfiles={combinedProfiles}
                isExportingAll={isExportingAll}
                onTabChange={setActiveTab}
                onUpdateParams={handleUpdateParams}
                onProfilesChange={setCombinedProfiles}
                onSelectAssemblySystem={handleSelectAssemblySystem}
                onOpenCalibration={() => setCalibrationOpen(true)}
                onExportBodyStl={handleExportBodyStl}
                onExportBaseStl={handleExportBaseStl}
                onExportRetainerStl={handleExportRetainerStl}
                onExportAcrylicDxf={handleExportAcrylicDxf}
                onExport3mf={handleExport3mf}
                onExportHardwareTxt={handleExportHardwareTxt}
                onExportLetterZip={handleExportLetterZip}
                onExportFullProjectZip={handleExportFullProjectZip}
                onExportAllLettersZip={handleExportAllLettersZip}
                onOpenInSlicer={handleOpenInSlicer}
              />
            </div>
          </div>
        </div>
      )}

      <FooterBar
        onOpenAbout={() => setAboutOpen(true)}
        highContrast={uiPrefs.highContrast}
        reducedMotion={uiPrefs.reducedMotion}
      />

      <AboutModal
        open={aboutOpen}
        preferences={uiPrefs}
        onUpdatePreferences={handleUpdateUiPreferences}
        onClose={() => setAboutOpen(false)}
        onLocalDataCleared={handleLocalDataCleared}
      />

      <CalibrationModal
        open={calibrationOpen}
        params={params}
        onClose={() => setCalibrationOpen(false)}
        onApplyClearance={handleUpdateParams}
        onProfilesChange={setCombinedProfiles}
      />
    </div>
  );
};

export default App;
