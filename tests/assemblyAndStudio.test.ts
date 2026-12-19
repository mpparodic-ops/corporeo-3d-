import { describe, expect, it } from 'vitest';
import { encodeRgbaFramesToGif } from '../src/cad/animationExporter';
import { buildAssemblySequencePlan, evaluateAssemblyAt } from '../src/cad/assemblySequence';
import { processDxfFile } from '../src/cad/contourBuilder';
import { generateLetterAssembly } from '../src/cad/pipeline';
import {
  getAcrylicMaterialParams,
  getBodyMaterialParams,
  getScenarioColors,
  ledTempToHex,
} from '../src/cad/studioMaterials';
import { SAMPLE_DXFS } from '../src/samples/sampleDxfs';
import type { AssemblySystem, CorporeoParams } from '../src/types/corporeo';
import { DEFAULT_PARAMS } from '../src/types/defaults';

function parseSample(sampleId: string) {
  const sample = SAMPLE_DXFS.find((s) => s.id === sampleId);
  if (!sample) throw new Error(`Sample ${sampleId} not found`);
  return processDxfFile(sample.fileName, sample.dxfText, {
    scaleMode: 'targetHeight',
    targetHeightMm: 160,
    snapToleranceMm: 0.05,
    autoCloseGapMm: 0,
    curveResolution: 12,
  });
}

function assertVec3Zero(v: [number, number, number], label: string) {
  expect(Math.abs(v[0]), `${label}.x`).toBeLessThan(1e-4);
  expect(Math.abs(v[1]), `${label}.y`).toBeLessThan(1e-4);
  expect(Math.abs(v[2]), `${label}.z`).toBeLessThan(1e-4);
}

describe('Adaptive Assembly Sequence & Studio PBR Engine', () => {
  it('builds acyclic dependency graphs and settles exactly at [0,0,0] across all 3 systems for letters A, B, O, R', async () => {
    const systems: AssemblySystem[] = ['mixed-screws', 'snap-fit', 'hybrid'];
    const sampleIds = ['sample-a', 'sample-b', 'sample-o', 'sample-r'];

    for (const sid of sampleIds) {
      const parsed = parseSample(sid);
      const letter = parsed.letters[0];

      for (const sys of systems) {
        const params: CorporeoParams = {
          ...DEFAULT_PARAMS,
          assemblySystem: sys,
          acrylicRetentionMode: sys === 'mixed-screws' ? 'none-step-only' : 'retaining-frame',
          guideEnabled: true,
        };
        const generated = await generateLetterAssembly(letter, params, false);
        const plan = buildAssemblySequencePlan(generated, params);

        // Acyclic graph & unique node IDs
        expect(plan.hasCycles).toBe(false);
        const ids = plan.nodes.map((n) => n.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(plan.topologicalOrder.length).toBe(plan.nodes.length);

        // Topological ordering invariants
        const pos = (id: string) => plan.topologicalOrder.indexOf(id as never);
        expect(pos('CUERPO')).toBe(0);
        if (plan.hasAcrylic) expect(pos('CUERPO')).toBeLessThan(pos('ACRILICO'));
        if (plan.hasRetainer && plan.hasAcrylic) {
          expect(pos('ACRILICO')).toBeLessThan(pos('RETENEDOR'));
        }
        expect(pos('BASE')).toBeGreaterThan(pos('CUERPO'));
        if (plan.hasLeds) expect(pos('BASE')).toBeLessThan(pos('LEDS'));
        if (plan.hasScrews) expect(pos('BASE')).toBeLessThan(pos('TORNILLOS'));

        // System-specific adaptation
        if (sys === 'snap-fit') {
          expect(plan.hasScrews).toBe(false);
          expect(ids).not.toContain('TORNILLOS');
        }

        // Strict exploded Z ordering (Z_base < Z_retainer < Z_acrylic < Z_body)
        const exp = evaluateAssemblyAt(plan, generated, params, 0, true);
        if (plan.hasAcrylic) {
          expect(exp.acrylicOffset[2]).toBeLessThan(exp.bodyOffset[2]);
          expect(exp.baseOffset[2]).toBeLessThan(exp.acrylicOffset[2]);
        }
        if (plan.hasRetainer) {
          expect(exp.baseOffset[2]).toBeLessThan(exp.retainerOffset[2]);
          if (plan.hasAcrylic) {
            expect(exp.retainerOffset[2]).toBeLessThan(exp.acrylicOffset[2]);
          }
        }

        // Non-collision invariant during acrylic rear-loading stage
        const acrStage = plan.stages.find((s) => s.id === 'instalacion-acrilico');
        if (acrStage) {
          for (const frac of [0.1, 0.4, 0.7, 0.95]) {
            const t = acrStage.startProgress + (acrStage.endProgress - acrStage.startProgress) * frac;
            const st = evaluateAssemblyAt(plan, generated, params, t, false);
            expect(st.baseOffset[2]).toBeLessThan(st.acrylicOffset[2]);
          }
        }

        // Final frame settles every single real part cleanly at [0, 0, 0]
        const end = evaluateAssemblyAt(plan, generated, params, 1, false);
        assertVec3Zero(end.bodyOffset, `${sid}/${sys} body`);
        assertVec3Zero(end.baseOffset, `${sid}/${sys} base`);
        assertVec3Zero(end.acrylicOffset, `${sid}/${sys} acrylic`);
        assertVec3Zero(end.retainerOffset, `${sid}/${sys} retainer`);
        for (let i = 0; i < end.ledOffsets.length; i++) {
          assertVec3Zero(end.ledOffsets[i], `${sid}/${sys} led[${i}]`);
        }
        for (let i = 0; i < end.screwOffsets.length; i++) {
          assertVec3Zero(end.screwOffsets[i], `${sid}/${sys} screw[${i}]`);
        }
      }
    }
  });

  it('omits LED stage and guarantees zero illumination when a letter has 0 LEDs', async () => {
    const parsed = parseSample('sample-sol');
    expect(parsed.letters.length).toBeGreaterThanOrEqual(3);
    const params: CorporeoParams = { ...DEFAULT_PARAMS, assemblySystem: 'snap-fit' };
    const generated = await generateLetterAssembly(parsed.letters[0], params, false);

    // Force 0 LEDs case honestly
    const noLedGen = { ...generated, leds: [], ledTotalPowerW: 0, ledTotalCurrentA: 0 };
    const plan = buildAssemblySequencePlan(noLedGen, params);

    expect(plan.hasLeds).toBe(false);
    expect(plan.stages.some((s) => s.id === 'instalacion-leds')).toBe(false);
    expect(plan.omittedStages.some((o) => o.nominalStageNumber === 3)).toBe(true);

    for (const t of [0, 0.25, 0.5, 0.8, 1]) {
      const st = evaluateAssemblyAt(plan, noLedGen, params, t, false);
      expect(st.ledPowerFactor).toBe(0);
    }
  });

  it('computes distinct PBR material and acrylic parameters without fake LED glow', () => {
    const mate = getBodyMaterialParams('PLA', 'mate', '#222222');
    const satin = getBodyMaterialParams('PLA', 'satinado', '#222222');
    const gloss = getBodyMaterialParams('PETG', 'brillante', '#222222');

    expect(mate.roughness).toBeGreaterThan(satin.roughness);
    expect(satin.roughness).toBeGreaterThan(gloss.roughness);
    expect(gloss.clearcoat).toBeGreaterThan(mate.clearcoat);

    const opalOff = getAcrylicMaterialParams('opal', '#ffffff', false, '#fff5e4', 1.2, 0.85);
    const opalOn = getAcrylicMaterialParams('opal', '#ffffff', true, '#fff5e4', 1.2, 0.85);
    const clearOff = getAcrylicMaterialParams('transparent', '#ffffff', false, '#fff5e4', 1, 0.5);

    expect(opalOff.emissiveIntensity).toBe(0);
    expect(opalOn.emissiveIntensity).toBeGreaterThan(0.8);
    expect(clearOff.transmission).toBeGreaterThan(opalOff.transmission);

    expect(ledTempToHex('cool')).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(ledTempToHex('neutral')).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(ledTempToHex('warm')).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(ledTempToHex('rgb', '#ff0088')).toBe('#ff0088');

    const whiteStudio = getScenarioColors('studio-neutral', 'white');
    const blackStudio = getScenarioColors('studio-neutral', 'black');
    expect(whiteStudio.background).not.toBe(blackStudio.background);
  });

  it('encodes valid GIF89a binary frames via gifenc', () => {
    const w = 16;
    const h = 16;
    const makeFrame = (r: number, g: number, b: number) => {
      const data = new Uint8ClampedArray(w * h * 4);
      for (let i = 0; i < w * h; i++) {
        data[i * 4] = r;
        data[i * 4 + 1] = g;
        data[i * 4 + 2] = b;
        data[i * 4 + 3] = 255;
      }
      return { data };
    };

    const bytes = encodeRgbaFramesToGif(
      [makeFrame(20, 80, 220), makeFrame(240, 180, 40), makeFrame(30, 200, 120)],
      w,
      h,
      100
    );

    expect(bytes.length).toBeGreaterThan(60);
    // GIF89a signature
    const header = String.fromCharCode(...bytes.slice(0, 6));
    expect(header).toBe('GIF89a');
    // GIF trailer byte
    expect(bytes[bytes.length - 1]).toBe(0x3b);
  });
});
