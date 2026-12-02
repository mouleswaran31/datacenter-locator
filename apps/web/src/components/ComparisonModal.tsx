import { useEffect, useId, useRef, useState } from 'react';
import type { EvaluationConstraints, WeightProfile } from '@datacenter/shared';
import { Award, Download, X } from 'lucide-react';
import { compareSites, type SiteComparisonReport } from '../lib/api.js';
import { buildComparisonMarkdown } from '../lib/exportReport.js';

interface ComparisonModalProps {
  isOpen: boolean;
  onClose: () => void;
  siteIds: string[];
  weights: WeightProfile;
  constraints: Partial<EvaluationConstraints>;
}

export function ComparisonModal({
  isOpen,
  onClose,
  siteIds,
  weights,
  constraints,
}: ComparisonModalProps) {
  const [report, setReport] = useState<SiteComparisonReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) {
      previousFocusRef.current?.focus();
      return;
    }
    previousFocusRef.current = document.activeElement as HTMLElement;
    modalRef.current?.focus();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || siteIds.length < 2) return;
    setLoading(true);
    setError(null);
    compareSites(siteIds, weights, constraints)
      .then(setReport)
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : 'Failed to compare sites');
      })
      .finally(() => setLoading(false));
  }, [isOpen, siteIds, weights, constraints]);

  if (!isOpen) return null;

  const triggerDownload = (filename: string, content: string, mimeType: string) => {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close comparison dialog backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm"
      />
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="relative z-10 flex max-h-[90vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div>
            <h2 id={titleId} className="text-lg font-semibold text-slate-50">
              Side-by-Side Site Comparison ({siteIds.length} locations)
            </h2>
            <p className="text-xs text-slate-400">
              Normalized across active MCDA pillar weights and cooling constraints
            </p>
          </div>
          <button
            type="button"
            aria-label="Close comparison dialog"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading && <p className="text-sm text-slate-300">Computing comparison matrix...</p>}
          {error && (
            <div role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-sm text-rose-200">
              {error}
            </div>
          )}

          {report && (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs">
                  <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
                    <Award className="h-4 w-4" aria-hidden="true" />
                    <span>Top Overall Score</span>
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-50">
                    {report.sites.find((s) => s.site.id === report.overallWinnerId)?.site.name}
                  </div>
                </div>
                <div className="rounded-xl border border-sky-500/30 bg-sky-500/10 p-3 text-xs">
                  <div className="font-semibold text-sky-300">Best Energy Efficiency (PUE)</div>
                  <div className="mt-1 text-sm font-bold text-slate-50">
                    {report.sites.find((s) => s.site.id === report.lowestPueSiteId)?.site.name}
                  </div>
                </div>
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs">
                  <div className="font-semibold text-amber-300">Fastest Permitting</div>
                  <div className="mt-1 text-sm font-bold text-slate-50">
                    {report.sites.find((s) => s.site.id === report.fastestPermitSiteId)?.site.name}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-800">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-slate-950 text-slate-300">
                    <tr>
                      <th className="border-b border-slate-800 px-3 py-2.5 font-semibold">Metric</th>
                      {report.sites.map((item) => (
                        <th key={item.site.id} className="border-b border-slate-800 px-3 py-2.5 font-semibold text-slate-100">
                          {item.site.name}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80 text-slate-200">
                    <tr>
                      <td className="px-3 py-2 font-medium text-slate-400">Composite Score / Tier</td>
                      {report.sites.map((item) => (
                        <td key={item.site.id} className="px-3 py-2 font-semibold">
                          {item.evaluation.compositeScore} / 100 ({item.evaluation.tier})
                        </td>
                      ))}
                    </tr>
                    {(['environmental', 'legal', 'geographical', 'community'] as const).map((pillar) => (
                      <tr key={pillar}>
                        <td className="px-3 py-2 font-medium capitalize text-slate-400">{pillar} Score</td>
                        {report.sites.map((item) => (
                          <td key={item.site.id} className="px-3 py-2">
                            <span
                              className={
                                report.pillarWinners[pillar] === item.site.id
                                  ? 'font-bold text-emerald-300'
                                  : ''
                              }
                            >
                              {item.evaluation.pillarScores[pillar].score}
                            </span>
                          </td>
                        ))}
                      </tr>
                    ))}
                    <tr>
                      <td className="px-3 py-2 font-medium text-slate-400">Available Grid Power</td>
                      {report.sites.map((item) => (
                        <td key={item.site.id} className="px-3 py-2">
                          {item.site.geographical.availableGridMw} MW
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-slate-400">IXP Latency</td>
                      {report.sites.map((item) => (
                        <td key={item.site.id} className="px-3 py-2">
                          {item.site.geographical.ixpLatencyMs} ms
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-slate-400">Est. PUE / WUE</td>
                      {report.sites.map((item) => (
                        <td key={item.site.id} className="px-3 py-2">
                          {item.evaluation.estimatedPue} / {item.evaluation.estimatedWueLPerKwh} L/kWh
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-slate-400">Permitting Lead Time</td>
                      {report.sites.map((item) => (
                        <td key={item.site.id} className="px-3 py-2">
                          {item.site.legal.estPermittingMonths} months
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-slate-400">Water Stress / Renewable %</td>
                      {report.sites.map((item) => (
                        <td key={item.site.id} className="px-3 py-2">
                          {item.site.environmental.waterStressIndex}/5 · {item.site.environmental.renewableGridPct}%
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-medium text-slate-400">Community Sentiment</td>
                      {report.sites.map((item) => (
                        <td key={item.site.id} className="px-3 py-2">
                          {item.site.community.communitySentimentScore}/100 ({item.site.community.resourceCompetitionRisk} risk)
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-slate-950/70 px-5 py-3">
          <div className="flex items-center gap-2">
            {report && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      'datacenter-site-brief.md',
                      buildComparisonMarkdown(report),
                      'text/markdown;charset=utf-8',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500 focus-visible:outline-2 focus-visible:outline-sky-300"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export Markdown Brief</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      'datacenter-site-comparison.json',
                      JSON.stringify(report, null, 2),
                      'application/json;charset=utf-8',
                    )
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-sky-400"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Export JSON</span>
                </button>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
