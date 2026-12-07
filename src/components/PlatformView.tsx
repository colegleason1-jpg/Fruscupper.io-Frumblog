import React from 'react';
import { ArrowUpRight } from 'lucide-react';
import { triggerHaptic } from '../utils/haptics';

interface PlatformViewProps {
  onOpenDispatches: () => void;
  onOpenDeployGuide: () => void;
  onOpenSprites: () => void;
}

export const PlatformView: React.FC<PlatformViewProps> = ({
  onOpenDispatches,
  onOpenDeployGuide,
  onOpenSprites,
}) => {
  return (
    <div className="mx-auto max-w-5xl px-6 py-12 md:py-16">
      <section className="border-b border-zinc-200 pb-10">
        <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
          Ecosystem &amp; Architecture
        </p>
        <h1 className="mt-3 max-w-2xl font-serif text-4xl font-semibold tracking-tight text-zinc-950">
          Connecting frumscupper.io, frumscupper.com, Bluesky, and Hugging Face.
        </h1>
        <p className="mt-4 max-w-2xl text-base leading-relaxed text-zinc-600">
          Because the main AI application on{' '}
          <span className="font-medium text-zinc-900">www.frumscupper.com</span>{' '}
          gates access behind Telegram OAuth, frumscupper.io serves as the open front door—hosting concise distillations, public context, machine-readable feeds, and curated outbound links.
        </p>
      </section>

      <div className="divide-y divide-zinc-200">
        <section className="grid gap-6 py-10 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-serif text-xl font-semibold text-zinc-950">
              01. www.frumscupper.com &amp; Bluesky ATProto
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Telegram OAuth Gate · Native Syndication
            </p>
          </div>
          <div className="min-w-0 space-y-3 md:col-span-8">
            <p className="text-sm leading-relaxed text-zinc-600">
              The live interactive AI workspace stays behind Telegram OAuth right past the landing screen, keeping inference capacity scoped to authorized accounts.
            </p>
            <p className="text-sm leading-relaxed text-zinc-600">
              Instead of bouncing Bluesky posts through a Telegram bridge, the admin studio connects directly to Bluesky&apos;s native AT Protocol (<code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">com.atproto.server.createSession</code> &amp; <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">app.bsky.feed.post</code>) for two-way sync and one-click cross-posting—while Telegram OAuth remains clean and isolated on frumscupper.com.
            </p>
            <div className="pt-1">
              <a
                href="https://www.frumscupper.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1E3A8A] hover:underline underline-offset-4"
              >
                Visit www.frumscupper.com
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>

        <section className="grid gap-6 py-10 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-serif text-xl font-semibold text-zinc-950">
              02. Hugging Face Organization
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Checkpoints, Datasets &amp; Private Repos
            </p>
          </div>
          <div className="min-w-0 md:col-span-8">
            <p className="text-sm leading-relaxed text-zinc-600">
              Andrew-1 routes a request to a specialist. Its public model card includes the weights, test sets and individual routing misses. The dispatch archive follows those results alongside the work of the wider Frumscupper roster.
            </p>
            <div className="mt-4">
              <a
                href="https://huggingface.co/OGlaisin/frumscupper-andrew-1"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1E3A8A] hover:underline underline-offset-4"
              >
                Read the Andrew-1 model card
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>

        <section className="grid gap-6 py-10 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-serif text-xl font-semibold text-zinc-950">
              03. Rust / WebAssembly vs TypeScript Boundary
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Compute Partitioning Strategy
            </p>
          </div>
          <div className="min-w-0 space-y-3 md:col-span-8">
            <p className="text-sm leading-relaxed text-zinc-600">
              Keep React rendering, Express routing, ATProto/Google Drive I/O, Markdown parsing, and sub-millisecond SimHash indexing in TypeScript—compiling small blog payloads to Rust adds build weight with zero latency win.
            </p>
            <p className="text-sm leading-relaxed text-zinc-600">
              Reserve Rust (<code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">wasm-pack</code> or a dedicated Fly/Cloudflare Worker) strictly for compute-heavy kernels from your resilience engine: large-graph Monte Carlo sweeps, sparse linear solvers, or multi-thousand-document vector search.
            </p>
          </div>
        </section>

        <section className="grid gap-6 py-10 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-serif text-xl font-semibold text-zinc-950">
              04. Machine-Readable Feeds
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Zero-LLM Ingestion Endpoints
            </p>
          </div>
          <div className="min-w-0 space-y-3 md:col-span-8">
            <p className="text-sm leading-relaxed text-zinc-600">
              Every published dispatch automatically updates three low-compute endpoints served directly by Express behind Cloudflare caching:
            </p>
            <div className="flex flex-wrap items-center gap-4 font-mono text-xs">
              <a
                href="/rss.xml"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-3 py-1.5 text-zinc-800 hover:border-[#1E3A8A] hover:text-[#1E3A8A]"
              >
                /rss.xml
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="/feed.json"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-3 py-1.5 text-zinc-800 hover:border-[#1E3A8A] hover:text-[#1E3A8A]"
              >
                /feed.json
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
              <a
                href="/llms.txt"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded border border-zinc-200 bg-white px-3 py-1.5 text-zinc-800 hover:border-[#1E3A8A] hover:text-[#1E3A8A]"
              >
                /llms.txt
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>

        <section className="grid gap-6 py-10 md:grid-cols-12">
          <div className="md:col-span-4">
            <h2 className="font-serif text-xl font-semibold text-zinc-950">
              05. frumscupper.io Workspace
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Explore Dispatches, Sprites &amp; Hosting
            </p>
          </div>
          <div className="min-w-0 md:col-span-8">
            <p className="text-sm leading-relaxed text-zinc-600">
              Zero-cost static &amp; CPU-indexed site hosted directly behind your Cloudflare domain. Starts as a concise distillation blog and scales into the full public entry point for the frumscupper ecosystem.
            </p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  onOpenDispatches();
                }}
                className="rounded-lg bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]/90"
              >
                Browse Dispatches
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  onOpenSprites();
                }}
                className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
              >
                Open 15-Sprite Studio
              </button>
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('tap');
                  onOpenDeployGuide();
                }}
                className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
              >
                Read Cloudflare Setup Guide
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
