import Link from "next/link";
import { ArrowRight, BookOpen, Bot, FileDiff, ShieldCheck, ShoppingBag, Sparkles } from "lucide-react";

const FEATURES = [
  {
    title: "Student Command Centre",
    description: "Urgent notices, department announcements, academic deadlines, and campus events in one calm workspace.",
    icon: Sparkles,
  },
  {
    title: "AI Campus Assistant",
    description: "Source-grounded RAG answers with document & page citations and strict zero-fabrication safeguards.",
    icon: Bot,
  },
  {
    title: "Knowledge Base & Evidence",
    description: "Hybrid vector + keyword search across published institutional circulars, syllabi, and handbooks.",
    icon: BookOpen,
  },
  {
    title: "Policy Intelligence",
    description: "Deterministic line-by-line policy comparison paired with clear AI explanations of what changed.",
    icon: FileDiff,
  },
  {
    title: "Campus Marketplace",
    description: "Student-to-student resale with mandatory 3-view photo verification and private purchase proofs.",
    icon: ShoppingBag,
  },
  {
    title: "AI Fair Price Estimator",
    description: "Transparent 4-tier pricing engine using completed comps, active asking prices, and invoice depreciation.",
    icon: ShieldCheck,
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-[#080d1a] text-slate-100 flex flex-col">
      <header className="border-b border-slate-800/80 bg-[#0b1222]/90 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-amber-500 flex items-center justify-center text-slate-950 font-bold text-sm">
              CO
            </div>
            <span className="font-semibold text-white tracking-tight">Campus OS</span>
          </div>
          <div className="flex items-center gap-3">
            <Link
              href="/login"
              className="text-sm font-medium text-slate-300 hover:text-white px-3 py-2 transition"
            >
              Sign In
            </Link>
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition"
            >
              Open Workspace
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1">
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-20 lg:py-28">
          <div className="max-w-3xl">
            <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-medium text-amber-400">
              Institutional Intelligence &amp; Student Marketplace
            </span>
            <h1 className="mt-6 text-4xl sm:text-5xl font-semibold tracking-tight text-white leading-tight">
              One unified operating system for campus knowledge, policies, and student commerce.
            </h1>
            <p className="mt-5 text-lg text-slate-400 leading-relaxed">
              Campus OS brings verified institutional documents, citation-backed AI assistance,
              deterministic policy diffs, and a transparent peer-to-peer marketplace into a single
              role-secured platform.
            </p>
            <div className="mt-8 flex flex-wrap gap-4">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition"
              >
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/marketplace"
                className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-[#0f172a] px-5 py-3 text-sm font-medium text-slate-200 hover:bg-slate-800 transition"
              >
                Browse Marketplace
              </Link>
            </div>
          </div>

          <div className="mt-20 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.title}
                  className="rounded-xl border border-slate-800/90 bg-[#0f172a] p-6 hover:border-slate-700 transition"
                >
                  <div className="h-10 w-10 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400 mb-4">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="text-base font-semibold text-white">{f.title}</h3>
                  <p className="mt-2 text-sm text-slate-400 leading-relaxed">{f.description}</p>
                </div>
              );
            })}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-6 text-center text-xs text-slate-500">
        Campus OS — Built with Next.js, FastAPI, Supabase &amp; Google Gemini
      </footer>
    </div>
  );
}
