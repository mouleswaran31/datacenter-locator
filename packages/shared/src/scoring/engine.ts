import type {
  CandidateSiteInput,
  PillarName,
} from '../schemas/site.js';
import type {
  CoolingStrategy,
  EvaluationConstraints,
  FactorContribution,
  HardStopBlocker,
  NormalizedWeightProfile,
  PillarScoreBreakdown,
  SiteEvaluationResult,
  SuitabilityTier,
  WeightProfile,
} from '../schemas/scoring.js';
import { EvaluationConstraintsSchema } from '../schemas/scoring.js';

export interface EvaluateSiteOptions {
  weights?: Partial<WeightProfile>;
  constraints?: Partial<EvaluationConstraints>;
}

const DEFAULT_WEIGHTS: WeightProfile = {
  environmental: 25,
  legal: 25,
  geographical: 30,
  community: 20,
};

function clamp(value: number, min = 0, max = 100): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export function normalizeWeights(weights: WeightProfile): NormalizedWeightProfile {
  const env = Math.max(0, weights.environmental);
  const legal = Math.max(0, weights.legal);
  const geo = Math.max(0, weights.geographical);
  const comm = Math.max(0, weights.community);
  const total = env + legal + geo + comm;

  if (total <= 0) {
    return {
      environmental: 0.25,
      legal: 0.25,
      geographical: 0.25,
      community: 0.25,
    };
  }

  return {
    environmental: env / total,
    legal: legal / total,
    geographical: geo / total,
    community: comm / total,
  };
}

export function evaluateHardConstraints(
  site: CandidateSiteInput,
  constraints: EvaluationConstraints,
): { blockers: HardStopBlocker[]; warnings: HardStopBlocker[] } {
  const blockers: HardStopBlocker[] = [];
  const warnings: HardStopBlocker[] = [];

  if (site.environmental.protectedAreaOverlap) {
    blockers.push({
      code: 'PROTECTED_AREA_OVERLAP',
      pillar: 'environmental',
      severity: 'critical',
      title: 'Protected Habitat / Conservation Overlap',
      detail: 'Parcel intersects a legally protected ecological reserve or wetland buffer.',
    });
  }

  if (site.environmental.floodRiskTier === 'high_100yr') {
    const floodItem: HardStopBlocker = {
      code: 'HIGH_FLOOD_RISK',
      pillar: 'environmental',
      severity: constraints.strictFloodExclusion ? 'critical' : 'warning',
      title: '100-Year Floodplain Exposure',
      detail: 'Site sits inside a 100-year flood zone requiring major civil elevation or exclusion.',
    };
    if (constraints.strictFloodExclusion) {
      blockers.push(floodItem);
    } else {
      warnings.push(floodItem);
    }
  }

  if (site.legal.zoningStatus === 'prohibited') {
    blockers.push({
      code: 'ZONING_PROHIBITED',
      pillar: 'legal',
      severity: 'critical',
      title: 'Prohibited Land-Use Zoning',
      detail: 'Current municipal zoning prohibits hyperscale industrial or data centre facilities.',
    });
  }

  if (site.geographical.availableGridMw < constraints.requiredMw) {
    blockers.push({
      code: 'INSUFFICIENT_GRID_MW',
      pillar: 'geographical',
      severity: 'critical',
      title: 'Insufficient Substation Grid Headroom',
      detail: `Available capacity (${site.geographical.availableGridMw} MW) is below required ${constraints.requiredMw} MW.`,
    });
  }

  if (site.legal.waterAllocationCapped) {
    if (constraints.coolingStrategy === 'evaporative') {
      blockers.push({
        code: 'WATER_CAP_EVAPORATIVE',
        pillar: 'legal',
        severity: 'critical',
        title: 'Evaporative Cooling Blocked by Water Cap',
        detail: 'Municipal water extraction cap prohibits evaporative cooling; switch to closed-loop liquid or air economizer.',
      });
    } else {
      warnings.push({
        code: 'WATER_ALLOCATION_CAPPED',
        pillar: 'legal',
        severity: 'warning',
        title: 'Municipal Water Allocation Cap',
        detail: 'Site enforces strict water draw limits; closed-loop or dry cooling design is mandatory.',
      });
    }
  }

  if (site.legal.estPermittingMonths > constraints.maxPermittingMonths) {
    warnings.push({
      code: 'PERMITTING_TIMELINE_EXCEEDED',
      pillar: 'legal',
      severity: 'warning',
      title: 'Permitting Timeline Exceeds Target',
      detail: `Estimated ${site.legal.estPermittingMonths} months exceeds ${constraints.maxPermittingMonths}-month target.`,
    });
  }

  if (site.legal.dataSovereigntyTier === 'restricted') {
    warnings.push({
      code: 'DATA_SOVEREIGNTY_RESTRICTED',
      pillar: 'legal',
      severity: 'warning',
      title: 'Cross-Border Data Residency Restrictions',
      detail: 'Jurisdiction enforces strict localization rules that limit multi-region workloads.',
    });
  }

  if (site.community.resourceCompetitionRisk === 'high') {
    warnings.push({
      code: 'HIGH_COMMUNITY_COMPETITION',
      pillar: 'community',
      severity: 'warning',
      title: 'High Utility / Water Competition Risk',
      detail: 'Local residential or agricultural demand competes heavily for grid and water allocations.',
    });
  }

  return { blockers, warnings };
}

function weightedFactorSum(
  pillar: PillarName,
  weightShare: number,
  factors: FactorContribution[],
): PillarScoreBreakdown {
  const score = round1(
    clamp(factors.reduce((sum, f) => sum + f.score * f.weight, 0)),
  );
  return {
    pillar,
    score,
    weightedContribution: round1(score * weightShare),
    factors,
  };
}

function scoreEnvironmental(
  site: CandidateSiteInput,
  weightShare: number,
  coolingStrategy: CoolingStrategy,
): PillarScoreBreakdown {
  const e = site.environmental;
  const waterPenaltyFactor = coolingStrategy === 'evaporative' ? 20 : 12;
  const waterScore = clamp(100 - e.waterStressIndex * waterPenaltyFactor);
  const floodMap: Record<typeof e.floodRiskTier, number> = {
    none: 100,
    low: 82,
    moderate: 52,
    high_100yr: 10,
  };
  const floodScore = floodMap[e.floodRiskTier];
  const renewableScore = clamp(e.renewableGridPct);
  const freeCoolingScore = clamp((e.freeCoolingHoursYr / 8760) * 100);
  const wildfireMap: Record<typeof e.wildfireRiskTier, number> = {
    low: 95,
    moderate: 65,
    high: 25,
  };
  const hazardScore = clamp(
    (100 - e.seismicRiskIndex * 8) * 0.55 + wildfireMap[e.wildfireRiskTier] * 0.45,
  );
  const ecoScore = e.protectedAreaOverlap ? 0 : clamp(40 + e.protectedBufferKm * 4);

  return weightedFactorSum('environmental', weightShare, [
    {
      key: 'renewableGridPct',
      label: 'Renewable Grid Mix',
      score: round1(renewableScore),
      weight: 0.24,
      displayValue: `${e.renewableGridPct}%`,
    },
    {
      key: 'waterStressIndex',
      label: 'Water Stress Resilience',
      score: round1(waterScore),
      weight: 0.22,
      displayValue: `${e.waterStressIndex.toFixed(1)} / 5.0`,
    },
    {
      key: 'floodRiskTier',
      label: 'Flood Resilience',
      score: round1(floodScore),
      weight: 0.18,
      displayValue: e.floodRiskTier,
    },
    {
      key: 'freeCoolingHoursYr',
      label: 'Free-Cooling Climate',
      score: round1(freeCoolingScore),
      weight: 0.14,
      displayValue: `${e.freeCoolingHoursYr.toLocaleString()} hrs/yr`,
    },
    {
      key: 'naturalHazards',
      label: 'Seismic & Wildfire Safety',
      score: round1(hazardScore),
      weight: 0.12,
      displayValue: `Seismic ${e.seismicRiskIndex}/10 · Wildfire ${e.wildfireRiskTier}`,
    },
    {
      key: 'protectedBufferKm',
      label: 'Ecological Buffer',
      score: round1(ecoScore),
      weight: 0.10,
      displayValue: e.protectedAreaOverlap ? 'Overlap' : `${e.protectedBufferKm} km buffer`,
    },
  ]);
}

function scoreLegal(
  site: CandidateSiteInput,
  weightShare: number,
): PillarScoreBreakdown {
  const l = site.legal;
  const zoningMap: Record<typeof l.zoningStatus, number> = {
    industrial_approved: 98,
    tech_park: 92,
    mixed_rezoning_required: 48,
    prohibited: 0,
  };
  const zoningScore = zoningMap[l.zoningStatus];
  const permittingScore = clamp(100 - ((l.estPermittingMonths - 3) / 36) * 85);
  const eiaScore = l.eiaRequired ? 62 : 95;
  const incentiveScore = l.taxIncentiveZone ? 95 : 55;
  const sovMap: Record<typeof l.dataSovereigntyTier, number> = {
    aligned: 96,
    conditional: 68,
    restricted: 35,
  };
  const sovereigntyScore = sovMap[l.dataSovereigntyTier];
  const waterPolicyScore = l.waterAllocationCapped ? 42 : 94;

  return weightedFactorSum('legal', weightShare, [
    {
      key: 'zoningStatus',
      label: 'Zoning Readiness',
      score: round1(zoningScore),
      weight: 0.30,
      displayValue: l.zoningStatus.replace(/_/g, ' '),
    },
    {
      key: 'estPermittingMonths',
      label: 'Permitting Speed',
      score: round1(permittingScore),
      weight: 0.25,
      displayValue: `${l.estPermittingMonths} mos`,
    },
    {
      key: 'dataSovereigntyTier',
      label: 'Data Sovereignty Posture',
      score: round1(sovereigntyScore),
      weight: 0.15,
      displayValue: l.dataSovereigntyTier,
    },
    {
      key: 'taxIncentiveZone',
      label: 'Tax & SEZ Incentives',
      score: round1(incentiveScore),
      weight: 0.10,
      displayValue: l.taxIncentiveZone ? 'Eligible' : 'Standard',
    },
    {
      key: 'eiaRequired',
      label: 'EIA Burden',
      score: round1(eiaScore),
      weight: 0.10,
      displayValue: l.eiaRequired ? 'Full EIA Required' : 'Streamlined',
    },
    {
      key: 'waterAllocationCapped',
      label: 'Water Rights Flexibility',
      score: round1(waterPolicyScore),
      weight: 0.10,
      displayValue: l.waterAllocationCapped ? 'Capped' : 'Unrestricted',
    },
  ]);
}

function scoreGeographical(
  site: CandidateSiteInput,
  weightShare: number,
  requiredMw: number,
): PillarScoreBreakdown {
  const g = site.geographical;
  const mwRatio = g.availableGridMw / Math.max(1, requiredMw);
  const gridCapacityScore = clamp(mwRatio >= 2 ? 100 : mwRatio * 50);
  const substationScore = clamp(100 - g.substationDistanceKm * 6);
  const redundancyScore = g.dualFeedRedundant ? 100 : 45;
  const fiberScore = clamp(100 - g.fiberDistanceKm * 8);
  const latencyScore = clamp(100 - g.ixpLatencyMs * 2.5);
  const terrainScore = clamp(100 - g.terrainSlopeDeg * 4 - g.highwayAccessKm * 2.5);

  return weightedFactorSum('geographical', weightShare, [
    {
      key: 'availableGridMw',
      label: 'Grid Capacity Headroom',
      score: round1(gridCapacityScore),
      weight: 0.28,
      displayValue: `${g.availableGridMw} MW`,
    },
    {
      key: 'substationDistanceKm',
      label: 'Substation Proximity',
      score: round1(substationScore),
      weight: 0.18,
      displayValue: `${g.substationDistanceKm} km`,
    },
    {
      key: 'dualFeedRedundant',
      label: 'Dual-Feed Redundancy',
      score: round1(redundancyScore),
      weight: 0.14,
      displayValue: g.dualFeedRedundant ? 'Dual N+1 Feed' : 'Single Feed',
    },
    {
      key: 'ixpLatencyMs',
      label: 'IXP Network Latency',
      score: round1(latencyScore),
      weight: 0.18,
      displayValue: `${g.ixpLatencyMs} ms`,
    },
    {
      key: 'fiberDistanceKm',
      label: 'Fiber Backbone Proximity',
      score: round1(fiberScore),
      weight: 0.12,
      displayValue: `${g.fiberDistanceKm} km`,
    },
    {
      key: 'terrainSlopeDeg',
      label: 'Terrain & Highway Access',
      score: round1(terrainScore),
      weight: 0.10,
      displayValue: `${g.terrainSlopeDeg}° slope · ${g.highwayAccessKm} km hwy`,
    },
  ]);
}

function scoreCommunity(
  site: CandidateSiteInput,
  weightShare: number,
): PillarScoreBreakdown {
  const c = site.community;
  const sentimentScore = clamp(c.communitySentimentScore);
  const bufferScore = clamp(30 + c.nearestResidentialKm * 15);
  const compMap: Record<typeof c.resourceCompetitionRisk, number> = {
    low: 95,
    moderate: 62,
    high: 22,
  };
  const competitionScore = compMap[c.resourceCompetitionRisk];
  const workforceScore = clamp(c.skilledWorkforceIndex);
  const hearingScore = c.publicHearingRequired ? 65 : 95;

  return weightedFactorSum('community', weightShare, [
    {
      key: 'communitySentimentScore',
      label: 'Community Sentiment',
      score: round1(sentimentScore),
      weight: 0.30,
      displayValue: `${c.communitySentimentScore} / 100`,
    },
    {
      key: 'nearestResidentialKm',
      label: 'Residential Acoustic Buffer',
      score: round1(bufferScore),
      weight: 0.22,
      displayValue: `${c.nearestResidentialKm} km`,
    },
    {
      key: 'resourceCompetitionRisk',
      label: 'Resource Competition Risk',
      score: round1(competitionScore),
      weight: 0.23,
      displayValue: c.resourceCompetitionRisk,
    },
    {
      key: 'skilledWorkforceIndex',
      label: 'Skilled Tech Workforce',
      score: round1(workforceScore),
      weight: 0.15,
      displayValue: `${c.skilledWorkforceIndex} / 100`,
    },
    {
      key: 'publicHearingRequired',
      label: 'Public Consultation Friction',
      score: round1(hearingScore),
      weight: 0.10,
      displayValue: c.publicHearingRequired ? 'Hearing Required' : 'Pre-Aligned',
    },
  ]);
}

function estimateEfficiency(
  site: CandidateSiteInput,
  coolingStrategy: CoolingStrategy,
): { estimatedPue: number; estimatedWueLPerKwh: number } {
  const climatePenalty = Math.max(0, site.environmental.avgAmbientTempC - 12) * 0.008;
  const freeCoolingBonus = (site.environmental.freeCoolingHoursYr / 8760) * 0.08;

  const basePueByStrategy: Record<CoolingStrategy, number> = {
    air_economizer: 1.21,
    closed_loop_liquid: 1.16,
    evaporative: 1.19,
  };

  const baseWueByStrategy: Record<CoolingStrategy, number> = {
    air_economizer: 0.18,
    closed_loop_liquid: 0.05,
    evaporative: 1.35,
  };

  const estimatedPue = round2(
    clamp(basePueByStrategy[coolingStrategy] + climatePenalty - freeCoolingBonus, 1.09, 1.65),
  );

  const stressAdd = coolingStrategy === 'evaporative'
    ? site.environmental.waterStressIndex * 0.08
    : 0;

  const estimatedWueLPerKwh = round2(
    clamp(baseWueByStrategy[coolingStrategy] + stressAdd, 0.02, 2.2),
  );

  return { estimatedPue, estimatedWueLPerKwh };
}

function deriveHighlights(
  pillarScores: SiteEvaluationResult['pillarScores'],
  blockers: HardStopBlocker[],
  warnings: HardStopBlocker[],
): { strengths: string[]; risks: string[] } {
  const allFactors = [
    ...pillarScores.environmental.factors,
    ...pillarScores.legal.factors,
    ...pillarScores.geographical.factors,
    ...pillarScores.community.factors,
  ];

  const strengths = [...allFactors]
    .filter((f) => f.score >= 82)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((f) => `${f.label}: ${f.displayValue}`);

  const factorRisks = [...allFactors]
    .filter((f) => f.score < 55)
    .sort((a, b) => a.score - b.score)
    .slice(0, 3)
    .map((f) => `${f.label}: ${f.displayValue}`);

  const blockerRisks = [...blockers, ...warnings].map((b) => b.title);
  const risks = Array.from(new Set([...blockerRisks, ...factorRisks])).slice(0, 5);

  return { strengths, risks };
}

function resolveTier(score: number, disqualified: boolean): SuitabilityTier {
  if (disqualified) return 'Disqualified';
  if (score >= 80) return 'Optimal';
  if (score >= 65) return 'Viable';
  return 'Challenging';
}

export function evaluateSite(
  site: CandidateSiteInput,
  options?: EvaluateSiteOptions,
): SiteEvaluationResult {
  const weights = normalizeWeights({
    environmental: options?.weights?.environmental ?? DEFAULT_WEIGHTS.environmental,
    legal: options?.weights?.legal ?? DEFAULT_WEIGHTS.legal,
    geographical: options?.weights?.geographical ?? DEFAULT_WEIGHTS.geographical,
    community: options?.weights?.community ?? DEFAULT_WEIGHTS.community,
  });

  const constraints = EvaluationConstraintsSchema.parse(options?.constraints ?? {});
  const { blockers, warnings } = evaluateHardConstraints(site, constraints);

  const environmental = scoreEnvironmental(site, weights.environmental, constraints.coolingStrategy);
  const legal = scoreLegal(site, weights.legal);
  const geographical = scoreGeographical(site, weights.geographical, constraints.requiredMw);
  const community = scoreCommunity(site, weights.community);

  const rawWeightedScore = round1(
    clamp(
      environmental.weightedContribution +
        legal.weightedContribution +
        geographical.weightedContribution +
        community.weightedContribution,
    ),
  );

  const disqualified = blockers.length > 0;
  const compositeScore = disqualified ? 0 : rawWeightedScore;
  const tier = resolveTier(compositeScore, disqualified);
  const pillarScores = { environmental, legal, geographical, community };
  const { estimatedPue, estimatedWueLPerKwh } = estimateEfficiency(site, constraints.coolingStrategy);
  const { strengths, risks } = deriveHighlights(pillarScores, blockers, warnings);

  return {
    compositeScore,
    rawWeightedScore,
    tier,
    disqualified,
    normalizedWeights: weights,
    pillarScores,
    blockers,
    warnings,
    estimatedPue,
    estimatedWueLPerKwh,
    strengths,
    risks,
  };
}
