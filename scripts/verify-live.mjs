import assert from 'node:assert/strict';
import { setTimeout as pause } from 'node:timers/promises';
import { chromium } from 'playwright';
import { curriculumUrl } from '../src/curriculum/version.ts';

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
  let ready = false;
  do {
    try {
      const h = await read('/api/health');
      receipt.observed = h.revision;
      ready = h.ok === true && h.revision === sha;
      if (ready) break;
    } catch (err) { receipt.lastHealthError = err.message; }
    if (Date.now() >= deadline) break;
    await pause(8000);
  } while (Date.now() < deadline);
  assert.ok(ready, 'The public origin did not report the promoted commit healthy.');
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
    if ((new URL(req.url()).origin !== origin && req.url() !== curriculumUrl) || req.method() !== 'GET') return route.abort();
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
  const greetingStatus = page.waitForResponse(response => response.url() === origin + '/api/status');
  const [, greetingResponse] = await Promise.all([ask('Hello', /Frumscupper\.io is online with [\d,]+ published dispatch/i), greetingStatus]);
  const greetingSnapshot = await greetingResponse.json();
  assert.equal(greetingSnapshot.ok, true);
  assert.equal(greetingSnapshot.revision, sha);
  assert.equal(
    receipt.turns.at(-1).reply.match(/online with ([\d,]+) published dispatch/i)?.[1],
    greetingSnapshot.dispatchCount.toLocaleString('en-US'),
    'The greeting must show the count returned for this turn.',
  );
  await ask('Tell me more', /plan.*compare.*draft/i, telemetry);
  await ask('I need more applicants for my event marketing team', /event marketing.*role/i, telemetry);
  await ask('Tell me more', /event marketing job post.*applications/i, telemetry);
  await ask('$24 per hour', /which shift are you hiring for/i, telemetry);
  await ask('Weekends', /shift is weekends and pays \$24 per hour/i, telemetry);
  await ask('Actually, Saturday mornings.', /shift is Saturday mornings and pays \$24 per hour/i, telemetry);
  await ask('Compare taking the train versus renting a van', /taking the train.*renting a van/i, telemetry);
  await ask('Tell me more', /train.*van.*constraint/i, telemetry);
  await ask('What is the current state of Frumscupper.io?', new RegExp('Server revision ' + sha.slice(0, 7) + '.*PostgreSQL'));
  await ask('Hello theta', /Frumscupper\.io is online with [\d,]+ published dispatch/i);
  const eligible = catalog.posts.filter(post => post.body?.split(/\n\s*\n/)
    .filter(paragraph => /^\p{L}/u.test(paragraph.trim()) && paragraph.length > 25).length >= 2);
  const article = eligible.find(post => post.slug === 'theta-0-ssm-pinn-and-tail-risk') ?? eligible[0];
  if (article) {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ask('Summarize ' + article.title, /\S/);
    const supporting = latest.getByLabel('Supporting dispatches').getByRole('button');
    const citedTitles = await supporting.allTextContents();
    assert.ok(citedTitles.length > 0, 'The summary must identify its sources.');
    await ask('Continue', /\S/);
    const excerpt = receipt.turns.at(-1).reply;
    const sourceTitle = await supporting.first().innerText();
    assert.ok(citedTitles.includes(sourceTitle), 'The continuation must use a source from this summary.');
    await supporting.first().click();
    const reader = page.locator('article');
    await reader.getByRole('heading', { level: 1, name: sourceTitle, exact: true }).waitFor();
    assert.ok((await reader.innerText()).replace(/\s+/g, ' ').includes(excerpt), 'The linked dispatch must contain the displayed passage.');
    receipt.reading = { sourceTitle, url: page.url(), checkedPassage: excerpt };
  } else {
    receipt.reading = { checked: false, reason: 'No public dispatch contains two substantive prose paragraphs.' };
  }
  const education = catalog.posts.find(post => post.slug === 'the-education-of-a-swarm');
  assert.ok(education, 'The public catalog must contain the swarm dispatch.');
  await page.goto(origin + '/#dispatch/' + education.slug);
  await page.getByRole('heading', {level:1, name:education.title, exact:true}).waitFor();
  receipt.swarmDispatch = {slug:education.slug, title:education.title};
  await page.goto(origin + '/#assistant');
  await ask('Draft a message to send to my friend about theta-0', /your friend/i, /who will read/i);
  await ask('My friend will I want them to try theta-0', /would you try theta-0/i, /\[|give me the recipient/i);
  await ask('Tell me about plato', /Republic|Socrates/i);
  await ask('Tell me a fact about plato', /Republic|Socrates/i);
  await ask('A fact', /Republic|Socrates/i, /fact checker/i);
  const fact = receipt.turns.at(-1).reply.split('\n\n')[0].trim();
  await ask('Put that fact in the message', /would you try theta-0/i);
  assert.ok(receipt.turns.at(-1).reply.includes(fact));
  await ask('What is 15% of 200?', /Computed on CPU: 30/);
  await ask('Back to the draft', /would you try theta-0/i);
  assert.ok(receipt.turns.at(-1).reply.includes(fact));
  await ask('Back to the calculation. Cut the budget by that percentage and compare P90', /15%.*at P50.*at P90/);
  await ask('Trace funding at 50%', /289 learned parameters.*50% funding.*response points/);
  const sample = {columns:['distance','state'],row:[0,null],
    history:['near','near','far','far','far'].map((label,i)=>({id:'r'+i,values:[i,label]}))};
  await ask('Complete row '+JSON.stringify(sample),/state = far/);
  await ask('Observe row {"id":"new","values":[0,"near"]}',/predicted far, observed near, Brier loss/);
  await ask('Complete row [0,null]',/state = near/);
  await ask('Test a masked Seeds row', /UCI Seeds.*108 historical rows/);
  await ask('Reveal the Seeds row', /observed.*absolute error/s);
  const finalHealth = await read('/api/health');
  assert.equal(finalHealth.ok, true);
  assert.equal(finalHealth.revision, sha, 'The live commit changed during its gauge.');
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ ...receipt, result: 'green', browser: browser.version(), dispatches: status.dispatchCount, checkedAt: new Date().toISOString() }));
} catch (error) {
  console.error(JSON.stringify({ ...receipt, result: 'red', error: String(error.message), checkedAt: new Date().toISOString() }));
  process.exitCode = 1;
} finally {
  await browser?.close();
}
