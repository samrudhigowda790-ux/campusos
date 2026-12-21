"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Download, FileText, Upload } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from "@/components/ui/StateViews";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";

interface CampusDocument {
  id: string;
  title: string;
  description: string | null;
  category: string;
  version: string;
  status: "draft" | "published" | "archived" | "withdrawn";
  file_type: string;
  page_count: number;
  created_at: string;
}

export default function KnowledgeBasePage() {
  const { user, loading: authLoading } = useAuth();
  const [docs, setDocs] = useState<CampusDocument[]>([]);
  const [categoryFilter, setCategoryFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Admin upload state
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Academic Policy");
  const [version, setVersion] = useState("1.0");
  const [file, setFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);

  const loadDocs = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const qs = categoryFilter ? `?category=${encodeURIComponent(categoryFilter)}` : "";
      const res = await apiFetch<{ items: CampusDocument[] }>(`/api/v1/documents${qs}`);
      setDocs(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load documents.");
    } finally {
      setLoading(false);
    }
  }, [user, categoryFilter]);

  useEffect(() => {
    let active = true;
    if (authLoading) return;
    if (!user) {
      Promise.resolve().then(() => {
        if (active) setLoading(false);
      });
      return;
    }
    const qs = categoryFilter ? `?category=${encodeURIComponent(categoryFilter)}` : "";
    apiFetch<{ items: CampusDocument[] }>(`/api/v1/documents${qs}`)
      .then((res) => {
        if (active) {
          setDocs(res.items);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load documents.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user, categoryFilter]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return;
    setUploading(true);
    setError(null);
    setSuccess(null);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("title", title);
      form.append("category", category);
      form.append("version", version);
      form.append("publish_now", "true");
      const res = await apiFetch<{ chunks_indexed: number }>("/api/v1/documents/upload", {
        method: "POST",
        body: form,
      });
      setSuccess(`Document uploaded and indexed (${res.chunks_indexed} chunks).`);
      setTitle("");
      setFile(null);
      loadDocs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Upload failed.");
    } finally {
      setUploading(false);
    }
  };

  const handleStatusChange = async (docId: string, status: string) => {
    try {
      await apiFetch(`/api/v1/documents/${docId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      loadDocs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Status update failed.");
    }
  };

  const handleDownload = async (docId: string) => {
    try {
      const res = await apiFetch<{ signed_url: string }>(`/api/v1/documents/${docId}/download`);
      if (res.signed_url) window.open(res.signed_url, "_blank", "noopener,noreferrer");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to generate signed download URL.");
    }
  };

  const handleReplace = async (docId: string, replacementFile: File) => {
    setError(null);
    setSuccess(null);
    try {
      const form = new FormData();
      form.append("file", replacementFile);
      const res = await apiFetch<{ chunks_indexed: number }>(`/api/v1/documents/${docId}/replace`, {
        method: "POST",
        body: form,
      });
      setSuccess(`Document replaced and re-indexed (${res.chunks_indexed} chunks).`);
      loadDocs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Document replacement failed.");
    }
  };

  const handleDelete = async (docId: string, docTitle: string) => {
    if (!window.confirm(`Delete "${docTitle}"? This removes the file and its indexed chunks.`)) return;
    setError(null);
    setSuccess(null);
    try {
      await apiFetch(`/api/v1/documents/${docId}`, { method: "DELETE" });
      setSuccess("Document deleted.");
      loadDocs();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-white">Campus Knowledge Base</h1>
            <p className="text-sm text-slate-400 mt-1">
              Authorized institutional circulars, academic handbooks, and official policies.
            </p>
          </div>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#0f172a] px-3 py-2 text-sm text-slate-200"
          >
            <option value="">All Categories</option>
            <option value="Academic Policy">Academic Policy</option>
            <option value="Examination">Examination</option>
            <option value="Hostel & Campus">Hostel &amp; Campus</option>
            <option value="Department Circular">Department Circular</option>
          </select>
        </div>

        {success && <SuccessBanner message={success} />}
        {error && <ErrorState message={error} onRetry={loadDocs} />}

        {user?.is_admin && (
          <form
            onSubmit={handleUpload}
            className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 space-y-4"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-amber-400">
              <Upload className="h-4 w-4" />
              <span>Admin: Upload &amp; Index Institutional Document (PDF / DOCX)</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input
                type="text"
                required
                placeholder="Document title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2 text-sm text-white"
              />
              <input
                type="text"
                required
                placeholder="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2 text-sm text-white"
              />
              <input
                type="text"
                required
                placeholder="Version (e.g. 2.0)"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                className="rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2 text-sm text-white"
              />
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <input
                type="file"
                accept=".pdf,.docx"
                required
                onChange={(e) => setFile(e.target.files?.[0] || null)}
                className="text-xs text-slate-300"
              />
              <button
                type="submit"
                disabled={uploading}
                className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {uploading ? "Processing & Embedding..." : "Upload & Publish"}
              </button>
            </div>
          </form>
        )}

        {authLoading || loading ? (
          <LoadingState label="Loading documents..." />
        ) : !user ? (
          <EmptyState
            title="Sign in required"
            description="Sign in to browse and download authorized institutional documents."
          />
        ) : docs.length === 0 ? (
          <EmptyState
            title="No documents found"
            description="No published institutional documents match your current filter."
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {docs.map((doc) => (
              <div
                key={doc.id}
                className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 flex flex-col justify-between gap-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <FileText className="h-5 w-5 text-amber-400 shrink-0" />
                      <h3 className="text-base font-semibold text-white">{doc.title}</h3>
                    </div>
                    <span className="text-[11px] uppercase px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      v{doc.version}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-400">
                    {doc.category} • {doc.file_type.toUpperCase()} • {doc.page_count} pages • Status:{" "}
                    <span className="text-slate-200">{doc.status}</span>
                  </p>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-800">
                  <button
                    onClick={() => handleDownload(doc.id)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:text-amber-300"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Open Original
                  </button>

                  {user.is_admin && (
                    <div className="flex items-center gap-2">
                      {doc.status !== "published" && (
                        <button
                          onClick={() => handleStatusChange(doc.id, "published")}
                          className="text-xs px-2 py-1 rounded bg-emerald-500/15 text-emerald-300"
                        >
                          Publish
                        </button>
                      )}
                      {doc.status !== "archived" && (
                        <button
                          onClick={() => handleStatusChange(doc.id, "archived")}
                          className="text-xs px-2 py-1 rounded bg-slate-800 text-slate-300"
                        >
                          Archive
                        </button>
                      )}
                      {doc.status !== "withdrawn" && (
                        <button
                          onClick={() => handleStatusChange(doc.id, "withdrawn")}
                          className="text-xs px-2 py-1 rounded bg-rose-500/15 text-rose-300"
                        >
                          Withdraw
                        </button>
                      )}
                      <label className="text-xs px-2 py-1 rounded bg-slate-800 text-slate-200 hover:bg-slate-700 cursor-pointer">
                        Replace
                        <input
                          type="file"
                          accept=".pdf,.docx"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleReplace(doc.id, f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <button
                        onClick={() => handleDelete(doc.id, doc.title)}
                        className="text-xs px-2 py-1 rounded bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
