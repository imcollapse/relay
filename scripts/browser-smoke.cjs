// Run against an isolated schema with the current Prisma schema applied.
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const { mkdirSync } = require('node:fs');
const { join } = require('node:path');
const { PrismaClient } = require('@prisma/client');
const { chromium } = require(process.env.RELAY_PLAYWRIGHT_MODULE || 'playwright-core');

const databaseUrl = process.env.RELAY_BROWSER_DATABASE_URL;
if (!databaseUrl || !new URL(databaseUrl).searchParams.get('schema')?.startsWith('relay_phase5_')) {
  throw new Error('Set RELAY_BROWSER_DATABASE_URL to a dedicated schema with a relay_phase5_ prefix');
}
const directory = process.env.RELAY_SCREENSHOT_DIR;
const db = new PrismaClient({ datasourceUrl: databaseUrl });
const origin = 'http://127.0.0.1:3135';
const owners = [];

async function sampleProject(slug, name) {
  const user = await db.user.create({ data: { name: 'Design preview account' } });
  owners.push(user.id);
  return db.project.create({
    data: { slug, userId: user.id, name, description: 'Developer API for catalog and inventory operations.' },
  });
}

async function fixture() {
  const suffix = randomBytes(4).toString('hex');
  const primary = await sampleProject('atlas-api-' + suffix, 'Atlas API');
  const foreign = await sampleProject('foreign-' + suffix, 'Private fixture project');
  await db.project.create({ data: { name: 'Event stream', slug: 'event-stream-' + suffix, userId: primary.userId } });
  const key = await db.apiKey.create({
    data: { name: 'Production integration', prefix: 'av_sk_f13aa28c', hash: randomUUID(), projectId: primary.id,
      rateLimit: 1200, scopes: '["widgets:read"]', lastUsedAt: new Date() },
  });
  await db.apiKey.create({
    data: { name: 'Preview sandbox', prefix: 'av_sk_57d301de', hash: randomUUID(), projectId: primary.id,
      rateLimit: 100, expiresAt: new Date(Date.now() + 10 * 86_400_000) },
  });
  await db.validationService.create({
    data: { projectId: primary.id, name: 'API backend', hash: randomUUID() },
  });
  await db.gatewayRoute.create({
    data: { projectId: primary.id, name: 'widgets', method: 'GET', upstreamUrl: 'https://api.example.com/widgets',
      requiredScopes: '["widgets:read"]', timeoutMs: 2500 },
  });
  await db.alertPolicy.create({ data: { projectId: primary.id, upstreamFailures: 3, timeouts: 2, rateLimited: 10 } });
  const hour = Math.floor(Date.now() / 3_600_000) * 3_600_000;
  await db.gatewayAlert.create({
    data: { projectId: primary.id, kind: 'rateLimited', windowStart: new Date(hour), observed: 14, threshold: 10 },
  });
  await db.gatewayRejection.create({
    data: { apiKeyId: key.id, method: 'GET', route: 'gateway/widgets', windowStart: new Date(hour), count: 14 },
  });
  const traffic = Array.from({ length: 24 }, (_, index) => {
    const samples = 5 + (index * 19 + Math.floor(index * index / 3)) % 23;
    return Array.from({ length: samples }, (_, position) => ({
      apiKeyId: key.id,
      gateway: true,
      endpoint: 'gateway/widgets',
      method: position % 4 === 0 ? 'POST' : 'GET',
      status: position === 0 && index % 4 === 0 ? 0 : position === 3 && index % 3 === 0 ? 502 : 200,
      latency: 32 + (index * 13 + position * 17) % 105,
      gatewayError: position === 3 && index % 3 === 0 ? 'UPSTREAM_HTTP_ERROR' : 'NONE',
      createdAt: new Date(hour - index * 3_600_000),
    }));
  }).flat();
  await db.usageLog.createMany({ data: [...traffic, {
    apiKeyId: key.id, gateway: true, gatewayError: 'NONE', endpoint: 'gateway/older-route',
    createdAt: new Date(Date.now() - 3 * 86_400_000),
  }] });
  const sessionToken = randomBytes(32).toString('hex');
  await db.session.create({
    data: { sessionToken, userId: primary.userId, expires: new Date(Date.now() + 600_000) },
  });
  return { primary, foreign, key, sessionToken };
}

async function main() {
  let browser;
  let server;
  try {
    const { primary, foreign, key, sessionToken } = await fixture();
    server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-H', '127.0.0.1', '-p', '3135'], {
      env: { ...process.env, NEXTAUTH_URL: origin, NEXTAUTH_SECRET: randomBytes(32).toString('hex'),
        DATABASE_URL: databaseUrl, NEXT_TELEMETRY_DISABLED: '1',
        RELAY_GATEWAY_ALLOWED_HOSTS: JSON.stringify({ [primary.slug]: ['api.example.com'] }) },
      stdio: ['ignore', 'inherit', 'inherit'],
    });
    let ready = false;
    for (let retry = 0; retry < 60; retry++) {
      try { ready = (await fetch(origin + '/api/ready')).ok; if (ready) break; } catch {}
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
    assert.ok(ready, 'Production app is ready');

    browser = await chromium.launch({ executablePath: process.env.RELAY_CHROMIUM || '/usr/bin/chromium', headless: true,
      args: ['--no-sandbox'] });
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'dark', reducedMotion: 'reduce' });
    const page = await desktop.newPage();
    const browserErrors = [];
    page.on('pageerror', (error) => browserErrors.push(error.message));
    const screenshot = async (target, name, fullPage = false) => {
      if (!directory) return;
      mkdirSync(directory, { recursive: true });
      await target.evaluate(() => document.fonts.ready);
      await target.screenshot({ path: join(directory, name + '.png'), fullPage, animations: 'disabled' });
    };
    const overflow = (target) => target.evaluate(() => document.documentElement.scrollWidth > innerWidth);
    const theme = async (target, mode) => {
      await target.getByLabel('Change theme', { exact: true }).click();
      await target.getByRole('button', { name: mode, exact: true }).click();
      assert.equal(await target.getAttribute('html', 'data-theme'), mode.toLowerCase(), 'Theme switch must update the document');
    };

    await page.goto(origin);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
    await screenshot(page, 'landing-dark', true);
    await theme(page, 'Light');
    await page.reload();
    assert.equal(await page.getAttribute('html', 'data-theme'), 'light', 'Theme must persist after reload');
    await screenshot(page, 'landing-light', true);

    await page.goto(origin + '/dashboard');
    assert.equal(new URL(page.url()).pathname, '/login');
    await desktop.addCookies([{ name: 'next-auth.session-token', value: sessionToken, url: origin, httpOnly: true }]);
    await page.goto(origin + '/projects/' + foreign.slug);
    await page.getByText('This page could not be found.', { exact: true }).waitFor();
    await page.goto(origin + '/dashboard');
    await page.getByRole('heading', { name: 'Gateway analytics' }).waitFor();
    await page.getByText('Project breakdown', { exact: true }).waitFor();
    await screenshot(page, 'dashboard-light', true);
    await theme(page, 'Dark');
    await screenshot(page, 'dashboard-dark', true);
    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'Search workspace' });
    await palette.waitFor();
    await palette.getByRole('textbox').fill('atlas');
    await palette.getByRole('textbox').press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.getByRole('heading', { name: 'Atlas API' }).waitFor();
    await screenshot(page, 'project-management');
    await page.getByRole('link', { name: 'Gateway', exact: true }).click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    const gateway = page.getByRole('dialog', { name: 'Edit gateway route' });
    await gateway.waitFor();
    await screenshot(page, 'gateway-configuration');
    await gateway.getByLabel('Upstream HTTPS URL').fill('https://invalid.example.org/widgets');
    await gateway.getByRole('button', { name: 'Save route' }).click();
    await gateway.getByRole('alert').waitFor();
    await page.keyboard.press('Escape');
    await gateway.waitFor({ state: 'hidden' });

    await page.getByRole('button', { name: 'Create API key', exact: true }).click();
    const create = page.getByRole('dialog', { name: 'Create API key' });
    await create.getByRole('button', { name: 'Generate key' }).click();
    assert.equal(await create.locator('input[name=name]').evaluate((input) => input.validity.valueMissing), true);
    await create.getByLabel('Key name').fill('Browser fixture key');
    await create.getByLabel('Scopes').fill('widgets:read');
    await create.getByRole('button', { name: 'Generate key' }).click();
    const secret = page.getByRole('dialog', { name: 'Customer API key' });
    await secret.waitFor();
    const raw = await secret.locator('[data-credential]').textContent();
    assert.ok(/^av_sk_[0-9a-f]{64}$/.test(raw));
    await secret.getByRole('button', { name: 'Done' }).click();
    assert.equal(await page.locator('[data-credential]').count(), 0);
    await page.reload();
    assert.equal((await page.content()).includes(raw), false);

    await page.goto(origin + '/projects/' + primary.slug + '/keys/' + key.id);
    await page.getByRole('heading', { name: 'Gateway analytics' }).waitFor();
    await screenshot(page, 'key-management');
    await page.getByLabel('Key actions').click();
    await page.getByRole('button', { name: 'Rotate key', exact: true }).click();
    const rotate = page.getByRole('dialog', { name: 'Rotate key' });
    await rotate.getByText(/stop working immediately/).waitFor();
    await rotate.getByRole('button', { name: 'Cancel' }).click();
    assert.equal(await page.locator('[data-credential]').count(), 0);
    await page.getByRole('link', { name: '7 days' }).click();
    await page.waitForURL((url) => url.searchParams.get('range') === '7d');
    await page.getByText(/gateway\/older-route/, { exact: false }).first().waitFor();
    await page.goto(origin + '/projects/' + primary.slug + '#analytics');
    await page.getByRole('heading', { name: 'Gateway Alerts' }).waitFor();
    await page.locator('#analytics').evaluate((element) => element.scrollIntoView());
    await screenshot(page, 'analytics');
    await page.locator('#monitoring').evaluate((element) => element.scrollIntoView());
    await screenshot(page, 'monitoring');

    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      deviceScaleFactor: 1, colorScheme: 'dark', reducedMotion: 'reduce' });
    const phone = await mobile.newPage();
    await phone.goto(origin);
    assert.equal(await overflow(phone), false);
    await screenshot(phone, 'mobile-landing', true);
    await phone.getByLabel('Open navigation').click();
    await phone.getByRole('navigation', { name: 'Mobile product navigation' }).getByRole('link', { name: 'Sign in' }).waitFor();
    await mobile.addCookies([{ name: 'next-auth.session-token', value: sessionToken, url: origin, httpOnly: true }]);
    await phone.goto(origin + '/dashboard');
    await phone.getByRole('heading', { name: 'Gateway analytics' }).waitFor();
    assert.equal(await overflow(phone), false);
    await screenshot(phone, 'mobile-dashboard', true);
    const menu = phone.getByRole('button', { name: 'Workspace menu' });
    await menu.click();
    await phone.getByRole('navigation', { name: 'Projects' }).getByRole('link', { name: 'Atlas API' }).click();
    await phone.getByRole('heading', { name: 'Atlas API' }).waitFor();
    assert.equal(await overflow(phone), false);
    const tablet = await browser.newPage({ viewport: { width: 768, height: 950 }, colorScheme: 'light' });
    await tablet.goto(origin);
    assert.equal(await overflow(tablet), false);
    assert.equal(await tablet.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'light');
    await tablet.setViewportSize({ width: 1024, height: 768 });
    assert.equal(await overflow(tablet), false);
    await tablet.close();
    assert.deepEqual(browserErrors, []);
    console.log('Browser checks passed: themes, navigation, keyboard search, tenant isolation, key form and disclosure, route validation, confirmation, and analytics.');
  } finally {
    await browser?.close();
    server?.kill();
    if (owners.length) await db.user.deleteMany({ where: { id: { in: owners } } });
    await db.$disconnect();
  }
}

main().catch((error) => { console.error(error.stack); process.exitCode = 1; });
