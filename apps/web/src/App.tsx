import { useState } from 'react';
import { useSiteExplorer } from './hooks/useSiteExplorer.js';
import { HeaderBar } from './components/HeaderBar.js';
import { FilterAndWeightBar } from './components/FilterAndWeightBar.js';
import { MapExplorer } from './components/MapExplorer.js';
import { SiteListSidebar } from './components/SiteListSidebar.js';
import { SiteDetailDrawer } from './components/SiteDetailDrawer.js';
import { ComparisonModal } from './components/ComparisonModal.js';
import { CustomEvaluatorModal } from './components/CustomEvaluatorModal.js';
import { SourcesModal } from './components/SourcesModal.js';

export function App() {
  const {
    filters,
    setFilters,
    sites,
    regions,
    presets,
    layers,
    activeLayerTypes,
    toggleLayerType,
    selectedSite,
    selectedSiteId,
    setSelectedSiteId,
    compareIds,
    toggleCompareSite,
    applyPreset,
    reloadSites,
    loading,
    error,
    statusMessage,
  } = useSiteExplorer();

  const [showTuner, setShowTuner] = useState(false);
  const [showCompare, setShowCompare] = useState(false);
  const [showEvaluator, setShowEvaluator] = useState(false);
  const [showSources, setShowSources] = useState(false);

  const activeConstraints = {
    requiredMw: filters.requiredMw,
    coolingStrategy: filters.coolingStrategy,
    strictFloodExclusion: filters.strictFloodExclusion,
  };

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {statusMessage}
      </div>

      <HeaderBar
        presets={presets}
        activePresetId={filters.presetId}
        onSelectPreset={applyPreset}
        compareCount={compareIds.length}
        onOpenCompare={() => setShowCompare(true)}
        onOpenEvaluator={() => setShowEvaluator(true)}
        onOpenSources={() => setShowSources(true)}
        showTuner={showTuner}
        onToggleTuner={() => setShowTuner((v) => !v)}
      />

      <FilterAndWeightBar
        filters={filters}
        regions={regions}
        showTuner={showTuner}
        onChangeFilters={setFilters}
      />

      <main className="mx-auto flex w-full max-w-[1600px] flex-1 flex-col gap-3 p-4 lg:h-[calc(100vh-140px)]">
        {error && (
          <div
            role="alert"
            className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200"
          >
            {error}
          </div>
        )}

        <div className="grid flex-1 grid-cols-1 gap-3 lg:min-h-0 lg:grid-cols-12">
          <div className="lg:col-span-3 lg:min-h-0">
            <SiteListSidebar
              sites={sites}
              selectedSiteId={selectedSiteId}
              onSelectSite={setSelectedSiteId}
              compareIds={compareIds}
              onToggleCompare={toggleCompareSite}
              loading={loading}
            />
          </div>

          <div className="lg:col-span-5 lg:min-h-0">
            <MapExplorer
              sites={sites}
              selectedSiteId={selectedSiteId}
              onSelectSite={setSelectedSiteId}
              layers={layers}
              activeLayerTypes={activeLayerTypes}
              onToggleLayerType={toggleLayerType}
            />
          </div>

          <div className="lg:col-span-4 lg:min-h-0">
            <SiteDetailDrawer
              evaluatedSite={selectedSite}
              constraints={activeConstraints}
              weights={filters.weights}
            />
          </div>
        </div>
      </main>

      <ComparisonModal
        isOpen={showCompare}
        onClose={() => setShowCompare(false)}
        siteIds={compareIds}
        weights={filters.weights}
        constraints={activeConstraints}
      />

      <CustomEvaluatorModal
        isOpen={showEvaluator}
        onClose={() => setShowEvaluator(false)}
        weights={filters.weights}
        constraints={activeConstraints}
      />

      <SourcesModal
        isOpen={showSources}
        onClose={() => setShowSources(false)}
        onSiteIngested={reloadSites}
      />
    </div>
  );
}

export default App;
