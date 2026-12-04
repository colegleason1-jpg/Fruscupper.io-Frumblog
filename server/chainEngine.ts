import crypto from 'node:crypto';
import { ensureRecordDirectory, hasRecord, readRecord, writeJsonAtomically } from './atomicJson.ts';
import { runTailReport } from '../src/theta0/tailReport.ts';
import path from 'node:path';
import {
  canonicalStringify,
  computeBlockHash,
  computeMerkleRoot,
  computeProposalHash,
  computeTransactionHash,
  DEFAULT_APP_SCOPES,
  DEFAULT_CHAIN_POLICY,
  ECOSYSTEM_SPEND_CATALOG,
  FRUM_CREDIT_PACKS,
  GENESIS_RESERVE_FRUM,
  sha256Hex,
  SYSTEM_TREASURY_WALLET,
  validatePinnSsmSeal,
  verifyFullChainIntegrity,
  verifyGovernanceProposal,
  type ChainAccountRole,
  type ChainAppScope,
  type ChainAuditReport,
  type ChainBlock,
  type ChainGovernancePolicy,
  type ChainTransaction,
  type Ed25519PublicJwk,
  type GovernanceActionType,
  type PinnSsmBlockSeal,
  type SignedGovernanceProposal,
} from '../src/theta0/blockchain.ts';
import {
  CASCADED_OPTION_TEMPLATES,
  runCascadedMonteCarloOption,
} from '../src/theta0/montecarlo.ts';
import {
  computeFrumscupperSSM,
  DEFAULT_FRUMSCUPPER_TELEMETRY,
  trainTheta0PINN,
} from '../src/theta0/pinn.ts';
import { TAXONOMY_PRESETS } from '../src/theta0/taxonomy.ts';

export interface WalletRecord {
  walletAddress: string;
  username: string;
  role: ChainAccountRole | 'system';
  balanceFrum: number;
  nonce: number;
  frozen: boolean;
  createdAt: string;
}

export interface PublicUserRecord {
  username: string;
  walletAddress: string;
  salt: string;
  hash: string;
  createdAt: string;
}

export interface PendingSandboxSession {
  sessionId: string;
  packId: string;
  walletAddress: string;
  username: string;
  frumAmount: number;
  usdCents: number;
  createdAt: string;
  hmac: string;
}

interface PersistedValidatorKeys {
  fingerprint: string;
  publicKeyJwk: Ed25519PublicJwk;
  privateKeyPem: string;
}

interface PersistedChainState {
  blocks: ChainBlock[];
  wallets: Record<string, WalletRecord>;
  policy: ChainGovernancePolicy;
  appScopes: ChainAppScope[];
  governanceNonce: number;
  usedStripeSessionIds: string[];
  committedProposalIds: string[];
  pendingSandboxSessions: Record<string, PendingSandboxSession>;
}

const ED25519_PKCS8_PREFIX = Buffer.from(
  '302e020100300506032b657004220420',
  'hex'
);

export function deriveWalletAddress(
  role: ChainAccountRole,
  username: string
): string {
  const digest = crypto
    .createHash('sha256')
    .update(`FRUM_WALLET_V1:${role}:${username.trim().toLowerCase()}`)
    .digest('hex');
  return `frum1${digest.slice(0, 20)}`;
}

export function verifyStripeWebhookSignature(params: {
  rawBody: Buffer;
  signatureHeader: string | undefined;
  webhookSecret: string;
  toleranceSeconds?: number;
}): boolean {
  const {
    rawBody,
    signatureHeader,
    webhookSecret,
    toleranceSeconds = 300,
  } = params;
  if (!signatureHeader || !webhookSecret) return false;

  const parts = signatureHeader.split(',').map((p) => p.trim());
  let timestamp = '';
  const v1Sigs: string[] = [];
  for (const p of parts) {
    const [k, v] = p.split('=');
    if (k === 't' && v) timestamp = v;
    if (k === 'v1' && v) v1Sigs.push(v);
  }
  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || v1Sigs.length === 0) return false;

  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > toleranceSeconds) return false;

  const signedPayload = `${timestamp}.${rawBody.toString('utf8')}`;
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(signedPayload)
    .digest('hex');
  const expectedBuf = Buffer.from(expected, 'hex');

  return v1Sigs.some((sig) => {
    const sigBuf = Buffer.from(sig, 'hex');
    return (
      sigBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(sigBuf, expectedBuf)
    );
  });
}

export class FrumChainEngine {
  private readonly dataDir: string;
  private readonly chainFile: string;
  private readonly usersFile: string;
  private readonly validatorFile: string;
  private readonly sandboxSecret: string;
  private validator!: {
    fingerprint: string;
    publicKeyJwk: Ed25519PublicJwk;
    privateKey: crypto.KeyObject;
  };
  private state!: PersistedChainState;
  private initialized = false;
  private mutationQueue: Promise<unknown> = Promise.resolve();

  constructor(dataDir = path.resolve(process.cwd(), 'data')) {
    this.dataDir = dataDir;
    this.chainFile = path.join(dataDir, 'frum-chain.json');
    this.usersFile = path.join(dataDir, 'public-users.json');
    this.validatorFile = path.join(dataDir, 'validator.json');
    this.sandboxSecret =
      process.env.SESSION_SECRET?.trim() ||
      crypto.randomBytes(32).toString('hex');
  }

  private ensureDir(): void {
    ensureRecordDirectory(this.dataDir);
  }

  private enqueue<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.mutationQueue.then(fn, fn);
    this.mutationQueue = next.then(
      () => undefined,
      () => undefined
    );
    return next;
  }

  private loadOrInitValidator(): void {
    this.ensureDir();
    const envSeed = process.env.FRUM_VALIDATOR_SEED?.trim();
    if (envSeed && /^[0-9a-fA-F]{64}$/.test(envSeed)) {
      const der = Buffer.concat([
        ED25519_PKCS8_PREFIX,
        Buffer.from(envSeed, 'hex'),
      ]);
      const privateKey = crypto.createPrivateKey({
        key: der,
        format: 'der',
        type: 'pkcs8',
      });
      const publicKey = crypto.createPublicKey(privateKey);
      const jwk = publicKey.export({ format: 'jwk' }) as Ed25519PublicJwk;
      const fingerprint = crypto
        .createHash('sha256')
        .update(canonicalStringify(jwk))
        .digest('hex')
        .slice(0, 16);
      this.validator = { fingerprint, publicKeyJwk: jwk, privateKey };
      return;
    }

    if (hasRecord(this.validatorFile)) {
      try {
        const raw = readRecord<PersistedValidatorKeys>(this.validatorFile);
        const privateKey = crypto.createPrivateKey(raw.privateKeyPem);
        this.validator = {
          fingerprint: raw.fingerprint,
          publicKeyJwk: raw.publicKeyJwk,
          privateKey,
        };
        return;
      } catch {
        throw new Error('Cannot read the existing validator. Restore its backup before starting.');
      }
    }

    if (hasRecord(this.chainFile)) throw new Error('Existing ledger requires its original validator.');
    const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
    const jwk = publicKey.export({ format: 'jwk' }) as Ed25519PublicJwk;
    const privateKeyPem = privateKey.export({
      format: 'pem',
      type: 'pkcs8',
    }) as string;
    const fingerprint = crypto
      .createHash('sha256')
      .update(canonicalStringify(jwk))
      .digest('hex')
      .slice(0, 16);

    const record: PersistedValidatorKeys = {
      fingerprint,
      publicKeyJwk: jwk,
      privateKeyPem,
    };
    writeJsonAtomically(this.validatorFile, record);
    this.validator = { fingerprint, publicKeyJwk: jwk, privateKey };
  }

  private signHex(message: string): string {
    return crypto
      .sign(null, Buffer.from(message, 'utf8'), this.validator.privateKey)
      .toString('hex');
  }

  private async computeCurrentStateRoot(
    wallets: Record<string, WalletRecord>,
    policy: ChainGovernancePolicy,
    appScopes: ChainAppScope[]
  ): Promise<string> {
    const compactWallets = Object.values(wallets)
      .map((w) => ({
        a: w.walletAddress,
        b: w.balanceFrum,
        n: w.nonce,
        f: w.frozen,
      }))
      .sort((x, y) => x.a.localeCompare(y.a));
    return sha256Hex(
      `FRUM_STATE_V1:${canonicalStringify({
        wallets: compactWallets,
        policy,
        appScopes,
      })}`
    );
  }

  public computeLivePinnSsmSeal(
    policy: ChainGovernancePolicy,
    allocationScale = 0.72
  ): Promise<PinnSsmBlockSeal> {
    return (async () => {
      const ssm = computeFrumscupperSSM(
        DEFAULT_FRUMSCUPPER_TELEMETRY,
        allocationScale
      );
      const pinn = trainTheta0PINN(
        { epochs: 160 },
        DEFAULT_FRUMSCUPPER_TELEMETRY
      );
      const qmc = runCascadedMonteCarloOption({
        template: CASCADED_OPTION_TEMPLATES[2],
        taxonomy: TAXONOMY_PRESETS['frumscupper-ai'],
        iterations: 1500,
        sigma: 0.24,
        seed: 42016,
        shockFamily: 'lognormal',
        samplingMode: 'qmc-antithetic',
      });
      const policyHash = await sha256Hex(canonicalStringify(policy));
      return {
        spectralRadius: ssm.spectralRadius,
        knowledgeDensityK: ssm.knowledgeDensityK,
        queueLoadQ: ssm.queueLoadQ,
        tailLatencyMsL: ssm.tailLatencyMsL,
        operationalNpvV: ssm.operationalNpvV,
        pinnConvergenceStatus: pinn.convergence.status,
        pinnFinalLoss: pinn.metrics.finalTotalLoss,
        pinnOdeResidual: pinn.metrics.odeResidualLoss,
        pinnBoundaryError: pinn.metrics.boundaryErrorAtZero,
        qmcP90RiskPts: qmc.p90RiskPts,
        policyHash,
      };
    })();
  }

  private saveState(next = this.state): void {
    this.ensureDir();
    writeJsonAtomically(this.chainFile, next);
    this.state = next;
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    if (!hasRecord(this.chainFile) && hasRecord(this.usersFile)) {
      throw new Error('Existing accounts require their original ledger. Restore the backup.');
    }
    this.loadPublicUsers();
    this.loadOrInitValidator();

    if (hasRecord(this.chainFile)) {
      try {
        const parsed = readRecord<PersistedChainState>(this.chainFile);
        if (Array.isArray(parsed.blocks) && parsed.blocks.length > 0 && parsed.wallets &&
            parsed.blocks.at(-1)?.validatorFingerprint === this.validator.fingerprint) {
          this.state = {
            ...parsed,
            pendingSandboxSessions: parsed.pendingSandboxSessions ?? {},
            committedProposalIds: parsed.committedProposalIds ?? [],
            usedStripeSessionIds: parsed.usedStripeSessionIds ?? [],
          };
          this.initialized = true;
          return;
        }
      } catch (error) {
        throw new Error('Cannot read the existing ledger. Restore its backup.', { cause: error });
      }
      throw new Error('Existing ledger has invalid state or a different validator. Restore the matching backup.');
    }

    const now = new Date().toISOString();
    const policy: ChainGovernancePolicy = { ...DEFAULT_CHAIN_POLICY };
    const appScopes: ChainAppScope[] = DEFAULT_APP_SCOPES.map((s) => ({ ...s }));
    const wallets: Record<string, WalletRecord> = {
      [SYSTEM_TREASURY_WALLET]: {
        walletAddress: SYSTEM_TREASURY_WALLET,
        username: 'governance-treasury',
        role: 'system',
        balanceFrum: GENESIS_RESERVE_FRUM,
        nonce: 1,
        frozen: false,
        createdAt: now,
      },
    };

    const txBase: Omit<ChainTransaction, 'txHash'> = {
      txId: 'tx-genesis-0',
      type: 'GENESIS_RESERVE',
      fromWallet: 'frum1genesis0000000000000',
      toWallet: SYSTEM_TREASURY_WALLET,
      amountFrum: GENESIS_RESERVE_FRUM,
      feeBurnedFrum: 0,
      appScopeDomain: 'frumscupper.io',
      memo: 'Genesis Closed-Loop Frumscupper Utility Reserve (PINN+SSM Sealed)',
      nonce: 0,
      timestamp: now,
    };
    const genesisTx: ChainTransaction = {
      ...txBase,
      txHash: await computeTransactionHash(txBase),
    };

    const seal = await this.computeLivePinnSsmSeal(policy);
    const merkleRoot = await computeMerkleRoot([genesisTx.txHash]);
    const stateRoot = await this.computeCurrentStateRoot(
      wallets,
      policy,
      appScopes
    );
    const prevHash = '0'.repeat(64);
    const blockHash = await computeBlockHash({
      index: 0,
      timestamp: now,
      prevHash,
      merkleRoot,
      stateRoot,
      totalSupplyAfter: GENESIS_RESERVE_FRUM,
      totalBurnedAfter: 0,
      pinnSsmSeal: seal,
      validatorFingerprint: this.validator.fingerprint,
    });
    const signature = this.signHex(blockHash);

    const genesisBlock: ChainBlock = {
      index: 0,
      timestamp: now,
      prevHash,
      merkleRoot,
      stateRoot,
      totalSupplyAfter: GENESIS_RESERVE_FRUM,
      totalBurnedAfter: 0,
      transactions: [genesisTx],
      pinnSsmSeal: seal,
      validatorFingerprint: this.validator.fingerprint,
      validatorPublicKeyJwk: this.validator.publicKeyJwk,
      signature,
      blockHash,
    };

    this.state = {
      blocks: [genesisBlock],
      wallets,
      policy,
      appScopes,
      governanceNonce: 1,
      usedStripeSessionIds: [],
      committedProposalIds: [],
      pendingSandboxSessions: {},
    };
    this.saveState();
    this.initialized = true;
  }

  public async ensureWallet(
    username: string,
    role: ChainAccountRole
  ): Promise<WalletRecord> {
    await this.init();
    return this.enqueue(async () => {
      const walletAddress = deriveWalletAddress(role, username);
      const existing = this.state.wallets[walletAddress];
      if (existing) return { ...existing };

      const record: WalletRecord = {
        walletAddress,
        username,
        role,
        balanceFrum: 0,
        nonce: 0,
        frozen: false,
        createdAt: new Date().toISOString(),
      };
      this.saveState({ ...this.state, wallets: { ...this.state.wallets, [walletAddress]: record } });
      return { ...record };
    });
  }

  private loadPublicUsers(): PublicUserRecord[] {
    if (!hasRecord(this.usersFile)) return [];
    const users = readRecord<PublicUserRecord[]>(this.usersFile);
    if (!Array.isArray(users)) throw new Error('Existing account file is unreadable. Restore the backup.');
    return users as PublicUserRecord[];
  }

  private savePublicUsers(users: PublicUserRecord[]): void {
    this.ensureDir();
    writeJsonAtomically(this.usersFile, users);
  }

  public async registerPublicUser(
    username: string,
    passcode: string,
    reservedAdminName: string
  ): Promise<{ username: string; walletAddress: string }> {
    await this.init();
    const cleanName = username.trim();
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(cleanName)) {
      throw new Error(
        'Username must be 3-32 characters (letters, numbers, ., _, -).'
      );
    }
    if (
      cleanName.toLowerCase() === 'admin' ||
      cleanName.toLowerCase() === reservedAdminName.toLowerCase()
    ) {
      throw new Error('This username is reserved for platform administration.');
    }
    if (passcode.length < 8) {
      throw new Error('Passcode must be at least 8 characters.');
    }

    const users = this.loadPublicUsers();
    if (users.some((u) => u.username.toLowerCase() === cleanName.toLowerCase())) {
      throw new Error('An account with this username already exists.');
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(passcode, salt, 64).toString('hex');
    const walletAddress = deriveWalletAddress('public', cleanName);

    users.push({
      username: cleanName,
      walletAddress,
      salt,
      hash,
      createdAt: new Date().toISOString(),
    });
    this.savePublicUsers(users);
    await this.ensureWallet(cleanName, 'public');
    return { username: cleanName, walletAddress };
  }

  public async verifyPublicUser(
    username: string,
    passcode: string
  ): Promise<{ username: string; walletAddress: string } | null> {
    await this.init();
    const cleanName = username.trim().toLowerCase();
    const users = this.loadPublicUsers();
    const match = users.find((u) => u.username.toLowerCase() === cleanName);
    if (!match) return null;

    const derived = crypto.scryptSync(passcode, match.salt, 64);
    const stored = Buffer.from(match.hash, 'hex');
    if (derived.length !== stored.length) return null;
    if (!crypto.timingSafeEqual(derived, stored)) return null;

    await this.ensureWallet(match.username, 'public');
    return { username: match.username, walletAddress: match.walletAddress };
  }

  private async appendSealedBlock(params: {
    txs: Array<Omit<ChainTransaction, 'txHash'>>;
    nextWallets: Record<string, WalletRecord>;
    nextPolicy: ChainGovernancePolicy;
    nextAppScopes: ChainAppScope[];
    totalSupplyAfter: number;
    totalBurnedAfter: number;
    bookkeeping?: Partial<Pick<PersistedChainState, 'usedStripeSessionIds' | 'pendingSandboxSessions' | 'governanceNonce' | 'committedProposalIds'>>;
  }): Promise<ChainBlock> {
    const head = this.state.blocks[this.state.blocks.length - 1];
    const seal = await this.computeLivePinnSsmSeal(params.nextPolicy);
    const sealCheck = validatePinnSsmSeal(seal, params.nextPolicy);
    if (!sealCheck.valid) {
      throw new Error(`Block rejected by Theta-0 PINN+SSM gate: ${sealCheck.reason}`);
    }

    const fullTxs: ChainTransaction[] = [];
    for (const tx of params.txs) {
      fullTxs.push({
        ...tx,
        txHash: await computeTransactionHash(tx),
      });
    }

    const timestamp = new Date().toISOString();
    const merkleRoot = await computeMerkleRoot(fullTxs.map((t) => t.txHash));
    const stateRoot = await this.computeCurrentStateRoot(
      params.nextWallets,
      params.nextPolicy,
      params.nextAppScopes
    );
    const blockHash = await computeBlockHash({
      index: head.index + 1,
      timestamp,
      prevHash: head.blockHash,
      merkleRoot,
      stateRoot,
      totalSupplyAfter: params.totalSupplyAfter,
      totalBurnedAfter: params.totalBurnedAfter,
      pinnSsmSeal: seal,
      validatorFingerprint: this.validator.fingerprint,
    });
    const signature = this.signHex(blockHash);

    const block: ChainBlock = {
      index: head.index + 1,
      timestamp,
      prevHash: head.blockHash,
      merkleRoot,
      stateRoot,
      totalSupplyAfter: params.totalSupplyAfter,
      totalBurnedAfter: params.totalBurnedAfter,
      transactions: fullTxs,
      pinnSsmSeal: seal,
      validatorFingerprint: this.validator.fingerprint,
      validatorPublicKeyJwk: this.validator.publicKeyJwk,
      signature,
      blockHash,
    };

    const nextState = {
      ...this.state, ...params.bookkeeping, blocks: [...this.state.blocks, block], wallets: params.nextWallets,
      policy: params.nextPolicy, appScopes: params.nextAppScopes,
    };
    this.saveState(nextState);
    return block;
  }

  public async getOverview() {
    await this.init();
    const head = this.state.blocks[this.state.blocks.length - 1];
    const stripeConfigured = Boolean(process.env.STRIPE_SECRET_KEY?.trim());
    return {
      chainId: 'frum-chain-v1',
      blockCount: this.state.blocks.length,
      headHash: head.blockHash,
      headIndex: head.index,
      totalSupplyFrum: head.totalSupplyAfter,
      totalBurnedFrum: head.totalBurnedAfter,
      treasuryBalanceFrum:
        this.state.wallets[SYSTEM_TREASURY_WALLET]?.balanceFrum ?? 0,
      validatorFingerprint: this.validator.fingerprint,
      validatorPublicKeyJwk: this.validator.publicKeyJwk,
      policy: this.state.policy,
      appScopes: this.state.appScopes,
      packs: FRUM_CREDIT_PACKS,
      spendCatalog: ECOSYSTEM_SPEND_CATALOG,
      stripeConfigured,
      recentBlocks: [...this.state.blocks].slice(-12).reverse(),
    };
  }

  public async getAllBlocks(): Promise<ChainBlock[]> {
    await this.init();
    return this.state.blocks;
  }

  public async verifyIntegrity(): Promise<ChainAuditReport> {
    await this.init();
    return verifyFullChainIntegrity(
      this.state.blocks,
      this.state.policy,
      this.validator.publicKeyJwk
    );
  }

  public async getWalletSummary(walletAddress: string) {
    await this.init();
    const wallet = this.state.wallets[walletAddress];
    const txs: Array<ChainTransaction & { blockIndex: number }> = [];
    for (let i = this.state.blocks.length - 1; i >= 0 && txs.length < 20; i--) {
      const b = this.state.blocks[i];
      for (const tx of b.transactions) {
        if (tx.fromWallet === walletAddress || tx.toWallet === walletAddress) {
          txs.push({ ...tx, blockIndex: b.index });
        }
      }
    }
    return {
      wallet: wallet ?? null,
      recentTransactions: txs,
    };
  }

  public async getAdminState() {
    await this.init();
    const head = this.state.blocks[this.state.blocks.length - 1];
    const audit = await this.verifyIntegrity();
    return {
      chainId: 'frum-chain-v1',
      headBlock: head,
      audit,
      policy: this.state.policy,
      appScopes: this.state.appScopes,
      governanceNonce: this.state.governanceNonce,
      validatorFingerprint: this.validator.fingerprint,
      validatorPublicKeyJwk: this.validator.publicKeyJwk,
      stripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
      stripeWebhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET?.trim()),
      wallets: Object.values(this.state.wallets).sort(
        (a, b) => b.balanceFrum - a.balanceFrum
      ),
      committedProposalCount: this.state.committedProposalIds.length,
    };
  }

  public async createSandboxCheckout(params: {
    packId: string;
    walletAddress: string;
    username: string;
  }): Promise<PendingSandboxSession> {
    await this.init();
    return this.enqueue(async () => {
      if (!this.state.policy.stripePurchasesEnabled) {
        throw new Error('Stripe credit purchases are currently paused by chain governance.');
      }
      const pack = FRUM_CREDIT_PACKS.find((p) => p.id === params.packId);
      if (!pack) {
        throw new Error('Invalid credit pack selected.');
      }
      const wallet = this.state.wallets[params.walletAddress];
      if (!wallet) {
        throw new Error('Authenticated wallet record not found.');
      }
      if (wallet.frozen) {
        throw new Error('Wallet is currently frozen by governance policy.');
      }
      if (pack.frumAmount > this.state.policy.maxSingleMintFrum) {
        throw new Error('Pack exceeds governance single-mint limit.');
      }

      const sessionId = `preview_cs_${crypto.randomBytes(12).toString('hex')}`;
      const createdAt = new Date().toISOString();
      const hmac = crypto
        .createHmac('sha256', this.sandboxSecret)
        .update(`${sessionId}:${pack.id}:${params.walletAddress}:${pack.frumAmount}`)
        .digest('hex');

      const record: PendingSandboxSession = {
        sessionId,
        packId: pack.id,
        walletAddress: params.walletAddress,
        username: params.username,
        frumAmount: pack.frumAmount,
        usdCents: pack.usdCents,
        createdAt,
        hmac,
      };
      this.saveState({ ...this.state, pendingSandboxSessions: { ...this.state.pendingSandboxSessions, [sessionId]: record } });
      return record;
    });
  }

  public async mintFromVerifiedStripe(params: {
    sessionId: string;
    walletAddress: string;
    packId: string;
    source: 'stripe-live' | 'stripe-webhook' | 'preview-sandbox';
  }): Promise<{ block: ChainBlock; mintedFrum: number; alreadyProcessed: boolean }> {
    await this.init();
    return this.enqueue(async () => {
      if (this.state.usedStripeSessionIds.includes(params.sessionId)) {
        return {
          block: this.state.blocks[this.state.blocks.length - 1],
          mintedFrum: 0,
          alreadyProcessed: true,
        };
      }

      const pack = FRUM_CREDIT_PACKS.find((p) => p.id === params.packId);
      if (!pack) {
        throw new Error('Unknown credit pack in Stripe metadata.');
      }
      if (!this.state.policy.stripePurchasesEnabled) {
        throw new Error('Stripe minting is currently paused by chain governance.');
      }
      if (pack.frumAmount > this.state.policy.maxSingleMintFrum) {
        throw new Error('Mint exceeds governance maxSingleMintFrum.');
      }

      if (params.source === 'preview-sandbox') {
        const pending = this.state.pendingSandboxSessions[params.sessionId];
        if (!pending) {
          throw new Error('Sandbox checkout session not found.');
        }
        const expectedHmac = crypto
          .createHmac('sha256', this.sandboxSecret)
          .update(
            `${pending.sessionId}:${pending.packId}:${pending.walletAddress}:${pending.frumAmount}`
          )
          .digest('hex');
        if (
          pending.walletAddress !== params.walletAddress ||
          pending.packId !== params.packId ||
          pending.hmac !== expectedHmac
        ) {
          throw new Error('Sandbox checkout verification mismatch.');
        }
      }

      const nextWallets: Record<string, WalletRecord> = structuredClone(
        this.state.wallets
      );
      const targetWallet = nextWallets[params.walletAddress];
      if (!targetWallet) {
        throw new Error('Recipient wallet not initialized.');
      }
      if (targetWallet.frozen) {
        throw new Error('Target wallet is frozen.');
      }

      const head = this.state.blocks[this.state.blocks.length - 1];
      targetWallet.balanceFrum += pack.frumAmount;
      targetWallet.nonce += 1;

      const txBase: Omit<ChainTransaction, 'txHash'> = {
        txId: `tx-mint-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        type: 'STRIPE_MINT',
        fromWallet: 'frum1stripe_mint00000000',
        toWallet: targetWallet.walletAddress,
        amountFrum: pack.frumAmount,
        feeBurnedFrum: 0,
        appScopeDomain: 'frumscupper.io',
        memo: `Stripe ${pack.name} (${pack.frumAmount} FRUM for Frumscupper ecosystem)`,
        stripeSessionId: params.sessionId,
        nonce: targetWallet.nonce,
        timestamp: new Date().toISOString(),
      };

      const pendingSandboxSessions = { ...this.state.pendingSandboxSessions };
      delete pendingSandboxSessions[params.sessionId];
      const block = await this.appendSealedBlock({
        bookkeeping: { usedStripeSessionIds: [...this.state.usedStripeSessionIds, params.sessionId], pendingSandboxSessions },
        txs: [txBase],
        nextWallets,
        nextPolicy: this.state.policy,
        nextAppScopes: this.state.appScopes,
        totalSupplyAfter: head.totalSupplyAfter + pack.frumAmount,
        totalBurnedAfter: head.totalBurnedAfter,
      });

      return { block, mintedFrum: pack.frumAmount, alreadyProcessed: false };
    });
  }

  public async spendEcosystemCredits(params: {
    walletAddress: string;
    itemId: string;
    note?: string;
    requestId?: string;
  }): Promise<{ block: ChainBlock; itemTitle: string; spentFrum: number; feeBurnedFrum: number }> {
    await this.init();
    return this.enqueue(async () => {
      const item = ECOSYSTEM_SPEND_CATALOG.find((c) => c.id === params.itemId);
      if (!item) {
        throw new Error('Unknown ecosystem catalog item.');
      }
      if (params.requestId !== undefined) {
        if (!/^[a-z0-9-]{1,80}$/i.test(params.requestId)) throw new Error('Invalid redemption request ID.');
        for (const block of this.state.blocks) {
          const prior = block.transactions.find((tx) => tx.fromWallet === params.walletAddress && tx.spendRequestId === params.requestId);
          if (!prior) continue;
          if (prior.catalogItemId !== item.id) throw new Error('Redemption request belongs to a different item.');
          return { block, itemTitle: item.title, spentFrum: prior.amountFrum + prior.feeBurnedFrum, feeBurnedFrum: prior.feeBurnedFrum };
        }
      }
      const scope = this.state.appScopes.find((s) => s.domain === item.appDomain);
      if (!scope || !scope.active) {
        throw new Error(`App scope "${item.appDomain}" is currently inactive.`);
      }
      if (item.costFrum > scope.maxSpendPerTx) {
        throw new Error(`Spend exceeds ${item.appDomain} per-tx cap.`);
      }

      const nextWallets: Record<string, WalletRecord> = structuredClone(
        this.state.wallets
      );
      const sender = nextWallets[params.walletAddress];
      const treasury = nextWallets[SYSTEM_TREASURY_WALLET];
      if (!sender || !treasury) {
        throw new Error('Wallet state missing.');
      }
      if (sender.frozen) {
        throw new Error('Wallet is frozen by governance.');
      }
      if (sender.balanceFrum < item.costFrum) {
        throw new Error(
          `Insufficient balance: need ${item.costFrum} FRUM, have ${sender.balanceFrum} FRUM.`
        );
      }

      const feeBurnedFrum =
        this.state.policy.feeBps > 0
          ? Math.max(1, Math.floor((item.costFrum * this.state.policy.feeBps) / 10_000))
          : 0;
      const netToTreasury = item.costFrum - feeBurnedFrum;

      sender.balanceFrum -= item.costFrum;
      sender.nonce += 1;
      treasury.balanceFrum += netToTreasury;

      const head = this.state.blocks[this.state.blocks.length - 1];
      const cleanNote = params.note?.trim().slice(0, 80);
      const txBase: Omit<ChainTransaction, 'txHash'> = {
        txId: `tx-spend-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        type: 'ECOSYSTEM_SPEND',
        fromWallet: sender.walletAddress,
        toWallet: treasury.walletAddress,
        amountFrum: netToTreasury,
        feeBurnedFrum,
        appScopeDomain: item.appDomain,
        memo: cleanNote ? `${item.title} (${cleanNote})` : item.title,
        catalogItemId: item.id,
        spendRequestId: params.requestId,
        tailReport: item.id === 'theta0-qmc-priority' ? runTailReport() : undefined,
        nonce: sender.nonce,
        timestamp: new Date().toISOString(),
      };

      const block = await this.appendSealedBlock({
        txs: [txBase],
        nextWallets,
        nextPolicy: this.state.policy,
        nextAppScopes: this.state.appScopes,
        totalSupplyAfter: head.totalSupplyAfter - feeBurnedFrum,
        totalBurnedAfter: head.totalBurnedAfter + feeBurnedFrum,
      });

      return {
        block,
        itemTitle: item.title,
        spentFrum: item.costFrum,
        feeBurnedFrum,
      };
    });
  }

  public async transferBetweenWallets(params: {
    fromWallet: string;
    toWallet: string;
    amountFrum: number;
    memo?: string;
  }): Promise<{ block: ChainBlock; sentFrum: number; feeBurnedFrum: number }> {
    await this.init();
    return this.enqueue(async () => {
      if (!this.state.policy.publicTransfersEnabled) {
        throw new Error('Peer ecosystem transfers are paused by governance.');
      }
      const amt = Math.floor(params.amountFrum);
      if (!Number.isFinite(amt) || amt <= 0 || amt > 50_000) {
        throw new Error('Transfer amount must be an integer between 1 and 50,000 FRUM.');
      }
      if (params.fromWallet === params.toWallet) {
        throw new Error('Cannot transfer to your own wallet.');
      }

      const nextWallets: Record<string, WalletRecord> = structuredClone(
        this.state.wallets
      );
      const sender = nextWallets[params.fromWallet];
      const recipient = nextWallets[params.toWallet];
      if (!sender) throw new Error('Sender wallet not found.');
      if (!recipient) {
        throw new Error('Recipient wallet not found in Frumscupper ecosystem registry.');
      }
      if (sender.frozen || recipient.frozen) {
        throw new Error('One of the participating wallets is frozen by governance.');
      }

      const feeBurnedFrum =
        this.state.policy.feeBps > 0
          ? Math.max(1, Math.floor((amt * this.state.policy.feeBps) / 10_000))
          : 0;
      const totalDebit = amt + feeBurnedFrum;

      if (sender.balanceFrum < totalDebit) {
        throw new Error(
          `Insufficient balance: transfer ${amt} + ${feeBurnedFrum} fee burn = ${totalDebit} FRUM.`
        );
      }

      sender.balanceFrum -= totalDebit;
      sender.nonce += 1;
      recipient.balanceFrum += amt;

      const head = this.state.blocks[this.state.blocks.length - 1];
      const txBase: Omit<ChainTransaction, 'txHash'> = {
        txId: `tx-xfer-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        type: 'WALLET_TRANSFER',
        fromWallet: sender.walletAddress,
        toWallet: recipient.walletAddress,
        amountFrum: amt,
        feeBurnedFrum,
        appScopeDomain: 'frumscupper.io',
        memo: params.memo?.trim().slice(0, 80) || 'Frumscupper ecosystem peer transfer',
        nonce: sender.nonce,
        timestamp: new Date().toISOString(),
      };

      const block = await this.appendSealedBlock({
        txs: [txBase],
        nextWallets,
        nextPolicy: this.state.policy,
        nextAppScopes: this.state.appScopes,
        totalSupplyAfter: head.totalSupplyAfter - feeBurnedFrum,
        totalBurnedAfter: head.totalBurnedAfter + feeBurnedFrum,
      });

      return { block, sentFrum: amt, feeBurnedFrum };
    });
  }

  public async createSignedGovernanceProposal(params: {
    proposer: string;
    actionType: GovernanceActionType;
    payload: Record<string, unknown>;
  }): Promise<SignedGovernanceProposal> {
    await this.init();
    const head = this.state.blocks[this.state.blocks.length - 1];
    const seal = await this.computeLivePinnSsmSeal(this.state.policy);
    const sealCheck = validatePinnSsmSeal(seal, this.state.policy);
    if (!sealCheck.valid) {
      throw new Error(`Governance gate blocked by PINN+SSM: ${sealCheck.reason}`);
    }

    const stateRoot = await this.computeCurrentStateRoot(
      this.state.wallets,
      this.state.policy,
      this.state.appScopes
    );
    const issuedAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 1000 * 60 * 10).toISOString();
    const proposalId = `gov-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const nonce = this.state.governanceNonce;

    let summary = '';
    if (params.actionType === 'UPDATE_POLICY') {
      summary = `Update chain policy (feeBps=${params.payload.feeBps ?? this.state.policy.feeBps}, ρ_max=${params.payload.maxSpectralRadius ?? this.state.policy.maxSpectralRadius})`;
    } else if (params.actionType === 'REGISTER_APP') {
      summary = `Authorize ecosystem app "${String(params.payload.domain ?? '')}"`;
    } else if (params.actionType === 'TOGGLE_APP') {
      summary = `Toggle ecosystem app "${String(params.payload.domain ?? '')}" active=${String(params.payload.active)}`;
    } else if (params.actionType === 'TREASURY_GRANT') {
      summary = `Grant ${Number(params.payload.amountFrum ?? 0)} FRUM from treasury to ${String(params.payload.toWallet ?? '')}`;
    } else if (params.actionType === 'SET_WALLET_FREEZE') {
      summary = `${params.payload.frozen ? 'Freeze' : 'Unfreeze'} wallet ${String(params.payload.walletAddress ?? '')}`;
    }

    const core = {
      proposalId,
      proposer: params.proposer,
      actionType: params.actionType,
      summary,
      payload: params.payload,
      prevBlockHash: head.blockHash,
      stateRoot,
      pinnSsmSeal: seal,
      nonce,
      issuedAt,
      expiresAt,
    };
    const proposalHash = await computeProposalHash(core);
    const signature = this.signHex(proposalHash);

    return {
      ...core,
      proposalHash,
      signature,
      validatorPublicKeyJwk: this.validator.publicKeyJwk,
    };
  }

  public async commitGovernanceProposal(
    proposal: SignedGovernanceProposal
  ): Promise<{ block: ChainBlock; summary: string }> {
    await this.init();
    return this.enqueue(async () => {
      if (this.state.committedProposalIds.includes(proposal.proposalId)) {
        throw new Error('Governance proposal replay rejected: already committed.');
      }
      if (proposal.nonce !== this.state.governanceNonce) {
        throw new Error(
          `Stale governance nonce: expected ${this.state.governanceNonce}, received ${proposal.nonce}.`
        );
      }

      const head = this.state.blocks[this.state.blocks.length - 1];
      const verification = await verifyGovernanceProposal(
        proposal,
        head.blockHash,
        this.state.policy,
        Date.now(),
        this.validator.publicKeyJwk
      );
      if (!verification.valid) {
        throw new Error(verification.reason || 'Governance proposal verification failed.');
      }

      const nextWallets: Record<string, WalletRecord> = structuredClone(
        this.state.wallets
      );
      const nextPolicy: ChainGovernancePolicy = { ...this.state.policy };
      const nextAppScopes: ChainAppScope[] = structuredClone(
        this.state.appScopes
      );

      let txType: ChainTransaction['type'] = 'GOVERNANCE_UPDATE';
      let fromWallet = SYSTEM_TREASURY_WALLET;
      let toWallet = SYSTEM_TREASURY_WALLET;
      let amountFrum = 0;
      let appDomain = 'frumscupper.io';

      if (proposal.actionType === 'UPDATE_POLICY') {
        const p = proposal.payload;
        if (p.feeBps !== undefined) {
          const bps = Number(p.feeBps);
          if (!Number.isInteger(bps) || bps < 0 || bps > 1000) {
            throw new Error('feeBps must be an integer between 0 and 1000 (10%).');
          }
          nextPolicy.feeBps = bps;
        }
        if (p.maxSpectralRadius !== undefined) {
          const rho = Number(p.maxSpectralRadius);
          if (!Number.isFinite(rho) || rho < 0.85 || rho > 0.99) {
            throw new Error('maxSpectralRadius must remain strictly in [0.85, 0.99].');
          }
          nextPolicy.maxSpectralRadius = rho;
        }
        if (typeof p.stripePurchasesEnabled === 'boolean') {
          nextPolicy.stripePurchasesEnabled = p.stripePurchasesEnabled;
        }
        if (typeof p.publicTransfersEnabled === 'boolean') {
          nextPolicy.publicTransfersEnabled = p.publicTransfersEnabled;
        }
      } else if (proposal.actionType === 'REGISTER_APP') {
        const domain = String(proposal.payload.domain ?? '').trim().toLowerCase();
        const name = String(proposal.payload.name ?? '').trim();
        const maxSpend = Math.floor(Number(proposal.payload.maxSpendPerTx ?? 1000));
        if (!/^[a-z0-9.-]{4,80}$/.test(domain) || !domain.includes('.')) {
          throw new Error('Valid domain required (e.g. tools.frumscupper.io).');
        }
        if (!name || name.length > 80) {
          throw new Error('Application name is required (max 80 chars).');
        }
        if (nextAppScopes.some((a) => a.domain === domain)) {
          throw new Error(`App domain "${domain}" is already registered.`);
        }
        nextAppScopes.push({
          id: `app-${Date.now()}`,
          domain,
          name,
          active: true,
          maxSpendPerTx: Math.max(10, Math.min(25_000, maxSpend)),
          addedAt: new Date().toISOString(),
        });
        appDomain = domain;
      } else if (proposal.actionType === 'TOGGLE_APP') {
        const domain = String(proposal.payload.domain ?? '').trim().toLowerCase();
        const target = nextAppScopes.find((a) => a.domain === domain);
        if (!target) throw new Error(`App "${domain}" not found.`);
        target.active = Boolean(proposal.payload.active);
        appDomain = domain;
      } else if (proposal.actionType === 'TREASURY_GRANT') {
        const targetAddr = String(proposal.payload.toWallet ?? '').trim();
        const grantAmt = Math.floor(Number(proposal.payload.amountFrum ?? 0));
        const treasury = nextWallets[SYSTEM_TREASURY_WALLET];
        const recipient = nextWallets[targetAddr];
        if (!recipient) {
          throw new Error('Grant recipient wallet does not exist.');
        }
        if (!Number.isFinite(grantAmt) || grantAmt <= 0 || grantAmt > 10_000) {
          throw new Error('Treasury grant must be between 1 and 10,000 FRUM.');
        }
        if (treasury.balanceFrum < grantAmt) {
          throw new Error('Insufficient genesis treasury reserve for grant.');
        }
        treasury.balanceFrum -= grantAmt;
        treasury.nonce += 1;
        recipient.balanceFrum += grantAmt;
        txType = 'ADMIN_GRANT';
        fromWallet = treasury.walletAddress;
        toWallet = recipient.walletAddress;
        amountFrum = grantAmt;
      } else if (proposal.actionType === 'SET_WALLET_FREEZE') {
        const targetAddr = String(proposal.payload.walletAddress ?? '').trim();
        if (targetAddr === SYSTEM_TREASURY_WALLET) {
          throw new Error('Cannot freeze system governance treasury.');
        }
        const target = nextWallets[targetAddr];
        if (!target) throw new Error('Target wallet not found.');
        target.frozen = Boolean(proposal.payload.frozen);
        toWallet = targetAddr;
      }

      const txBase: Omit<ChainTransaction, 'txHash'> = {
        txId: `tx-gov-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
        type: txType,
        fromWallet,
        toWallet,
        amountFrum,
        feeBurnedFrum: 0,
        appScopeDomain: appDomain,
        memo: proposal.summary,
        nonce: proposal.nonce,
        timestamp: new Date().toISOString(),
      };

      const block = await this.appendSealedBlock({
        bookkeeping: {
          governanceNonce: this.state.governanceNonce + 1,
          committedProposalIds: [...this.state.committedProposalIds, proposal.proposalId],
        },
        txs: [txBase],
        nextWallets,
        nextPolicy,
        nextAppScopes,
        totalSupplyAfter: head.totalSupplyAfter,
        totalBurnedAfter: head.totalBurnedAfter,
      });

      return { block, summary: proposal.summary };
    });
  }

  public async runTamperDetectionProbe(): Promise<{
    cleanAuditValid: boolean;
    tamperDetected: boolean;
    tamperFailures: string[];
  }> {
    await this.init();
    const cleanAudit = await verifyFullChainIntegrity(
      this.state.blocks,
      this.state.policy
    );
    const cloned: ChainBlock[] = structuredClone(this.state.blocks);
    if (cloned.length > 0 && cloned[0].transactions.length > 0) {
      cloned[0].transactions[0].amountFrum += 9999;
    }
    const tamperedAudit = await verifyFullChainIntegrity(
      cloned,
      this.state.policy
    );
    return {
      cleanAuditValid: cleanAudit.valid,
      tamperDetected: !tamperedAudit.valid,
      tamperFailures: tamperedAudit.failures.slice(0, 4),
    };
  }
}
