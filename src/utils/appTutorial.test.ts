import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  TUTORIAL_STEPS,
  clampTutorialIndex,
  getNextTutorialIndex,
  getTutorialProgressPercent,
  hasCompletedTutorial,
  markTutorialCompleted,
  resetTutorialCompleted,
} from './appTutorial';

describe('App tutorial guide helpers', () => {
  it('defines a complete 9-step tutorial covering all core BudgetLedger sections', () => {
    assert.equal(TUTORIAL_STEPS.length, 9);
    const ids = new Set(TUTORIAL_STEPS.map((s) => s.id));
    assert.equal(ids.size, TUTORIAL_STEPS.length);
    for (const step of TUTORIAL_STEPS) {
      assert.ok(step.title.length > 0);
      assert.ok(step.summary.length > 0);
      assert.ok(step.howTo.length >= 2);
      assert.ok(step.previewItems.length >= 2);
      assert.ok(step.tip.length > 0);
      assert.ok(step.targetSelectors.length >= 1);
      assert.ok(step.spotLabel.length > 0);
      assert.ok(step.deveyLine.length > 0);
      assert.ok(['speaking', 'happy', 'thinking'].includes(step.deveyMood));
    }
    assert.ok(ids.has('welcome'));
    assert.ok(ids.has('overview'));
    assert.ok(ids.has('ledger'));
    assert.ok(ids.has('remittances'));
    assert.ok(ids.has('tasks'));
    assert.ok(ids.has('goals'));
    assert.ok(ids.has('journal'));
    assert.ok(ids.has('community'));
    assert.ok(ids.has('devey'));
  });

  it('clamps step indices and calculates progress percentage accurately', () => {
    assert.equal(clampTutorialIndex(-5), 0);
    assert.equal(clampTutorialIndex(99), 8);
    assert.equal(getNextTutorialIndex(0, -1), 0);
    assert.equal(getNextTutorialIndex(0, 1), 1);
    assert.equal(getNextTutorialIndex(8, 1), 8);
    assert.equal(getTutorialProgressPercent(0), 11);
    assert.equal(getTutorialProgressPercent(4), 56);
    assert.equal(getTutorialProgressPercent(8), 100);
  });

  it('safely handles storage calls in non-browser environments', () => {
    assert.equal(typeof hasCompletedTutorial('user-1'), 'boolean');
    assert.doesNotThrow(() => markTutorialCompleted('user-1'));
    assert.doesNotThrow(() => resetTutorialCompleted('user-1'));
  });
});
