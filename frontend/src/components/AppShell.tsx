"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  BookOpen,
  Bot,
  FileDiff,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  Shield,
  ShoppingBag,
  X,
} from "lucide-react";
import { useAuth } from "./AuthProvider";

interface NavItem {
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STUDENT_NAV: NavItem[] = [
  { label: "Command Centre", href: "/dashboard", icon: LayoutDashboard },
  { label: "AI Campus Assistant", href: "/assistant", icon: Bot },
  { label: "Knowledge Base", href: "/knowledge", icon: BookOpen },
  { label: "Policy Intelligence", href: "/policies", icon: FileDiff },
  { label: "Evidence Explorer", href: "/evidence", icon: Search },
  { label: "Campus Marketplace", href: "/marketplace", icon: ShoppingBag },
];

const ADMIN_NAV: NavItem[] = [
  { label: "Admin Console", href: "/admin", icon: Shield },
  { label: "AI Performance Lab", href: "/admin/ai-lab", icon: Activity },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const renderLinks = (items: NavItem[]) =>
    items.map((item) => {
      const active = pathname === item.href || (item.href !== "/admin" && pathname.startsWith(item.href + "/"));
      const Icon = item.icon;
      return (
        <Link
          key={item.href}
          href={item.href}
          onClick={() => setMobileOpen(false)}
          className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition ${
            active
              ? "bg-amber-500/15 text-amber-400 border border-amber-500/30"
              : "text-slate-300 hover:bg-slate-800/70 hover:text-white border border-transparent"
          }`}
        >
          <Icon className="h-4 w-4 shrink-0" />
          <span>{item.label}</span>
        </Link>
      );
    });

  return (
    <div className="min-h-screen flex bg-[#080d1a] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col border-r border-slate-800/80 bg-[#0b1222]">
        <div className="h-16 flex items-center px-5 border-b border-slate-800/80">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-amber-500 flex items-center justify-center text-slate-950 font-bold text-sm">
              CO
            </div>
            <div>
              <span className="font-semibold tracking-tight text-white">Campus OS</span>
              <span className="block text-[10px] uppercase tracking-widest text-slate-400">
                Platform
              </span>
            </div>
          </Link>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
          <div>
            <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Campus Core
            </p>
            <div className="space-y-1">{renderLinks(STUDENT_NAV)}</div>
          </div>

          {user?.is_admin && (
            <div>
              <p className="px-3 mb-2 text-[11px] font-semibold uppercase tracking-wider text-amber-500/80">
                Administration
              </p>
              <div className="space-y-1">{renderLinks(ADMIN_NAV)}</div>
            </div>
          )}
        </nav>

        <div className="p-4 border-t border-slate-800/80">
          {user ? (
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-xs font-medium text-slate-200 truncate">{user.email}</p>
                <p className="text-[11px] text-slate-400 capitalize">{user.roles.join(", ")}</p>
              </div>
              <button
                onClick={signOut}
                title="Sign out"
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white transition"
              >
                <LogOut className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              className="block w-full text-center rounded-lg bg-amber-500 px-3 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition"
            >
              Sign In
            </Link>
          )}
        </div>
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="lg:hidden h-14 flex items-center justify-between px-4 border-b border-slate-800 bg-[#0b1222]">
          <Link href="/" className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-md bg-amber-500 flex items-center justify-center text-slate-950 font-bold text-xs">
              CO
            </div>
            <span className="font-semibold text-sm text-white">Campus OS</span>
          </Link>
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle navigation"
            className="p-2 rounded-lg text-slate-300 hover:bg-slate-800"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </header>

        {mobileOpen && (
          <div className="lg:hidden border-b border-slate-800 bg-[#0b1222] px-4 py-4 space-y-4">
            <div className="space-y-1">{renderLinks(STUDENT_NAV)}</div>
            {user?.is_admin && (
              <div className="pt-2 border-t border-slate-800 space-y-1">
                {renderLinks(ADMIN_NAV)}
              </div>
            )}
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
