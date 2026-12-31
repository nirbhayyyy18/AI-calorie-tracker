'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  Activity,
  BarChart3,
  BookOpen,
  Bot,
  Droplets,
  FileUp,
  Flame,
  LayoutDashboard,
  Loader2,
  LogIn,
  LogOut,
  Menu,
  PlusCircle,
  Scale,
  Settings,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useAuth } from './AuthProvider';
import { NotificationsBell } from './NotificationsBell';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/add-meal', label: 'Add Meal', icon: PlusCircle },
  { href: '/import', label: 'Import', icon: FileUp },
  { href: '/diary', label: 'Food Diary', icon: UtensilsCrossed },
  { href: '/activity', label: 'Activity', icon: Activity },
  { href: '/weight', label: 'Weight & Goals', icon: Scale },
  { href: '/water', label: 'Water', icon: Droplets },
  { href: '/foods', label: 'Foods & Recipes', icon: BookOpen },
  { href: '/assistant', label: 'AI Assistant', icon: Bot },
  { href: '/reports', label: 'Reports', icon: BarChart3 },
  { href: '/settings', label: 'Profile & Settings', icon: Settings },
];

const MOBILE_PRIMARY = [
  { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { href: '/diary', label: 'Diary', icon: UtensilsCrossed },
  { href: '/add-meal', label: 'Add', icon: PlusCircle, highlight: true },
  { href: '/assistant', label: 'AI', icon: Bot },
];

const PUBLIC_PATHS = new Set(['/', '/login']);

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, loading, configured, signOut } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);

  const isPublic = PUBLIC_PATHS.has(pathname);

  useEffect(() => {
    if (!isPublic && !loading && !user) {
      router.replace('/login');
    }
  }, [isPublic, loading, user, router]);

  // Public pages (Landing / Login) render full-width without app chrome
  if (isPublic) {
    return <div className="min-h-screen bg-surface">{children}</div>;
  }

  // Protected pages never flash charts or empty dashboard before auth resolves
  if (loading || !user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-surface text-slate-600">
        <Loader2 className="h-6 w-6 animate-spin text-brand-700" />
        <p className="text-xs font-medium">
          {loading ? 'Checking your session…' : 'Redirecting to sign in…'}
        </p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-surface">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200/80 bg-white lg:flex">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-700 text-white shadow-sm">
              <Flame className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold text-slate-900">AI Calorie Tracker</p>
              <p className="text-[11px] font-medium text-slate-500">Nutrition &amp; Fitness</p>
            </div>
          </div>
          <NotificationsBell />
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? 'bg-brand-50 text-brand-800'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`h-4.5 w-4.5 ${active ? 'text-brand-700' : 'text-slate-400'}`} />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-3">
          <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-semibold text-slate-800">
                {user.email ?? 'Signed in'}
              </p>
              <p className="text-[10px] text-slate-500">Personal account</p>
            </div>
            <button
              onClick={async () => {
                await signOut();
                router.replace('/');
              }}
              className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white hover:text-rose-600"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Header */}
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 py-3 backdrop-blur lg:hidden">
          <Link href="/dashboard" className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-white">
              <Flame className="h-4 w-4" />
            </div>
            <span className="text-sm font-bold text-slate-900">CalorieAI</span>
          </Link>
          <div className="flex items-center gap-1">
            <NotificationsBell />
            <button
              onClick={() => setMenuOpen(true)}
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>
        </header>

        {!configured ? (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900">
            <span className="font-semibold">Setup mode:</span> Add Supabase keys to{' '}
            <code className="rounded bg-amber-100 px-1 py-0.5">frontend/.env.local</code>.
          </div>
        ) : null}

        <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-5 sm:px-6 lg:pb-10 lg:pt-7">
          {children}
        </main>
      </div>

      {/* Mobile Drawer */}
      {menuOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div className="flex-1 bg-slate-900/40" onClick={() => setMenuOpen(false)} />
          <div className="flex w-72 flex-col bg-white p-4 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">All Sections</span>
              <button
                onClick={() => setMenuOpen(false)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
                aria-label="Close menu"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex-1 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
                const active = pathname === href;
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMenuOpen(false)}
                    className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium ${
                      active ? 'bg-brand-50 text-brand-800' : 'text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <Icon className="h-4.5 w-4.5" />
                    {label}
                  </Link>
                );
              })}
            </nav>
            <button
              onClick={async () => {
                setMenuOpen(false);
                await signOut();
                router.replace('/');
              }}
              className="btn-secondary mt-3 w-full text-rose-600"
            >
              <LogOut className="h-4 w-4" />
              Sign out
            </button>
          </div>
        </div>
      ) : null}

      {/* Mobile Bottom Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-30 flex items-center justify-around border-t border-slate-200 bg-white/95 px-2 pb-safe pt-2 backdrop-blur lg:hidden">
        {MOBILE_PRIMARY.map(({ href, label, icon: Icon, highlight }) => {
          const active = pathname === href;
          return (
            <Link
              key={href}
              href={href}
              className={`flex flex-col items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-semibold transition ${
                highlight || active ? 'text-brand-700' : 'text-slate-500'
              }`}
            >
              <Icon className={highlight ? 'h-6 w-6' : 'h-5 w-5'} />
              {label}
            </Link>
          );
        })}
        <button
          onClick={() => setMenuOpen(true)}
          className="flex flex-col items-center gap-1 rounded-xl px-3 py-1.5 text-[11px] font-semibold text-slate-500"
        >
          <Menu className="h-5 w-5" />
          More
        </button>
      </nav>
    </div>
  );
}
