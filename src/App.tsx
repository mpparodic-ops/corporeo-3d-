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
import { CalibrationModal } from './components/CalibrationModal';
import { HeaderBar } from './components/HeaderBar';
import { LeftPanel } from './components/LeftPanel';
import { PresentationPanel } from './components/PresentationPanel';
import { RightPanel } from './components/RightPanel';
import { Viewport3D } from './components/Viewport3D';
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
import type { WorkspaceMode } from './types/studio';
import type { WorkerGenerateRequest, WorkerGenerateResponse } from './workers/geometry.worker';

export const App: React.FC = () => {
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('cad');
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

  // Restore saved project from localStorage on initial load
  useEffect(() => {
    const saved = loadProjectFromLocalStorage();
    if (saved) {
      setParams({ ...DEFAULT_PARAMS, ...saved.params });
      setVisibility({ ...DEFAULT_VISIBILITY, ...saved.visibility });
      setSourceFileName(saved.fileName);
      setSourceDxfText(saved.dxfText);
      setSelectedLetterId(saved.selectedLetterId);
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
      className="w-screen h-screen flex flex-col bg-[#121417] text-[#e2e8f0] overflow-hidden"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const f = e.dataTransfer.files?.[0];
        if (f && f.name.toLowerCase().endsWith('.dxf')) {
          void handleImportDxfFile(f);
        }
      }}
    >
      <HeaderBar
        workspaceMode={workspaceMode}
        onWorkspaceModeChange={setWorkspaceMode}
        isGenerating={isGenerating}
        generationTimeMs={generated?.generationTimeMs ?? null}
        hasProject={Boolean(sourceDxfText)}
        onLoadSample={handleLoadSample}
        onSaveProjectFile={handleSaveProjectFile}
        onLoadProjectFile={handleLoadProjectFile}
        onResetAll={handleResetAll}
      />

      {errorBanner && (
        <div className="bg-rose-950/75 border-b border-rose-700/70 px-4 py-1.5 text-[11px] text-rose-200 flex items-center justify-between shrink-0">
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

      {workspaceMode === 'studio' ? (
        <PresentationPanel generated={generated} params={params} />
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden">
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

          <Viewport3D
            dxfResult={dxfResult}
            generated={generated}
            params={params}
            visibility={visibility}
            selectedComponent={selectedComponent}
            isGenerating={isGenerating}
            onSelectComponent={setSelectedComponent}
            onOpenValidationTab={() => setActiveTab('exportacion')}
          />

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
      )}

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
