import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium } from 'playwright';

const sha = process.argv[2];
if (!/^[0-9a-f]{40}$/.test(sha ?? '')) throw Error('Pass the full Git SHA expected on Frumscupper.io.');
const origin = 'https://frumscupper.io';
const receipt = { stage: 'public-postflight', expected: sha, origin, observed: null, turns: [] };
async function read(path) {
  const response = await fetch(origin + path, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(35_000) });
  assert.ok(response.ok, path + ' HTTP ' + response.status);
  return response.json();
}

let browser;
try {
  const deadline = Date.now() + 15 * 60_000;
  do {
    try {
      const h = await read('/api/health');
      receipt.observed = h.revision;
      if (h.ok && h.revision === sha) break;
    } catch (err) { receipt.lastHealthError = err.message; }
    if (Date.now() >= deadline) break;
    await pause(8000);
  } while (Date.now() < deadline);
  assert.equal(receipt.observed, sha, 'The public origin has not served the promoted commit.');
  const [status, catalog] = await Promise.all([read('/api/status'), read('/api/posts')]);
  assert.equal(status.ok, true);
  assert.equal(status.revision, sha);
  assert.equal(status.storage, 'postgres');
  assert.equal(status.dispatchCount, catalog.posts.length);
  browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
  const context = await browser.newContext({ viewport: { width: 393, height: 852 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
  // The managed executor uses a system HTTPS proxy. Forward actual same-origin bytes over its trusted TLS connection.
  // Other runners let Chromium make its own TLS connection. Neither path uses fixture replies or disables verification.
  const systemTransport = !!(process.env.HTTPS_PROXY || process.env.https_proxy || process.env.FRUM_SYSTEM_TRANSPORT === '1');
  await context.route('**/*', async route => {
    const req = route.request();
    if (new URL(req.url()).origin !== origin || req.method() !== 'GET') return route.abort();
    if (!systemTransport) return route.continue();
    try {
      const upstream = await fetch(req.url(), { redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(35_000) });
      const headers = Object.fromEntries(upstream.headers);
      for (const header of ['content-encoding', 'content-length', 'transfer-encoding', 'connection', 'set-cookie']) delete headers[header];
      await route.fulfill({ status: upstream.status, headers, body: Buffer.from(await upstream.arrayBuffer()) });
    } catch { await route.abort().catch(() => {}); }
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.setDefaultTimeout(35_000);
  await page.goto(origin + '/#assistant', { waitUntil: 'domcontentloaded', timeout: 65_000 });
  const latest = page.getByRole('region', { name: 'Theta-0 Responses' }).locator(':scope > div').first();
  async function ask(question, expected, prohibited) {
    await page.getByLabel('Ask Theta-0 Engine').fill(question);
    await page.getByRole('button', { name: 'Run Query' }).click();
    await latest.getByText('> ' + question, { exact: true }).waitFor();
    const reply = latest.locator('p').first();
    try {
      await reply.filter({ hasText: expected }).waitFor({ timeout: 20_000 });
    } finally {
      receipt.turns.push({ question, reply: await reply.innerText() });
    }
    if (prohibited) assert.doesNotMatch(receipt.turns.at(-1).reply, prohibited);
  }
  const telemetry = /server revision|postgres|funding levels|P90/i;
  await ask('Hello', /Frumscupper\.io is online with [\d,]+ published dispatch/i);
  await ask('Tell me more', /plan.*compare.*draft/i, telemetry);
  await ask('I need more applicants for my event marketing team', /event marketing.*role/i, telemetry);
  await ask('Tell me more', /event marketing job post.*applications/i, telemetry);
  await ask('Compare taking the train versus renting a van', /taking the train.*renting a van/i, telemetry);
  await ask('Tell me more', /train.*van.*constraint/i, telemetry);
  await ask('What is the current state of Frumscupper.io?', new RegExp('Server revision ' + sha.slice(0, 7) + '.*PostgreSQL'));
  assert.equal((await read('/api/health')).revision, sha, 'The live commit changed during its gauge.');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ ...receipt, result: 'green', browser: browser.version(), dispatches: status.dispatchCount, checkedAt: new Date().toISOString() }));
} catch (error) {
  console.error(JSON.stringify({ ...receipt, result: 'red', error: String(error.message), checkedAt: new Date().toISOString() }));
  process.exitCode = 1;
} finally {
  await browser?.close();
}
