"use client";

import React, { useEffect, useState } from "react";
import { FileDiff, Sparkles } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";

interface DocOption {
  id: string;
  title: string;
  version: string;
}

interface DiffItem {
  change_type: "added" | "removed" | "modified";
  base_text: string | null;
  target_text: string | null;
  base_line_range: string | null;
  target_line_range: string | null;
}

interface CompareResult {
  added_count: number;
  removed_count: number;
  modified_count: number;
  items: DiffItem[];
  ai_explanation: string;
}

export default function PoliciesPage() {
  const { user, loading: authLoading } = useAuth();
  const [docs, setDocs] = useState<DocOption[]>([]);
  const [baseId, setBaseId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [result, setResult] = useState<CompareResult | null>(null);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    apiFetch<{ items: DocOption[] }>("/api/v1/documents")
      .then((res) => setDocs(res.items))
      .catch(() => {});
  }, [user]);

  const handleCompare = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!baseId || !targetId) return;
    setComparing(true);
    setError(null);
    try {
      const res = await apiFetch<CompareResult>("/api/v1/policies/compare", {
        method: "POST",
        body: JSON.stringify({ base_document_id: baseId, target_document_id: targetId }),
      });
      setResult(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Comparison failed.");
    } finally {
      setComparing(false);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-white">Policy Intelligence</h1>
          <p className="text-sm text-slate-400 mt-1">
            Deterministic line-level policy comparison paired with AI-generated change explanations.
          </p>
        </div>

        {authLoading ? (
          <LoadingState />
        ) : !user ? (
          <EmptyState
            title="Sign in required"
            description="Sign in to compare institutional policy versions."
          />
        ) : (
          <>
            <form
              onSubmit={handleCompare}
              className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 grid grid-cols-1 md:grid-cols-3 gap-4 items-end"
            >
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Base Version (Older)
                </label>
                <select
                  required
                  value={baseId}
                  onChange={(e) => setBaseId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2.5 text-sm text-white"
                >
                  <option value="">Select document...</option>
                  {docs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} (v{d.version})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Target Version (Newer)
                </label>
                <select
                  required
                  value={targetId}
                  onChange={(e) => setTargetId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2.5 text-sm text-white"
                >
                  <option value="">Select document...</option>
                  {docs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.title} (v{d.version})
                    </option>
                  ))}
                </select>
              </div>
              <button
                type="submit"
                disabled={comparing || !baseId || !targetId}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <FileDiff className="h-4 w-4" />
                {comparing ? "Comparing..." : "Compare Policies"}
              </button>
            </form>

            {error && <ErrorState message={error} />}

            {result && (
              <div className="space-y-6">
                <div className="grid grid-cols-3 gap-4">
                  <div className="rounded-xl border border-emerald-800/40 bg-emerald-950/20 p-4">
                    <p className="text-xs text-emerald-300">Added Lines</p>
                    <p className="text-2xl font-semibold text-white mt-1">{result.added_count}</p>
                  </div>
                  <div className="rounded-xl border border-rose-800/40 bg-rose-950/20 p-4">
                    <p className="text-xs text-rose-300">Removed Lines</p>
                    <p className="text-2xl font-semibold text-white mt-1">{result.removed_count}</p>
                  </div>
                  <div className="rounded-xl border border-amber-800/40 bg-amber-950/20 p-4">
                    <p className="text-xs text-amber-300">Modified Lines</p>
                    <p className="text-2xl font-semibold text-white mt-1">{result.modified_count}</p>
                  </div>
                </div>

                <div className="rounded-xl border border-amber-500/30 bg-[#0f172a] p-5">
                  <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-400 mb-2">
                    <Sparkles className="h-4 w-4" />
                    <span>AI Explanation of Deterministic Diff</span>
                  </div>
                  <p className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">
                    {result.ai_explanation}
                  </p>
                </div>

                <div className="space-y-3">
                  <h2 className="text-sm font-semibold text-slate-200">Exact Textual Differences</h2>
                  {result.items.map((item, idx) => (
                    <div key={idx} className="rounded-xl border border-slate-800 bg-[#0f172a] p-4 space-y-2">
                      <span className="inline-block text-[11px] uppercase font-semibold px-2 py-0.5 rounded bg-slate-800 text-amber-300">
                        {item.change_type}
                      </span>
                      {item.base_text && (
                        <div className="rounded-lg bg-rose-950/25 border border-rose-900/40 p-3 text-xs text-rose-200 whitespace-pre-wrap">
                          - {item.base_text}
                        </div>
                      )}
                      {item.target_text && (
                        <div className="rounded-lg bg-emerald-950/25 border border-emerald-900/40 p-3 text-xs text-emerald-200 whitespace-pre-wrap">
                          + {item.target_text}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
