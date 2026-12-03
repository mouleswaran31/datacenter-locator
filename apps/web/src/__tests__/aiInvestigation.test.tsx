import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { evaluateSite, SCORING_PRESETS, type CandidateSite } from '@datacenter/shared';
import { SiteDetailDrawer } from '../components/SiteDetailDrawer.js';
import {
  AdkClientError,
  resolveInvestigateEndpoint,
  runSiteInvestigation,
  type InvestigationReport,
} from '../lib/adkClient.js';

const SITE_PASS: CandidateSite = {
  id: 'site-nordic-1',
  slug: 'site-nordic-1',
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
    floodRiskTier: 'none',
    avgAmbientTempC: 3,
    freeCoolingHoursYr: 8300,
    renewableGridPct: 99,
    protectedAreaOverlap: false,
    protectedBufferKm: 24,
    seismicRiskIndex: 0.5,
    wildfireRiskTier: 'low',
  },
  legal: {
    zoningStatus: 'industrial_approved',
    eiaRequired: false,
    estPermittingMonths: 7,
    waterAllocationCapped: false,
    taxIncentiveZone: true,
    dataSovereigntyTier: 'aligned',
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
    resourceCompetitionRisk: 'low',
    skilledWorkforceIndex: 78,
    publicHearingRequired: false,
  },
  citations: [
    {
      id: 'cit-1',
      pillar: 'environmental',
      sourceName: 'SMHI Climate Atlas',
      sourceType: 'Dataset',
      reliabilityTier: 'primary_agency',
      verifiedAt: '2026-09-14',
      excerpt: '8,300 free cooling hours annually.',
    },
  ],
};

const SITE_BLOCKED: CandidateSite = {
  ...SITE_PASS,
  id: 'site-blocked-2',
  slug: 'site-blocked-2',
  name: 'Kochi Wetland Plot',
  region: 'India',
  country: 'India',
  environmental: {
    ...SITE_PASS.environmental,
    protectedAreaOverlap: true,
    protectedBufferKm: 0,
  },
};

function buildSampleReport(overrides?: Partial<InvestigationReport>): InvestigationReport {
  return {
    siteId: SITE_PASS.id,
    siteName: SITE_PASS.name,
    generatedAt: '2026-12-03T10:00:00Z',
    decision: 'Conditional',
    decisionReason: 'Strong hydro power and cooling, pending municipal aquifer telemetry.',
    deterministicMcda: {
      compositeScore: 86.4,
      tier: 'Optimal',
      disqualified: false,
      blockers: [],
      warnings: [
        {
          code: 'SEASONAL_WATER_CHECK',
          pillar: 'environmental',
          severity: 'warning',
          title: 'Seasonal river flow check recommended',
          detail: 'Confirm summer draw-down thresholds.',
        },
      ],
    },
    progress: [
      { agent: 'water_agent', status: 'completed', durationMs: 410 },
      { agent: 'environmental_agent', status: 'completed', durationMs: 390 },
      { agent: 'legal_agent', status: 'completed', durationMs: 350 },
      { agent: 'community_agent', status: 'completed', durationMs: 310 },
      { agent: 'auditor_agent', status: 'completed', durationMs: 280 },
      { agent: 'report_synthesizer', status: 'completed', durationMs: 240 },
    ],
    agentFindings: {
      water: {
        agentName: 'Water Risk Agent',
        summary: 'Low baseline water stress with high seasonal hydro availability.',
        confidence: 0.84,
        verifiedFacts: ['WRI Aqueduct baseline water stress is 0.3 (Low).'],
        assumptions: ['Closed-loop liquid cooling maintains WUE below 0.2 L/kWh.'],
        missingData: [
          'Municipal dry-season water allocation permit ceiling',
          'Earth Engine surface water anomaly time series',
        ],
        sources: [
          { name: 'Open-Meteo Hydro Telemetry', type: 'live_api', status: 'verified' },
          { name: 'Google Earth Engine', type: 'geospatial', status: 'not_configured' },
        ],
      },
      environmental: {
        agentName: 'Environmental Agent',
        summary: 'Sub-arctic climate provides 8,300 free cooling hours annually.',
        confidence: 0.92,
        verifiedFacts: ['Zero protected-area overlap within 24 km buffer.'],
        assumptions: ['Grid renewable share remains >= 95% during winter peak.'],
        missingData: [],
        sources: [{ name: 'SMHI Climate Atlas', type: 'agency_dataset', status: 'verified' }],
      },
      legal: {
        agentName: 'Legal & Permitting Agent',
        summary: 'Industrial zoning approved with fast-track permitting.',
        confidence: 0.79,
        verifiedFacts: ['Industrial zoning pre-approved for data center use.'],
        assumptions: ['Substation interconnect filing takes under 4 months.'],
        missingData: ['Signed municipal grid reservation agreement'],
        sources: [{ name: 'Nordic Regulatory Corpus', type: 'regulatory', status: 'verified' }],
      },
      community: {
        agentName: 'Community Impact Agent',
        summary: 'Strong local workforce support and 5.2 km residential setback.',
        confidence: 0.88,
        verifiedFacts: ['Nearest residential boundary is 5.2 km away.'],
        assumptions: ['Waste heat recovery MoU remains attractive to district heating.'],
        missingData: [],
        sources: [{ name: 'OpenStreetMap Overpass', type: 'live_api', status: 'verified' }],
      },
    },
    auditor: {
      contradictions: ['Water agent noted seasonal flow caution while MCDA score is Optimal.'],
      unsupportedClaims: ['District heating waste-heat off-take lacks signed MoU.'],
      missingSources: ['Google Earth Engine credentials not configured for satellite check.'],
      overallEvidenceQuality: 'Moderate-High',
      summary: 'Evidence is well-grounded except for unconfigured satellite telemetry.',
    },
    finalReport: {
      executiveSummary:
        'Lulea Hydro Campus is a high-potential site subject to confirming seasonal water permits.',
      keyRisks: ['Unconfirmed dry-season municipal allocation ceiling.'],
      recommendedNextSteps: ['Obtain written municipal water allocation confirmation.'],
    },
    ...overrides,
  };
}

describe('AI Investigation Integration', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it('shows pipeline loading progress and renders all 4 agent cards, missing-data badges, auditor, and report', async () => {
    const evalPass = evaluateSite(SITE_PASS);
    const evaluatedSite = { site: SITE_PASS, evaluation: evalPass };
    const defaultPreset = SCORING_PRESETS[0]!;

    let resolveFetch!: (value: Response) => void;
    const fetchMock = vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    vi.stubGlobal('fetch', fetchMock);

    render(
      <SiteDetailDrawer
        evaluatedSite={evaluatedSite}
        constraints={defaultPreset.constraints}
        weights={defaultPreset.weights}
      />,
    );

    const aiTab = screen.getByRole('tab', { name: 'AI Agent' });
    fireEvent.click(aiTab);

    const triggerBtn = screen.getByRole('button', {
      name: /Run Multi-Agent AI Investigation/i,
    });
    fireEvent.click(triggerBtn);

    expect(
      screen.getByText(/Running Parallel Domain & Auditor Pipeline/i),
    ).toBeInTheDocument();
    expect(screen.getByText('Water Risk Agent')).toBeInTheDocument();
    expect(screen.getByText('Evidence Auditor Agent')).toBeInTheDocument();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [requestUrl, requestInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(requestUrl).toBe('/api/adk/investigate');
    const sentBody = JSON.parse(String(requestInit.body)) as Record<string, unknown>;
    expect(sentBody.siteId).toBe(SITE_PASS.id);
    expect(sentBody.requiredMw).toBe(defaultPreset.constraints.requiredMw);
    expect(sentBody.coolingStrategy).toBe(defaultPreset.constraints.coolingStrategy);
    expect(sentBody.strictFloodExclusion).toBe(
      defaultPreset.constraints.strictFloodExclusion,
    );
    expect(sentBody.weights).toEqual(defaultPreset.weights);

    await act(async () => {
      resolveFetch(
        new Response(JSON.stringify({ data: buildSampleReport() }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    });

    await waitFor(() => {
      expect(screen.getByText('Conditional')).toBeInTheDocument();
    });

    const waterCard = screen.getByLabelText('Water agent findings');
    expect(within(waterCard).getByText('Confidence 84%')).toBeInTheDocument();
    expect(within(waterCard).getByText('Missing Data (2)')).toBeInTheDocument();
    expect(
      within(waterCard).getByText('Municipal dry-season water allocation permit ceiling'),
    ).toBeInTheDocument();
    expect(
      within(waterCard).getByText('WRI Aqueduct baseline water stress is 0.3 (Low).'),
    ).toBeInTheDocument();
    expect(within(waterCard).getByText('Open-Meteo Hydro Telemetry')).toBeInTheDocument();

    const envCard = screen.getByLabelText('Environmental agent findings');
    expect(within(envCard).getByText('Confidence 92%')).toBeInTheDocument();
    expect(within(envCard).getByText('Complete Data')).toBeInTheDocument();

    const legalCard = screen.getByLabelText('Legal agent findings');
    expect(within(legalCard).getByText('Confidence 79%')).toBeInTheDocument();
    expect(within(legalCard).getByText('Missing Data (1)')).toBeInTheDocument();

    const communityCard = screen.getByLabelText('Community agent findings');
    expect(within(communityCard).getByText('Confidence 88%')).toBeInTheDocument();
    expect(within(communityCard).getByText('Complete Data')).toBeInTheDocument();

    const auditorSection = screen.getByLabelText('Evidence auditor findings');
    expect(within(auditorSection).getByText(/Moderate-High/i)).toBeInTheDocument();
    expect(
      within(auditorSection).getByText(
        'Water agent noted seasonal flow caution while MCDA score is Optimal.',
      ),
    ).toBeInTheDocument();
    expect(
      within(auditorSection).getByText(
        'District heating waste-heat off-take lacks signed MoU.',
      ),
    ).toBeInTheDocument();
    expect(
      within(auditorSection).getByText(
        'Google Earth Engine credentials not configured for satellite check.',
      ),
    ).toBeInTheDocument();

    expect(
      screen.getByText(
        'Lulea Hydro Campus is a high-potential site subject to confirming seasonal water permits.',
      ),
    ).toBeInTheDocument();
  });

  it('displays non-overridable Do Not Advance lock when deterministic MCDA disqualifies a site', async () => {
    const evalBlocked = evaluateSite(SITE_BLOCKED);
    const blockedReport = buildSampleReport({
      siteId: SITE_BLOCKED.id,
      siteName: SITE_BLOCKED.name,
      decision: 'Do Not Advance',
      decisionReason:
        'Deterministic GridAtlas hard-stop blocker prevents advancement regardless of AI optimism.',
      deterministicMcda: {
        compositeScore: 0,
        tier: 'Disqualified',
        disqualified: true,
        blockers: [
          {
            code: 'PROTECTED_AREA_OVERLAP',
            pillar: 'environmental',
            severity: 'critical',
            title: 'Protected Habitat / Conservation Overlap',
            detail: 'Site overlaps a protected wetland zone.',
          },
        ],
        warnings: [],
      },
    });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ data: blockedReport }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );

    render(<SiteDetailDrawer evaluatedSite={{ site: SITE_BLOCKED, evaluation: evalBlocked }} />);
    fireEvent.click(screen.getByRole('tab', { name: 'AI Agent' }));
    fireEvent.click(screen.getByRole('button', { name: /Run Multi-Agent AI Investigation/i }));

    await waitFor(() => {
      expect(screen.getByText('Do Not Advance')).toBeInTheDocument();
    });

    expect(screen.getByText('Locked by Deterministic MCDA Gate')).toBeInTheDocument();
    expect(screen.getByText('Hard-Stop Blockers (1)')).toBeInTheDocument();
  });

  it('gracefully displays 503 configuration notice without breaking existing pillar tabs', async () => {
    const evalPass = evaluateSite(SITE_PASS);

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            error: {
              code: 'adk_not_configured',
              message:
                'ADK multi-agent backend is not configured. Set ADK_BACKEND_URL on the server.',
            },
          }),
          {
            status: 503,
            headers: { 'Content-Type': 'application/json' },
          },
        ),
      ),
    );

    render(<SiteDetailDrawer evaluatedSite={{ site: SITE_PASS, evaluation: evalPass }} />);
    fireEvent.click(screen.getByRole('tab', { name: 'AI Agent' }));
    fireEvent.click(screen.getByRole('button', { name: /Run Multi-Agent AI Investigation/i }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('AI Agent Service Not Configured (503)');
    expect(alert).toHaveTextContent('ADK_BACKEND_URL');

    fireEvent.click(screen.getByRole('tab', { name: 'Citations' }));
    expect(screen.getByText('SMHI Climate Atlas')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Environmental' }));
    expect(screen.getByText(/environmental Score:/i)).toBeInTheDocument();
  });

  it('aborts in-flight investigation and resets panel state when switching sites', async () => {
    const evalPass = evaluateSite(SITE_PASS);
    const evalBlocked = evaluateSite(SITE_BLOCKED);

    let capturedSignal: AbortSignal | undefined;
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        capturedSignal = init?.signal ?? undefined;
        return new Promise<Response>(() => {});
      }),
    );

    const { rerender } = render(
      <SiteDetailDrawer evaluatedSite={{ site: SITE_PASS, evaluation: evalPass }} />,
    );

    fireEvent.click(screen.getByRole('tab', { name: 'AI Agent' }));
    fireEvent.click(screen.getByRole('button', { name: /Run Multi-Agent AI Investigation/i }));

    expect(capturedSignal).toBeDefined();
    expect(capturedSignal?.aborted).toBe(false);

    rerender(
      <SiteDetailDrawer evaluatedSite={{ site: SITE_BLOCKED, evaluation: evalBlocked }} />,
    );

    expect(capturedSignal?.aborted).toBe(true);
    expect(
      screen.getByRole('button', { name: /Run Multi-Agent AI Investigation/i }),
    ).toBeEnabled();
    expect(
      screen.queryByText(/Running Parallel Domain & Auditor Pipeline/i),
    ).not.toBeInTheDocument();
  });

  it('supports VITE_ADK_API_URL override and AbortController cancellation in adkClient', async () => {
    vi.stubEnv('VITE_ADK_API_URL', 'http://127.0.0.1:8000/');
    expect(resolveInvestigateEndpoint()).toBe('http://127.0.0.1:8000/api/v1/investigate');

    const callerController = new AbortController();
    callerController.abort();

    await expect(
      runSiteInvestigation(
        {
          siteId: 'site-1',
          requiredMw: 40,
          coolingStrategy: 'closed_loop_liquid',
          strictFloodExclusion: true,
        },
        callerController.signal,
      ),
    ).rejects.toMatchObject({ name: 'AbortError' });

    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            error: { code: 'gemini_not_configured', message: 'GEMINI_API_KEY missing' },
          }),
          { status: 503, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    await expect(
      runSiteInvestigation({
        siteId: 'site-1',
        requiredMw: 40,
        coolingStrategy: 'closed_loop_liquid',
        strictFloodExclusion: true,
      }),
    ).rejects.toBeInstanceOf(AdkClientError);
  });
});
