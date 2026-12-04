import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Check,
  CreditCard,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import {
  FRUM_TOKEN_SPEC,
  verifyFullChainIntegrity,
  type ChainAccountRole,
  type ChainAppScope,
  type ChainAuditReport,
  type ChainBlock,
  type ChainGovernancePolicy,
  type ChainTransaction,
  type EcosystemSpendItem,
  type Ed25519PublicJwk,
  type FrumCreditPack,
} from '../theta0/blockchain';
import { triggerHaptic } from '../utils/haptics';

interface ChainOverviewResponse {
  chainId: string;
  blockCount: number;
  headHash: string;
  headIndex: number;
  totalSupplyFrum: number;
  totalBurnedFrum: number;
  treasuryBalanceFrum: number;
  validatorFingerprint: string;
  validatorPublicKeyJwk?: Ed25519PublicJwk;
  policy: ChainGovernancePolicy;
  appScopes: ChainAppScope[];
  packs: FrumCreditPack[];
  spendCatalog: EcosystemSpendItem[];
  stripeConfigured: boolean;
  paymentMode: 'stripe' | 'preview-sandbox' | 'unavailable';
  recentBlocks: ChainBlock[];
}

interface WalletResponse {
  wallet: {
    walletAddress: string;
    username: string;
    role: ChainAccountRole | 'system';
    balanceFrum: number;
    nonce: number;
    frozen: boolean;
  } | null;
  recentTransactions: Array<ChainTransaction & { blockIndex: number }>;
  role: ChainAccountRole;
  username: string;
}

interface ChainWalletViewProps {
  authToken: string | null;
  authUser: string | null;
  authRole: ChainAccountRole | null;
  pendingStripeReturn: { sessionId: string; packId: string } | null;
  onClearStripeReturn: () => void;
  onOpenAuth: (mode: ChainAccountRole) => void;
  onOpenAdminControl: () => void;
  onSignOut?: () => void;
}

export const ChainWalletView: React.FC<ChainWalletViewProps> = ({
  authToken,
  authUser,
  authRole,
  pendingStripeReturn,
  onClearStripeReturn,
  onOpenAuth,
  onOpenAdminControl,
  onSignOut,
}) => {
  const [overview, setOverview] = useState<ChainOverviewResponse | null>(null);
  const [walletData, setWalletData] = useState<WalletResponse | null>(null);
  const [auditReport, setAuditReport] = useState<ChainAuditReport | null>(null);
  const [verifyingClient, setVerifyingClient] = useState(false);

  const spendRequests = useRef(new Map<string, string>());
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Pending preview sandbox checkout (only active when STRIPE_SECRET_KEY is not set in dev)
  const [sandboxSession, setSandboxSession] = useState<{
    sessionId: string;
    packId: string;
    frumAmount: number;
    usdCents: number;
  } | null>(null);

  // Transfer form
  const [transferTo, setTransferTo] = useState('');
  const [transferAmount, setTransferAmount] = useState('15');
  const [transferMemo, setTransferMemo] = useState('');

  const refreshData = useCallback(async () => {
    try {
      const ovRes = await fetch('/api/chain/overview');
      if (ovRes.ok) {
        setOverview((await ovRes.json()) as ChainOverviewResponse);
      }
      if (authToken) {
        const wRes = await fetch('/api/chain/wallet', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (wRes.ok) {
          setWalletData((await wRes.json()) as WalletResponse);
        }
      } else {
        setWalletData(null);
      }
    } catch {
      // Transient fetch failure
    }
  }, [authToken]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  // Complete live Stripe redirect return when user lands back with ?stripe_session_id=
  useEffect(() => {
    if (!authToken || !pendingStripeReturn) return;
    const verifyReturnedSession = async () => {
      setBusyAction('verify-stripe');
      setError(null);
      try {
        const res = await fetch('/api/payments/stripe/verify-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(pendingStripeReturn),
        });
        const data = (await res.json()) as {
          mintedFrum?: number;
          alreadyProcessed?: boolean;
          block?: ChainBlock;
          error?: string;
        };
        if (!res.ok) {
          setError(data.error || 'Stripe verification failed.');
        } else if (data.alreadyProcessed) {
          setNotice('Stripe purchase was already verified and sealed on FRUM-CHAIN.');
        } else {
          setNotice(
            `Stripe verified: minted ${data.mintedFrum} FRUM in sealed block #${data.block?.index}.`
          );
          triggerHaptic('confirm', true);
          await refreshData();
        }
      } catch {
        setError('Unable to verify returned Stripe session.');
      } finally {
        setBusyAction(null);
        onClearStripeReturn();
      }
    };
    void verifyReturnedSession();
  }, [authToken, pendingStripeReturn, onClearStripeReturn, refreshData]);

  const handleBrowserVerify = async () => {
    setVerifyingClient(true);
    setError(null);
    setAuditReport(null);
    try {
      if (!globalThis.crypto?.subtle) throw new Error('Browser verification requires WebCrypto in a secure context.');
      const res = await fetch('/api/chain/blocks');
      if (!res.ok) throw new Error('Unable to fetch ledger blocks.');
      const data = (await res.json()) as { blocks: ChainBlock[] };
      const report = await verifyFullChainIntegrity(
        data.blocks,
        overview?.policy,
        overview?.validatorPublicKeyJwk
      );
      setAuditReport(report);
      triggerHaptic(report.valid ? 'confirm' : 'alert', true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Browser cryptographic verification failed.'
      );
    } finally {
      setVerifyingClient(false);
    }
  };

  const handleStartStripePurchase = async (pack: FrumCreditPack) => {
    if (!authToken) {
      onOpenAuth('public');
      return;
    }
    setError(null);
    setNotice(null);
    setBusyAction(`buy-${pack.id}`);
    try {
      const res = await fetch('/api/payments/stripe/checkout', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ packId: pack.id }),
      });
      const data = (await res.json()) as {
        mode?: 'stripe' | 'preview-sandbox';
        checkoutUrl?: string;
        sessionId?: string;
        packId?: string;
        frumAmount?: number;
        usdCents?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Unable to initiate Stripe purchase.');
        triggerHaptic('alert', true);
        return;
      }
      if (data.mode === 'stripe' && data.checkoutUrl) {
        window.location.assign(data.checkoutUrl);
        return;
      }
      if (data.mode === 'preview-sandbox' && data.sessionId) {
        setSandboxSession({
          sessionId: data.sessionId,
          packId: pack.id,
          frumAmount: data.frumAmount ?? pack.frumAmount,
          usdCents: data.usdCents ?? pack.usdCents,
        });
        setNotice(
          `Preview Sandbox Checkout created for ${pack.frumAmount} FRUM ($${(pack.usdCents / 100).toFixed(2)}). Confirm below to mint on FRUM-CHAIN.`
        );
        triggerHaptic('tap', true);
      }
    } catch {
      setError('Unable to reach payment checkout endpoint.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleConfirmSandboxPayment = async () => {
    if (!authToken || !sandboxSession) return;
    setError(null);
    setBusyAction('confirm-sandbox');
    try {
      const res = await fetch('/api/payments/stripe/verify-session', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          sessionId: sandboxSession.sessionId,
          packId: sandboxSession.packId,
        }),
      });
      const data = (await res.json()) as {
        mintedFrum?: number;
        block?: ChainBlock;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Unable to settle sandbox purchase.');
        triggerHaptic('alert', true);
        return;
      }
      setNotice(
        `Minted ${data.mintedFrum} ✦ FRUM into PINN+SSM-sealed Block #${data.block?.index}.`
      );
      setSandboxSession(null);
      triggerHaptic('confirm', true);
      await refreshData();
    } catch {
      setError('Failed to verify sandbox session.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSpendItem = async (item: EcosystemSpendItem) => {
    if (!authToken) {
      onOpenAuth('public');
      return;
    }
    setError(null);
    setNotice(null);
    setBusyAction(`spend-${item.id}`);
    const requestId = spendRequests.current.get(item.id) ?? crypto.randomUUID();
    spendRequests.current.set(item.id, requestId);
    try {
      const res = await fetch('/api/chain/spend', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ itemId: item.id, requestId }),
      });
      const data = (await res.json()) as {
        block?: ChainBlock;
        itemTitle?: string;
        spentFrum?: number;
        feeBurnedFrum?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Ecosystem redemption failed.');
        triggerHaptic('alert', true);
        return;
      }
      spendRequests.current.delete(item.id);
      setNotice(
        `Redeemed "${data.itemTitle}" (${data.spentFrum} FRUM; ${data.feeBurnedFrum} FRUM burned) · Block #${data.block?.index}.`
      );
      triggerHaptic('confirm', true);
      await refreshData();
    } catch {
      setError('Unable to reach ecosystem spend endpoint.');
    } finally {
      setBusyAction(null);
    }
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setError(null);
    setNotice(null);
    setBusyAction('transfer');
    try {
      const res = await fetch('/api/chain/transfer', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          toWallet: transferTo.trim(),
          amountFrum: Number(transferAmount),
          memo: transferMemo.trim(),
        }),
      });
      const data = (await res.json()) as {
        block?: ChainBlock;
        sentFrum?: number;
        feeBurnedFrum?: number;
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Peer transfer failed.');
        triggerHaptic('alert', true);
        return;
      }
      setNotice(
        `Transferred ${data.sentFrum} FRUM (${data.feeBurnedFrum} FRUM stabilization burn) · Block #${data.block?.index}.`
      );
      setTransferTo('');
      setTransferMemo('');
      triggerHaptic('confirm', true);
      await refreshData();
    } catch {
      setError('Unable to process ecosystem transfer.');
    } finally {
      setBusyAction(null);
    }
  };

  const headBlock = overview?.recentBlocks?.[0];

  return (
    <div className="mx-auto max-w-5xl px-6 py-12 md:py-16" data-testid="chain-wallet-view">
      {/* Header */}
      <section className="border-b border-zinc-200 pb-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
              FRUM-CHAIN · PINN + SSM Secured Closed-Loop Utility Ledger
            </p>
            <h1 className="mt-2 font-serif text-4xl font-semibold tracking-tight text-zinc-950">
              {FRUM_TOKEN_SPEC.displayName}
            </h1>
            <p className="mt-3 max-w-2xl text-sm leading-relaxed text-zinc-600">
              {FRUM_TOKEN_SPEC.description} Every block is cryptographically chained via SHA-256 Merkle roots, signed with Ed25519, and gated by the reference Theta-0 SSM (<span className="font-mono">ρ(A) &lt; {overview?.policy.maxSpectralRadius ?? 0.98}</span>) and PINN ODE convergence invariants.
            </p>
          </div>
          {authRole === 'admin' && (
            <button
              type="button"
              onClick={() => {
                triggerHaptic('tap');
                onOpenAdminControl();
              }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2.5 text-xs font-medium text-white hover:bg-[#1E3A8A]/90 whitespace-nowrap"
            >
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Open Admin Chain Control
            </button>
          )}
        </div>

        {/* Network Telemetry Strip */}
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div className="rounded-lg border border-zinc-200 bg-white p-3.5">
            <p className="text-[11px] text-zinc-500 uppercase">Sealed Blocks</p>
            <p className="mt-1 font-mono text-xl font-semibold text-zinc-950 tabular-nums">
              {overview ? overview.blockCount : '—'}
            </p>
            <p className="font-mono text-[11px] text-zinc-500 truncate">
              head {overview ? `${overview.headHash.slice(0, 10)}…` : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white p-3.5">
            <p className="text-[11px] text-zinc-500 uppercase">Circulating Supply</p>
            <p className="mt-1 font-mono text-xl font-semibold text-[#1E3A8A] tabular-nums">
              {overview ? overview.totalSupplyFrum.toLocaleString() : '—'}{' '}
              <span className="text-xs font-normal text-zinc-500">FRUM</span>
            </p>
            <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
              burned {overview ? overview.totalBurnedFrum.toLocaleString() : '—'}
            </p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white p-3.5">
            <p className="text-[11px] text-zinc-500 uppercase">
              SSM <span className="normal-case">ρ(A)</span> Seal
            </p>
            <p className="mt-1 font-mono text-xl font-semibold text-emerald-700 tabular-nums">
              {headBlock ? headBlock.pinnSsmSeal.spectralRadius : '—'}
            </p>
            <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
              PINN {headBlock?.pinnSsmSeal.pinnConvergenceStatus ?? '—'} (ODE{' '}
              {headBlock?.pinnSsmSeal.pinnOdeResidual ?? '—'})
            </p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white p-3.5">
            <p className="text-[11px] text-zinc-500 uppercase">Validator Ed25519</p>
            <p className="mt-1 font-mono text-sm font-semibold text-zinc-950 tabular-nums">
              {overview ? overview.validatorFingerprint : '—'}
            </p>
            <p className="font-mono text-[11px] text-zinc-500 tabular-nums">
              fee burn {(overview ? overview.policy.feeBps / 100 : 2).toFixed(2)}%
            </p>
          </div>
          <div className="rounded-lg border border-zinc-200 bg-white p-3.5">
            <p className="text-[11px] text-zinc-500 uppercase">Stripe Rail</p>
            <p className="mt-1 font-mono text-sm font-semibold text-zinc-950">
              {overview ? { stripe: 'Stripe Checkout', 'preview-sandbox': 'Preview Sandbox', unavailable: 'Purchases offline' }[overview.paymentMode] : '—'}
            </p>
            <p className="text-[11px] text-zinc-500">
              {overview?.paymentMode === 'preview-sandbox' ? 'Test credits only' : ''}
            </p>
          </div>
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="mt-6 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
        >
          {error}
        </div>
      )}
      {notice && (
        <div
          role="status"
          className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {notice}
        </div>
      )}

      {/* Authenticated Account Wallet & Stripe Utility Section (Public + Admin Full Overlap) */}
      <section className="mt-8 rounded-lg border border-zinc-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-5">
          <div>
            <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
              Ecosystem Utility Wallet · Public &amp; Admin Shared Interface
            </p>
            <h2 className="mt-1 font-serif text-2xl font-semibold text-zinc-950">
              {authToken
                ? `Wallet: ${authUser} (${authRole === 'admin' ? 'Admin + Public Overlap' : 'Public Account'})`
                : 'Sign In to Purchase & Spend FRUM Credits'}
            </h2>
          </div>

          {authToken && walletData?.wallet ? (
            <div className="flex flex-wrap items-center gap-3">
              <div className="rounded-lg border border-zinc-200 bg-[#FAFAFA] px-4 py-2.5 text-right">
                <p className="text-[11px] text-zinc-500 uppercase">Available Balance</p>
                <p
                  data-testid="wallet-balance-readout"
                  className="font-mono text-2xl font-semibold text-[#1E3A8A] tabular-nums"
                >
                  {walletData.wallet.balanceFrum.toLocaleString()}{' '}
                  <span className="text-xs font-normal text-zinc-600">FRUM</span>
                </p>
                <p className="font-mono text-[11px] text-zinc-500">
                  {walletData.wallet.walletAddress} · nonce {walletData.wallet.nonce}
                </p>
              </div>
              {onSignOut && (
                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('tap');
                    onSignOut();
                  }}
                  className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:border-zinc-300 hover:text-zinc-950 whitespace-nowrap"
                >
                  Sign Out
                </button>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenAuth('public')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90"
              >
                <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                Sign In / Open Public Wallet
              </button>
              <button
                type="button"
                onClick={() => onOpenAuth('admin')}
                className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50"
              >
                Admin Sign In
              </button>
            </div>
          )}
        </div>

        {/* Sandbox Confirmation Banner (Dev only when STRIPE_SECRET_KEY unset) */}
        {sandboxSession && (
          <div className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#1E3A8A]/30 bg-[#1E3A8A]/5 p-4">
            <div className="text-xs text-zinc-800">
              <p className="font-semibold text-[#1E3A8A]">
                Preview Sandbox Stripe Checkout Ready ({sandboxSession.frumAmount} FRUM · $
                {(sandboxSession.usdCents / 100).toFixed(2)})
              </p>
              <p className="mt-0.5 font-mono text-[11px] text-zinc-600">
                Session {sandboxSession.sessionId} · Signed HMAC server receipt
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busyAction === 'confirm-sandbox'}
                onClick={() => void handleConfirmSandboxPayment()}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#1E3A8A] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90 disabled:opacity-60"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Confirm &amp; Mint on FRUM-CHAIN
              </button>
              <button
                type="button"
                onClick={() => setSandboxSession(null)}
                className="rounded-md border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-700 hover:bg-zinc-50"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Buy FRUM via Stripe + Redeem on Ecosystem Apps */}
        <div className="mt-6 grid gap-8 lg:grid-cols-2">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium tracking-wider text-zinc-700 uppercase">
              <CreditCard className="h-3.5 w-3.5 text-[#1E3A8A]" aria-hidden="true" />
              <span>Purchase FRUM Utility Credits (Stripe)</span>
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Non-speculative digital credits redeemable strictly across{' '}
              <span className="font-mono text-zinc-700">www.frumscupper.com</span>,{' '}
              <span className="font-mono text-zinc-700">frumscupper.io</span>, and registered Frumscupper apps.
            </p>
            <div className="mt-4 space-y-3">
              {(overview?.packs ?? []).map((pack) => (
                <div
                  key={pack.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-[#FAFAFA] p-4"
                >
                  <div>
                    <p className="text-sm font-semibold text-zinc-950">
                      {pack.name} ·{' '}
                      <span className="font-mono text-[#1E3A8A]">
                        {pack.frumAmount.toLocaleString()} FRUM
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-600">{pack.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={overview?.paymentMode === 'unavailable' || busyAction === `buy-${pack.id}`}
                    onClick={() => void handleStartStripePurchase(pack)}
                    className="rounded-md bg-[#1E3A8A] px-3.5 py-2 font-mono text-xs font-medium text-white hover:bg-[#1E3A8A]/90 disabled:opacity-60 whitespace-nowrap"
                  >
                    {busyAction === `buy-${pack.id}`
                      ? 'Opening...'
                      : overview?.paymentMode === 'preview-sandbox' ? `Test $${(pack.usdCents / 100).toFixed(2)} checkout` : `Pay $${(pack.usdCents / 100).toFixed(2)} via Stripe`}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <div className="flex items-center gap-2 text-xs font-medium tracking-wider text-zinc-700 uppercase">
              <Sparkles className="h-3.5 w-3.5 text-[#1E3A8A]" aria-hidden="true" />
              <span>Redeem FRUM Across Frumscupper Apps</span>
            </div>
            <p className="mt-1 text-xs text-zinc-500">
              Each redemption settles on-chain with a{' '}
              <span className="font-mono">
                {overview ? (overview.policy.feeBps / 100).toFixed(2) : '2.00'}%
              </span>{' '}
              deflationary stabilization burn under PINN+SSM verification.
            </p>
            <div className="mt-4 space-y-3">
              {(overview?.spendCatalog ?? []).map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-zinc-200 bg-[#FAFAFA] p-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-zinc-950">{item.title}</p>
                    <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                      scope: {item.appDomain}
                    </p>
                    <p className="mt-0.5 text-xs text-zinc-600">{item.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === `spend-${item.id}`}
                    onClick={() => void handleSpendItem(item)}
                    className="rounded-md border border-zinc-300 bg-white px-3.5 py-2 font-mono text-xs font-medium text-zinc-900 hover:border-[#1E3A8A] hover:text-[#1E3A8A] disabled:opacity-60 whitespace-nowrap"
                  >
                    Redeem {item.costFrum} FRUM
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Peer Transfer + Wallet Activity (when authenticated) */}
        {authToken && walletData?.wallet && (
          <div className="mt-8 grid grid-cols-1 gap-8 border-t border-zinc-100 pt-6 lg:grid-cols-12">
            <form onSubmit={(e) => void handleTransfer(e)} className="space-y-3 lg:col-span-5">
              <h3 className="font-serif text-lg font-semibold text-zinc-950">
                Ecosystem Wallet Transfer
              </h3>
              <p className="text-xs text-zinc-500">
                Send FRUM utility credits to another registered{' '}
                <span className="font-mono">frum1...</span> wallet inside the ecosystem.
              </p>
              <div>
                <label className="block text-xs font-medium text-zinc-700">
                  Recipient Wallet (frum1...)
                  <input
                    type="text"
                    value={transferTo}
                    onChange={(e) => setTransferTo(e.target.value)}
                    placeholder="frum1..."
                    className="mt-1 w-full rounded border border-zinc-200 px-3 py-2 font-mono text-xs text-zinc-950 focus:border-[#1E3A8A] focus:outline-none"
                    required
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block text-xs font-medium text-zinc-700">
                  Amount (FRUM)
                  <input
                    type="number"
                    min={1}
                    max={50000}
                    value={transferAmount}
                    onChange={(e) => setTransferAmount(e.target.value)}
                    className="mt-1 w-full rounded border border-zinc-200 px-3 py-2 font-mono text-xs text-zinc-950 focus:border-[#1E3A8A] focus:outline-none"
                    required
                  />
                </label>
                <label className="block text-xs font-medium text-zinc-700">
                  Memo
                  <input
                    type="text"
                    value={transferMemo}
                    onChange={(e) => setTransferMemo(e.target.value)}
                    placeholder="Optional note"
                    className="mt-1 w-full rounded border border-zinc-200 px-3 py-2 text-xs text-zinc-950 focus:border-[#1E3A8A] focus:outline-none"
                  />
                </label>
              </div>
              <button
                type="submit"
                disabled={busyAction === 'transfer'}
                className="inline-flex items-center gap-1.5 rounded-md bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-60"
              >
                Send Ecosystem Credits
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </form>

            <div className="min-w-0 lg:col-span-7">
              <h3 className="font-serif text-lg font-semibold text-zinc-950">
                Your Wallet Ledger History
              </h3>
              {walletData.recentTransactions.length === 0 ? (
                <p className="mt-2 text-xs text-zinc-500">
                  No transactions recorded for {walletData.wallet.walletAddress} yet.
                </p>
              ) : (
                <div className="mt-3 overflow-x-auto rounded border border-zinc-200">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-zinc-200 bg-[#FAFAFA] text-zinc-500">
                        <th className="px-3 py-2 font-medium">Blk</th>
                        <th className="px-3 py-2 font-medium">Type</th>
                        <th className="px-3 py-2 font-medium">Amount</th>
                        <th className="px-3 py-2 font-medium">Scope / Memo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 tabular-nums">
                      {walletData.recentTransactions.map((tx) => {
                        const incoming =
                          tx.toWallet === walletData.wallet?.walletAddress;
                        return (
                          <tr key={tx.txId}>
                            <td className="px-3 py-2 font-mono text-zinc-600 whitespace-nowrap">
                              #{tx.blockIndex}
                            </td>
                            <td className="px-3 py-2 font-mono text-zinc-800 whitespace-nowrap">
                              {tx.type}
                            </td>
                            <td
                              className={`px-3 py-2 font-mono font-semibold whitespace-nowrap ${
                                incoming ? 'text-emerald-700' : 'text-zinc-900'
                              }`}
                            >
                              {incoming ? '+' : '-'}
                              {(incoming
                                ? tx.amountFrum
                                : tx.amountFrum + tx.feeBurnedFrum
                              ).toLocaleString()}{' '}
                              FRUM
                            </td>
                            <td className="px-3 py-2 text-zinc-600">
                              <span className="font-mono text-[11px] text-zinc-400">
                                [{tx.appScopeDomain}]
                              </span>{' '}
                              {tx.memo}
                              {tx.tailReport && (
                                <details className="mt-2" data-testid="tail-report">
                                  <summary className="cursor-pointer text-[#1E3A8A]">Open tail-risk report</summary>
                                  <p className="my-2">Modeled residual risk in points. Median {tx.tailReport.p50RiskPts}, P90 {tx.tailReport.p90RiskPts}, P95 {tx.tailReport.p95RiskPts}.</p>
                                  <p>{tx.tailReport.iterations.toLocaleString()} draws · seed {tx.tailReport.seed} · {tx.tailReport.version}</p>
                                  <a className="underline" download={tx.txId + '.json'} href={'data:application/json;charset=utf-8,' + encodeURIComponent(JSON.stringify({ blockIndex: tx.blockIndex, transactionId: tx.txId, transactionHash: tx.txHash, report: tx.tailReport }, null, 2))}>Download report and receipt reference</a>
                                </details>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Public Chain Explorer & Browser WebCrypto Integrity Verifier */}
      <section className="mt-8 rounded-lg border border-zinc-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-100 pb-5">
          <div>
            <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
              Zero-Trust Public Verification · Browser WebCrypto SHA-256 + Ed25519
            </p>
            <h2 className="mt-1 font-serif text-2xl font-semibold text-zinc-950">
              Cryptographic Chain Explorer &amp; PINN/SSM Audit
            </h2>
          </div>
          <button
            type="button"
            disabled={verifyingClient}
            onClick={() => void handleBrowserVerify()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-xs font-medium text-white hover:bg-[#1E3A8A]/90 disabled:opacity-60"
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            {verifyingClient
              ? 'Verifying Cryptography...'
              : 'Verify Full Chain in Browser'}
          </button>
        </div>

        {auditReport && (
          <div
            data-testid="chain-audit-report"
            className={`mt-5 rounded-lg border p-4 ${
              auditReport.valid
                ? 'border-emerald-200 bg-emerald-50/70'
                : 'border-red-200 bg-red-50/70'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p
                className={`font-mono text-xs font-semibold ${
                  auditReport.valid ? 'text-emerald-800' : 'text-red-800'
                }`}
              >
                {auditReport.valid
                  ? `● VERIFIED: All ${auditReport.blockCount} blocks passed SHA-256, Merkle, Ed25519, PINN+SSM & supply checks.`
                  : `✖ AUDIT FAILED at block #${auditReport.brokenBlockIndex}`}
              </p>
              <span className="font-mono text-[11px] text-zinc-600 tabular-nums">
                Ledger sum: {auditReport.ledgerAccountSumFrum.toLocaleString()} FRUM = Circulating Supply:{' '}
                {auditReport.totalSupplyFrum.toLocaleString()} FRUM
              </span>
            </div>
            <div className="mt-3 grid gap-2 font-mono text-[11px] sm:grid-cols-5">
              {[
                ['SHA-256 Chain', auditReport.checks.hashChain],
                ['Merkle Roots', auditReport.checks.merkleTrees],
                ['Ed25519 Sigs', auditReport.checks.ed25519Signatures],
                ['PINN+SSM Seals', auditReport.checks.pinnSsmSeals],
                ['Supply Conserved', auditReport.checks.supplyConservation],
              ].map(([label, ok]) => (
                <div
                  key={String(label)}
                  className="flex items-center justify-between rounded border border-zinc-200/80 bg-white px-2.5 py-1.5"
                >
                  <span className="text-zinc-700">{label}</span>
                  <span className={ok ? 'font-semibold text-emerald-700' : 'font-semibold text-red-700'}>
                    {ok ? 'PASS' : 'FAIL'}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Authorized Ecosystem Scopes */}
        <div className="mt-5">
          <p className="text-xs font-medium text-zinc-700">
            Authorized Frumscupper Ecosystem Applications
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {(overview?.appScopes ?? []).map((app) => (
              <div
                key={app.id}
                className="rounded border border-zinc-200 bg-[#FAFAFA] px-3 py-2 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-medium text-zinc-900">
                    {app.domain}
                  </span>
                  <span
                    className={`font-mono text-[11px] ${
                      app.active ? 'text-emerald-700' : 'text-zinc-500'
                    }`}
                  >
                    {app.active ? '● Active' : 'Paused'}
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] text-zinc-500">
                  {app.name} · cap {app.maxSpendPerTx} FRUM/tx
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Recent Sealed Blocks Table */}
        <div className="mt-6 overflow-x-auto">
          <table
            data-testid="chain-blocks-table"
            className="w-full border-collapse text-left text-xs"
          >
            <thead>
              <tr className="border-b border-zinc-200 text-zinc-500">
                <th className="py-2 pr-3 font-medium">Block</th>
                <th className="py-2 pr-3 font-medium">Transactions</th>
                <th className="py-2 pr-3 font-medium">Merkle Root</th>
                <th className="py-2 pr-3 font-medium">PINN + SSM Seal</th>
                <th className="py-2 font-medium">Block Hash &amp; Ed25519</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 font-mono tabular-nums">
              {(overview?.recentBlocks ?? []).map((b) => (
                <tr key={b.blockHash}>
                  <td className="py-2.5 pr-3 text-zinc-950 font-semibold">
                    #{b.index}
                  </td>
                  <td className="py-2.5 pr-3 font-sans text-zinc-700">
                    {b.transactions.map((t) => (
                      <div key={t.txId}>
                        <span className="font-mono text-[11px] text-[#1E3A8A]">
                          {t.type}
                        </span>{' '}
                        · {t.memo}
                      </div>
                    ))}
                  </td>
                  <td className="py-2.5 pr-3 text-[11px] text-zinc-600">
                    {b.merkleRoot.slice(0, 14)}…
                  </td>
                  <td className="py-2.5 pr-3 text-[11px] text-zinc-700">
                    ρ={b.pinnSsmSeal.spectralRadius} · {b.pinnSsmSeal.pinnConvergenceStatus}
                  </td>
                  <td className="py-2.5 text-[11px] text-zinc-600">
                    {b.blockHash.slice(0, 14)}… · sig {b.signature.slice(0, 10)}…
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
