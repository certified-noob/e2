import { chromium } from 'playwright'

const url = process.argv[2] || 'http://localhost:5174/'

const browser = await chromium.launch()
const page = await browser.newPage()
const logs = []

const log = (source, text) => logs.push(`[${source}] ${text}`)

page.on('console', (msg) => {
  if (['error', 'warning'].includes(msg.type())) {
    log('main', `${msg.type()}: ${msg.text()}`)
  }
})
page.on('pageerror', (err) => log('main-pageerror', err.message))

page.on('frameattached', (frame) => {
  frame.on('console', (msg) => {
    if (msg.type() === 'error' || msg.type() === 'warning') {
      log(`frame:${frame.url().slice(0, 80)}`, `${msg.type()}: ${msg.text()}`)
    }
  })
})

await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })

for (let i = 0; i < 30; i++) {
  await page.waitForTimeout(1000)
  const disabled = await page.locator('button:has-text("Open PDF")').isDisabled()
  if (!disabled) break
}

const disabled = await page.locator('button:has-text("Open PDF")').isDisabled()
const errorText = await page.locator('.app-error').textContent().catch(() => '')
const loadingText = await page.locator('.viewer-status').textContent().catch(() => '')
const hostHtmlLength = (await page.locator('.webviewer-host').innerHTML()).length
const iframeCount = page.frames().length
const iframeSrc = await page
  .locator('.webviewer-host iframe')
  .first()
  .getAttribute('src')
  .catch(() => null)

const licenseErrors = logs.filter(
  (l) =>
    /trial has expired|invalid license|license key/i.test(l) ||
    /evaluat/i.test(l),
)

console.log(
  JSON.stringify(
    {
      url,
      openPdfDisabled: disabled,
      errorText: errorText?.trim() || null,
      loadingText: loadingText?.trim() || null,
      hostHasContent: hostHtmlLength > 0,
      iframeCount,
      iframeLoaded: Boolean(iframeSrc),
      licenseErrors,
      consoleErrors: logs,
    },
    null,
    2,
  ),
)

await browser.close()

process.exit(disabled ? 1 : 0)
