import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const { chromium } = await import(pathToFileURL(process.env.SFS_BROWSER))
const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
try {
  // The dashboard hostname and device CA were independently verified with curl.
  const page = await browser.newPage({ ignoreHTTPSErrors: true })
  await page.goto('https://sfs-test-x86.local:48443/', { waitUntil: 'domcontentloaded' })
  const password = page.locator('input[type=password]').filter({ visible: true }).first()
  await password.waitFor()
  await page.waitForTimeout(1400)
  await password.fill(readFileSync(process.env.SFS_TRIAL + '/fixture-password', 'utf8').trim())
  await page.getByRole('button', { name: 'Login', exact: true }).click()
  try {
    await page.locator('a[href="/sideload"]').first().click({ timeout: 150000 })
  } catch (error) {
    console.log((await page.locator('body').innerText()).slice(0, 1000))
    throw error
  }
  await page.locator('input[type=file]').setInputFiles(process.env.SFS_ARTIFACT)
  await page.getByText('SHA256:l/S/rBfANxd6fhrHl3loGnM/dveSCn0mShmmo34jM00', { exact: true }).waitFor()
  await page.getByRole('button', { name: 'Install', exact: true }).last().click()
  await page.getByRole('button', { name: 'Install anyway', exact: true }).click()
  await page.getByText('Stopped', { exact: true }).waitFor({ timeout: 180000 })
  console.log('The StartOS UI sideloaded the AMD64 package with the expected signing fingerprint')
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
} finally {
  await browser.close()
}
