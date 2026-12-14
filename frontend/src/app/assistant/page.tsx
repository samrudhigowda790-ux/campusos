"use client";

import React, { useEffect, useState, useCallback } from "react";
import { AlertTriangle, BookOpen, Bot, MessageSquare, Plus, Send, ThumbsDown, ThumbsUp } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";

interface ChatSession {
  id: string;
  title: string;
  created_at: string;
}

interface CitationItem {
  document_id: string;
  document_title?: string;
  document_version?: string;
  page_number: number;
  content?: string;
  excerpt?: string;
  documents?: { title: string; version: string; category: string } | null;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  insufficient_evidence: boolean;
  latency_ms?: number;
  citations?: CitationItem[];
}

export default function AssistantPage() {
  const { user, loading: authLoading } = useAuth();
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSessions = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ items: ChatSession[] }>("/api/v1/chat/sessions");
      setSessions(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load chat history.");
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
    apiFetch<{ items: ChatSession[] }>("/api/v1/chat/sessions")
      .then((res) => {
        if (active) setSessions(res.items);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load chat history.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user]);

  const selectSession = async (sessionId: string) => {
    setActiveSessionId(sessionId);
    setError(null);
    try {
      const res = await apiFetch<{ items: ChatMessage[] }>(`/api/v1/chat/sessions/${sessionId}/messages`);
      setMessages(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load messages.");
    }
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!question.trim() || asking) return;
    setAsking(true);
    setError(null);

    const q = question.trim();
    setQuestion("");

    try {
      const res = await apiFetch<{
        session_id: string;
        message: ChatMessage;
        citations: CitationItem[];
      }>("/api/v1/chat/ask", {
        method: "POST",
        body: JSON.stringify({ question: q, session_id: activeSessionId }),
      });
      if (!activeSessionId) {
        setActiveSessionId(res.session_id);
        loadSessions();
      }
      setMessages((prev) => [
        ...prev,
        { id: `u-${Date.now()}`, role: "user", content: q, insufficient_evidence: false },
        { ...res.message, citations: res.citations },
      ]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to get response.");
    } finally {
      setAsking(false);
    }
  };

  const sendFeedback = async (messageId: string, rating: "up" | "down") => {
    try {
      await apiFetch("/api/v1/chat/feedback", {
        method: "POST",
        body: JSON.stringify({ message_id: messageId, rating }),
      });
    } catch {
      // ignore transient feedback errors
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-white">AI Campus Assistant</h1>
            <p className="text-sm text-slate-400 mt-1">
              Answers grounded strictly in published institutional documents with page citations.
            </p>
          </div>
          <button
            onClick={() => {
              setActiveSessionId(null);
              setMessages([]);
            }}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0f172a] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 transition"
          >
            <Plus className="h-4 w-4 text-amber-400" />
            New Conversation
          </button>
        </div>

        {authLoading || loading ? (
          <LoadingState label="Loading assistant..." />
        ) : !user ? (
          <EmptyState
            title="Sign in required"
            description="Sign in to ask questions against authorized campus documents."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            {/* Chat History Sidebar */}
            <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-4 space-y-2 h-fit">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 px-2 mb-2">
                Recent Sessions
              </p>
              {sessions.length === 0 ? (
                <p className="text-xs text-slate-500 px-2">No previous conversations.</p>
              ) : (
                sessions.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => selectSession(s.id)}
                    className={`w-full text-left flex items-center gap-2 rounded-lg px-3 py-2 text-xs transition ${
                      activeSessionId === s.id
                        ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                        : "text-slate-300 hover:bg-slate-800/70"
                    }`}
                  >
                    <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate">{s.title}</span>
                  </button>
                ))
              )}
            </div>

            {/* Chat Workspace */}
            <div className="lg:col-span-3 flex flex-col rounded-xl border border-slate-800 bg-[#0f172a] min-h-[540px]">
              <div className="flex-1 p-5 space-y-5 overflow-y-auto max-h-[600px]">
                {messages.length === 0 ? (
                  <div className="py-16 text-center text-slate-400">
                    <Bot className="h-10 w-10 text-amber-400 mx-auto mb-3" />
                    <p className="text-sm font-medium text-slate-200">Ask about campus policies, exams, or circulars</p>
                    <p className="text-xs text-slate-500 mt-1">
                      If the Knowledge Base lacks evidence, the assistant will explicitly tell you.
                    </p>
                  </div>
                ) : (
                  messages.map((m) => (
                    <div
                      key={m.id}
                      className={`rounded-xl p-4 ${
                        m.role === "user"
                          ? "bg-[#1a253b] ml-auto max-w-2xl border border-slate-700"
                          : "bg-[#080d1a] border border-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                          {m.role === "user" ? "You" : "Campus OS Assistant"}
                        </span>
                        {m.role === "assistant" && m.insufficient_evidence && (
                          <span className="inline-flex items-center gap-1 text-[11px] text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded">
                            <AlertTriangle className="h-3 w-3" />
                            Insufficient Evidence
                          </span>
                        )}
                      </div>
                      <p className="text-sm text-slate-200 whitespace-pre-wrap leading-relaxed">{m.content}</p>

                      {m.role === "assistant" && m.citations && m.citations.length > 0 && (
                        <div className="mt-4 pt-3 border-t border-slate-800 space-y-2">
                          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                            <BookOpen className="h-3.5 w-3.5 text-amber-400" />
                            Sources &amp; Page References
                          </p>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {m.citations.map((c, idx) => (
                              <div key={idx} className="rounded-lg border border-slate-800 bg-[#0f172a] p-2.5 text-xs">
                                <p className="font-medium text-amber-300 truncate">
                                  {c.document_title || c.documents?.title || "Campus Document"} (p.{c.page_number})
                                </p>
                                <p className="text-slate-400 line-clamp-2 mt-1">
                                  {c.excerpt || c.content}
                                </p>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {m.role === "assistant" && (
                        <div className="mt-3 flex items-center justify-between text-xs text-slate-500">
                          <span>{m.latency_ms ? `${m.latency_ms} ms` : ""}</span>
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => sendFeedback(m.id, "up")}
                              className="p-1 hover:text-emerald-400 transition"
                              title="Helpful"
                            >
                              <ThumbsUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              onClick={() => sendFeedback(m.id, "down")}
                              className="p-1 hover:text-rose-400 transition"
                              title="Not helpful"
                            >
                              <ThumbsDown className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {error && (
                <div className="px-5 pb-2">
                  <ErrorState message={error} />
                </div>
              )}

              <form onSubmit={handleAsk} className="p-4 border-t border-slate-800 flex gap-3">
                <input
                  type="text"
                  value={question}
                  onChange={(e) => setQuestion(e.target.value)}
                  placeholder="Ask a question about attendance, exams, hostel rules, or circulars..."
                  className="flex-1 rounded-lg border border-slate-700 bg-[#080d1a] px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={asking || !question.trim()}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition"
                >
                  <Send className="h-4 w-4" />
                  {asking ? "Thinking..." : "Ask"}
                </button>
              </form>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
