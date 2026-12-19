import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  PRO_FEATURES,
  getEditionMetadata,
  type EditionMetadata,
  type ProFeatureId,
} from './editionConfig';
import {
  appLicenseManager,
  type ExecutionResult,
  type FeatureCreditStatus,
  type LicenseManager,
} from './licenseManager';

export type LicenseModalTab = 'status' | 'upgrade';

interface LicenseContextValue {
  editionInfo: EditionMetadata;
  isFull: boolean;
  isTrial: boolean;
  statuses: FeatureCreditStatus[];
  availableCreditsCount: number;
  totalProFeatures: number;
  hasIntegrityWarning: boolean;
  hasClockRollbackWarning: boolean;
  getFeatureStatus: (id: ProFeatureId) => FeatureCreditStatus;
  /**
   * Central guarded execution helper.
   * - FULL: runs directly with zero restrictions.
   * - TRIAL: prevents duplicate runs, blocks with modal on cooldown,
   *   and consumes the independent 24h credit ONLY if `operation()` succeeds
   *   (does not throw and does not return `false`).
   */
  executeLicensed: <T>(
    featureId: ProFeatureId,
    operation: () => T | Promise<T>
  ) => Promise<ExecutionResult<T>>;
  openLicenseModal: (tab?: LicenseModalTab) => void;
  closeLicenseModal: () => void;
  dismissBlockedModal: () => void;
  blockedFeatureId: ProFeatureId | null;
  licenseModalOpen: boolean;
  licenseModalTab: LicenseModalTab;
  setLicenseModalTab: (tab: LicenseModalTab) => void;
}

const LicenseContext = createContext<LicenseContextValue | null>(null);

interface LicenseProviderProps {
  children: React.ReactNode;
  manager?: LicenseManager;
}

export const LicenseProvider: React.FC<LicenseProviderProps> = ({
  children,
  manager = appLicenseManager,
}) => {
  const [tick, setTick] = useState(0);
  const [blockedFeatureId, setBlockedFeatureId] = useState<ProFeatureId | null>(null);
  const [licenseModalOpen, setLicenseModalOpen] = useState(false);
  const [licenseModalTab, setLicenseModalTab] = useState<LicenseModalTab>('status');

  const editionInfo = useMemo(() => getEditionMetadata(manager.getEdition()), [manager]);
  const isTrial = manager.isTrial();
  const isFull = manager.isFull();

  // Keep document title synchronized with edition (CORP3D MP vs CORP3D MP Trial)
  useEffect(() => {
    document.title = editionInfo.windowTitle;
  }, [editionInfo.windowTitle]);

  // Subscribe to license manager updates (consumption, in-flight changes, renewals)
  useEffect(() => {
    return manager.subscribe(() => {
      setTick((t) => t + 1);
    });
  }, [manager]);

  // Periodic auto-renewal tick (every 15s + on window focus / visibility change)
  useEffect(() => {
    if (!isTrial) return;
    const onRefresh = () => manager.refresh();
    const interval = window.setInterval(onRefresh, 15000);
    window.addEventListener('focus', onRefresh);
    document.addEventListener('visibilitychange', onRefresh);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener('focus', onRefresh);
      document.removeEventListener('visibilitychange', onRefresh);
    };
  }, [isTrial, manager]);

  const getFeatureStatus = useCallback(
    (id: ProFeatureId) => {
      // Reference tick so callers re-render on updates
      void tick;
      return manager.getFeatureStatus(id);
    },
    [manager, tick]
  );

  const executeLicensed = useCallback(
    async <T,>(
      featureId: ProFeatureId,
      operation: () => T | Promise<T>
    ): Promise<ExecutionResult<T>> => {
      const result = await manager.execute(featureId, operation);
      if (!result.allowed && result.reason === 'cooldown') {
        setBlockedFeatureId(featureId);
      }
      return result;
    },
    [manager]
  );

  const openLicenseModal = useCallback((tab: LicenseModalTab = 'status') => {
    setBlockedFeatureId(null);
    setLicenseModalTab(tab);
    setLicenseModalOpen(true);
  }, []);

  const closeLicenseModal = useCallback(() => {
    setLicenseModalOpen(false);
  }, []);

  const dismissBlockedModal = useCallback(() => {
    setBlockedFeatureId(null);
  }, []);

  const statuses = useMemo(() => {
    void tick;
    return manager.getAllStatuses();
  }, [manager, tick]);

  const availableCreditsCount = useMemo(
    () => statuses.filter((s) => s.available).length,
    [statuses]
  );

  const value = useMemo<LicenseContextValue>(
    () => ({
      editionInfo,
      isFull,
      isTrial,
      statuses,
      availableCreditsCount,
      totalProFeatures: PRO_FEATURES.length,
      hasIntegrityWarning: manager.hasIntegrityWarning(),
      hasClockRollbackWarning: manager.hasClockRollbackWarning(),
      getFeatureStatus,
      executeLicensed,
      openLicenseModal,
      closeLicenseModal,
      dismissBlockedModal,
      blockedFeatureId,
      licenseModalOpen,
      licenseModalTab,
      setLicenseModalTab,
    }),
    [
      editionInfo,
      isFull,
      isTrial,
      statuses,
      availableCreditsCount,
      manager,
      getFeatureStatus,
      executeLicensed,
      openLicenseModal,
      closeLicenseModal,
      dismissBlockedModal,
      blockedFeatureId,
      licenseModalOpen,
      licenseModalTab,
    ]
  );

  return <LicenseContext.Provider value={value}>{children}</LicenseContext.Provider>;
};

export function useLicense(): LicenseContextValue {
  const ctx = useContext(LicenseContext);
  if (!ctx) {
    throw new Error('useLicense must be used inside <LicenseProvider>');
  }
  return ctx;
}
