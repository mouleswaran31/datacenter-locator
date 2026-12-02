import { useEffect } from 'react';
import L from 'leaflet';
import { GeoJSON, MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import type { EvaluatedSite, OverlayLayerType, SuitabilityTier } from '@datacenter/shared';
import type { OverlayLayer } from '../lib/api.js';

interface MapExplorerProps {
  sites: EvaluatedSite[];
  selectedSiteId: string | null;
  onSelectSite: (siteId: string) => void;
  layers: OverlayLayer[];
  activeLayerTypes: Set<string>;
  onToggleLayerType: (layerType: string) => void;
}

const TIER_COLORS: Record<SuitabilityTier, string> = {
  Optimal: '#10b981',
  Viable: '#0ea5e9',
  Challenging: '#f59e0b',
  Disqualified: '#f43f5e',
};

const LAYER_META: Array<{ type: OverlayLayerType; label: string; color: string }> = [
  { type: 'power', label: 'Power Grid', color: '#facc15' },
  { type: 'fiber', label: 'Fiber Trunks', color: '#38bdf8' },
  { type: 'flood', label: 'Flood Zones', color: '#fb7185' },
  { type: 'protected', label: 'Protected Areas', color: '#34d399' },
  { type: 'community', label: 'Community Risk', color: '#fb923c' },
];

function createSitePin(score: number, tier: SuitabilityTier, isSelected: boolean): L.DivIcon {
  const fill = TIER_COLORS[tier];
  const ring = isSelected ? '#ffffff' : '#0f172a';
  const size = isSelected ? 38 : 32;
  const label = tier === 'Disqualified' ? 'X' : String(Math.round(score));

  return L.divIcon({
    className: 'custom-site-pin',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<div style="width:${size}px;height:${size}px;border-radius:9999px;background:${fill};border:2.5px solid ${ring};display:flex;align-items:center;justify-content:center;color:#0f172a;font-weight:700;font-size:11px;box-shadow:0 4px 12px rgba(0,0,0,0.45);">${label}</div>`,
  });
}

function MapFlyToSelected({ selected }: { selected: EvaluatedSite | undefined }) {
  const map = useMap();

  useEffect(() => {
    if (selected) {
      map.setView([selected.site.latitude, selected.site.longitude], Math.max(map.getZoom(), 4), {
        animate: true,
      });
    }
  }, [map, selected]);

  return null;
}

export function MapExplorer({
  sites,
  selectedSiteId,
  onSelectSite,
  layers,
  activeLayerTypes,
  onToggleLayerType,
}: MapExplorerProps) {
  const selected = sites.find((s) => s.site.id === selectedSiteId);
  const visibleLayers = layers.filter((layer) => activeLayerTypes.has(layer.layerType));

  return (
    <section
      aria-label="Interactive Geospatial Site Map"
      className="relative flex h-[420px] flex-col overflow-hidden rounded-xl border border-slate-800 bg-slate-900 lg:h-full"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-slate-900/95 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Map overlay layers">
          {LAYER_META.map((layer) => {
            const active = activeLayerTypes.has(layer.type);
            return (
              <button
                key={layer.type}
                type="button"
                aria-pressed={active}
                onClick={() => onToggleLayerType(layer.type)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-sky-400 ${
                  active
                    ? 'border-slate-500 bg-slate-800 text-slate-100'
                    : 'border-slate-800 bg-slate-950/60 text-slate-400 hover:text-slate-200'
                }`}
              >
                <span
                  aria-hidden="true"
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: layer.color }}
                />
                <span>{layer.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3 text-[11px] text-slate-300">
          {(['Optimal', 'Viable', 'Challenging', 'Disqualified'] as const).map((tier) => (
            <span key={tier} className="inline-flex items-center gap-1">
              <span
                aria-hidden="true"
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: TIER_COLORS[tier] }}
              />
              {tier}
            </span>
          ))}
        </div>
      </div>

      <div className="relative flex-1">
        <MapContainer
          center={[28, 22]}
          zoom={2}
          minZoom={2}
          className="h-full w-full"
          scrollWheelZoom={true}
        >
          <TileLayer
            attribution="&copy; OpenStreetMap contributors"
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />

          <MapFlyToSelected selected={selected} />

          {visibleLayers.map((layer) => {
            const meta = LAYER_META.find((m) => m.type === layer.layerType);
            const color = meta?.color ?? '#38bdf8';
            return (
              <GeoJSON
                key={layer.id}
                data={layer.geojson}
                style={{
                  color,
                  weight: 2.5,
                  opacity: 0.85,
                  fillColor: color,
                  fillOpacity: 0.18,
                }}
              />
            );
          })}

          {sites.map((item) => (
            <Marker
              key={item.site.id}
              position={[item.site.latitude, item.site.longitude]}
              icon={createSitePin(
                item.evaluation.compositeScore,
                item.evaluation.tier,
                item.site.id === selectedSiteId,
              )}
              eventHandlers={{
                click: () => onSelectSite(item.site.id),
              }}
            >
              <Popup>
                <div className="min-w-[180px] text-slate-900">
                  <p className="font-semibold">{item.site.name}</p>
                  <p className="text-xs text-slate-600">
                    {item.site.region} · {item.site.country}
                  </p>
                  <p className="mt-1 text-xs font-medium">
                    Tier: {item.evaluation.tier} ({item.evaluation.compositeScore}/100)
                  </p>
                  <p className="text-xs text-slate-700">
                    Power: {item.site.geographical.availableGridMw} MW · Permit:{' '}
                    {item.site.legal.estPermittingMonths} mos
                  </p>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>
    </section>
  );
}
