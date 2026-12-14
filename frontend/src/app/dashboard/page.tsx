"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { AlertCircle, Bell, BookOpen, Bot, Calendar, Clock, FileDiff, Search, ShoppingBag } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";

interface Announcement {
  id: string;
  title: string;
  content: string;
  priority: "normal" | "urgent" | "critical";
  created_at: string;
  departments?: { code: string; name: string } | null;
}

interface CampusEvent {
  id: string;
  title: string;
  description: string | null;
  event_type: "event" | "deadline" | "exam" | "workshop";
  location: string | null;
  starts_at: string;
}

const QUICK_LINKS = [
  { label: "AI Assistant", href: "/assistant", icon: Bot, desc: "Ask policy & academic questions" },
  { label: "Knowledge Base", href: "/knowledge", icon: BookOpen, desc: "Browse official circulars" },
  { label: "Policy Diff", href: "/policies", icon: FileDiff, desc: "Compare document versions" },
  { label: "Evidence Explorer", href: "/evidence", icon: Search, desc: "Search exact passages" },
  { label: "Marketplace", href: "/marketplace", icon: ShoppingBag, desc: "Buy & sell campus gear" },
];

export default function DashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [events, setEvents] = useState<CampusEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const [annRes, evtRes] = await Promise.all([
        apiFetch<{ items: Announcement[] }>("/api/v1/announcements"),
        apiFetch<{ items: CampusEvent[] }>("/api/v1/events"),
      ]);
      setAnnouncements(annRes.items);
      setEvents(evtRes.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    if (authLoading) return;
    if (!user) {
      Promise.resolve().then(() => {
        if (active) setLoading(false);
      });
      return;
    }
    Promise.all([
      apiFetch<{ items: Announcement[] }>("/api/v1/announcements"),
      apiFetch<{ items: CampusEvent[] }>("/api/v1/events"),
    ])
      .then(([annRes, evtRes]) => {
        if (!active) return;
        setAnnouncements(annRes.items);
        setEvents(evtRes.items);
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load dashboard.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user]);

  const urgentNotices = announcements.filter((a) => a.priority === "urgent" || a.priority === "critical");
  const deadlines = events.filter((e) => e.event_type === "deadline" || e.event_type === "exam");

  return (
    <AppShell>
      <div className="space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-white tracking-tight">Student Command Centre</h1>
            <p className="text-sm text-slate-400 mt-1">
              {user ? `Signed in as ${user.email}` : "Sign in to view personalized campus notices and deadlines."}
            </p>
          </div>
          {!user && !authLoading && (
            <Link
              href="/login"
              className="inline-flex items-center justify-center rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition"
            >
              Sign In
            </Link>
          )}
        </div>

        {/* Quick Access Grid */}
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {QUICK_LINKS.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="rounded-xl border border-slate-800 bg-[#0f172a] p-4 hover:border-amber-500/40 transition group"
              >
                <Icon className="h-5 w-5 text-amber-400 mb-2.5 group-hover:scale-105 transition" />
                <p className="text-sm font-semibold text-white">{item.label}</p>
                <p className="text-xs text-slate-400 mt-0.5">{item.desc}</p>
              </Link>
            );
          })}
        </section>

        {authLoading || loading ? (
          <LoadingState label="Loading campus updates..." />
        ) : !user ? (
          <EmptyState
            title="Authentication Required"
            description="Sign in with your campus account to view department announcements, urgent notices, and upcoming deadlines."
            action={
              <Link
                href="/login"
                className="inline-flex rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950"
              >
                Go to Sign In
              </Link>
            }
          />
        ) : error ? (
          <ErrorState message={error} onRetry={loadData} />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Announcements & Urgent Notices */}
            <div className="lg:col-span-2 space-y-6">
              {urgentNotices.length > 0 && (
                <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-5 space-y-3">
                  <div className="flex items-center gap-2 text-amber-400 text-sm font-semibold">
                    <AlertCircle className="h-4 w-4" />
                    <span>Urgent Notices ({urgentNotices.length})</span>
                  </div>
                  <div className="space-y-3">
                    {urgentNotices.map((notice) => (
                      <div key={notice.id} className="rounded-lg border border-amber-500/20 bg-[#0b1222] p-4">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-semibold text-white">{notice.title}</h3>
                          <span className="text-[11px] uppercase tracking-wider px-2 py-0.5 rounded bg-amber-500/20 text-amber-300">
                            {notice.priority}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-slate-300">{notice.content}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-5">
                <div className="flex items-center gap-2 text-slate-200 text-sm font-semibold mb-4">
                  <Bell className="h-4 w-4 text-amber-400" />
                  <span>Campus Announcements</span>
                </div>
                {announcements.length === 0 ? (
                  <p className="text-sm text-slate-400">No published announcements right now.</p>
                ) : (
                  <div className="space-y-3">
                    {announcements.map((a) => (
                      <div key={a.id} className="rounded-lg border border-slate-800 bg-[#080d1a] p-4">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-sm font-medium text-white">{a.title}</h3>
                          <span className="text-xs text-slate-500">
                            {a.departments?.code || "Campus-wide"}
                          </span>
                        </div>
                        <p className="mt-1.5 text-sm text-slate-400">{a.content}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Deadlines & Events */}
            <div className="space-y-6">
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-5">
                <div className="flex items-center gap-2 text-slate-200 text-sm font-semibold mb-4">
                  <Clock className="h-4 w-4 text-amber-400" />
                  <span>Academic Deadlines ({deadlines.length})</span>
                </div>
                {deadlines.length === 0 ? (
                  <p className="text-sm text-slate-400">No upcoming deadlines.</p>
                ) : (
                  <div className="space-y-3">
                    {deadlines.map((d) => (
                      <div key={d.id} className="rounded-lg border border-slate-800 bg-[#080d1a] p-3.5">
                        <p className="text-sm font-medium text-white">{d.title}</p>
                        <p className="text-xs text-amber-400 mt-1">
                          {new Date(d.starts_at).toLocaleString()}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-5">
                <div className="flex items-center gap-2 text-slate-200 text-sm font-semibold mb-4">
                  <Calendar className="h-4 w-4 text-amber-400" />
                  <span>Upcoming Events ({events.length})</span>
                </div>
                {events.length === 0 ? (
                  <p className="text-sm text-slate-400">No upcoming campus events.</p>
                ) : (
                  <div className="space-y-3">
                    {events.map((ev) => (
                      <div key={ev.id} className="rounded-lg border border-slate-800 bg-[#080d1a] p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-medium text-white">{ev.title}</p>
                          <span className="text-[10px] uppercase text-slate-400">{ev.event_type}</span>
                        </div>
                        <p className="text-xs text-slate-400 mt-1">
                          {new Date(ev.starts_at).toLocaleDateString()} {ev.location ? `• ${ev.location}` : ""}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
