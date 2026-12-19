import { describe, expect, it } from 'vitest';
import {
  CREDIT_RENEWAL_MS,
  PRO_FEATURES,
  getEditionMetadata,
  resolveConfiguredEdition,
} from '../src/license/editionConfig';
import {
  LicenseManager,
  TRIAL_LEDGER_MIRROR_KEY,
  TRIAL_LEDGER_PRIMARY_KEY,
  formatRemainingCompact,
  formatRemainingTime,
  type KeyValueStorage,
} from '../src/license/licenseManager';

function createMemoryStorage(): KeyValueStorage & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
    removeItem: (k) => {
      map.delete(k);
    },
  };
}

describe('CORP3D MP — Sistema de ediciones FULL y TRIAL', () => {
  it('FULL edition executes unlimited times with zero cooldowns or ledger writes', async () => {
    const storage = createMemoryStorage();
    const mgr = new LicenseManager({ edition: 'full', storage, now: () => 1_700_000_000_000 });

    expect(mgr.isFull()).toBe(true);
    expect(mgr.isTrial()).toBe(false);

    for (let i = 0; i < 5; i++) {
      const res = await mgr.execute('export_stl', () => `ok-${i}`);
      expect(res.allowed).toBe(true);
      expect(res.executed).toBe(true);
      expect(res.consumed).toBe(false);
      expect(res.value).toBe(`ok-${i}`);
      expect(res.status.unlimited).toBe(true);
      expect(res.status.available).toBe(true);
    }

    expect(storage.map.size).toBe(0);
    expect(mgr.getAvailableCreditsCount()).toBe(PRO_FEATURES.length);
  });

  it('TRIAL credits are strictly independent per PRO feature', async () => {
    const storage = createMemoryStorage();
    const t0 = 1_700_000_000_000;
    const mgr = new LicenseManager({ edition: 'trial', storage, now: () => t0 });

    expect(mgr.getAvailableCreditsCount()).toBe(PRO_FEATURES.length);

    // Consume STL only
    const stl1 = await mgr.execute('export_stl', () => 'stl-ok');
    expect(stl1.allowed).toBe(true);
    expect(stl1.consumed).toBe(true);
    expect(mgr.getFeatureStatus('export_stl').available).toBe(false);

    // Second STL attempt is blocked with 24h cooldown
    const stl2 = await mgr.execute('export_stl', () => 'should-not-run');
    expect(stl2.allowed).toBe(false);
    expect(stl2.executed).toBe(false);
    expect(stl2.reason).toBe('cooldown');
    expect(stl2.status.remainingMs).toBe(CREDIT_RENEWAL_MS);

    // All OTHER PRO features remain available independently
    for (const feat of PRO_FEATURES) {
      if (feat.id === 'export_stl') continue;
      expect(mgr.getFeatureStatus(feat.id).available).toBe(true);
    }
    expect(mgr.getAvailableCreditsCount()).toBe(PRO_FEATURES.length - 1);

    // Consuming DXF and Studio Render does not block Commercial Pack
    const dxf = await mgr.execute('export_dxf', () => 'dxf-ok');
    const studio = await mgr.execute('export_studio_render', () => 'render-ok');
    expect(dxf.consumed).toBe(true);
    expect(studio.consumed).toBe(true);
    expect(mgr.getFeatureStatus('export_commercial_pack').available).toBe(true);
    expect(mgr.getFeatureStatus('export_assembly_anim').available).toBe(true);
    expect(mgr.getFeatureStatus('export_3mf_pack').available).toBe(true);
  });

  it('renews each credit automatically at 24 hours from its own consumption time', async () => {
    const storage = createMemoryStorage();
    let now = 1_700_000_000_000;
    const mgr = new LicenseManager({ edition: 'trial', storage, now: () => now });

    await mgr.execute('export_stl', () => true);

    // 5 hours later consume DXF
    now += 5 * 3600 * 1000;
    await mgr.execute('export_dxf', () => true);

    // At +23h59m from STL -> still locked
    now = 1_700_000_000_000 + CREDIT_RENEWAL_MS - 60_000;
    expect(mgr.getFeatureStatus('export_stl').available).toBe(false);
    expect(mgr.getFeatureStatus('export_stl').remainingFormatted).toBe('menos de 1 min');

    // At +24h from STL -> STL renewed, DXF still has ~5h left
    now = 1_700_000_000_000 + CREDIT_RENEWAL_MS;
    mgr.refresh();
    expect(mgr.getFeatureStatus('export_stl').available).toBe(true);
    expect(mgr.getFeatureStatus('export_dxf').available).toBe(false);
    expect(mgr.getFeatureStatus('export_dxf').remainingFormatted).toBe('5 h');

    // At +29h -> DXF also renewed
    now += 5 * 3600 * 1000;
    mgr.refresh();
    expect(mgr.getFeatureStatus('export_dxf').available).toBe(true);
  });

  it('persists credits across app restarts and ignores project data clearing', async () => {
    const storage = createMemoryStorage();
    let now = 1_700_000_000_000;
    storage.setItem('corporeo3d_project_v1', '{"name":"demo"}');

    const session1 = new LicenseManager({ edition: 'trial', storage, now: () => now });
    await session1.execute('export_3mf_pack', () => '3mf-bytes');

    // Simulate clearing project data ("corporeo3d_*" prefix only)
    for (const key of Array.from(storage.map.keys())) {
      if (key.startsWith('corporeo3d_')) storage.removeItem?.(key);
    }

    // Advance 6 hours and reopen app in a new instance
    now += 6 * 3600 * 1000;
    const session2 = new LicenseManager({ edition: 'trial', storage, now: () => now });
    const st = session2.getFeatureStatus('export_3mf_pack');
    expect(st.available).toBe(false);
    expect(st.remainingFormatted).toBe('18 h');
  });

  it('does NOT consume credit when an operation throws or returns false (cancelled)', async () => {
    const storage = createMemoryStorage();
    const mgr = new LicenseManager({ edition: 'trial', storage, now: () => 1_700_000_000_000 });

    const failed = await mgr.execute('export_studio_render', async () => {
      throw new Error('WebGL context lost');
    });
    expect(failed.executed).toBe(true);
    expect(failed.consumed).toBe(false);
    expect(failed.reason).toBe('error');
    expect(mgr.getFeatureStatus('export_studio_render').available).toBe(true);

    const cancelled = await mgr.execute('export_assembly_anim', async () => false);
    expect(cancelled.executed).toBe(true);
    expect(cancelled.consumed).toBe(false);
    expect(cancelled.reason).toBe('cancelled');
    expect(mgr.getFeatureStatus('export_assembly_anim').available).toBe(true);
  });

  it('blocks duplicate concurrent clicks without double-executing or losing credit on failure', async () => {
    const storage = createMemoryStorage();
    const mgr = new LicenseManager({ edition: 'trial', storage, now: () => 1_700_000_000_000 });

    let release!: () => void;
    let runCount = 0;

    const p1 = mgr.execute(
      'export_commercial_pack',
      () =>
        new Promise<string>((resolve) => {
          runCount++;
          release = () => resolve('pdf-done');
        })
    );

    // Concurrent second click while first is in-flight
    const p2 = await mgr.execute('export_commercial_pack', () => {
      runCount++;
      return 'duplicate';
    });

    expect(p2.allowed).toBe(false);
    expect(p2.reason).toBe('in_flight');
    expect(runCount).toBe(1);

    release();
    const r1 = await p1;
    expect(r1.consumed).toBe(true);
    expect(runCount).toBe(1);
    expect(mgr.getFeatureStatus('export_commercial_pack').available).toBe(false);
  });

  it('protects cooldowns against OS clock rollbacks', async () => {
    const storage = createMemoryStorage();
    let now = 1_700_000_000_000;
    const mgr = new LicenseManager({ edition: 'trial', storage, now: () => now });

    await mgr.execute('export_stl', () => true);

    // Wind clock backwards by 10 hours
    now -= 10 * 3600 * 1000;
    const st = mgr.getFeatureStatus('export_stl');
    expect(st.available).toBe(false);
    expect(st.remainingMs).toBe(CREDIT_RENEWAL_MS);
    expect(mgr.hasClockRollbackWarning()).toBe(true);
  });

  it('recovers verified cooldown from mirror key if primary key is deleted or tampered', async () => {
    const storage = createMemoryStorage();
    const t0 = 1_700_000_000_000;
    const s1 = new LicenseManager({ edition: 'trial', storage, now: () => t0 });
    await s1.execute('export_dxf', () => true);

    // Tamper primary key
    storage.setItem(TRIAL_LEDGER_PRIMARY_KEY, '{"version":1,"tampered":true}');
    const s2 = new LicenseManager({ edition: 'trial', storage, now: () => t0 + 1000 });
    expect(s2.hasIntegrityWarning()).toBe(true);
    expect(s2.getFeatureStatus('export_dxf').available).toBe(false);

    // Ensure mirror key was used to repair primary copy
    expect(storage.getItem(TRIAL_LEDGER_PRIMARY_KEY)).toBe(storage.getItem(TRIAL_LEDGER_MIRROR_KEY));
  });

  it('formats remaining countdown cleanly and exposes distinct FULL/TRIAL edition metadata', () => {
    expect(formatRemainingTime(18 * 3600 * 1000 + 35 * 60 * 1000)).toBe('18 h 35 min');
    expect(formatRemainingTime(42 * 60 * 1000)).toBe('42 min');
    expect(formatRemainingCompact(18 * 3600 * 1000 + 35 * 60 * 1000)).toBe('18h 35m');
    expect(formatRemainingCompact(0)).toBe('1/1');

    expect(resolveConfiguredEdition('trial')).toBe('trial');
    expect(resolveConfiguredEdition('full')).toBe('full');
    expect(resolveConfiguredEdition(undefined)).toBe('full');

    const fullMeta = getEditionMetadata('full');
    const trialMeta = getEditionMetadata('trial');
    expect(fullMeta.productName).toBe('CORP3D MP');
    expect(trialMeta.productName).toBe('CORP3D MP Trial');
    expect(fullMeta.appId).not.toBe(trialMeta.appId);
  });
});
