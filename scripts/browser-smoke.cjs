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
    const desktop = await browser.newContext({ viewport: { width: 1440, height: 1000 }, colorScheme: 'dark', reducedMotion: 'no-preference', permissions: ['clipboard-read', 'clipboard-write'] });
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

    async function loadLab(target) {
      await target.locator('#product').scrollIntoViewIfNeeded();
      await target.getByRole('button', { name: 'Send request', exact: true }).waitFor();
    }

    async function audit(target, label) {
      if (!process.env.RELAY_AXE_PATH) return;
      await target.addScriptTag({ path: process.env.RELAY_AXE_PATH });
      const violations = await target.evaluate(async () => {
        const result = await window.axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa'] } });
        return result.violations.map(({ id, nodes }) => ({ id, selectors: nodes.map(({ target }) => target.join(' ')) }));
      });
      assert.deepEqual(violations, [], label + ' accessibility audit');
    }

    async function exerciseDemo(target, capture = false) {
      const consoleDemo = target.getByRole('region', { name: 'Interactive Relay console demo' });
      const total = consoleDemo.locator('[data-demo-total]');
      const before = await total.textContent();
      await target.getByLabel('Demo project').selectOption('1');
      assert.notEqual(await total.textContent(), before);
      const projectTotal = await total.textContent();
      await consoleDemo.getByRole('button', { name: '7d', exact: true }).click();
      assert.notEqual(await total.textContent(), projectTotal);
      await consoleDemo.getByRole('button', { name: 'Latency', exact: true }).click();
      const point = consoleDemo.getByRole('group', { name: 'Sample average latency' }).getByRole('button').nth(5);
      await point.hover();
      await consoleDemo.getByRole('tooltip').waitFor();
      await point.click();
      await point.press('ArrowRight');
      assert.match(await consoleDemo.getByRole('tooltip').textContent(), /ms/);
      if (capture && directory) {
        await consoleDemo.locator('.demo-point').nth(6).focus();
        await consoleDemo.getByRole('tooltip').waitFor();
        await consoleDemo.screenshot({ path: join(directory, 'hero-interactive.png'), animations: 'disabled' });
      }

      const traffic = consoleDemo.getByRole('tab', { name: 'Traffic' });
      await traffic.focus();
      await traffic.press('ArrowRight');
      await consoleDemo.getByText('Event collector', { exact: true }).waitFor();
      await consoleDemo.getByRole('tab', { name: 'Requests' }).click();
      await consoleDemo.getByRole('button', { name: 'Simulate live' }).click();
      await consoleDemo.locator('[data-latest]').waitFor();
      await consoleDemo.getByRole('button', { name: 'Pause', exact: true }).click();

      await loadLab(target);
      await target.getByRole('button', { name: 'Try invalid key' }).click();
      await target.getByText('ACCESS_DENIED', { exact: true }).waitFor();
      assert.equal(await target.locator('[data-demo-quota]').textContent(), '0 / 3 used');
      for (let count = 0; count < 3; count++) await target.getByRole('button', { name: 'Send request', exact: true }).click();
      assert.equal(await target.locator('[data-demo-quota]').textContent(), '3 / 3 used');
      await target.getByText('OK · upstream reached', { exact: true }).waitFor();
      await target.getByRole('button', { name: 'Send request', exact: true }).click();
      await target.getByText('RATE_LIMITED · Retry-After', { exact: true }).waitFor();

      await target.getByLabel('Sample scope').selectOption('events:ingest');
      await target.getByRole('button', { name: 'Generate sample key' }).click();
      const sample = target.locator('.key-lab-value code');
      const previous = await sample.textContent();
      assert.match(previous, /^demo_[0-9a-f]{16}$/);
      await target.getByRole('button', { name: 'Copy sample key' }).click();
      assert.equal(await target.evaluate(() => navigator.clipboard.readText()), previous);
      await target.getByRole('button', { name: 'Rotate sample key' }).click();
      assert.notEqual(await sample.textContent(), previous);
      assert.equal(await target.getByLabel('Sample scope').inputValue(), 'events:ingest');

      await target.getByRole('button', { name: 'Simulate timeout' }).click();
      await target.getByRole('button', { name: 'Simulate timeout' }).click();
      await target.getByText('Timeout threshold reached', { exact: true }).waitFor();
      if (capture) {
        await target.locator('#product').evaluate((element) => element.scrollIntoView());
        await screenshot(target, 'feature-demonstrations');
      }
    }

    const publicRequests = [];
    const noteRequest = (request) => { if (new URL(request.url()).pathname.startsWith('/api/')) publicRequests.push(request.method()); };
    page.on('request', noteRequest);
    await page.goto(origin);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.console-plane')).transform !== 'none');
    await loadLab(page);
    await page.evaluate(() => scrollTo(0, 0));
    await screenshot(page, 'landing-dark', true);
    await exerciseDemo(page, true);
    await audit(page, 'Dark landing');
    assert.deepEqual(publicRequests, []);

    await theme(page, 'Light');
    await page.reload();
    assert.equal(await page.getAttribute('html', 'data-theme'), 'light', 'Theme must persist after reload');
    await loadLab(page);
    await page.evaluate(() => scrollTo(0, 0));
    await audit(page, 'Light landing');
    await screenshot(page, 'landing-light', true);
    page.off('request', noteRequest);

    if (process.env.RELAY_VIDEO_DIR) {
      const videoContext = await browser.newContext({
        viewport: { width: 1280, height: 900 }, colorScheme: 'dark',
        permissions: ['clipboard-read', 'clipboard-write'],
        recordVideo: { dir: process.env.RELAY_VIDEO_DIR, size: { width: 1072, height: 754 } },
      });
      const recording = await videoContext.newPage();
      const video = recording.video();
      await recording.goto(origin);
      await exerciseDemo(recording);
      await videoContext.close();
      await video.saveAs(join(process.env.RELAY_VIDEO_DIR, 'relay-interactions.webm'));
    }

    await page.goto(origin + '/dashboard');
    assert.equal(new URL(page.url()).pathname, '/login');
    await desktop.addCookies([{ name: 'next-auth.session-token', value: sessionToken, url: origin, httpOnly: true }]);
    await page.goto(origin + '/projects/' + foreign.slug);
    await page.getByText('This page could not be found.', { exact: true }).waitFor();
    await page.goto(origin + '/dashboard');
    await page.getByRole('heading', { name: 'Gateway analytics' }).waitFor();
    await page.getByText('Project breakdown', { exact: true }).waitFor();
    await audit(page, 'Authenticated dashboard');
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
    await loadLab(phone);
    await phone.evaluate(() => scrollTo(0, 0));
    assert.equal(await phone.locator('.console-plane').evaluate((element) => getComputedStyle(element).transform), 'none');
    await screenshot(phone, 'mobile-landing', true);
    await phone.getByRole('button', { name: '30d', exact: true }).tap();
    const mobilePoint = phone.getByRole('group', { name: 'Sample request volume' }).getByRole('button').nth(3);
    await mobilePoint.tap();
    await phone.getByRole('tooltip').waitFor();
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
    const responsive = await desktop.newPage();
    await responsive.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [320, 360, 390, 430, 768, 1024, 1440, 1920]) {
      await responsive.setViewportSize({ width, height: 900 });
      await responsive.goto(origin);
      await loadLab(responsive);
      assert.equal(await overflow(responsive), false, `Landing overflow at ${width}px`);
      assert.equal(await responsive.locator('.console-plane').evaluate((element) => getComputedStyle(element).transform), 'none');
      if (width === 768) {
        await responsive.evaluate(() => scrollTo(0, 0));
        await screenshot(responsive, 'tablet-landing', true);
      }
      await responsive.goto(origin + '/dashboard');
      await responsive.getByRole('heading', { name: 'Gateway analytics' }).waitFor();
      assert.equal(await overflow(responsive), false, `Dashboard overflow at ${width}px`);
      if (width === 768) await screenshot(responsive, 'tablet-dashboard', true);
    }
    await responsive.close();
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
