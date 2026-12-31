import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  analyzeSourceFileContent,
  buildCodeAnalyticsReport,
  classifyCodeArea,
  readAllowlistedSourceFile,
} from './codeAnalytics';

test('classifyCodeArea maps frontend, logic, backend, tests, and config files cleanly', () => {
  assert.equal(classifyCodeArea('src/components/OverviewView.tsx'), 'frontend');
  assert.equal(classifyCodeArea('src/utils/social.ts'), 'logic');
  assert.equal(classifyCodeArea('server.ts'), 'backend');
  assert.equal(classifyCodeArea('server/laptopDb.ts'), 'backend');
  assert.equal(classifyCodeArea('server/laptopDb.test.ts'), 'tests');
  assert.equal(classifyCodeArea('firestore.rules'), 'config');
});

test('analyzeSourceFileContent detects real attack, malicious, and bug patterns while contextualizing safe clears', () => {
  const sample = [
    "mountRef.current.innerHTML = '';",
    'const run = eval(userInput);',
    "const hex = '\\x72\\x65\\x71\\x75\\x69\\x72\\x65';",
    'debugger;',
    "if (req.body.__proto__) throw new Error('blocked');",
  ].join('\n');

  const findings = analyzeSourceFileContent('src/components/Sample.tsx', sample);
  const rules = new Set(findings.map((f) => f.ruleId));

  assert.ok(rules.has('ATK-DOM-XSS'));
  assert.ok(rules.has('ATK-CODE-EXEC'));
  assert.ok(rules.has('MAL-HEX-OBFUSCATION'));
  assert.ok(rules.has('BUG-DEBUGGER'));

  const innerHtmlFinding = findings.find((f) => f.ruleId === 'ATK-DOM-XSS');
  assert.equal(innerHtmlFinding?.needsReview, false);
  assert.equal(innerHtmlFinding?.severity, 'info');

  const evalFinding = findings.find((f) => f.ruleId === 'ATK-CODE-EXEC');
  assert.equal(evalFinding?.needsReview, true);
  assert.equal(evalFinding?.severity, 'critical');

  const backendSample = [
    'const match = /max-age=(\\d+)/i.exec(header);',
    "exec('rm -rf /tmp/test');",
  ].join('\n');
  const backendFindings = analyzeSourceFileContent('server/sample.ts', backendSample);
  const shellHits = backendFindings.filter((f) => f.ruleId === 'ATK-SHELL-EXEC');
  assert.equal(shellHits.length, 1);
  assert.equal(shellHits[0]?.line, 2);

  const b64Sample = [
    'function bytesToBase64(bytes: Uint8Array): string {',
    "  let binary = '';",
    '  for (let i = 0; i < bytes.length; i += 1) {',
    '    binary += String.fromCharCode(bytes[i]);',
    '  }',
    '  return btoa(binary);',
    '}',
  ].join('\n');
  const b64Findings = analyzeSourceFileContent('src/utils/sampleCrypto.ts', b64Sample);
  const b64CharFinding = b64Findings.find((f) => f.ruleId === 'MAL-CHARCODE-DECODE');
  assert.equal(b64CharFinding?.needsReview, false);
  assert.equal(b64CharFinding?.severity, 'info');

  const obfuscatedSample = 'const hidden = String.fromCharCode(104, 116, 116, 112, 115);';
  const obfFindings = analyzeSourceFileContent('src/utils/bad.ts', obfuscatedSample);
  const obfCharFinding = obfFindings.find((f) => f.ruleId === 'MAL-CHARCODE-DECODE');
  assert.equal(obfCharFinding?.needsReview, true);
  assert.equal(obfCharFinding?.severity, 'high');
});

test('readAllowlistedSourceFile blocks path traversal and .env files while serving real source files', () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'bl-code-scan-'));
  try {
    fs.mkdirSync(path.join(tmpRoot, 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmpRoot, 'src', 'app.ts'), 'export const x = 1;\n', 'utf8');
    fs.writeFileSync(path.join(tmpRoot, '.env'), 'SECRET=topsecret\n', 'utf8');
    fs.writeFileSync(path.join(tmpRoot, 'package.json'), '{"name":"demo","dependencies":{"react":"19.0.0"}}', 'utf8');

    const okRes = readAllowlistedSourceFile(tmpRoot, 'src/app.ts');
    assert.equal(okRes.ok, true);
    if (okRes.ok) {
      assert.equal(okRes.content, 'export const x = 1;\n');
    }

    const envRes = readAllowlistedSourceFile(tmpRoot, '.env');
    assert.equal(envRes.ok, false);

    const traversalRes = readAllowlistedSourceFile(tmpRoot, '../etc/passwd');
    assert.equal(traversalRes.ok, false);
    assert.equal(traversalRes.status, 403);

    const fullReport = buildCodeAnalyticsReport(tmpRoot);
    assert.equal(fullReport.report.summary.totalFiles, 2);
    assert.equal(fullReport.report.summary.runtimeDependencies, 1);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
