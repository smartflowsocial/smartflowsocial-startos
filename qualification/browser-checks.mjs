import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { finalizeEvent, getPublicKey } from 'nostr-tools'

const { chromium } = await import(pathToFileURL(process.env.SFS_BROWSER))
const { SFS_TRIAL: trial, SFS_HOST: host, SFS_APP_PORT: appPort, SFS_PHASE: phase } = process.env
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--host-resolver-rules=MAP ' + host + ' 127.0.0.1, MAP * ~NOTFOUND'],
})
const app = 'https://' + host + ':' + appPort
const dashboard = 'https://' + host + ':48443'
try {
  const reusingSession = ['published', 'session', 'legacy-rejected'].includes(phase)
  // The shell separately verifies each server certificate and hostname with the guest CA.
  const context = await browser.newContext({
    ignoreHTTPSErrors: true,
    ...(reusingSession ? { storageState: trial + '/fixture-session.json' } : {}),
  })
  const page = await context.newPage()
  if (['configure', 'restore', 'stop'].includes(phase)) {
    await page.goto(dashboard, { waitUntil: 'domcontentloaded' })
    const password = page.locator('input[type=password]').filter({ visible: true }).first()
    await password.waitFor({ timeout: 35000 })
    await page.waitForTimeout(1400)
    await password.fill(readFileSync(trial + '/fixture-password', 'utf8').trim())
    await password.press('Enter')
    if (phase === 'restore') {
      await page.locator('a[href="/system"]').filter({ visible: true }).first().click()
      await page.getByRole('link', { name: 'Backups', exact: true }).click()
      await page.getByText('Succeeded', { exact: true }).first().waitFor()
      await page.getByRole('button', { name: 'Restore', exact: true }).filter({ visible: true }).first().click()
      await page.getByRole('button', { name: new RegExp(process.env.SFS_BACKUP_NAME || 'SFS-final-qualification') }).click()
      await page.locator('input[type=password]').filter({ visible: true }).last()
        .fill(readFileSync(trial + '/fixture-password', 'utf8').trim())
      await page.getByRole('button', { name: 'Submit', exact: true }).filter({ visible: true }).last().click()
      await page.getByText('SmartFlowSocial', { exact: true }).filter({ visible: true }).last().waitFor()
      const service = page.getByRole('checkbox').filter({ visible: true }).last()
      if (!await service.isChecked()) await service.check()
      await page.getByRole('button', { name: 'Restore selected', exact: true }).last().click()
      await page.getByText('Stopped', { exact: true }).first().waitFor({ timeout: 150000 })
      console.log('StartOS restored the service from its encrypted native backup.')
    } else if (phase === 'stop') {
      await page.getByText('SmartFlowSocial', { exact: true }).filter({ visible: true }).first().click()
      const stop = page.getByRole('button', { name: 'Stop', exact: true }).first()
      if (await stop.isVisible()) await stop.click()
      const confirm = page.getByRole('button', { name: 'Stop', exact: true }).last()
      if (await page.getByRole('button', { name: 'Stop', exact: true }).count() > 1) await confirm.click()
      await page.getByText('Stopped', { exact: true }).first().waitFor({ timeout: 90000 })
    } else {
      await page.getByText('SmartFlowSocial', { exact: true }).filter({ visible: true }).first().click()
      await page.getByRole('link', { name: 'Actions & Config', exact: true }).first().click()
      await page.getByRole('button', { name: /Configure optional integrations/ }).first().click()
      const inputs = page.locator('input').filter({ visible: true })
      await inputs.first().waitFor()
      if (process.env.SFS_CONFIG_EXPECT) assert.equal(await inputs.first().inputValue(), 'https://qualification-provider.invalid')
      await inputs.first().fill('https://qualification-provider.invalid')
      if (process.env.SFS_CONFIG_PRIVATE) await inputs.nth(2).fill('true')
      await page.getByRole('button', { name: 'Submit', exact: true }).filter({ visible: true }).last().click()
      await page.getByRole('button', { name: 'Submit', exact: true }).filter({ visible: true }).last().waitFor({ state: 'hidden' })
      console.log('Saved optional configuration with no hosted credentials.')
    }
  } else if (phase === 'legacy-rejected') {
    assert.ok((await context.cookies(app)).some(cookie => cookie.name === '__session'))
    const protectedUrl = app + '/dashboard/published'
    const guard = page.waitForResponse(response => response.url() === protectedUrl)
    await page.goto(protectedUrl, { waitUntil: 'domcontentloaded' })
    const response = await guard
    assert.ok([302, 303, 307, 308].includes(response.status()), 'Expected the server to reject the legacy session')
    const destination = new URL(response.headers().location, app)
    assert.equal(destination.origin, app)
    assert.ok(['/login', '/'].includes(destination.pathname), 'Expected a public destination')
    console.log('The server redirected the pre-upgrade session away from the protected dashboard.')
  } else if (reusingSession) {
    const published = await page.goto(app + '/dashboard/published', { waitUntil: 'domcontentloaded' })
    assert.match(page.url(), /\/dashboard\/published/)
    if (phase === 'published') {
      // The Published table can truncate a caption. Both complete records are in its loader response.
      const publishedData = await published.text()
      assert.ok(publishedData.includes('StartOS pending event through upgrade'))
      assert.ok(publishedData.includes('StartOS second pending event through upgrade'))
    }
    const result = await page.goto(app + '/dashboard/analytics?view=publishing', { waitUntil: 'domcontentloaded' })
    assert.equal(result?.status(), 200)
    assert.match(page.url(), /\/dashboard\/analytics/)
    await page.getByText('Publishing & distribution', { exact: true }).waitFor()
    console.log('Existing signed session, published-post view, and Publishing Analytics passed.')
  } else {
    const key = Buffer.from(readFileSync(trial + '/publishing-key', 'utf8').trim(), 'hex')
    await page.exposeFunction('fixturePublicKey', () => getPublicKey(key))
    await page.exposeFunction('fixtureSignEvent', event => finalizeEvent(event, key))
    await page.addInitScript(() => {
      window.nostr = { getPublicKey: window.fixturePublicKey, signEvent: window.fixtureSignEvent }
    })
    await page.goto(app + '/login', { waitUntil: 'domcontentloaded' })
    assert.equal(await page.evaluate(() => window.isSecureContext), true)
    const extension = page.getByRole('button', { name: 'Browser Extension' })
    try {
      await extension.click({ timeout: 10000 })
    } catch {
      await page.reload({ waitUntil: 'domcontentloaded' })
      await extension.click({ timeout: 20000 })
    }
    const followup = page.getByText('Continue with extension', { exact: false }).first()
    await page.waitForTimeout(1500)
    if (await followup.isVisible()) await followup.click()
    await page.waitForURL(/\/dashboard/, { timeout: 45000 })
    const session = (await context.cookies(app)).find(cookie => cookie.name === '__session')
    assert.ok(session?.secure && session.httpOnly && session.sameSite === 'Lax')
    await context.storageState({ path: trial + '/fixture-session.json' })
    console.log('NIP-07 fixture signed in with secure session cookie.')
  }
} finally {
  await browser.close()
}
