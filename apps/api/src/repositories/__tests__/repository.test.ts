import { beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseSync } from 'node:sqlite';
import { createDatabase } from '../../db/connection.js';
import { seedDatabase } from '../../db/seed.js';
import { SqliteSiteRepository } from '../siteRepository.js';
import { SqliteLayerRepository } from '../layerRepository.js';
import { SqliteSourceRepository } from '../sourceRepository.js';

describe('SQLite Repositories & Seeder', () => {
  let db: DatabaseSync;
  let siteRepo: SqliteSiteRepository;
  let layerRepo: SqliteLayerRepository;
  let sourceRepo: SqliteSourceRepository;

  beforeEach(() => {
    db = createDatabase(':memory:');
    seedDatabase(db);
    siteRepo = new SqliteSiteRepository(db);
    layerRepo = new SqliteLayerRepository(db);
    sourceRepo = new SqliteSourceRepository(db);
  });

  it('seeds 14 diverse sites and remains idempotent across repeated runs', () => {
    seedDatabase(db);
    const sites = siteRepo.findAll();
    expect(sites.length).toBe(14);
    for (const site of sites) {
      expect(site.citations.length).toBeGreaterThanOrEqual(4);
    }
  });

  it('filters sites safely by search and region without SQL injection', () => {
    const injected = siteRepo.findAll({ search: "' OR '1'='1" });
    expect(injected).toEqual([]);

    const nordics = siteRepo.findAll({ region: 'Nordics' });
    expect(nordics.length).toBeGreaterThanOrEqual(1);
    expect(nordics.every((s) => s.region === 'Nordics')).toBe(true);
  });

  it('fetches a single site by id and returns null for unknown id', () => {
    const sites = siteRepo.findAll();
    const first = sites[0];
    expect(first).toBeDefined();
    const found = siteRepo.findById(first!.id);
    expect(found?.id).toBe(first!.id);
    expect(siteRepo.findById('does-not-exist')).toBeNull();
  });

  it('creates a site with all 4 profiles and citation atomically', () => {
    const created = siteRepo.createSiteWithProfiles({
      name: 'Pune Chakan Phase IV',
      region: 'India',
      country: 'India',
      latitude: 18.76,
      longitude: 73.86,
      parcelAcres: 95,
      summary: 'MIDC industrial tech parcel with dual 220kV feeds.',
      environmental: {
        waterStressIndex: 2.1,
        floodRiskTier: 'low',
        avgAmbientTempC: 24,
        freeCoolingHoursYr: 2800,
        renewableGridPct: 64,
        protectedAreaOverlap: false,
        protectedBufferKm: 15,
        seismicRiskIndex: 2.4,
        wildfireRiskTier: 'low',
      },
      legal: {
        zoningStatus: 'industrial_approved',
        eiaRequired: false,
        estPermittingMonths: 10,
        waterAllocationCapped: false,
        taxIncentiveZone: true,
        dataSovereigntyTier: 'aligned',
        regulatoryNotes: 'Maharashtra IT/ITES policy fast-track eligible.',
      },
      geographical: {
        substationDistanceKm: 1.8,
        availableGridMw: 140,
        dualFeedRedundant: true,
        fiberDistanceKm: 1.1,
        ixpLatencyMs: 9,
        terrainSlopeDeg: 2.5,
        highwayAccessKm: 1.5,
      },
      community: {
        nearestResidentialKm: 3.8,
        communitySentimentScore: 79,
        resourceCompetitionRisk: 'low',
        skilledWorkforceIndex: 88,
        publicHearingRequired: false,
      },
      citations: [
        {
          pillar: 'legal',
          sourceName: 'MIDC Industrial Land Registry',
          sourceType: 'Zoning Gazette',
          reliabilityTier: 'primary_agency',
          verifiedAt: '2026-10-12',
          excerpt: 'Plot designated under IT/ITES hyperscale corridor.',
        },
      ],
    });

    expect(created.id).toBeTruthy();
    expect(created.citations.length).toBe(1);
    expect(siteRepo.findById(created.id)?.name).toBe('Pune Chakan Phase IV');
  });

  it('returns GeoJSON overlay layers and filters by type', () => {
    const allLayers = layerRepo.findAll();
    expect(allLayers.length).toBeGreaterThanOrEqual(5);

    const powerLayers = layerRepo.findAll('power');
    expect(powerLayers.length).toBeGreaterThanOrEqual(1);
    expect(powerLayers.every((l) => l.layerType === 'power')).toBe(true);
  });

  it('summarizes verified data sources across all four pillars', () => {
    const registry = sourceRepo.listCitations();
    expect(registry.length).toBeGreaterThanOrEqual(56);
    const pillars = new Set(registry.map((c) => c.pillar));
    expect(pillars).toEqual(new Set(['environmental', 'legal', 'geographical', 'community']));
  });
});
