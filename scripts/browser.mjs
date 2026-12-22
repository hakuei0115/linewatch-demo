import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
import { makeServer } from '../server/http.mjs'

mkdirSync('docs', { recursive: true })
mkdirSync('.local/browser', { recursive: true })
process.env.TMPDIR =
  process.env.TEMP =
  process.env.TMP =
    path.resolve('.local/browser')
const server = makeServer(':memory:')
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const url = 'http://127.0.0.1:' + server.address().port
let browser
try {
  browser = await chromium.launch(
    process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {},
  )
  for (const [name, width, height] of [
    ['desktop', 1440, 1000],
    ['mobile', 390, 844],
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      locale: 'zh-TW',
    })
    const p = await ctx.newPage(),
      errors = []
    p.on('pageerror', (e) => errors.push(e.message))
    p.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text())
    })
    await p.goto(url)
    const button = (n) => p.getByRole('button', { name: n })
    const data = () =>
      p.evaluate(async () => (await fetch('/api/state')).json())
    await button('建立維護工單').waitFor()
    if (name === 'desktop')
      await p.screenshot({ path: 'docs/desktop.png', fullPage: true })
    const before = await data()
    await button('重播').click()
    await button('暫停').waitFor()
    await button('暫停').click()
    assert.deepEqual(await data(), before)
    await button('紙帶送料').click()
    assert.equal(await button('建立維護工單').isDisabled(), true)
    await button('折頁壓輪').click()
    await button('建立維護工單').click()
    await button('開始處理').click()
    await button('送交復檢').click()
    await button('確認復檢並結案').waitFor()
    assert.equal(await button('確認復檢並結案').isDisabled(), true)
    await button('回復基準').click()
    await button('確認復檢並結案').click()
    await button('已完成維護').waitFor()
    await p.getByLabel('篩選類型').selectOption('工單')
    await p.getByText('4 筆紀錄').waitFor()
    await p.getByLabel('展示角色').selectOption('viewer')
    await p.waitForFunction(
      () => document.querySelector('.sim button').disabled,
    )
    await p.reload()
    await button('已完成維護').waitFor()
    assert.equal(await button('注入偏移').isDisabled(), true)
    if (name === 'mobile') {
      await p.getByLabel('篩選類型').selectOption('工單')
      await p.getByText('4 筆紀錄').waitFor()
      await p.screenshot({ path: 'docs/mobile.png', fullPage: true })
    }
    await p.getByLabel('展示角色').selectOption('operator')
    await button('重置展示').click()
    await button('確認重置').click()
    await button('建立維護工單').waitFor()
    assert.deepEqual((await data()).devices, before.devices)
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    )
    assert.deepEqual(errors, [])
    console.log(
      name,
      width + '×' + height,
      'workflow, replay, isolation of reads, role, reset, overflow and console passed',
    )
    await ctx.close()
  }
} finally {
  await browser?.close()
  await new Promise((r) => server.close(r))
}
