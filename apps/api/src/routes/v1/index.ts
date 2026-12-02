import { Router } from 'express';
import {
  CompareSitesRequestSchema,
  EvaluateCustomSiteRequestSchema,
  IngestSiteRequestSchema,
  OverlayQuerySchema,
  PillarNameSchema,
  SCORING_PRESETS,
  SitesQuerySchema,
} from '@datacenter/shared';
import type {
  CompareSitesRequest,
  EvaluateCustomSiteRequest,
  IngestSiteRequest,
  PillarName,
  SitesQuery,
} from '@datacenter/shared';
import { z } from 'zod';
import { validateBody, validateQuery } from '../../middleware/validate.js';
import { HttpError } from '../../middleware/errorHandler.js';
import { writeRateLimiter } from '../../middleware/security.js';
import type { SiteService } from '../../services/siteService.js';
import type { ComparisonService } from '../../services/comparisonService.js';
import type { IngestionService } from '../../services/ingestionService.js';
import type { LayerRepository } from '../../repositories/layerRepository.js';
import type { SourceRepository } from '../../repositories/sourceRepository.js';
import type { SiteRepository } from '../../repositories/siteRepository.js';

export interface V1RouterDeps {
  siteRepo: SiteRepository;
  layerRepo: LayerRepository;
  sourceRepo: SourceRepository;
  siteService: SiteService;
  comparisonService: ComparisonService;
  ingestionService: IngestionService;
}

const SourcesQuerySchema = z.object({
  pillar: PillarNameSchema.optional(),
});

function buildPageUrl(query: SitesQuery, targetPage: number): string {
  const params = new URLSearchParams();
  if (query.search) params.set('search', query.search);
  if (query.region) params.set('region', query.region);
  if (typeof query.minMw === 'number') params.set('minMw', String(query.minMw));
  if (query.excludeDisqualified) params.set('excludeDisqualified', 'true');
  if (query.preset) params.set('preset', query.preset);
  params.set('page', String(targetPage));
  params.set('per_page', String(query.per_page));
  return `/api/v1/sites?${params.toString()}`;
}

export function createV1Router(deps: V1RouterDeps): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const totalSites = deps.siteRepo.findAll().length;
    res.status(200).json({
      data: {
        status: 'ok',
        database: 'connected',
        totalSites,
        timestamp: new Date().toISOString(),
      },
    });
  });

  router.get('/presets', (_req, res) => {
    res.status(200).json({ data: SCORING_PRESETS });
  });

  router.get('/layers', validateQuery(OverlayQuerySchema), (_req, res) => {
    const { type } = res.locals.validatedQuery as z.infer<typeof OverlayQuerySchema>;
    const layers = deps.layerRepo.findAll(type);
    res.status(200).json({ data: layers });
  });

  router.get('/sources', validateQuery(SourcesQuerySchema), (_req, res) => {
    const { pillar } = res.locals.validatedQuery as { pillar?: PillarName };
    const citations = deps.sourceRepo.listCitations(pillar);
    res.status(200).json({ data: citations });
  });

  router.post(
    '/sources/ingest',
    writeRateLimiter,
    validateBody(IngestSiteRequestSchema),
    (_req, res) => {
      const payload = res.locals.validatedBody as IngestSiteRequest;
      const created = deps.ingestionService.ingestSite(payload);
      res.status(201).location(`/api/v1/sites/${created.site.id}`).json({
        data: created,
      });
    },
  );

  router.get('/sites', validateQuery(SitesQuerySchema), (_req, res) => {
    const query = res.locals.validatedQuery as SitesQuery;
    const result = deps.siteService.listEvaluatedSites(query);
    const { page, total_pages } = result.meta;

    res.status(200).json({
      data: result.items,
      meta: {
        ...result.meta,
        regions: result.regions,
      },
      links: {
        self: buildPageUrl(query, page),
        next: page < total_pages ? buildPageUrl(query, page + 1) : null,
        last: buildPageUrl(query, total_pages),
      },
    });
  });

  router.get('/sites/:id', validateQuery(SitesQuerySchema.partial()), (req, res, next) => {
    const rawId = req.params.id;
    const id = Array.isArray(rawId) ? rawId[0] : rawId;
    if (!id) {
      next(new HttpError(400, 'invalid_id', 'Site ID is required'));
      return;
    }
    const query = (res.locals.validatedQuery ?? {}) as Partial<SitesQuery>;
    const evaluated = deps.siteService.getEvaluatedSiteById(id, query);
    if (!evaluated) {
      next(new HttpError(404, 'not_found', `Site "${id}" was not found`));
      return;
    }
    res.status(200).json({ data: evaluated });
  });

  router.post(
    '/sites/evaluate',
    writeRateLimiter,
    validateBody(EvaluateCustomSiteRequestSchema),
    (_req, res) => {
      const { site, weights, constraints } = res.locals
        .validatedBody as EvaluateCustomSiteRequest;
      const evaluation = deps.siteService.evaluateCustomSite(site, weights, constraints);
      res.status(200).json({ data: evaluation });
    },
  );

  router.post(
    '/sites/compare',
    validateBody(CompareSitesRequestSchema),
    (_req, res) => {
      const { siteIds, weights, constraints } = res.locals
        .validatedBody as CompareSitesRequest;
      const report = deps.comparisonService.compareSites(siteIds, weights, constraints);
      res.status(200).json({ data: report });
    },
  );

  return router;
}
