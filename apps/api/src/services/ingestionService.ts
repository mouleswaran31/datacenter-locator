import type {
  EvaluatedSite,
  IngestSiteRequest,
} from '@datacenter/shared';
import { evaluateSite } from '@datacenter/shared';
import type { SiteRepository } from '../repositories/siteRepository.js';

export class IngestionService {
  constructor(private readonly siteRepo: SiteRepository) {}

  ingestSite(payload: IngestSiteRequest): EvaluatedSite {
    const { sourceRecord, ...siteInput } = payload;
    const citations = [...(siteInput.citations ?? [])];

    if (sourceRecord) {
      citations.push({
        pillar: sourceRecord.pillar,
        sourceName: sourceRecord.sourceName,
        sourceType: sourceRecord.sourceType,
        reliabilityTier: sourceRecord.reliabilityTier,
        verifiedAt: new Date().toISOString().slice(0, 10),
        excerpt: sourceRecord.excerpt,
      });
    }

    const created = this.siteRepo.createSiteWithProfiles({
      ...siteInput,
      citations,
    });

    return {
      site: created,
      evaluation: evaluateSite(created),
    };
  }
}
