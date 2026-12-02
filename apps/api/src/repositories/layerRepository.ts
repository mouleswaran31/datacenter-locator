import type { DatabaseSync } from 'node:sqlite';
import type { OverlayLayerType } from '@datacenter/shared';

export interface OverlayLayerRecord {
  id: string;
  layerType: OverlayLayerType;
  name: string;
  description: string;
  geojson: Record<string, unknown>;
}

export interface LayerRepository {
  findAll(type?: OverlayLayerType): OverlayLayerRecord[];
}

interface OverlayRow {
  id: string;
  layer_type: OverlayLayerType;
  name: string;
  description: string;
  geojson: string;
}

export class SqliteLayerRepository implements LayerRepository {
  constructor(private readonly db: DatabaseSync) {}

  findAll(type?: OverlayLayerType): OverlayLayerRecord[] {
    const stmt = type
      ? this.db.prepare(
          'SELECT id, layer_type, name, description, geojson FROM overlay_layers WHERE layer_type = ? ORDER BY name ASC',
        )
      : this.db.prepare(
          'SELECT id, layer_type, name, description, geojson FROM overlay_layers ORDER BY layer_type ASC, name ASC',
        );

    const rows = (type ? stmt.all(type) : stmt.all()) as unknown as OverlayRow[];
    return rows.map((row) => ({
      id: row.id,
      layerType: row.layer_type,
      name: row.name,
      description: row.description,
      geojson: JSON.parse(row.geojson) as Record<string, unknown>,
    }));
  }
}
