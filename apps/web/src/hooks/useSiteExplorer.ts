import { useCallback, useEffect, useState } from 'react';
import type {
  CoolingStrategy,
  EvaluatedSite,
  ScoringPreset,
  WeightProfile,
} from '@datacenter/shared';
import { SCORING_PRESETS } from '@datacenter/shared';
import {
  fetchLayers,
  fetchPresets,
  fetchSites,
  type OverlayLayer,
} from '../lib/api.js';

export interface SiteExplorerFilters {
  search: string;
  region: string;
  minMw: number;
  excludeDisqualified: boolean;
  presetId: string;
  weights: WeightProfile;
  requiredMw: number;
  coolingStrategy: CoolingStrategy;
  strictFloodExclusion: boolean;
}

const DEFAULT_PRESET = SCORING_PRESETS[0]!;

export function useSiteExplorer() {
  const [filters, setFilters] = useState<SiteExplorerFilters>({
    search: '',
    region: 'all',
    minMw: 0,
    excludeDisqualified: false,
    presetId: DEFAULT_PRESET.id,
    weights: { ...DEFAULT_PRESET.weights },
    requiredMw: DEFAULT_PRESET.constraints.requiredMw,
    coolingStrategy: DEFAULT_PRESET.constraints.coolingStrategy,
    strictFloodExclusion: DEFAULT_PRESET.constraints.strictFloodExclusion,
  });

  const [sites, setSites] = useState<EvaluatedSite[]>([]);
  const [regions, setRegions] = useState<string[]>([]);
  const [presets, setPresets] = useState<ScoringPreset[]>([...SCORING_PRESETS]);
  const [layers, setLayers] = useState<OverlayLayer[]>([]);
  const [activeLayerTypes, setActiveLayerTypes] = useState<Set<string>>(
    new Set(['power', 'flood', 'protected']),
  );
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string>('Loading candidate sites...');
  const [refreshTick, setRefreshTick] = useState<number>(0);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      fetchPresets(controller.signal).catch(() => [...SCORING_PRESETS]),
      fetchLayers(controller.signal).catch(() => []),
    ]).then(([loadedPresets, loadedLayers]) => {
      setPresets(loadedPresets);
      setLayers(loadedLayers);
    });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError(null);

    fetchSites(
      {
        search: filters.search,
        region: filters.region,
        minMw: filters.minMw,
        excludeDisqualified: filters.excludeDisqualified,
        weights: filters.weights,
        requiredMw: filters.requiredMw,
        coolingStrategy: filters.coolingStrategy,
        strictFloodExclusion: filters.strictFloodExclusion,
        per_page: 50,
      },
      controller.signal,
    )
      .then((res) => {
        setSites(res.data);
        setRegions(res.meta.regions);
        setStatusMessage(`Loaded ${res.data.length} evaluated candidate sites.`);
        setSelectedSiteId((prev) => {
          if (prev && res.data.some((item) => item.site.id === prev)) {
            return prev;
          }
          return res.data[0]?.site.id ?? null;
        });
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
        const message = err instanceof Error ? err.message : 'Unable to load candidate sites';
        setError(message);
        setStatusMessage(`Error loading sites: ${message}`);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });

    return () => controller.abort();
  }, [filters, refreshTick]);

  const applyPreset = useCallback(
    (presetId: string) => {
      const preset = presets.find((p) => p.id === presetId);
      if (!preset) return;
      setFilters((prev) => ({
        ...prev,
        presetId: preset.id,
        weights: { ...preset.weights },
        requiredMw: preset.constraints.requiredMw,
        coolingStrategy: preset.constraints.coolingStrategy,
        strictFloodExclusion: preset.constraints.strictFloodExclusion,
      }));
      setStatusMessage(`Applied ${preset.name} scoring preset.`);
    },
    [presets],
  );

  const toggleLayerType = useCallback((layerType: string) => {
    setActiveLayerTypes((prev) => {
      const next = new Set(prev);
      if (next.has(layerType)) {
        next.delete(layerType);
      } else {
        next.add(layerType);
      }
      return next;
    });
  }, []);

  const toggleCompareSite = useCallback((siteId: string) => {
    setCompareIds((prev) => {
      if (prev.includes(siteId)) {
        return prev.filter((id) => id !== siteId);
      }
      if (prev.length >= 4) {
        setStatusMessage('Maximum 4 sites can be compared simultaneously.');
        return prev;
      }
      return [...prev, siteId];
    });
  }, []);

  const clearCompare = useCallback(() => {
    setCompareIds([]);
  }, []);

  const reloadSites = useCallback(() => {
    setRefreshTick((t) => t + 1);
  }, []);

  const selectedSite =
    sites.find((item) => item.site.id === selectedSiteId) ?? null;

  return {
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
    clearCompare,
    applyPreset,
    reloadSites,
    loading,
    error,
    statusMessage,
  };
}
