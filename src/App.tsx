/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Header, type ActiveRoute } from './components/Header';
import { PostIndex } from './components/PostIndex';
import { ArticleView } from './components/ArticleView';
import { PlatformView } from './components/PlatformView';
import { DeployGuide } from './components/DeployGuide';
import { AuthView } from './components/AuthView';
import { Theta0Hub } from './components/Theta0Hub';
import { SpriteStudio } from './components/SpriteStudio';
import { ChainWalletView } from './components/ChainWalletView';
import { AdminChainControl } from './components/AdminChainControl';
import type { BlogPost } from './types/blog';
import type { Theta0Action } from './theta0/engine';
import type { ChainAccountRole } from './theta0/blockchain';
import { cloneTaxonomy, TAXONOMY_PRESETS } from './theta0/taxonomy';
import type {
  DomainTaxonomy,
  FrumscupperCorpusTelemetry,
  Orientation3D,
} from './theta0/types';
import {
  analyzePostMetrics,
  type CopilotStateSnapshot,
} from './utils/lowCompute';

const PostComposer = lazy(() =>
  import('./components/PostComposer').then(({ PostComposer }) => ({ default: PostComposer }))
);

const screens = [
  'dispatches', 'distillations', 'assistant', 'chain', 'sprites', 'platform', 'deploy', 'compose', 'login',
] as const;
type Screen = (typeof screens)[number];

function currentFragment(): string {
  return window.location.hash.slice(1) || 'dispatches';
}

export default function App() {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [catalogStatus, setCatalogStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const catalogRequest = useRef(0);
  const [fragment, setFragment] = useState(currentFragment);
  const editing = fragment.startsWith('edit/');
  const route: ActiveRoute = editing ? 'compose' : screens.find((screen) => screen === fragment) ?? 'article';
  const [selectedCategory, setSelectedCategory] = useState<string>(() =>
    currentFragment() === 'distillations' ? 'Distillation' : 'All'
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activeTaxonomy, setActiveTaxonomy] = useState<DomainTaxonomy>(() =>
    cloneTaxonomy(TAXONOMY_PRESETS['frumscupper-ai'])
  );
  const [orientation, setOrientation] = useState<Orientation3D>({
    azimuthDeg: 0,
    pitchDeg: 20,
    rollDeg: 0,
  });
  const [activeSpriteId, setActiveSpriteId] = useState<string>('theta0-gyro');

  // Auth token kept strictly in JS/React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authUser, setAuthUser] = useState<string | null>(null);
  const [authRole, setAuthRole] = useState<ChainAccountRole | null>(null);
  const [authInitialMode, setAuthInitialMode] = useState<ChainAccountRole>('public');
  const [adminSection, setAdminSection] = useState<'dispatches' | 'chain'>('dispatches');
  const [requiresSetup, setRequiresSetup] = useState<boolean>(false);
  const [envConfigured, setEnvConfigured] = useState<boolean>(false);
  const [pendingStripeReturn, setPendingStripeReturn] = useState<{
    sessionId: string;
    packId: string;
  } | null>(null);

  const fetchPosts = useCallback(async () => {
    const request = ++catalogRequest.current;
    setCatalogStatus(status => status === 'error' ? 'loading' : status);
    try {
      const res = await fetch('/api/posts', { signal: AbortSignal.timeout(30_000) });
      if (!res.ok) throw new Error();
      const data = (await res.json()) as { posts?: BlogPost[] };
      if (!Array.isArray(data.posts)) throw new Error();
      if (request !== catalogRequest.current) return;
      setPosts(data.posts);
      setCatalogStatus('ready');
    } catch {
      if (request === catalogRequest.current) setCatalogStatus('error');
    }
  }, []);

  const fetchAuthStatus = useCallback(async (token: string | null) => {
    try {
      const res = await fetch('/api/auth/status', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        authenticated: boolean;
        username: string | null;
        role: ChainAccountRole | null;
        requiresSetup: boolean;
        envConfigured: boolean;
      };
      setRequiresSetup(data.requiresSetup);
      setEnvConfigured(data.envConfigured);
      if (!data.authenticated && token) {
        setAuthToken(null);
        setAuthUser(null);
        setAuthRole(null);
      } else if (data.authenticated && data.username) {
        setAuthUser(data.username);
        setAuthRole(data.role ?? null);
      }
    } catch {
      // Ignore transient network errors on initial check
    }
  }, []);

  useEffect(() => {
    void fetchPosts();
    void fetchAuthStatus(null);
    const params = new URLSearchParams(window.location.search);
    const sid = params.get('stripe_session_id');
    const packId = params.get('pack_id') || '';
    if (sid) {
      setPendingStripeReturn({ sessionId: sid, packId });
      setFragment('chain');
      window.history.replaceState({}, '', `${window.location.pathname}#chain`);
    }
  }, [fetchPosts, fetchAuthStatus]);

  useEffect(() => {
    const syncLocation = () => {
      const next = currentFragment();
      setFragment(next);
      if (next === 'distillations') setSelectedCategory('Distillation');
      if (next === 'dispatches') setSelectedCategory('All');
    };
    window.addEventListener('hashchange', syncLocation);
    window.addEventListener('popstate', syncLocation);
    return () => {
      window.removeEventListener('hashchange', syncLocation);
      window.removeEventListener('popstate', syncLocation);
    };
  }, []);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [fragment]);

  const activePost = useMemo(() => {
    const slug = fragment.replace(/^(?:dispatch|edit)\//, '');
    return posts.find((post) => encodeURIComponent(post.slug) === slug || post.id === slug) ?? null;
  }, [posts, fragment]);

  const corpusTelemetry = useMemo<FrumscupperCorpusTelemetry>(() => {
    if (posts.length === 0) {
      return {
        dispatchCount: 0,
        meanReadabilityGrade: 11,
        meanLexicalDiversityPct: 65,
        selectedCategory,
        searchQuery,
        activeSpriteId,
        orientation,
      };
    }
    const metrics = posts.map((p) => analyzePostMetrics(p));
    const meanGrade =
      metrics.reduce((acc, m) => acc + m.readabilityGrade, 0) / metrics.length;
    const meanDiv =
      metrics.reduce((acc, m) => acc + m.lexicalDiversityPct, 0) / metrics.length;
    return {
      dispatchCount: posts.length,
      meanReadabilityGrade: Number(meanGrade.toFixed(1)),
      meanLexicalDiversityPct: Math.round(meanDiv),
      selectedCategory,
      searchQuery,
      activeSpriteId,
      orientation,
    };
  }, [posts, selectedCategory, searchQuery, activeSpriteId, orientation]);

  function navigate(next: Screen | `dispatch/${string}` | `edit/${string}`) {
    if (currentFragment() === next) {
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    window.history.pushState(null, '', `#${next}`);
    setFragment(next);
  }

  const handleNavigate = (
    target:
      | 'dispatches'
      | 'distillations'
      | 'assistant'
      | 'chain'
      | 'sprites'
      | 'platform'
      | 'deploy'
  ) => {
    if (target === 'distillations') {
      setSelectedCategory('Distillation');
      navigate('distillations');
    } else if (target === 'dispatches') {
      setSelectedCategory('All');
      navigate('dispatches');
    } else {
      navigate(target);
    }
  };

  const handleOpenAuth = (mode: ChainAccountRole = 'public') => {
    setAuthInitialMode(mode);
    void fetchAuthStatus(null);
    navigate('login');
  };

  const handleOpenComposerOrLogin = () => {
    if (authToken && authRole === 'admin') {
      navigate('compose');
    } else if (authToken && authRole === 'public') {
      navigate('chain');
    } else {
      handleOpenAuth('public');
    }
  };

  const handleSelectPost = (post: BlogPost) => {
    navigate(`dispatch/${encodeURIComponent(post.slug)}`);
  };

  const handlePublishSuccess = (post: BlogPost) => {
    setPosts((prev) =>
      [post, ...prev.filter((item) => item.id !== post.id)].sort((a, b) =>
        b.date.localeCompare(a.date)
      )
    );
    setSelectedCategory('All');
    setSearchQuery('');
    navigate(`dispatch/${encodeURIComponent(post.slug)}`);
  };

  const handleBlueskySynced = (imported: BlogPost[]) => {
    if (imported.length === 0) return;
    setPosts((prev) => {
      const merged = new Map<string, BlogPost>();
      for (const p of prev) merged.set(p.id, p);
      for (const p of imported) merged.set(p.id, p);
      return Array.from(merged.values()).sort((a, b) =>
        b.date.localeCompare(a.date)
      );
    });
  };

  const handleDeletePost = async (post: BlogPost) => {
    const res = await fetch(`/api/posts/${encodeURIComponent(post.id)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authToken}`, 'If-Match': '"' + post.revision + '"' },
    });
    if (!res.ok) {
      if (res.status === 412 || res.status === 404) await fetchPosts();
      throw new Error((await res.json()).error || 'Unable to delete this dispatch.');
    }
    setPosts(prev => prev.filter(p => p.id !== post.id));
    navigate('dispatches');
  };

  const handleTheta0Action = (target: Theta0Action['target']) => {
    if (target === 'compose' || target === 'login') {
      handleOpenComposerOrLogin();
    } else {
      handleNavigate(target);
    }
  };

  const handleApplyCopilotState = (next: CopilotStateSnapshot) => {
    setSelectedCategory(next.selectedCategory);
    setSearchQuery(next.searchQuery);
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#FAFAFA] text-zinc-950">
      <Header
        activeRoute={route}
        isAuthenticated={Boolean(authToken)}
        authRole={authRole}
        onNavigate={handleNavigate}
        onPrimaryAction={handleOpenComposerOrLogin}
      />

      <main className="flex-1">
        {route === 'login' && (
          <AuthView
            requiresSetup={requiresSetup}
            envConfigured={envConfigured}
            initialMode={authInitialMode}
            onCancel={() => navigate('dispatches')}
            onAuthenticated={(token, username, role) => {
              setAuthToken(token);
              setAuthUser(username);
              setAuthRole(role);
              if (role === 'admin') {
                setRequiresSetup(false);
                navigate('compose');
              } else {
                navigate('chain');
              }
            }}
          />
        )}

        {(route === 'dispatches' || route === 'distillations' || route === 'article' || editing) && catalogStatus !== 'ready' && (
          <p role="status" className="mx-auto max-w-5xl px-6 py-8">
            {catalogStatus === 'loading' ? 'Loading dispatches…' : <>Unable to load the published dispatches. <button className="underline" onClick={() => void fetchPosts()}>Retry</button></>}
          </p>
        )}
        {editing && catalogStatus === 'ready' && !activePost && <p role="status" className="mx-auto max-w-5xl px-6 py-8">This dispatch no longer exists.</p>}
        {route === 'compose' && authToken && authRole === 'admin' && (!editing || activePost) && (
          <div>
            <div className="border-b border-zinc-200 bg-white">
              <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-6 py-3">
                <div role="tablist" aria-label="Admin Studio Modules" className="flex items-center gap-2">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={adminSection === 'dispatches'}
                    onClick={() => setAdminSection('dispatches')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                      adminSection === 'dispatches'
                        ? 'bg-[#1E3A8A] text-white'
                        : 'bg-zinc-100 text-zinc-700 hover:text-zinc-950'
                    }`}
                  >
                    Dispatch Studio &amp; Connectors
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={adminSection === 'chain'}
                    onClick={() => setAdminSection('chain')}
                    className={`rounded-md px-3 py-1.5 text-xs font-medium ${
                      adminSection === 'chain'
                        ? 'bg-[#1E3A8A] text-white'
                        : 'bg-zinc-100 text-zinc-700 hover:text-zinc-950'
                    }`}
                  >
                    FRUM-CHAIN &amp; Token Control
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('chain')}
                  className="text-xs font-medium text-[#1E3A8A] hover:underline"
                >
                  Open My Public-Overlap Wallet →
                </button>
              </div>
            </div>

            {adminSection === 'dispatches' ? (
              <Suspense fallback={<p role="status" className="p-6 text-sm">Opening the dispatch studio…</p>}>
                <PostComposer
                  key={editing ? activePost?.id : 'new'}
                  post={editing ? activePost ?? undefined : undefined}
                  authToken={authToken}
                  onCancel={() => editing && activePost ? handleSelectPost(activePost) : navigate('dispatches')}
                  onConflict={() => void fetchPosts()}
                  onPublishSuccess={handlePublishSuccess}
                  onBlueskySynced={handleBlueskySynced}
                />
              </Suspense>
            ) : (
              <div className="mx-auto max-w-5xl px-6 py-10 md:py-14">
                <AdminChainControl
                  authToken={authToken}
                  onOpenWalletView={() => navigate('chain')}
                />
              </div>
            )}
          </div>
        )}

        {route === 'chain' && (
          <ChainWalletView
            authToken={authToken}
            authUser={authUser}
            authRole={authRole}
            pendingStripeReturn={pendingStripeReturn}
            onClearStripeReturn={() => setPendingStripeReturn(null)}
            onOpenAuth={handleOpenAuth}
            onOpenAdminControl={() => {
              setAdminSection('chain');
              navigate('compose');
            }}
            onSignOut={() => {
              setAuthToken(null);
              setAuthUser(null);
              setAuthRole(null);
              navigate('dispatches');
            }}
          />
        )}

        {route === 'assistant' && (
          <Theta0Hub
            posts={posts}
            catalogStatus={catalogStatus}
            onRetryCatalog={fetchPosts}
            taxonomy={activeTaxonomy}
            onTaxonomyChange={setActiveTaxonomy}
            telemetry={corpusTelemetry}
            onOrientationChange={setOrientation}
            currentState={{ selectedCategory, searchQuery }}
            onApplyState={handleApplyCopilotState}
            onSelectPost={handleSelectPost}
            onExecuteAction={handleTheta0Action}
          />
        )}

        {route === 'sprites' && (
          <SpriteStudio
            orientation={orientation}
            onOrientationChange={setOrientation}
            activeSpriteId={activeSpriteId}
            onActiveSpriteIdChange={setActiveSpriteId}
          />
        )}

        {route === 'article' && activePost && (
          <ArticleView
            key={activePost.id}
            post={activePost}
            allPosts={posts}
            authToken={authRole === 'admin' ? authToken : null}
            onEditPost={() => { setAdminSection('dispatches'); navigate(`edit/${encodeURIComponent(activePost.slug)}`); }}
            onBack={() => navigate('dispatches')}
            onSelectPost={handleSelectPost}
            onDeletePost={() => handleDeletePost(activePost)}
          />
        )}

        {route === 'platform' && (
          <PlatformView
            onOpenDispatches={() => handleNavigate('dispatches')}
            onOpenDeployGuide={() => handleNavigate('deploy')}
            onOpenSprites={() => handleNavigate('sprites')}
          />
        )}

        {route === 'deploy' && <DeployGuide />}

        {(route === 'dispatches' ||
          route === 'distillations' ||
          (route === 'article' && !activePost) ||
          (route === 'compose' && (!authToken || authRole !== 'admin'))) && catalogStatus === 'ready' && (
          <PostIndex
            posts={posts}
            allPostCount={posts.length}
            selectedCategory={selectedCategory}
            searchQuery={searchQuery}
            taxonomy={activeTaxonomy}
            onCategoryChange={(cat) => {
              setSelectedCategory(cat);
              navigate(cat === 'Distillation' ? 'distillations' : 'dispatches');
            }}
            onSearchChange={setSearchQuery}
            onOpenDeployGuide={() => handleNavigate('deploy')}
            onOpenAssistant={() => handleNavigate('assistant')}
            onPrimaryCompose={() => {
              if (authToken && authRole === 'admin') {
                setAdminSection('dispatches');
                navigate('compose');
              } else {
                handleOpenAuth('admin');
              }
            }}
          />
        )}
      </main>

      <footer className="border-t border-zinc-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col gap-4 px-6 py-8 text-xs text-zinc-500 sm:flex-row sm:items-center sm:justify-between">
          <p>
            <span className="font-medium text-zinc-800">frumscupper.io</span> — Static &amp; CPU-indexed distillation notes
          </p>
          <div className="flex flex-wrap items-center gap-6">
            <a
              href="https://www.frumscupper.com"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-zinc-950 hover:underline underline-offset-4"
            >
              www.frumscupper.com
            </a>
            <a
              href="https://huggingface.co"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-zinc-950 hover:underline underline-offset-4"
            >
              Hugging Face
            </a>
            <a
              href="/rss.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="hover:text-zinc-950 hover:underline underline-offset-4"
            >
              RSS
            </a>
            <button
              type="button"
              onClick={() => handleNavigate('deploy')}
              className="hover:text-zinc-950 hover:underline underline-offset-4"
            >
              Deploy Guide
            </button>
            {authToken ? (
              <button
                type="button"
                onClick={() => {
                  setAuthToken(null);
                  setAuthUser(null);
                  setAuthRole(null);
                  navigate('dispatches');
                }}
                className="font-medium text-zinc-700 hover:text-zinc-950 hover:underline underline-offset-4"
              >
                Sign Out ({authUser} · {authRole})
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleOpenAuth('admin')}
                className="font-medium text-zinc-700 hover:text-zinc-950 hover:underline underline-offset-4"
              >
                Author / Admin Sign In
              </button>
            )}
          </div>
        </div>
      </footer>
    </div>
  );
}
