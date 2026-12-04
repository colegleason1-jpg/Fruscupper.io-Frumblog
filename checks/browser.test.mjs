import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium } from 'playwright';
import { Pool } from 'pg';

async function availablePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

async function startOrigin(mode, dataDir, origin, environment) {
  const args = mode === 'production' ? ['build/server.mjs'] : ['--import', 'tsx', 'server.ts'];
  const processHandle = spawn(process.execPath, args, {
    env: { PATH: process.env.PATH, ...environment, NODE_ENV: mode, DATA_DIR: dataDir, APP_URL: origin,
      PORT: new URL(origin).port, BIND_HOST: '127.0.0.1', DISABLE_HMR: 'true', DOTENV_CONFIG_PATH: join(dataDir, 'no-env') },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let log = '';
  processHandle.stdout.on('data', (chunk) => { log += chunk; });
  processHandle.stderr.on('data', (chunk) => { log += chunk; });
  const exited = once(processHandle, 'exit');
  async function stop() {
    if (processHandle.exitCode === null && processHandle.signalCode === null) processHandle.kill();
    await exited;
  }
  try {
    const deadline = Date.now() + 30_000;
    while (Date.now() < deadline && processHandle.exitCode === null) {
      const health = await fetch(origin + '/api/health').catch(() => null);
      if (health?.ok) return stop;
      await pause(80);
    }
    throw new Error('Origin did not start: ' + log);
  } catch (error) {
    await stop();
    throw error;
  }
}

test('BROWSER: dispatch links, sixty poses, wallet settlement and a cold restore', { timeout: 150_000 }, async (t) => {
  const temporary = await mkdtemp(join(tmpdir(), 'frum-acceptance-'));
  const original = join(temporary, 'source');
  const restored = join(temporary, 'restore');
  const origin = 'http://127.0.0.1:' + await availablePort();
  const fixture = { ADMIN_USERNAME: 'acceptance_admin', ADMIN_PASSCODE: randomBytes(18).toString('hex'),
    SESSION_SECRET: randomBytes(32).toString('hex'), WATCHDOG_SECRET: randomBytes(16).toString('hex') };
  const member = { username: 'acceptance_reader', passcode: randomBytes(16).toString('hex') };
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  let stop;
  let testPool;
  const schema = 'frum_test_' + randomBytes(8).toString('hex');
  try {
    const testUrl = process.env.FRUM_TEST_DATABASE_URL;
    if (testUrl) {
      testPool = new Pool({ connectionString: testUrl });
      await testPool.query('CREATE SCHEMA ' + schema);
      const uri = new URL(testUrl);
      uri.searchParams.set('options', '-c search_path=' + schema);
      fixture.DATABASE_URL = uri.toString();
      fixture.FRUM_DOGFOOD_SANDBOX = 'true';
    }
    stop = await startOrigin(testPool ? 'production' : 'development', original, origin, fixture);
    const context = await browser.newContext({ viewport: { width: 393, height: 852 }, reducedMotion: 'reduce', isMobile: true, hasTouch: true });
    await context.route('**/*', (route) => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.setDefaultTimeout(8000);
    async function get(path, options) {
      const res = await fetch(origin + path, options);
      assert.ok(res.ok, path + ' returned ' + res.status);
      return res.json();
    }
    function post(path, body, token) {
      return get(path, { method: 'POST', headers: { 'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body) });
    }
    const watchdog = () => get('/api/watchdog', { headers: { 'x-watchdog-secret': fixture.WATCHDOG_SECRET } });
    async function fitsScreen() {
      const widths = await page.evaluate(() => ({
        available: document.documentElement.clientWidth, used: document.documentElement.scrollWidth,
        overflowing: [...document.querySelectorAll('main *')].filter((el) => el.getBoundingClientRect().right > innerWidth && !el.closest('.overflow-x-auto')).slice(0, 8).map((el) => el.tagName + '.' + el.className),
      }));
      assert.ok(widths.used <= widths.available, 'Horizontal page overflow at ' + page.url() + ': ' + JSON.stringify(widths));
    }
    async function signIn(register) {
      await page.goto(origin + '/#chain');
      await page.getByRole('button', { name: 'Sign In / Open Public Wallet' }).click();
      if (register) await page.getByRole('button', { name: 'Create New Public Account' }).click();
      assert.equal(await page.getByLabel('Passcode').getAttribute('placeholder'), register ? 'Minimum 8 characters' : 'Enter your passcode');
      await page.locator('#auth-username').fill(member.username);
      await page.locator('#auth-passcode').fill(member.passcode);
      await page.locator('form button[type=submit]').click();
      await page.getByTestId('wallet-balance-readout').waitFor();
    }
    async function balance(amount) {
      await page.waitForFunction((target) => document.querySelector('[data-testid=wallet-balance-readout]')?.textContent.trim() === target, amount + ' FRUM');
    }
    async function audit() {
      await page.getByRole('button', { name: 'Verify Full Chain in Browser' }).click();
      await page.getByTestId('chain-audit-report').getByText(/VERIFIED: All 4 blocks/).waitFor();
      assert.equal((await get('/api/chain/verify')).supplyConserved, true);
    }

    const feed = await get('/feed.json');
    assert.equal(feed.items.length, 5);
    const rss = await (await fetch(origin + '/rss.xml')).text();
    const textFeed = await (await fetch(origin + '/llms.txt')).text();
    for (const item of feed.items) {
      assert.equal(new URL(item.url).origin, origin);
      assert.ok(rss.includes('<link>' + item.url + '</link>') && textFeed.includes('](' + item.url + ')'));
      await page.goto(item.url);
      await page.getByRole('heading', { level: 1, name: item.title, exact: true }).waitFor();
      await fitsScreen();
    }
    await page.goto(origin + '/#dispatches');
    await page.getByRole('link', { name: feed.items[0].title, exact: true }).first().click();
    await page.goBack();
    await page.getByTestId('post-list').waitFor();
    await page.goForward();
    await page.getByRole('heading', { level: 1, name: feed.items[0].title, exact: true }).waitFor();

    await page.goto(origin + '/#sprites');
    const turntable = page.getByRole('region', { name: '360-Degree Turntable' });
    assert.equal(await page.getByTestId('sprite-grid').locator('article').count(), 15);
    for (const name of ['Distillation Core', 'Edge Router Prism', 'Theta-0 Gyro Ring', 'ATProto Beacon', 'Telegram Gate Prism']) {
      await turntable.getByRole('button', { name, exact: true }).click();
      const poses = new Set();
      for (let degrees = 0; degrees < 360; degrees += 30) {
        const control = turntable.getByRole('button', { name: degrees + '°', exact: true });
        await control.click();
        assert.equal(await control.getAttribute('aria-pressed'), 'true');
        const pixels = await turntable.locator('.sprite-stage > svg').screenshot({ animations: 'disabled' });
        poses.add(createHash('sha256').update(pixels).digest('hex'));
      }
      assert.equal(poses.size, 12, name);
    }
    await fitsScreen();
    t.diagnostic('5 feed links and 60 selectable distinct rendered poses passed at 393 × 852 on Chromium ' + browser.version());

    await page.goto(origin + '/#assistant');
    await page.getByRole('tab', { name: /Solvers/i }).click();
    await page.getByLabel('MILP Capital Budget').selectOption('76000');
    await page.getByRole('tab', { name: /QMC/i }).click();
    await page.getByRole('row').filter({ hasText: 'Exact MILP Optimal Bundle Policy' }).getByText(/316,549/).waitFor();
    const before = await watchdog();
    assert.equal(before.postCount, 5);
    assert.equal(before.dataWritable, true);
    assert.equal((await fetch(origin + '/api/watchdog')).status, 401);
    await page.getByRole('button', { name: 'Author / Admin Sign In' }).click();
    await page.getByRole('heading', { name: 'Sign in as Admin' }).waitFor();
    assert.equal(await page.getByLabel('Passcode').getAttribute('placeholder'), 'Enter your passcode');
    await page.getByLabel('Username').fill(fixture.ADMIN_USERNAME);
    await page.getByLabel('Passcode').fill(fixture.ADMIN_PASSCODE.slice(0, 8));
    await page.getByRole('button', { name: 'Sign In as Admin' }).click();
    await page.getByRole('alert').filter({ hasText: 'Invalid credentials.' }).waitFor();
    await page.getByLabel('Passcode').fill(fixture.ADMIN_PASSCODE);
    const signedIn = page.waitForResponse(response => response.url() === origin + '/api/auth/login');
    await page.getByRole('button', { name: 'Sign In as Admin' }).click();
    const admin = await (await signedIn).json();
    assert.equal(admin.role, 'admin');
    await page.getByRole('tablist', { name: 'Admin Studio Modules' }).waitFor();
    await page.getByRole('button', { name: /Sign Out \(/ }).click();
    const draft = { title: 'Recovery fixture', summary: 'Recovery rehearsal record', category: 'Distillation', body: 'A dispatch written during the recovery rehearsal.' };
    const { post: article } = await post('/api/posts', draft, admin.token);
    const duplicate = (await post('/api/posts', draft, admin.token)).post;
    assert.notEqual(duplicate.slug, article.slug);
    const published = await watchdog();
    assert.equal(published.postCount, 7);
    assert.notEqual(published.merkleRoot, before.merkleRoot);

    await signIn(true);
    await page.getByRole('button', { name: /\$20\.00/ }).click();
    await page.getByRole('button', { name: /Confirm & Mint/ }).click();
    await balance(500);
    await page.getByRole('button', { name: 'Redeem 25 FRUM', exact: true }).click();
    await balance(475);
    const spendRequest = page.waitForRequest((request) => request.url() === origin + '/api/chain/spend' && request.method() === 'POST');
    await page.getByRole('button', { name: 'Redeem 10 FRUM', exact: true }).click();
    const envelope = (await spendRequest).postDataJSON();
    assert.ok(envelope.requestId);
    await balance(465);
    const token = (await post('/api/auth/public/login', member)).token;
    const replays = await Promise.all([post('/api/chain/spend', envelope, token), post('/api/chain/spend', envelope, token)]);
    assert.equal(replays[0].block.blockHash, replays[1].block.blockHash);
    const saved = await get('/api/chain/overview');
    assert.equal(saved.blockCount, 4);
    assert.equal(saved.totalSupplyFrum + saved.totalBurnedFrum, 100_000 + 500);
    assert.equal(saved.totalBurnedFrum, 2);
    const receipt = replays[0].block.transactions[0];
    assert.deepEqual([receipt.tailReport.iterations, receipt.tailReport.seed, receipt.tailReport.p50RiskPts, receipt.tailReport.p90RiskPts], [10_000, 12345, 15.32, 24.58]);
    await audit();

    await page.goto('about:blank');
    await stop();
    stop = undefined;
    if (!testPool) await cp(original, restored, { recursive: true });
    stop = await startOrigin('production', restored, origin, fixture);
    await page.goto(origin + '/#dispatch/' + article.slug);
    await page.getByText(draft.body, { exact: true }).waitFor();
    await signIn(false);
    await balance(465);
    await audit();
    const details = page.getByTestId('tail-report');
    await details.locator('summary').click();
    const href = await details.getByRole('link', { name: 'Download report and receipt reference' }).getAttribute('href');
    const download = JSON.parse(decodeURIComponent(href.slice(href.indexOf(',') + 1)));
    assert.deepEqual(download.report, receipt.tailReport);
    assert.equal(download.transactionHash, receipt.txHash);
    await fitsScreen();
    const after = await get('/api/chain/overview');
    assert.equal(after.headHash, saved.headHash);
    assert.equal(after.validatorFingerprint, saved.validatorFingerprint);
    assert.equal(after.paymentMode, testPool ? 'preview-sandbox' : 'unavailable');
    assert.equal((await get('/api/health')).storage, testPool ? 'postgres' : 'disk');
    assert.equal((await watchdog()).merkleRoot, published.merkleRoot);
    assert.deepEqual(pageErrors, []);
    t.diagnostic('Cold restore recovered the article, corpus root, 465 FRUM, four verified blocks, validator and downloadable tail report.');
  } finally {
    if (stop) await stop();
    await browser.close();
    if (testPool) {
      try { await testPool.query('DROP SCHEMA ' + schema + ' CASCADE'); } finally { await testPool.end(); }
    }
    await rm(temporary, { recursive: true, force: true });
  }
});
