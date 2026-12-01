import React, { useMemo } from 'react';
import { ArrowRight, ArrowUpRight, Search, X } from 'lucide-react';
import type { BlogPost } from '../types/blog';
import { estimateReadingTime } from '../utils/markdown';
import { fuzzySearchPosts } from '../theta0/engine';
import type { DomainTaxonomy } from '../theta0/types';
import { triggerHaptic } from '../utils/haptics';

interface PostIndexProps {
  posts: BlogPost[];
  allPostCount: number;
  selectedCategory: string;
  searchQuery: string;
  taxonomy?: DomainTaxonomy;
  onCategoryChange: (category: string) => void;
  onSearchChange: (query: string) => void;
  onSelectPost: (post: BlogPost) => void;
  onOpenDeployGuide: () => void;
  onOpenAssistant: () => void;
  onPrimaryCompose: () => void;
}

const CATEGORIES = ['All', 'Distillation', 'Architecture', 'Release Notes'];

export const PostIndex: React.FC<PostIndexProps> = ({
  posts,
  allPostCount,
  selectedCategory,
  searchQuery,
  taxonomy,
  onCategoryChange,
  onSearchChange,
  onSelectPost,
  onOpenDeployGuide,
  onOpenAssistant,
  onPrimaryCompose,
}) => {
  const fuzzyResults = useMemo(
    () => fuzzySearchPosts(posts, searchQuery, selectedCategory, taxonomy),
    [posts, searchQuery, selectedCategory, taxonomy]
  );

  const isFiltering = selectedCategory !== 'All' || searchQuery.trim().length > 0;
  const showLead = !isFiltering && fuzzyResults.length > 0;
  const leadPost = showLead ? fuzzyResults[0].post : null;
  const listResults = showLead ? fuzzyResults.slice(1) : fuzzyResults;

  const uniqueCorrections = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of fuzzyResults) {
      for (const c of r.corrections) {
        if (!map.has(c.from)) map.set(c.from, c.to);
      }
    }
    return Array.from(map.entries()).map(([from, to]) => ({ from, to }));
  }, [fuzzyResults]);

  return (
    <div className="mx-auto max-w-5xl px-6 py-12 md:py-16">
      {/* Editorial Masthead */}
      <section className="border-b border-zinc-200 pb-10">
        <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
          Central Distillation &amp; Public Index
        </p>
        <div className="mt-4 grid gap-8 lg:grid-cols-12 lg:items-end">
          <div className="min-w-0 lg:col-span-8">
            <h1 className="font-serif text-4xl font-semibold tracking-tight text-zinc-950 md:text-5xl md:leading-[1.12]">
              Field notes, model distillations, and architecture dispatches.
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-zinc-600">
              Public technical writing for{' '}
              <a
                href="https://www.frumscupper.com"
                target="_blank"
                rel="noopener noreferrer"
                className="font-medium text-zinc-950 underline decoration-zinc-300 underline-offset-4 hover:decoration-[#1E3A8A]"
              >
                www.frumscupper.com
              </a>
              —summarizing private Hugging Face experiments and platform updates outside the Telegram sign-in gate.
            </p>
          </div>
          <div className="flex flex-col gap-2 text-sm text-zinc-600 lg:col-span-4 lg:items-end">
            <a
              href="https://www.frumscupper.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 font-medium text-[#1E3A8A] hover:underline underline-offset-4 whitespace-nowrap"
            >
              Open frumscupper.com
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
            <button
              type="button"
              onClick={onOpenAssistant}
              className="inline-flex items-center gap-1.5 text-left text-zinc-600 hover:text-zinc-950 hover:underline underline-offset-4 whitespace-nowrap"
            >
              Open Theta-0 (θ₀) PINN &amp; Monte Carlo
            </button>
            <button
              type="button"
              onClick={onOpenDeployGuide}
              className="inline-flex items-center gap-1.5 text-left text-zinc-600 hover:text-zinc-950 hover:underline underline-offset-4 whitespace-nowrap"
            >
              Cloudflare deployment guide
            </button>
          </div>
        </div>
      </section>

      {/* Tier 1: Lead Story */}
      {leadPost && (
        <section aria-label="Lead Dispatch" className="border-b border-zinc-200 py-10">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 tabular-nums">
            <span className="font-medium text-[#1E3A8A]">Lead Dispatch</span>
            <span aria-hidden="true">·</span>
            <span>{leadPost.category}</span>
            <span aria-hidden="true">·</span>
            <time dateTime={leadPost.date}>{leadPost.date}</time>
            <span aria-hidden="true">·</span>
            <span>{estimateReadingTime(leadPost.body)} min read</span>
          </div>

          <h2 className="mt-3 max-w-3xl font-serif text-3xl font-semibold tracking-tight text-zinc-950 md:text-4xl">
            <button
              type="button"
              onClick={() => onSelectPost(leadPost)}
              className="text-left transition-colors hover:text-[#1E3A8A] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1E3A8A]"
            >
              {leadPost.title}
            </button>
          </h2>

          <p className="mt-3 max-w-2xl text-base leading-relaxed text-zinc-600">
            {leadPost.summary}
          </p>

          <div className="mt-6 flex items-center gap-6">
            <button
              type="button"
              onClick={() => onSelectPost(leadPost)}
              className="inline-flex items-center gap-2 text-sm font-medium text-zinc-950 hover:text-[#1E3A8A] whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1E3A8A]"
            >
              Read dispatch
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </section>
      )}

      {/* Filter & CPU Fuzzy Search Bar */}
      <section aria-label="Filter Dispatches" className="py-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div
            role="tablist"
            aria-label="Categories"
            className="flex flex-wrap items-center gap-1 rounded-lg bg-zinc-100 p-1"
          >
            {CATEGORIES.map((category) => {
              const active = selectedCategory === category;
              return (
                <button
                  key={category}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    triggerHaptic('tap');
                    onCategoryChange(category);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A] ${
                    active
                      ? 'bg-white text-zinc-950 shadow-xs'
                      : 'text-zinc-600 hover:text-zinc-950'
                  }`}
                >
                  {category}
                </button>
              );
            })}
          </div>

          <div className="relative w-full sm:w-80">
            <label htmlFor="dispatch-search" className="sr-only">
              Fuzzy search dispatches
            </label>
            <Search
              className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400"
              aria-hidden="true"
            />
            <input
              id="dispatch-search"
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Fuzzy search (handles typos)..."
              className="w-full rounded-lg border border-zinc-200 bg-white py-2 pr-9 pl-9 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#1E3A8A] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => onSearchChange('')}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-zinc-400 hover:text-zinc-700"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {uniqueCorrections.length > 0 && (
          <p className="mt-3 text-xs text-[#1E3A8A]">
            CPU fuzzy match:{' '}
            {uniqueCorrections.map((c) => `"${c.from}" → "${c.to}"`).join(', ')}
          </p>
        )}
      </section>

      {/* Tier 2/3: Archive Rows */}
      <section aria-label="Archive" data-testid="post-list">
        <div className="mb-4 flex items-center justify-between border-b border-zinc-200 pb-3 text-xs font-medium text-zinc-500 tabular-nums">
          <span>
            {selectedCategory === 'All' ? 'All Dispatches' : selectedCategory}
          </span>
          <span>
            Showing {fuzzyResults.length} of {allPostCount}
          </span>
        </div>

        {fuzzyResults.length === 0 ? (
          <div className="rounded-lg border border-zinc-200 bg-white px-6 py-12 text-center">
            <p className="font-serif text-lg font-medium text-zinc-900">
              No matching dispatches found.
            </p>
            <p className="mt-1 text-sm text-zinc-500">
              Try clearing your filter, asking the Logic Bot, or publishing a new post.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => {
                  onCategoryChange('All');
                  onSearchChange('');
                }}
                className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-sm font-medium text-zinc-800 hover:bg-zinc-50"
              >
                Reset filters
              </button>
              <button
                type="button"
                onClick={onPrimaryCompose}
                className="rounded-lg bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white hover:bg-[#1E3A8A]/90"
              >
                Publish Dispatch
              </button>
            </div>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-200">
            {listResults.map((result) => {
              const { post } = result;
              return (
                <li key={post.id} className="py-7">
                  <article className="grid gap-3 md:grid-cols-12 md:items-baseline md:gap-8">
                    <div className="flex items-center gap-2 text-xs text-zinc-500 tabular-nums md:col-span-3">
                      <time dateTime={post.date}>{post.date}</time>
                      <span aria-hidden="true">·</span>
                      <span>{post.category}</span>
                    </div>

                    <div className="min-w-0 md:col-span-9">
                      <h3 className="font-serif text-xl font-semibold tracking-tight text-zinc-950 md:text-2xl">
                        <button
                          type="button"
                          onClick={() => onSelectPost(post)}
                          className="text-left transition-colors hover:text-[#1E3A8A] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1E3A8A]"
                        >
                          {post.title}
                        </button>
                      </h3>
                      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-zinc-600">
                        {searchQuery.trim() ? result.snippet : post.summary}
                      </p>
                      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-zinc-500 tabular-nums">
                        <span>{estimateReadingTime(post.body)} min read</span>
                        {searchQuery.trim() && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[#1E3A8A]">
                              {result.score}% relevance
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => onSelectPost(post)}
                          className="font-medium text-zinc-900 hover:text-[#1E3A8A] hover:underline underline-offset-4"
                        >
                          Read
                        </button>
                      </div>
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
};
