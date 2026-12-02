import { describe, expect, it } from 'vitest';
import { buildComparisonMarkdown, sanitizeCellText } from '../lib/exportReport.js';
import { evaluateSite } from '@datacenter/shared';

describe('exportReport sanitization & formatting', () => {
  it('neutralizes spreadsheet formula prefixes and strips newlines/pipes', () => {
    expect(sanitizeCellText('=SUM(A1:A2)')).toBe("'=SUM(A1:A2)");
    expect(sanitizeCellText('+cmd|calc')).toBe("'+cmd calc");
    expect(sanitizeCellText('Site | Alpha\nLine2')).toBe('Site Alpha Line2');
  });

  it('builds a markdown due-diligence brief with citations and metrics', () => {
    const base = {
      id: 'site-1',
      slug: 'site-1',
      name: 'Alpha Park',
      region: 'Nordics',
      country: 'Sweden',
      latitude: 65.5,
      longitude: 22.1,
      parcelAcres: 150,
      summary: 'Hydro campus',
      createdAt: '2026-01-01',
      updatedAt: '2026-01-01',
      environmental: {
        waterStressIndex: 0.4,
        floodRiskTier: 'none' as const,
        avgAmbientTempC: 4,
        freeCoolingHoursYr: 8000,
        renewableGridPct: 98,
        protectedAreaOverlap: false,
        protectedBufferKm: 20,
        seismicRiskIndex: 0.5,
        wildfireRiskTier: 'low' as const,
      },
      legal: {
        zoningStatus: 'industrial_approved' as const,
        eiaRequired: false,
        estPermittingMonths: 7,
        waterAllocationCapped: false,
        taxIncentiveZone: true,
        dataSovereigntyTier: 'aligned' as const,
        regulatoryNotes: 'Approved.',
      },
      geographical: {
        substationDistanceKm: 1,
        availableGridMw: 200,
        dualFeedRedundant: true,
        fiberDistanceKm: 1,
        ixpLatencyMs: 12,
        terrainSlopeDeg: 1.5,
        highwayAccessKm: 1,
      },
      community: {
        nearestResidentialKm: 4,
        communitySentimentScore: 90,
        resourceCompetitionRisk: 'low' as const,
        skilledWorkforceIndex: 80,
        publicHearingRequired: false,
      },
      citations: [
        {
          id: 'c1',
          pillar: 'legal' as const,
          sourceName: 'Municipal Gazette',
          sourceType: 'Zoning',
          reliabilityTier: 'primary_agency' as const,
          verifiedAt: '2026-10-01',
          excerpt: 'Approved industrial parcel.',
        },
      ],
    };

    const md = buildComparisonMarkdown({
      sites: [
        { site: base, evaluation: evaluateSite(base) },
        { site: { ...base, id: 'site-2', name: 'Beta Park' }, evaluation: evaluateSite(base) },
      ],
      overallWinnerId: 'site-1',
      pillarWinners: {
        environmental: 'site-1',
        legal: 'site-1',
        geographical: 'site-1',
        community: 'site-1',
      },
      lowestPueSiteId: 'site-1',
      fastestPermitSiteId: 'site-1',
    });

    expect(md).toContain('# Data Centre Site Selection Due-Diligence Brief');
    expect(md).toContain('Alpha Park');
    expect(md).toContain('Municipal Gazette');
  });
});
