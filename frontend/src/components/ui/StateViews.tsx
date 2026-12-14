"use client";

import React from "react";
import { AlertTriangle, CheckCircle2, Inbox, Loader2, RefreshCw, ShieldAlert } from "lucide-react";

export function LoadingState({ label = "Loading..." }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-slate-400">
      <Loader2 className="h-7 w-7 animate-spin text-amber-500 mb-3" />
      <p className="text-sm">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-10 text-center">
      <Inbox className="mx-auto h-9 w-9 text-slate-500 mb-3" />
      <h3 className="text-base font-semibold text-slate-100">{title}</h3>
      <p className="mt-1 text-sm text-slate-400 max-w-md mx-auto">{description}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-xl border border-rose-900/60 bg-rose-950/20 p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="flex items-start gap-3">
        <AlertTriangle className="h-5 w-5 text-rose-400 shrink-0 mt-0.5" />
        <div>
          <h4 className="text-sm font-semibold text-rose-200">Unable to load data</h4>
          <p className="text-sm text-rose-300/80 mt-0.5">{message}</p>
        </div>
      </div>
      {onRetry && (
        <button
          onClick={onRetry}
          className="inline-flex items-center gap-2 rounded-lg border border-rose-800 bg-rose-950/50 px-3.5 py-2 text-xs font-medium text-rose-200 hover:bg-rose-900/50 transition"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </button>
      )}
    </div>
  );
}

export function PermissionDeniedState({
  message = "Administrator privileges are required to view this section.",
}: {
  message?: string;
}) {
  return (
    <div className="rounded-xl border border-amber-900/50 bg-amber-950/15 p-10 text-center">
      <ShieldAlert className="mx-auto h-9 w-9 text-amber-500 mb-3" />
      <h3 className="text-base font-semibold text-slate-100">Access Restricted</h3>
      <p className="mt-1 text-sm text-slate-400 max-w-md mx-auto">{message}</p>
    </div>
  );
}

export function SuccessBanner({ message }: { message: string }) {
  return (
    <div className="rounded-lg border border-emerald-800/60 bg-emerald-950/30 px-4 py-3 flex items-center gap-2.5 text-sm text-emerald-200">
      <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
      <span>{message}</span>
    </div>
  );
}
