"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Shield } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ErrorState, LoadingState, PermissionDeniedState, SuccessBanner } from "@/components/ui/StateViews";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";

interface AdminOverview {
  total_users: number;
  total_documents: number;
  total_listings: number;
  open_reports: number;
}

interface ReportItem {
  id: string;
  reason: string;
  details: string | null;
  status: string;
  marketplace_listings?: { title: string; status: string } | null;
}

interface AuditLogItem {
  id: string;
  action: string;
  resource_type: string;
  resource_id: string | null;
  created_at: string;
}

interface UserItem {
  id: string;
  email: string;
  full_name: string;
  user_roles?: { roles?: { name: string } | null }[];
}

export default function AdminDashboardPage() {
  const { user, loading: authLoading } = useAuth();
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [logs, setLogs] = useState<AuditLogItem[]>([]);
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Announcement form
  const [annTitle, setAnnTitle] = useState("");
  const [annContent, setAnnContent] = useState("");
  const [annPriority, setAnnPriority] = useState("normal");

  // Event form
  const [evtTitle, setEvtTitle] = useState("");
  const [evtType, setEvtType] = useState("event");
  const [evtDate, setEvtDate] = useState("");
  const [evtLocation, setEvtLocation] = useState("");

  const loadAdmin = useCallback(async () => {
    if (!user?.is_admin) return;
    setLoading(true);
    setError(null);
    try {
      const [ov, rep, aud, usr] = await Promise.all([
        apiFetch<AdminOverview>("/api/v1/admin/overview"),
        apiFetch<{ items: ReportItem[] }>("/api/v1/admin/reports"),
        apiFetch<{ items: AuditLogItem[] }>("/api/v1/admin/audit-logs"),
        apiFetch<{ items: UserItem[] }>("/api/v1/admin/users"),
      ]);
      setOverview(ov);
      setReports(rep.items);
      setLogs(aud.items);
      setUsers(usr.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load admin console.");
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    let active = true;
    if (authLoading) return;
    if (!user?.is_admin) {
      Promise.resolve().then(() => {
        if (active) setLoading(false);
      });
      return;
    }
    Promise.all([
      apiFetch<AdminOverview>("/api/v1/admin/overview"),
      apiFetch<{ items: ReportItem[] }>("/api/v1/admin/reports"),
      apiFetch<{ items: AuditLogItem[] }>("/api/v1/admin/audit-logs"),
      apiFetch<{ items: UserItem[] }>("/api/v1/admin/users"),
    ])
      .then(([ov, rep, aud, usr]) => {
        if (!active) return;
        setOverview(ov);
        setReports(rep.items);
        setLogs(aud.items);
        setUsers(usr.items);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load admin console.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user]);

  const publishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch("/api/v1/announcements", {
        method: "POST",
        body: JSON.stringify({
          title: annTitle,
          content: annContent,
          priority: annPriority,
          is_published: true,
        }),
      });
      setAnnTitle("");
      setAnnContent("");
      setSuccess("Announcement published.");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to publish announcement.");
    }
  };

  const createEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    try {
      await apiFetch("/api/v1/events", {
        method: "POST",
        body: JSON.stringify({
          title: evtTitle,
          event_type: evtType,
          starts_at: new Date(evtDate).toISOString(),
          location: evtLocation || null,
          is_published: true,
        }),
      });
      setEvtTitle("");
      setEvtDate("");
      setEvtLocation("");
      setSuccess("Event / deadline published.");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to create event.");
    }
  };

  const updateUserRole = async (userId: string, roleName: "student" | "admin") => {
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/v1/admin/users/${userId}/role`, {
        method: "PATCH",
        body: JSON.stringify({ role_name: roleName }),
      });
      setSuccess(`Updated user role to ${roleName}.`);
      loadAdmin();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Role update failed.");
    }
  };

  const moderateReport = async (reportId: string, removeListing: boolean) => {
    try {
      await apiFetch(`/api/v1/admin/reports/${reportId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "resolved", remove_listing: removeListing }),
      });
      loadAdmin();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Moderation action failed.");
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center gap-2.5">
          <Shield className="h-6 w-6 text-amber-400" />
          <h1 className="text-2xl font-semibold text-white">Administrator Console</h1>
        </div>

        {authLoading || loading ? (
          <LoadingState label="Loading admin console..." />
        ) : !user?.is_admin ? (
          <PermissionDeniedState />
        ) : (
          <>
            {success && <SuccessBanner message={success} />}
            {error && <ErrorState message={error} onRetry={loadAdmin} />}

            {overview && (
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4">
                  <p className="text-xs text-slate-400">Total Users</p>
                  <p className="text-2xl font-semibold text-white mt-1">{overview.total_users}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4">
                  <p className="text-xs text-slate-400">Knowledge Documents</p>
                  <p className="text-2xl font-semibold text-white mt-1">{overview.total_documents}</p>
                </div>
                <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4">
                  <p className="text-xs text-slate-400">Marketplace Listings</p>
                  <p className="text-2xl font-semibold text-white mt-1">{overview.total_listings}</p>
                </div>
                <div className="rounded-xl border border-amber-500/30 bg-[#0f172a] p-4">
                  <p className="text-xs text-amber-400">Open Reports</p>
                  <p className="text-2xl font-semibold text-white mt-1">{overview.open_reports}</p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form onSubmit={publishAnnouncement} className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">Publish Campus Announcement</h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Announcement title"
                    value={annTitle}
                    onChange={(e) => setAnnTitle(e.target.value)}
                    className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2 text-sm text-white"
                  />
                  <select
                    value={annPriority}
                    onChange={(e) => setAnnPriority(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2 text-sm text-white"
                  >
                    <option value="normal">Normal Priority</option>
                    <option value="urgent">Urgent Notice</option>
                    <option value="critical">Critical Alert</option>
                  </select>
                </div>
                <textarea
                  required
                  rows={2}
                  placeholder="Announcement details..."
                  value={annContent}
                  onChange={(e) => setAnnContent(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2 text-sm text-white"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  Publish Announcement
                </button>
              </form>

              <form onSubmit={createEvent} className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">Create Event / Academic Deadline</h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Event or deadline title"
                    value={evtTitle}
                    onChange={(e) => setEvtTitle(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2 text-sm text-white"
                  />
                  <select
                    value={evtType}
                    onChange={(e) => setEvtType(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2 text-sm text-white"
                  >
                    <option value="event">Campus Event</option>
                    <option value="deadline">Academic Deadline</option>
                    <option value="exam">Examination</option>
                    <option value="workshop">Workshop</option>
                  </select>
                  <input
                    type="datetime-local"
                    required
                    value={evtDate}
                    onChange={(e) => setEvtDate(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="text"
                    placeholder="Location (optional)"
                    value={evtLocation}
                    onChange={(e) => setEvtLocation(e.target.value)}
                    className="rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2 text-sm text-white"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                >
                  Publish Event
                </button>
              </form>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white">User &amp; Role Management</h2>
              {users.length === 0 ? (
                <p className="text-xs text-slate-400">No users found.</p>
              ) : (
                <div className="space-y-2">
                  {users.slice(0, 15).map((u) => {
                    const currentRole = u.user_roles?.[0]?.roles?.name || "student";
                    return (
                      <div key={u.id} className="rounded-lg border border-slate-800 bg-[#080d1a] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-medium text-white">{u.full_name}</span>
                          <span className="text-slate-400 ml-2">{u.email}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="uppercase text-amber-400">{currentRole}</span>
                          <button
                            onClick={() => updateUserRole(u.id, currentRole === "admin" ? "student" : "admin")}
                            className="px-2.5 py-1 rounded bg-slate-800 text-slate-200 hover:bg-slate-700"
                          >
                            Switch to {currentRole === "admin" ? "student" : "admin"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">Marketplace Moderation Queue</h2>
                {reports.length === 0 ? (
                  <p className="text-xs text-slate-400">No listing reports.</p>
                ) : (
                  reports.map((r) => (
                    <div key={r.id} className="rounded-lg border border-slate-800 bg-[#080d1a] p-3.5 text-xs space-y-2">
                      <div className="flex justify-between">
                        <span className="font-semibold text-white">{r.marketplace_listings?.title || "Listing"}</span>
                        <span className="uppercase text-amber-400">{r.status}</span>
                      </div>
                      <p className="text-slate-400">{r.reason}: {r.details}</p>
                      {r.status === "open" && (
                        <div className="flex gap-2">
                          <button
                            onClick={() => moderateReport(r.id, true)}
                            className="px-2.5 py-1 rounded bg-rose-500/20 text-rose-300"
                          >
                            Remove Listing
                          </button>
                          <button
                            onClick={() => moderateReport(r.id, false)}
                            className="px-2.5 py-1 rounded bg-slate-800 text-slate-300"
                          >
                            Resolve Without Removal
                          </button>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">Recent Audit Logs</h2>
                {logs.length === 0 ? (
                  <p className="text-xs text-slate-400">No audit events recorded yet.</p>
                ) : (
                  logs.slice(0, 10).map((log) => (
                    <div key={log.id} className="rounded-lg border border-slate-800 bg-[#080d1a] p-3 text-xs flex justify-between">
                      <span className="text-slate-200 font-medium">{log.action} ({log.resource_type})</span>
                      <span className="text-slate-500">{new Date(log.created_at).toLocaleString()}</span>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </AppShell>
  );
}
