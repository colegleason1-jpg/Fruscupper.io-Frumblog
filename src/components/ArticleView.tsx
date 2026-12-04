import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Download, Pencil, Send, Trash2 } from 'lucide-react';
import type { BlogPost } from '../types/blog';
import { estimateReadingTime, serializePostToMarkdown } from '../utils/markdown';
import { analyzePostMetrics, findRelatedPosts } from '../utils/lowCompute';
import { triggerHaptic } from '../utils/haptics';
import { MarkdownArticle } from './MarkdownArticle';

interface ArticleViewProps {
  post: BlogPost;
  allPosts: BlogPost[];
  authToken: string | null;
  onBack: () => void;
  onSelectPost: (post: BlogPost) => void;
  onEditPost: () => void;
  onDeletePost: () => Promise<void>;
}

export const ArticleView: React.FC<ArticleViewProps> = ({
  post,
  allPosts,
  authToken,
  onBack,
  onSelectPost,
  onEditPost,
  onDeletePost,
}) => {
  const [bskyNotice, setBskyNotice] = useState<string | null>(null);
  const [bskyBusy, setBskyBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');

  async function deletePost() {
    setDeleting(true);
    setDeleteError('');
    try {
      await onDeletePost();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : 'Unable to delete this dispatch.');
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  const metrics = useMemo(() => analyzePostMetrics(post), [post]);
  const related = useMemo(
    () => findRelatedPosts(post, allPosts, 2),
    [post, allPosts]
  );

  const handleDownloadMarkdown = () => {
    const content = serializePostToMarkdown(post);
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${post.date}-${post.slug}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
    triggerHaptic('tap', true);
  };

  const handleCrossPostBluesky = async () => {
    if (!authToken) return;
    setBskyBusy(true);
    setBskyNotice(null);
    try {
      const res = await fetch('/api/bluesky/publish', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title: post.title,
          summary: post.summary,
          slug: post.slug,
        }),
      });
      const data = (await res.json()) as { webUrl?: string; error?: string };
      if (!res.ok) {
        setBskyNotice(data.error || 'Unable to post to Bluesky.');
        triggerHaptic('alert', true);
        return;
      }
      setBskyNotice(`Posted to Bluesky: ${data.webUrl}`);
      triggerHaptic('confirm', true);
    } catch {
      setBskyNotice('Unable to reach Bluesky endpoint.');
    } finally {
      setBskyBusy(false);
    }
  };

  return (
    <article className="mx-auto max-w-3xl px-6 py-10 md:py-16">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-6">
        <button
          type="button"
          onClick={() => {
            triggerHaptic('tap');
            onBack();
          }}
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-950 whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1E3A8A]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to Dispatches
        </button>

        <div className="flex flex-wrap items-center gap-3">
          {authToken && (
            <button
              type="button"
              disabled={bskyBusy}
              onClick={() => void handleCrossPostBluesky()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1E3A8A] transition-colors hover:bg-zinc-50 whitespace-nowrap"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              {bskyBusy ? 'Posting...' : 'Post to Bluesky'}
            </button>
          )}

          <button
            type="button"
            onClick={handleDownloadMarkdown}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 hover:text-zinc-950 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export .md
          </button>

          {authToken && <>
            <button type="button" onClick={onEditPost}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50">
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
            </button>
            <button
              type="button"
              onClick={() => {
                triggerHaptic('alert', true);
                setDeleteError('');
                setConfirmDelete(true);
              }}
              aria-label={`Delete '${post.title}'`}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 transition-colors hover:bg-red-50 whitespace-nowrap"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              Delete
            </button>
          </>}
        </div>
      </div>

      {authToken && confirmDelete && (
        <div className="mt-4 rounded-lg border border-red-200 p-4 text-sm" aria-label="Confirm deletion" role="group">
          <p>Delete “{post.title}” from the published dispatches?</p>
          <button type="button" disabled={deleting} onClick={() => void deletePost()} className="mt-2 mr-5 font-medium text-red-700">
            {deleting ? 'Deleting…' : 'Confirm delete'}
          </button>
          <button type="button" disabled={deleting} onClick={() => setConfirmDelete(false)}>Cancel</button>
        </div>
      )}
      {deleteError && <p role="alert" className="mt-4 text-sm text-red-700">{deleteError}</p>}
      {bskyNotice && (
        <div
          role="status"
          className="mt-4 rounded-lg border border-zinc-200 bg-white px-4 py-3 text-xs text-zinc-700"
        >
          {bskyNotice}
        </div>
      )}

      <header className="mt-10 border-b border-zinc-200 pb-8">
        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 tabular-nums">
          <span className="font-medium text-[#1E3A8A]">{post.category}</span>
          <span aria-hidden="true">·</span>
          <time dateTime={post.date}>{post.date}</time>
          <span aria-hidden="true">·</span>
          <span>{estimateReadingTime(post.body)} min read</span>
          <span aria-hidden="true">·</span>
          <span>Grade {metrics.readabilityGrade}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">SimHash {metrics.simhashHex.slice(0, 8)}</span>
        </div>

        <h1 className="mt-4 font-serif text-3xl font-semibold tracking-tight text-zinc-950 md:text-5xl md:leading-[1.12]">
          {post.title}
        </h1>

        <p className="mt-5 text-lg leading-relaxed text-zinc-600">
          {post.summary}
        </p>

        <p className="mt-3 text-xs text-zinc-500">
          CPU Keywords: {metrics.topKeywords.join(' · ')}
        </p>

        {post.externalRef && (
          <div className="mt-5">
            <a
              href={post.externalRef.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#1E3A8A] hover:underline underline-offset-4"
            >
              Reference: {post.externalRef.label}
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        )}
      </header>

      <div className="mt-10 max-w-2xl">
        <MarkdownArticle markdown={post.body} />
      </div>

      {/* Low-compute SimHash Related Dispatches */}
      {related.length > 0 && (
        <section
          aria-label="Related Dispatches"
          className="mt-14 border-t border-zinc-200 pt-8"
        >
          <p className="text-xs font-medium tracking-widest text-zinc-500 uppercase">
            Related Dispatches · 64-Bit SimHash Distance
          </p>
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {related.map((item) => (
              <div
                key={item.post.id}
                className="rounded-lg border border-zinc-200 bg-white p-4"
              >
                <div className="flex items-center justify-between text-[11px] text-zinc-500 tabular-nums">
                  <span>{item.post.category}</span>
                  <span className="font-mono text-[#1E3A8A]">
                    {item.similarityPct}% SimHash ({item.hammingDistance} bits)
                  </span>
                </div>
                <h2 className="mt-2 font-serif text-base font-semibold text-zinc-950">
                  <button
                    type="button"
                    onClick={() => {
                      triggerHaptic('tap');
                      onSelectPost(item.post);
                    }}
                    className="text-left hover:text-[#1E3A8A]"
                  >
                    {item.post.title}
                  </button>
                </h2>
              </div>
            ))}
          </div>
        </section>
      )}

      <footer className="mt-12 border-t border-zinc-200 pt-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-sm font-medium text-zinc-900">
              Published on frumscupper.io
            </p>
            <p className="text-xs text-zinc-500">
              Public distillation layer for www.frumscupper.com
            </p>
          </div>
          <a
            href="https://www.frumscupper.com"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[#1E3A8A]/90 whitespace-nowrap"
          >
            Launch frumscupper.com
            <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </footer>
    </article>
  );
};
