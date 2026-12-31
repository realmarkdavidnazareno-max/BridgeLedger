export type CodeAreaFilter = 'all' | 'frontend' | 'logic' | 'backend' | 'tests' | 'config';
export type FindingCategoryFilter = 'all' | 'attack' | 'malicious' | 'bug';
export type FindingReviewFilter = 'actionable' | 'all' | 'verified';

export interface ClientSourceFile {
  path: string;
  name: string;
  area: 'frontend' | 'logic' | 'backend' | 'tests' | 'config';
  ext: string;
  lines: number;
  bytes: number;
  updatedAtMs: number;
  findingCount: number;
  criticalOrHighCount: number;
}

export interface ClientCodeFinding {
  id: string;
  ruleId: string;
  category: 'bug' | 'attack' | 'malicious';
  severity: 'critical' | 'high' | 'medium' | 'low' | 'info';
  title: string;
  description: string;
  file: string;
  line: number;
  snippet: string;
  needsReview: boolean;
  contextNote?: string;
}

export function filterSourceFiles(
  files: ClientSourceFile[],
  area: CodeAreaFilter,
  query: string
): ClientSourceFile[] {
  const q = query.trim().toLowerCase();
  return files.filter((f) => {
    if (area !== 'all' && f.area !== area) return false;
    if (!q) return true;
    return f.path.toLowerCase().includes(q) || f.ext.toLowerCase().includes(q);
  });
}

export function filterCodeFindings(
  findings: ClientCodeFinding[],
  options: {
    category: FindingCategoryFilter;
    reviewMode: FindingReviewFilter;
    query: string;
  }
): ClientCodeFinding[] {
  const q = options.query.trim().toLowerCase();
  return findings.filter((item) => {
    if (options.category !== 'all' && item.category !== options.category) return false;
    if (options.reviewMode === 'actionable' && !item.needsReview) return false;
    if (options.reviewMode === 'verified' && item.needsReview) return false;
    if (!q) return true;
    return (
      item.file.toLowerCase().includes(q) ||
      item.title.toLowerCase().includes(q) ||
      item.ruleId.toLowerCase().includes(q) ||
      item.snippet.toLowerCase().includes(q)
    );
  });
}

function escapeCsvCell(value: string | number | boolean): string {
  const str = String(value);
  if (/^[=+\-@]/.test(str)) return `'${str}`;
  if (/[",\n\r]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function buildCodeFindingsCsv(findings: ClientCodeFinding[]): string {
  const header = ['severity', 'category', 'needs_review', 'file', 'line', 'rule', 'title', 'snippet'].join(',');
  const rows = findings.map((f) =>
    [
      f.severity,
      f.category,
      f.needsReview,
      escapeCsvCell(f.file),
      f.line,
      escapeCsvCell(f.ruleId),
      escapeCsvCell(f.title),
      escapeCsvCell(f.snippet),
    ].join(',')
  );
  return [header, ...rows].join('\n');
}
