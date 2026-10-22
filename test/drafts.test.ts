import { test } from 'node:test'
import assert from 'node:assert/strict'
import { draftKey, restoreDraft } from '../src/services/draft-data.ts'
test('drafts are separated by user space object and field', () => {
  assert.notEqual(draftKey('a', 'home', 'meal-1', 'qty'), draftKey('a', 'other', 'meal-1', 'qty'))
  assert.notEqual(draftKey('a', 'home', 'meal-1', 'qty'), draftKey('b', 'home', 'meal-1', 'qty'))
  assert.notEqual(draftKey('a', 'home', 'meal-1', 'qty'), draftKey('a', 'home', 'meal-2', 'qty'))
})
test('draft restoration preserves pending input but rejects expired and wrong-type records', () => {
  assert.deepEqual(restoreDraft({ value: ['花生'], at: 10, revision: 2 }, [], 20).value, ['花生'])
  assert.equal(restoreDraft({ value: '旧', at: 1 }, '', 8 * 86400000).value, '')
  assert.deepEqual(restoreDraft({ value: {}, at: 10 }, [], 20).value, [])
})
