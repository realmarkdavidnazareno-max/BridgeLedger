import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const NM = path.join(ROOT, 'node_modules');

if (!fs.existsSync(NM)) {
  process.exit(0);
}

let removedBytes = 0;
let removedCount = 0;

function removeTarget(targetPath) {
  try {
    const stat = fs.lstatSync(targetPath);
    if (stat.isDirectory() && !stat.isSymbolicLink()) {
      for (const entry of fs.readdirSync(targetPath)) {
        removeTarget(path.join(targetPath, entry));
      }
      fs.rmdirSync(targetPath);
      return;
    }
    fs.unlinkSync(targetPath);
    removedBytes += stat.size;
    removedCount += 1;
  } catch {
    // Missing or locked path — safe to skip
  }
}

function removeBloatRecursively(dir) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      removeBloatRecursively(full);
    } else if (
      entry.name.endsWith('.map') ||
      entry.name.toLowerCase().endsWith('.md') ||
      entry.name.endsWith('.tsbuildinfo')
    ) {
      removeTarget(full);
    }
  }
}

// 1. Remove Vite dev optimization cache (regenerated on dev start, never needed in prod)
removeTarget(path.join(NM, '.vite'));

// 2. Remove unused standalone browser bundles / redundant declarations
const directTargets = [
  'lucide-react/dist/umd',
  'lucide-react/dist/cjs',
  'lucide-react/dynamic.d.ts',
  'lucide-react/dynamicIconImports.d.ts',
  'lucide-react/dist/lucide-react.prefixed.d.ts',
  'lucide-react/dist/lucide-react.suffixed.d.ts',
  'recharts/umd',
  'recharts/lib',
  'firebase/compat',
  '@dimforge/rapier3d-compat',
  '@opentelemetry',
  '@firebase/firestore/dist/intermediate',
  '@firebase/firestore/dist/lite',
  'three/src',
  'three/build/three.webgpu.js',
  'three/build/three.webgpu.nodes.js',
  'three/build/three.tsl.js',
  'three/build/three.cjs',
];

// Only drop WASM fallback if native Linux x64 Tailwind oxide binary is present
if (fs.existsSync(path.join(NM, '@tailwindcss/oxide-linux-x64-gnu'))) {
  directTargets.push('@tailwindcss/oxide-wasm32-wasi');
}

for (const rel of directTargets) {
  removeTarget(path.join(NM, rel));
}

// 3. Remove unused @firebase/* subpackages (app only uses app, auth, firestore)
const unusedFirebasePkgs = [
  'ai',
  'analytics',
  'analytics-compat',
  'analytics-types',
  'app-check',
  'app-check-compat',
  'app-check-interop-types',
  'app-check-types',
  'app-compat',
  'auth-compat',
  'crashlytics',
  'data-connect',
  'database',
  'database-compat',
  'database-types',
  'firestore-compat',
  'functions',
  'functions-compat',
  'functions-types',
  'installations',
  'installations-compat',
  'installations-types',
  'messaging',
  'messaging-compat',
  'messaging-interop-types',
  'performance',
  'performance-compat',
  'performance-types',
  'remote-config',
  'remote-config-compat',
  'remote-config-types',
  'storage',
  'storage-compat',
  'storage-types',
];
for (const pkg of unusedFirebasePkgs) {
  removeTarget(path.join(NM, '@firebase', pkg));
}

// 4. Remove standalone firebase/firebase-*.js CDN/compat bundles
const firebaseDir = path.join(NM, 'firebase');
if (fs.existsSync(firebaseDir)) {
  for (const name of fs.readdirSync(firebaseDir)) {
    if (name.startsWith('firebase-')) {
      removeTarget(path.join(firebaseDir, name));
    }
  }
}

// 5. Remove non-browser Firestore bundles (app uses browser ESM only via Vite)
const firestoreDist = path.join(NM, '@firebase/firestore/dist');
if (fs.existsSync(firestoreDist)) {
  for (const name of fs.readdirSync(firestoreDist)) {
    if (
      name.endsWith('.rn.js') ||
      name.endsWith('.node.cjs.js') ||
      name.endsWith('.node.mjs') ||
      name.endsWith('.cjs.js')
    ) {
      removeTarget(path.join(firestoreDist, name));
    }
  }
}

// 6. Remove unused three/examples assets while preserving jsm/environments/RoomEnvironment.js
const threeExamples = path.join(NM, 'three/examples');
if (fs.existsSync(threeExamples)) {
  for (const top of fs.readdirSync(threeExamples)) {
    const topPath = path.join(threeExamples, top);
    if (top !== 'jsm') {
      removeTarget(topPath);
      continue;
    }
    if (fs.existsSync(topPath)) {
      for (const sub of fs.readdirSync(topPath)) {
        if (sub !== 'environments') {
          removeTarget(path.join(topPath, sub));
        }
      }
    }
  }
}

// 7. Strip *.map source maps, *.md docs, and *.tsbuildinfo across node_modules
removeBloatRecursively(NM);

if (removedCount > 0) {
  console.log(
    `[prune-build] Removed ${removedCount} unused files (${(removedBytes / 1024 / 1024).toFixed(1)} MB) from node_modules.`
  );
}
