import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSpace, execute } from '../src/domain/index.ts'

let seq = 0
const env = () => ({ now: 1792483200000, id: () => `id-${++seq}`, random: () => 0.2 })
test('one-use expiring invitations are required to join; outsiders cannot read/write members', () => {
  const s = createSpace('s', '我的家', 'owner', '我')
  assert.throws(() => execute(s, 'outsider', 'space.rename', { name: '偷改' }, env()), /尚未加入/)
  const invited = execute(s, 'owner', 'space.invite', {}, env())
  assert.throws(
    () => execute(s, 'guest', 'space.join', { token: 'wrong', name: '客人' }, env()),
    /邀请无效/
  )
  const joined = execute(
    invited.space,
    'guest',
    'space.join',
    { token: invited.result, name: '客人' },
    env()
  ).space
  assert.equal(joined.members.length, 2)
  assert.throws(
    () => execute(joined, 'guest2', 'space.join', { token: invited.result, name: '另一人' }, env()),
    /已使用/
  )
  assert.throws(
    () =>
      execute(
        invited.space,
        'late',
        'space.join',
        { token: invited.result, name: '迟到' },
        { ...env(), now: env().now + 86400001 }
      ),
    /已过期/
  )
})
test('preferences belong to self; ownership transfer preserves a single owner', () => {
  let s = createSpace('s', '我的家', 'owner', '我')
  const invitation = execute(s, 'owner', 'space.invite', {}, env())
  s = execute(
    invitation.space,
    'guest',
    'space.join',
    { token: invitation.result, name: '阿远' },
    env()
  ).space
  assert.throws(
    () => execute(s, 'guest', 'member.update', { id: 'owner', allergies: [] }, env()),
    /只能修改自己/
  )
  const updated = execute(
    s,
    'guest',
    'member.update',
    { allergies: ['花生'], preferences: ['少油'] },
    env()
  ).space
  assert.deepEqual(updated.members[1].allergies, ['花生'])
  assert.deepEqual(s.members[1].allergies, [])
  assert.throws(() => execute(s, 'owner', 'member.remove', { id: 'owner' }, env()), /先转移/)
  s = execute(s, 'owner', 'space.transfer', { id: 'guest' }, env()).space
  assert.equal(s.ownerId, 'guest')
  assert.equal(s.members.filter((m) => m.role === 'owner').length, 1)
})
