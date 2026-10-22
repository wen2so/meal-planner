import { test } from 'node:test'
import assert from 'node:assert/strict'
import { INPUT_LIMITS, rangeInputError, stepInputError } from '../src/domain/validation.ts'
import { recipe } from '../src/domain/index.ts'
import { sampleSpace } from './fixture.ts'
test('form and domain share numeric boundaries before rounding', () => {
  const dish = sampleSpace().dishes[0],
    env = { now: 1, id: () => 'id', random: () => 0 }
  for (const [field, values] of [
    ['servings', [0.5, 20.0001, true]],
    ['minutes', [0.5, 300.0001, Infinity]],
  ] as const) {
    for (const value of values) {
      assert.ok(rangeInputError(value, field))
      assert.throws(() => recipe({ ...dish, [field]: value }, {}, 'actor', env))
    }
  }
  assert.equal(rangeInputError(1.5, 'servings'), undefined)
})
test('step errors identify the row and preserve permitted long steps', () => {
  assert.equal(stepInputError('炒'.repeat(120)), undefined)
  assert.match(stepInputError('第一步\n' + '炒'.repeat(INPUT_LIMITS.stepLength + 1))!, /第 2 步/)
})

test('total step length is rejected without truncating the recipe', () => {
  const steps = Array.from({ length: 100 }, () => '炒'.repeat(201))
  assert.match(stepInputError(steps.join('\n'))!, /总字数/)
  const dish = sampleSpace().dishes[0]
  assert.throws(
    () => recipe({ ...dish, steps }, {}, 'actor', { now: 1, id: () => 'id', random: () => 0 }),
    /总字数/
  )
  assert.equal(steps[99].length, 201)
  assert.deepEqual(
    recipe({ ...dish, steps: ['翻炒', '翻炒'] }, {}, 'actor', {
      now: 1,
      id: () => 'id',
      random: () => 0,
    }).steps,
    ['翻炒', '翻炒']
  )
})
