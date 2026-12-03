import type { CoolingStrategy, WeightProfile } from '@datacenter/shared';

export type InvestigationDecision = 'Advance' | 'Conditional' | 'Do Not Advance';

export interface InvestigationRequest {
  siteId: string;
  requiredMw: number;
  coolingStrategy: CoolingStrategy;
  strictFloodExclusion: boolean;
  weights?: WeightProfile;
}

export interface AgentProgressStep {
  agent: string;
  status: string;
  durationMs: number;
}

export interface AgentSource {
  name: string;
  type: string;
  status: string;
}

export interface DomainAgentFinding {
  agentName: string;
  summary: string;
  confidence: number;
  verifiedFacts: string[];
  assumptions: string[];
  missingData: string[];
  sources: AgentSource[];
}

export interface DeterministicMcdaBlocker {
  code?: string;
  pillar?: string;
  severity?: string;
  title: string;
  detail?: string;
}

export interface DeterministicMcdaSummary {
  compositeScore: number;
  tier: string;
  disqualified: boolean;
  blockers: Array<DeterministicMcdaBlocker | string>;
  warnings: Array<DeterministicMcdaBlocker | string>;
}

export interface AuditorFindings {
  contradictions: string[];
  unsupportedClaims: string[];
  missingSources: string[];
  overallEvidenceQuality: string;
  summary: string;
}

export interface FinalSiteReport {
  executiveSummary: string;
  keyRisks: string[];
  recommendedNextSteps: string[];
}

export interface InvestigationReport {
  siteId: string;
  siteName: string;
  generatedAt: string;
  decision: InvestigationDecision;
  decisionReason: string;
  deterministicMcda: DeterministicMcdaSummary;
  progress: AgentProgressStep[];
  agentFindings: {
    water: DomainAgentFinding;
    environmental: DomainAgentFinding;
    legal: DomainAgentFinding;
    community: DomainAgentFinding;
  };
  auditor: AuditorFindings;
  finalReport: FinalSiteReport;
}

const DEFAULT_TIMEOUT_MS = 90_000;

export class AdkClientError extends Error {
  public readonly isConfigurationError: boolean;

  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'AdkClientError';
    this.isConfigurationError =
      status === 503 ||
      code === 'adk_not_configured' ||
      code === 'gemini_not_configured';
  }
}

export function resolveInvestigateEndpoint(): string {
  const override = (import.meta.env.VITE_ADK_API_URL ?? '').trim().replace(/\/+$/, '');
  if (!override) {
    return '/api/adk/investigate';
  }
  if (override.endsWith('/investigate')) {
    return override;
  }
  return `${override}/api/v1/investigate`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

export async function runSiteInvestigation(
  payload: InvestigationRequest,
  signal?: AbortSignal,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<InvestigationReport> {
  if (signal?.aborted) {
    throw new DOMException('The operation was aborted.', 'AbortError');
  }

  const controller = new AbortController();
  let timedOut = false;

  const onCallerAbort = () => {
    controller.abort(signal?.reason);
  };
  signal?.addEventListener('abort', onCallerAbort, { once: true });

  const timerId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const endpoint = resolveInvestigateEndpoint();
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    let parsed: unknown = null;
    try {
      parsed = await response.json();
    } catch {
      parsed = null;
    }

    const envelope = isRecord(parsed) ? parsed : null;
    const errorObj = envelope && isRecord(envelope.error) ? envelope.error : null;

    if (!response.ok) {
      const code =
        typeof errorObj?.code === 'string'
          ? errorObj.code
          : response.status === 503
            ? 'adk_not_configured'
            : 'adk_request_failed';
      const message =
        typeof errorObj?.message === 'string'
          ? errorObj.message
          : response.status === 503
            ? 'ADK multi-agent backend is not configured or unavailable.'
            : `AI investigation request failed with HTTP ${response.status}.`;
      throw new AdkClientError(response.status, code, message);
    }

    const reportCandidate =
      envelope && isRecord(envelope.data) ? envelope.data : envelope;

    if (
      !reportCandidate ||
      typeof reportCandidate.siteId !== 'string' ||
      typeof reportCandidate.decision !== 'string' ||
      !isRecord(reportCandidate.agentFindings)
    ) {
      throw new AdkClientError(
        502,
        'invalid_adk_response',
        'ADK backend returned an unexpected investigation payload.',
      );
    }

    return reportCandidate as unknown as InvestigationReport;
  } catch (err) {
    if (err instanceof AdkClientError) {
      throw err;
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      if (timedOut) {
        throw new AdkClientError(
          504,
          'adk_timeout',
          'Multi-agent AI investigation timed out. Please retry.',
        );
      }
      throw err;
    }
    if (err instanceof Error && err.name === 'AbortError') {
      if (timedOut) {
        throw new AdkClientError(
          504,
          'adk_timeout',
          'Multi-agent AI investigation timed out. Please retry.',
        );
      }
      throw err;
    }
    throw new AdkClientError(
      502,
      'adk_network_error',
      err instanceof Error ? err.message : 'Unable to reach ADK investigation service.',
    );
  } finally {
    clearTimeout(timerId);
    signal?.removeEventListener('abort', onCallerAbort);
  }
}
