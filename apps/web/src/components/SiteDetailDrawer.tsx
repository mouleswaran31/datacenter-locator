import { useId, useState } from 'react';
import type {
  EvaluatedSite,
  EvaluationConstraints,
  PillarName,
  WeightProfile,
} from '@datacenter/shared';
import {
  AlertTriangle,
  Building2,
  FileCheck2,
  Leaf,
  MapPin,
  Scale,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { AiInvestigationPanel } from './AiInvestigationPanel.js';

interface SiteDetailDrawerProps {
  evaluatedSite: EvaluatedSite | null;
  constraints?: Partial<EvaluationConstraints>;
  weights?: WeightProfile;
}

type DetailTab = PillarName | 'sources' | 'ai-agent';

const TAB_ITEMS: Array<{ id: DetailTab; label: string }> = [
  { id: 'environmental', label: 'Environmental' },
  { id: 'legal', label: 'Legal' },
  { id: 'geographical', label: 'Geographical' },
  { id: 'community', label: 'Community' },
  { id: 'sources', label: 'Citations' },
  { id: 'ai-agent', label: 'AI Agent' },
];

export function SiteDetailDrawer({
  evaluatedSite,
  constraints,
  weights,
}: SiteDetailDrawerProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('environmental');
  const baseId = useId();

  if (!evaluatedSite) {
    return (
      <section
        aria-label="Site intelligence details"
        className="flex h-full items-center justify-center rounded-xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-400"
      >
        Select a location on the map or list to inspect its 4-pillar due-diligence profile.
      </section>
    );
  }

  const { site, evaluation } = evaluatedSite;

  return (
    <section
      aria-label={`Site intelligence for ${site.name}`}
      className="flex h-full flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900"
    >
      <div className="border-b border-slate-800 p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs text-sky-400">
              <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                {site.region} · {site.country} ({site.latitude.toFixed(2)}, {site.longitude.toFixed(2)})
              </span>
            </div>
            <h2 className="mt-1 text-lg font-semibold text-slate-50">{site.name}</h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-300">{site.summary}</p>
          </div>

          <div className="shrink-0 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-center">
            <div className="text-2xl font-bold text-slate-50">
              {evaluation.disqualified ? '0' : evaluation.compositeScore.toFixed(1)}
            </div>
            <div className="text-[11px] font-medium uppercase tracking-wide text-slate-400">
              {evaluation.tier}
            </div>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
            <div className="text-slate-400">Est. PUE</div>
            <div className="font-semibold text-slate-100">{evaluation.estimatedPue}</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
            <div className="text-slate-400">Est. WUE</div>
            <div className="font-semibold text-slate-100">{evaluation.estimatedWueLPerKwh} L/kWh</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2">
            <div className="text-slate-400">Parcel Size</div>
            <div className="font-semibold text-slate-100">{site.parcelAcres} acres</div>
          </div>
        </div>

        {evaluation.blockers.length > 0 && (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 text-xs text-rose-200"
          >
            <div className="flex items-center gap-1.5 font-semibold text-rose-300">
              <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Hard-Stop Disqualifiers ({evaluation.blockers.length})</span>
            </div>
            <ul className="mt-1.5 list-disc space-y-1 pl-5">
              {evaluation.blockers.map((blocker) => (
                <li key={blocker.code}>
                  <strong>{blocker.title}:</strong> {blocker.detail}
                </li>
              ))}
            </ul>
          </div>
        )}

        {evaluation.warnings.length > 0 && (
          <div className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
            <div className="flex items-center gap-1.5 font-semibold text-amber-300">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Design / Permitting Advisories ({evaluation.warnings.length})</span>
            </div>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {evaluation.warnings.map((warn) => (
                <li key={warn.code}>{warn.title}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-3 grid grid-cols-4 gap-2">
          {(['environmental', 'legal', 'geographical', 'community'] as const).map((pillar) => {
            const p = evaluation.pillarScores[pillar];
            return (
              <div
                key={pillar}
                className="rounded-lg border border-slate-800 bg-slate-950/70 p-2"
              >
                <div className="flex items-center justify-between text-[11px] capitalize text-slate-400">
                  <span>{pillar.slice(0, 4)}</span>
                  <span className="font-semibold text-slate-100">{p.score}</span>
                </div>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-sky-400"
                    style={{ width: `${Math.min(100, Math.max(0, p.score))}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div
        role="tablist"
        aria-label="Site assessment pillars"
        className="flex overflow-x-auto border-b border-slate-800 bg-slate-950/60 px-2"
      >
        {TAB_ITEMS.map((tab) => {
          const selected = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`${baseId}-tab-${tab.id}`}
              type="button"
              role="tab"
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${tab.id}`}
              onClick={() => setActiveTab(tab.id)}
              className={`border-b-2 px-3 py-2 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-sky-400 ${
                selected
                  ? 'border-sky-400 text-sky-300'
                  : 'border-transparent text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div
        id={`${baseId}-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`${baseId}-tab-${activeTab}`}
        className="flex-1 overflow-y-auto p-4 text-xs"
      >
        {activeTab === 'ai-agent' ? (
          <AiInvestigationPanel
            key={site.id}
            siteId={site.id}
            siteName={site.name}
            evaluatedSite={evaluatedSite}
            constraints={constraints}
            weights={weights}
          />
        ) : activeTab !== 'sources' ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 font-semibold text-slate-100 capitalize">
              {activeTab === 'environmental' && <Leaf className="h-4 w-4 text-emerald-400" aria-hidden="true" />}
              {activeTab === 'legal' && <Scale className="h-4 w-4 text-amber-400" aria-hidden="true" />}
              {activeTab === 'geographical' && <Building2 className="h-4 w-4 text-sky-400" aria-hidden="true" />}
              {activeTab === 'community' && <Users className="h-4 w-4 text-violet-400" aria-hidden="true" />}
              <span>
                {activeTab} Score: {evaluation.pillarScores[activeTab].score} / 100
              </span>
            </div>

            <div className="space-y-2">
              {evaluation.pillarScores[activeTab].factors.map((factor) => (
                <div
                  key={factor.key}
                  className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-200">{factor.label}</span>
                    <span className="font-mono text-slate-300">
                      {factor.displayValue} ({factor.score}/100)
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                    <div
                      className={`h-full rounded-full ${
                        factor.score >= 75
                          ? 'bg-emerald-400'
                          : factor.score >= 50
                            ? 'bg-sky-400'
                            : 'bg-rose-400'
                      }`}
                      style={{ width: `${factor.score}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>

            {activeTab === 'legal' && (
              <div className="rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-slate-300">
                <div className="font-semibold text-slate-200">Regulatory Notes</div>
                <p className="mt-1">{site.legal.regulatoryNotes}</p>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            {site.citations.map((cit) => (
              <article
                key={cit.id}
                className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 font-semibold text-slate-100">
                    <FileCheck2 className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                    {cit.sourceName}
                  </span>
                  <span className="rounded border border-slate-700 bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                    {cit.pillar}
                  </span>
                </div>
                <p className="mt-1 text-slate-300">{cit.excerpt}</p>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    {cit.sourceType} · {cit.reliabilityTier.replace(/_/g, ' ')}
                  </span>
                  <span>Verified {cit.verifiedAt}</span>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
