import { useEffect, useId, useRef, useState } from 'react';
import type {
  CandidateSiteInput,
  EvaluationConstraints,
  SiteEvaluationResult,
  WeightProfile,
} from '@datacenter/shared';
import { X } from 'lucide-react';
import { evaluateCustomSite } from '../lib/api.js';

interface CustomEvaluatorModalProps {
  isOpen: boolean;
  onClose: () => void;
  weights: WeightProfile;
  constraints: Partial<EvaluationConstraints>;
}

const INITIAL_FORM: CandidateSiteInput = {
  name: 'Custom Candidate Parcel',
  region: 'India',
  country: 'India',
  latitude: 18.52,
  longitude: 73.85,
  parcelAcres: 110,
  summary: 'Custom multi-pillar feasibility evaluation.',
  environmental: {
    waterStressIndex: 1.8,
    floodRiskTier: 'low',
    avgAmbientTempC: 23,
    freeCoolingHoursYr: 3200,
    renewableGridPct: 72,
    protectedAreaOverlap: false,
    protectedBufferKm: 14,
    seismicRiskIndex: 2.0,
    wildfireRiskTier: 'low',
  },
  legal: {
    zoningStatus: 'industrial_approved',
    eiaRequired: false,
    estPermittingMonths: 10,
    waterAllocationCapped: false,
    taxIncentiveZone: true,
    dataSovereigntyTier: 'aligned',
    regulatoryNotes: 'Pre-cleared industrial zone parcel.',
  },
  geographical: {
    substationDistanceKm: 1.4,
    availableGridMw: 120,
    dualFeedRedundant: true,
    fiberDistanceKm: 0.9,
    ixpLatencyMs: 8,
    terrainSlopeDeg: 2.0,
    highwayAccessKm: 1.5,
  },
  community: {
    nearestResidentialKm: 3.5,
    communitySentimentScore: 80,
    resourceCompetitionRisk: 'low',
    skilledWorkforceIndex: 84,
    publicHearingRequired: false,
  },
};

export function CustomEvaluatorModal({
  isOpen,
  onClose,
  weights,
  constraints,
}: CustomEvaluatorModalProps) {
  const [form, setForm] = useState<CandidateSiteInput>(INITIAL_FORM);
  const [result, setResult] = useState<SiteEvaluationResult | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const modalRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const baseId = useId();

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

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.name.trim().length < 2) {
      setFormError('Site name must be at least 2 characters.');
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const evaluated = await evaluateCustomSite(form, weights, constraints);
      setResult(evaluated);
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : 'Evaluation failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close custom evaluator backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm"
      />
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${baseId}-title`}
        tabIndex={-1}
        className="relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <h2 id={`${baseId}-title`} className="text-lg font-semibold text-slate-50">
            Evaluate Custom Location
          </h2>
          <button
            type="button"
            aria-label="Close custom evaluator"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 space-y-4 overflow-y-auto p-5 text-xs" noValidate>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <label htmlFor={`${baseId}-name`} className="block font-medium text-slate-300">
                Site Name <span aria-hidden="true">*</span>
              </label>
              <input
                id={`${baseId}-name`}
                type="text"
                required
                aria-required="true"
                aria-invalid={!!formError}
                aria-describedby={formError ? `${baseId}-err` : undefined}
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
              />
            </div>

            <div>
              <label htmlFor={`${baseId}-mw`} className="block font-medium text-slate-300">
                Available Grid (MW)
              </label>
              <input
                id={`${baseId}-mw`}
                type="number"
                min={0}
                max={2000}
                value={form.geographical.availableGridMw}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    geographical: {
                      ...f.geographical,
                      availableGridMw: Number(e.target.value) || 0,
                    },
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor={`${baseId}-water`} className="block font-medium text-slate-300">
                Water Stress (0–5)
              </label>
              <input
                id={`${baseId}-water`}
                type="number"
                step={0.1}
                min={0}
                max={5}
                value={form.environmental.waterStressIndex}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    environmental: {
                      ...f.environmental,
                      waterStressIndex: Number(e.target.value) || 0,
                    },
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
              />
            </div>

            <div>
              <label htmlFor={`${baseId}-flood`} className="block font-medium text-slate-300">
                Flood Risk Tier
              </label>
              <select
                id={`${baseId}-flood`}
                value={form.environmental.floodRiskTier}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    environmental: {
                      ...f.environmental,
                      floodRiskTier: e.target.value as CandidateSiteInput['environmental']['floodRiskTier'],
                    },
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
              >
                <option value="none">None</option>
                <option value="low">Low</option>
                <option value="moderate">Moderate</option>
                <option value="high_100yr">High (100-Yr Floodplain)</option>
              </select>
            </div>

            <div>
              <label htmlFor={`${baseId}-zoning`} className="block font-medium text-slate-300">
                Zoning Status
              </label>
              <select
                id={`${baseId}-zoning`}
                value={form.legal.zoningStatus}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    legal: {
                      ...f.legal,
                      zoningStatus: e.target.value as CandidateSiteInput['legal']['zoningStatus'],
                    },
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
              >
                <option value="industrial_approved">Industrial Approved</option>
                <option value="tech_park">Tech Park</option>
                <option value="mixed_rezoning_required">Rezoning Required</option>
                <option value="prohibited">Prohibited</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor={`${baseId}-renew`} className="block font-medium text-slate-300">
                Renewable Grid (%)
              </label>
              <input
                id={`${baseId}-renew`}
                type="number"
                min={0}
                max={100}
                value={form.environmental.renewableGridPct}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    environmental: {
                      ...f.environmental,
                      renewableGridPct: Number(e.target.value) || 0,
                    },
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
              />
            </div>

            <div>
              <label htmlFor={`${baseId}-sentiment`} className="block font-medium text-slate-300">
                Community Sentiment (0–100)
              </label>
              <input
                id={`${baseId}-sentiment`}
                type="number"
                min={0}
                max={100}
                value={form.community.communitySentimentScore}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    community: {
                      ...f.community,
                      communitySentimentScore: Number(e.target.value) || 0,
                    },
                  }))
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100"
              />
            </div>

            <div className="flex items-end pb-1">
              <label htmlFor={`${baseId}-protected`} className="inline-flex cursor-pointer items-center gap-2 text-slate-200">
                <input
                  id={`${baseId}-protected`}
                  type="checkbox"
                  checked={form.environmental.protectedAreaOverlap}
                  onChange={(e) =>
                    setForm((f) => ({
                      ...f,
                      environmental: {
                        ...f.environmental,
                        protectedAreaOverlap: e.target.checked,
                      },
                    }))
                  }
                  className="h-4 w-4 rounded border-slate-600 bg-slate-950"
                />
                <span>Protected Area Overlap</span>
              </label>
            </div>
          </div>

          {formError && (
            <div id={`${baseId}-err`} role="alert" className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-2.5 text-rose-200">
              {formError}
            </div>
          )}

          {result && (
            <div className="rounded-xl border border-slate-700 bg-slate-950 p-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-slate-400">Evaluation Outcome</div>
                  <div className="text-xl font-bold text-slate-50">
                    {result.compositeScore} / 100 · {result.tier}
                  </div>
                </div>
                <div className="text-right text-slate-300">
                  <div>Est. PUE: {result.estimatedPue}</div>
                  <div>Est. WUE: {result.estimatedWueLPerKwh} L/kWh</div>
                </div>
              </div>
              {result.blockers.length > 0 && (
                <ul className="mt-2 list-disc pl-5 text-rose-300">
                  {result.blockers.map((b) => (
                    <li key={b.code}>
                      {b.title}: {b.detail}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2 border-t border-slate-800 pt-3">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-700 px-3 py-1.5 font-medium text-slate-200 hover:bg-slate-800"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-sky-600 px-4 py-1.5 font-medium text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {submitting ? 'Evaluating...' : 'Run MCDA Evaluation'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
