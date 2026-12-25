import test from 'node:test';
import assert from 'node:assert/strict';
import { isEditableElement, isInspectionShortcut } from './securityShield';
import {
  buildGoalWithdrawalNote,
  formatGoalEntryNote,
  getGoalEntrySignedAmount,
  isGoalWithdrawalNote,
} from './finance';

test('isInspectionShortcut catches DevTools and view-source shortcuts', () => {
  assert.equal(isInspectionShortcut({ key: 'F12' }), true);
  assert.equal(isInspectionShortcut({ key: 'I', ctrlKey: true, shiftKey: true }), true);
  assert.equal(isInspectionShortcut({ key: 'J', ctrlKey: true, shiftKey: true }), true);
  assert.equal(isInspectionShortcut({ key: 'C', ctrlKey: true, shiftKey: true }), true);
  assert.equal(isInspectionShortcut({ key: 'I', metaKey: true, altKey: true }), true);
  assert.equal(isInspectionShortcut({ key: 'u', ctrlKey: true }), true);
  assert.equal(isInspectionShortcut({ key: 's', metaKey: true }), true);
  // Normal typing and copy/paste must stay allowed
  assert.equal(isInspectionShortcut({ key: 'c', ctrlKey: true }), false);
  assert.equal(isInspectionShortcut({ key: 'v', ctrlKey: true }), false);
  assert.equal(isInspectionShortcut({ key: 'a', metaKey: true }), false);
  assert.equal(isInspectionShortcut({ key: 'Enter' }), false);
});

test('isEditableElement allows right-click inside form inputs only', () => {
  assert.equal(isEditableElement({ tagName: 'INPUT' } as unknown as EventTarget), true);
  assert.equal(isEditableElement({ tagName: 'TEXTAREA' } as unknown as EventTarget), true);
  assert.equal(isEditableElement({ tagName: 'SELECT' } as unknown as EventTarget), true);
  assert.equal(
    isEditableElement({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget),
    true
  );
  assert.equal(isEditableElement({ tagName: 'DIV', isContentEditable: false } as unknown as EventTarget), false);
  assert.equal(isEditableElement(null), false);
});

test('goal withdrawal helpers preserve positive stored amounts and accurate signed balances', () => {
  const defaultNote = buildGoalWithdrawalNote('');
  assert.equal(isGoalWithdrawalNote(defaultNote), true);
  assert.equal(formatGoalEntryNote(defaultNote), 'Spent from goal');
  assert.equal(getGoalEntrySignedAmount({ amount: 3000, note: defaultNote }), -3000);

  const customNote = buildGoalWithdrawalNote('Doctor visit');
  assert.equal(isGoalWithdrawalNote(customNote), true);
  assert.equal(formatGoalEntryNote(customNote), 'Doctor visit');
  assert.equal(getGoalEntrySignedAmount({ amount: 1500, note: customNote }), -1500);
  // Idempotent if called twice
  assert.equal(buildGoalWithdrawalNote(customNote), customNote);

  assert.equal(isGoalWithdrawalNote('Payday transfer'), false);
  assert.equal(formatGoalEntryNote('Payday transfer'), 'Payday transfer');
  assert.equal(getGoalEntrySignedAmount({ amount: 2000, note: 'Payday transfer' }), 2000);
  assert.equal(formatGoalEntryNote(undefined), 'Deposit added');
});
