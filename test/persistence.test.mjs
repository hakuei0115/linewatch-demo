import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import {
  pool,
  redis,
  transaction,
  createSpace,
  snapshot,
  seed,
  hashPassword,
} from '../server/storage.mjs'
test('真實 MariaDB 與 Redis：空間隔離、交易回滾、版本快取與 TTL', async (t) => {
  assert.equal(process.env.LW_TEST_RUN, '1')
  await redis.connect()
  t.after(async () => {
    redis.disconnect()
    await pool.end()
  })
  const prefix = 'test-' + randomUUID(),
    ids = []
  const hash = await hashPassword(randomUUID())
  try {
    for (const suffix of ['a', 'b'])
      ids.push(
        await transaction((c) =>
          createSpace(
            c,
            prefix + suffix + 'o',
            prefix + suffix + 'v',
            hash,
            hash,
          ),
        ),
      )
    async function load(id) {
      return transaction(async (c) => {
        const [m] = await c.query('SELECT * FROM spaces WHERE id=?', [id])
        return snapshot(c, id, m)
      })
    }
    const [a, b] = await Promise.all(ids.map(load))
    assert.notEqual(a.epoch, b.epoch)
    const ttl = await redis.ttl(
      'lw:state:' + ids[0] + ':' + a.epoch + ':' + a.until,
    )
    assert.ok(ttl > 0 && ttl <= 60)
    await assert.rejects(
      transaction(async (c) => {
        await seed(c, ids[0])
        throw Error('rollback')
      }),
    )
    assert.deepEqual(await load(ids[0]), a)
    await transaction((c) => seed(c, ids[0]))
    assert.notEqual((await load(ids[0])).epoch, a.epoch)
    assert.deepEqual(await load(ids[1]), b)
  } finally {
    for (const id of ids)
      await transaction(async (c) => {
        await c.query('DELETE FROM accounts WHERE space=?', [id])
        await c.query('DELETE FROM devices WHERE space=?', [id])
        await c.query('DELETE FROM spaces WHERE id=?', [id])
      })
  }
})
