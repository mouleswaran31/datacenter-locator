export const SCHEMA_SQL = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS sites (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  region TEXT NOT NULL,
  country TEXT NOT NULL,
  latitude REAL NOT NULL,
  longitude REAL NOT NULL,
  parcel_acres REAL NOT NULL,
  summary TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sites_region ON sites(region);
CREATE INDEX IF NOT EXISTS idx_sites_country ON sites(country);

CREATE TABLE IF NOT EXISTS environmental_profiles (
  site_id TEXT PRIMARY KEY REFERENCES sites(id) ON DELETE CASCADE,
  water_stress_index REAL NOT NULL,
  flood_risk_tier TEXT NOT NULL,
  avg_ambient_temp_c REAL NOT NULL,
  free_cooling_hours_yr INTEGER NOT NULL,
  renewable_grid_pct REAL NOT NULL,
  protected_area_overlap INTEGER NOT NULL,
  protected_buffer_km REAL NOT NULL,
  seismic_risk_index REAL NOT NULL,
  wildfire_risk_tier TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS legal_profiles (
  site_id TEXT PRIMARY KEY REFERENCES sites(id) ON DELETE CASCADE,
  zoning_status TEXT NOT NULL,
  eia_required INTEGER NOT NULL,
  est_permitting_months INTEGER NOT NULL,
  water_allocation_capped INTEGER NOT NULL,
  tax_incentive_zone INTEGER NOT NULL,
  data_sovereignty_tier TEXT NOT NULL,
  regulatory_notes TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS geographical_profiles (
  site_id TEXT PRIMARY KEY REFERENCES sites(id) ON DELETE CASCADE,
  substation_distance_km REAL NOT NULL,
  available_grid_mw REAL NOT NULL,
  dual_feed_redundant INTEGER NOT NULL,
  fiber_distance_km REAL NOT NULL,
  ixp_latency_ms REAL NOT NULL,
  terrain_slope_deg REAL NOT NULL,
  highway_access_km REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS community_profiles (
  site_id TEXT PRIMARY KEY REFERENCES sites(id) ON DELETE CASCADE,
  nearest_residential_km REAL NOT NULL,
  community_sentiment_score REAL NOT NULL,
  resource_competition_risk TEXT NOT NULL,
  skilled_workforce_index REAL NOT NULL,
  public_hearing_required INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS site_citations (
  id TEXT PRIMARY KEY,
  site_id TEXT NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
  pillar TEXT NOT NULL,
  source_name TEXT NOT NULL,
  source_type TEXT NOT NULL,
  reliability_tier TEXT NOT NULL,
  verified_at TEXT NOT NULL,
  excerpt TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_citations_site_id ON site_citations(site_id);
CREATE INDEX IF NOT EXISTS idx_citations_pillar ON site_citations(pillar);

CREATE TABLE IF NOT EXISTS overlay_layers (
  id TEXT PRIMARY KEY,
  layer_type TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  geojson TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_overlay_layers_type ON overlay_layers(layer_type);
`;
