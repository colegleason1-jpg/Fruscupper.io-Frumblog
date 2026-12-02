import type { TailReport } from './tailReport';

export type ChainAccountRole = 'admin' | 'public';

export type ChainTxType =
  | 'GENESIS_RESERVE'
  | 'STRIPE_MINT'
  | 'ADMIN_GRANT'
  | 'ECOSYSTEM_SPEND'
  | 'WALLET_TRANSFER'
  | 'GOVERNANCE_UPDATE'
  | 'RESERVE_BURN';

export interface FrumCreditPack {
  id: string;
  name: string;
  frumAmount: number;
  usdCents: number;
  description: string;
}

export interface EcosystemSpendItem {
  id: string;
  appDomain: string;
  title: string;
  costFrum: number;
  description: string;
}

export interface ChainAppScope {
  id: string;
  domain: string;
  name: string;
  active: boolean;
  maxSpendPerTx: number;
  addedAt: string;
}

export interface ChainGovernancePolicy {
  feeBps: number; // Basis points burned on ecosystem spends & transfers (e.g. 200 = 2.00%)
  maxSpectralRadius: number; // Strict SSM contractive ceiling (< 1.0)
  maxPinnOdeResidual: number; // Maximum allowed PINN analytical ODE residual
  requirePinnConverged: boolean;
  stripePurchasesEnabled: boolean;
  publicTransfersEnabled: boolean;
  maxSingleMintFrum: number;
}

export interface PinnSsmBlockSeal {
  spectralRadius: number;
  knowledgeDensityK: number;
  queueLoadQ: number;
  tailLatencyMsL: number;
  operationalNpvV: number;
  pinnConvergenceStatus: 'Converged' | 'Converging' | 'Underfitted';
  pinnFinalLoss: number;
  pinnOdeResidual: number;
  pinnBoundaryError: number;
  qmcP90RiskPts: number;
  policyHash: string;
}

export interface ChainTransaction {
  txId: string;
  type: ChainTxType;
  fromWallet: string;
  toWallet: string;
  amountFrum: number;
  feeBurnedFrum: number;
  appScopeDomain: string;
  memo: string;
  stripeSessionId?: string;
  spendRequestId?: string;
  catalogItemId?: string;
  tailReport?: TailReport;
  nonce: number;
  timestamp: string;
  txHash: string;
}

export interface Ed25519PublicJwk {
  kty: string;
  crv: string;
  x: string;
}

export interface ChainBlock {
  index: number;
  timestamp: string;
  prevHash: string;
  merkleRoot: string;
  stateRoot: string;
  totalSupplyAfter: number;
  totalBurnedAfter: number;
  transactions: ChainTransaction[];
  pinnSsmSeal: PinnSsmBlockSeal;
  validatorFingerprint: string;
  validatorPublicKeyJwk: Ed25519PublicJwk;
  signature: string;
  blockHash: string;
}

export type GovernanceActionType =
  | 'UPDATE_POLICY'
  | 'REGISTER_APP'
  | 'TOGGLE_APP'
  | 'TREASURY_GRANT'
  | 'SET_WALLET_FREEZE';

export interface SignedGovernanceProposal {
  proposalId: string;
  proposer: string;
  actionType: GovernanceActionType;
  summary: string;
  payload: Record<string, unknown>;
  prevBlockHash: string;
  stateRoot: string;
  pinnSsmSeal: PinnSsmBlockSeal;
  nonce: number;
  issuedAt: string;
  expiresAt: string;
  proposalHash: string;
  signature: string;
  validatorPublicKeyJwk: Ed25519PublicJwk;
}

export interface ChainAuditReport {
  valid: boolean;
  blockCount: number;
  totalSupplyFrum: number;
  totalBurnedFrum: number;
  ledgerAccountSumFrum: number;
  supplyConserved: boolean;
  brokenBlockIndex: number | null;
  checks: {
    hashChain: boolean;
    merkleTrees: boolean;
    ed25519Signatures: boolean;
    pinnSsmSeals: boolean;
    supplyConservation: boolean;
  };
  failures: string[];
  verifiedAt: string;
}

export const SYSTEM_TREASURY_WALLET = 'frum1treasury000000000000';
export const SYSTEM_BURN_WALLET = 'frum1burn0000000000000000';
export const GENESIS_RESERVE_FRUM = 100_000;

export const FRUM_TOKEN_SPEC = {
  symbol: 'FRUM',
  displayName: 'Frumscupper Credits (✦ FRUM)',
  model: 'closed-loop-utility',
  description:
    'Non-speculative digital utility credits (analogous to Telegram Stars) redeemable exclusively across www.frumscupper.com, frumscupper.io, and admin-authorized Frumscupper ecosystem applications.',
} as const;

export const FRUM_CREDIT_PACKS: readonly FrumCreditPack[] = [
  {
    id: 'starter-100',
    name: 'Starter Pack',
    frumAmount: 100,
    usdCents: 500,
    description: '100 ✦ FRUM utility credits for dispatches & Theta-0 runs.',
  },
  {
    id: 'builder-500',
    name: 'Builder Pack',
    frumAmount: 500,
    usdCents: 2000,
    description: '500 ✦ FRUM credits for www.frumscupper.com compute passes.',
  },
  {
    id: 'scale-2000',
    name: 'Ecosystem Scale Pack',
    frumAmount: 2000,
    usdCents: 7500,
    description: '2,000 ✦ FRUM credits for high-draw QMC sweeps & app slots.',
  },
];

export const ECOSYSTEM_SPEND_CATALOG: readonly EcosystemSpendItem[] = [
  {
    id: 'frumscupper-com-pass',
    appDomain: 'www.frumscupper.com',
    title: 'www.frumscupper.com Priority Compute Pass',
    costFrum: 25,
    description: 'Redeem inside your Telegram-authenticated www.frumscupper.com workspace.',
  },
  {
    id: 'theta0-qmc-priority',
    appDomain: 'frumscupper.io',
    title: 'Theta-0 10,000-Draw QMC Tail Run',
    costFrum: 10,
    description: 'Sponsor an audited Halton QMC + Student-t copula stress report on frumscupper.io.',
  },
  {
    id: 'dispatch-endorsement',
    appDomain: 'frumscupper.io',
    title: 'Dispatch Technical Endorsement',
    costFrum: 5,
    description: 'Attest and support public research distillations on frumscupper.io.',
  },
  {
    id: 'hf-distiller-slot',
    appDomain: 'apps.frumscupper.io',
    title: 'Frumscupper Distiller App Slot',
    costFrum: 15,
    description: 'Utility credit slot for downstream Hugging Face / ecosystem tools.',
  },
];

export const DEFAULT_CHAIN_POLICY: ChainGovernancePolicy = {
  feeBps: 200, // 2% protocol stabilization burn
  maxSpectralRadius: 0.98,
  maxPinnOdeResidual: 0.05,
  requirePinnConverged: true,
  stripePurchasesEnabled: true,
  publicTransfersEnabled: true,
  maxSingleMintFrum: 25_000,
};

export const DEFAULT_APP_SCOPES: ChainAppScope[] = [
  {
    id: 'app-frumscupper-com',
    domain: 'www.frumscupper.com',
    name: 'Frumscupper AI Platform (Telegram OAuth)',
    active: true,
    maxSpendPerTx: 5000,
    addedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'app-frumscupper-io',
    domain: 'frumscupper.io',
    name: 'frumscupper.io Distillation & Theta-0 Hub',
    active: true,
    maxSpendPerTx: 2500,
    addedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'app-frumscupper-apps',
    domain: 'apps.frumscupper.io',
    name: 'Frumscupper Ecosystem Applications',
    active: true,
    maxSpendPerTx: 2500,
    addedAt: '2026-12-01T00:00:00.000Z',
  },
];

/**
 * Deterministic canonical JSON serialization with sorted object keys.
 */
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(',')}]`;
  }
  const obj = value as Record<string, unknown>;
  const keys = Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort();
  return `{${keys
    .map((k) => `${JSON.stringify(k)}:${canonicalStringify(obj[k])}`)
    .join(',')}}`;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0');
  }
  return out;
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.trim();
  if (clean.length % 2 !== 0 || !/^[0-9a-fA-F]*$/.test(clean)) {
    return new Uint8Array(0);
  }
  const bytes = new Uint8Array(clean.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

export async function computeTransactionHash(
  tx: Omit<ChainTransaction, 'txHash'>
): Promise<string> {
  return sha256Hex(`FRUM_TX_V1:${canonicalStringify(tx)}`);
}

export async function computeMerkleRoot(txHashes: string[]): Promise<string> {
  if (txHashes.length === 0) {
    return sha256Hex('FRUM_EMPTY_MERKLE_V1');
  }
  let level = await Promise.all(
    txHashes.map((h) => sha256Hex(`LEAF:${h}`))
  );
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : left;
      next.push(await sha256Hex(`NODE:${left}:${right}`));
    }
    level = next;
  }
  return level[0];
}

export async function computeBlockHash(params: {
  index: number;
  timestamp: string;
  prevHash: string;
  merkleRoot: string;
  stateRoot: string;
  totalSupplyAfter: number;
  totalBurnedAfter: number;
  pinnSsmSeal: PinnSsmBlockSeal;
  validatorFingerprint: string;
}): Promise<string> {
  return sha256Hex(`FRUM_BLOCK_V1:${canonicalStringify(params)}`);
}

export async function computeProposalHash(params: {
  proposalId: string;
  proposer: string;
  actionType: GovernanceActionType;
  summary: string;
  payload: Record<string, unknown>;
  prevBlockHash: string;
  stateRoot: string;
  pinnSsmSeal: PinnSsmBlockSeal;
  nonce: number;
  issuedAt: string;
  expiresAt: string;
}): Promise<string> {
  return sha256Hex(`FRUM_GOV_PROPOSAL_V1:${canonicalStringify(params)}`);
}

export function validatePinnSsmSeal(
  seal: PinnSsmBlockSeal,
  policy: ChainGovernancePolicy = DEFAULT_CHAIN_POLICY
): { valid: boolean; reason?: string } {
  if (!(seal.spectralRadius > 0 && seal.spectralRadius < policy.maxSpectralRadius)) {
    return {
      valid: false,
      reason: `SSM spectral radius ρ(A)=${seal.spectralRadius} violates contractive bound < ${policy.maxSpectralRadius}.`,
    };
  }
  if (policy.requirePinnConverged && seal.pinnConvergenceStatus !== 'Converged') {
    return {
      valid: false,
      reason: `PINN convergence status is ${seal.pinnConvergenceStatus}; Converged required.`,
    };
  }
  if (seal.pinnBoundaryError > 1e-6) {
    return {
      valid: false,
      reason: `PINN hard boundary error |ŷ(0)|=${seal.pinnBoundaryError} exceeds 1e-6.`,
    };
  }
  if (seal.pinnOdeResidual > policy.maxPinnOdeResidual) {
    return {
      valid: false,
      reason: `PINN ODE residual ${seal.pinnOdeResidual} exceeds policy cap ${policy.maxPinnOdeResidual}.`,
    };
  }
  if (!Number.isFinite(seal.qmcP90RiskPts) || seal.qmcP90RiskPts <= 0) {
    return {
      valid: false,
      reason: 'Invalid QMC P90 tail metric on seal.',
    };
  }
  return { valid: true };
}

export async function verifyEd25519SignatureHex(
  publicKeyJwk: Ed25519PublicJwk,
  message: string,
  signatureHex: string
): Promise<boolean> {
  try {
    const sigBytes = hexToBytes(signatureHex);
    if (sigBytes.length !== 64) return false;
    const key = await globalThis.crypto.subtle.importKey(
      'jwk',
      {
        kty: publicKeyJwk.kty,
        crv: publicKeyJwk.crv,
        x: publicKeyJwk.x,
      },
      { name: 'Ed25519' },
      false,
      ['verify']
    );
    const data = new TextEncoder().encode(message);
    return await globalThis.crypto.subtle.verify(
      'Ed25519',
      key,
      sigBytes as Uint8Array<ArrayBuffer>,
      data
    );
  } catch (error) {
    if (error instanceof Error && error.name === 'NotSupportedError') {
      throw new Error('This browser cannot verify Ed25519 signatures. Open the explorer in a browser that supports Ed25519 to complete the audit.');
    }
    return false;
  }
}

export function validatorKeysMatch(
  a: Ed25519PublicJwk,
  b: Ed25519PublicJwk
): boolean {
  return a.kty === b.kty && a.crv === b.crv && a.x === b.x;
}

export async function verifyGovernanceProposal(
  proposal: SignedGovernanceProposal,
  expectedPrevHash: string,
  policy: ChainGovernancePolicy = DEFAULT_CHAIN_POLICY,
  nowMs = Date.now(),
  expectedValidatorPublicKeyJwk?: Ed25519PublicJwk
): Promise<{ valid: boolean; reason?: string }> {
  if (
    expectedValidatorPublicKeyJwk &&
    !validatorKeysMatch(proposal.validatorPublicKeyJwk, expectedValidatorPublicKeyJwk)
  ) {
    return {
      valid: false,
      reason: 'Governance proposal signed by unauthorized validator key.',
    };
  }
  if (proposal.prevBlockHash !== expectedPrevHash) {
    return {
      valid: false,
      reason: 'Stale governance proposal: chain head moved since proposal was signed.',
    };
  }
  const expiresMs = Date.parse(proposal.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs < nowMs) {
    return { valid: false, reason: 'Governance proposal signature expired.' };
  }
  const sealCheck = validatePinnSsmSeal(proposal.pinnSsmSeal, policy);
  if (!sealCheck.valid) {
    return sealCheck;
  }
  const recomputedHash = await computeProposalHash({
    proposalId: proposal.proposalId,
    proposer: proposal.proposer,
    actionType: proposal.actionType,
    summary: proposal.summary,
    payload: proposal.payload,
    prevBlockHash: proposal.prevBlockHash,
    stateRoot: proposal.stateRoot,
    pinnSsmSeal: proposal.pinnSsmSeal,
    nonce: proposal.nonce,
    issuedAt: proposal.issuedAt,
    expiresAt: proposal.expiresAt,
  });
  if (recomputedHash !== proposal.proposalHash) {
    return { valid: false, reason: 'Governance proposal hash mismatch.' };
  }
  const sigOk = await verifyEd25519SignatureHex(
    proposal.validatorPublicKeyJwk,
    proposal.proposalHash,
    proposal.signature
  );
  if (!sigOk) {
    return { valid: false, reason: 'Invalid Ed25519 governance signature.' };
  }
  return { valid: true };
}

/**
 * Verifies every block on FRUM-CHAIN end-to-end:
 * 1. SHA-256 previous hash linkage
 * 2. Transaction canonical hashes + Binary Merkle tree root
 * 3. Block header SHA-256 hash
 * 4. Ed25519 validator signature over blockHash
 * 5. Theta-0 PINN + SSM contractive stability seal
 * 6. Strict closed-loop supply conservation across all wallets
 */
export async function verifyFullChainIntegrity(
  blocks: ChainBlock[],
  policy: ChainGovernancePolicy = DEFAULT_CHAIN_POLICY,
  expectedValidatorPublicKeyJwk?: Ed25519PublicJwk
): Promise<ChainAuditReport> {
  const failures: string[] = [];
  let brokenBlockIndex: number | null = null;
  let hashChainOk = true;
  let merkleOk = true;
  let signaturesOk = true;
  let sealsOk = true;
  let supplyOk = true;

  const balances = new Map<string, number>();
  let runningMinted = 0;
  let runningBurned = 0;

  if (blocks.length === 0) {
    return {
      valid: false,
      blockCount: 0,
      totalSupplyFrum: 0,
      totalBurnedFrum: 0,
      ledgerAccountSumFrum: 0,
      supplyConserved: false,
      brokenBlockIndex: 0,
      checks: {
        hashChain: false,
        merkleTrees: false,
        ed25519Signatures: false,
        pinnSsmSeals: false,
        supplyConservation: false,
      },
      failures: ['Chain contains zero blocks.'],
      verifiedAt: new Date().toISOString(),
    };
  }

  const authoritativeKey =
    expectedValidatorPublicKeyJwk ?? blocks[0].validatorPublicKeyJwk;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];
    if (block.index !== i) {
      hashChainOk = false;
      brokenBlockIndex ??= i;
      failures.push(`Block #${i} has mismatched index ${block.index}.`);
    }

    const expectedPrev = i === 0 ? '0'.repeat(64) : blocks[i - 1].blockHash;
    if (block.prevHash !== expectedPrev) {
      hashChainOk = false;
      brokenBlockIndex ??= i;
      failures.push(`Block #${i} prevHash does not match block #${i - 1} hash.`);
    }

    // Check individual tx hashes + replay balance conservation
    const txHashes: string[] = [];
    for (const tx of block.transactions) {
      const { txHash, ...withoutHash } = tx;
      const recomputedTxHash = await computeTransactionHash(withoutHash);
      if (recomputedTxHash !== txHash) {
        merkleOk = false;
        brokenBlockIndex ??= i;
        failures.push(`Block #${i} tx ${tx.txId} hash tampered.`);
      }
      txHashes.push(txHash);

      if (tx.amountFrum < 0 || tx.feeBurnedFrum < 0) {
        supplyOk = false;
        brokenBlockIndex ??= i;
        failures.push(`Block #${i} tx ${tx.txId} has negative amount.`);
      }

      if (tx.type === 'GENESIS_RESERVE' || tx.type === 'STRIPE_MINT') {
        runningMinted += tx.amountFrum;
        balances.set(tx.toWallet, (balances.get(tx.toWallet) ?? 0) + tx.amountFrum);
      } else if (
        tx.type === 'ECOSYSTEM_SPEND' ||
        tx.type === 'WALLET_TRANSFER' ||
        tx.type === 'ADMIN_GRANT'
      ) {
        const senderBal = balances.get(tx.fromWallet) ?? 0;
        const totalDebit = tx.amountFrum + tx.feeBurnedFrum;
        if (senderBal < totalDebit) {
          supplyOk = false;
          brokenBlockIndex ??= i;
          failures.push(
            `Block #${i} tx ${tx.txId} overdraws wallet ${tx.fromWallet}.`
          );
        }
        balances.set(tx.fromWallet, senderBal - totalDebit);
        if (tx.type === 'ECOSYSTEM_SPEND') {
          // Ecosystem spends route feeBurned to burn and remaining net credits to treasury/burn sink
          runningBurned += tx.feeBurnedFrum;
          balances.set(
            tx.toWallet,
            (balances.get(tx.toWallet) ?? 0) + tx.amountFrum
          );
        } else {
          runningBurned += tx.feeBurnedFrum;
          balances.set(
            tx.toWallet,
            (balances.get(tx.toWallet) ?? 0) + tx.amountFrum
          );
        }
      } else if (tx.type === 'RESERVE_BURN') {
        const senderBal = balances.get(tx.fromWallet) ?? 0;
        if (senderBal < tx.amountFrum) {
          supplyOk = false;
          brokenBlockIndex ??= i;
          failures.push(`Block #${i} reserve burn exceeds balance.`);
        }
        balances.set(tx.fromWallet, senderBal - tx.amountFrum);
        runningBurned += tx.amountFrum;
      }
    }

    const recomputedMerkle = await computeMerkleRoot(txHashes);
    if (recomputedMerkle !== block.merkleRoot) {
      merkleOk = false;
      brokenBlockIndex ??= i;
      failures.push(`Block #${i} Merkle root mismatch.`);
    }

    const recomputedBlockHash = await computeBlockHash({
      index: block.index,
      timestamp: block.timestamp,
      prevHash: block.prevHash,
      merkleRoot: block.merkleRoot,
      stateRoot: block.stateRoot,
      totalSupplyAfter: block.totalSupplyAfter,
      totalBurnedAfter: block.totalBurnedAfter,
      pinnSsmSeal: block.pinnSsmSeal,
      validatorFingerprint: block.validatorFingerprint,
    });
    if (recomputedBlockHash !== block.blockHash) {
      hashChainOk = false;
      brokenBlockIndex ??= i;
      failures.push(`Block #${i} header blockHash mismatch.`);
    }

    const sealCheck = validatePinnSsmSeal(block.pinnSsmSeal, policy);
    if (!sealCheck.valid) {
      sealsOk = false;
      brokenBlockIndex ??= i;
      failures.push(`Block #${i} PINN/SSM seal violation: ${sealCheck.reason}`);
    }

    if (!validatorKeysMatch(block.validatorPublicKeyJwk, authoritativeKey)) {
      signaturesOk = false;
      brokenBlockIndex ??= i;
      failures.push(`Block #${i} signed by non-authoritative validator key.`);
    }

    const sigOk = await verifyEd25519SignatureHex(
      block.validatorPublicKeyJwk,
      block.blockHash,
      block.signature
    );
    if (!sigOk) {
      signaturesOk = false;
      brokenBlockIndex ??= i;
      failures.push(`Block #${i} Ed25519 validator signature failed.`);
    }

    const expectedCirculating = runningMinted - runningBurned;
    if (
      block.totalSupplyAfter !== expectedCirculating ||
      block.totalBurnedAfter !== runningBurned
    ) {
      supplyOk = false;
      brokenBlockIndex ??= i;
      failures.push(
        `Block #${i} supply conservation mismatch (expected ${expectedCirculating}, got ${block.totalSupplyAfter}).`
      );
    }
  }

  let ledgerSum = 0;
  for (const val of balances.values()) {
    ledgerSum += val;
  }
  const head = blocks[blocks.length - 1];
  const supplyConserved =
    supplyOk && ledgerSum === head.totalSupplyAfter;
  if (!supplyConserved && supplyOk) {
    failures.push(
      `Final wallet sum (${ledgerSum}) differs from head circulating supply (${head.totalSupplyAfter}).`
    );
  }

  return {
    valid:
      hashChainOk &&
      merkleOk &&
      signaturesOk &&
      sealsOk &&
      supplyConserved &&
      failures.length === 0,
    blockCount: blocks.length,
    totalSupplyFrum: head.totalSupplyAfter,
    totalBurnedFrum: head.totalBurnedAfter,
    ledgerAccountSumFrum: ledgerSum,
    supplyConserved,
    brokenBlockIndex,
    checks: {
      hashChain: hashChainOk,
      merkleTrees: merkleOk,
      ed25519Signatures: signaturesOk,
      pinnSsmSeals: sealsOk,
      supplyConservation: supplyConserved,
    },
    failures,
    verifiedAt: new Date().toISOString(),
  };
}
