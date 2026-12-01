import React from 'react';
import type { ChainAccountRole } from '../theta0/blockchain';
import { triggerHaptic } from '../utils/haptics';

export type ActiveRoute =
  | 'dispatches'
  | 'distillations'
  | 'assistant'
  | 'chain'
  | 'sprites'
  | 'platform'
  | 'deploy'
  | 'compose'
  | 'article'
  | 'login';

interface HeaderProps {
  activeRoute: ActiveRoute;
  isAuthenticated: boolean;
  authRole: ChainAccountRole | null;
  onNavigate: (
    route: 'dispatches' | 'assistant' | 'chain' | 'sprites' | 'platform' | 'deploy'
  ) => void;
  onPrimaryAction: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  activeRoute,
  isAuthenticated,
  authRole,
  onNavigate,
  onPrimaryAction,
}) => {
  const navItems: Array<{
    id: 'dispatches' | 'assistant' | 'chain' | 'sprites' | 'platform' | 'deploy';
    label: string;
  }> = [
    { id: 'dispatches', label: 'Dispatches' },
    { id: 'assistant', label: 'Theta-0' },
    { id: 'chain', label: 'Chain & Wallet' },
    { id: 'sprites', label: 'Sprites' },
    { id: 'platform', label: 'Platform' },
    { id: 'deploy', label: 'Deploy Guide' },
  ];

  const primaryLabel = !isAuthenticated
    ? 'Sign In'
    : authRole === 'admin'
      ? 'Admin Studio'
      : 'My Wallet';

  return (
    <header className="md:sticky md:top-0 z-30 border-b border-zinc-200 bg-[#FAFAFA]/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-5xl items-center justify-between gap-6 px-6 py-3.5 md:py-4">
        <a
          href="#dispatches"
          onClick={(e) => {
            e.preventDefault();
            triggerHaptic('tap');
            onNavigate('dispatches');
          }}
          className="font-serif text-xl font-bold tracking-tight text-zinc-950 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1E3A8A]"
        >
          frumscupper.io
        </a>

        <nav
          aria-label="Primary"
          className="hidden md:flex items-center gap-5 text-sm font-medium text-zinc-600"
        >
          {navItems.map((item) => {
            const isActive =
              activeRoute === item.id ||
              (item.id === 'dispatches' && activeRoute === 'distillations');
            return (
              <a
                key={item.id}
                href={`#${item.id}`}
                onClick={(e) => {
                  e.preventDefault();
                  triggerHaptic('tap');
                  onNavigate(item.id);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`whitespace-nowrap shrink-0 py-1 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#1E3A8A] ${
                  isActive
                    ? 'text-zinc-950 underline decoration-[#1E3A8A] decoration-2 underline-offset-8'
                    : 'hover:text-zinc-950 hover:underline hover:decoration-zinc-300 hover:underline-offset-8'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={() => {
              triggerHaptic('tap');
              onPrimaryAction();
            }}
            className="rounded-lg bg-[#1E3A8A] px-4 py-2 text-sm font-medium text-white transition-colors duration-150 hover:bg-[#1E3A8A]/90 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A8A]"
          >
            {primaryLabel}
          </button>
        </div>
      </div>

      <nav
        aria-label="Mobile Navigation"
        className="flex md:hidden items-center gap-5 overflow-x-auto border-t border-zinc-200/80 px-6 py-2.5 text-xs font-medium text-zinc-600"
      >
        {navItems.map((item) => {
          const isActive =
            activeRoute === item.id ||
            (item.id === 'dispatches' && activeRoute === 'distillations');
          return (
            <a
              key={item.id}
              href={`#${item.id}`}
              onClick={(e) => {
                e.preventDefault();
                triggerHaptic('tap');
                onNavigate(item.id);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`whitespace-nowrap shrink-0 py-1 ${
                isActive ? 'font-semibold text-[#1E3A8A]' : 'text-zinc-600'
              }`}
            >
              {item.label}
            </a>
          );
        })}
      </nav>
    </header>
  );
};
