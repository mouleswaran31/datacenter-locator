import { useId } from 'react';
import type { CoolingStrategy, PillarName, WeightProfile } from '@datacenter/shared';
import type { SiteExplorerFilters } from '../hooks/useSiteExplorer.js';

interface FilterAndWeightBarProps {
  filters: SiteExplorerFilters;
  regions: string[];
  showTuner: boolean;
  onChangeFilters: (updater: (prev: SiteExplorerFilters) => SiteExplorerFilters) => void;
}

const PILLAR_LABELS: Array<{ key: PillarName; label: string }> = [
  { key: 'environmental', label: 'Environmental' },
  { key: 'legal', label: 'Legal' },
  { key: 'geographical', label: 'Geographical' },
  { key: 'community', label: 'Community' },
];

export function FilterAndWeightBar({
  filters,
  regions,
  showTuner,
  onChangeFilters,
}: FilterAndWeightBarProps) {
  const searchId = useId();
  const regionId = useId();
  const minMwId = useId();
  const coolingId = useId();
  const excludeDqId = useId();
  const floodId = useId();

  const totalWeight =
    filters.weights.environmental +
    filters.weights.legal +
    filters.weights.geographical +
    filters.weights.community;

  const updateWeight = (pillar: PillarName, value: number) => {
    onChangeFilters((prev) => ({
      ...prev,
      presetId: 'custom',
      weights: {
        ...prev.weights,
        [pillar]: value,
      } satisfies WeightProfile,
    }));
  };

  return (
    <section
      aria-label="Location filters and scoring weights"
      className="border-b border-slate-800 bg-slate-900/70 px-4 py-3"
    >
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-end gap-3">
        <div className="min-w-[200px] flex-1">
          <label htmlFor={searchId} className="block text-xs font-medium text-slate-300">
            Search Location or Corridor
          </label>
          <input
            id={searchId}
            type="search"
            value={filters.search}
            onChange={(e) =>
              onChangeFilters((prev) => ({ ...prev, search: e.target.value }))
            }
            placeholder="e.g., Navi Mumbai, Lulea, solar..."
            className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 placeholder:text-slate-500 focus-visible:outline-2 focus-visible:outline-sky-400"
          />
        </div>

        <div>
          <label htmlFor={regionId} className="block text-xs font-medium text-slate-300">
            Region
          </label>
          <select
            id={regionId}
            value={filters.region}
            onChange={(e) =>
              onChangeFilters((prev) => ({ ...prev, region: e.target.value }))
            }
            className="mt-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <option value="all">All Regions</option>
            {regions.map((region) => (
              <option key={region} value={region}>
                {region}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor={minMwId} className="block text-xs font-medium text-slate-300">
            Required Power (MW)
          </label>
          <input
            id={minMwId}
            type="number"
            min={1}
            max={500}
            value={filters.requiredMw}
            onChange={(e) => {
              const next = Math.max(1, Math.min(500, Number(e.target.value) || 1));
              onChangeFilters((prev) => ({ ...prev, requiredMw: next }));
            }}
            className="mt-1 w-28 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 focus-visible:outline-2 focus-visible:outline-sky-400"
          />
        </div>

        <div>
          <label htmlFor={coolingId} className="block text-xs font-medium text-slate-300">
            Cooling Design
          </label>
          <select
            id={coolingId}
            value={filters.coolingStrategy}
            onChange={(e) =>
              onChangeFilters((prev) => ({
                ...prev,
                coolingStrategy: e.target.value as CoolingStrategy,
              }))
            }
            className="mt-1 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-sm text-slate-100 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <option value="closed_loop_liquid">Closed-Loop Liquid</option>
            <option value="air_economizer">Air Economizer</option>
            <option value="evaporative">Evaporative Cooling</option>
          </select>
        </div>

        <div className="flex items-center gap-4 pb-1.5">
          <label htmlFor={excludeDqId} className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
            <input
              id={excludeDqId}
              type="checkbox"
              checked={filters.excludeDisqualified}
              onChange={(e) =>
                onChangeFilters((prev) => ({
                  ...prev,
                  excludeDisqualified: e.target.checked,
                }))
              }
              className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-sky-500 focus-visible:outline-2 focus-visible:outline-sky-400"
            />
            <span>Hide Disqualified</span>
          </label>

          <label htmlFor={floodId} className="inline-flex cursor-pointer items-center gap-2 text-xs text-slate-200">
            <input
              id={floodId}
              type="checkbox"
              checked={filters.strictFloodExclusion}
              onChange={(e) =>
                onChangeFilters((prev) => ({
                  ...prev,
                  strictFloodExclusion: e.target.checked,
                }))
              }
              className="h-4 w-4 rounded border-slate-600 bg-slate-950 text-sky-500 focus-visible:outline-2 focus-visible:outline-sky-400"
            />
            <span>Strict 100yr Flood Gate</span>
          </label>
        </div>
      </div>

      {showTuner && (
        <div className="mx-auto mt-3 max-w-[1600px] rounded-xl border border-slate-800 bg-slate-950/80 p-3">
          <div className="mb-2 flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-200">
              MCDA Pillar Weights (auto-normalized at evaluation)
            </span>
            <span className="font-mono text-slate-400">
              Raw Sum: {totalWeight}
            </span>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PILLAR_LABELS.map((item) => {
              const sliderId = `weight-slider-${item.key}`;
              const val = filters.weights[item.key];
              const pct = totalWeight > 0 ? Math.round((val / totalWeight) * 100) : 25;
              return (
                <div key={item.key} className="rounded-lg border border-slate-800 bg-slate-900 p-2.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor={sliderId} className="font-medium text-slate-200">
                      {item.label}
                    </label>
                    <span className="font-mono text-sky-300">
                      {val} ({pct}%)
                    </span>
                  </div>
                  <input
                    id={sliderId}
                    type="range"
                    min={0}
                    max={100}
                    value={val}
                    onChange={(e) => updateWeight(item.key, Number(e.target.value))}
                    className="mt-2 w-full accent-sky-500 focus-visible:outline-2 focus-visible:outline-sky-400"
                  />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
