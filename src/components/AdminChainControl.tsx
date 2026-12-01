import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type {
  ChainAccountRole,
  ChainAppScope,
  ChainAuditReport,
  ChainBlock,
  ChainGovernancePolicy,
  GovernanceActionType,
  SignedGovernanceProposal,
} from '../theta0/blockchain';
import { triggerHaptic } from '../utils/haptics';

interface WalletEntry {
  walletAddress: string;
  username: string;
  role: ChainAccountRole | 'system';
  balanceFrum: number;
  nonce: number;
  frozen: boolean;
}

interface AdminChainState {
  chainId: string;
  headBlock: ChainBlock;
  audit: ChainAuditReport;
  policy: ChainGovernancePolicy;
  appScopes: ChainAppScope[];
  governanceNonce: number;
  validatorFingerprint: string;
  stripeConfigured: boolean;
  stripeWebhookConfigured: boolean;
  wallets: WalletEntry[];
  committedProposalCount: number;
}

interface AdminChainControlProps {
  authToken: string;
  onOpenWalletView: () => void;
}

export const AdminChainControl: React.FC<AdminChainControlProps> = ({
  authToken,
  onOpenWalletView,
}) => {
  const [state, setState] = useState<AdminChainState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Governance Proposal Builder State
  const [actionType, setActionType] =
    useState<GovernanceActionType>('UPDATE_POLICY');
  const [feeBps, setFeeBps] = useState('200');
  const [maxRho, setMaxRho] = useState('0.98');
  const [stripeEnabled, setStripeEnabled] = useState(true);
  const [transfersEnabled, setTransfersEnabled] = useState(true);

  const [newAppDomain, setNewAppDomain] = useState('');
  const [newAppName, setNewAppName] = useState('');
  const [newAppCap, setNewAppCap] = useState('1500');

  const [grantWallet, setGrantWallet] = useState('');
  const [grantAmount, setGrantAmount] = useState('250');

  const [freezeWallet, setFreezeWallet] = useState('');
  const [freezeValue, setFreezeValue] = useState(true);

  const [pendingProposal, setPendingProposal] =
    useState<SignedGovernanceProposal | null>(null);

  const [tamperProbeResult, setTamperProbeResult] = useState<{
    cleanAuditValid: boolean;
    tamperDetected: boolean;
    tamperFailures: string[];
  } | null>(null);

  const loadAdminState = useCallback(async () => {
    try {
      const res = await fetch('/api/chain/admin/state', {
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        setError(err.error || 'Failed to load admin chain state.');
        return;
      }
      const data = (await res.json()) as AdminChainState;
      setState(data);
      setFeeBps(String(data.policy.feeBps));
      setMaxRho(String(data.policy.maxSpectralRadius));
      setStripeEnabled(data.policy.stripePurchasesEnabled);
      setTransfersEnabled(data.policy.publicTransfersEnabled);
      if (!grantWallet && data.wallets.length > 0) {
        const firstNonTreasury = data.wallets.find((w) => w.role !== 'system');
        if (firstNonTreasury) {
          setGrantWallet(firstNonTreasury.walletAddress);
          setFreezeWallet(firstNonTreasury.walletAddress);
        }
      }
    } catch {
      setError('Unable to reach admin chain endpoint.');
    }
  }, [authToken, grantWallet]);

  useEffect(() => {
    void loadAdminState();
  }, [loadAdminState]);

  const buildPayload = (): Record<string, unknown> => {
    if (actionType === 'UPDATE_POLICY') {
      return {
        feeBps: Number(feeBps),
        maxSpectralRadius: Number(maxRho),
        stripePurchasesEnabled: stripeEnabled,
        publicTransfersEnabled: transfersEnabled,
      };
    }
    if (actionType === 'REGISTER_APP') {
      return {
        domain: newAppDomain.trim(),
        name: newAppName.trim(),
        maxSpendPerTx: Number(newAppCap),
      };
    }
    if (actionType === 'TREASURY_GRANT') {
      return {
        toWallet: grantWallet.trim(),
        amountFrum: Number(grantAmount),
      };
    }
    if (actionType === 'SET_WALLET_FREEZE') {
      return {
        walletAddress: freezeWallet.trim(),
        frozen: freezeValue,
      };
    }
    return {};
  };

  const handlePropose = async (
    overrideType?: GovernanceActionType,
    overridePayload?: Record<string, unknown>
  ) => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch('/api/chain/admin/governance/propose', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          actionType: overrideType ?? actionType,
          payload: overridePayload ?? buildPayload(),
        }),
      });
      const data = (await res.json()) as {
        proposal?: SignedGovernanceProposal;
        error?: string;
      };
      if (!res.ok || !data.proposal) {
        setError(data.error || 'Unable to sign governance proposal.');
        triggerHaptic('alert', true);
        return;
      }
      setPendingProposal(data.proposal);
      setNotice(
        `Signed governance proposal ${data.proposal.proposalId} locked to head ${data.proposal.prevBlockHash.slice(0, 12)}…`
      );
      triggerHaptic('tap', true);
    } catch {
      setError('Failed to reach governance propose endpoint.');
    } finally {
      setBusy(false);
    }
  };

  const handleCommit = async () => {
    if (!pendingProposal) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await fetch('/api/chain/admin/governance/commit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ proposal: pendingProposal }),
      });
      const data = (await res.json()) as {
        block?: ChainBlock;
        summary?: string;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Governance block commit rejected.');
        triggerHaptic('alert', true);
        return;
      }
      setNotice(
        `Committed Block #${data.block?.index}: ${data.summary}`
      );
      setPendingProposal(null);
      setNewAppDomain('');
      setNewAppName('');
      triggerHaptic('confirm', true);
      await loadAdminState();
    } catch {
      setError('Failed to commit governance block.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunTamperProbe = async () => {
    setError(null);
    setBusy(true);
    try {
      const res = await fetch('/api/chain/admin/verify-tamper-probe', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) throw new Error('Tamper probe failed.');
      const data = (await res.json()) as {
        cleanAuditValid: boolean;
        tamperDetected: boolean;
        tamperFailures: string[];
      };
      setTamperProbeResult(data);
      triggerHaptic('confirm', true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Tamper probe error.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8" data-testid="admin-chain-control">
      {/* Header & Status */}
      <section className="rounded-lg border border-zinc-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-5">
          <div>
            <p className="text-xs font-medium tracking-widest text-[#1E3A8A] uppercase">
              Admin-Only Governance Module · Ed25519 Signed + PINN/SSM Gated
            </p>
            <h2 className="mt-1 font-serif text-2xl font-semibold text-zinc-950">
              FRUM-CHAIN Protocol &amp; Ecosystem Token Control
            </h2>
            <p className="mt-1 max-w-2xl text-xs leading-relaxed text-zinc-600">
              Manage closed-loop <span className="font-mono">✦ FRUM</span> policy parameters, authorize new Frumscupper ecosystem applications, issue genesis treasury grants, and enforce cryptographic integrity. Public accounts are blocked from these endpoints (`403 Forbidden`).
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onOpenWalletView}
              className="rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
            >
              Open My Public-Overlap Wallet →
            </button>
            <button
              type="button"
              onClick={() => void loadAdminState()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh Chain
            </button>
          </div>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded border border-zinc-200 bg-[#FAFAFA] p-3">
            <p className="text-[11px] text-zinc-500 uppercase">Chain Audit</p>
            <p
              className={`mt-1 font-mono text-sm font-semibold ${
                state?.audit.valid ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {state?.audit.valid ? '● Cryptographically Valid' : 'Check Pending'}
            </p>
            <p className="font-mono text-[11px] text-zinc-500">
              {state?.audit.blockCount ?? 0} sealed blocks
            </p>
          </div>
          <div className="rounded border border-zinc-200 bg-[#FAFAFA] p-3">
            <p className="text-[11px] text-zinc-500 uppercase">Governance Nonce</p>
            <p className="mt-1 font-mono text-lg font-semibold text-zinc-950 tabular-nums">
              #{state?.governanceNonce ?? 1}
            </p>
            <p className="font-mono text-[11px] text-zinc-500">
              {state?.committedProposalCount ?? 0} committed
            </p>
          </div>
          <div className="rounded border border-zinc-200 bg-[#FAFAFA] p-3">
            <p className="text-[11px] text-zinc-500 uppercase">Validator Key</p>
            <p className="mt-1 font-mono text-sm font-semibold text-[#1E3A8A]">
              {state?.validatorFingerprint ?? '—'}
            </p>
            <p className="text-[11px] text-zinc-500">Ed25519 PKCS8</p>
          </div>
          <div className="rounded border border-zinc-200 bg-[#FAFAFA] p-3">
            <p className="text-[11px] text-zinc-500 uppercase">PINN + SSM Gate</p>
            <p className="mt-1 font-mono text-sm font-semibold text-emerald-700 tabular-nums">
              ρ(A)={state?.headBlock.pinnSsmSeal.spectralRadius ?? '—'}
            </p>
            <p className="font-mono text-[11px] text-zinc-500">
              {state?.headBlock.pinnSsmSeal.pinnConvergenceStatus ?? '—'}
            </p>
          </div>
          <div className="rounded border border-zinc-200 bg-[#FAFAFA] p-3">
            <p className="text-[11px] text-zinc-500 uppercase">Stripe Secrets</p>
            <p className="mt-1 font-mono text-xs font-semibold text-zinc-900">
              Key: {state?.stripeConfigured ? 'Set' : 'Sandbox'} · Hook:{' '}
              {state?.stripeWebhookConfigured ? 'Set' : 'Unset'}
            </p>
            <p className="text-[11px] text-zinc-500">Server-only env</p>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {notice}
        </div>
      )}

      {/* 2-Step Cryptographic Governance Proposal Gate */}
      <section className="rounded-lg border border-zinc-200 bg-white p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-100 pb-4">
          <div>
            <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
              2-Step Human-in-the-Loop Cryptographic Gate
            </p>
            <h3 className="mt-1 font-serif text-xl font-semibold text-zinc-950">
              Propose, Sign (Ed25519), &amp; Commit Governance Block
            </h3>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['UPDATE_POLICY', 'Policy & Fees'],
                ['REGISTER_APP', 'Authorize App'],
                ['TREASURY_GRANT', 'Treasury Grant'],
                ['SET_WALLET_FREEZE', 'Wallet Freeze'],
              ] as Array<[GovernanceActionType, string]>
            ).map(([type, label]) => (
              <button
                key={type}
                type="button"
                onClick={() => {
                  setActionType(type);
                  setPendingProposal(null);
                }}
                className={`rounded-md border px-3 py-1.5 text-xs font-medium ${
                  actionType === type
                    ? 'border-[#1E3A8A] bg-[#1E3A8A] text-white'
                    : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 grid gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            {actionType === 'UPDATE_POLICY' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-medium text-zinc-700">
                  Burn Fee (basis points, 200 = 2%)
                  <input
                    type="number"
                    min={0}
                    max={1000}
                    value={feeBps}
                    onChange={(e) => setFeeBps(e.target.value)}
                    className="mt-1 w-full rounded border border-zinc-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
                <label className="text-xs font-medium text-zinc-700">
                  Max SSM <span className="normal-case">ρ(A)</span> Bound (0.85–0.99)
                  <input
                    type="number"
                    step="0.01"
                    min={0.85}
                    max={0.99}
                    value={maxRho}
                    onChange={(e) => setMaxRho(e.target.value)}
                    className="mt-1 w-full rounded border border-zinc-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
                <label className="flex items-center gap-2 text-xs text-zinc-800">
                  <input
                    type="checkbox"
                    checked={stripeEnabled}
                    onChange={(e) => setStripeEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-300"
                  />
                  Stripe Purchases Enabled
                </label>
                <label className="flex items-center gap-2 text-xs text-zinc-800">
                  <input
                    type="checkbox"
                    checked={transfersEnabled}
                    onChange={(e) => setTransfersEnabled(e.target.checked)}
                    className="h-4 w-4 rounded border-zinc-300"
                  />
                  Peer Ecosystem Transfers Enabled
                </label>
              </div>
            )}

            {actionType === 'REGISTER_APP' && (
              <div className="space-y-3">
                <label className="block text-xs font-medium text-zinc-700">
                  Ecosystem App Domain
                  <input
                    type="text"
                    value={newAppDomain}
                    onChange={(e) => setNewAppDomain(e.target.value)}
                    placeholder="e.g. studio.frumscupper.com"
                    className="mt-1 w-full rounded border border-zinc-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="block text-xs font-medium text-zinc-700">
                    Display Name
                    <input
                      type="text"
                      value={newAppName}
                      onChange={(e) => setNewAppName(e.target.value)}
                      placeholder="Frumscupper Studio"
                      className="mt-1 w-full rounded border border-zinc-200 px-3 py-2 text-xs"
                    />
                  </label>
                  <label className="block text-xs font-medium text-zinc-700">
                    Max FRUM / Tx
                    <input
                      type="number"
                      min={10}
                      max={25000}
                      value={newAppCap}
                      onChange={(e) => setNewAppCap(e.target.value)}
                      className="mt-1 w-full rounded border border-zinc-200 px-3 py-2 font-mono text-xs"
                    />
                  </label>
                </div>
              </div>
            )}

            {actionType === 'TREASURY_GRANT' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-zinc-700">
                  Recipient Wallet (frum1...)
                  <input
                    type="text"
                    value={grantWallet}
                    onChange={(e) => setGrantWallet(e.target.value)}
                    placeholder="frum1..."
                    className="mt-1 w-full rounded border border-zinc-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
                <label className="block text-xs font-medium text-zinc-700">
                  Grant Amount (FRUM)
                  <input
                    type="number"
                    min={1}
                    max={10000}
                    value={grantAmount}
                    onChange={(e) => setGrantAmount(e.target.value)}
                    className="mt-1 w-full rounded border border-zinc-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
              </div>
            )}

            {actionType === 'SET_WALLET_FREEZE' && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs font-medium text-zinc-700">
                  Target Wallet (frum1...)
                  <input
                    type="text"
                    value={freezeWallet}
                    onChange={(e) => setFreezeWallet(e.target.value)}
                    placeholder="frum1..."
                    className="mt-1 w-full rounded border border-zinc-200 px-3 py-2 font-mono text-xs"
                  />
                </label>
                <label className="block text-xs font-medium text-zinc-700">
                  Action
                  <select
                    value={freezeValue ? 'freeze' : 'unfreeze'}
                    onChange={(e) => setFreezeValue(e.target.value === 'freeze')}
                    className="mt-1 w-full rounded border border-zinc-200 bg-white px-3 py-2 text-xs"
                  >
                    <option value="freeze">Freeze Wallet</option>
                    <option value="unfreeze">Unfreeze Wallet</option>
                  </select>
                </label>
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handlePropose()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#1E3A8A]/90 disabled:opacity-60"
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              1. Generate Signed Governance Proposal
            </button>
          </div>

          <div className="rounded-lg border border-zinc-200 bg-[#FAFAFA] p-4 lg:col-span-6">
            <p className="text-xs font-medium text-zinc-700 uppercase">
              Cryptographic Gate Verification Payload
            </p>
            {!pendingProposal ? (
              <p className="mt-2 text-xs text-zinc-500">
                Generate a signed proposal on the left. Theta-0 verifies live PINN ODE convergence and contractive SSM ρ(A), locks the proposal to the current block hash, and signs the digest with the Ed25519 validator key.
              </p>
            ) : (
              <div className="mt-3 space-y-2 text-xs" data-testid="pending-gov-proposal">
                <p className="font-medium text-zinc-950">{pendingProposal.summary}</p>
                <div className="space-y-1 rounded border border-zinc-200 bg-white p-2.5 font-mono text-[11px] text-zinc-700">
                  <div>id: {pendingProposal.proposalId}</div>
                  <div>prevHash: {pendingProposal.prevBlockHash.slice(0, 24)}…</div>
                  <div>stateRoot: {pendingProposal.stateRoot.slice(0, 24)}…</div>
                  <div>
                    PINN/SSM: ρ={pendingProposal.pinnSsmSeal.spectralRadius} ·{' '}
                    {pendingProposal.pinnSsmSeal.pinnConvergenceStatus} · ODE{' '}
                    {pendingProposal.pinnSsmSeal.pinnOdeResidual}
                  </div>
                  <div>ed25519: {pendingProposal.signature.slice(0, 32)}…</div>
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCommit()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-emerald-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    2. Commit Signed Governance Block
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingProposal(null)}
                    className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-700"
                  >
                    Discard
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Registered Apps, Wallets & Tamper Probe */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-lg border border-zinc-200 bg-white p-6 lg:col-span-7">
          <h3 className="font-serif text-xl font-semibold text-zinc-950">
            Ecosystem Wallet Registry
          </h3>
          <p className="mt-1 text-xs text-zinc-500">
            Click a wallet address to populate Treasury Grant or Freeze controls above.
          </p>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-zinc-200 text-zinc-500">
                  <th className="py-2 pr-3 font-medium">Account</th>
                  <th className="py-2 pr-3 font-medium">Role</th>
                  <th className="py-2 pr-3 font-medium">Balance</th>
                  <th className="py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 tabular-nums">
                {(state?.wallets ?? []).map((w) => (
                  <tr key={w.walletAddress}>
                    <td className="py-2 pr-3">
                      <button
                        type="button"
                        onClick={() => {
                          setGrantWallet(w.walletAddress);
                          setFreezeWallet(w.walletAddress);
                        }}
                        className="text-left hover:text-[#1E3A8A]"
                      >
                        <div className="font-medium text-zinc-950">{w.username}</div>
                        <div className="font-mono text-[11px] text-zinc-500">
                          {w.walletAddress}
                        </div>
                      </button>
                    </td>
                    <td className="py-2 pr-3 font-mono text-zinc-700">{w.role}</td>
                    <td className="py-2 pr-3 font-mono font-semibold text-zinc-950">
                      {w.balanceFrum.toLocaleString()} FRUM
                    </td>
                    <td className="py-2 font-mono">
                      {w.frozen ? (
                        <span className="inline-flex items-center gap-1 text-red-700">
                          <Lock className="h-3 w-3" aria-hidden="true" />
                          Frozen
                        </span>
                      ) : (
                        <span className="text-emerald-700">Active (n={w.nonce})</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-lg border border-zinc-200 bg-white p-6 lg:col-span-5">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="font-serif text-xl font-semibold text-zinc-950">
                Tamper-Detection Self-Test
              </h3>
              <p className="mt-1 text-xs text-zinc-500">
                Verifies an isolated in-memory clone detects single-field historical mutation across Merkle, SHA-256, Ed25519, and supply invariants.
              </p>
            </div>
            <ShieldAlert className="h-5 w-5 shrink-0 text-[#1E3A8A]" aria-hidden="true" />
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRunTamperProbe()}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-[#FAFAFA] px-3.5 py-2 text-xs font-medium text-zinc-900 hover:border-[#1E3A8A]"
          >
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Run Cryptographic Tamper Probe
          </button>

          {tamperProbeResult && (
            <div className="mt-4 rounded border border-zinc-200 bg-[#FAFAFA] p-3 font-mono text-[11px] space-y-1.5">
              <div className="text-emerald-700">
                Clean chain valid: {String(tamperProbeResult.cleanAuditValid)}
              </div>
              <div className="text-[#1E3A8A] font-semibold">
                Tampered block rejected: {String(tamperProbeResult.tamperDetected)}
              </div>
              {tamperProbeResult.tamperFailures.map((f, idx) => (
                <div key={idx} className="text-red-700">
                  • {f}
                </div>
              ))}
            </div>
          )}

          <div className="mt-6 border-t border-zinc-100 pt-4">
            <h4 className="text-xs font-medium text-zinc-700 uppercase">
              Ecosystem App Scopes
            </h4>
            <div className="mt-2 space-y-2">
              {(state?.appScopes ?? []).map((app) => (
                <div
                  key={app.id}
                  className="flex items-center justify-between gap-2 rounded border border-zinc-100 bg-[#FAFAFA] px-3 py-2 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-zinc-900 truncate">{app.domain}</div>
                    <div className="text-[11px] text-zinc-500">{app.name}</div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handlePropose('TOGGLE_APP', {
                        domain: app.domain,
                        active: !app.active,
                      })
                    }
                    className="shrink-0 rounded border border-zinc-200 bg-white px-2.5 py-1 font-mono text-[11px] text-zinc-800 hover:border-[#1E3A8A]"
                  >
                    {app.active ? 'Propose Pause' : 'Propose Enable'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
