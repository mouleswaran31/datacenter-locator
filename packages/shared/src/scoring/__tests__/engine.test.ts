import { describe, expect, it } from 'vitest';
import type { CandidateSiteInput } from '../../schemas/site.js';
import {
  evaluateHardConstraints,
  evaluateSite,
  normalizeWeights,
} from '../engine.js';
import { SCORING_PRESETS, getPresetById } from '../presets.js';

function makeBaseSite(overrides?: Partial<CandidateSiteInput>): CandidateSiteInput {
  return {
    name: 'Test Hyperscale Park',
    region: 'West India',
    country: 'India',
    latitude: 19.1,
    longitude: 73.0,
    parcelAcres: 120,
    summary: 'Industrial tech parcel with dual substation feeds.',
    environmental: {
      waterStressIndex: 1.2,
      floodRiskTier: 'none',
      avgAmbientTempC: 21,
      freeCoolingHoursYr: 4200,
      renewableGridPct: 78,
      protectedAreaOverlap: false,
      protectedBufferKm: 18,
      seismicRiskIndex: 2.0,
      wildfireRiskTier: 'low',
    },
    legal: {
      zoningStatus: 'industrial_approved',
      eiaRequired: false,
      estPermittingMonths: 8,
      waterAllocationCapped: false,
      taxIncentiveZone: true,
      dataSovereigntyTier: 'aligned',
      regulatoryNotes: 'Pre-cleared IT/ITES industrial corridor.',
    },
    geographical: {
      substationDistanceKm: 1.5,
      availableGridMw: 160,
      dualFeedRedundant: true,
      fiberDistanceKm: 0.8,
      ixpLatencyMs: 6,
      terrainSlopeDeg: 2,
      highwayAccessKm: 1.2,
    },
    community: {
      nearestResidentialKm: 4.5,
      communitySentimentScore: 84,
      resourceCompetitionRisk: 'low',
      skilledWorkforceIndex: 82,
      publicHearingRequired: false,
    },
    ...overrides,
  };
}

describe('normalizeWeights', () => {
  it('normalizes arbitrary weights to sum to 1.0', () => {
    const normalized = normalizeWeights({
      environmental: 40,
      legal: 20,
      geographical: 30,
      community: 10,
    });
    expect(normalized.environmental).toBeCloseTo(0.4);
    expect(normalized.legal).toBeCloseTo(0.2);
    expect(normalized.geographical).toBeCloseTo(0.3);
    expect(normalized.community).toBeCloseTo(0.1);
  });

  it('falls back to equal 0.25 weights when all weights are zero', () => {
    const normalized = normalizeWeights({
      environmental: 0,
      legal: 0,
      geographical: 0,
      community: 0,
    });
    expect(normalized).toEqual({
      environmental: 0.25,
      legal: 0.25,
      geographical: 0.25,
      community: 0.25,
    });
  });
});

describe('evaluateHardConstraints', () => {
  it('flags protected area overlap as critical blocker', () => {
    const site = makeBaseSite({
      environmental: {
        ...makeBaseSite().environmental,
        protectedAreaOverlap: true,
        protectedBufferKm: 0,
      },
    });
    const result = evaluateHardConstraints(site, {
      requiredMw: 50,
      coolingStrategy: 'closed_loop_liquid',
      maxPermittingMonths: 24,
      strictFloodExclusion: true,
    });
    expect(result.blockers.some((b) => b.code === 'PROTECTED_AREA_OVERLAP')).toBe(true);
  });

  it('flags 100-year flood zone only when strictFloodExclusion is true', () => {
    const site = makeBaseSite({
      environmental: {
        ...makeBaseSite().environmental,
        floodRiskTier: 'high_100yr',
      },
    });
    const strict = evaluateHardConstraints(site, {
      requiredMw: 40,
      coolingStrategy: 'closed_loop_liquid',
      maxPermittingMonths: 24,
      strictFloodExclusion: true,
    });
    const relaxed = evaluateHardConstraints(site, {
      requiredMw: 40,
      coolingStrategy: 'closed_loop_liquid',
      maxPermittingMonths: 24,
      strictFloodExclusion: false,
    });
    expect(strict.blockers.some((b) => b.code === 'HIGH_FLOOD_RISK')).toBe(true);
    expect(relaxed.blockers.some((b) => b.code === 'HIGH_FLOOD_RISK')).toBe(false);
    expect(relaxed.warnings.some((w) => w.code === 'HIGH_FLOOD_RISK')).toBe(true);
  });

  it('flags prohibited zoning and insufficient grid capacity', () => {
    const base = makeBaseSite();
    const site = makeBaseSite({
      legal: { ...base.legal, zoningStatus: 'prohibited' },
      geographical: { ...base.geographical, availableGridMw: 25 },
    });
    const result = evaluateHardConstraints(site, {
      requiredMw: 80,
      coolingStrategy: 'closed_loop_liquid',
      maxPermittingMonths: 24,
      strictFloodExclusion: true,
    });
    expect(result.blockers.map((b) => b.code)).toEqual(
      expect.arrayContaining(['ZONING_PROHIBITED', 'INSUFFICIENT_GRID_MW']),
    );
  });

  it('disqualifies evaporative cooling on water-capped sites but allows closed-loop liquid', () => {
    const base = makeBaseSite();
    const site = makeBaseSite({
      legal: { ...base.legal, waterAllocationCapped: true },
    });

    const evap = evaluateHardConstraints(site, {
      requiredMw: 40,
      coolingStrategy: 'evaporative',
      maxPermittingMonths: 24,
      strictFloodExclusion: true,
    });
    const closedLoop = evaluateHardConstraints(site, {
      requiredMw: 40,
      coolingStrategy: 'closed_loop_liquid',
      maxPermittingMonths: 24,
      strictFloodExclusion: true,
    });

    expect(evap.blockers.some((b) => b.code === 'WATER_CAP_EVAPORATIVE')).toBe(true);
    expect(closedLoop.blockers.some((b) => b.code === 'WATER_CAP_EVAPORATIVE')).toBe(false);
    expect(closedLoop.warnings.some((w) => w.code === 'WATER_ALLOCATION_CAPPED')).toBe(true);
  });
});

describe('evaluateSite', () => {
  it('produces an Optimal tier for a strong unconstrained site', () => {
    const result = evaluateSite(makeBaseSite());
    expect(result.disqualified).toBe(false);
    expect(result.tier).toBe('Optimal');
    expect(result.compositeScore).toBeGreaterThanOrEqual(80);
    expect(result.compositeScore).toBeLessThanOrEqual(100);
    expect(result.strengths.length).toBeGreaterThan(0);
  });

  it('marks site Disqualified with compositeScore 0 when a hard blocker exists', () => {
    const base = makeBaseSite();
    const blocked = makeBaseSite({
      legal: { ...base.legal, zoningStatus: 'prohibited' },
    });
    const result = evaluateSite(blocked);
    expect(result.disqualified).toBe(true);
    expect(result.tier).toBe('Disqualified');
    expect(result.compositeScore).toBe(0);
    expect(result.rawWeightedScore).toBeGreaterThan(50);
  });

  it('reflects weight changes deterministically in composite score', () => {
    const base = makeBaseSite();
    const ecoWeakGeoStrong = makeBaseSite({
      environmental: {
        ...base.environmental,
        waterStressIndex: 4.5,
        renewableGridPct: 12,
        freeCoolingHoursYr: 800,
      },
      geographical: {
        ...base.geographical,
        availableGridMw: 300,
        ixpLatencyMs: 2,
        substationDistanceKm: 0.4,
      },
    });

    const geoHeavy = evaluateSite(ecoWeakGeoStrong, {
      weights: { environmental: 10, legal: 15, geographical: 65, community: 10 },
    });
    const envHeavy = evaluateSite(ecoWeakGeoStrong, {
      weights: { environmental: 70, legal: 10, geographical: 10, community: 10 },
    });

    expect(geoHeavy.compositeScore).toBeGreaterThan(envHeavy.compositeScore);
  });

  it('computes lower WUE for closed_loop_liquid than evaporative cooling', () => {
    const site = makeBaseSite();
    const closed = evaluateSite(site, {
      constraints: { coolingStrategy: 'closed_loop_liquid' },
    });
    const evap = evaluateSite(site, {
      constraints: { coolingStrategy: 'evaporative' },
    });
    expect(closed.estimatedWueLPerKwh).toBeLessThan(evap.estimatedWueLPerKwh);
  });
});

describe('SCORING_PRESETS', () => {
  it('provides four valid presets whose weights sum to 100', () => {
    expect(SCORING_PRESETS.length).toBe(4);
    for (const preset of SCORING_PRESETS) {
      const sum =
        preset.weights.environmental +
        preset.weights.legal +
        preset.weights.geographical +
        preset.weights.community;
      expect(sum).toBe(100);
    }
    expect(getPresetById('hyperscale-ai')?.id).toBe('hyperscale-ai');
    expect(getPresetById('nonexistent')).toBeUndefined();
  });
});
