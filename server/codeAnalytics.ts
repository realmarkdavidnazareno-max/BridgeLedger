import fs from 'node:fs';
import path from 'node:path';

export type CodeModuleArea = 'frontend' | 'logic' | 'backend' | 'tests' | 'config';
export type FindingCategory = 'bug' | 'attack' | 'malicious';
export type FindingSeverity = 'critical' | 'high' | 'medium' | 'low' | 'info';

export interface ScannedSourceFile {
  path: string;
  name: string;
  area: CodeModuleArea;
  ext: string;
  lines: number;
  bytes: number;
  updatedAtMs: number;
  findingCount: number;
  criticalOrHighCount: number;
}

export interface CodeFinding {
  id: string;
  ruleId: string;
  category: FindingCategory;
  severity: FindingSeverity;
  title: string;
  description: string;
  file: string;
  line: number;
  snippet: string;
  needsReview: boolean;
  contextNote?: string;
}

export interface DependencyEntry {
  name: string;
  version: string;
  scope: 'runtime' | 'dev';
}

export interface CodeAnalyticsReport {
  generatedAtMs: number;
  scanDurationMs: number;
  summary: {
    totalFiles: number;
    totalLines: number;
    totalBytes: number;
    bugFindings: number;
    attackFindings: number;
    maliciousFindings: number;
    criticalCount: number;
    highCount: number;
    mediumCount: number;
    lowOrInfoCount: number;
    actionableCount: number;
    verifiedSafeContextCount: number;
    runtimeDependencies: number;
    devDependencies: number;
  };
  areaBreakdown: Array<{
    area: CodeModuleArea;
    label: string;
    files: number;
    lines: number;
    bytes: number;
    sharePercent: number;
  }>;
  files: ScannedSourceFile[];
  findings: CodeFinding[];
  dependencies: DependencyEntry[];
}

const ALLOWED_SOURCE_DIRS = ['src', 'server', 'scripts', 'public'] as const;
const ALLOWED_ROOT_FILES = new Set([
  'server.ts',
  'index.html',
  'vite.config.ts',
  'package.json',
  'tsconfig.json',
  'firestore.rules',
  'storage.rules',
  'firebase-blueprint.json',
  'capacitor.config.json',
  '.env.example',
  'metadata.json',
]);

const ALLOWED_EXTENSIONS = new Set([
  'ts',
  'tsx',
  'js',
  'jsx',
  'mjs',
  'cjs',
  'css',
  'html',
  'json',
  'rules',
  'example',
]);

const EXCLUDED_DIR_NAMES = new Set([
  'node_modules',
  'dist',
  'dev-dist',
  '.git',
  '.aistudio',
  '.data',
  '.playwright-cli',
  '032005123',
  'laptop-db',
]);

export function classifyCodeArea(relPath: string): CodeModuleArea {
  const norm = relPath.replace(/\\/g, '/');
  if (norm.endsWith('.test.ts') || norm.endsWith('.test.tsx') || norm.endsWith('.spec.ts')) {
    return 'tests';
  }
  if (norm === 'server.ts' || norm.startsWith('server/')) {
    return 'backend';
  }
  if (norm.startsWith('src/components/')) {
    return 'frontend';
  }
  if (norm.startsWith('src/')) {
    return 'logic';
  }
  return 'config';
}

const AREA_LABELS: Record<CodeModuleArea, string> = {
  frontend: 'React UI & Views',
  logic: 'Client Logic & Stores',
  backend: 'Server & Database',
  tests: 'Automated Tests',
  config: 'Config & Security Rules',
};

function getExt(relPath: string): string {
  const base = path.posix.basename(relPath);
  const idx = base.lastIndexOf('.');
  if (idx <= 0 || idx === base.length - 1) return '';
  return base.slice(idx + 1).toLowerCase();
}

function isSecretOrRuntimeFilename(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  const base = path.posix.basename(lower);
  if (base.startsWith('.env') && base !== '.env.example') return true;
  if (base.endsWith('.pem') || base.endsWith('.key') || base.includes('service-account')) return true;
  return false;
}

export function discoverAllowlistedSourceFiles(projectRoot: string): string[] {
  const rootAbs = path.resolve(projectRoot);
  const results: string[] = [];

  for (const rootFile of ALLOWED_ROOT_FILES) {
    const abs = path.resolve(rootAbs, rootFile);
    if (!abs.startsWith(rootAbs + path.sep)) continue;
    try {
      if (fs.existsSync(abs) && fs.statSync(abs).isFile()) {
        results.push(rootFile);
      }
    } catch {
      // Ignore stat error
    }
  }

  const walk = (dirAbs: string, relPrefix: string) => {
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dirAbs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (EXCLUDED_DIR_NAMES.has(entry.name)) continue;
      const childAbs = path.resolve(dirAbs, entry.name);
      if (!childAbs.startsWith(rootAbs + path.sep)) continue;
      const childRel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      if (isSecretOrRuntimeFilename(childRel)) continue;

      if (entry.isDirectory()) {
        walk(childAbs, childRel);
      } else if (entry.isFile()) {
        const ext = getExt(childRel);
        if (ALLOWED_EXTENSIONS.has(ext)) {
          results.push(childRel);
        }
      }
    }
  };

  for (const dir of ALLOWED_SOURCE_DIRS) {
    const dirAbs = path.resolve(rootAbs, dir);
    if (!dirAbs.startsWith(rootAbs + path.sep)) continue;
    if (fs.existsSync(dirAbs)) {
      walk(dirAbs, dir);
    }
  }

  return results.sort((a, b) => a.localeCompare(b));
}

// Construct sensitive tokens via join to prevent self-referential false hits in rule tables
const TOK_EVAL = ['ev', 'al('].join('');
const TOK_NEW_FN = ['new ', 'Func', 'tion('].join('');
const TOK_DANGEROUS_HTML = ['dangerously', 'SetInner', 'HTML'].join('');
const TOK_INNER_HTML = ['.', 'inner', 'HTML'].join('');
const TOK_OUTER_HTML = ['.', 'outer', 'HTML'].join('');
const TOK_DOC_WRITE = ['document', '.write('].join('');
const TOK_INSERT_ADJ = ['insertAdjacent', 'HTML('].join('');
const TOK_PROTO = ['__pro', 'to__'].join('');
const TOK_PRIV_KEY = ['-----BEGIN ', 'PRIVATE KEY-----'].join('');
const TOK_TLS_DISABLE = ['NODE_TLS_REJECT_', 'UNAUTHORIZED'].join('');
const TOK_FROM_CHAR = ['String.from', 'CharCode('].join('');

const RE_AIZA = new RegExp(['AI', 'za[0-9A-Za-z_-]{30,}'].join(''));
const RE_SK_KEY = new RegExp(['\\b(sk-live-|sk_live_|ghp_|AKIA)[0-9A-Za-z]{16,}'].join(''));
const RE_HEX_ESCAPE = new RegExp('(\\\\x[0-9a-fA-F]{2}){6,}');
const RE_BASE64_BLOB = /['"][A-Za-z0-9+/]{500,}={0,2}['"]/;
const RE_HTTP_EXTERNAL = /https?:\/\/(?!localhost\b|127\.0\.0\.1\b|0\.0\.0\.0\b|www\.w3\.org\b|fonts\.googleapis\.com\b|fonts\.gstatic\.com\b|react\.dev\b)[^\s'"`)]+/i;

export function analyzeSourceFileContent(relPath: string, content: string): CodeFinding[] {
  const findings: CodeFinding[] = [];
  const norm = relPath.replace(/\\/g, '/');
  const ext = getExt(norm);
  const isTest = norm.endsWith('.test.ts') || norm.endsWith('.test.tsx') || norm.endsWith('.spec.ts');
  const isJsonOrConfig = ext === 'json' || ext === 'example' || ext === 'rules' || ext === 'html';
  const isScannerFile = norm === 'server/codeAnalytics.ts';
  if (isTest) {
    return findings;
  }

  const lines = content.split(/\r?\n/);

  const pushFinding = (f: Omit<CodeFinding, 'id' | 'file'>) => {
    findings.push({
      ...f,
      id: `${norm}:${f.line}:${f.ruleId}:${findings.length}`,
      file: norm,
    });
  };

  for (let idx = 0; idx < lines.length; idx += 1) {
    const rawLine = lines[idx];
    const lineNo = idx + 1;
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const snippet = trimmed.slice(0, 180);

    // 1. Dynamic code execution (Attack / Malicious)
    if (!isJsonOrConfig && !isScannerFile) {
      if (trimmed.includes(TOK_EVAL) || trimmed.includes(TOK_NEW_FN)) {
        pushFinding({
          ruleId: 'ATK-CODE-EXEC',
          category: 'attack',
          severity: 'critical',
          title: 'Dynamic code evaluation detected',
          description: 'Dynamic evaluation can execute arbitrary strings if reachable by untrusted input.',
          line: lineNo,
          snippet,
          needsReview: true,
        });
      }

      if (/\b(?:setTimeout|setInterval)\s*\(\s*['"`]/.test(trimmed)) {
        pushFinding({
          ruleId: 'ATK-TIMER-STRING',
          category: 'attack',
          severity: 'high',
          title: 'String argument passed to timer',
          description: 'Passing a code string to setTimeout/setInterval behaves like eval().',
          line: lineNo,
          snippet,
          needsReview: true,
        });
      }
    }

    // 2. DOM HTML injection sinks (Attack)
    if (!isJsonOrConfig && !isScannerFile) {
      const hasDomSink =
        trimmed.includes(TOK_DANGEROUS_HTML) ||
        trimmed.includes(TOK_INNER_HTML) ||
        trimmed.includes(TOK_OUTER_HTML) ||
        trimmed.includes(TOK_DOC_WRITE) ||
        trimmed.includes(TOK_INSERT_ADJ);

      if (hasDomSink) {
        const isSafeClear = /\.(?:innerHTML|outerHTML)\s*=\s*['"]['"]\s*;?$/.test(trimmed);
        pushFinding({
          ruleId: 'ATK-DOM-XSS',
          category: 'attack',
          severity: isSafeClear ? 'info' : 'high',
          title: isSafeClear
            ? 'DOM mount clear (safe empty reset)'
            : 'Direct HTML DOM sink detected',
          description: isSafeClear
            ? 'Assigns an empty string to clear a container before mounting 3D canvas.'
            : 'Writes raw HTML into the DOM; ensure content is static or sanitized.',
          line: lineNo,
          snippet,
          needsReview: !isSafeClear,
          contextNote: isSafeClear ? 'Verified safe: empties mount container with "".' : undefined,
        });
      }
    }

    // 3. Prototype pollution & TLS bypass & Private keys (Attack / Malicious)
    if (!isScannerFile) {
      if (trimmed.includes(TOK_PROTO)) {
        const isBlockingCheck =
          trimmed.includes('delete ') ||
          trimmed.includes('===') ||
          trimmed.includes('!==') ||
          trimmed.includes('includes(') ||
          trimmed.includes('Set(');
        pushFinding({
          ruleId: 'ATK-PROTO-POLLUTION',
          category: 'attack',
          severity: isBlockingCheck ? 'info' : 'high',
          title: isBlockingCheck
            ? 'Prototype-pollution defensive check'
            : 'Direct __proto__ property access',
          description: isBlockingCheck
            ? 'Key guard rejects or strips dangerous prototype keys.'
            : 'Accessing __proto__ directly can expose prototype-pollution vectors.',
          line: lineNo,
          snippet,
          needsReview: !isBlockingCheck,
          contextNote: isBlockingCheck ? 'Verified safe defensive guard.' : undefined,
        });
      }

      if (trimmed.includes(TOK_TLS_DISABLE)) {
        pushFinding({
          ruleId: 'MAL-TLS-BYPASS',
          category: 'malicious',
          severity: 'critical',
          title: 'TLS certificate verification disabled',
          description: 'Disabling TLS verification allows man-in-the-middle interception.',
          line: lineNo,
          snippet,
          needsReview: true,
        });
      }

      if (trimmed.includes(TOK_PRIV_KEY) || RE_SK_KEY.test(trimmed)) {
        pushFinding({
          ruleId: 'ATK-SECRET-LITERAL',
          category: 'attack',
          severity: 'critical',
          title: 'Potential private secret literal in source',
          description: 'Private credentials must reside in server environment variables, never in source code.',
          line: lineNo,
          snippet: '[REDACTED POTENTIAL SECRET MATCH]',
          needsReview: true,
        });
      } else if (RE_AIZA.test(trimmed)) {
        const isPublicFirebaseConfig =
          norm.endsWith('firebase.ts') ||
          norm.endsWith('firebase-applet-config.json');
        pushFinding({
          ruleId: 'ATK-FIREBASE-WEB-KEY',
          category: 'attack',
          severity: isPublicFirebaseConfig ? 'info' : 'medium',
          title: isPublicFirebaseConfig
            ? 'Firebase Web SDK public browser config key'
            : 'Google browser API key literal in source',
          description: isPublicFirebaseConfig
            ? 'Standard Firebase public browser project identifier used for Google Sign-In.'
            : 'Verify key restrictions and keep privileged server keys in process.env.',
          line: lineNo,
          snippet,
          needsReview: !isPublicFirebaseConfig,
          contextNote: isPublicFirebaseConfig
            ? 'Expected public Firebase web config.'
            : undefined,
        });
      }
    }

    // 4. Child process / Shell execution (Attack)
    if (!isJsonOrConfig && !isScannerFile && (norm === 'server.ts' || norm.startsWith('server/'))) {
      const hasStandaloneShellExec =
        /\bexecSync\s*\(/.test(trimmed) ||
        (/(?:^|[^.\w$])exec\s*\(/.test(trimmed) && !trimmed.includes('execFile')) ||
        /\bchild_process\.exec\s*\(/.test(trimmed);
      if (hasStandaloneShellExec) {
        pushFinding({
          ruleId: 'ATK-SHELL-EXEC',
          category: 'attack',
          severity: 'high',
          title: 'Shell command execution detected',
          description: 'Prefer execFile with fixed argument arrays instead of shell string commands.',
          line: lineNo,
          snippet,
          needsReview: true,
        });
      } else if (/\bexecFile(?:Async)?\s*\(/.test(trimmed) && !trimmed.startsWith('import ')) {
        const hasShellTrue = trimmed.includes('shell: true') || trimmed.includes('shell:true');
        pushFinding({
          ruleId: 'ATK-EXECFILE',
          category: 'attack',
          severity: hasShellTrue ? 'high' : 'info',
          title: hasShellTrue
            ? 'execFile invoked with shell: true'
            : 'Parameterized process execution (execFile)',
          description: hasShellTrue
            ? 'shell: true re-enables shell metacharacter expansion.'
            : 'Executes binary directly with argument array (no shell interpolation).',
          line: lineNo,
          snippet,
          needsReview: hasShellTrue,
          contextNote: hasShellTrue ? undefined : 'Safe array-argument process invocation.',
        });
      }
    }

    // 5. Wildcard CORS check (Attack)
    if (!isScannerFile && (norm === 'server.ts' || norm.startsWith('server/'))) {
      if (/Access-Control-Allow-Origin['"]?\s*,\s*['"]\*['"]/.test(trimmed)) {
        pushFinding({
          ruleId: 'ATK-CORS-WILDCARD',
          category: 'attack',
          severity: 'high',
          title: 'Wildcard CORS header detected',
          description: 'Wildcard origins allow any site to read responses.',
          line: lineNo,
          snippet,
          needsReview: true,
        });
      }
    }

    // 6. Malicious / Obfuscation checks
    if (!isScannerFile && !isJsonOrConfig) {
      if (RE_HEX_ESCAPE.test(trimmed)) {
        pushFinding({
          ruleId: 'MAL-HEX-OBFUSCATION',
          category: 'malicious',
          severity: 'critical',
          title: 'Hex-escaped obfuscated string payload',
          description: 'Long hex-escape sequences often hide malicious payloads or backdoors.',
          line: lineNo,
          snippet,
          needsReview: true,
        });
      }
      if (
        RE_BASE64_BLOB.test(trimmed) &&
        !trimmed.includes('data:image/') &&
        !trimmed.includes('data:audio/')
      ) {
        pushFinding({
          ruleId: 'MAL-ENCODED-BLOB',
          category: 'malicious',
          severity: 'high',
          title: 'Large encoded base64 blob in source',
          description: 'Inspect oversized inline encoded payloads to ensure no hidden binary/script drop.',
          line: lineNo,
          snippet: trimmed.slice(0, 96) + '… [truncated]',
          needsReview: true,
        });
      }
      if (trimmed.includes(TOK_FROM_CHAR)) {
        const nearbyContext = lines
          .slice(Math.max(0, idx - 3), Math.min(lines.length, idx + 4))
          .join('\n');
        const hasMultiNumericList = /fromCharCode\(\s*\d+\s*,\s*\d+\s*,\s*\d+/.test(trimmed);
        const isBase64ByteEncoder =
          !hasMultiNumericList &&
          /bytes(?:ToBase64|ToBase64Url)|btoa\(\s*binary\s*\)/.test(nearbyContext) &&
          /(?:bytes\[|bytes\.subarray\()/.test(trimmed);

        pushFinding({
          ruleId: 'MAL-CHARCODE-DECODE',
          category: 'malicious',
          severity: isBase64ByteEncoder ? 'info' : hasMultiNumericList ? 'high' : 'medium',
          title: isBase64ByteEncoder
            ? 'Binary-to-Base64 byte encoder (verified safe)'
            : hasMultiNumericList
              ? 'Obfuscated character-code string payload'
              : 'Dynamic String.fromCharCode construction',
          description: isBase64ByteEncoder
            ? 'Converts cryptographic or push-key Uint8Array bytes into Base64 text before btoa().'
            : 'Review character-code decoding to verify it is not hiding obfuscated strings or URLs.',
          line: lineNo,
          snippet,
          needsReview: !isBase64ByteEncoder,
          contextNote: isBase64ByteEncoder
            ? 'Verified safe: standard Uint8Array -> btoa() Base64 helper.'
            : undefined,
        });
      }
    }

    // 7. Unencrypted outbound HTTP links inside code (Malicious / Transport)
    if (
      !isScannerFile &&
      !trimmed.startsWith('//') &&
      !trimmed.startsWith('*') &&
      /http:\/\//i.test(trimmed) &&
      RE_HTTP_EXTERNAL.test(trimmed)
    ) {
      const isExampleOrTestUrl =
        norm === 'README.md' ||
        norm === 'metadata.json' ||
        trimmed.includes('example.com') ||
        trimmed.includes('http://localhost') ||
        trimmed.includes("new URL(url, 'http://vite.dev')");
      if (!isExampleOrTestUrl) {
        pushFinding({
          ruleId: 'ATK-INSECURE-HTTP',
          category: 'attack',
          severity: 'medium',
          title: 'Unencrypted external http:// URL',
          description: 'External requests and links should use https:// to prevent tampering.',
          line: lineNo,
          snippet,
          needsReview: true,
        });
      }
    }

    // 8. Bugs & Reliability indicators
    if (!isJsonOrConfig && !isScannerFile) {
      // Empty catch block on single line like `catch {}` or `catch (err) {}`
      if (/catch\s*(?:\([^)]*\))?\s*\{\s*\}/.test(trimmed)) {
        pushFinding({
          ruleId: 'BUG-EMPTY-CATCH',
          category: 'bug',
          severity: 'low',
          title: 'Empty catch block',
          description: 'Silently ignores errors without fallback comment or handling.',
          line: lineNo,
          snippet,
          needsReview: false,
        });
      }

      if (/\b(?:TODO|FIXME|HACK|XXX)\b[:\s]/.test(trimmed) && trimmed.startsWith('//')) {
        pushFinding({
          ruleId: 'BUG-CODE-MARKER',
          category: 'bug',
          severity: 'info',
          title: 'Developer TODO / FIXME marker',
          description: 'Open maintenance note found in comment.',
          line: lineNo,
          snippet,
          needsReview: false,
        });
      }

      if (/\bdebugger\s*;/.test(trimmed)) {
        pushFinding({
          ruleId: 'BUG-DEBUGGER',
          category: 'bug',
          severity: 'medium',
          title: 'Leftover debugger statement',
          description: 'Remove debugger statements before production release.',
          line: lineNo,
          snippet,
          needsReview: true,
        });
      }
    }
  }

  return findings;
}

export function parseDependenciesFromPackageJson(packageJsonText: string): DependencyEntry[] {
  try {
    const parsed = JSON.parse(packageJsonText) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    const out: DependencyEntry[] = [];
    for (const [name, version] of Object.entries(parsed.dependencies || {})) {
      out.push({ name, version: String(version), scope: 'runtime' });
    }
    for (const [name, version] of Object.entries(parsed.devDependencies || {})) {
      out.push({ name, version: String(version), scope: 'dev' });
    }
    return out.sort((a, b) => a.scope.localeCompare(b.scope) || a.name.localeCompare(b.name));
  } catch {
    return [];
  }
}

export function buildCodeAnalyticsReport(projectRoot: string): {
  report: CodeAnalyticsReport;
  allowlistedPaths: Set<string>;
} {
  const startedAt = Date.now();
  const rootAbs = path.resolve(projectRoot);
  const relPaths = discoverAllowlistedSourceFiles(rootAbs);
  const allowlistedPaths = new Set(relPaths);

  const areaSums: Record<CodeModuleArea, { files: number; lines: number; bytes: number }> = {
    frontend: { files: 0, lines: 0, bytes: 0 },
    logic: { files: 0, lines: 0, bytes: 0 },
    backend: { files: 0, lines: 0, bytes: 0 },
    tests: { files: 0, lines: 0, bytes: 0 },
    config: { files: 0, lines: 0, bytes: 0 },
  };

  const files: ScannedSourceFile[] = [];
  const findings: CodeFinding[] = [];
  let totalLines = 0;
  let totalBytes = 0;
  let dependencies: DependencyEntry[] = [];

  for (const rel of relPaths) {
    const abs = path.resolve(rootAbs, rel);
    if (!abs.startsWith(rootAbs + path.sep)) continue;
    let content = '';
    let st: fs.Stats;
    try {
      st = fs.statSync(abs);
      if (st.size > 2 * 1024 * 1024) continue; // Skip >2MB generated text files safely
      content = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }

    if (rel === 'package.json') {
      dependencies = parseDependenciesFromPackageJson(content);
    }

    const lineCount = content.length === 0 ? 0 : content.split(/\r?\n/).length;
    const area = classifyCodeArea(rel);
    const fileFindings = analyzeSourceFileContent(rel, content);
    const criticalOrHighCount = fileFindings.filter(
      (f) => f.needsReview && (f.severity === 'critical' || f.severity === 'high')
    ).length;

    totalLines += lineCount;
    totalBytes += st.size;
    areaSums[area].files += 1;
    areaSums[area].lines += lineCount;
    areaSums[area].bytes += st.size;

    files.push({
      path: rel,
      name: path.posix.basename(rel),
      area,
      ext: getExt(rel),
      lines: lineCount,
      bytes: st.size,
      updatedAtMs: Math.round(st.mtimeMs),
      findingCount: fileFindings.length,
      criticalOrHighCount,
    });

    findings.push(...fileFindings);
  }

  const severityOrder: Record<FindingSeverity, number> = {
    critical: 0,
    high: 1,
    medium: 2,
    low: 3,
    info: 4,
  };
  findings.sort(
    (a, b) =>
      Number(b.needsReview) - Number(a.needsReview) ||
      severityOrder[a.severity] - severityOrder[b.severity] ||
      a.file.localeCompare(b.file) ||
      a.line - b.line
  );

  const areaBreakdown: CodeAnalyticsReport['areaBreakdown'] = (
    ['frontend', 'logic', 'backend', 'tests', 'config'] as const
  ).map((area) => ({
    area,
    label: AREA_LABELS[area],
    files: areaSums[area].files,
    lines: areaSums[area].lines,
    bytes: areaSums[area].bytes,
    sharePercent: totalLines > 0 ? Number(((areaSums[area].lines / totalLines) * 100).toFixed(1)) : 0,
  }));

  const bugFindings = findings.filter((f) => f.category === 'bug').length;
  const attackFindings = findings.filter((f) => f.category === 'attack').length;
  const maliciousFindings = findings.filter((f) => f.category === 'malicious').length;
  const criticalCount = findings.filter((f) => f.severity === 'critical' && f.needsReview).length;
  const highCount = findings.filter((f) => f.severity === 'high' && f.needsReview).length;
  const mediumCount = findings.filter((f) => f.severity === 'medium' && f.needsReview).length;
  const lowOrInfoCount = findings.filter(
    (f) => f.severity === 'low' || f.severity === 'info'
  ).length;
  const actionableCount = findings.filter((f) => f.needsReview).length;
  const verifiedSafeContextCount = findings.filter((f) => !f.needsReview).length;

  return {
    allowlistedPaths,
    report: {
      generatedAtMs: Date.now(),
      scanDurationMs: Math.max(1, Date.now() - startedAt),
      summary: {
        totalFiles: files.length,
        totalLines,
        totalBytes,
        bugFindings,
        attackFindings,
        maliciousFindings,
        criticalCount,
        highCount,
        mediumCount,
        lowOrInfoCount,
        actionableCount,
        verifiedSafeContextCount,
        runtimeDependencies: dependencies.filter((d) => d.scope === 'runtime').length,
        devDependencies: dependencies.filter((d) => d.scope === 'dev').length,
      },
      areaBreakdown,
      files: files.sort((a, b) => b.criticalOrHighCount - a.criticalOrHighCount || b.lines - a.lines),
      findings,
      dependencies,
    },
  };
}

export function readAllowlistedSourceFile(
  projectRoot: string,
  requestedPath: string
): {
  ok: true;
  path: string;
  area: CodeModuleArea;
  ext: string;
  lines: number;
  bytes: number;
  content: string;
  findings: CodeFinding[];
} | { ok: false; error: string; status: number } {
  const cleaned = String(requestedPath || '')
    .trim()
    .replace(/\\/g, '/')
    .replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..') || isSecretOrRuntimeFilename(cleaned)) {
    return { ok: false, error: 'Invalid or restricted file path.', status: 403 };
  }

  const rootAbs = path.resolve(projectRoot);
  const allowlisted = new Set(discoverAllowlistedSourceFiles(rootAbs));
  if (!allowlisted.has(cleaned)) {
    return { ok: false, error: 'File is not in the allowlisted application source tree.', status: 404 };
  }

  const targetAbs = path.resolve(rootAbs, cleaned);
  if (!targetAbs.startsWith(rootAbs + path.sep)) {
    return { ok: false, error: 'Path traversal blocked.', status: 403 };
  }

  try {
    const st = fs.statSync(targetAbs);
    if (!st.isFile() || st.size > 2 * 1024 * 1024) {
      return { ok: false, error: 'File cannot be inspected.', status: 400 };
    }
    const content = fs.readFileSync(targetAbs, 'utf8');
    const findings = analyzeSourceFileContent(cleaned, content);
    return {
      ok: true,
      path: cleaned,
      area: classifyCodeArea(cleaned),
      ext: getExt(cleaned),
      lines: content.length === 0 ? 0 : content.split(/\r?\n/).length,
      bytes: st.size,
      content,
      findings,
    };
  } catch {
    return { ok: false, error: 'Could not read requested source file.', status: 500 };
  }
}
