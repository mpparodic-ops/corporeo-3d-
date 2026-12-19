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
import { CommandPalette } from './components/CommandPalette';
import { CommercialScenePanel } from './components/CommercialScenePanel';
import { FooterBar } from './components/FooterBar';
import { HeaderBar } from './components/HeaderBar';
import { LeftPanel } from './components/LeftPanel';
import { ManufacturingWorkspace } from './components/ManufacturingWorkspace';
import { PresentationPanel } from './components/PresentationPanel';
import { RightPanel } from './components/RightPanel';
import { Viewport3D } from './components/Viewport3D';
import { CreditBlockedModal, LicenseModal } from './components/license/LicenseModal';
import { useLicense } from './license/LicenseContext';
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

const COMPONENT_TO_TAB: Partial<Record<ComponentId, RightTabId>> = {
  cuerpo: 'paredes',
  base: 'base',
  pestanas: 'base',
  alojamientos: 'base',
  guiado: 'base',
  liberacion: 'base',
  tornillos: 'base',
  acrilico: 'acrilico',
  retenedor: 'acrilico',
  retenedores: 'acrilico',
  leds: 'led',
  sellado: 'proteccion',
};

export const App: React.FC = () => {
  const { executeLicensed } = useLicense();
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('bento');
  const [mobileCadPane, setMobileCadPane] = useState<'left' | 'viewport' | 'right'>('viewport');
  const [aboutOpen, setAboutOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(() => loadUiPreferences());
  const [undoParams, setUndoParams] = useState<CorporeoParams | null>(null);
  const [lastAppliedLabel, setLastAppliedLabel] = useState<string | null>(null);
  const [params, setParams] = useState<CorporeoParams>(DEFAULT_PARAMS);
  const [paramsHistory, setParamsHistory] = useState<CorporeoParams[]>([]);
  const [, setParamsFuture] = useState<CorporeoParams[]>([]);
  const [visibility, setVisibility] = useState<ComponentVisibility>(DEFAULT_VISIBILITY);
  const [activeTab, setActiveTab] = useState<RightTabId>('geometria');
  const [selectedComponent, setSelectedComponent] = useState<ComponentId | null>(null);

  const [sourceFileName, setSourceFileName] = useState<string | null>(null);
  const [sourceDxfText, setSourceDxfText] = useState<string | null>(null);
  const [dxfResult, setDxfResult] = useState<DxfParseResult | null>(null);
  const [selectedLetterId, setSelectedLetterId] = useState<string | null>(null);

  const [generated, setGenerated] = useState<GeneratedLetterResult | null>(null);
  const [allGeneratedLetters, setAllGeneratedLetters] = useState<GeneratedLetterResult[]>([]);
  const [isGeneratingAllLetters, setIsGeneratingAllLetters] = useState(false);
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

  // Sync theme and accessibility attributes on root <html> and persist UI preferences
  useEffect(() => {
    const root = document.documentElement;
    if (uiPrefs.theme === 'dark') root.setAttribute('data-theme', 'dark');
    else root.removeAttribute('data-theme');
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

  // Generate ALL real letters of the active DXF when entering Escenario Comercial
  const generateAllLettersForCommercial = useCallback(async () => {
    if (!dxfResult || dxfResult.letters.length === 0) {
      setAllGeneratedLetters([]);
      return;
    }
    setIsGeneratingAllLetters(true);
    try {
      const hasOpen = dxfResult.openChains.length > 0;
      const results: GeneratedLetterResult[] = [];
      for (const letter of dxfResult.letters) {
        const res = await generateLetterAssembly(letter, params, hasOpen);
        results.push(res);
      }
      setAllGeneratedLetters(results);
    } catch (err) {
      setErrorBanner(
        `No se pudieron generar todas las letras para el escenario: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      setIsGeneratingAllLetters(false);
    }
  }, [dxfResult, params]);

  useEffect(() => {
    if (workspaceMode === 'commercial' && dxfResult && dxfResult.letters.length > 0) {
      void generateAllLettersForCommercial();
    }
  }, [workspaceMode, dxfResult, generateAllLettersForCommercial]);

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

  const commitParamsChange = useCallback(
    (updater: (prev: CorporeoParams) => CorporeoParams) => {
      setParams((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        setParamsHistory((h) => [...h.slice(-29), prev]);
        setParamsFuture([]);
        return next;
      });
    },
    []
  );

  const handleUpdateParams = useCallback(
    (patch: Partial<CorporeoParams>) => {
      commitParamsChange((prev) => ({ ...prev, ...patch }));
    },
    [commitParamsChange]
  );

  const handleUndoGlobal = useCallback(() => {
    setParamsHistory((h) => {
      if (h.length === 0) return h;
      const previous = h[h.length - 1];
      setParams((cur) => {
        setParamsFuture((f) => [cur, ...f.slice(0, 29)]);
        return previous;
      });
      return h.slice(0, -1);
    });
  }, []);

  const handleRedoGlobal = useCallback(() => {
    setParamsFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setParams((cur) => {
        setParamsHistory((h) => [...h.slice(-29), cur]);
        return next;
      });
      return f.slice(1);
    });
  }, []);

  const handleSelectComponent = useCallback((comp: ComponentId | null) => {
    setSelectedComponent(comp);
    if (comp) {
      const targetTab = COMPONENT_TO_TAB[comp];
      if (targetTab) setActiveTab(targetTab);
    }
  }, []);

  // Global keyboard shortcuts: Ctrl/Cmd+K (Command Palette), Ctrl/Cmd+Z & Shift+Z / Ctrl+Y (Undo/Redo)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const isMod = e.ctrlKey || e.metaKey;
      if (!isMod) return;
      const key = e.key.toLowerCase();
      if (key === 'k') {
        e.preventDefault();
        setCommandOpen((open) => !open);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        handleUndoGlobal();
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        handleRedoGlobal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndoGlobal, handleRedoGlobal]);

  const handleUpdateUiPreferences = useCallback((patch: Partial<UiPreferences>) => {
    setUiPrefs((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleToggleTheme = useCallback(() => {
    setUiPrefs((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }));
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
    void executeLicensed('export_stl', () => {
      const stl = exportBinaryStl(mesh, activeExportNames.bodyObjName);
      downloadBlob(stl, activeExportNames.bodyStl);
    });
  };

  const handleExportBaseStl = () => {
    if (!generated?.canExportStl) return;
    const mesh = generated.baseExportMesh ?? generated.baseMesh;
    if (!mesh) return;
    void executeLicensed('export_stl', () => {
      const stl = exportBinaryStl(mesh, activeExportNames.baseObjName);
      downloadBlob(stl, activeExportNames.baseStl);
    });
  };

  const handleExportRetainerStl = () => {
    if (!generated?.canExportStl || !generated.retainerPartName) return;
    const mesh = generated.retainerExportMesh ?? generated.retainerMesh;
    if (!mesh) return;
    void executeLicensed('export_stl', () => {
      const stl = exportBinaryStl(mesh, activeExportNames.retainerObjName);
      downloadBlob(stl, activeExportNames.retainerStl);
    });
  };

  const handleExportAcrylicDxf = () => {
    if (!generated || generated.acrylicPolygons.length === 0) return;
    void executeLicensed('export_dxf', () => {
      const dxf = exportPolygonsToDxf(generated.acrylicPolygons);
      downloadBlob(dxf, activeExportNames.acrylicDxf, 'application/dxf');
    });
  };

  const handleExport3mf = async () => {
    if (!generated?.canExportStl || !generated.bodyMesh || !generated.baseMesh) return;
    await executeLicensed('export_3mf_pack', async () => {
      const { bytes, fileName } = await exportArranged3mfForSlicer(generated, params);
      downloadBlob(bytes, fileName, 'model/3mf');
    });
  };

  const handleOpenInSlicer = async (
    slicer: 'Bambu Studio' | 'OrcaSlicer'
  ): Promise<string | null> => {
    if (!generated?.canExportStl || !generated.bodyMesh || !generated.baseMesh) return null;
    const res = await executeLicensed<string | false>('export_3mf_pack', async () => {
      try {
        const { bytes, fileName } = await exportArranged3mfForSlicer(generated, params);
        downloadBlob(bytes, fileName, 'model/3mf');
        return fileName;
      } catch (err) {
        setErrorBanner(
          `No se pudo generar el 3MF para ${slicer}: ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
    });
    return res.executed && res.consumed && typeof res.value === 'string' ? res.value : null;
  };

  const handleExportFullProjectZip = async () => {
    if (!generated?.canExportStl) return;
    await executeLicensed('export_3mf_pack', async () => {
      try {
        const { bytes, zipFileName } = await exportFullProjectPackageZip(generated, { params });
        downloadBlob(bytes, zipFileName, 'application/zip');
        return true;
      } catch (err) {
        setErrorBanner(
          `Error al exportar proyecto completo: ${err instanceof Error ? err.message : String(err)}`
        );
        return false;
      }
    });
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
    await executeLicensed('export_3mf_pack', async () => {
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
    });
  };

  const handleExportAllLettersZip = async () => {
    if (!dxfResult || dxfResult.letters.length === 0) return;
    await executeLicensed('export_3mf_pack', async () => {
      setIsExportingAll(true);
      try {
        const masterZip = new JSZip();
        const failedLetters: string[] = [];
        let exportedCount = 0;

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
          exportedCount++;
        }

        if (failedLetters.length > 0) {
          setErrorBanner(
            `Algunas letras no pudieron exportarse por errores críticos de validación: ${failedLetters.join(', ')}`
          );
        }

        if (exportedCount === 0) {
          return false;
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
        return true;
      } finally {
        setIsExportingAll(false);
      }
    });
  };

  return (
    <div
      className="w-screen h-screen flex flex-col bg-[#F4F5F7] text-[#0F172A] overflow-hidden"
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
        activeFileName={sourceFileName}
        canUndo={paramsHistory.length > 0}
        onUndo={handleUndoGlobal}
        onOpenCommandPalette={() => setCommandOpen(true)}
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
        theme={uiPrefs.theme}
        onToggleTheme={handleToggleTheme}
      />

      {errorBanner && (
        <div
          role="alert"
          className="bg-[#FFF1F2] border-b border-[#BE123C]/25 px-4 py-2 text-[12px] text-[#9F1239] flex items-center justify-between shrink-0"
        >
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-[#BE123C] font-medium hover:underline ml-4 cursor-pointer"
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
      ) : workspaceMode === 'assembly' ? (
        <main id="main-content" className="flex-1 flex min-h-0 overflow-hidden">
          <PresentationPanel mode="assembly" generated={generated} params={params} />
        </main>
      ) : workspaceMode === 'studio' ? (
        <main id="main-content" className="flex-1 flex min-h-0 overflow-hidden">
          <PresentationPanel mode="presentation" generated={generated} params={params} />
        </main>
      ) : workspaceMode === 'manufacturing' ? (
        <main id="main-content" className="flex-1 flex min-h-0 overflow-hidden">
          <ManufacturingWorkspace
            params={params}
            dxfResult={dxfResult}
            generated={generated}
            combinedProfiles={combinedProfiles}
            isExportingAll={isExportingAll}
            onUpdateParams={handleUpdateParams}
            onProfilesChange={setCombinedProfiles}
            onOpenCalibration={() => setCalibrationOpen(true)}
            onOpenDesign={() => setWorkspaceMode('cad')}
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
        </main>
      ) : workspaceMode === 'commercial' ? (
        <main id="main-content" className="flex-1 flex min-h-0 overflow-hidden">
          <CommercialScenePanel
            dxfResult={dxfResult}
            activeGenerated={generated}
            allGeneratedLetters={allGeneratedLetters}
            isGeneratingLetters={isGeneratingAllLetters}
            onRefreshLetters={() => void generateAllLettersForCommercial()}
            params={params}
            sourceFileName={sourceFileName}
          />
        </main>
      ) : (
        <div id="main-content" className="flex-1 flex flex-col min-h-0 overflow-hidden">
          {/* Progressive mobile/compact pane switcher (< lg) */}
          <div
            className="lg:hidden grid grid-cols-3 bg-white border-b border-[rgba(15,23,42,0.09)] p-1.5 gap-1 shrink-0"
            role="tablist"
            aria-label="Paneles de trabajo en pantalla compacta"
          >
            {(
              [
                { id: 'left', label: 'Estructura' },
                { id: 'viewport', label: 'Lienzo 3D' },
                { id: 'right', label: 'Propiedades' },
              ] as const
            ).map((pane) => (
              <button
                key={pane.id}
                type="button"
                role="tab"
                aria-selected={mobileCadPane === pane.id}
                onClick={() => setMobileCadPane(pane.id)}
                className={`h-8 rounded-[7px] text-[12px] font-medium cursor-pointer transition-colors ${
                  mobileCadPane === pane.id
                    ? 'bg-[#0F172A] text-white'
                    : 'text-[#64748B] hover:text-[#0F172A]'
                }`}
              >
                {pane.label}
              </button>
            ))}
          </div>

          <div className="flex-1 flex min-h-0 overflow-hidden">
            <div
              className={`${mobileCadPane === 'left' ? 'flex w-full' : 'hidden'} lg:flex lg:w-auto min-h-0`}
            >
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
                onSelectComponent={handleSelectComponent}
                onToggleVisibility={handleToggleVisibility}
                onDeleteProject={handleDeleteProject}
              />
            </div>

            <div
              className={`${mobileCadPane === 'viewport' ? 'flex' : 'hidden'} lg:flex flex-1 min-w-0 min-h-0`}
            >
              <Viewport3D
                dxfResult={dxfResult}
                generated={generated}
                params={params}
                visibility={visibility}
                selectedComponent={selectedComponent}
                isGenerating={isGenerating}
                onSelectComponent={handleSelectComponent}
                onOpenValidationTab={() => {
                  setWorkspaceMode('manufacturing');
                }}
                onOpenComponentTab={(comp) => {
                  const targetTab = COMPONENT_TO_TAB[comp];
                  if (targetTab) setActiveTab(targetTab);
                  setMobileCadPane('right');
                }}
                onToggleVisibility={handleToggleVisibility}
              />
            </div>

            <div
              className={`${mobileCadPane === 'right' ? 'flex w-full' : 'hidden'} lg:flex lg:w-auto min-h-0`}
            >
              <RightPanel
                activeTab={activeTab}
                params={params}
                dxfResult={dxfResult}
                generated={generated}
                combinedProfiles={combinedProfiles}
                isExportingAll={isExportingAll}
                selectedComponent={selectedComponent}
                onTabChange={setActiveTab}
                onUpdateParams={handleUpdateParams}
                onProfilesChange={setCombinedProfiles}
                onSelectAssemblySystem={handleSelectAssemblySystem}
                onOpenCalibration={() => setCalibrationOpen(true)}
                onOpenManufacturing={() => setWorkspaceMode('manufacturing')}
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
        autosaved={Boolean(sourceDxfText)}
      />

      <CommandPalette
        open={commandOpen}
        onClose={() => setCommandOpen(false)}
        onSwitchWorkspace={setWorkspaceMode}
        onOpenDesignTab={setActiveTab}
        onLoadSample={handleLoadSample}
        onSelectAssemblySystem={handleSelectAssemblySystem}
        onOpenCalibration={() => setCalibrationOpen(true)}
        onSaveProject={handleSaveProjectFile}
        onOpenAbout={() => setAboutOpen(true)}
        onResetAll={handleResetAll}
        hasProject={Boolean(sourceDxfText)}
        theme={uiPrefs.theme}
        onToggleTheme={handleToggleTheme}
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

      <CreditBlockedModal />
      <LicenseModal />
    </div>
  );
};

export default App;
