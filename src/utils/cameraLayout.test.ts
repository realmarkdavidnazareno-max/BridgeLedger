import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_LAYOUT_PRESETS,
  clearSlotAt,
  computeCoverCropRect,
  countFilledSlots,
  fillSlotAt,
  findLastFilledSlotIndex,
  findNextEmptySlotIndex,
  getCameraLayoutPreset,
  isCameraLayoutComplete,
  resizeSlotsForPreset,
} from './cameraLayout';

test('all camera layout presets cover normalized [0..1] canvas without gaps', () => {
  for (const preset of CAMERA_LAYOUT_PRESETS) {
    const area = preset.slots.reduce((sum, s) => sum + s.w * s.h, 0);
    assert.ok(
      Math.abs(area - 1) < 0.001,
      `Preset ${preset.id} total area ${area} should equal 1`
    );
    for (const slot of preset.slots) {
      assert.ok(slot.x >= 0 && slot.x <= 1);
      assert.ok(slot.y >= 0 && slot.y <= 1);
      assert.ok(slot.w > 0 && slot.x + slot.w <= 1.001);
      assert.ok(slot.h > 0 && slot.y + slot.h <= 1.001);
    }
  }
  assert.equal(getCameraLayoutPreset('2x3').slots.length, 6);
  assert.equal(getCameraLayoutPreset('1x3-rows').slots.length, 3);
  assert.equal(getCameraLayoutPreset('2x2').slots.length, 4);
});

test('slot helpers find, fill, clear, undo, and resize immutably', () => {
  const initial: Array<string | null> = [null, null, null, null];
  assert.equal(findNextEmptySlotIndex(initial, 4), 0);
  assert.equal(countFilledSlots(initial, 4), 0);
  assert.equal(isCameraLayoutComplete(initial, 4), false);

  const s1 = fillSlotAt(initial, 0, 'a');
  const s2 = fillSlotAt(s1, 2, 'c');
  assert.equal(findNextEmptySlotIndex(s2, 4), 1);
  assert.equal(countFilledSlots(s2, 4), 2);
  assert.equal(findLastFilledSlotIndex(s2), 2);

  const expanded = resizeSlotsForPreset(s2, 6);
  assert.equal(expanded.length, 6);
  assert.equal(expanded[0], 'a');
  assert.equal(expanded[2], 'c');
  assert.equal(expanded[5], null);

  const shrunk = resizeSlotsForPreset(s2, 2);
  assert.deepEqual(shrunk, ['a', null]);

  const cleared = clearSlotAt(s2, 0);
  assert.equal(cleared[0], null);
  assert.equal(s2[0], 'a');
  assert.deepEqual(initial, [null, null, null, null]);
});

test('computeCoverCropRect matches centered object-fit cover math', () => {
  // Wide landscape source into square cell crops width equally
  const wide = computeCoverCropRect(1600, 800, 500, 500);
  assert.equal(wide.sy, 0);
  assert.equal(wide.sh, 800);
  assert.equal(wide.sw, 800);
  assert.equal(wide.sx, 400);

  // Tall portrait source into wide horizontal strip (like 1x3 row) crops height equally
  const tall = computeCoverCropRect(900, 1600, 1080, 640);
  assert.equal(tall.sx, 0);
  assert.equal(tall.sw, 900);
  const expectedH = 900 / (1080 / 640);
  assert.ok(Math.abs(tall.sh - expectedH) < 0.01);
  assert.ok(Math.abs(tall.sy - (1600 - expectedH) / 2) < 0.01);
});
