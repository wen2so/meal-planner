import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cityNameCandidates, pickGeocode } from '../src/domain/geocode.ts'

test('city candidates keep the original name first and strip the administrative suffix', () => {
  assert.deepEqual(cityNameCandidates('杭州'), ['杭州'])
  assert.deepEqual(cityNameCandidates('苏州市'), ['苏州市', '苏州'])
  assert.deepEqual(cityNameCandidates('延吉市'), ['延吉市', '延吉'])
  assert.deepEqual(cityNameCandidates(' 温州市 '), ['温州市', '温州'])
  assert.deepEqual(cityNameCandidates(''), [])
  assert.deepEqual(cityNameCandidates('   '), [])
  assert.deepEqual(cityNameCandidates('市'), ['市'])
  for (const name of ['杭州', '苏州市', '喀什地区']) {
    const list = cityNameCandidates(name)
    assert.equal(new Set(list).size, list.length)
    assert.equal(list.includes(`${name},浙江省`), false)
  }
})

test('city candidates handle every administrative suffix', () => {
  const stripped = (name: string) => cityNameCandidates(name)[1]
  assert.equal(stripped('喀什地区'), '喀什')
  assert.equal(stripped('阿拉善盟'), '阿拉善')
  assert.equal(stripped('神农架林区'), '神农架')
  assert.equal(stripped('香港特别行政区'), '香港')
  assert.equal(stripped('滨江区'), '滨江')
  assert.equal(stripped('阿拉善左旗'), '阿拉善左')
  assert.equal(stripped('长阳土家族自治县'), '长阳土家族自治')
  assert.ok(cityNameCandidates('大理白族自治州').includes('大理白族'))
})

test('long names fall back to a short name and stay within four candidates', () => {
  const prefecture = cityNameCandidates('阿坝藏族羌族自治州')
  assert.ok(prefecture.includes('阿坝'))
  assert.equal(prefecture.length, 4)
  assert.equal(prefecture[0], '阿坝藏族羌族自治州')
  assert.ok(cityNameCandidates('大理白族自治州').includes('大理'))
  assert.equal(cityNameCandidates('大理白族自治州').length, 4)
  assert.equal(cityNameCandidates('苏州').length, 1)
  assert.ok(cityNameCandidates('黔东南苗族侗族自治州').length <= 4)
})

const results = [
  { name: '大理', latitude: 25.61, longitude: 100.27, admin1: '云南' },
  { name: '大理', latitude: 31.5, longitude: 101.2, admin1: '四川' },
]

test('geocode prefers the result whose province matches', () => {
  assert.deepEqual(pickGeocode(results, '云南省'), { latitude: 25.61, longitude: 100.27 })
  assert.deepEqual(pickGeocode(results, '四川省'), { latitude: 31.5, longitude: 101.2 })
  assert.deepEqual(pickGeocode(results, '广西壮族自治区'), { latitude: 25.61, longitude: 100.27 })
  assert.deepEqual(pickGeocode(results, ''), { latitude: 25.61, longitude: 100.27 })
  assert.deepEqual(pickGeocode([{ ...results[0], admin1: '浙江' }], '浙江省'), {
    latitude: 25.61,
    longitude: 100.27,
  })
  assert.deepEqual(pickGeocode([results[0], { ...results[1], admin1: '广西' }], '广西壮族自治区'), {
    latitude: 31.5,
    longitude: 101.2,
  })
})

test('geocode drops invalid coordinates instead of guessing', () => {
  assert.deepEqual(
    pickGeocode(
      [
        { latitude: null, longitude: 121.47 },
        { latitude: '121.47', longitude: '31.23' },
        { latitude: Number.NaN, longitude: 31.23 },
        { latitude: Number.POSITIVE_INFINITY, longitude: 31.23 },
        { latitude: 91, longitude: 181 },
        { latitude: '30.27', longitude: '120.15' },
      ],
      '浙江省'
    ),
    { latitude: 30.27, longitude: 120.15 }
  )
  assert.deepEqual(
    pickGeocode([{ latitude: 30.27, longitude: 120.15, admin1: '浙江' }], '广东省'),
    {
      latitude: 30.27,
      longitude: 120.15,
    }
  )
})

test('geocode returns null for empty or malformed results', () => {
  assert.equal(pickGeocode(undefined, '浙江省'), null)
  assert.equal(pickGeocode(null, '浙江省'), null)
  assert.equal(pickGeocode([], '浙江省'), null)
  assert.equal(pickGeocode({ results: [] }, '浙江省'), null)
  assert.equal(pickGeocode([null, '杭州', { latitude: 91, longitude: 120 }], '浙江省'), null)
})
