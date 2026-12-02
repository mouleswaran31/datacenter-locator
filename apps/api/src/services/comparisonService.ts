import type {
  EvaluatedSite,
  EvaluationConstraints,
  PillarName,
  WeightProfile,
} from '@datacenter/shared';
import { evaluateSite } from '@datacenter/shared';
import type { SiteRepository } from '../repositories/siteRepository.js';
import { HttpError } from '../middleware/errorHandler.js';

export interface SiteComparisonReport {
  sites: EvaluatedSite[];
  overallWinnerId: string;
  pillarWinners: Record<PillarName, string>;
  lowestPueSiteId: string;
  fastestPermitSiteId: string;
}

export class ComparisonService {
  constructor(private readonly siteRepo: SiteRepository) {}

  compareSites(
    siteIds: string[],
    weights?: Partial<WeightProfile>,
    constraints?: Partial<EvaluationConstraints>,
  ): SiteComparisonReport {
    const uniqueIds = Array.from(new Set(siteIds));
    if (uniqueIds.length < 2) {
      throw new HttpError(422, 'validation_error', 'At least 2 distinct siteIds are required for comparison');
    }

    const found = this.siteRepo.findByIds(uniqueIds);
    const byId = new Map(found.map((site) => [site.id, site]));
    const missing = uniqueIds.filter((id) => !byId.has(id));
    if (missing.length > 0) {
      throw new HttpError(404, 'not_found', `Sites not found: ${missing.join(', ')}`);
    }

    const evaluated: EvaluatedSite[] = uniqueIds.map((id) => {
      const site = byId.get(id)!;
      return {
        site,
        evaluation: evaluateSite(site, {
          ...(weights ? { weights } : {}),
          ...(constraints ? { constraints } : {}),
        }),
      };
    });

    const pickWinner = (selector: (item: EvaluatedSite) => number, mode: 'max' | 'min' = 'max'): string => {
      const sorted = [...evaluated].sort((a, b) => {
        const diff = selector(a) - selector(b);
        return mode === 'max' ? -diff : diff;
      });
      return sorted[0]!.site.id;
    };

    return {
      sites: evaluated,
      overallWinnerId: pickWinner((i) => i.evaluation.compositeScore, 'max'),
      pillarWinners: {
        environmental: pickWinner((i) => i.evaluation.pillarScores.environmental.score, 'max'),
        legal: pickWinner((i) => i.evaluation.pillarScores.legal.score, 'max'),
        geographical: pickWinner((i) => i.evaluation.pillarScores.geographical.score, 'max'),
        community: pickWinner((i) => i.evaluation.pillarScores.community.score, 'max'),
      },
      lowestPueSiteId: pickWinner((i) => i.evaluation.estimatedPue, 'min'),
      fastestPermitSiteId: pickWinner((i) => i.site.legal.estPermittingMonths, 'min'),
    };
  }
}
