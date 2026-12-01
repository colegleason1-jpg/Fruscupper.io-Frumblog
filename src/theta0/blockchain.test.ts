import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  FrumChainEngine,
  verifyStripeWebhookSignature,
} from '../../server/chainEngine';
import {
  GENESIS_RESERVE_FRUM,
  SYSTEM_TREASURY_WALLET,
  validatePinnSsmSeal,
  verifyFullChainIntegrity,
  verifyGovernanceProposal,
} from './blockchain';

test('FRUM-CHAIN genesis, Stripe minting, ecosystem spend, transfer, and supply conservation pass full cryptographic verification', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frum-chain-test-'));
  try {
    const engine = new FrumChainEngine(tmpDir);
    await engine.init();

    const alice = await engine.registerPublicUser(
      'alice_research',
      'alice-pass-9999',
      'admin'
    );
    const adminWallet = await engine.ensureWallet('admin', 'admin');

    // Public user purchases 500 FRUM via sandbox checkout + verifies
    const sandbox = await engine.createSandboxCheckout({
      packId: 'builder-500',
      walletAddress: alice.walletAddress,
      username: alice.username,
    });
    const mint1 = await engine.mintFromVerifiedStripe({
      sessionId: sandbox.sessionId,
      walletAddress: alice.walletAddress,
      packId: 'builder-500',
      source: 'preview-sandbox',
    });
    assert.equal(mint1.mintedFrum, 500);
    assert.equal(mint1.alreadyProcessed, false);

    // Replay with same Stripe session ID must be idempotent and never double-mint
    const replayMint = await engine.mintFromVerifiedStripe({
      sessionId: sandbox.sessionId,
      walletAddress: alice.walletAddress,
      packId: 'builder-500',
      source: 'preview-sandbox',
    });
    assert.equal(replayMint.alreadyProcessed, true);
    assert.equal(replayMint.mintedFrum, 0);

    // Public user spends 25 FRUM on www.frumscupper.com compute pass
    const spend = await engine.spendEcosystemCredits({
      walletAddress: alice.walletAddress,
      itemId: 'frumscupper-com-pass',
    });
    assert.equal(spend.spentFrum, 25);
    assert.ok(spend.feeBurnedFrum >= 1);

    // Public user transfers 100 FRUM to admin wallet (overlapping wallet ecosystem)
    const xfer = await engine.transferBetweenWallets({
      fromWallet: alice.walletAddress,
      toWallet: adminWallet.walletAddress,
      amountFrum: 100,
    });
    assert.equal(xfer.sentFrum, 100);

    const blocks = await engine.getAllBlocks();
    assert.equal(blocks.length, 4);

    const audit = await verifyFullChainIntegrity(blocks);
    assert.equal(audit.valid, true);
    assert.equal(audit.supplyConserved, true);
    assert.equal(
      audit.totalSupplyFrum + audit.totalBurnedFrum,
      GENESIS_RESERVE_FRUM + 500
    );

    const tamperProbe = await engine.runTamperDetectionProbe();
    assert.equal(tamperProbe.cleanAuditValid, true);
    assert.equal(tamperProbe.tamperDetected, true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Cryptographic governance rejects stale headHash proposals and enforces PINN+SSM contraction bounds', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'frum-gov-test-'));
  try {
    const engine = new FrumChainEngine(tmpDir);
    await engine.init();

    const adminWallet = await engine.ensureWallet('admin', 'admin');
    const prop1 = await engine.createSignedGovernanceProposal({
      proposer: 'admin',
      actionType: 'TREASURY_GRANT',
      payload: { toWallet: adminWallet.walletAddress, amountFrum: 300 },
    });
    const prop2 = await engine.createSignedGovernanceProposal({
      proposer: 'admin',
      actionType: 'REGISTER_APP',
      payload: {
        domain: 'studio.frumscupper.com',
        name: 'Frumscupper Studio',
        maxSpendPerTx: 500,
      },
    });

    // Committing prop1 advances chain head
    const commit1 = await engine.commitGovernanceProposal(prop1);
    assert.equal(commit1.block.index, 1);

    // Attempting to commit prop2 bound to old head must fail as stale!
    await assert.rejects(
      () => engine.commitGovernanceProposal(prop2),
      /Stale governance/i
    );

    // Re-propose on fresh head succeeds
    const freshProp2 = await engine.createSignedGovernanceProposal({
      proposer: 'admin',
      actionType: 'REGISTER_APP',
      payload: {
        domain: 'studio.frumscupper.com',
        name: 'Frumscupper Studio',
        maxSpendPerTx: 500,
      },
    });
    const commit2 = await engine.commitGovernanceProposal(freshProp2);
    assert.equal(commit2.block.index, 2);

    const blocks = await engine.getAllBlocks();
    const head = blocks[blocks.length - 1];
    const check = await verifyGovernanceProposal(freshProp2, blocks[1].blockHash);
    assert.equal(check.valid, true);
    assert.ok(head.transactions.some((t) => t.appScopeDomain === 'studio.frumscupper.com'));

    // Non-contractive SSM or non-converged PINN must fail seal validation
    const badSeal = {
      ...head.pinnSsmSeal,
      spectralRadius: 1.03,
    };
    assert.equal(validatePinnSsmSeal(badSeal).valid, false);
    assert.equal(
      validatePinnSsmSeal({ ...head.pinnSsmSeal, pinnBoundaryError: 0.01 }).valid,
      false
    );

    // Self-signed governance proposal from an unauthorized Ed25519 key must be rejected
    const rogueKeys = crypto.generateKeyPairSync('ed25519');
    const rogueProposal = await engine.createSignedGovernanceProposal({
      proposer: 'admin',
      actionType: 'UPDATE_POLICY',
      payload: { feeBps: 50 },
    });
    const rogueJwk = rogueKeys.publicKey.export({ format: 'jwk' }) as {
      kty: string;
      crv: string;
      x: string;
    };
    const rogueSig = crypto
      .sign(null, Buffer.from(rogueProposal.proposalHash, 'utf8'), rogueKeys.privateKey)
      .toString('hex');
    await assert.rejects(
      () =>
        engine.commitGovernanceProposal({
          ...rogueProposal,
          validatorPublicKeyJwk: rogueJwk,
          signature: rogueSig,
        }),
      /unauthorized validator key/i
    );

    assert.notEqual(SYSTEM_TREASURY_WALLET, adminWallet.walletAddress);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Stripe webhook HMAC-SHA256 signature verification accepts valid payloads and rejects forged ones', () => {
  const secret = 'whsec_test_frumscupper_12345';
  const payload = JSON.stringify({
    id: 'evt_test_1',
    type: 'checkout.session.completed',
    data: { object: { id: 'cs_test_1', payment_status: 'paid' } },
  });
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto
    .createHmac('sha256', secret)
    .update(`${ts}.${payload}`)
    .digest('hex');

  assert.equal(
    verifyStripeWebhookSignature({
      rawBody: Buffer.from(payload, 'utf8'),
      signatureHeader: `t=${ts},v1=${sig}`,
      webhookSecret: secret,
    }),
    true
  );

  assert.equal(
    verifyStripeWebhookSignature({
      rawBody: Buffer.from(payload.replace('paid', 'unpaid'), 'utf8'),
      signatureHeader: `t=${ts},v1=${sig}`,
      webhookSecret: secret,
    }),
    false
  );
});
