import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initial, act, csvCell } from '../server/model.mjs'
test('固定種子重現初始班次，告警只記一次且狀態依設備分隔', () => {
  const s = initial()
  assert.deepEqual(s, initial())
  const [a, b] = s.devices,
    other = structuredClone(b)
  assert.equal(a.alarm, true)
  assert.equal(s.events.filter((e) => e.kind === '告警').length, 1)
  act(s, a.id, 'inject')
  assert.equal(s.events.filter((e) => e.kind === '告警').length, 1)
  act(s, a.id, 'recover')
  assert.equal(a.alarm, false)
  act(s, a.id, 'recover')
  assert.equal(s.events.filter((e) => e.kind === '復原').length, 1)
  act(s, a.id, 'inject')
  assert.equal(a.episode, 2)
  assert.deepEqual(other, b)
})
test('工單須依序處理，先復原再結案，新事件可以再開單', () => {
  const s = initial(),
    d = s.devices[0],
    go = (a) => act(s, d.id, a)
  go('open')
  assert.throws(() => go('open'))
  assert.throws(() => go('inspect'))
  go('start')
  go('inspect')
  assert.throws(() => go('close'))
  go('recover')
  go('close')
  assert.equal(d.orders[0].phase, 3)
  assert.throws(() => go(undefined))
  assert.throws(() => go('open'))
  go('inject')
  go('open')
  assert.equal(d.orders.length, 2)
})
test('CSV 跳脫引號、公式開頭及控制字元', () => {
  assert.equal(csvCell(' =1+2'), '"\' =1+2"')
  assert.equal(csvCell('A,"B"'), '"A,""B"""')
  assert.equal(csvCell('\tTEST'), '"\'\tTEST"')
})
