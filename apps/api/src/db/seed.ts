import type { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import { SEED_OVERLAY_LAYERS, SEED_SITES } from './seedData.js';

export function seedDatabase(db: DatabaseSync): void {
  const existingCountRow = db
    .prepare('SELECT COUNT(*) as count FROM sites')
    .get() as unknown as { count: number };

  if (existingCountRow.count > 0) {
    return;
  }

  const now = new Date().toISOString();
  db.exec('BEGIN IMMEDIATE;');
  try {
    const insertSite = db.prepare(
      `INSERT INTO sites (id, slug, name, region, country, latitude, longitude, parcel_acres, summary, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertEnv = db.prepare(
      `INSERT INTO environmental_profiles (
         site_id, water_stress_index, flood_risk_tier, avg_ambient_temp_c,
         free_cooling_hours_yr, renewable_grid_pct, protected_area_overlap,
         protected_buffer_km, seismic_risk_index, wildfire_risk_tier
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertLegal = db.prepare(
      `INSERT INTO legal_profiles (
         site_id, zoning_status, eia_required, est_permitting_months,
         water_allocation_capped, tax_incentive_zone, data_sovereignty_tier, regulatory_notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertGeo = db.prepare(
      `INSERT INTO geographical_profiles (
         site_id, substation_distance_km, available_grid_mw, dual_feed_redundant,
         fiber_distance_km, ixp_latency_ms, terrain_slope_deg, highway_access_km
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    const insertComm = db.prepare(
      `INSERT INTO community_profiles (
         site_id, nearest_residential_km, community_sentiment_score,
         resource_competition_risk, skilled_workforce_index, public_hearing_required
       ) VALUES (?, ?, ?, ?, ?, ?)`,
    );
    const insertCit = db.prepare(
      `INSERT INTO site_citations (
         id, site_id, pillar, source_name, source_type, reliability_tier, verified_at, excerpt
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const entry of SEED_SITES) {
      const s = entry.data;
      insertSite.run(
        entry.id,
        entry.slug,
        s.name,
        s.region,
        s.country,
        s.latitude,
        s.longitude,
        s.parcelAcres,
        s.summary,
        now,
        now,
      );

      insertEnv.run(
        entry.id,
        s.environmental.waterStressIndex,
        s.environmental.floodRiskTier,
        s.environmental.avgAmbientTempC,
        s.environmental.freeCoolingHoursYr,
        s.environmental.renewableGridPct,
        s.environmental.protectedAreaOverlap ? 1 : 0,
        s.environmental.protectedBufferKm,
        s.environmental.seismicRiskIndex,
        s.environmental.wildfireRiskTier,
      );

      insertLegal.run(
        entry.id,
        s.legal.zoningStatus,
        s.legal.eiaRequired ? 1 : 0,
        s.legal.estPermittingMonths,
        s.legal.waterAllocationCapped ? 1 : 0,
        s.legal.taxIncentiveZone ? 1 : 0,
        s.legal.dataSovereigntyTier,
        s.legal.regulatoryNotes,
      );

      insertGeo.run(
        entry.id,
        s.geographical.substationDistanceKm,
        s.geographical.availableGridMw,
        s.geographical.dualFeedRedundant ? 1 : 0,
        s.geographical.fiberDistanceKm,
        s.geographical.ixpLatencyMs,
        s.geographical.terrainSlopeDeg,
        s.geographical.highwayAccessKm,
      );

      insertComm.run(
        entry.id,
        s.community.nearestResidentialKm,
        s.community.communitySentimentScore,
        s.community.resourceCompetitionRisk,
        s.community.skilledWorkforceIndex,
        s.community.publicHearingRequired ? 1 : 0,
      );

      for (const cit of s.citations ?? []) {
        insertCit.run(
          `cit-${crypto.randomUUID()}`,
          entry.id,
          cit.pillar,
          cit.sourceName,
          cit.sourceType,
          cit.reliabilityTier,
          cit.verifiedAt,
          cit.excerpt,
        );
      }
    }

    const insertLayer = db.prepare(
      `INSERT OR IGNORE INTO overlay_layers (id, layer_type, name, description, geojson)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (const layer of SEED_OVERLAY_LAYERS) {
      insertLayer.run(
        layer.id,
        layer.layerType,
        layer.name,
        layer.description,
        JSON.stringify(layer.geojson),
      );
    }

    db.exec('COMMIT;');
  } catch (error) {
    db.exec('ROLLBACK;');
    throw error;
  }
}
