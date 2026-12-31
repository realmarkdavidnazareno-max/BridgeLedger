import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  GOAL_STYLE_MAP,
  GOAL_VISUAL_LIST,
  GOAL_VISUAL_STYLE_IDS,
  getGoalStyleMeta,
  getGoalStyleOptions,
  getGoalVesselWord,
  getGoalVisualMeta,
  inferGoalVisualFromTitle,
  sanitizeGoalVisualStyle,
  sanitizeGoalVisualType,
} from './goalVisual';

describe('Goal visual shape helpers', () => {
  it('exposes the jar plus 7 customizable 3D goal shapes', () => {
    assert.equal(GOAL_VISUAL_LIST.length, 8);
    assert.deepEqual(
      GOAL_VISUAL_LIST.map((v) => v.id),
      ['jar', 'house', 'car', 'travel', 'laptop', 'ring', 'education', 'vault']
    );
  });

  it('provides 4 bespoke styles for every single 3D goal shape (32 total)', () => {
    assert.deepEqual(GOAL_VISUAL_STYLE_IDS, ['classic', 'modern', 'luxe', 'pastel']);
    for (const shape of GOAL_VISUAL_LIST) {
      const options = getGoalStyleOptions(shape.id);
      assert.equal(options.length, 4, `Expected 4 styles for ${shape.id}`);
      assert.deepEqual(
        options.map((o) => o.id),
        ['classic', 'modern', 'luxe', 'pastel']
      );
      for (const opt of options) {
        assert.ok(opt.label.length > 0);
        assert.ok(opt.hint.length > 0);
        assert.match(opt.swatchPrimary, /^#[0-9a-f]{6}$/i);
        assert.match(opt.swatchAccent, /^#[0-9a-f]{6}$/i);
      }
      assert.equal(GOAL_STYLE_MAP[shape.id].length, 4);
    }
    assert.equal(getGoalStyleMeta('house', 'modern').label, 'Modern');
    assert.equal(getGoalStyleMeta('car', 'classic').label, 'Toyota SUV');
    assert.equal(getGoalStyleMeta('car', 'modern').label, 'Coupe');
    assert.equal(getGoalStyleMeta('car', 'luxe').label, 'Jeep 4×4');
    assert.equal(getGoalStyleMeta('jar', 'pastel').label, 'Pearl Rose');
    assert.equal(getGoalStyleMeta('vault', 'luxe').label, 'Gold Vault');
  });

  it('sanitizes invalid or missing visual types and styles safely', () => {
    assert.equal(sanitizeGoalVisualType('house'), 'house');
    assert.equal(sanitizeGoalVisualType('vault'), 'vault');
    assert.equal(sanitizeGoalVisualType('spaceship'), 'jar');
    assert.equal(sanitizeGoalVisualType(undefined), 'jar');
    assert.equal(sanitizeGoalVisualType(null), 'jar');
    assert.equal(sanitizeGoalVisualType(42), 'jar');

    assert.equal(sanitizeGoalVisualStyle('classic'), 'classic');
    assert.equal(sanitizeGoalVisualStyle('modern'), 'modern');
    assert.equal(sanitizeGoalVisualStyle('luxe'), 'luxe');
    assert.equal(sanitizeGoalVisualStyle('pastel'), 'pastel');
    assert.equal(sanitizeGoalVisualStyle('neon'), 'classic');
    assert.equal(sanitizeGoalVisualStyle(undefined), 'classic');
    assert.equal(sanitizeGoalVisualStyle(null), 'classic');
  });

  it('returns matching metadata and vessel words for each shape', () => {
    assert.equal(getGoalVisualMeta('house').label, 'House');
    assert.equal(getGoalVesselWord('house'), 'house');
    assert.equal(getGoalVesselWord('car'), 'car');
    assert.equal(getGoalVesselWord('travel'), 'trip');
    assert.equal(getGoalVesselWord('laptop'), 'gadget');
    assert.equal(getGoalVesselWord('ring'), 'ring');
    assert.equal(getGoalVesselWord('education'), 'fund');
    assert.equal(getGoalVesselWord('vault'), 'vault');
    assert.equal(getGoalVesselWord(undefined), 'jar');
  });

  it('infers fitting 3D shapes from common English and Tagalog goal titles', () => {
    assert.equal(inferGoalVisualFromTitle('Dream House Down Payment'), 'house');
    assert.equal(inferGoalVisualFromTitle('Bahay sa Cavite'), 'house');
    assert.equal(inferGoalVisualFromTitle('New Family Car'), 'car');
    assert.equal(inferGoalVisualFromTitle('Japan Spring Trip'), 'travel');
    assert.equal(inferGoalVisualFromTitle('MacBook Pro M4'), 'laptop');
    assert.equal(inferGoalVisualFromTitle('Wedding Ring Fund'), 'ring');
    assert.equal(inferGoalVisualFromTitle('College Tuition'), 'education');
    assert.equal(inferGoalVisualFromTitle('Emergency Safety Reserve'), 'vault');
    assert.equal(inferGoalVisualFromTitle('General Savings'), 'jar');
    assert.equal(inferGoalVisualFromTitle('   '), 'jar');
  });
});
