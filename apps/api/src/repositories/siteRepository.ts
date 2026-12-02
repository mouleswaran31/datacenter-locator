import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import crypto from 'node:crypto';
import type {
  CandidateSite,
  CandidateSiteInput,
  CommunityProfile,
  EnvironmentalProfile,
  LegalProfile,
  SiteCitation,
} from '@datacenter/shared';

export interface SiteRepositoryFilter {
  search?: string;
  region?: string;
  minMw?: number;
}

export interface SiteRepository {
  findAll(filters?: SiteRepositoryFilter): CandidateSite[];
  findById(id: string): CandidateSite | null;
  findByIds(ids: string[]): CandidateSite[];
  createSiteWithProfiles(input: CandidateSiteInput): CandidateSite;
}

interface JoinedSiteRow {
  id: string;
  slug: string;
  name: string;
  region: string;
  country: string;
  latitude: number;
  longitude: number;
  parcel_acres: number;
  summary: string;
  created_at: string;
  updated_at: string;
  water_stress_index: number;
  flood_risk_tier: EnvironmentalProfile['floodRiskTier'];
  avg_ambient_temp_c: number;
  free_cooling_hours_yr: number;
  renewable_grid_pct: number;
  protected_area_overlap: number;
  protected_buffer_km: number;
  seismic_risk_index: number;
  wildfire_risk_tier: EnvironmentalProfile['wildfireRiskTier'];
  zoning_status: LegalProfile['zoningStatus'];
  eia_required: number;
  est_permitting_months: number;
  water_allocation_capped: number;
  tax_incentive_zone: number;
  data_sovereignty_tier: LegalProfile['dataSovereigntyTier'];
  regulatory_notes: string;
  substation_distance_km: number;
  available_grid_mw: number;
  dual_feed_redundant: number;
  fiber_distance_km: number;
  ixp_latency_ms: number;
  terrain_slope_deg: number;
  highway_access_km: number;
  nearest_residential_km: number;
  community_sentiment_score: number;
  resource_competition_risk: CommunityProfile['resourceCompetitionRisk'];
  skilled_workforce_index: number;
  public_hearing_required: number;
}

interface CitationRow {
  id: string;
  site_id: string;
  pillar: SiteCitation['pillar'];
  source_name: string;
  source_type: string;
  reliability_tier: SiteCitation['reliabilityTier'];
  verified_at: string;
  excerpt: string;
}

const BASE_JOIN_SQL = `
  SELECT
    s.id, s.slug, s.name, s.region, s.country, s.latitude, s.longitude,
    s.parcel_acres, s.summary, s.created_at, s.updated_at,
    e.water_stress_index, e.flood_risk_tier, e.avg_ambient_temp_c,
    e.free_cooling_hours_yr, e.renewable_grid_pct, e.protected_area_overlap,
    e.protected_buffer_km, e.seismic_risk_index, e.wildfire_risk_tier,
    l.zoning_status, l.eia_required, l.est_permitting_months,
    l.water_allocation_capped, l.tax_incentive_zone, l.data_sovereignty_tier,
    l.regulatory_notes,
    g.substation_distance_km, g.available_grid_mw, g.dual_feed_redundant,
    g.fiber_distance_km, g.ixp_latency_ms, g.terrain_slope_deg, g.highway_access_km,
    c.nearest_residential_km, c.community_sentiment_score,
    c.resource_competition_risk, c.skilled_workforce_index, c.public_hearing_required
  FROM sites s
  INNER JOIN environmental_profiles e ON e.site_id = s.id
  INNER JOIN legal_profiles l ON l.site_id = s.id
  INNER JOIN geographical_profiles g ON g.site_id = s.id
  INNER JOIN community_profiles c ON c.site_id = s.id
`;

function mapRowToSite(row: JoinedSiteRow, citations: SiteCitation[]): CandidateSite {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    region: row.region,
    country: row.country,
    latitude: row.latitude,
    longitude: row.longitude,
    parcelAcres: row.parcel_acres,
    summary: row.summary,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    environmental: {
      waterStressIndex: row.water_stress_index,
      floodRiskTier: row.flood_risk_tier,
      avgAmbientTempC: row.avg_ambient_temp_c,
      freeCoolingHoursYr: row.free_cooling_hours_yr,
      renewableGridPct: row.renewable_grid_pct,
      protectedAreaOverlap: row.protected_area_overlap === 1,
      protectedBufferKm: row.protected_buffer_km,
      seismicRiskIndex: row.seismic_risk_index,
      wildfireRiskTier: row.wildfire_risk_tier,
    },
    legal: {
      zoningStatus: row.zoning_status,
      eiaRequired: row.eia_required === 1,
      estPermittingMonths: row.est_permitting_months,
      waterAllocationCapped: row.water_allocation_capped === 1,
      taxIncentiveZone: row.tax_incentive_zone === 1,
      dataSovereigntyTier: row.data_sovereignty_tier,
      regulatoryNotes: row.regulatory_notes,
    },
    geographical: {
      substationDistanceKm: row.substation_distance_km,
      availableGridMw: row.available_grid_mw,
      dualFeedRedundant: row.dual_feed_redundant === 1,
      fiberDistanceKm: row.fiber_distance_km,
      ixpLatencyMs: row.ixp_latency_ms,
      terrainSlopeDeg: row.terrain_slope_deg,
      highwayAccessKm: row.highway_access_km,
    },
    community: {
      nearestResidentialKm: row.nearest_residential_km,
      communitySentimentScore: row.community_sentiment_score,
      resourceCompetitionRisk: row.resource_competition_risk,
      skilledWorkforceIndex: row.skilled_workforce_index,
      publicHearingRequired: row.public_hearing_required === 1,
    },
    citations,
  };
}

function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const suffix = crypto.randomBytes(3).toString('hex');
  return `${base || 'site'}-${suffix}`;
}

export class SqliteSiteRepository implements SiteRepository {
  constructor(private readonly db: DatabaseSync) {}

  private loadCitationsBySiteIds(siteIds: string[]): Map<string, SiteCitation[]> {
    const map = new Map<string, SiteCitation[]>();
    if (siteIds.length === 0) {
      return map;
    }

    const placeholders = siteIds.map(() => '?').join(', ');
    const stmt = this.db.prepare(
      `SELECT id, site_id, pillar, source_name, source_type, reliability_tier, verified_at, excerpt
       FROM site_citations
       WHERE site_id IN (${placeholders})
       ORDER BY verified_at DESC`,
    );
    const rows = stmt.all(...siteIds) as unknown as CitationRow[];

    for (const row of rows) {
      const list = map.get(row.site_id) ?? [];
      list.push({
        id: row.id,
        pillar: row.pillar,
        sourceName: row.source_name,
        sourceType: row.source_type,
        reliabilityTier: row.reliability_tier,
        verifiedAt: row.verified_at,
        excerpt: row.excerpt,
      });
      map.set(row.site_id, list);
    }

    return map;
  }

  findAll(filters?: SiteRepositoryFilter): CandidateSite[] {
    const clauses: string[] = [];
    const params: SQLInputValue[] = [];

    if (filters?.region && filters.region !== 'all') {
      clauses.push('s.region = ?');
      params.push(filters.region);
    }

    if (typeof filters?.minMw === 'number') {
      clauses.push('g.available_grid_mw >= ?');
      params.push(filters.minMw);
    }

    if (filters?.search && filters.search.trim().length > 0) {
      const term = `%${filters.search.trim()}%`;
      clauses.push('(s.name LIKE ? OR s.region LIKE ? OR s.country LIKE ? OR s.summary LIKE ?)');
      params.push(term, term, term, term);
    }

    const whereSql = clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '';
    const stmt = this.db.prepare(`${BASE_JOIN_SQL} ${whereSql} ORDER BY s.name ASC`);
    const rows = stmt.all(...params) as unknown as JoinedSiteRow[];
    const citationMap = this.loadCitationsBySiteIds(rows.map((r) => r.id));

    return rows.map((row) => mapRowToSite(row, citationMap.get(row.id) ?? []));
  }

  findById(id: string): CandidateSite | null {
    const stmt = this.db.prepare(`${BASE_JOIN_SQL} WHERE s.id = ? LIMIT 1`);
    const row = stmt.get(id) as unknown as JoinedSiteRow | undefined;
    if (!row) {
      return null;
    }
    const citationMap = this.loadCitationsBySiteIds([row.id]);
    return mapRowToSite(row, citationMap.get(row.id) ?? []);
  }

  findByIds(ids: string[]): CandidateSite[] {
    if (ids.length === 0) {
      return [];
    }
    const placeholders = ids.map(() => '?').join(', ');
    const stmt = this.db.prepare(`${BASE_JOIN_SQL} WHERE s.id IN (${placeholders})`);
    const rows = stmt.all(...ids) as unknown as JoinedSiteRow[];
    const citationMap = this.loadCitationsBySiteIds(rows.map((r) => r.id));
    return rows.map((row) => mapRowToSite(row, citationMap.get(row.id) ?? []));
  }

  createSiteWithProfiles(input: CandidateSiteInput): CandidateSite {
    const siteId = `site-${crypto.randomUUID()}`;
    const slug = slugify(input.name);
    const now = new Date().toISOString();

    this.db.exec('BEGIN IMMEDIATE;');
    try {
      this.db
        .prepare(
          `INSERT INTO sites (id, slug, name, region, country, latitude, longitude, parcel_acres, summary, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          siteId,
          slug,
          input.name,
          input.region,
          input.country,
          input.latitude,
          input.longitude,
          input.parcelAcres,
          input.summary,
          now,
          now,
        );

      const e = input.environmental;
      this.db
        .prepare(
          `INSERT INTO environmental_profiles (
             site_id, water_stress_index, flood_risk_tier, avg_ambient_temp_c,
             free_cooling_hours_yr, renewable_grid_pct, protected_area_overlap,
             protected_buffer_km, seismic_risk_index, wildfire_risk_tier
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          siteId,
          e.waterStressIndex,
          e.floodRiskTier,
          e.avgAmbientTempC,
          e.freeCoolingHoursYr,
          e.renewableGridPct,
          e.protectedAreaOverlap ? 1 : 0,
          e.protectedBufferKm,
          e.seismicRiskIndex,
          e.wildfireRiskTier,
        );

      const l = input.legal;
      this.db
        .prepare(
          `INSERT INTO legal_profiles (
             site_id, zoning_status, eia_required, est_permitting_months,
             water_allocation_capped, tax_incentive_zone, data_sovereignty_tier, regulatory_notes
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          siteId,
          l.zoningStatus,
          l.eiaRequired ? 1 : 0,
          l.estPermittingMonths,
          l.waterAllocationCapped ? 1 : 0,
          l.taxIncentiveZone ? 1 : 0,
          l.dataSovereigntyTier,
          l.regulatoryNotes,
        );

      const g = input.geographical;
      this.db
        .prepare(
          `INSERT INTO geographical_profiles (
             site_id, substation_distance_km, available_grid_mw, dual_feed_redundant,
             fiber_distance_km, ixp_latency_ms, terrain_slope_deg, highway_access_km
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          siteId,
          g.substationDistanceKm,
          g.availableGridMw,
          g.dualFeedRedundant ? 1 : 0,
          g.fiberDistanceKm,
          g.ixpLatencyMs,
          g.terrainSlopeDeg,
          g.highwayAccessKm,
        );

      const c = input.community;
      this.db
        .prepare(
          `INSERT INTO community_profiles (
             site_id, nearest_residential_km, community_sentiment_score,
             resource_competition_risk, skilled_workforce_index, public_hearing_required
           ) VALUES (?, ?, ?, ?, ?, ?)`,
        )
        .run(
          siteId,
          c.nearestResidentialKm,
          c.communitySentimentScore,
          c.resourceCompetitionRisk,
          c.skilledWorkforceIndex,
          c.publicHearingRequired ? 1 : 0,
        );

      const insertCitation = this.db.prepare(
        `INSERT INTO site_citations (
           id, site_id, pillar, source_name, source_type, reliability_tier, verified_at, excerpt
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      );

      for (const cit of input.citations ?? []) {
        insertCitation.run(
          `cit-${crypto.randomUUID()}`,
          siteId,
          cit.pillar,
          cit.sourceName,
          cit.sourceType,
          cit.reliabilityTier,
          cit.verifiedAt,
          cit.excerpt,
        );
      }

      this.db.exec('COMMIT;');
    } catch (error) {
      this.db.exec('ROLLBACK;');
      throw error;
    }

    const created = this.findById(siteId);
    if (!created) {
      throw new Error('Failed to load newly created site');
    }
    return created;
  }
}
