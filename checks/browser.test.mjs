import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { cp, mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium } from 'playwright';
import { Pool } from 'pg';
import { SEED_POSTS } from '../src/data/seedPosts.ts';

async function availablePort() {
  const socket = createServer().listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const { port } = socket.address();
  await new Promise((resolve) => socket.close(resolve));
  return port;
}

async function startOrigin(mode, dataDir, origin, environment) {
  const args = mode === 'production' ? ['build/server.mjs'] : ['--import', 'tsx', 'server.ts'];
  args.push('--dispatch-edition', 'editions');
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
  const fixture = { ADMIN_USERNAME: 'acceptance_admin', ADMIN_PASSCODE: randomBytes(18).toString('hex'), RENDER_GIT_COMMIT: 'abcd1234'.repeat(5),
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
    const cold = await context.newPage();
    let notifyRequest;
    const waitingRequest = new Promise(resolve => { notifyRequest = resolve; });
    await cold.route('**/api/posts', route => notifyRequest(route));
    await cold.goto(origin + '/#assistant', { waitUntil: 'domcontentloaded' });
    const request = await waitingRequest;
    const coldInput = cold.getByLabel('Ask Theta-0 Engine');
    const coldRun = cold.getByRole('button', { name: 'Run Query' });
    await coldInput.fill('2 + 3');
    await coldRun.click();
    await cold.getByText('Computed on CPU: 5', { exact: true }).waitFor();
    await coldInput.fill('What’s Frumscupper?');
    assert.equal(await coldRun.isDisabled(), true, 'An arriving reader can type while the article catalog loads.');
    await coldInput.press('Enter');
    assert.equal(await cold.getByText('> What’s Frumscupper?', { exact: true }).count(), 0);
    await request.fulfill({ status: 503, body: '{}' });
    const retry = cold.getByRole('button', { name: 'Retry dispatches' });
    await retry.waitFor();
    assert.equal(await coldRun.isEnabled(), true, 'Local tools are available after a catalog failure.');
    await cold.unroute('**/api/posts');
    await retry.click();
    await coldRun.click();
    await cold.getByText(/Frumscupper is a workbench for managing AI across scale/).waitFor();
    assert.ok(await cold.getByLabel('Supporting dispatches').getByRole('button').count() > 0);
    await cold.close();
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
    const editions = (await readdir('editions')).filter(file => file.endsWith('.md')).map(file => file.slice(0, -3));
    const expectedSlugs = [...SEED_POSTS.map(post => post.slug), ...editions].sort();
    assert.ok(editions.includes('the-education-of-a-swarm'));
    assert.deepEqual(feed.items.map(item => item.url.split('/').at(-1)).sort(), expectedSlugs);
    const initialCount = expectedSlugs.length;
    const paperSlug = 'gauging-theta-zero';
    assert.ok(feed.items.some(item => item.url.endsWith('/' + paperSlug)));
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
    t.diagnostic(feed.items.length + ' feed links and 60 selectable distinct rendered poses passed at 393 × 852 on Chromium ' + browser.version());

    await page.goto(origin + '/#assistant');
    const dialogue = page.getByRole('region', { name: 'Theta-0 Responses' });
    const latest = dialogue.locator(':scope > div').first();
    const yaw = page.getByRole('slider', { name: /Yaw/ });
    async function askTheta(question) {
      await page.getByLabel('Ask Theta-0 Engine').fill(question);
      await page.getByRole('button', { name: 'Run Query' }).click();
      await latest.getByText('> ' + question, { exact: true }).waitFor();
    }
    const startYaw = Number(await yaw.inputValue());
    await askTheta('Hello');
    await latest.getByText(new RegExp('Hello! I’m Theta-0.*online with ' + initialCount + ' published dispatches')).waitFor();
    assert.equal(Number(await yaw.inputValue()), (startYaw + 60) % 360);
    await askTheta('Tell me more');
    await latest.getByText(/plan.*compare.*draft/).waitFor();
    assert.doesNotMatch(await latest.locator('p').first().innerText(), /PostgreSQL|server revision/i);
    await askTheta('What is the current orientation?');
    await latest.getByText(new RegExp('yaw ' + ((startYaw + 120) % 360) + '°, pitch 20°')).waitFor();
    await askTheta('I need more applicants for my event marketing team');
    await askTheta('Tell me more');
    await latest.getByText(/event marketing job post.*applications/).waitFor();
    await askTheta('$24 per hour');
    await latest.getByText(/Which shift are you hiring for/i).waitFor();
    await askTheta('Weekends');
    await latest.getByText(/shift is weekends and pays \$24 per hour/i).waitFor();
    await askTheta('Compare buying a bike versus repairing my scooter');
    await askTheta('Tell me more');
    await latest.getByText(/buying a bike.*repairing my scooter.*constraint/).waitFor();
    await askTheta('What is the site status?');
    await latest.getByText(/Server revision abcd123.*Storage is/).waitFor();
    // A late or failed status read must not replace the answer to a newer question.
    let heldRequest;
    const pending = new Promise(resolve => { heldRequest = resolve; });
    await page.route('**/api/status', route => heldRequest(route));
    await askTheta('Is the site online?');
    const statusRequest = await pending;
    await askTheta('What is 2 + 3?');
    await latest.getByText('Computed on CPU: 5').waitFor();
    await statusRequest.fulfill({ status: 503, body: '{}' });
    const earlierStatus = dialogue.locator(':scope > div').filter({ has: page.getByText('> Is the site online?', { exact: true }) });
    await earlierStatus.getByText(/couldn’t verify Frumscupper.io/).waitFor();
    assert.equal(await latest.getByText('Computed on CPU: 5').count(), 1);
    await page.unroute('**/api/status');
    await askTheta('How can frumscupper help a software buisness');
    await latest.getByText(/For a software team.*support queue/).waitFor();
    await latest.getByText('Not what you meant?').click();
    assert.equal(await latest.locator('li button').count(), 3);
    await latest.getByRole('button', { name: 'Allocate an engineering budget' }).click();
    await latest.getByText(/Model which reliability work to fund/).waitFor();
    await askTheta('Give me an example');
    await latest.getByText(/queue fix and a fallback/).waitFor();
    await askTheta('Summarize theta-0');
    await askTheta('Continue');
    const excerpt = await latest.locator('p').first().innerText();
    await latest.getByLabel('Supporting dispatches').getByRole('button').first().click();
    assert.ok((await page.locator('article').innerText()).includes(excerpt));
    await page.goto(origin + '/#assistant');
    await askTheta('What’s 15% of 1?');
    await latest.getByText('Computed on CPU: 0.15').waitFor();
    await askTheta('Cut the budget by that percentage and compare P90');
    await latest.getByText(/240,000 to 204,000.*at P50.*at P90/).waitFor();
    await askTheta('Compare 128 funding levels for 75% of the full response');
    await latest.getByText(/reaching your target of 75%/).waitFor();
    await latest.getByText('How Theta answered').click();
    await latest.getByText(/unique local model evaluations/).waitFor();
    await fitsScreen();
    t.diagnostic('Mobile chat, three alternatives, follow-up source, common-shock budget replay, 128-level adaptive PINN sweep and sprite yaw passed.');
    const samples = ['near','near','far','far','far'].map((label,i)=>({id:'r'+i,values:[i,label]}));
    await askTheta('Complete row '+JSON.stringify({columns:['x','state'],row:[0,null],history:samples}));
    await latest.getByText('state = far',{exact:true}).waitFor();
    await askTheta('Observe row {"id":"new","values":[0,"near"]}');
    await latest.getByText(/predicted far, observed near, Brier loss/).first().waitFor();
    await askTheta('Complete row [0,null]');
    await latest.getByText('state = near',{exact:true}).waitFor();
    const card = ['Reference card: gate = closed.','Select the one option whose condition is satisfied.',
      'wait — Select this option if the gate is closed.','go — Select this option if the gate is open.',
      'Answer with the selected option key.'].join('\n');
    const prompt = page.getByLabel('Ask Theta-0 Engine');
    await prompt.fill(card);
    await prompt.press('Enter');
    await latest.getByText('wait',{exact:true}).waitFor();
    await fitsScreen();
    await page.getByRole('tab', { name: /Solvers/i }).click();
    await page.getByLabel('MILP Capital Budget').selectOption('76000');
    await page.getByRole('tab', { name: /QMC/i }).click();
    await page.getByRole('row').filter({ hasText: 'Exact MILP Optimal Bundle Policy' }).getByText(/316,549/).waitFor();
    const before = await watchdog();
    assert.equal(before.postCount, initialCount);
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
    const openHash = async hash => { await page.evaluate(value => { location.hash = value; }, hash); };
    const openArticle = async slug => {
      await openHash('dispatch/' + slug);
      await page.getByRole('button', { name: 'Edit', exact: true }).waitFor();
    };
    const postsBefore = (await get('/api/posts')).posts;
    const paper = postsBefore.find(p => p.slug === paperSlug);
    const removedSeed = postsBefore.find(p => p.slug === 'cloudflare-at-the-edge');
    const paperTitle = 'Owner revised the gauge paper';
    await openArticle(paperSlug);
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    assert.equal(await page.getByLabel('Title', { exact: true }).inputValue(), paper.title);
    await page.getByLabel('Title', { exact: true }).fill(paperTitle);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await page.getByRole('heading', { level: 1, name: paperTitle }).waitFor();
    assert.equal(new URL(page.url()).hash, '#dispatch/' + paperSlug);
    const stale = { Authorization: 'Bearer ' + admin.token, 'If-Match': '"' + paper.revision + '"', 'Content-Type': 'application/json' };
    for (const method of ['PUT', 'DELETE']) {
      assert.equal((await fetch(origin + '/api/posts/' + paper.id, { method, headers: stale, ...(method === 'PUT' ? { body: JSON.stringify(paper) } : {}) })).status, 412);
      assert.equal((await fetch(origin + '/api/posts/' + paper.id, { method })).status, 401);
    }
    const removeOpenArticle = async title => {
      const remove = page.getByRole('button', { name: "Delete '" + title + "'" });
      await remove.click();
      await page.getByRole('group', { name: 'Confirm deletion' }).getByRole('button', { name: 'Cancel' }).click();
      await page.getByRole('heading', { level: 1, name: title }).waitFor();
      await remove.click();
      await page.getByRole('button', { name: 'Confirm delete' }).click();
      await page.getByTestId('post-list').waitFor();
    };
    await openArticle(removedSeed.slug);
    await removeOpenArticle(removedSeed.title);
    await openHash('compose');
    await page.getByLabel('Title', { exact: true }).fill('Disposable owner dispatch');
    await page.getByLabel('Markdown Body').fill('A temporary test of authored article controls.');
    await page.getByRole('button', { name: 'Publish Post' }).click();
    await page.getByRole('button', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Title', { exact: true }).fill('Revised owner dispatch');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await removeOpenArticle('Revised owner dispatch');
    for (const path of ['/feed.json', '/rss.xml', '/llms.txt']) {
      const text = await (await fetch(origin + path)).text();
      assert.ok(text.includes(paperTitle) && !text.includes(removedSeed.slug), path);
    }
    await openHash('compose');
    await page.getByRole('button', { name: /Sign Out \(/ }).click();
    const draft = { title: 'Recovery fixture', summary: 'Recovery rehearsal record', category: 'Distillation', body: 'A dispatch written during the recovery rehearsal.' };
    const { post: article } = await post('/api/posts', draft, admin.token);
    const duplicate = (await post('/api/posts', draft, admin.token)).post;
    assert.notEqual(duplicate.slug, article.slug);
    const published = await watchdog();
    assert.equal(published.postCount, initialCount + 1);
    assert.notEqual(published.merkleRoot, before.merkleRoot);
    const status = await get('/api/status');
    assert.equal(status.dispatchCount, published.postCount);
    assert.equal(status.latestDispatch.title, article.title);
    assert.equal(status.revision, (await get('/api/health')).revision);
    await page.goto(origin + '/#assistant');
    await askTheta('What’s the current state of Frumscupper.io?');
    await latest.getByText(new RegExp((initialCount + 1) + ' published dispatches.*Recovery fixture')).waitFor();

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
    const restoredPosts = (await get('/api/posts')).posts;
    assert.equal(restoredPosts.find(p => p.id === paper.id).title, paperTitle);
    assert.ok(!restoredPosts.some(p => p.id === removedSeed.id || p.title === 'Revised owner dispatch'));
    await page.goto(origin + '/#dispatch/' + paperSlug);
    await page.getByRole('heading', { level: 1, name: paperTitle }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Edit', exact: true }).count(), 0);
    t.diagnostic('Owner edited the bundled paper, deleted an original dispatch, edited and deleted an authored dispatch, rejected stale requests, and recovered those changes on restart.');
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
