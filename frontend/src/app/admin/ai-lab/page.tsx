"use client";

import React, { useEffect, useState } from "react";
import { Activity } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ErrorState, LoadingState, PermissionDeniedState } from "@/components/ui/StateViews";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";

interface AiMetrics {
  total_responses: number;
  avg_latency_ms: number | null;
  insufficient_evidence_rate: number | null;
  total_tokens_used: number;
  feedback_summary: {
    total: number;
    thumbs_up: number;
    thumbs_down: number;
  };
  quality_scores: {
    groundedness: number | null;
    citation_validity: number | null;
    retrieval_relevance: number | null;
    completeness: number | null;
  };
}

export default function AiPerformanceLabPage() {
  const { user, loading: authLoading } = useAuth();
  const [metrics, setMetrics] = useState<AiMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (authLoading) return;
    if (!user?.is_admin) {
      Promise.resolve().then(() => {
        if (active) setLoading(false);
      });
      return;
    }
    apiFetch<AiMetrics>("/api/v1/admin/ai-metrics")
      .then((res) => {
        if (active) setMetrics(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load AI metrics.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user]);

  const fmtScore = (val: number | null) => (val !== null ? `${Math.round(val * 100)}%` : "No evaluations yet");

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex items-center gap-2.5">
          <Activity className="h-6 w-6 text-amber-400" />
          <div>
            <h1 className="text-2xl font-semibold text-white">AI Performance Lab</h1>
            <p className="text-sm text-slate-400">
              Live metrics computed strictly from recorded assistant responses and evaluations.
            </p>
          </div>
        </div>

        {authLoading || loading ? (
          <LoadingState label="Aggregating AI telemetry..." />
        ) : !user?.is_admin ? (
          <PermissionDeniedState />
        ) : error ? (
          <ErrorState message={error} />
        ) : metrics ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4">
                <p className="text-xs text-slate-400">Recorded Responses</p>
                <p className="text-2xl font-semibold text-white mt-1">{metrics.total_responses}</p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4">
                <p className="text-xs text-slate-400">Avg Response Latency</p>
                <p className="text-2xl font-semibold text-white mt-1">
                  {metrics.avg_latency_ms !== null ? `${metrics.avg_latency_ms} ms` : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4">
                <p className="text-xs text-slate-400">Insufficient Evidence Rate</p>
                <p className="text-2xl font-semibold text-white mt-1">
                  {metrics.insufficient_evidence_rate !== null
                    ? `${Math.round(metrics.insufficient_evidence_rate * 100)}%`
                    : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4">
                <p className="text-xs text-slate-400">Total Tokens Used</p>
                <p className="text-2xl font-semibold text-white mt-1">{metrics.total_tokens_used.toLocaleString()}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">Evaluation Quality Scores</h2>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Groundedness</span>
                    <span className="text-white font-medium">{fmtScore(metrics.quality_scores.groundedness)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Citation Validity</span>
                    <span className="text-white font-medium">{fmtScore(metrics.quality_scores.citation_validity)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Retrieval Relevance</span>
                    <span className="text-white font-medium">{fmtScore(metrics.quality_scores.retrieval_relevance)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Answer Completeness</span>
                    <span className="text-white font-medium">{fmtScore(metrics.quality_scores.completeness)}</span>
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">User Feedback</h2>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-slate-400">Total Ratings</span>
                    <span className="text-white font-medium">{metrics.feedback_summary.total}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Helpful (Thumbs Up)</span>
                    <span className="text-emerald-400 font-medium">{metrics.feedback_summary.thumbs_up}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Needs Improvement (Thumbs Down)</span>
                    <span className="text-rose-400 font-medium">{metrics.feedback_summary.thumbs_down}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
}
