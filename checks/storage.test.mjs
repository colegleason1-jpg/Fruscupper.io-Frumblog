import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { FrumChainEngine } from '../server/chainEngine.ts';

test('RECOVERY: an interrupted write preserves the credit receipt for a retry', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frum-write-retry-'));
  try {
    const engine = new FrumChainEngine(dir);
    await engine.init();
    const wallet = await engine.ensureWallet('fixture', 'public');
    const sale = await engine.createSandboxCheckout({ packId: 'builder-500', username: 'fixture', walletAddress: wallet.walletAddress });
    const args = { sessionId: sale.sessionId, packId: 'builder-500', walletAddress: wallet.walletAddress, source: 'preview-sandbox' };
    const file = join(dir, 'frum-chain.json');
    await rename(file, file + '.previous');
    await mkdir(file);
    await assert.rejects(engine.mintFromVerifiedStripe(args), { code: 'EISDIR' });
    await rm(file, { recursive: true });
    await rename(file + '.previous', file);
    assert.equal((await engine.mintFromVerifiedStripe(args)).mintedFrum, 500);
    const restarted = new FrumChainEngine(dir);
    assert.equal((await restarted.getWalletSummary(wallet.walletAddress)).wallet.balanceFrum, 500);
    assert.equal((await restarted.mintFromVerifiedStripe(args)).alreadyProcessed, true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('RECOVERY: unreadable history or missing signing identity stops bootstrap and preserves the evidence', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'frum-corrupt-record-'));
  try {
    await new FrumChainEngine(dir).init();
    const file = join(dir, 'frum-chain.json');
    const original = await readFile(file);
    await writeFile(file, '{incomplete');
    await assert.rejects(new FrumChainEngine(dir).init(), /existing ledger/);
    assert.equal(await readFile(file, 'utf8'), '{incomplete');
    await writeFile(file, original);
    await rm(join(dir, 'validator.json'));
    await assert.rejects(new FrumChainEngine(dir).init(), /original validator/);
    assert.deepEqual(await readFile(file), original);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
