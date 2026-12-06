/** Output of `check`: a short report for CI logs, or JSON. */
import type { Finding } from './drift.js';

export interface CheckSummary {
  readonly ok: boolean;
  readonly errors: number;
  readonly warnings: number;
  readonly urls: readonly string[];
  readonly map: string;
  readonly findings: readonly Finding[];
}

export function summarize(findings: readonly Finding[], urls: readonly string[], map: string, strict: boolean): CheckSummary {
  const errors = findings.filter((finding) => finding.severity === 'error').length;
  const warnings = findings.length - errors;
  return { ok: errors === 0 && (!strict || warnings === 0), errors, warnings, urls, map, findings };
}

/** Plain text, one line per finding, no colour codes (CI logs). */
export function formatCheck(summary: CheckSummary): string {
  const lines = [`right-label check: ${summary.map} against ${summary.urls.length} page(s)`];
  for (const finding of summary.findings) {
    const where = finding.urls.length > 0 ? ` [${finding.urls.join(', ')}]` : '';
    lines.push(`  ${finding.severity === 'error' ? 'ERROR' : 'warn '} ${finding.code}: ${finding.message}${where}`);
  }
  const verdict = summary.ok ? 'OK' : 'DRIFT';
  lines.push(`${verdict}: ${summary.errors} error(s), ${summary.warnings} warning(s)`);
  if (!summary.ok) {
    lines.push('The pinned map no longer matches the app. Re-run `right-label scan`, review the diff, and commit the updated map.');
  }
  return `${lines.join('\n')}\n`;
}

export function formatCheckJson(summary: CheckSummary): string {
  return `${JSON.stringify(summary, null, 2)}\n`;
}
