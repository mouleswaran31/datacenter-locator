import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createDatabase } from '../db/connection.js';
import { seedDatabase } from '../db/seed.js';
import { createApp } from '../app.js';

describe('API v1 Integration & Security Tests', () => {
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    const db = createDatabase(':memory:');
    seedDatabase(db);
    app = createApp({ db });
  });

  it('GET /api/v1/health returns 200 and security headers', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.totalSites).toBe(14);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['ratelimit'] ?? res.headers['ratelimit-limit']).toBeDefined();
  });

  it('GET /api/v1/sites supports pagination, filtering, and excludeDisqualified', async () => {
    const allRes = await request(app).get('/api/v1/sites?per_page=5&page=1');
    expect(allRes.status).toBe(200);
    expect(allRes.body.data.length).toBe(5);
    expect(allRes.body.meta).toEqual({
      total: 14,
      page: 1,
      per_page: 5,
      total_pages: 3,
      regions: ['Europe', 'India', 'Nordics', 'North America'],
    });
    expect(allRes.body.links.next).toContain('page=2');

    const filtered = await request(app).get(
      '/api/v1/sites?region=India&excludeDisqualified=true',
    );
    expect(filtered.status).toBe(200);
    expect(filtered.body.data.length).toBeGreaterThanOrEqual(3);
    expect(
      filtered.body.data.every(
        (item: { site: { region: string }; evaluation: { disqualified: boolean } }) =>
          item.site.region === 'India' && !item.evaluation.disqualified,
      ),
    ).toBe(true);
  });

  it('GET /api/v1/sites/:id returns evaluated site or 404', async () => {
    const found = await request(app).get('/api/v1/sites/site-lulea-node-north');
    expect(found.status).toBe(200);
    expect(found.body.data.site.name).toBe('Lulea Hydro Campus');
    expect(found.body.data.evaluation.tier).toBe('Optimal');

    const missing = await request(app).get('/api/v1/sites/nonexistent-id');
    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('not_found');
  });

  it('POST /api/v1/sites/evaluate evaluates custom payloads and validates invalid input with 422', async () => {
    const validRes = await request(app)
      .post('/api/v1/sites/evaluate')
      .send({
        site: {
          name: 'Custom Zaragoza Parcel',
          region: 'Europe',
          country: 'Spain',
          latitude: 41.6,
          longitude: -0.9,
          parcelAcres: 110,
          summary: 'Custom greenfield evaluation.',
          environmental: {
            waterStressIndex: 1.5,
            floodRiskTier: 'none',
            avgAmbientTempC: 15,
            freeCoolingHoursYr: 5100,
            renewableGridPct: 88,
            protectedAreaOverlap: false,
            protectedBufferKm: 12,
            seismicRiskIndex: 1.1,
            wildfireRiskTier: 'low',
          },
          legal: {
            zoningStatus: 'industrial_approved',
            eiaRequired: false,
            estPermittingMonths: 9,
            waterAllocationCapped: false,
            taxIncentiveZone: true,
            dataSovereigntyTier: 'aligned',
            regulatoryNotes: 'Industrial zone approved.',
          },
          geographical: {
            substationDistanceKm: 1.1,
            availableGridMw: 140,
            dualFeedRedundant: true,
            fiberDistanceKm: 0.9,
            ixpLatencyMs: 10,
            terrainSlopeDeg: 1.5,
            highwayAccessKm: 1.2,
          },
          community: {
            nearestResidentialKm: 4.0,
            communitySentimentScore: 82,
            resourceCompetitionRisk: 'low',
            skilledWorkforceIndex: 79,
            publicHearingRequired: false,
          },
        },
      });

    expect(validRes.status).toBe(200);
    expect(validRes.body.data.tier).toBe('Optimal');

    const invalidRes = await request(app)
      .post('/api/v1/sites/evaluate')
      .send({ site: { name: 'A' } });
    expect(invalidRes.status).toBe(422);
    expect(invalidRes.body.error.code).toBe('validation_error');
    expect(Array.isArray(invalidRes.body.error.details)).toBe(true);
  });

  it('POST /api/v1/sites/compare compares 2-4 sites and rejects invalid counts', async () => {
    const compareRes = await request(app)
      .post('/api/v1/sites/compare')
      .send({
        siteIds: ['site-lulea-node-north', 'site-navi-mumbai-mahape'],
      });
    expect(compareRes.status).toBe(200);
    expect(compareRes.body.data.sites.length).toBe(2);
    expect(compareRes.body.data.pillarWinners.environmental).toBe('site-lulea-node-north');

    const tooFew = await request(app)
      .post('/api/v1/sites/compare')
      .send({ siteIds: ['site-lulea-node-north'] });
    expect(tooFew.status).toBe(422);
  });

  it('GET /api/v1/layers and /api/v1/presets return spatial layers and scoring presets', async () => {
    const layers = await request(app).get('/api/v1/layers?type=flood');
    expect(layers.status).toBe(200);
    expect(layers.body.data.length).toBeGreaterThanOrEqual(1);

    const presets = await request(app).get('/api/v1/presets');
    expect(presets.status).toBe(200);
    expect(presets.body.data.length).toBe(4);
  });

  it('POST /api/v1/sources/ingest persists a new site with 201 and Location header', async () => {
    const ingestRes = await request(app)
      .post('/api/v1/sources/ingest')
      .send({
        name: 'Chennai Sriperumbudur Parcel',
        region: 'India',
        country: 'India',
        latitude: 12.97,
        longitude: 79.95,
        parcelAcres: 130,
        summary: 'SIPCOT electronics corridor parcel with 160 MW grid bay.',
        environmental: {
          waterStressIndex: 2.3,
          floodRiskTier: 'low',
          avgAmbientTempC: 28,
          freeCoolingHoursYr: 800,
          renewableGridPct: 60,
          protectedAreaOverlap: false,
          protectedBufferKm: 14,
          seismicRiskIndex: 1.9,
          wildfireRiskTier: 'low',
        },
        legal: {
          zoningStatus: 'industrial_approved',
          eiaRequired: false,
          estPermittingMonths: 11,
          waterAllocationCapped: true,
          taxIncentiveZone: true,
          dataSovereigntyTier: 'aligned',
          regulatoryNotes: 'SIPCOT pre-approved zone.',
        },
        geographical: {
          substationDistanceKm: 1.4,
          availableGridMw: 160,
          dualFeedRedundant: true,
          fiberDistanceKm: 0.8,
          ixpLatencyMs: 4.1,
          terrainSlopeDeg: 1.2,
          highwayAccessKm: 1.0,
        },
        community: {
          nearestResidentialKm: 3.1,
          communitySentimentScore: 78,
          resourceCompetitionRisk: 'low',
          skilledWorkforceIndex: 86,
          publicHearingRequired: false,
        },
        sourceRecord: {
          pillar: 'geographical',
          sourceName: 'TANTRANSCO Grid Portal',
          sourceType: 'Substation Capacity Notice',
          reliabilityTier: 'utility_filing',
          excerpt: '160 MW dual-feed bay confirmed at Sriperumbudur 230kV substation.',
        },
      });

    expect(ingestRes.status).toBe(201);
    expect(ingestRes.headers.location).toMatch(/^\/api\/v1\/sites\/site-/);
    expect(ingestRes.body.data.site.citations.length).toBe(1);
  });

  it('handles malformed JSON with 400 and does not leak stack traces', async () => {
    const res = await request(app)
      .post('/api/v1/sites/evaluate')
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('invalid_json');
    expect(JSON.stringify(res.body)).not.toContain('SyntaxError');
  });
});
