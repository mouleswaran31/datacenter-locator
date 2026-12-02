import { z } from 'zod';
import { CandidateSiteSchema, PillarNameSchema } from './site.js';

export const CoolingStrategySchema = z.enum([
  'air_economizer',
  'closed_loop_liquid',
  'evaporative',
]);
export type CoolingStrategy = z.infer<typeof CoolingStrategySchema>;

export const WeightProfileSchema = z.object({
  environmental: z.number().min(0).max(100),
  legal: z.number().min(0).max(100),
  geographical: z.number().min(0).max(100),
  community: z.number().min(0).max(100),
});
export type WeightProfile = z.infer<typeof WeightProfileSchema>;

export const NormalizedWeightProfileSchema = z.object({
  environmental: z.number().min(0).max(1),
  legal: z.number().min(0).max(1),
  geographical: z.number().min(0).max(1),
  community: z.number().min(0).max(1),
});
export type NormalizedWeightProfile = z.infer<typeof NormalizedWeightProfileSchema>;

export const EvaluationConstraintsSchema = z.object({
  requiredMw: z.number().min(1).max(1000).default(40),
  coolingStrategy: CoolingStrategySchema.default('closed_loop_liquid'),
  maxPermittingMonths: z.number().int().min(1).max(60).default(24),
  strictFloodExclusion: z.boolean().default(true),
});
export type EvaluationConstraints = z.infer<typeof EvaluationConstraintsSchema>;

export const HardStopBlockerSchema = z.object({
  code: z.string(),
  pillar: PillarNameSchema,
  severity: z.enum(['critical', 'warning']),
  title: z.string(),
  detail: z.string(),
});
export type HardStopBlocker = z.infer<typeof HardStopBlockerSchema>;

export const FactorContributionSchema = z.object({
  key: z.string(),
  label: z.string(),
  score: z.number().min(0).max(100),
  weight: z.number().min(0).max(1),
  displayValue: z.string(),
});
export type FactorContribution = z.infer<typeof FactorContributionSchema>;

export const PillarScoreBreakdownSchema = z.object({
  pillar: PillarNameSchema,
  score: z.number().min(0).max(100),
  weightedContribution: z.number().min(0).max(100),
  factors: z.array(FactorContributionSchema),
});
export type PillarScoreBreakdown = z.infer<typeof PillarScoreBreakdownSchema>;

export const SuitabilityTierSchema = z.enum([
  'Optimal',
  'Viable',
  'Challenging',
  'Disqualified',
]);
export type SuitabilityTier = z.infer<typeof SuitabilityTierSchema>;

export const SiteEvaluationResultSchema = z.object({
  compositeScore: z.number().min(0).max(100),
  rawWeightedScore: z.number().min(0).max(100),
  tier: SuitabilityTierSchema,
  disqualified: z.boolean(),
  normalizedWeights: NormalizedWeightProfileSchema,
  pillarScores: z.object({
    environmental: PillarScoreBreakdownSchema,
    legal: PillarScoreBreakdownSchema,
    geographical: PillarScoreBreakdownSchema,
    community: PillarScoreBreakdownSchema,
  }),
  blockers: z.array(HardStopBlockerSchema),
  warnings: z.array(HardStopBlockerSchema),
  estimatedPue: z.number(),
  estimatedWueLPerKwh: z.number(),
  strengths: z.array(z.string()),
  risks: z.array(z.string()),
});
export type SiteEvaluationResult = z.infer<typeof SiteEvaluationResultSchema>;

export const EvaluatedSiteSchema = z.object({
  site: CandidateSiteSchema,
  evaluation: SiteEvaluationResultSchema,
});
export type EvaluatedSite = z.infer<typeof EvaluatedSiteSchema>;

export const ScoringPresetSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  weights: WeightProfileSchema,
  constraints: EvaluationConstraintsSchema,
});
export type ScoringPreset = z.infer<typeof ScoringPresetSchema>;
