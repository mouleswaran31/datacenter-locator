import { z } from 'zod';
import { CandidateSiteInputSchema, PillarNameSchema, SourceReliabilityTierSchema } from './site.js';
import { CoolingStrategySchema, EvaluationConstraintsSchema, WeightProfileSchema } from './scoring.js';

export const SitesQuerySchema = z.object({
  search: z.string().max(120).optional(),
  region: z.string().max(100).optional(),
  minMw: z.coerce.number().min(0).max(2000).optional(),
  excludeDisqualified: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  preset: z.string().max(64).optional(),
  wEnv: z.coerce.number().min(0).max(100).optional(),
  wLegal: z.coerce.number().min(0).max(100).optional(),
  wGeo: z.coerce.number().min(0).max(100).optional(),
  wComm: z.coerce.number().min(0).max(100).optional(),
  requiredMw: z.coerce.number().min(1).max(1000).optional(),
  coolingStrategy: CoolingStrategySchema.optional(),
  maxPermittingMonths: z.coerce.number().int().min(1).max(60).optional(),
  strictFloodExclusion: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  per_page: z.coerce.number().int().min(1).max(50).default(20),
});
export type SitesQuery = z.infer<typeof SitesQuerySchema>;

export const EvaluateCustomSiteRequestSchema = z.object({
  site: CandidateSiteInputSchema,
  weights: WeightProfileSchema.optional(),
  constraints: EvaluationConstraintsSchema.partial().optional(),
});
export type EvaluateCustomSiteRequest = z.infer<typeof EvaluateCustomSiteRequestSchema>;

export const CompareSitesRequestSchema = z.object({
  siteIds: z.array(z.string().min(1)).min(2).max(4),
  weights: WeightProfileSchema.optional(),
  constraints: EvaluationConstraintsSchema.partial().optional(),
});
export type CompareSitesRequest = z.infer<typeof CompareSitesRequestSchema>;

export const OverlayLayerTypeSchema = z.enum([
  'power',
  'fiber',
  'flood',
  'protected',
  'community',
]);
export type OverlayLayerType = z.infer<typeof OverlayLayerTypeSchema>;

export const OverlayQuerySchema = z.object({
  type: OverlayLayerTypeSchema.optional(),
});

export const IngestSiteRequestSchema = CandidateSiteInputSchema.extend({
  sourceRecord: z
    .object({
      sourceName: z.string().min(2).max(200),
      sourceType: z.string().min(2).max(100),
      reliabilityTier: SourceReliabilityTierSchema,
      pillar: PillarNameSchema,
      excerpt: z.string().min(5).max(500),
    })
    .optional(),
});
export type IngestSiteRequest = z.infer<typeof IngestSiteRequestSchema>;

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: Array<{
      field: string;
      message: string;
      code: string;
    }>;
  };
}

export interface PaginationMeta {
  total: number;
  page: number;
  per_page: number;
  total_pages: number;
}
