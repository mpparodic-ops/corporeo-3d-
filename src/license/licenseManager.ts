import {
  CREDIT_RENEWAL_MS,
  CURRENT_EDITION,
  PRO_FEATURES,
  PRO_FEATURE_MAP,
  type AppEdition,
  type ProFeatureId,
} from './editionConfig';

/**
 * Storage keys intentionally DO NOT use the "corporeo3d_" prefix so that
 * clearing project/UI data in AboutModal does not reset Trial cooldowns.
 */
export const TRIAL_LEDGER_PRIMARY_KEY = 'corp3d_mp_trial_ledger_v1';
export const TRIAL_LEDGER_MIRROR_KEY = 'mp_ed_v1_mirror';

// Tolerance for minor OS clock adjustments (NTP drift) before treating clock as rolled back
const CLOCK_ROLLBACK_TOLERANCE_MS = 2 * 60 * 1000;
const INTEGRITY_SALT = 'CORP3D_MP::META_PIXEL::V1::';

export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

/**
 * Extension point for future server-backed or cryptographically signed license validation.
 * Offline Trial uses the local ledger; online activations can implement this interface
 * without rewriting UI components or feature guards.
 */
export interface LicenseValidationAdapter {
  getEdition(): AppEdition;
  verifyIntegrity?(): boolean;
}

interface PersistedLedger {
  version: 1;
  appId: 'com.metapixel.corp3dmp.trial';
  lastSeenAt: number;
  consumptions: Partial<Record<ProFeatureId, number>>;
  checksum: string;
}

export interface FeatureCreditStatus {
  featureId: ProFeatureId;
  edition: AppEdition;
  unlimited: boolean;
  available: boolean;
  inFlight: boolean;
  usedAt: number | null;
  renewsAt: number | null;
  remainingMs: number;
  remainingFormatted: string;
  renewalMs: number;
}

export interface ExecutionResult<T> {
  allowed: boolean;
  executed: boolean;
  consumed: boolean;
  reason?: 'cooldown' | 'in_flight' | 'cancelled' | 'error';
  value?: T;
  error?: unknown;
  status: FeatureCreditStatus;
}

export interface LicenseManagerOptions {
  edition?: AppEdition;
  storage?: KeyValueStorage | null;
  now?: () => number;
}

function computeChecksum(payload: Omit<PersistedLedger, 'checksum'>): string {
  const orderedConsumptions: Record<string, number> = {};
  const keys = Object.keys(payload.consumptions).sort();
  for (const k of keys) {
    const v = payload.consumptions[k as ProFeatureId];
    if (typeof v === 'number' && Number.isFinite(v)) {
      orderedConsumptions[k] = Math.floor(v);
    }
  }
  const canonical = JSON.stringify({
    v: payload.version,
    a: payload.appId,
    t: Math.floor(payload.lastSeenAt),
    c: orderedConsumptions,
  });

  // Dual 32-bit FNV-1a checksum with salt to deter casual manual edits
  let h1 = 0x811c9dc5;
  let h2 = 0x050c5d1f;
  const input = INTEGRITY_SALT + canonical;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch ^ ((i * 31) & 0xff);
    h2 = Math.imul(h2, 0x01000193);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function formatRemainingTime(remainingMs: number): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return 'Disponible';
  const totalMinutes = Math.ceil(remainingMs / 60000);
  if (totalMinutes <= 1) return 'menos de 1 min';
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}

export function formatRemainingCompact(remainingMs: number): string {
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) return '1/1';
  const totalMinutes = Math.ceil(remainingMs / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  return `${hours}h ${minutes}m`;
}

function getDefaultStorage(): KeyValueStorage | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function isValidLedgerShape(value: unknown): value is PersistedLedger {
  if (!value || typeof value !== 'object') return false;
  const obj = value as Partial<PersistedLedger>;
  if (obj.version !== 1) return false;
  if (obj.appId !== 'com.metapixel.corp3dmp.trial') return false;
  if (typeof obj.lastSeenAt !== 'number' || !Number.isFinite(obj.lastSeenAt)) return false;
  if (!obj.consumptions || typeof obj.consumptions !== 'object') return false;
  if (typeof obj.checksum !== 'string' || obj.checksum.length !== 16) return false;
  return true;
}

function parseVerifiedLedger(raw: string | null): { ledger: PersistedLedger | null; tampered: boolean } {
  if (!raw) return { ledger: null, tampered: false };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isValidLedgerShape(parsed)) {
      return { ledger: null, tampered: true };
    }
    const expected = computeChecksum({
      version: parsed.version,
      appId: parsed.appId,
      lastSeenAt: parsed.lastSeenAt,
      consumptions: parsed.consumptions,
    });
    if (parsed.checksum !== expected) {
      return { ledger: null, tampered: true };
    }
    return { ledger: parsed, tampered: false };
  } catch {
    return { ledger: null, tampered: true };
  }
}

export class LicenseManager implements LicenseValidationAdapter {
  private readonly edition: AppEdition;
  private readonly storage: KeyValueStorage | null;
  private readonly nowFn: () => number;
  private readonly inFlight = new Set<ProFeatureId>();
  private readonly listeners = new Set<() => void>();

  private lastSeenAt = 0;
  private consumptions: Partial<Record<ProFeatureId, number>> = {};
  private integrityWarning = false;
  private clockRollbackDetected = false;

  constructor(options: LicenseManagerOptions = {}) {
    this.edition = options.edition ?? CURRENT_EDITION;
    this.storage = options.storage === undefined ? getDefaultStorage() : options.storage;
    this.nowFn = options.now ?? (() => Date.now());

    if (this.edition === 'trial') {
      this.hydrate();
    }
  }

  getEdition(): AppEdition {
    return this.edition;
  }

  isFull(): boolean {
    return this.edition === 'full';
  }

  isTrial(): boolean {
    return this.edition === 'trial';
  }

  verifyIntegrity(): boolean {
    return !this.integrityWarning;
  }

  hasIntegrityWarning(): boolean {
    return this.integrityWarning;
  }

  hasClockRollbackWarning(): boolean {
    return this.clockRollbackDetected;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }

  private effectiveNow(): number {
    const rawNow = this.nowFn();
    if (this.lastSeenAt > 0 && rawNow < this.lastSeenAt - CLOCK_ROLLBACK_TOLERANCE_MS) {
      this.clockRollbackDetected = true;
      return this.lastSeenAt;
    }
    if (rawNow > this.lastSeenAt) {
      this.lastSeenAt = rawNow;
      this.clockRollbackDetected = false;
    }
    return rawNow;
  }

  private hydrate(): void {
    if (!this.storage) {
      this.lastSeenAt = this.nowFn();
      return;
    }

    const primaryRes = parseVerifiedLedger(this.storage.getItem(TRIAL_LEDGER_PRIMARY_KEY));
    const mirrorRes = parseVerifiedLedger(this.storage.getItem(TRIAL_LEDGER_MIRROR_KEY));

    if (primaryRes.tampered || mirrorRes.tampered) {
      this.integrityWarning = true;
    }

    // Choose the safest verified snapshot; if both exist, merge by most recent consumption
    // per feature so deleting or reverting a single key cannot erase a real cooldown.
    const verified = [primaryRes.ledger, mirrorRes.ledger].filter(
      (x): x is PersistedLedger => x !== null
    );

    const now = this.nowFn();
    let maxSeen = now;
    const merged: Partial<Record<ProFeatureId, number>> = {};

    for (const ledger of verified) {
      if (ledger.lastSeenAt > maxSeen) maxSeen = ledger.lastSeenAt;
      for (const feat of PRO_FEATURES) {
        const ts = ledger.consumptions[feat.id];
        if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
          const prev = merged[feat.id] ?? 0;
          if (ts > prev) merged[feat.id] = ts;
        }
      }
    }

    this.lastSeenAt = maxSeen;
    if (now < maxSeen - CLOCK_ROLLBACK_TOLERANCE_MS) {
      this.clockRollbackDetected = true;
    }
    this.consumptions = merged;

    // Repair missing mirror or primary copy automatically
    if (verified.length > 0 && (!primaryRes.ledger || !mirrorRes.ledger)) {
      this.persist();
    } else if (primaryRes.tampered || mirrorRes.tampered) {
      // If both were tampered beyond recovery, anchor clean ledger at current time
      if (verified.length === 0) {
        this.persist();
      }
    }
  }

  private persist(): void {
    if (this.edition !== 'trial' || !this.storage) return;
    const base: Omit<PersistedLedger, 'checksum'> = {
      version: 1,
      appId: 'com.metapixel.corp3dmp.trial',
      lastSeenAt: this.lastSeenAt,
      consumptions: this.consumptions,
    };
    const fullLedger: PersistedLedger = {
      ...base,
      checksum: computeChecksum(base),
    };
    const serialized = JSON.stringify(fullLedger);
    try {
      this.storage.setItem(TRIAL_LEDGER_PRIMARY_KEY, serialized);
      this.storage.setItem(TRIAL_LEDGER_MIRROR_KEY, serialized);
    } catch {
      // Ignore storage quota errors gracefully
    }
  }

  private pruneExpired(now: number): boolean {
    let changed = false;
    for (const feat of PRO_FEATURES) {
      const usedAt = this.consumptions[feat.id];
      if (typeof usedAt === 'number' && now - usedAt >= feat.renewalMs) {
        delete this.consumptions[feat.id];
        changed = true;
      }
    }
    return changed;
  }

  /**
   * Re-checks clock & expired credits; call periodically so UI unlocks right at 24h.
   */
  refresh(): void {
    if (this.edition !== 'trial') return;
    const now = this.effectiveNow();
    const pruned = this.pruneExpired(now);
    if (pruned) {
      this.persist();
    }
    this.emit();
  }

  getFeatureStatus(featureId: ProFeatureId): FeatureCreditStatus {
    const def = PRO_FEATURE_MAP[featureId];
    const renewalMs = def?.renewalMs ?? CREDIT_RENEWAL_MS;

    if (this.edition === 'full') {
      return {
        featureId,
        edition: 'full',
        unlimited: true,
        available: true,
        inFlight: this.inFlight.has(featureId),
        usedAt: null,
        renewsAt: null,
        remainingMs: 0,
        remainingFormatted: 'Ilimitado',
        renewalMs,
      };
    }

    const now = this.effectiveNow();
    const usedAt = this.consumptions[featureId] ?? null;

    if (usedAt !== null) {
      const elapsed = now - usedAt;
      if (elapsed >= renewalMs) {
        // Renewed automatically after 24 hours
        delete this.consumptions[featureId];
        this.persist();
        return {
          featureId,
          edition: 'trial',
          unlimited: false,
          available: true,
          inFlight: this.inFlight.has(featureId),
          usedAt: null,
          renewsAt: null,
          remainingMs: 0,
          remainingFormatted: 'Disponible',
          renewalMs,
        };
      }

      const renewsAt = usedAt + renewalMs;
      const remainingMs = Math.max(0, renewsAt - now);
      return {
        featureId,
        edition: 'trial',
        unlimited: false,
        available: false,
        inFlight: this.inFlight.has(featureId),
        usedAt,
        renewsAt,
        remainingMs,
        remainingFormatted: formatRemainingTime(remainingMs),
        renewalMs,
      };
    }

    return {
      featureId,
      edition: 'trial',
      unlimited: false,
      available: true,
      inFlight: this.inFlight.has(featureId),
      usedAt: null,
      renewsAt: null,
      remainingMs: 0,
      remainingFormatted: 'Disponible',
      renewalMs,
    };
  }

  getAllStatuses(): FeatureCreditStatus[] {
    return PRO_FEATURES.map((f) => this.getFeatureStatus(f.id));
  }

  getAvailableCreditsCount(): number {
    if (this.edition === 'full') return PRO_FEATURES.length;
    return this.getAllStatuses().filter((s) => s.available).length;
  }

  /**
   * Centralized atomic execution guard for every PRO feature.
   * - In FULL mode: executes immediately with zero limits or side effects.
   * - In TRIAL mode:
   *   1. Prevents duplicate concurrent executions of the same feature.
   *   2. Blocks execution if the feature's independent 24h credit is on cooldown.
   *   3. Consumes the credit ONLY if `operation()` completes cleanly without throwing
   *      and without returning `false`.
   */
  async execute<T>(
    featureId: ProFeatureId,
    operation: () => T | Promise<T>
  ): Promise<ExecutionResult<T>> {
    if (this.inFlight.has(featureId)) {
      return {
        allowed: false,
        executed: false,
        consumed: false,
        reason: 'in_flight',
        status: this.getFeatureStatus(featureId),
      };
    }

    if (this.edition === 'full') {
      this.inFlight.add(featureId);
      this.emit();
      try {
        const value = await operation();
        return {
          allowed: true,
          executed: true,
          consumed: false,
          value,
          status: this.getFeatureStatus(featureId),
        };
      } catch (error) {
        return {
          allowed: true,
          executed: true,
          consumed: false,
          reason: 'error',
          error,
          status: this.getFeatureStatus(featureId),
        };
      } finally {
        this.inFlight.delete(featureId);
        this.emit();
      }
    }

    const preStatus = this.getFeatureStatus(featureId);
    if (!preStatus.available) {
      return {
        allowed: false,
        executed: false,
        consumed: false,
        reason: 'cooldown',
        status: preStatus,
      };
    }

    this.inFlight.add(featureId);
    this.emit();

    try {
      const value = await operation();

      // Convention: explicit `false` indicates cancelled/aborted/precondition failure -> do NOT consume
      if ((value as unknown) === false) {
        return {
          allowed: true,
          executed: true,
          consumed: false,
          reason: 'cancelled',
          value,
          status: this.getFeatureStatus(featureId),
        };
      }

      // Operation succeeded -> consume ONLY this feature's independent 24h credit
      const consumedAt = this.effectiveNow();
      this.consumptions[featureId] = consumedAt;
      this.persist();

      return {
        allowed: true,
        executed: true,
        consumed: true,
        value,
        status: this.getFeatureStatus(featureId),
      };
    } catch (error) {
      // Failed operation -> NEVER consume credit
      return {
        allowed: true,
        executed: true,
        consumed: false,
        reason: 'error',
        error,
        status: this.getFeatureStatus(featureId),
      };
    } finally {
      this.inFlight.delete(featureId);
      this.emit();
    }
  }
}

export const appLicenseManager = new LicenseManager({ edition: CURRENT_EDITION });
