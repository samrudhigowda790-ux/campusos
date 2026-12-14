"use client";

import React, { useState } from "react";
import { ExternalLink, Search } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";

interface EvidenceChunk {
  chunk_id: string;
  document_id: string;
  document_title: string;
  document_version: string;
  document_category: string;
  page_number: number;
  content: string;
  hybrid_score: number;
}

export default function EvidenceExplorerPage() {
  const { user, loading: authLoading } = useAuth();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<EvidenceChunk[]>([]);
  const [searched, setSearched] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setError(null);
    setSearched(true);
    try {
      const res = await apiFetch<{ items: EvidenceChunk[] }>(
        `/api/v1/evidence/search?q=${encodeURIComponent(query.trim())}`
      );
      setResults(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Evidence search failed.");
    } finally {
      setLoading(false);
    }
  };

  const openOriginal = async (docId: string) => {
    try {
      const res = await apiFetch<{ signed_url: string }>(`/api/v1/documents/${docId}/download`);
      if (res.signed_url) window.open(res.signed_url, "_blank", "noopener,noreferrer");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Unable to open source document.");
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-semibold text-white">Evidence Explorer</h1>
          <p className="text-sm text-slate-400 mt-1">
            Search exact institutional passages by keyword or meaning. Original source text is shown verbatim.
          </p>
        </div>

        {authLoading ? (
          <LoadingState />
        ) : !user ? (
          <EmptyState
            title="Sign in required"
            description="Sign in to search authorized campus evidence."
          />
        ) : (
          <>
            <form onSubmit={handleSearch} className="flex gap-3">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search e.g. 'minimum attendance requirement' or 'scholarship renewal'..."
                className="flex-1 rounded-lg border border-slate-700 bg-[#0f172a] px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !query.trim()}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <Search className="h-4 w-4" />
                Search
              </button>
            </form>

            {error && <ErrorState message={error} />}

            {loading ? (
              <LoadingState label="Searching indexed passages..." />
            ) : searched && results.length === 0 ? (
              <EmptyState
                title="No matching evidence"
                description="No published institutional passages matched your query."
              />
            ) : (
              <div className="space-y-4">
                {results.map((item) => (
                  <div key={item.chunk_id} className="rounded-xl border border-slate-800 bg-[#0f172a] p-5">
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div>
                        <h3 className="text-sm font-semibold text-white">{item.document_title}</h3>
                        <p className="text-xs text-slate-400">
                          {item.document_category} • v{item.document_version} • Page {item.page_number}
                        </p>
                      </div>
                      <button
                        onClick={() => openOriginal(item.document_id)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-400 hover:text-amber-300"
                      >
                        Open Original
                        <ExternalLink className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <blockquote className="mt-3 border-l-2 border-amber-500/50 pl-3.5 text-sm text-slate-300 leading-relaxed">
                      {item.content}
                    </blockquote>
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </AppShell>
  );
}
