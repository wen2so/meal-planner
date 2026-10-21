import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sampleSpace } from './fixture.ts'
import { execute } from '../src/domain/index.ts'
const env = { now: 1, id: () => 'draw1', random: () => 0.99 }
test('weighted draws persist candidates, result and receipt; duplicate requests return the same draw', () => {
  const s = sampleSpace(),
    data = { requestId: 'req1', candidateIds: ['fish', 'soup'], weighted: true }
  const first = execute(s, 'sample-me', 'draw.create', data, env),
    retry = execute(first.space, 'sample-me', 'draw.create', data, { ...env, random: () => 0 })
  assert.equal((first.result as { dishId: string }).dishId, 'soup')
  assert.deepEqual(first.result, retry.result)
  assert.equal(retry.space.draws.length, 1)
  assert.equal(first.space.meals.length, 0)
})
test('wheel handles a single candidate and cannot bypass diners allergies', () => {
  const s = sampleSpace()
  assert.equal(
    (
      execute(s, 'sample-me', 'draw.create', { requestId: 'single', candidateIds: ['fish'] }, env)
        .result as { dishId: string }
    ).dishId,
    'fish'
  )
  s.members[1].allergies = ['鱼类']
  assert.throws(
    () =>
      execute(s, 'sample-me', 'draw.create', { requestId: 'unsafe', candidateIds: ['fish'] }, env),
    /禁忌冲突/
  )
})
