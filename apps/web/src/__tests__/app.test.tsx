import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { SCORING_PRESETS, evaluateSite } from '@datacenter/shared';
import { App } from '../App.js';

vi.mock('react-leaflet', () => ({
  MapContainer: ({ children }: { children: ReactNode }) => (
    <div data-testid="mock-map">{children}</div>
  ),
  TileLayer: () => null,
  GeoJSON: () => null,
  Marker: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Popup: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useMap: () => ({
    getZoom: () => 4,
    setView: vi.fn(),
  }),
}));

const SITE_A = {
  id: 'site-a',
  slug: 'site-a',
  name: 'Lulea Hydro Campus',
  region: 'Nordics',
  country: 'Sweden',
  latitude: 65.58,
  longitude: 22.15,
  parcelAcres: 185,
  summary: 'Sub-arctic hydro industrial park.',
  createdAt: '2026-10-01',
  updatedAt: '2026-10-01',
  environmental: {
    waterStressIndex: 0.3,
    floodRiskTier: 'none' as const,
    avgAmbientTempC: 3,
    freeCoolingHoursYr: 8300,
    renewableGridPct: 99,
    protectedAreaOverlap: false,
    protectedBufferKm: 24,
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
    regulatoryNotes: 'Fast-track zoning.',
  },
  geographical: {
    substationDistanceKm: 1.1,
    availableGridMw: 240,
    dualFeedRedundant: true,
    fiberDistanceKm: 1.4,
    ixpLatencyMs: 14,
    terrainSlopeDeg: 1.8,
    highwayAccessKm: 2.0,
  },
  community: {
    nearestResidentialKm: 5.2,
    communitySentimentScore: 91,
    resourceCompetitionRisk: 'low' as const,
    skilledWorkforceIndex: 78,
    publicHearingRequired: false,
  },
  citations: [
    {
      id: 'cit-1',
      pillar: 'environmental' as const,
      sourceName: 'SMHI Climate Atlas',
      sourceType: 'Dataset',
      reliabilityTier: 'primary_agency' as const,
      verifiedAt: '2026-09-14',
      excerpt: '8,300 free cooling hours annually.',
    },
  ],
};

const SITE_B = {
  ...SITE_A,
  id: 'site-b',
  slug: 'site-b',
  name: 'Kochi Wetland Plot',
  region: 'India',
  country: 'India',
  environmental: {
    ...SITE_A.environmental,
    protectedAreaOverlap: true,
    protectedBufferKm: 0,
  },
};

describe('GridAtlas Frontend Application', () => {
  beforeEach(() => {
    const evalA = evaluateSite(SITE_A);
    const evalB = evaluateSite(SITE_B);

    if (!URL.createObjectURL) {
      URL.createObjectURL = vi.fn(() => 'blob:mock');
    } else {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = vi.fn();
    } else {
      vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    }

    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/api/v1/presets')) {
          return new Response(JSON.stringify({ data: SCORING_PRESETS }), { status: 200 });
        }
        if (url.includes('/api/v1/layers')) {
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: 'l1',
                  layerType: 'power',
                  name: 'Grid',
                  description: 'Grid line',
                  geojson: { type: 'FeatureCollection', features: [] },
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/v1/sources/ingest') && init?.method === 'POST') {
          return new Response(
            JSON.stringify({ data: { site: SITE_A, evaluation: evalA } }),
            { status: 201 },
          );
        }
        if (url.includes('/api/v1/sources')) {
          return new Response(
            JSON.stringify({
              data: [
                {
                  id: 'cit-1',
                  siteId: 'site-a',
                  siteName: 'Lulea Hydro Campus',
                  pillar: 'environmental',
                  sourceName: 'SMHI Climate Atlas',
                  sourceType: 'Dataset',
                  reliabilityTier: 'primary_agency',
                  verifiedAt: '2026-09-14',
                  excerpt: '8,300 free cooling hours annually.',
                },
              ],
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/v1/sites/compare')) {
          return new Response(
            JSON.stringify({
              data: {
                sites: [
                  { site: SITE_A, evaluation: evalA },
                  { site: SITE_B, evaluation: evalB },
                ],
                overallWinnerId: 'site-a',
                pillarWinners: {
                  environmental: 'site-a',
                  legal: 'site-a',
                  geographical: 'site-a',
                  community: 'site-a',
                },
                lowestPueSiteId: 'site-a',
                fastestPermitSiteId: 'site-a',
              },
            }),
            { status: 200 },
          );
        }
        if (url.includes('/api/v1/sites/evaluate') && init?.method === 'POST') {
          return new Response(JSON.stringify({ data: evalA }), { status: 200 });
        }
        if (url.includes('/api/v1/sites')) {
          return new Response(
            JSON.stringify({
              data: [
                { site: SITE_A, evaluation: evalA },
                { site: SITE_B, evaluation: evalB },
              ],
              meta: {
                total: 2,
                page: 1,
                per_page: 50,
                total_pages: 1,
                regions: ['India', 'Nordics'],
              },
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify({ data: [] }), { status: 200 });
      }),
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders candidate sites, selects a disqualified site, and switches to citations tab', async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.getByText('Ranked Locations (2)')).toBeInTheDocument();
    });

    const kochiBtn = screen.getByRole('button', { name: /Kochi Wetland Plot/i });
    fireEvent.click(kochiBtn);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Protected Habitat / Conservation Overlap',
    );

    const citationsTab = screen.getByRole('tab', { name: 'Citations' });
    fireEvent.click(citationsTab);
    expect(screen.getByText('SMHI Climate Atlas')).toBeInTheDocument();
  });

  it('supports filters, preset switching, weight sliders, layer toggles, and comparison export', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Ranked Locations (2)')).toBeInTheDocument();
    });

    fireEvent.change(screen.getByLabelText('Profile'), {
      target: { value: 'hyperscale-ai' },
    });
    fireEvent.change(screen.getByLabelText(/Search Location/i), {
      target: { value: 'Lulea' },
    });
    fireEvent.change(screen.getByLabelText('Region'), {
      target: { value: 'Nordics' },
    });
    fireEvent.change(screen.getByLabelText(/Required Power/i), {
      target: { value: '100' },
    });
    fireEvent.change(screen.getByLabelText('Cooling Design'), {
      target: { value: 'air_economizer' },
    });
    fireEvent.click(screen.getByLabelText('Hide Disqualified'));
    fireEvent.click(screen.getByLabelText('Strict 100yr Flood Gate'));

    const powerLayerBtn = screen.getByRole('button', { name: 'Power Grid' });
    expect(powerLayerBtn).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(powerLayerBtn);
    expect(powerLayerBtn).toHaveAttribute('aria-pressed', 'false');

    fireEvent.click(screen.getByRole('button', { name: /Weights & Gates/i }));
    const envSlider = screen.getByRole('slider', { name: 'Environmental' });
    fireEvent.change(envSlider, { target: { value: '50' } });

    const checkboxes = screen.getAllByRole('checkbox', { name: 'Compare' });
    fireEvent.click(checkboxes[0]!);
    fireEvent.click(checkboxes[1]!);

    const compareBtn = screen.getByRole('button', { name: /Compare 2 selected sites/i });
    expect(compareBtn).not.toBeDisabled();
    fireEvent.click(compareBtn);

    const dialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(dialog).toHaveTextContent('Top Overall Score');
    });

    fireEvent.click(screen.getByRole('button', { name: /Export Markdown Brief/i }));
    fireEvent.click(screen.getByRole('button', { name: /Export JSON/i }));
    expect(URL.createObjectURL).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(dialog, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('validates custom evaluator form and displays MCDA score result', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Ranked Locations (2)')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /Evaluate Location/i }));
    const nameInput = screen.getByLabelText(/Site Name/i);
    fireEvent.change(nameInput, { target: { value: 'A' } });
    fireEvent.click(screen.getByRole('button', { name: /Run MCDA Evaluation/i }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Site name must be at least 2 characters.',
    );

    fireEvent.change(nameInput, { target: { value: 'Valid Greenfield Park' } });
    fireEvent.change(screen.getByLabelText(/Available Grid/i), { target: { value: '180' } });
    fireEvent.change(screen.getByLabelText(/Water Stress/i), { target: { value: '1.2' } });
    fireEvent.change(screen.getByLabelText(/Flood Risk Tier/i), { target: { value: 'none' } });
    fireEvent.change(screen.getByLabelText(/Zoning Status/i), { target: { value: 'tech_park' } });
    fireEvent.click(screen.getByRole('button', { name: /Run MCDA Evaluation/i }));

    await waitFor(() => {
      expect(screen.getByText(/Evaluation Outcome/i)).toBeInTheDocument();
    });
  });

  it('opens Sources registry, filters citations, and ingests a new validated site', async () => {
    render(<App />);
    await waitFor(() => {
      expect(screen.getByText('Ranked Locations (2)')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: /^Sources$/i }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => {
      expect(dialog).toHaveTextContent('SMHI Climate Atlas');
    });

    fireEvent.change(screen.getByLabelText('Filter by Pillar'), {
      target: { value: 'environmental' },
    });

    fireEvent.click(screen.getByRole('button', { name: /Ingest Verified Site/i }));
    fireEvent.click(screen.getByRole('button', { name: /Save & Score Site/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Provide both a valid site name and source authority.',
    );

    fireEvent.change(screen.getByLabelText(/New Site Name/i), {
      target: { value: 'Pune Talegaon Park' },
    });
    fireEvent.change(screen.getByLabelText(/Primary Source Authority/i), {
      target: { value: 'MIDC Registry' },
    });
    fireEvent.click(screen.getByRole('button', { name: /Save & Score Site/i }));

    await waitFor(() => {
      expect(dialog).toHaveTextContent('Ingested "Pune Talegaon Park"');
    });
  });
});
