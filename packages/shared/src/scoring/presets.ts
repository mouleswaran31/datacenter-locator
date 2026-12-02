import type { ScoringPreset } from '../schemas/scoring.js';

export const SCORING_PRESETS: readonly ScoringPreset[] = [
  {
    id: 'balanced',
    name: 'Balanced Enterprise',
    description: 'Equal emphasis across environmental resilience, regulatory clarity, grid/fiber geography, and community alignment.',
    weights: {
      environmental: 25,
      legal: 25,
      geographical: 30,
      community: 20,
    },
    constraints: {
      requiredMw: 40,
      coolingStrategy: 'closed_loop_liquid',
      maxPermittingMonths: 24,
      strictFloodExclusion: true,
    },
  },
  {
    id: 'hyperscale-ai',
    name: 'Hyperscale AI / HPC',
    description: 'Prioritizes 100+ MW grid headroom, dual-feed substation proximity, and fast industrial permitting.',
    weights: {
      environmental: 20,
      legal: 25,
      geographical: 45,
      community: 10,
    },
    constraints: {
      requiredMw: 100,
      coolingStrategy: 'closed_loop_liquid',
      maxPermittingMonths: 18,
      strictFloodExclusion: true,
    },
  },
  {
    id: 'low-latency-edge',
    name: 'Low-Latency Metro Edge',
    description: 'Targets <10ms IXP latency, immediate fiber corridors, and high regional tech workforce.',
    weights: {
      environmental: 15,
      legal: 20,
      geographical: 45,
      community: 20,
    },
    constraints: {
      requiredMw: 20,
      coolingStrategy: 'air_economizer',
      maxPermittingMonths: 18,
      strictFloodExclusion: true,
    },
  },
  {
    id: 'sustainable-zero-water',
    name: 'Zero-Water Sustainable',
    description: 'Maximizes renewable energy mix, free-cooling climate hours, zero water stress, and strong community harmony.',
    weights: {
      environmental: 45,
      legal: 20,
      geographical: 15,
      community: 20,
    },
    constraints: {
      requiredMw: 40,
      coolingStrategy: 'closed_loop_liquid',
      maxPermittingMonths: 30,
      strictFloodExclusion: true,
    },
  },
];

export function getPresetById(id: string): ScoringPreset | undefined {
  return SCORING_PRESETS.find((preset) => preset.id === id);
}
