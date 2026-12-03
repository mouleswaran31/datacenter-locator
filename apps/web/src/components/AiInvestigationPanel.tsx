import { useEffect, useRef, useState } from 'react';
import type { EvaluatedSite, EvaluationConstraints, WeightProfile } from '@datacenter/shared';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Droplets,
  FileSearch,
  FileText,
  Leaf,
  Loader2,
  Lock,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Users,
  XCircle,
} from 'lucide-react';
import {
  AdkClientError,
  runSiteInvestigation,
  type AuditorFindings,
  type DeterministicMcdaBlocker,
  type DomainAgentFinding,
  type FinalSiteReport,
  type InvestigationDecision,
  type InvestigationReport,
} from '../lib/adkClient.js';

export interface AiInvestigationPanelProps {
  siteId: string;
  siteName: string;
  evaluatedSite: EvaluatedSite;
  constraints?: Partial<EvaluationConstraints>;
  weights?: WeightProfile;
}

const PIPELINE_STEPS = [
  'Water Risk Agent',
  'Environmental Agent',
  'Legal & Permitting Agent',
  'Community Impact Agent',
  'Evidence Auditor Agent',
  'Report Synthesizer',
] as const;

type DomainKey = 'water' | 'environmental' | 'legal' | 'community';

const DOMAIN_META: Record<
  DomainKey,
  { label: string; Icon: typeof Droplets; iconColor: string }
> = {
  water: { label: 'Water', Icon: Droplets, iconColor: 'text-cyan-300' },
  environmental: { label: 'Environmental', Icon: Leaf, iconColor: 'text-emerald-300' },
  legal: { label: 'Legal', Icon: Scale, iconColor: 'text-amber-300' },
  community: { label: 'Community', Icon: Users, iconColor: 'text-violet-300' },
};

function formatConfidence(confidence: number): string {
  const normalized = confidence <= 1 ? confidence * 100 : confidence;
  const clamped = Math.max(0, Math.min(100, Math.round(normalized)));
  return `${clamped}%`;
}

function formatMcdaEntry(entry: DeterministicMcdaBlocker | string): {
  title: string;
  detail?: string;
} {
  if (typeof entry === 'string') {
    return { title: entry };
  }
  return entry.detail ? { title: entry.title, detail: entry.detail } : { title: entry.title };
}

function getDecisionStyles(decision: InvestigationDecision): {
  container: string;
  badge: string;
  text: string;
} {
  switch (decision) {
    case 'Advance':
      return {
        container: 'border-emerald-500/40 bg-emerald-500/10',
        badge: 'border-emerald-400/50 bg-emerald-500/20 text-emerald-200',
        text: 'text-emerald-100',
      };
    case 'Conditional':
      return {
        container: 'border-amber-500/40 bg-amber-500/10',
        badge: 'border-amber-400/50 bg-amber-500/20 text-amber-200',
        text: 'text-amber-100',
      };
    case 'Do Not Advance':
      return {
        container: 'border-rose-500/50 bg-rose-500/15',
        badge: 'border-rose-400/60 bg-rose-500/25 text-rose-100',
        text: 'text-rose-100',
      };
  }
}

function DecisionCard({ report }: { report: InvestigationReport }) {
  const styles = getDecisionStyles(report.decision);
  const { deterministicMcda } = report;
  const isLockedStop =
    report.decision === 'Do Not Advance' || deterministicMcda.disqualified;

  return (
    <section
      aria-label="Investigation decision and deterministic MCDA gate"
      className={`rounded-lg border p-3 ${styles.container}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {isLockedStop ? (
            <Lock className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
          ) : report.decision === 'Advance' ? (
            <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-300" aria-hidden="true" />
          ) : (
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          )}
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${styles.badge}`}
          >
            {report.decision}
          </span>
        </div>

        <span className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-950/80 px-2 py-0.5 text-[11px] font-medium text-slate-200">
          <Lock className="h-3 w-3 text-slate-300" aria-hidden="true" />
          {isLockedStop
            ? 'Locked by Deterministic MCDA Gate'
            : 'Non-overridable MCDA Gate'}
        </span>
      </div>

      <p className={`mt-2 text-xs leading-relaxed ${styles.text}`}>
        {report.decisionReason}
      </p>

      <div className="mt-2.5 flex flex-wrap items-center gap-3 border-t border-slate-800/70 pt-2 text-[11px] text-slate-200">
        <span>
          MCDA Score:{' '}
          <strong className="font-mono text-slate-50">
            {deterministicMcda.disqualified
              ? '0 (Disqualified)'
              : deterministicMcda.compositeScore.toFixed(1)}
          </strong>
        </span>
        <span>
          Tier: <strong className="text-slate-50">{deterministicMcda.tier}</strong>
        </span>
        <span>
          Status:{' '}
          <strong className="text-slate-50">
            {deterministicMcda.disqualified ? 'Disqualified' : 'Eligible'}
          </strong>
        </span>
      </div>

      {deterministicMcda.blockers.length > 0 && (
        <div
          role="alert"
          className="mt-2 rounded border border-rose-500/40 bg-slate-950/70 p-2 text-[11px] text-rose-200"
        >
          <div className="flex items-center gap-1 font-semibold text-rose-200">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Hard-Stop Blockers ({deterministicMcda.blockers.length})</span>
          </div>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {deterministicMcda.blockers.map((item, idx) => {
              const formatted = formatMcdaEntry(item);
              return (
                <li key={`${formatted.title}-${idx}`}>
                  <strong>{formatted.title}</strong>
                  {formatted.detail ? `: ${formatted.detail}` : ''}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {deterministicMcda.warnings.length > 0 && (
        <div className="mt-2 rounded border border-amber-500/30 bg-slate-950/60 p-2 text-[11px] text-amber-200">
          <div className="font-semibold">
            MCDA Warnings ({deterministicMcda.warnings.length})
          </div>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {deterministicMcda.warnings.map((item, idx) => {
              const formatted = formatMcdaEntry(item);
              return (
                <li key={`${formatted.title}-${idx}`}>
                  {formatted.title}
                  {formatted.detail ? `: ${formatted.detail}` : ''}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

function DomainAgentCard({
  domainKey,
  finding,
}: {
  domainKey: DomainKey;
  finding: DomainAgentFinding;
}) {
  const { label, Icon, iconColor } = DOMAIN_META[domainKey];
  const hasMissingData = finding.missingData.length > 0;

  return (
    <article
      aria-label={`${label} agent findings`}
      className="rounded-lg border border-slate-800 bg-slate-950/70 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Icon className={`h-4 w-4 shrink-0 ${iconColor}`} aria-hidden="true" />
          <h4 className="text-xs font-semibold text-slate-100">{label}</h4>
          <span className="text-[11px] text-slate-400">({finding.agentName})</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 text-[11px] font-medium text-sky-200">
            Confidence {formatConfidence(finding.confidence)}
          </span>
          {hasMissingData ? (
            <span className="inline-flex items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-200">
              <AlertTriangle className="h-3 w-3" aria-hidden="true" />
              Missing Data ({finding.missingData.length})
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
              <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
              Complete Data
            </span>
          )}
        </div>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-slate-200">{finding.summary}</p>

      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded border border-slate-800/80 bg-slate-900/70 p-2">
          <div className="text-[11px] font-semibold text-emerald-300">
            Verified Facts ({finding.verifiedFacts.length})
          </div>
          {finding.verifiedFacts.length > 0 ? (
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-200">
              {finding.verifiedFacts.map((fact, idx) => (
                <li key={idx}>{fact}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[11px] text-slate-400">No verified facts reported.</p>
          )}
        </div>

        <div className="rounded border border-slate-800/80 bg-slate-900/70 p-2">
          <div className="text-[11px] font-semibold text-amber-300">
            Assumptions ({finding.assumptions.length})
          </div>
          {finding.assumptions.length > 0 ? (
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-200">
              {finding.assumptions.map((assumption, idx) => (
                <li key={idx}>{assumption}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[11px] text-slate-400">No unverified assumptions.</p>
          )}
        </div>
      </div>

      {hasMissingData && (
        <div className="mt-2 rounded border border-amber-500/30 bg-amber-500/10 p-2 text-[11px] text-amber-100">
          <div className="font-semibold text-amber-200">Missing Data Gaps</div>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {finding.missingData.map((gap, idx) => (
              <li key={idx}>{gap}</li>
            ))}
          </ul>
        </div>
      )}

      {finding.sources.length > 0 && (
        <div className="mt-2 border-t border-slate-800/80 pt-2">
          <div className="text-[11px] font-semibold text-slate-300">Supporting Sources</div>
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {finding.sources.map((src, idx) => (
              <li
                key={`${src.name}-${idx}`}
                className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] text-slate-200"
              >
                <span>{src.name}</span>
                <span className="text-slate-400">· {src.type}</span>
                <span className="rounded bg-slate-800 px-1 text-[10px] uppercase text-slate-300">
                  {src.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </article>
  );
}

function AuditorCard({ auditor }: { auditor: AuditorFindings }) {
  return (
    <section
      aria-label="Evidence auditor findings"
      className="rounded-lg border border-slate-800 bg-slate-950/70 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <FileSearch className="h-4 w-4 text-sky-300" aria-hidden="true" />
          <h3 className="text-xs font-semibold text-slate-100">
            Auditor Verification &amp; Gap Review
          </h3>
        </div>
        <span className="rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-[11px] font-medium text-slate-200">
          Evidence Quality: {auditor.overallEvidenceQuality}
        </span>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-slate-200">{auditor.summary}</p>

      <div className="mt-2.5 space-y-2 text-[11px]">
        <div className="rounded border border-slate-800 bg-slate-900/70 p-2">
          <div className="font-semibold text-rose-300">
            Contradictions ({auditor.contradictions.length})
          </div>
          {auditor.contradictions.length > 0 ? (
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-200">
              {auditor.contradictions.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-slate-400">No cross-agent contradictions detected.</p>
          )}
        </div>

        <div className="rounded border border-slate-800 bg-slate-900/70 p-2">
          <div className="font-semibold text-amber-300">
            Unsupported Claims ({auditor.unsupportedClaims.length})
          </div>
          {auditor.unsupportedClaims.length > 0 ? (
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-200">
              {auditor.unsupportedClaims.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-slate-400">No unsupported claims flagged.</p>
          )}
        </div>

        <div className="rounded border border-slate-800 bg-slate-900/70 p-2">
          <div className="font-semibold text-sky-300">
            Missing Sources ({auditor.missingSources.length})
          </div>
          {auditor.missingSources.length > 0 ? (
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-slate-200">
              {auditor.missingSources.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-slate-400">All critical evidence sources accounted for.</p>
          )}
        </div>
      </div>
    </section>
  );
}

function FinalReportCard({
  finalReport,
  generatedAt,
}: {
  finalReport: FinalSiteReport;
  generatedAt: string;
}) {
  return (
    <section
      aria-label="Final site-selection report"
      className="rounded-lg border border-slate-800 bg-slate-950/70 p-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <FileText className="h-4 w-4 text-emerald-300" aria-hidden="true" />
          <h3 className="text-xs font-semibold text-slate-100">
            Final Site-Selection Report
          </h3>
        </div>
        <span className="text-[11px] text-slate-400">Generated {generatedAt}</span>
      </div>

      <p className="mt-2 text-xs leading-relaxed text-slate-200">
        {finalReport.executiveSummary}
      </p>

      <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="rounded border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] font-semibold text-rose-300">Key Risks</div>
          {finalReport.keyRisks.length > 0 ? (
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-200">
              {finalReport.keyRisks.map((risk, idx) => (
                <li key={idx}>{risk}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[11px] text-slate-400">No major residual risks listed.</p>
          )}
        </div>

        <div className="rounded border border-slate-800 bg-slate-900/70 p-2">
          <div className="text-[11px] font-semibold text-emerald-300">
            Recommended Next Steps
          </div>
          {finalReport.recommendedNextSteps.length > 0 ? (
            <ul className="mt-1 list-disc space-y-0.5 pl-4 text-[11px] text-slate-200">
              {finalReport.recommendedNextSteps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[11px] text-slate-400">No follow-up actions required.</p>
          )}
        </div>
      </div>
    </section>
  );
}

export function AiInvestigationPanel({
  siteId,
  siteName,
  evaluatedSite,
  constraints,
  weights,
}: AiInvestigationPanelProps) {
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<InvestigationReport | null>(null);
  const [error, setError] = useState<{
    message: string;
    isConfigurationError: boolean;
  } | null>(null);
  const [liveStatus, setLiveStatus] = useState<string>('');
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setLoading(false);
    setReport(null);
    setError(null);
    setLiveStatus('');

    return () => {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
    };
  }, [siteId]);

  const effectiveRequiredMw = constraints?.requiredMw ?? 40;
  const effectiveCooling = constraints?.coolingStrategy ?? 'closed_loop_liquid';
  const effectiveFloodGate = constraints?.strictFloodExclusion ?? true;

  const handleRunInvestigation = async () => {
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setLoading(true);
    setError(null);
    setLiveStatus(`Running multi-agent AI due-diligence investigation for ${siteName}.`);

    try {
      const result = await runSiteInvestigation(
        {
          siteId,
          requiredMw: effectiveRequiredMw,
          coolingStrategy: effectiveCooling,
          strictFloodExclusion: effectiveFloodGate,
          ...(weights ? { weights } : {}),
        },
        controller.signal,
      );

      if (controller.signal.aborted) {
        return;
      }
      setReport(result);
      setLiveStatus(
        `Multi-agent AI investigation completed for ${siteName}. Decision: ${result.decision}.`,
      );
    } catch (err: unknown) {
      if (
        (err instanceof DOMException || err instanceof Error) &&
        err.name === 'AbortError'
      ) {
        setLiveStatus(`AI investigation cancelled for ${siteName}.`);
        return;
      }

      const isConfigErr = err instanceof AdkClientError && err.isConfigurationError;
      const message =
        err instanceof Error
          ? err.message
          : 'Failed to complete multi-agent AI investigation.';

      setError({ message, isConfigurationError: isConfigErr });
      setLiveStatus(`AI investigation unavailable: ${message}`);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setLoading(false);
      }
    }
  };

  const handleCancel = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setLoading(false);
  };

  return (
    <div className="space-y-3" aria-busy={loading}>
      <div className="sr-only" aria-live="polite" role="status">
        {liveStatus}
      </div>

      <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-100">
              <Bot className="h-4 w-4 text-sky-300" aria-hidden="true" />
              <span>Multi-Agent Due-Diligence Investigation</span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-300">
              Orchestrates Water, Environmental, Legal, Community, and Auditor agents
              using live telemetry while preserving deterministic GridAtlas MCDA gates.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {loading && (
              <button
                type="button"
                onClick={handleCancel}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-sky-400"
              >
                Cancel
              </button>
            )}
            <button
              type="button"
              onClick={handleRunInvestigation}
              disabled={loading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/50 bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-100 transition hover:bg-sky-500/30 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>
                {loading
                  ? 'Investigating Site...'
                  : report
                    ? 'Re-run Multi-Agent AI Investigation'
                    : 'Run Multi-Agent AI Investigation'}
              </span>
            </button>
          </div>
        </div>

        <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-300">
          <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5">
            Target Load: {effectiveRequiredMw} MW
          </span>
          <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5">
            Cooling: {effectiveCooling.replace(/_/g, ' ')}
          </span>
          <span className="rounded border border-slate-800 bg-slate-900 px-2 py-0.5">
            Flood Gate: {effectiveFloodGate ? 'Strict' : 'Advisory'}
          </span>
          {evaluatedSite.evaluation.disqualified && (
            <span className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-rose-200">
              <Lock className="h-3 w-3" aria-hidden="true" />
              MCDA Disqualified
            </span>
          )}
        </div>
      </div>

      {loading && (
        <section
          aria-label="Agent pipeline progress"
          className="rounded-lg border border-sky-500/30 bg-sky-500/10 p-3"
        >
          <div className="flex items-center gap-2 text-xs font-semibold text-sky-200">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>Running Parallel Domain &amp; Auditor Pipeline</span>
          </div>
          <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {PIPELINE_STEPS.map((step) => (
              <li
                key={step}
                className="flex items-center gap-2 rounded border border-slate-800 bg-slate-950/70 px-2.5 py-1.5 text-[11px] text-slate-200"
              >
                <Loader2
                  className="h-3 w-3 shrink-0 animate-spin text-sky-300"
                  aria-hidden="true"
                />
                <span>{step}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {error && (
        <div
          role="alert"
          className={`rounded-lg border p-3 text-xs ${
            error.isConfigurationError
              ? 'border-amber-500/40 bg-amber-500/10 text-amber-100'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-100'
          }`}
        >
          <div className="flex items-center gap-1.5 font-semibold">
            {error.isConfigurationError ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
            ) : (
              <XCircle className="h-4 w-4 shrink-0 text-rose-300" aria-hidden="true" />
            )}
            <span>
              {error.isConfigurationError
                ? 'AI Agent Service Not Configured (503)'
                : 'AI Investigation Error'}
            </span>
          </div>
          <p className="mt-1 leading-relaxed">{error.message}</p>
          {error.isConfigurationError && (
            <p className="mt-1 text-[11px] text-amber-200">
              Deterministic MCDA scoring and all four pillar tabs remain available offline.
            </p>
          )}
        </div>
      )}

      {report && !loading && (
        <div className="space-y-3">
          <DecisionCard report={report} />

          {report.progress.length > 0 && (
            <section
              aria-label="Completed pipeline execution steps"
              className="rounded-lg border border-slate-800 bg-slate-950/70 p-3"
            >
              <h3 className="text-xs font-semibold text-slate-100">
                Pipeline Execution Trace
              </h3>
              <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {report.progress.map((step, idx) => (
                  <li
                    key={`${step.agent}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="font-medium text-slate-100">{step.agent}</span>
                    <span className="font-mono text-slate-300">
                      {step.status} · {step.durationMs} ms
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section aria-label="Domain agent findings" className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-100">
              Domain Agent Assessments
            </h3>
            <DomainAgentCard domainKey="water" finding={report.agentFindings.water} />
            <DomainAgentCard
              domainKey="environmental"
              finding={report.agentFindings.environmental}
            />
            <DomainAgentCard domainKey="legal" finding={report.agentFindings.legal} />
            <DomainAgentCard
              domainKey="community"
              finding={report.agentFindings.community}
            />
          </section>

          <AuditorCard auditor={report.auditor} />

          <FinalReportCard
            finalReport={report.finalReport}
            generatedAt={report.generatedAt}
          />
        </div>
      )}
    </div>
  );
}
