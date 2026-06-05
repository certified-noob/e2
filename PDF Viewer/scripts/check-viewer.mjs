import { chromium } from 'playwright'

const baseUrl = process.argv[2] || 'http://localhost:5173/'
const SAMPLE_A = 'Sample-A.pdf'
const SAMPLE_B = 'Sample-B.pdf'
const DEBOUNCE_WAIT_MS = 2000
const VIEWER_READY_TIMEOUT_MS = 60000

const tests = []
const logs = []

const log = (source, text) => logs.push(`[${source}] ${text}`)

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function runTest(name, fn) {
  try {
    await fn()
    tests.push({ name, passed: true })
  } catch (err) {
    tests.push({
      name,
      passed: false,
      error: err instanceof Error ? err.message : String(err),
    })
  }
}

async function waitForViewerReady(page) {
  const openButton = page.locator('button:has-text("Open PDF")')
  await openButton.waitFor({ state: 'visible', timeout: VIEWER_READY_TIMEOUT_MS })

  for (let i = 0; i < 60; i++) {
    const disabled = await openButton.isDisabled()
    const errorText = await page.locator('.app-error').textContent().catch(() => '')
    if (errorText?.trim()) {
      throw new Error(`Viewer error: ${errorText.trim()}`)
    }
    if (!disabled) return
    await page.waitForTimeout(1000)
  }

  throw new Error('Viewer did not become ready in time')
}

async function waitForTestHook(page) {
  await page.waitForFunction(
    () => typeof window.__pdfViewerTest?.getAnnotationCount === 'function',
    null,
    { timeout: VIEWER_READY_TIMEOUT_MS },
  )
}

async function waitForAnnotationCount(page, minCount, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const count = await page.evaluate(() => window.__pdfViewerTest.getAnnotationCount())
    if (count >= minCount) return count
    await page.waitForTimeout(500)
  }

  const count = await page.evaluate(() => window.__pdfViewerTest.getAnnotationCount())
  throw new Error(`Expected >= ${minCount} annotations, got ${count}`)
}

async function waitForDocumentSwitch(page) {
  await page.waitForTimeout(1500)
  await waitForTestHook(page)
}

function countXfdfAnnotations(xfdf) {
  if (!xfdf) return 0
  const matches = xfdf.match(/<(highlight|text|square|circle|freetext|stamp|ink|line|polyline|polygon|caret|fileattachment|sound|squiggly|strikeout|underline|redact)\b/gi)
  return matches?.length ?? 0
}

function attachConsoleListeners(page) {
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
}

const browser = await chromium.launch()
const page = await browser.newPage()
attachConsoleListeners(page)

try {
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60000 })
  await page.evaluate(() => localStorage.clear())
  await page.reload({ waitUntil: 'domcontentloaded' })

  await runTest('viewer_initializes', async () => {
    await waitForViewerReady(page)
    await waitForTestHook(page)

    const hostHasContent = (await page.locator('.webviewer-host').innerHTML()).length > 0
    const iframeLoaded = await page
      .locator('.webviewer-host iframe')
      .first()
      .getAttribute('src')
      .then(Boolean)
      .catch(() => false)

    assert(hostHasContent, 'Viewer host has no content')
    assert(iframeLoaded, 'WebViewer iframe did not load')
  })

  await runTest('sampleA_seededAnnotationsRender', async () => {
    const count = await waitForAnnotationCount(page, 1)
    assert(count >= 1, `Expected seeded annotations on Sample-A, got ${count}`)
  })

  await runTest('import_doesNotTriggerSave', async () => {
    const recordBefore = await page.evaluate(
      (key) => window.__pdfViewerTest.getStoreRecord(key),
      SAMPLE_A,
    )
    assert(recordBefore?.updatedAt, 'Sample-A record missing before reload')

    const updatedAtBefore = recordBefore.updatedAt
    const xfdfBefore = recordBefore.xfdf

    await page.reload({ waitUntil: 'domcontentloaded' })
    await waitForViewerReady(page)
    await waitForTestHook(page)
    await waitForAnnotationCount(page, 1)

    const recordAfter = await page.evaluate(
      (key) => window.__pdfViewerTest.getStoreRecord(key),
      SAMPLE_A,
    )

    assert(recordAfter?.updatedAt === updatedAtBefore, 'updatedAt changed after pure import reload')
    assert(recordAfter?.xfdf === xfdfBefore, 'XFDF changed after pure import reload')
  })

  await runTest('addAnnotation_persistsToStore', async () => {
    const recordBefore = await page.evaluate(
      (key) => window.__pdfViewerTest.getStoreRecord(key),
      SAMPLE_A,
    )
    const xfdfCountBefore = countXfdfAnnotations(recordBefore?.xfdf)

    const added = await page.evaluate(() => window.__pdfViewerTest.addTestHighlight())
    assert(added, 'addTestHighlight returned false')

    await page.waitForTimeout(DEBOUNCE_WAIT_MS)

    const recordAfter = await page.evaluate(
      (key) => window.__pdfViewerTest.getStoreRecord(key),
      SAMPLE_A,
    )
    const xfdfCountAfter = countXfdfAnnotations(recordAfter?.xfdf)

    assert(xfdfCountAfter > xfdfCountBefore, 'Store XFDF did not grow after adding annotation')
  })

  await runTest('reload_preservesAnnotations', async () => {
    const countBefore = await page.evaluate(() => window.__pdfViewerTest.getAnnotationCount())
    const recordBefore = await page.evaluate(
      (key) => window.__pdfViewerTest.getStoreRecord(key),
      SAMPLE_A,
    )

    await page.reload({ waitUntil: 'domcontentloaded' })
    await waitForViewerReady(page)
    await waitForTestHook(page)

    const countAfter = await waitForAnnotationCount(page, countBefore)
    const recordAfter = await page.evaluate(
      (key) => window.__pdfViewerTest.getStoreRecord(key),
      SAMPLE_A,
    )

    assert(countAfter >= countBefore, 'Annotation count decreased after reload')
    assert(
      countXfdfAnnotations(recordAfter?.xfdf) >= countXfdfAnnotations(recordBefore?.xfdf),
      'Stored XFDF lost annotations after reload',
    )
  })

  await runTest('switchSamples_noBleedOverOrDuplicates', async () => {
    const countOnA = await waitForAnnotationCount(page, 1)

    await page.selectOption('select', SAMPLE_B)
    await waitForDocumentSwitch(page)

    const countOnB = await page.evaluate(() => window.__pdfViewerTest.getAnnotationCount())
    assert(countOnB === 0, `Sample-B should have no annotations, got ${countOnB}`)

    await page.selectOption('select', SAMPLE_A)
    await waitForDocumentSwitch(page)

    const countBackOnA = await waitForAnnotationCount(page, countOnA)
    assert(
      countBackOnA === countOnA,
      `Expected ${countOnA} annotations after returning to Sample-A, got ${countBackOnA}`,
    )
  })

  await runTest('readOnly_blocksEditsAndStoreWrites', async () => {
    const readOnlyPage = await browser.newPage()
    attachConsoleListeners(readOnlyPage)

    const readOnlyUrl = new URL(baseUrl)
    readOnlyUrl.searchParams.set('readOnly', '1')

    await readOnlyPage.goto(readOnlyUrl.toString(), { waitUntil: 'domcontentloaded' })
    await waitForViewerReady(readOnlyPage)
    await waitForTestHook(readOnlyPage)
    await waitForAnnotationCount(readOnlyPage, 1)

    assert(
      await readOnlyPage.evaluate(() => window.__pdfViewerTest.isReadOnly()),
      'Expected read-only test mode',
    )

    const recordBefore = await readOnlyPage.evaluate(
      (key) => window.__pdfViewerTest.getStoreRecord(key),
      SAMPLE_A,
    )
    const countBefore = await readOnlyPage.evaluate(() => window.__pdfViewerTest.getAnnotationCount())
    const updatedAtBefore = recordBefore?.updatedAt

    const added = await readOnlyPage.evaluate(() => window.__pdfViewerTest.addTestHighlight())
    assert(!added, 'addTestHighlight should fail in read-only mode')

    await readOnlyPage.waitForTimeout(DEBOUNCE_WAIT_MS)

    const recordAfter = await readOnlyPage.evaluate(
      (key) => window.__pdfViewerTest.getStoreRecord(key),
      SAMPLE_A,
    )
    const countAfter = await readOnlyPage.evaluate(() => window.__pdfViewerTest.getAnnotationCount())

    assert(recordAfter?.updatedAt === updatedAtBefore, 'Store updatedAt changed in read-only mode')
    assert(countAfter === countBefore, 'Annotation count changed in read-only mode')

    await readOnlyPage.close()
  })
} finally {
  await browser.close()
}

const licenseErrors = logs.filter(
  (entry) =>
    /trial has expired|invalid license|license key/i.test(entry) ||
    /evaluat/i.test(entry),
)

const failed = tests.filter((test) => !test.passed)

console.log(
  JSON.stringify(
    {
      url: baseUrl,
      passed: failed.length === 0,
      tests,
      licenseErrors,
      consoleErrors: logs,
    },
    null,
    2,
  ),
)

process.exit(failed.length > 0 ? 1 : 0)
