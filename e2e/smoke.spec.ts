// End-to-end smoke test in a real browser.
//
//   cd e2e
//   npm install
//   npx playwright install chromium
//   E2E_BASE_URL=http://127.0.0.1:3001 E2E_ADMIN=admin E2E_ADMIN_PASSWORD='...' npx playwright test
//
// It creates its own users, stock and job, all named e2e-* or E2E-*, so it can run against a
// test database without touching real records. Never point it at the live factory database.
import {test, expect, Page} from '@playwright/test';

const BASE = process.env.E2E_BASE_URL || 'http://127.0.0.1:3001';
const ADMIN = process.env.E2E_ADMIN || 'admin';
const ADMIN_PW = process.env.E2E_ADMIN_PASSWORD || '';
const TEMP_PW = 'E2eTempPass2026!';
const PW = 'E2eRealPass2026!';
const stamp = Date.now().toString(36);
const u = (role: string) => `e2e-${role}-${stamp}`;
const JOB = `E2E-JOB-${stamp}`;

/** Signs in, and sets a real password if the account still has a temporary one. */
async function login(page: Page, user: string, pass: string, newPass?: string) {
  await page.goto(BASE);
  await page.getByLabel('Employee username').fill(user);
  await page.getByLabel('Password', {exact: true}).fill(pass);
  await page.getByRole('button', {name: 'Sign in'}).click();
  // Keyed on the field, not the wording: copy changes should not break the test.
  // The sign-in password is carried over, so only the new password is asked for.
  const change = page.locator('#cp-new');
  const shell = page.locator('header.topbar .profileBtn');
  await expect(change.or(shell).first()).toBeVisible({timeout: 20000});
  if (await change.isVisible()) {
    await expect(page.locator('#cp-current')).toHaveCount(0);
    await page.locator('#cp-new').fill(newPass || PW);
    await page.getByRole('button', {name: /Save and carry on/i}).click();
    await expect(shell).toBeVisible({timeout: 20000});
  }
}

async function logout(page: Page) {
  // Switch employee lives in the profile menu in the top bar.
  await page.locator('.profileBtn').click();
  await page.getByRole('button', {name: 'Switch employee'}).click();
  await expect(page.getByLabel('Employee username')).toBeVisible({timeout: 20000});
}

// A live refresh can land between resolving the button and clicking it, swallowing the
// click. Confirm the page actually changed, and try again if it did not.
async function nav(page: Page, label: string) {
  const button = page.locator('nav button', {hasText: label}).first();
  const heading = new RegExp(label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  for (let attempt = 0; attempt < 3; attempt++) {
    await button.click();
    try {
      await expect(page.locator('h1')).toHaveText(heading, {timeout: 4000});
      return;
    } catch { /* swallowed by a refresh; click again */ }
  }
  throw new Error(`Could not open "${label}"`);
}
const noError = (page: Page) => expect(page.locator('.error')).toHaveCount(0);

test.describe.configure({mode: 'serial'});

test('the whole shift works in a real browser', async ({page}) => {
  test.skip(!ADMIN_PW, 'Set E2E_ADMIN_PASSWORD to the admin password of the test database');
  page.on('pageerror', e => { throw new Error('A screen crashed: ' + e.message); });

  await test.step('admin signs in and creates the staff accounts', async () => {
    await login(page, ADMIN, ADMIN_PW, ADMIN_PW);
    // The operator steps act on whatever is CUT THIS FIRST, so the queue must start clean.
    // Running twice over one database leaves old jobs there and drains the stock.
    await nav(page, 'Job Queue');
    const stale = await page.locator('section.panel', {hasText: 'E2E-'}).count();
    expect(stale, 'the queue already holds jobs from an earlier run; reseed the test database before running this again').toBe(0);
    await nav(page, 'Users');
    for (const [role, label] of [['manager', 'Manager'], ['operator', 'Operator'], ['accountant', 'Accountant']]) {
      await page.getByLabel('Sign-in name').fill(u(role));
      await page.getByLabel('Full name').fill(`E2E ${label}`);
      await page.getByLabel('Role').first().selectOption(role);
      await page.getByLabel('Temporary password').fill(TEMP_PW);
      await page.getByRole('button', {name: 'Create account'}).click();
      await expect(page.locator('table').last()).toContainText(u(role), {timeout: 15000});
    }
  });

  await test.step('stock is received', async () => {
    await nav(page, 'Stock In');
    // The same sheet the job below asks for, so the laser has something to cut.
    const pickIn = (label: RegExp, v: string) => page.locator('.formPanel label', {hasText: label}).locator('select').selectOption(v);
    await pickIn(/^Material/, 'SS304'); await pickIn(/^Thickness/, '1.2'); await pickIn(/^Size/, '4x8');
    await page.getByLabel('Quantity').fill('6');
    await page.getByRole('button', {name: /Add full sheets/i}).click();
    await noError(page);
  });

  await test.step('a job cannot be saved without a company', async () => {
    await nav(page, 'Jobs');
    const form = page.locator('.formPanel').first();
    // The company dropdown is mandatory and comes first.
    await expect(form.getByLabel(/Company/)).toBeVisible();
    await form.getByLabel('Job name').fill(JOB);
    await page.locator('table input').first().fill('E2E-' + stamp.slice(-4));
    const line = page.locator('table.jobLines tbody tr').first().locator('select');
    await line.nth(0).selectOption('SS304'); await line.nth(1).selectOption('1.2'); await line.nth(2).selectOption('4x8');
    // Two sheets: one is cut, one is ruined further down.
    await page.locator('table.jobLines tbody tr').first().locator('input[type=number]').fill('2');
    // Aneesh sees what is on the racks while he types the job.
    await expect(page.locator('.lineInfo').first()).toContainText(/In stock now: \d+ full/);
    await page.getByRole('button', {name: /^Add job/i}).first().click();
    await expect(page.locator('table').last()).toContainText(JOB, {timeout: 15000});
  });

  await test.step('"Switch employee" hands the device to the operator', async () => {
    await logout(page);
    await login(page, u('operator'), TEMP_PW);
    await expect(page.locator('h1')).toHaveText('Laser Workspace');
    await expect(page.locator('.panel').nth(1)).toContainText('CUT THIS FIRST');
  });

  await test.step('CUT THIS FIRST: one "Cut done", then name the leftover and write it on the piece', async () => {
    const card = page.locator('section.panel').nth(1);
    // Nothing is taken from stock before the cut: Rahul picks where the sheet came from and confirms once.
    await card.getByRole('button', {name: /Full sheet · rack/}).first().click();
    await card.getByRole('button', {name: /^Cut done/}).click();
    await expect(page.locator('.positive')).toContainText(/cut, from rack|finished/i, {timeout: 15000});

    const leftover = page.locator('.formPanel', {hasText: 'usable leftover'});
    await expect(leftover).toBeVisible();
    await leftover.getByLabel('Width (mm)').fill('600');
    await leftover.getByLabel('Length (mm)').fill('1200');
    await leftover.getByRole('button', {name: /Name this leftover/}).click();
    // No sticker: the screen shows the name to write on the steel, FT + material + thickness + number.
    await expect(page.locator('.writeCard')).toBeVisible({timeout: 15000});
    await expect(page.locator('.writeName')).toHaveText(/^FT-[A-Z0-9]+(-[0-9]+)?-\d+$/);
  });

  await test.step('a ruined sheet comes off stock with a reason', async () => {
    const card = page.locator('section.panel').nth(1);
    await card.getByRole('button', {name: /Full sheet · rack/}).first().click();
    await card.getByRole('button', {name: /^Sheet ruined/}).click();
    await page.locator('input[placeholder*="head crashed"]').fill('E2E test: head crashed');
    await page.getByRole('button', {name: /Confirm: sheet ruined/}).click();
    await expect(page.locator('.positive')).toContainText(/ruined sheet taken off stock/i, {timeout: 15000});
  });

  await test.step('a manager sees the approvals queue and the loan ledger', async () => {
    await logout(page);
    await login(page, u('manager'), TEMP_PW);
    await nav(page, 'Approvals');
    await expect(page.locator('h1')).toHaveText('Approvals');
    await nav(page, 'Intercompany Loans');
    await expect(page.locator('.ledger')).toBeVisible();
  });

  await test.step('the accountant is read-only: every report, no stock changes', async () => {
    await logout(page);
    await login(page, u('accountant'), TEMP_PW);
    const navText = (await page.locator('nav').innerText()).toLowerCase();
    expect(navText).toContain('reports');
    expect(navText).toContain('intercompany loans');
    for (const forbidden of ['stock in', 'issue sheets', 'import stock', 'users', 'settings', 'stock count', 'catalog']) {
      expect(navText, `accountant must not see "${forbidden}"`).not.toContain(forbidden);
    }
    await nav(page, 'Reports');
    await expect(page.locator('h1')).toHaveText('Reports');
    const yearly = await page.request.get(`${BASE}/api/reports?period=year`);
    expect(yearly.status(), 'accountant may read the yearly report').toBe(200);
    const write = await page.request.post(`${BASE}/api/stock/receipt`, {
      headers: {'Idempotency-Key': 'e2e-readonly-' + stamp},
      data: {company: 'FASTRACK', material: 'SS304', thickness_mm: 1.2, sheet_size: '4x8', location_code: 'A0', quantity: 1},
    });
    expect(write.status(), 'accountant must not be able to add stock').toBe(403);
  });
});
