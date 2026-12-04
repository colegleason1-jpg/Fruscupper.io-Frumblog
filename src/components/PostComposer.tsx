import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Download, RefreshCw, Upload } from 'lucide-react';
import type { BlogPost, PostCategory } from '../types/blog';
import {
  parseFrontmatterMarkdown,
  serializePostToMarkdown,
  slugifyTitle,
} from '../utils/markdown';
import { triggerHaptic } from '../utils/haptics';
import {
  getCachedDriveToken,
  initDriveAuth,
  listDriveDraftFiles,
  loadDriveFileText,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  type DriveFileSummary,
} from '../lib/googleDriveAuth';
import { MarkdownArticle } from './MarkdownArticle';

interface PostComposerProps {
  post?: BlogPost;
  authToken: string;
  onCancel: () => void;
  onConflict: () => void;
  onPublishSuccess: (post: BlogPost) => void;
  onBlueskySynced: (posts: BlogPost[]) => void;
}

export const PostComposer: React.FC<PostComposerProps> = ({
  post,
  authToken,
  onCancel,
  onConflict,
  onPublishSuccess,
  onBlueskySynced,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [original] = useState(post);
  const [title, setTitle] = useState(original?.title ?? '');
  const [date, setDate] = useState(original?.date ?? new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState<PostCategory>(original?.category ?? 'Distillation');
  const [summary, setSummary] = useState(original?.summary ?? '');
  const [body, setBody] = useState(original?.body ?? '');
  const [externalUrl, setExternalUrl] = useState(original?.externalRef?.url ?? '');
  const [error, setError] = useState<string | null>(null);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [uploadedFileName, setUploadedFileName] = useState<string | null>(null);

  // Admin-only Google Drive state (token kept strictly in memory)
  const [driveToken, setDriveToken] = useState<string | null>(() =>
    getCachedDriveToken()
  );
  const [driveEmail, setDriveEmail] = useState<string | null>(null);
  const [driveFiles, setDriveFiles] = useState<DriveFileSummary[]>([]);
  const [driveSearch, setDriveSearch] = useState('');
  const [driveLoading, setDriveLoading] = useState(false);

  // Admin-only Bluesky ATProto state
  const [bskyEnvConfigured, setBskyEnvConfigured] = useState(false);
  const [bskyHandle, setBskyHandle] = useState('');
  const [bskyAppPassword, setBskyAppPassword] = useState('');
  const [crossPostBsky, setCrossPostBsky] = useState(false);
  const [bskySyncHandle, setBskySyncHandle] = useState('');
  const [bskyLoading, setBskyLoading] = useState(false);

  useEffect(() => {
    const unsub = initDriveAuth(
      (user, token) => {
        setDriveToken(token);
        setDriveEmail(user.email);
      },
      () => {
        setDriveToken(null);
        setDriveEmail(null);
        setDriveFiles([]);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const loadBskyStatus = async () => {
      try {
        const res = await fetch('/api/bluesky/status', {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          envConfigured: boolean;
          handle: string | null;
        };
        setBskyEnvConfigured(data.envConfigured);
        if (data.handle) {
          setBskyHandle(data.handle);
          setBskySyncHandle(data.handle);
        }
      } catch {
        // Ignore transient errors
      }
    };
    void loadBskyStatus();
  }, [authToken]);

  const handleFileImport = async (file: File) => {
    setError(null);
    const text = await file.text();
    const parsed = parseFrontmatterMarkdown(text, date);
    setTitle(parsed.title);
    setDate(parsed.date);
    setCategory(parsed.category);
    setSummary(parsed.summary);
    setBody(parsed.body);
    setUploadedFileName(file.name);
    triggerHaptic('confirm', true);
  };

  const handleGoogleDriveSignIn = async () => {
    setError(null);
    setDriveLoading(true);
    try {
      const { user, accessToken } = await signInWithGoogleDrive();
      setDriveToken(accessToken);
      setDriveEmail(user.email);
      const files = await listDriveDraftFiles(accessToken);
      setDriveFiles(files);
      triggerHaptic('confirm', true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Google Drive sign-in was cancelled or blocked.'
      );
      triggerHaptic('alert', true);
    } finally {
      setDriveLoading(false);
    }
  };

  const handleRefreshDrive = async () => {
    if (!driveToken) return;
    setError(null);
    setDriveLoading(true);
    try {
      const files = await listDriveDraftFiles(driveToken, driveSearch);
      setDriveFiles(files);
      triggerHaptic('tap', true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to query Google Drive.'
      );
    } finally {
      setDriveLoading(false);
    }
  };

  const handleLoadFromDrive = async (file: DriveFileSummary) => {
    if (!driveToken) return;
    setError(null);
    setDriveLoading(true);
    try {
      const content = await loadDriveFileText(driveToken, file);
      const parsed = parseFrontmatterMarkdown(content, date);
      setTitle(
        parsed.title === 'Untitled Dispatch'
          ? file.name.replace(/\.(md|markdown|txt)$/i, '')
          : parsed.title
      );
      setDate(parsed.date);
      setCategory(parsed.category);
      setSummary(parsed.summary);
      setBody(parsed.body);
      setUploadedFileName(`Google Drive: ${file.name}`);
      setStatusNote(`Loaded "${file.name}" from Google Drive.`);
      triggerHaptic('confirm', true);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to load file from Drive.'
      );
      triggerHaptic('alert', true);
    } finally {
      setDriveLoading(false);
    }
  };

  const handleBlueskySync = async () => {
    setError(null);
    setStatusNote(null);
    if (!bskySyncHandle.trim()) {
      setError('Enter a Bluesky handle (e.g. frumscupper.bsky.social) to import.');
      return;
    }
    setBskyLoading(true);
    try {
      const res = await fetch('/api/bluesky/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ handle: bskySyncHandle.trim() }),
      });
      const data = (await res.json()) as {
        importedCount?: number;
        posts?: BlogPost[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || 'Bluesky sync failed.');
        triggerHaptic('alert', true);
        return;
      }
      if (data.posts && data.posts.length > 0) {
        onBlueskySynced(data.posts);
      }
      setStatusNote(
        `Synced ${data.importedCount ?? 0} new post(s) from @${bskySyncHandle.trim()}.`
      );
      triggerHaptic('confirm', true);
    } catch {
      setError('Unable to reach Bluesky sync endpoint.');
    } finally {
      setBskyLoading(false);
    }
  };

  const validateDraft = (): boolean => {
    if (!title.trim()) {
      setError('Please enter a dispatch title before publishing.');
      triggerHaptic('alert', true);
      return false;
    }
    if (!body.trim()) {
      setError('Please write or upload Markdown body content before publishing.');
      triggerHaptic('alert', true);
      return false;
    }
    return true;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setStatusNote(null);
    if (!validateDraft()) return;

    setSubmitting(true);
    try {
      const res = await fetch(original ? '/api/posts/' + encodeURIComponent(original.id) : '/api/posts', {
        method: original ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
          ...(original ? { 'If-Match': '"' + original.revision + '"' } : {}),
        },
        body: JSON.stringify({
          title: title.trim(),
          category,
          date,
          summary: summary.trim(),
          body: body.trim(),
          externalUrl: externalUrl.trim(),
        }),
      });
      const data = (await res.json()) as { post?: BlogPost; error?: string };
      if (!res.ok || !data.post) {
        if (res.status === 412) onConflict();
        setError(data.error || 'Failed to publish dispatch.');
        triggerHaptic('alert', true);
        return;
      }

      if (crossPostBsky) {
        const bskyRes = await fetch('/api/bluesky/publish', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({
            title: data.post.title,
            summary: data.post.summary,
            slug: data.post.slug,
            identifier: bskyHandle.trim(),
            appPassword: bskyAppPassword.trim(),
          }),
        });
        if (!bskyRes.ok) {
          const bskyErr = (await bskyRes.json()) as { error?: string };
          setError(
            `Saved dispatch to frumscupper.io, but Bluesky cross-post failed: ${bskyErr.error || 'unknown error'}`
          );
          return;
        }
      }

      triggerHaptic('confirm', true);
      onPublishSuccess(data.post);
    } catch {
      setError('Unable to reach server to publish dispatch.');
      triggerHaptic('alert', true);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadDraft = () => {
    setError(null);
    if (!validateDraft()) return;
    const trimmedTitle = title.trim();
    const trimmedBody = body.trim();
    const draftPost: BlogPost = {
      id: 'draft',
      slug: slugifyTitle(trimmedTitle),
      title: trimmedTitle,
      date: date || new Date().toISOString().slice(0, 10),
      category,
      summary:
        summary.trim() ||
        trimmedBody.replace(/[#>*`_\-]/g, '').slice(0, 160).trim(),
      body: trimmedBody,
    };
    const content = serializePostToMarkdown(draftPost);
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = `${draftPost.date}-${draftPost.slug}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
    triggerHaptic('tap', true);
  };

  return (
    <div className="mx-auto max-w-5xl px-6 py-10 md:py-14">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-6">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 transition-colors hover:text-zinc-950 whitespace-nowrap"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {original ? 'Cancel edit' : 'Back to Dispatches'}
        </button>

        <div className="flex items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".md,.markdown,.txt"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void handleFileImport(file);
            }}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 whitespace-nowrap"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Upload .md file
          </button>
          <button
            type="button"
            onClick={handleDownloadDraft}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3.5 py-2 text-xs font-medium text-zinc-800 transition-colors hover:bg-zinc-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export .md
          </button>
        </div>
      </div>

      <div className="mt-8">
        <h1 className="font-serif text-3xl font-semibold tracking-tight text-zinc-950">
          {original ? 'Edit dispatch' : 'Admin Studio & Dispatch Composer'}
        </h1>
        <p className="mt-2 text-sm text-zinc-600">
          Draft in Markdown, upload a local <code className="rounded bg-zinc-100 px-1 py-0.5 font-mono text-xs">.md</code> file, load drafts from your Google Drive, or sync directly with Bluesky.
        </p>
        {uploadedFileName && (
          <p className="mt-2 text-xs font-medium text-[#1E3A8A]">
            Loaded from: {uploadedFileName}
          </p>
        )}
      </div>

      {/* Admin-Only Connectors: Google Drive + Bluesky ATProto */}
      <div className="mt-8 grid gap-6 md:grid-cols-2">
        {/* Google Drive Connector */}
        <section
          aria-label="Google Drive Loader"
          className="rounded-lg border border-zinc-200 bg-white p-5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-serif text-lg font-semibold text-zinc-950">
              Load from Google Drive
            </h2>
            {driveToken && (
              <button
                type="button"
                onClick={() => void signOutGoogleDrive()}
                className="text-xs text-zinc-500 hover:text-zinc-900 hover:underline"
              >
                Disconnect {driveEmail ? `(${driveEmail})` : ''}
              </button>
            )}
          </div>
          <p className="mt-1 text-xs text-zinc-600">
            Admin-only read access to browse your Docs, Markdown, and text drafts in Google Drive.
          </p>

          {!driveToken ? (
            <div className="mt-4">
              <button
                type="button"
                disabled={driveLoading}
                onClick={() => void handleGoogleDriveSignIn()}
                className="inline-flex items-center gap-3 rounded border border-zinc-300 bg-white px-4 py-2 text-sm font-medium text-zinc-800 shadow-2xs transition-colors hover:bg-zinc-50 disabled:opacity-60"
              >
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>{driveLoading ? 'Connecting...' : 'Sign in with Google'}</span>
              </button>
            </div>
          ) : (
            <div className="mt-4 space-y-3">
              <div className="flex gap-2">
                <label htmlFor="drive-file-search" className="sr-only">
                  Search Google Drive files
                </label>
                <input
                  id="drive-file-search"
                  type="text"
                  value={driveSearch}
                  onChange={(e) => setDriveSearch(e.target.value)}
                  placeholder="Filter Drive files by name..."
                  className="flex-1 rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#1E3A8A] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={driveLoading}
                  onClick={() => void handleRefreshDrive()}
                  className="inline-flex items-center gap-1 rounded-md border border-zinc-200 bg-[#FAFAFA] px-3 py-1.5 text-xs font-medium text-zinc-700 hover:bg-zinc-100"
                >
                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                  Search
                </button>
              </div>

              {driveFiles.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No matching Docs or Markdown files found.
                </p>
              ) : (
                <ul className="max-h-40 divide-y divide-zinc-100 overflow-y-auto rounded border border-zinc-100">
                  {driveFiles.map((file) => (
                    <li
                      key={file.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                    >
                      <span className="truncate font-medium text-zinc-800">
                        {file.name}
                      </span>
                      <button
                        type="button"
                        disabled={driveLoading}
                        onClick={() => void handleLoadFromDrive(file)}
                        className="shrink-0 font-medium text-[#1E3A8A] hover:underline"
                      >
                        Load Draft
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>

        {/* Bluesky AT Protocol Sync */}
        <section
          aria-label="Bluesky ATProto Sync"
          className="rounded-lg border border-zinc-200 bg-white p-5"
        >
          <h2 className="font-serif text-lg font-semibold text-zinc-950">
            Bluesky AT Protocol Sync
          </h2>
          <p className="mt-1 text-xs text-zinc-600">
            Pull recent posts from your Bluesky account into the blog, or cross-post new dispatches natively via ATProto XRPC.
          </p>

          <div className="mt-4 space-y-3">
            <div className="flex gap-2">
              <label htmlFor="bsky-sync-handle" className="sr-only">
                Bluesky handle to import
              </label>
              <input
                id="bsky-sync-handle"
                type="text"
                value={bskySyncHandle}
                onChange={(e) => setBskySyncHandle(e.target.value)}
                placeholder="e.g. frumscupper.bsky.social"
                className="flex-1 rounded-md border border-zinc-200 px-3 py-1.5 text-xs text-zinc-900 focus:border-[#1E3A8A] focus:outline-none"
              />
              <button
                type="button"
                disabled={bskyLoading}
                onClick={() => void handleBlueskySync()}
                className="rounded-md border border-zinc-200 bg-[#FAFAFA] px-3 py-1.5 text-xs font-medium text-zinc-800 hover:border-[#1E3A8A] hover:text-[#1E3A8A] whitespace-nowrap"
              >
                {bskyLoading ? 'Syncing...' : 'Import Feed'}
              </button>
            </div>
            <p className="text-[11px] text-zinc-500">
              {bskyEnvConfigured
                ? 'BSKY_IDENTIFIER and BSKY_APP_PASSWORD detected in server environment.'
                : 'Tip: Set BSKY_IDENTIFIER and BSKY_APP_PASSWORD in .env for automatic cross-posting.'}
            </p>
          </div>
        </section>
      </div>

      {statusNote && (
        <div
          role="status"
          className="mt-6 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900"
        >
          {statusNote}
        </div>
      )}

      <div className="mt-8 grid gap-10 lg:grid-cols-12">
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-5 lg:col-span-6"
          noValidate
        >
          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
            >
              {error}
            </div>
          )}

          <div>
            <label
              htmlFor="post-title"
              className="block text-xs font-medium text-zinc-700"
            >
              Title
            </label>
            <input
              id="post-title"
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                if (error) setError(null);
              }}
              placeholder="e.g. Quantizing Router Weights for Edge Inference"
              className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#1E3A8A] focus:outline-none"
              required
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="post-category"
                className="block text-xs font-medium text-zinc-700"
              >
                Category
              </label>
              <select
                id="post-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as PostCategory)}
                className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3 py-2.5 text-sm text-zinc-950 focus:border-[#1E3A8A] focus:outline-none"
              >
                <option value="Distillation">Distillation</option>
                <option value="Architecture">Architecture</option>
                <option value="Release Notes">Release Notes</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="post-date"
                className="block text-xs font-medium text-zinc-700"
              >
                Publish Date
              </label>
              <input
                id="post-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 font-mono text-sm text-zinc-950 focus:border-[#1E3A8A] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="post-summary"
              className="block text-xs font-medium text-zinc-700"
            >
              Summary Deck
            </label>
            <input
              id="post-summary"
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="One concise sentence shown on the index..."
              className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="post-external-url"
              className="block text-xs font-medium text-zinc-700"
            >
              Optional Reference URL (frumscupper.com or Hugging Face)
            </label>
            <input
              id="post-external-url"
              type="url"
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              placeholder="https://huggingface.co/..."
              className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-950 placeholder:text-zinc-400 focus:border-[#1E3A8A] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="post-body"
              className="block text-xs font-medium text-zinc-700"
            >
              Markdown Body
            </label>
            <textarea
              id="post-body"
              rows={11}
              value={body}
              onChange={(e) => {
                setBody(e.target.value);
                if (error) setError(null);
              }}
              placeholder={`## Overview\n\nWrite your distillation note in Markdown...\n\n- Key delta\n- Next step`}
              className="mt-1.5 w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-3 font-mono text-xs leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:border-[#1E3A8A] focus:outline-none"
              required
            />
          </div>

          {/* Optional Bluesky Cross-Post */}
          <div className="rounded-lg border border-zinc-200 bg-white p-4">
            <label className="flex items-center gap-2.5 text-xs font-medium text-zinc-800">
              <input
                type="checkbox"
                checked={crossPostBsky}
                onChange={(e) => setCrossPostBsky(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300 text-[#1E3A8A]"
              />
              <span>Also cross-post dispatch link to Bluesky</span>
            </label>

            {crossPostBsky && !bskyEnvConfigured && (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                <input
                  type="text"
                  aria-label="Bluesky handle"
                  value={bskyHandle}
                  onChange={(e) => setBskyHandle(e.target.value)}
                  placeholder="handle.bsky.social"
                  className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                />
                <input
                  type="password"
                  aria-label="Bluesky App Password"
                  value={bskyAppPassword}
                  onChange={(e) => setBskyAppPassword(e.target.value)}
                  placeholder="App Password (session only)"
                  className="rounded-md border border-zinc-200 px-3 py-1.5 text-xs focus:border-[#1E3A8A] focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#1E3A8A] px-5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#1E3A8A]/90 disabled:opacity-60 whitespace-nowrap"
            >
              {original ? (submitting ? 'Saving…' : 'Save changes') : (submitting ? 'Publishing...' : 'Publish Post')}
            </button>
            <button
              type="button"
              onClick={onCancel}
              className="rounded-lg border border-zinc-200 bg-white px-4 py-2.5 text-sm font-medium text-zinc-700 transition-colors hover:bg-zinc-50 whitespace-nowrap"
            >
              Cancel
            </button>
          </div>
        </form>

        <section
          aria-label="Live Preview"
          className="rounded-lg border border-zinc-200 bg-white p-6 md:p-8 lg:col-span-6"
        >
          <p className="text-xs font-medium tracking-widest text-zinc-400 uppercase">
            Live Typographic Preview
          </p>
          <div className="mt-4 border-b border-zinc-200 pb-5">
            <div className="flex items-center gap-2 text-xs text-zinc-500 tabular-nums">
              <span className="font-medium text-[#1E3A8A]">{category}</span>
              <span aria-hidden="true">·</span>
              <span>{date}</span>
            </div>
            <h2 className="mt-2 font-serif text-2xl font-semibold text-zinc-950">
              {title.trim() || 'Untitled Dispatch'}
            </h2>
            {summary.trim() && (
              <p className="mt-2 text-sm leading-relaxed text-zinc-600">
                {summary.trim()}
              </p>
            )}
          </div>

          <div className="mt-6">
            {body.trim() ? (
              <MarkdownArticle markdown={body} />
            ) : (
              <p className="text-sm text-zinc-400 italic">
                Formatted Markdown preview will appear here as you type, upload a file, or load from Google Drive.
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
