import type { EvaluatedSite, SuitabilityTier } from '@datacenter/shared';
import { AlertTriangle, CheckCircle2, ShieldAlert, Zap } from 'lucide-react';

interface SiteListSidebarProps {
  sites: EvaluatedSite[];
  selectedSiteId: string | null;
  onSelectSite: (siteId: string) => void;
  compareIds: string[];
  onToggleCompare: (siteId: string) => void;
  loading: boolean;
}

const TIER_BADGE: Record<SuitabilityTier, string> = {
  Optimal: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40',
  Viable: 'bg-sky-500/15 text-sky-300 border-sky-500/40',
  Challenging: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
  Disqualified: 'bg-rose-500/15 text-rose-300 border-rose-500/40',
};

export function SiteListSidebar({
  sites,
  selectedSiteId,
  onSelectSite,
  compareIds,
  onToggleCompare,
  loading,
}: SiteListSidebarProps) {
  return (
    <aside
      aria-label="Ranked candidate sites"
      className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
        <h2 className="text-sm font-semibold text-slate-100">
          Ranked Locations ({sites.length})
        </h2>
        <span className="text-xs text-slate-400">Sorted by MCDA score</span>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        {loading && sites.length === 0 && (
          <p className="py-8 text-center text-sm text-slate-400">
            Evaluating candidate locations...
          </p>
        )}

        {!loading && sites.length === 0 && (
          <p className="py-8 text-center text-sm text-slate-400">
            No locations match your active filters.
          </p>
        )}

        {sites.map((item, idx) => {
          const { site, evaluation } = item;
          const isSelected = site.id === selectedSiteId;
          const isCompared = compareIds.includes(site.id);
          const compareCheckboxId = `compare-${site.id}`;

          return (
            <div
              key={site.id}
              className={`rounded-lg border p-3 transition ${
                isSelected
                  ? 'border-sky-500 bg-sky-500/10'
                  : 'border-slate-800 bg-slate-950/60 hover:border-slate-700'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() => onSelectSite(site.id)}
                  className="flex-1 text-left focus-visible:outline-2 focus-visible:outline-sky-400"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono text-slate-400">
                      #{idx + 1}
                    </span>
                    <span className="font-medium text-slate-100">{site.name}</span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-400">
                    {site.region} · {site.country}
                  </p>
                </button>

                <div className="text-right">
                  <div className="text-base font-bold text-slate-50">
                    {evaluation.disqualified ? 'DQ' : evaluation.compositeScore.toFixed(1)}
                  </div>
                  <span
                    className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${TIER_BADGE[evaluation.tier]}`}
                  >
                    {evaluation.tier}
                  </span>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-2 text-xs text-slate-300">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-1">
                    <Zap className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
                    {site.geographical.availableGridMw} MW
                  </span>
                  <span>{site.legal.estPermittingMonths}m permit</span>
                  {evaluation.blockers.length > 0 ? (
                    <span className="inline-flex items-center gap-1 text-rose-300">
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      {evaluation.blockers.length} blocker
                    </span>
                  ) : evaluation.warnings.length > 0 ? (
                    <span className="inline-flex items-center gap-1 text-amber-300">
                      <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      {evaluation.warnings.length} warn
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-emerald-300">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Clear
                    </span>
                  )}
                </div>

                <label
                  htmlFor={compareCheckboxId}
                  className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-slate-300"
                >
                  <input
                    id={compareCheckboxId}
                    type="checkbox"
                    checked={isCompared}
                    disabled={!isCompared && compareIds.length >= 4}
                    onChange={() => onToggleCompare(site.id)}
                    className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-800 text-sky-500 focus-visible:outline-2 focus-visible:outline-sky-400"
                  />
                  <span>Compare</span>
                </label>
              </div>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
