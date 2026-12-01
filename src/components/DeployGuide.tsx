import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';

export const DeployGuide: React.FC = () => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const copyText = async (id: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1800);
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-12 md:py-16">
      <section className="border-b border-zinc-200 pb-10">
        <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
          Free Vercel Alternatives · Cloudflare Edge
        </p>
        <h1 className="mt-3 max-w-2xl font-serif text-4xl font-semibold tracking-tight text-zinc-950">
          Host frumscupper.io free outside Vercel—fronted by Cloudflare.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-zinc-600">
          Since your Vercel free tier is maxed out and Fly.io retired its legacy always-free tier for new accounts, here are the two cleanest $0/month paths for running this React + Express app behind <span className="font-medium text-zinc-900">frumscupper.io</span> on Cloudflare.
        </p>
      </section>

      <div className="divide-y divide-zinc-200">
        <section className="grid gap-6 py-9 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-serif text-xl font-semibold text-zinc-950">
              01. Hosting Comparison
            </h2>
            <p className="mt-1 text-xs text-zinc-500">Pick your compute model</p>
          </div>
          <div className="min-w-0 space-y-3 text-sm leading-relaxed text-zinc-600 md:col-span-8">
            <p>
              <strong className="text-zinc-950">Render (Free Web Service) + Cloudflare Proxy:</strong> Runs this full-stack <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">server.ts</code> Node server directly with zero rewrites. Free tier sleeps after 15 minutes of inactivity (~20–30s cold wake), and upgrades cleanly to paid autoscaling later.
            </p>
            <p>
              <strong className="text-zinc-950">Cloudflare Pages + Workers:</strong> 100% native on Cloudflare (100,000 free Worker requests/day, unlimited static bandwidth, zero cold starts, automatic edge autoscaling). Best if you want all compute inside Cloudflare.
            </p>
            <p>
              <strong className="text-zinc-950">Note on Fly.io:</strong> Fly.io no longer offers a card-free always-free tier for new accounts (it uses pay-as-you-go billing with a small trial credit).
            </p>
          </div>
        </section>

        <section className="grid gap-6 py-9 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-serif text-xl font-semibold text-zinc-950">
              02. Configure .env Secrets
            </h2>
            <p className="mt-1 text-xs text-zinc-500">Never commit .env to Git</p>
          </div>
          <div className="min-w-0 space-y-4 md:col-span-8">
            <p className="text-sm leading-relaxed text-zinc-600">
              Copy <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">.env.example</code> to <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">.env</code> locally (or enter these in your host&apos;s Environment Secrets dashboard) so author login and optional Bluesky ATProto cross-posting use server-side environment credentials:
            </p>
            <div className="flex items-start justify-between gap-2 rounded-lg border border-zinc-200 bg-zinc-950 px-4 py-3 text-xs font-mono leading-relaxed text-zinc-100">
              <pre className="min-w-0 overflow-x-auto">
                <code>{`ADMIN_USERNAME=admin\nADMIN_PASSCODE=your-strong-passcode\nSESSION_SECRET=your-random-64-char-hex\nBSKY_IDENTIFIER=frumscupper.bsky.social\nBSKY_APP_PASSWORD=xxxx-xxxx-xxxx-xxxx\nBSKY_SERVICE=https://bsky.social`}</code>
              </pre>
              <button
                type="button"
                aria-label="Copy env variables"
                onClick={() =>
                  void copyText(
                    'env',
                    'ADMIN_USERNAME=admin\nADMIN_PASSCODE=your-strong-passcode\nSESSION_SECRET=your-random-64-char-hex\nBSKY_IDENTIFIER=frumscupper.bsky.social\nBSKY_APP_PASSWORD=xxxx-xxxx-xxxx-xxxx\nBSKY_SERVICE=https://bsky.social'
                  )
                }
                className="ml-3 shrink-0 rounded p-1 text-zinc-400 hover:text-white"
              >
                {copiedId === 'env' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        </section>

        <section className="grid gap-6 py-9 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-serif text-xl font-semibold text-zinc-950">
              03. Deploy Node Server on Render
            </h2>
            <p className="mt-1 text-xs text-zinc-500 tabular-nums">~4 minutes</p>
          </div>
          <div className="min-w-0 space-y-4 md:col-span-8">
            <p className="text-sm leading-relaxed text-zinc-600">
              Push this repo to GitHub, open <strong>Render → New → Web Service</strong>, select the repo, choose the <strong>Free</strong> instance type, and set:
            </p>
            <div className="rounded-lg border border-zinc-200 bg-white p-4">
              <dl className="divide-y divide-zinc-100 text-sm">
                <div className="flex items-center justify-between py-2">
                  <dt className="text-zinc-500">Build Command</dt>
                  <dd className="flex items-center gap-2 font-mono text-xs text-zinc-950">
                    <span>npm install &amp;&amp; npm run build</span>
                    <button
                      type="button"
                      aria-label="Copy build command"
                      onClick={() =>
                        void copyText('build', 'npm install && npm run build')
                      }
                      className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950"
                    >
                      {copiedId === 'build' ? (
                        <Check className="h-3.5 w-3.5 text-[#1E3A8A]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-zinc-500">Start Command</dt>
                  <dd className="flex items-center gap-2 font-mono text-xs text-zinc-950">
                    <span>NODE_ENV=production npm start</span>
                    <button
                      type="button"
                      aria-label="Copy start command"
                      onClick={() =>
                        void copyText('start', 'NODE_ENV=production npm start')
                      }
                      className="rounded p-1 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-950"
                    >
                      {copiedId === 'start' ? (
                        <Check className="h-3.5 w-3.5 text-[#1E3A8A]" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                    </button>
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2">
                  <dt className="text-zinc-500">Health Check Path</dt>
                  <dd className="font-mono text-xs text-zinc-950">/api/health</dd>
                </div>
              </dl>
            </div>
          </div>
        </section>

        <section className="grid gap-6 py-9 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-serif text-xl font-semibold text-zinc-950">
              04. Wire frumscupper.io in Cloudflare DNS
            </h2>
            <p className="mt-1 text-xs text-zinc-500 tabular-nums">~3 minutes</p>
          </div>
          <div className="min-w-0 space-y-3 text-sm leading-relaxed text-zinc-600 md:col-span-8">
            <p>
              In Render, add <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">frumscupper.io</code> under <strong>Settings → Custom Domains</strong> to get your target hostname (e.g. <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">frumscupper-io.onrender.com</code>).
            </p>
            <p>
              In <strong>Cloudflare Dashboard → frumscupper.io → DNS → Records</strong>, add a <strong>CNAME</strong> for <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">@</code> (root) and <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">www</code> pointing to that Render hostname with <strong>Proxy status: Proxied (orange cloud)</strong>, and set <strong>SSL/TLS → Encryption mode: Full (strict)</strong>.
            </p>
            <p>
              Cloudflare now caches static assets globally, shields your origin, and lets you route <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">/api/*</code> or add Cloudflare Workers anytime without touching DNS again. If you use the admin-only Google Drive draft loader in production, add <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">frumscupper.io</code> and <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">www.frumscupper.io</code> under <strong>Firebase Console → Authentication → Settings → Authorized domains</strong>.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
};
