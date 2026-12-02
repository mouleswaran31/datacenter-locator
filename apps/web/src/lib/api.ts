import type {
  CandidateSiteInput,
  CoolingStrategy,
  EvaluatedSite,
  EvaluationConstraints,
  IngestSiteRequest,
  OverlayLayerType,
  PillarName,
  ScoringPreset,
  SiteCitation,
  SiteEvaluationResult,
  WeightProfile,
} from '@datacenter/shared';

export interface OverlayLayer {
  id: string;
  layerType: OverlayLayerType;
  name: string;
  description: string;
  geojson: GeoJSON.GeoJsonObject;
}

export interface SourceRegistryEntry extends SiteCitation {
  siteId: string;
  siteName: string;
}

export interface SiteComparisonReport {
  sites: EvaluatedSite[];
  overallWinnerId: string;
  pillarWinners: Record<PillarName, string>;
  lowestPueSiteId: string;
  fastestPermitSiteId: string;
}

export interface SitesListMeta {
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
  regions: string[];
}

export interface SiteQueryParams {
  search?: string;
  region?: string;
  minMw?: number;
  excludeDisqualified?: boolean;
  preset?: string;
  weights?: WeightProfile;
  requiredMw?: number;
  coolingStrategy?: CoolingStrategy;
  strictFloodExclusion?: boolean;
  page?: number;
  per_page?: number;
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/$/, '');

export class ApiClientError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

async function requestJson<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  const body = (await response.json()) as {
    data?: T;
    error?: { code?: string; message?: string };
  };

  if (!response.ok || body.data === undefined) {
    throw new ApiClientError(
      response.status,
      body.error?.code ?? 'request_failed',
      body.error?.message ?? `Request failed with HTTP ${response.status}`,
    );
  }

  return body.data;
}

function buildSitesQueryString(params: SiteQueryParams): string {
  const qs = new URLSearchParams();
  if (params.search?.trim()) qs.set('search', params.search.trim());
  if (params.region && params.region !== 'all') qs.set('region', params.region);
  if (typeof params.minMw === 'number' && params.minMw > 0) {
    qs.set('minMw', String(params.minMw));
  }
  if (params.excludeDisqualified) qs.set('excludeDisqualified', 'true');
  if (params.preset) qs.set('preset', params.preset);
  if (params.weights) {
    qs.set('wEnv', String(params.weights.environmental));
    qs.set('wLegal', String(params.weights.legal));
    qs.set('wGeo', String(params.weights.geographical));
    qs.set('wComm', String(params.weights.community));
  }
  if (typeof params.requiredMw === 'number') {
    qs.set('requiredMw', String(params.requiredMw));
  }
  if (params.coolingStrategy) qs.set('coolingStrategy', params.coolingStrategy);
  if (typeof params.strictFloodExclusion === 'boolean') {
    qs.set('strictFloodExclusion', String(params.strictFloodExclusion));
  }
  qs.set('page', String(params.page ?? 1));
  qs.set('per_page', String(params.per_page ?? 50));
  return qs.toString();
}

export async function fetchSites(
  params: SiteQueryParams,
  signal?: AbortSignal,
): Promise<{ data: EvaluatedSite[]; meta: SitesListMeta }> {
  const qs = buildSitesQueryString(params);
  const response = await fetch(`${API_BASE}/api/v1/sites?${qs}`, { signal });
  const body = (await response.json()) as {
    data?: EvaluatedSite[];
    meta?: SitesListMeta;
    error?: { code?: string; message?: string };
  };

  if (!response.ok || !body.data || !body.meta) {
    throw new ApiClientError(
      response.status,
      body.error?.code ?? 'request_failed',
      body.error?.message ?? 'Failed to fetch sites',
    );
  }

  return { data: body.data, meta: body.meta };
}

export function fetchPresets(signal?: AbortSignal): Promise<ScoringPreset[]> {
  return requestJson<ScoringPreset[]>('/api/v1/presets', signal ? { signal } : undefined);
}

export function fetchLayers(signal?: AbortSignal): Promise<OverlayLayer[]> {
  return requestJson<OverlayLayer[]>('/api/v1/layers', signal ? { signal } : undefined);
}

export function evaluateCustomSite(
  site: CandidateSiteInput,
  weights?: WeightProfile,
  constraints?: Partial<EvaluationConstraints>,
): Promise<SiteEvaluationResult> {
  return requestJson<SiteEvaluationResult>('/api/v1/sites/evaluate', {
    method: 'POST',
    body: JSON.stringify({ site, weights, constraints }),
  });
}

export function compareSites(
  siteIds: string[],
  weights?: WeightProfile,
  constraints?: Partial<EvaluationConstraints>,
): Promise<SiteComparisonReport> {
  return requestJson<SiteComparisonReport>('/api/v1/sites/compare', {
    method: 'POST',
    body: JSON.stringify({ siteIds, weights, constraints }),
  });
}

export function fetchSources(pillar?: PillarName): Promise<SourceRegistryEntry[]> {
  const qs = pillar ? `?pillar=${encodeURIComponent(pillar)}` : '';
  return requestJson<SourceRegistryEntry[]>(`/api/v1/sources${qs}`);
}

export function ingestSite(payload: IngestSiteRequest): Promise<EvaluatedSite> {
  return requestJson<EvaluatedSite>('/api/v1/sources/ingest', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
