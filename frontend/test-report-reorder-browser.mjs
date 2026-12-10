import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const fixture = JSON.parse(readFileSync(join(tmpdir(), 'medicalproject-reorder-ui.json'), 'utf8'));
if (!/^codex_e2e_[a-f0-9]{24}$/.test(fixture.schema)) throw new Error('Expected isolated synthetic fixture');
const login = await fetch('http://127.0.0.1:51550/api/v1/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'isolated-admin', password: 'Only-for-isolated-test-312!' }) });
const auth = await login.json(); assert.ok(auth.success && auth.data.token, 'Isolated test login failed');
const browser = await chromium.launch({ headless: true, executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.addInitScript(({ token, caseId }) => { localStorage.setItem('labsmart_auth_token', token); localStorage.setItem('labsmart_active_case_id', caseId); }, { token: auth.data.token, caseId: fixture.caseId });
  await page.goto('http://127.0.0.1:5178/lab/enter-results');
  await page.getByRole('button', { name: 'Reorder', exact: true }).click({ timeout: 30000 });
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Move Gamma up within Differential' }).click();
  await dialog.getByRole('button', { name: 'Move Differential down', exact: true }).click();
  await dialog.getByRole('button', { name: 'Done', exact: true }).click();
  const saved = page.waitForResponse(response => response.url().includes(`/pathology/cases/${fixture.caseId}/draft`) && response.request().method() === 'POST');
  await page.getByRole('button', { name: 'Save only' }).click();
  const response = await saved; assert.equal(response.status(), 200, JSON.stringify(await response.json()));
  await page.reload();
  await page.getByRole('button', { name: 'Reorder', exact: true }).click({ timeout: 30000 });
  const text = await page.getByRole('dialog').innerText();
  assert.ok(text.indexOf('Alpha') < text.indexOf('Delta') && text.indexOf('Delta') < text.indexOf('Differential') && text.indexOf('Gamma') < text.indexOf('Beta'), text);
  console.log('Headless browser: reorder sections and children, save and reload passed');
} finally { await browser.close(); }
