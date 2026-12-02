import type { DatabaseSync } from 'node:sqlite';
import type { PillarName, SiteCitation } from '@datacenter/shared';

export interface SourceRegistryEntry extends SiteCitation {
  siteId: string;
  siteName: string;
}

export interface SourceRepository {
  listCitations(pillar?: PillarName): SourceRegistryEntry[];
}

interface CitationJoinRow {
  id: string;
  site_id: string;
  site_name: string;
  pillar: PillarName;
  source_name: string;
  source_type: string;
  reliability_tier: SiteCitation['reliabilityTier'];
  verified_at: string;
  excerpt: string;
}

export class SqliteSourceRepository implements SourceRepository {
  constructor(private readonly db: DatabaseSync) {}

  listCitations(pillar?: PillarName): SourceRegistryEntry[] {
    const baseSql = `
      SELECT c.id, c.site_id, s.name AS site_name, c.pillar, c.source_name,
             c.source_type, c.reliability_tier, c.verified_at, c.excerpt
      FROM site_citations c
      INNER JOIN sites s ON s.id = c.site_id
    `;

    const stmt = pillar
      ? this.db.prepare(`${baseSql} WHERE c.pillar = ? ORDER BY c.verified_at DESC`)
      : this.db.prepare(`${baseSql} ORDER BY c.verified_at DESC`);

    const rows = (pillar ? stmt.all(pillar) : stmt.all()) as unknown as CitationJoinRow[];
    return rows.map((row) => ({
      id: row.id,
      siteId: row.site_id,
      siteName: row.site_name,
      pillar: row.pillar,
      sourceName: row.source_name,
      sourceType: row.source_type,
      reliabilityTier: row.reliability_tier,
      verifiedAt: row.verified_at,
      excerpt: row.excerpt,
    }));
  }
}
