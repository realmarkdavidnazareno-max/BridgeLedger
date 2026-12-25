import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computePerPhotoCharBudget,
  estimateCollageFirestoreChars,
  getCollageLayoutLabel,
  getPostPhotoUrls,
  getVisibleTileLimit,
  MAX_COLLAGE_PHOTOS,
  MAX_COLLAGE_TOTAL_CHARS,
  removeCollageItem,
  reorderCollageItems,
  resolveEffectiveCollageLayout,
  sanitizeCollageLayout,
} from './collage';

test('sanitizeCollageLayout accepts valid presets and falls back to auto', () => {
  assert.equal(sanitizeCollageLayout('grid'), 'grid');
  assert.equal(sanitizeCollageLayout('split'), 'split');
  assert.equal(sanitizeCollageLayout('spotlight'), 'spotlight');
  assert.equal(sanitizeCollageLayout('mosaic'), 'mosaic');
  assert.equal(sanitizeCollageLayout('strip'), 'strip');
  assert.equal(sanitizeCollageLayout('auto'), 'auto');
  assert.equal(sanitizeCollageLayout('unknown'), 'auto');
  assert.equal(sanitizeCollageLayout(null), 'auto');
  assert.equal(sanitizeCollageLayout(undefined), 'auto');
});

test('resolveEffectiveCollageLayout picks tailored defaults for auto and preserves explicit layouts', () => {
  assert.equal(resolveEffectiveCollageLayout('auto', 2), 'split');
  assert.equal(resolveEffectiveCollageLayout('auto', 3), 'spotlight');
  assert.equal(resolveEffectiveCollageLayout('auto', 4), 'grid');
  assert.equal(resolveEffectiveCollageLayout('auto', 5), 'mosaic');
  assert.equal(resolveEffectiveCollageLayout('auto', 9), 'mosaic');
  assert.equal(resolveEffectiveCollageLayout('strip', 2), 'strip');
  assert.equal(resolveEffectiveCollageLayout('grid', 3), 'grid');
});

test('getVisibleTileLimit caps inline tiles properly for overflow badges', () => {
  assert.equal(getVisibleTileLimit('strip', 9), 9);
  assert.equal(getVisibleTileLimit('grid', 9), 9);
  assert.equal(getVisibleTileLimit('mosaic', 8), 5);
  assert.equal(getVisibleTileLimit('spotlight', 7), 4);
  assert.equal(getVisibleTileLimit('split', 3), 3);
  assert.equal(getVisibleTileLimit('split', 6), 4);
});

test('getPostPhotoUrls prefers validated mediaUrls, caps at MAX_COLLAGE_PHOTOS, and falls back to mediaUrl', () => {
  const validHttps = (n: number) => `https://example.com/photo-${n}.jpg`;
  const list = Array.from({ length: 12 }, (_, i) => validHttps(i + 1));

  const collageUrls = getPostPhotoUrls({
    mediaType: 'image',
    mediaUrl: validHttps(1),
    mediaUrls: [...list, 'javascript:alert(1)', ''],
  });
  assert.equal(collageUrls.length, MAX_COLLAGE_PHOTOS);
  assert.equal(collageUrls[0], validHttps(1));
  assert.equal(collageUrls[8], validHttps(9));

  const singleFallback = getPostPhotoUrls({
    mediaType: 'image',
    mediaUrl: validHttps(1),
  });
  assert.deepEqual(singleFallback, [validHttps(1)]);

  const nonImage = getPostPhotoUrls({
    mediaType: 'video',
    mediaUrl: 'https://example.com/video.mp4',
    mediaUrls: [validHttps(1)],
  });
  assert.deepEqual(nonImage, []);
});

test('computePerPhotoCharBudget keeps worst-case 9-photo collage safely below Firestore 1 MiB limit', () => {
  for (let count = 2; count <= MAX_COLLAGE_PHOTOS; count += 1) {
    const perPhoto = computePerPhotoCharBudget(count);
    const simulated = Array.from({ length: count }, () => 'x'.repeat(perPhoto));
    const total = estimateCollageFirestoreChars(simulated);
    assert.ok(
      total <= MAX_COLLAGE_TOTAL_CHARS,
      `Expected ${count} photos (${total} chars) <= ${MAX_COLLAGE_TOTAL_CHARS}`
    );
  }
});

test('reorderCollageItems and removeCollageItem operate immutably and handle out-of-bounds safely', () => {
  const initial = ['a', 'b', 'c', 'd'];
  assert.deepEqual(reorderCollageItems(initial, 0, 2), ['b', 'c', 'a', 'd']);
  assert.deepEqual(reorderCollageItems(initial, 3, 0), ['d', 'a', 'b', 'c']);
  assert.deepEqual(reorderCollageItems(initial, -1, 2), ['a', 'b', 'c', 'd']);
  assert.deepEqual(reorderCollageItems(initial, 1, 99), ['a', 'b', 'c', 'd']);
  assert.deepEqual(removeCollageItem(initial, 1), ['a', 'c', 'd']);
  assert.deepEqual(removeCollageItem(initial, 9), ['a', 'b', 'c', 'd']);
  assert.deepEqual(initial, ['a', 'b', 'c', 'd']);
});

test('getCollageLayoutLabel returns human-readable names', () => {
  assert.equal(getCollageLayoutLabel('mosaic'), 'Mosaic');
  assert.equal(getCollageLayoutLabel('strip'), 'Filmstrip');
  assert.equal(getCollageLayoutLabel(undefined), 'Auto');
});
