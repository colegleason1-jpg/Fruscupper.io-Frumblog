/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Header, type ActiveRoute } from './components/Header';
import { PostIndex } from './components/PostIndex';
import { ArticleView } from './components/ArticleView';
import { PostComposer } from './components/PostComposer';
import { PlatformView } from './components/PlatformView';
import { DeployGuide } from './components/DeployGuide';
import { AuthView } from './components/AuthView';
import { Theta0Hub } from './components/Theta0Hub';
import { SpriteStudio } from './components/SpriteStudio';
import { ChainWalletView } from './components/ChainWalletView';
import { AdminChainControl } from './components/AdminChainControl';
import { SEED_POSTS } from './data/seedPosts';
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

export default function App() {
  const [posts, setPosts] = useState<BlogPost[]>(SEED_POSTS);
  const [customIds, setCustomIds] = useState<Set<string>>(new Set());
  const [route, setRoute] = useState<ActiveRoute>('dispatches');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [activePostId, setActivePostId] = useState<string | null>(null);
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
    try {
      const res = await fetch('/api/posts');
      if (!res.ok) return;
      const data = (await res.json()) as {
        posts?: BlogPost[];
        customIds?: string[];
      };
      if (Array.isArray(data.posts)) {
        setPosts(data.posts);
      }
      if (Array.isArray(data.customIds)) {
        setCustomIds(new Set(data.customIds));
      }
    } catch {
      // Fallback to seed posts already loaded in state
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
      setRoute('chain');
      window.history.replaceState({}, '', `${window.location.pathname}#chain`);
    }
  }, [fetchPosts, fetchAuthStatus]);

  const activePost = useMemo(
    () => posts.find((p) => p.id === activePostId) ?? null,
    [posts, activePostId]
  );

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
    setActivePostId(null);
    if (target === 'distillations') {
      setSelectedCategory('Distillation');
      setRoute('distillations');
    } else if (target === 'dispatches') {
      setSelectedCategory('All');
      setRoute('dispatches');
    } else {
      setRoute(target);
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleOpenAuth = (mode: ChainAccountRole = 'public') => {
    setActivePostId(null);
    setAuthInitialMode(mode);
    void fetchAuthStatus(null);
    setRoute('login');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleOpenComposerOrLogin = () => {
    setActivePostId(null);
    if (authToken && authRole === 'admin') {
      setRoute('compose');
    } else if (authToken && authRole === 'public') {
      setRoute('chain');
    } else {
      handleOpenAuth('public');
    }
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleSelectPost = (post: BlogPost) => {
    setActivePostId(post.id);
    setRoute('article');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handlePublishSuccess = (post: BlogPost) => {
    setPosts((prev) =>
      [post, ...prev.filter((item) => item.id !== post.id)].sort((a, b) =>
        b.date.localeCompare(a.date)
      )
    );
    setCustomIds((prev) => new Set(prev).add(post.id));
    setSelectedCategory('All');
    setSearchQuery('');
    setActivePostId(post.id);
    setRoute('article');
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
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
    setCustomIds((prev) => {
      const next = new Set(prev);
      for (const p of imported) next.add(p.id);
      return next;
    });
  };

  const handleDeletePost = async (id: string) => {
    if (!authToken) {
      setRoute('login');
      return;
    }
    try {
      const res = await fetch(`/api/posts/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.ok) {
        setPosts((prev) => prev.filter((p) => p.id !== id));
        setCustomIds((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        setActivePostId(null);
        setRoute('dispatches');
      }
    } catch {
      // Ignore transient network errors
    }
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
            onCancel={() => setRoute('dispatches')}
            onAuthenticated={(token, username, role) => {
              setAuthToken(token);
              setAuthUser(username);
              setAuthRole(role);
              if (role === 'admin') {
                setRequiresSetup(false);
                setRoute('compose');
              } else {
                setRoute('chain');
              }
            }}
          />
        )}

        {route === 'compose' && authToken && authRole === 'admin' && (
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
                  onClick={() => setRoute('chain')}
                  className="text-xs font-medium text-[#1E3A8A] hover:underline"
                >
                  Open My Public-Overlap Wallet →
                </button>
              </div>
            </div>

            {adminSection === 'dispatches' ? (
              <PostComposer
                authToken={authToken}
                onCancel={() => setRoute('dispatches')}
                onPublishSuccess={handlePublishSuccess}
                onBlueskySynced={handleBlueskySynced}
              />
            ) : (
              <div className="mx-auto max-w-5xl px-6 py-10 md:py-14">
                <AdminChainControl
                  authToken={authToken}
                  onOpenWalletView={() => setRoute('chain')}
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
              setRoute('compose');
            }}
            onSignOut={() => {
              setAuthToken(null);
              setAuthUser(null);
              setAuthRole(null);
              setRoute('dispatches');
            }}
          />
        )}

        {route === 'assistant' && (
          <Theta0Hub
            posts={posts}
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
            post={activePost}
            allPosts={posts}
            isCustomPost={
              Boolean(authToken && authRole === 'admin') && customIds.has(activePost.id)
            }
            authToken={authToken}
            onBack={() => {
              setActivePostId(null);
              setRoute('dispatches');
            }}
            onSelectPost={handleSelectPost}
            onDeletePost={(id) => void handleDeletePost(id)}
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
          (route === 'compose' && (!authToken || authRole !== 'admin'))) && (
          <PostIndex
            posts={posts}
            allPostCount={posts.length}
            selectedCategory={selectedCategory}
            searchQuery={searchQuery}
            taxonomy={activeTaxonomy}
            onCategoryChange={(cat) => {
              setSelectedCategory(cat);
              setRoute(cat === 'Distillation' ? 'distillations' : 'dispatches');
            }}
            onSearchChange={setSearchQuery}
            onSelectPost={handleSelectPost}
            onOpenDeployGuide={() => handleNavigate('deploy')}
            onOpenAssistant={() => handleNavigate('assistant')}
            onPrimaryCompose={() => {
              if (authToken && authRole === 'admin') {
                setAdminSection('dispatches');
                setRoute('compose');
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
                  setRoute('dispatches');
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
