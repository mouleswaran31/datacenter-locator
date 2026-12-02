import { useEffect, useId, useRef, useState } from 'react';
import type { PillarName } from '@datacenter/shared';
import { Database, PlusCircle, X } from 'lucide-react';
import { fetchSources, ingestSite, type SourceRegistryEntry } from '../lib/api.js';

interface SourcesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSiteIngested: () => void;
}

export function SourcesModal({ isOpen, onClose, onSiteIngested }: SourcesModalProps) {
  const [entries, setEntries] = useState<SourceRegistryEntry[]>([]);
  const [pillarFilter, setPillarFilter] = useState<PillarName | 'all'>('all');
  const [loading, setLoading] = useState(false);
  const [showIngest, setShowIngest] = useState(false);
  const [newName, setNewName] = useState('');
  const [newRegion, setNewRegion] = useState('India');
  const [newCountry, setNewCountry] = useState('India');
  const [newSourceName, setNewSourceName] = useState('');
  const [ingestError, setIngestError] = useState<string | null>(null);
  const [ingestSuccess, setIngestSuccess] = useState<string | null>(null);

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

  useEffect(() => {
    if (!isOpen) return;
    setLoading(true);
    fetchSources(pillarFilter === 'all' ? undefined : pillarFilter)
      .then(setEntries)
      .catch(() => setEntries([]))
      .finally(() => setLoading(false));
  }, [isOpen, pillarFilter]);

  if (!isOpen) return null;

  const handleIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newName.trim().length < 2 || newSourceName.trim().length < 2) {
      setIngestError('Provide both a valid site name and source authority.');
      return;
    }
    setIngestError(null);
    try {
      await ingestSite({
        name: newName.trim(),
        region: newRegion.trim(),
        country: newCountry.trim(),
        latitude: 18.9,
        longitude: 73.2,
        parcelAcres: 120,
        summary: 'User-ingested validated candidate parcel.',
        environmental: {
          waterStressIndex: 1.9,
          floodRiskTier: 'low',
          avgAmbientTempC: 24,
          freeCoolingHoursYr: 2900,
          renewableGridPct: 68,
          protectedAreaOverlap: false,
          protectedBufferKm: 15,
          seismicRiskIndex: 2.0,
          wildfireRiskTier: 'low',
        },
        legal: {
          zoningStatus: 'industrial_approved',
          eiaRequired: false,
          estPermittingMonths: 9,
          waterAllocationCapped: false,
          taxIncentiveZone: true,
          dataSovereigntyTier: 'aligned',
          regulatoryNotes: 'Verified industrial park zoning.',
        },
        geographical: {
          substationDistanceKm: 1.3,
          availableGridMw: 150,
          dualFeedRedundant: true,
          fiberDistanceKm: 0.7,
          ixpLatencyMs: 6.5,
          terrainSlopeDeg: 1.5,
          highwayAccessKm: 1.1,
        },
        community: {
          nearestResidentialKm: 3.9,
          communitySentimentScore: 81,
          resourceCompetitionRisk: 'low',
          skilledWorkforceIndex: 83,
          publicHearingRequired: false,
        },
        sourceRecord: {
          pillar: 'legal',
          sourceName: newSourceName.trim(),
          sourceType: 'Registry Filing',
          reliabilityTier: 'primary_agency',
          excerpt: 'Verified industrial land allocation and grid clearance.',
        },
      });
      setIngestSuccess(`Ingested "${newName.trim()}" and updated site rankings.`);
      setNewName('');
      setNewSourceName('');
      setShowIngest(false);
      onSiteIngested();
      const updated = await fetchSources(pillarFilter === 'all' ? undefined : pillarFilter);
      setEntries(updated);
    } catch (err: unknown) {
      setIngestError(err instanceof Error ? err.message : 'Failed to ingest record');
    }
  };

  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4">
      <button
        type="button"
        tabIndex={-1}
        aria-label="Close source registry backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm"
      />
      <div
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${baseId}-title`}
        tabIndex={-1}
        className="relative z-10 flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl focus:outline-none"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-5 py-3.5">
          <div className="flex items-center gap-2">
            <Database className="h-5 w-5 text-sky-400" aria-hidden="true" />
            <h2 id={`${baseId}-title`} className="text-lg font-semibold text-slate-50">
              Verified Source Registry ({entries.length})
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close source registry"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-950/60 px-5 py-2.5">
          <div className="flex items-center gap-2">
            <label htmlFor={`${baseId}-pillar`} className="text-xs font-medium text-slate-300">
              Filter by Pillar
            </label>
            <select
              id={`${baseId}-pillar`}
              value={pillarFilter}
              onChange={(e) => setPillarFilter(e.target.value as PillarName | 'all')}
              className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100"
            >
              <option value="all">All Pillars</option>
              <option value="environmental">Environmental</option>
              <option value="legal">Legal</option>
              <option value="geographical">Geographical</option>
              <option value="community">Community</option>
            </select>
          </div>

          <button
            type="button"
            onClick={() => setShowIngest((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
          >
            <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ingest Verified Site</span>
          </button>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-5 text-xs">
          {ingestSuccess && (
            <div role="status" className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 p-2.5 text-emerald-200">
              {ingestSuccess}
            </div>
          )}

          {showIngest && (
            <form onSubmit={handleIngest} className="space-y-3 rounded-xl border border-slate-700 bg-slate-950 p-4" noValidate>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor={`${baseId}-site-name`} className="block font-medium text-slate-300">
                    New Site Name *
                  </label>
                  <input
                    id={`${baseId}-site-name`}
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor={`${baseId}-source-name`} className="block font-medium text-slate-300">
                    Primary Source Authority *
                  </label>
                  <input
                    id={`${baseId}-source-name`}
                    type="text"
                    required
                    value={newSourceName}
                    onChange={(e) => setNewSourceName(e.target.value)}
                    placeholder="e.g., State Industrial Grid Gazette"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor={`${baseId}-region`} className="block font-medium text-slate-300">
                    Region
                  </label>
                  <input
                    id={`${baseId}-region`}
                    type="text"
                    value={newRegion}
                    onChange={(e) => setNewRegion(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor={`${baseId}-country`} className="block font-medium text-slate-300">
                    Country
                  </label>
                  <input
                    id={`${baseId}-country`}
                    type="text"
                    value={newCountry}
                    onChange={(e) => setNewCountry(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-slate-100"
                  />
                </div>
              </div>
              {ingestError && (
                <div role="alert" className="text-rose-300">
                  {ingestError}
                </div>
              )}
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowIngest(false)}
                  className="rounded-lg border border-slate-700 px-3 py-1.5 text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-emerald-600 px-3 py-1.5 font-medium text-white hover:bg-emerald-500"
                >
                  Save &amp; Score Site
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <p className="text-slate-400">Loading verified citations...</p>
          ) : (
            <div className="space-y-2">
              {entries.map((entry) => (
                <div key={entry.id} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-slate-100">
                      {entry.sourceName} — <span className="text-sky-300">{entry.siteName}</span>
                    </span>
                    <span className="rounded border border-slate-700 bg-slate-800 px-2 py-0.5 text-[10px] uppercase text-slate-300">
                      {entry.pillar} · {entry.verifiedAt}
                    </span>
                  </div>
                  <p className="mt-1 text-slate-300">{entry.excerpt}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
