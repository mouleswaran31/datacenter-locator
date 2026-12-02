import { useId } from 'react';
import { Database, GitCompare, MapPinPlus, Server, SlidersHorizontal } from 'lucide-react';
import type { ScoringPreset } from '@datacenter/shared';

interface HeaderBarProps {
  presets: ScoringPreset[];
  activePresetId: string;
  onSelectPreset: (presetId: string) => void;
  compareCount: number;
  onOpenCompare: () => void;
  onOpenEvaluator: () => void;
  onOpenSources: () => void;
  showTuner: boolean;
  onToggleTuner: () => void;
}

export function HeaderBar({
  presets,
  activePresetId,
  onSelectPreset,
  compareCount,
  onOpenCompare,
  onOpenEvaluator,
  onOpenSources,
  showTuner,
  onToggleTuner,
}: HeaderBarProps) {
  const presetSelectId = useId();

  return (
    <header className="border-b border-slate-800 bg-slate-900/95 px-4 py-3 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400 ring-1 ring-sky-500/30">
            <Server className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-slate-50 sm:text-lg">
              GridAtlas — Data Centre Site Intelligence
            </h1>
            <p className="text-xs text-slate-400">
              Unified Environmental, Legal, Geographical &amp; Community Due Diligence
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-2">
            <label
              htmlFor={presetSelectId}
              className="text-xs font-medium text-slate-300"
            >
              Profile
            </label>
            <select
              id={presetSelectId}
              value={activePresetId}
              onChange={(e) => onSelectPreset(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm text-slate-100 focus-visible:outline-2 focus-visible:outline-sky-400"
            >
              {presets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.name}
                </option>
              ))}
              {activePresetId === 'custom' && (
                <option value="custom">Custom Weights</option>
              )}
            </select>
          </div>

          <button
            type="button"
            onClick={onToggleTuner}
            aria-expanded={showTuner}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-medium transition focus-visible:outline-2 focus-visible:outline-sky-400 ${
              showTuner
                ? 'border-sky-500 bg-sky-500/20 text-sky-200'
                : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
            <span>Weights &amp; Gates</span>
          </button>

          <button
            type="button"
            onClick={onOpenCompare}
            disabled={compareCount < 2}
            aria-label={`Compare ${compareCount} selected sites`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/50 bg-emerald-500/15 px-3 py-1.5 text-sm font-medium text-emerald-200 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <GitCompare className="h-4 w-4" aria-hidden="true" />
            <span>Compare ({compareCount})</span>
          </button>

          <button
            type="button"
            onClick={onOpenEvaluator}
            className="inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-sm font-medium text-white transition hover:bg-sky-500 focus-visible:outline-2 focus-visible:outline-sky-300"
          >
            <MapPinPlus className="h-4 w-4" aria-hidden="true" />
            <span>Evaluate Location</span>
          </button>

          <button
            type="button"
            onClick={onOpenSources}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-sm font-medium text-slate-200 transition hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <Database className="h-4 w-4" aria-hidden="true" />
            <span>Sources</span>
          </button>
        </div>
      </div>
    </header>
  );
}
