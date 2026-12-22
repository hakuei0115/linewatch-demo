import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdirSync } from 'node:fs'
import path from 'node:path'
if (process.env.LW_TEST_RUN !== '1')
  throw Error('僅在獨立測試空間設定 LW_TEST_RUN=1')
const url = process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:4173'

mkdirSync('docs', { recursive: true })
mkdirSync('.local/browser', { recursive: true })
process.env.TMPDIR =
  process.env.TEMP =
  process.env.TMP =
    path.resolve('.local/browser')
let browser
try {
  browser = await chromium.launch(
    process.env.BROWSER_CHANNEL ? { channel: process.env.BROWSER_CHANNEL } : {},
  )
  for (const [name, width, height] of [
    ['desktop', 1440, 1080],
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
    p.setDefaultTimeout(8000)
    await p.goto(url)
    const button = (n) => p.getByRole('button', { name: n, exact: true })
    const data = () =>
      p.evaluate(async () => (await fetch('/api/devices')).json())
    const nav = async (n) => {
      if (width < 761) await button('開啟導覽').click()
      await p.locator('nav:visible').getByRole('button', { name: n }).click()
      await p.getByRole('heading', { level: 1, name: n }).waitFor()
    }
    const choose = async (label, option) => {
      await p
        .locator('.el-select')
        .filter({ has: p.getByRole('combobox', { name: label }) })
        .click()
      await p.getByRole('option', { name: option, exact: true }).click()
    }
    const fit = async () =>
      assert.ok(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      )
    const shot = async (filename) => {
      await p.evaluate(() => window.scrollTo(0, 0))
      await p.screenshot({
        path: 'docs/' + filename + '.png',
        animations: 'disabled',
      })
    }
    async function login(name, password) {
      await p.getByRole('textbox', { name: '帳號' }).fill(name)
      await p.getByLabel('密碼', { exact: true }).fill(password)
      await button('登入').click()
      await p.getByRole('heading', { name: '設備總覽' }).waitFor()
    }
    if (name === 'desktop') {
      await p.getByRole('heading', { name: '登入設備後台' }).waitFor()
      await shot('login')
    }
    await login('operator', process.env.OP_PASSWORD)
    await button('重置展示').click()
    await button('確認重置').click()
    await p.getByText('已回到初始班次', { exact: true }).waitFor()
    await p.locator('.el-message').first().waitFor({ state: 'hidden' })

    const before = await data()
    await p.locator('.station').filter({ hasText: '紙帶送料' }).click()
    await p
      .locator('.trend header')
      .getByText('紙帶送料', { exact: false })
      .waitFor()
    await p.locator('.station').filter({ hasText: '折頁壓輪' }).click()
    await button('重播').click()
    await button('暫停').click()
    assert.deepEqual(await data(), before)
    await p.getByRole('slider').press('End')
    await fit()
    await p.getByRole('slider').blur()
    await shot(name)
    await p
      .getByRole('row')
      .filter({ hasText: '折頁壓輪' })
      .getByRole('button', { name: '查事件' })
      .click()
    await choose('篩選類型', '告警')
    await p.getByText('1 筆紀錄').waitFor()
    await button('明細').click()
    await p.getByRole('dialog').getByText('平滑值連續 3 點達到告警線').waitFor()
    await p.keyboard.press('Escape')
    await nav('維護工單')
    await choose('工單設備', '紙帶送料')
    assert.ok(await button('建立維護工單').isDisabled())
    await choose('工單設備', '折頁壓輪')
    await button('建立維護工單').click()
    await button('開始處理').click()
    await button('送交復檢').click()
    await button('確認復檢並結案').waitFor()
    assert.ok(await button('確認復檢並結案').isDisabled())
    await button('回復基準').click()
    await button('確認復檢並結案').click()
    await button('已完成維護').waitFor()
    await fit()
    if (name === 'desktop') {
      await p.locator('.el-message').first().waitFor({ state: 'hidden' })
      await shot('workorder')
    }
    await choose('工單階段', '已結案')
    await p.getByText('1 張工單').waitFor()
    const orderDownload = p.waitForEvent('download')
    await p.getByRole('link', { name: '匯出工單 CSV' }).click()
    assert.equal((await orderDownload).suggestedFilename(), 'work-orders.csv')
    await button('查事件').click()
    await p.locator('.el-pager').getByText('2', { exact: true }).click()
    await choose('篩選類型', '工單')
    await p.getByText('4 筆紀錄').waitFor()
    const download = p.waitForEvent('download')
    await p.getByRole('link', { name: '匯出 CSV' }).click()
    assert.equal((await download).suggestedFilename(), 'events.csv')
    await fit()
    await button('登出').click()
    await login('viewer', process.env.VIEW_PASSWORD)
    await p.waitForFunction(
      () => document.querySelector('footer button').disabled,
    )
    await p.reload()
    await nav('維護工單')
    assert.ok(await button('注入偏移').isDisabled())
    await button('登出').click()
    await login('operator', process.env.OP_PASSWORD)
    await nav('維護工單')
    await button('注入偏移').click()
    await button('建立維護工單').waitFor()
    await button('重置展示').click()
    await button('確認重置').click()
    await p.getByText('尚未開單', { exact: true }).waitFor()
    assert.deepEqual((await data()).devices, before.devices)
    assert.deepEqual(errors, [])
    console.log(
      name,
      width + '×' + height,
      '設備、重播、工單、篩選、分頁、CSV、角色、重置、寬度及主控台驗證通過',
    )
    await ctx.close()
  }
} finally {
  await browser?.close()
}
