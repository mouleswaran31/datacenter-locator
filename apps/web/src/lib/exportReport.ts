import type { SiteComparisonReport } from './api.js';

export function sanitizeCellText(value: string): string {
  const cleaned = value
    .replace(/[\r\n|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^[=+\-@\t\r]/.test(cleaned)) {
    return `'${cleaned}`;
  }
  return cleaned;
}

export function buildComparisonMarkdown(report: SiteComparisonReport): string {
  const lines: string[] = [
    '# Data Centre Site Selection Due-Diligence Brief',
    '',
    `Generated: ${new Date().toISOString()}`,
    `Shortlisted Sites: ${report.sites.length}`,
    '',
    '## Executive Summary Matrix',
    '',
    '| Site | Region | Tier | Composite Score | Env | Legal | Geo | Community | Est. PUE | Est. WUE (L/kWh) | Grid MW | Permit (mos) |',
    '|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|',
  ];

  for (const item of report.sites) {
    const { site, evaluation } = item;
    lines.push(
      `| ${sanitizeCellText(site.name)} | ${sanitizeCellText(site.region)} | ${evaluation.tier} | ${evaluation.compositeScore} | ${evaluation.pillarScores.environmental.score} | ${evaluation.pillarScores.legal.score} | ${evaluation.pillarScores.geographical.score} | ${evaluation.pillarScores.community.score} | ${evaluation.estimatedPue} | ${evaluation.estimatedWueLPerKwh} | ${site.geographical.availableGridMw} | ${site.legal.estPermittingMonths} |`,
    );
  }

  lines.push('', '## Key Citations & Blockers', '');

  for (const item of report.sites) {
    const { site, evaluation } = item;
    lines.push(`### ${sanitizeCellText(site.name)} (${sanitizeCellText(site.country)})`);
    if (evaluation.blockers.length > 0) {
      lines.push('**Hard-Stop Blockers:**');
      for (const blocker of evaluation.blockers) {
        lines.push(`- ${sanitizeCellText(blocker.title)}: ${sanitizeCellText(blocker.detail)}`);
      }
    }
    if (evaluation.warnings.length > 0) {
      lines.push('**Warnings:**');
      for (const warning of evaluation.warnings) {
        lines.push(`- ${sanitizeCellText(warning.title)}: ${sanitizeCellText(warning.detail)}`);
      }
    }
    lines.push('**Verified Sources:**');
    for (const cit of site.citations) {
      lines.push(
        `- [${cit.pillar}] ${sanitizeCellText(cit.sourceName)} (${cit.verifiedAt}): ${sanitizeCellText(cit.excerpt)}`,
      );
    }
    lines.push('');
  }

  return lines.join('\n');
}
