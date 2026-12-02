import type {
  CandidateSiteInput,
  EvaluatedSite,
  EvaluationConstraints,
  PaginationMeta,
  SiteEvaluationResult,
  SitesQuery,
  WeightProfile,
} from '@datacenter/shared';
import {
  evaluateSite,
  getPresetById,
} from '@datacenter/shared';
import type { SiteRepository } from '../repositories/siteRepository.js';

export interface EvaluatedSitesPage {
  items: EvaluatedSite[];
  meta: PaginationMeta;
  regions: string[];
}

export function resolveEvaluationOptions(query: Partial<SitesQuery>): {
  weights?: Partial<WeightProfile>;
  constraints?: Partial<EvaluationConstraints>;
} {
  const preset = query.preset ? getPresetById(query.preset) : undefined;
  const weights: Partial<WeightProfile> = {
    ...(preset?.weights ?? {}),
  };

  if (typeof query.wEnv === 'number') weights.environmental = query.wEnv;
  if (typeof query.wLegal === 'number') weights.legal = query.wLegal;
  if (typeof query.wGeo === 'number') weights.geographical = query.wGeo;
  if (typeof query.wComm === 'number') weights.community = query.wComm;

  const constraints: Partial<EvaluationConstraints> = {
    ...(preset?.constraints ?? {}),
  };
  if (typeof query.requiredMw === 'number') constraints.requiredMw = query.requiredMw;
  if (query.coolingStrategy) constraints.coolingStrategy = query.coolingStrategy;
  if (typeof query.maxPermittingMonths === 'number') {
    constraints.maxPermittingMonths = query.maxPermittingMonths;
  }
  if (typeof query.strictFloodExclusion === 'boolean') {
    constraints.strictFloodExclusion = query.strictFloodExclusion;
  }

  return { weights, constraints };
}

export class SiteService {
  constructor(private readonly siteRepo: SiteRepository) {}

  listEvaluatedSites(query: SitesQuery): EvaluatedSitesPage {
    const allSites = this.siteRepo.findAll();
    const regions = Array.from(new Set(allSites.map((s) => s.region))).sort();

    const filteredSites = this.siteRepo.findAll({
      ...(query.search ? { search: query.search } : {}),
      ...(query.region ? { region: query.region } : {}),
      ...(typeof query.minMw === 'number' ? { minMw: query.minMw } : {}),
    });

    const evalOptions = resolveEvaluationOptions(query);
    let evaluated: EvaluatedSite[] = filteredSites.map((site) => ({
      site,
      evaluation: evaluateSite(site, evalOptions),
    }));

    if (query.excludeDisqualified) {
      evaluated = evaluated.filter((item) => !item.evaluation.disqualified);
    }

    evaluated.sort((a, b) => {
      if (a.evaluation.disqualified !== b.evaluation.disqualified) {
        return a.evaluation.disqualified ? 1 : -1;
      }
      if (b.evaluation.compositeScore !== a.evaluation.compositeScore) {
        return b.evaluation.compositeScore - a.evaluation.compositeScore;
      }
      return b.evaluation.rawWeightedScore - a.evaluation.rawWeightedScore;
    });

    const total = evaluated.length;
    const totalPages = Math.max(1, Math.ceil(total / query.per_page));
    const page = Math.min(query.page, totalPages);
    const offset = (page - 1) * query.per_page;

    return {
      items: evaluated.slice(offset, offset + query.per_page),
      meta: {
        total,
        page,
        per_page: query.per_page,
        total_pages: totalPages,
      },
      regions,
    };
  }

  getEvaluatedSiteById(
    id: string,
    query: Partial<SitesQuery> = {},
  ): EvaluatedSite | null {
    const site = this.siteRepo.findById(id);
    if (!site) {
      return null;
    }
    const evalOptions = resolveEvaluationOptions(query);
    return {
      site,
      evaluation: evaluateSite(site, evalOptions),
    };
  }

  evaluateCustomSite(
    site: CandidateSiteInput,
    weights?: Partial<WeightProfile>,
    constraints?: Partial<EvaluationConstraints>,
  ): SiteEvaluationResult {
    return evaluateSite(site, {
      ...(weights ? { weights } : {}),
      ...(constraints ? { constraints } : {}),
    });
  }
}
