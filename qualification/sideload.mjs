import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const { chromium } = await import(pathToFileURL(process.env.SFS_BROWSER))
const host = process.env.SFS_HOST
assert.ok(['sfs-test-x86.local', 'sfs-test-arm.local'].includes(host))
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--host-resolver-rules=MAP ' + host + ' 127.0.0.1, MAP * ~NOTFOUND'],
})
try {
  // The dashboard hostname and device CA were independently verified with curl.
  const page = await browser.newPage({ ignoreHTTPSErrors: true })
  await page.goto('https://' + host + ':48443/', { waitUntil: 'domcontentloaded' })
  // The HTTP server starts before the offline boot's clock synchronization attempt completes.
  const navigation = page.locator('a[href="/sideload"]').first()
  await page.waitForTimeout(100000)
  const password = page.locator('input[type=password]').filter({ visible: true }).first()
  await password.waitFor({ timeout: 90000 })
  await password.fill(readFileSync(process.env.SFS_TRIAL + '/fixture-password', 'utf8').trim())
  await password.press('Enter')
  try {
    await navigation.waitFor({ timeout: 25000 })
  } catch {
    await password.waitFor({ timeout: 25000 })
    await password.fill(readFileSync(process.env.SFS_TRIAL + '/fixture-password', 'utf8').trim())
    await password.press('Enter')
  }
  await navigation.click({ timeout: 30000 })
  await page.locator('input[type=file]').setInputFiles(process.env.SFS_ARTIFACT)
  await page.getByText('SHA256:l/S/rBfANxd6fhrHl3loGnM/dveSCn0mShmmo34jM00', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Install', exact: true }).last().click()
  await page.getByRole('button', { name: 'Install anyway', exact: true }).click()
  await page.getByText('Stopped', { exact: true }).waitFor({ timeout: 180000 })
  console.log('The StartOS UI sideloaded the baseline package with the expected signing fingerprint')
  await page.getByText('SmartFlowSocial', { exact: true }).filter({ visible: true }).first().click()
  await page.getByRole('button', { name: 'Start', exact: true }).first().click()
  await page.getByText('SmartFlowSocial worker is ready', { exact: true }).waitFor({ timeout: 90000 })
  const dashboard = await page.locator('body').innerText()
  for (const text of ['PostgreSQL is ready', 'Redis is ready', 'SmartFlowSocial web is ready']) assert.ok(dashboard.includes(text))
  console.log('PostgreSQL, Redis, web and worker health checks passed')
  await page.getByRole('button', { name: 'Restart', exact: true }).click()
  const confirm = page.getByRole('button', { name: 'Restart', exact: true }).last()
  if (await confirm.isVisible() && (await page.getByRole('button', { name: 'Restart', exact: true }).count()) > 1) await confirm.click()
  await page.getByText('SmartFlowSocial worker is ready', { exact: true }).waitFor({ timeout: 90000 })
  await page.locator('a[href="/system"]').filter({ visible: true }).first().click()
  await page.getByText('SSH Access', { exact: true }).filter({ visible: true }).first().click()
  await page.getByRole('button', { name: 'Add', exact: true }).filter({ visible: true }).first().click()
  await page.locator('input:not([type=password]):not([type=checkbox])').filter({ visible: true }).last()
    .fill(readFileSync(process.env.SFS_TRIAL + '/final-qualification-ssh.pub', 'utf8').trim())
  await page.getByRole('button', { name: 'Save', exact: true }).filter({ visible: true }).last().click()
  await page.getByText('sfs-disposable-vm-qualification', { exact: false }).first().waitFor()
} finally {
  await browser.close()
}
