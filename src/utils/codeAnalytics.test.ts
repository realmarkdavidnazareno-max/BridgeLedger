import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCodeFindingsCsv,
  filterCodeFindings,
  filterSourceFiles,
  type ClientCodeFinding,
  type ClientSourceFile,
} from './codeAnalytics';

test('filterSourceFiles filters by module area and path query', () => {
  const files: ClientSourceFile[] = [
    {
      path: 'server/laptopDb.ts',
      name: 'laptopDb.ts',
      area: 'backend',
      ext: 'ts',
      lines: 1200,
      bytes: 40000,
      updatedAtMs: 1,
      findingCount: 0,
      criticalOrHighCount: 0,
    },
    {
      path: 'src/components/OverviewView.tsx',
      name: 'OverviewView.tsx',
      area: 'frontend',
      ext: 'tsx',
      lines: 400,
      bytes: 12000,
      updatedAtMs: 1,
      findingCount: 0,
      criticalOrHighCount: 0,
    },
  ];
  assert.equal(filterSourceFiles(files, 'backend', '').length, 1);
  assert.equal(filterSourceFiles(files, 'all', 'overview')[0].name, 'OverviewView.tsx');
});

test('filterCodeFindings separates actionable findings from verified-safe context', () => {
  const items: ClientCodeFinding[] = [
    {
      id: '1',
      ruleId: 'ATK-DOM-XSS',
      category: 'attack',
      severity: 'info',
      title: 'DOM clear',
      description: 'Safe reset',
      file: 'src/components/SavingsJar3D.tsx',
      line: 10,
      snippet: "el.innerHTML = '';",
      needsReview: false,
    },
    {
      id: '2',
      ruleId: 'BUG-DEBUGGER',
      category: 'bug',
      severity: 'medium',
      title: 'Debugger',
      description: 'Remove debugger',
      file: 'src/App.tsx',
      line: 25,
      snippet: 'debugger;',
      needsReview: true,
    },
  ];
  assert.equal(filterCodeFindings(items, { category: 'all', reviewMode: 'actionable', query: '' }).length, 1);
  assert.equal(filterCodeFindings(items, { category: 'attack', reviewMode: 'verified', query: '' }).length, 1);
  assert.ok(buildCodeFindingsCsv(items).includes('ATK-DOM-XSS'));
});
