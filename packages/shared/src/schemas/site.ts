import { z } from 'zod';

export const PillarNameSchema = z.enum([
  'environmental',
  'legal',
  'geographical',
  'community',
]);
export type PillarName = z.infer<typeof PillarNameSchema>;

export const FloodRiskTierSchema = z.enum(['none', 'low', 'moderate', 'high_100yr']);
export type FloodRiskTier = z.infer<typeof FloodRiskTierSchema>;

export const WildfireRiskTierSchema = z.enum(['low', 'moderate', 'high']);
export type WildfireRiskTier = z.infer<typeof WildfireRiskTierSchema>;

export const ZoningStatusSchema = z.enum([
  'industrial_approved',
  'tech_park',
  'mixed_rezoning_required',
  'prohibited',
]);
export type ZoningStatus = z.infer<typeof ZoningStatusSchema>;

export const DataSovereigntyTierSchema = z.enum(['aligned', 'conditional', 'restricted']);
export type DataSovereigntyTier = z.infer<typeof DataSovereigntyTierSchema>;

export const ResourceCompetitionRiskSchema = z.enum(['low', 'moderate', 'high']);
export type ResourceCompetitionRisk = z.infer<typeof ResourceCompetitionRiskSchema>;

export const EnvironmentalProfileSchema = z.object({
  waterStressIndex: z.number().min(0).max(5),
  floodRiskTier: FloodRiskTierSchema,
  avgAmbientTempC: z.number().min(-30).max(55),
  freeCoolingHoursYr: z.number().min(0).max(8760),
  renewableGridPct: z.number().min(0).max(100),
  protectedAreaOverlap: z.boolean(),
  protectedBufferKm: z.number().min(0).max(500),
  seismicRiskIndex: z.number().min(0).max(10),
  wildfireRiskTier: WildfireRiskTierSchema,
});
export type EnvironmentalProfile = z.infer<typeof EnvironmentalProfileSchema>;

export const LegalProfileSchema = z.object({
  zoningStatus: ZoningStatusSchema,
  eiaRequired: z.boolean(),
  estPermittingMonths: z.number().int().min(1).max(60),
  waterAllocationCapped: z.boolean(),
  taxIncentiveZone: z.boolean(),
  dataSovereigntyTier: DataSovereigntyTierSchema,
  regulatoryNotes: z.string().min(1).max(1000),
});
export type LegalProfile = z.infer<typeof LegalProfileSchema>;

export const GeographicalProfileSchema = z.object({
  substationDistanceKm: z.number().min(0).max(500),
  availableGridMw: z.number().min(0).max(2000),
  dualFeedRedundant: z.boolean(),
  fiberDistanceKm: z.number().min(0).max(500),
  ixpLatencyMs: z.number().min(0).max(500),
  terrainSlopeDeg: z.number().min(0).max(45),
  highwayAccessKm: z.number().min(0).max(500),
});
export type GeographicalProfile = z.infer<typeof GeographicalProfileSchema>;

export const CommunityProfileSchema = z.object({
  nearestResidentialKm: z.number().min(0).max(200),
  communitySentimentScore: z.number().min(0).max(100),
  resourceCompetitionRisk: ResourceCompetitionRiskSchema,
  skilledWorkforceIndex: z.number().min(0).max(100),
  publicHearingRequired: z.boolean(),
});
export type CommunityProfile = z.infer<typeof CommunityProfileSchema>;

export const SourceReliabilityTierSchema = z.enum(['primary_agency', 'utility_filing', 'satellite_gis', 'community_record']);
export type SourceReliabilityTier = z.infer<typeof SourceReliabilityTierSchema>;

export const SiteCitationSchema = z.object({
  id: z.string().min(1),
  pillar: PillarNameSchema,
  sourceName: z.string().min(1).max(200),
  sourceType: z.string().min(1).max(100),
  reliabilityTier: SourceReliabilityTierSchema,
  verifiedAt: z.string().min(1),
  excerpt: z.string().min(1).max(500),
});
export type SiteCitation = z.infer<typeof SiteCitationSchema>;

export const CandidateSiteInputSchema = z.object({
  name: z.string().min(2).max(160),
  region: z.string().min(2).max(100),
  country: z.string().min(2).max(100),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  parcelAcres: z.number().min(1).max(50000),
  summary: z.string().min(5).max(1000),
  environmental: EnvironmentalProfileSchema,
  legal: LegalProfileSchema,
  geographical: GeographicalProfileSchema,
  community: CommunityProfileSchema,
  citations: z.array(SiteCitationSchema.omit({ id: true })).optional(),
});
export type CandidateSiteInput = z.infer<typeof CandidateSiteInputSchema>;

export const CandidateSiteSchema = CandidateSiteInputSchema.extend({
  id: z.string().min(1),
  slug: z.string().min(1),
  createdAt: z.string(),
  updatedAt: z.string(),
  citations: z.array(SiteCitationSchema),
});
export type CandidateSite = z.infer<typeof CandidateSiteSchema>;
