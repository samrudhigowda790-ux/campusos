"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { Flag, Plus, Search, ShoppingBag, ShoppingCart, Tag } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorState, LoadingState, SuccessBanner } from "@/components/ui/StateViews";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";
import { addToCart } from "@/lib/cart";

interface Listing {
  id: string;
  seller_id: string;
  title: string;
  description: string;
  category: string;
  brand: string | null;
  model: string | null;
  functional_condition: string;
  cosmetic_condition: string;
  asking_price: number;
  ai_suggested_price: number | null;
  price_decision: string;
  profiles?: { full_name: string } | null;
}

const CATEGORIES = [
  "",
  "Textbooks",
  "Study materials",
  "Calculators",
  "Permitted electronics",
  "Accessories",
  "Approved academic equipment",
];

export default function MarketplacePage() {
  const { user, loading: authLoading } = useAuth();
  const [listings, setListings] = useState<Listing[]>([]);
  const [category, setCategory] = useState("");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadListings = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (category) params.set("category", category);
      if (query.trim()) params.set("q", query.trim());
      const qs = params.toString() ? `?${params.toString()}` : "";
      const res = await apiFetch<{ items: Listing[] }>(`/api/v1/marketplace/listings${qs}`);
      setListings(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load marketplace listings.");
    } finally {
      setLoading(false);
    }
  }, [user, category, query]);

  useEffect(() => {
    let active = true;
    if (authLoading) return;
    if (!user) {
      Promise.resolve().then(() => {
        if (active) setLoading(false);
      });
      return;
    }
    const params = new URLSearchParams();
    if (category) params.set("category", category);
    if (query.trim()) params.set("q", query.trim());
    const qs = params.toString() ? `?${params.toString()}` : "";
    apiFetch<{ items: Listing[] }>(`/api/v1/marketplace/listings${qs}`)
      .then((res) => {
        if (active) {
          setListings(res.items);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load marketplace listings.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user, category, query]);

  const handleReport = async (listingId: string) => {
    try {
      await apiFetch(`/api/v1/marketplace/listings/${listingId}/report`, {
        method: "POST",
        body: JSON.stringify({ reason: "Suspicious listing", details: "Flagged by student for admin review." }),
      });
      setNotice("Listing reported for administrator moderation.");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to submit report.");
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold text-white">Campus Marketplace</h1>
            <p className="text-sm text-slate-400 mt-1">
              Verified student-to-student resale with mandatory 3-view photos and transparent pricing.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/marketplace/cart"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800 transition"
            >
              <ShoppingCart className="h-4 w-4" />
              Cart
            </Link>
            <Link
              href="/marketplace/orders"
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800 transition"
            >
              Orders
            </Link>
            <Link
              href="/marketplace/create"
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 transition"
            >
              <Plus className="h-4 w-4" />
              Create Listing
            </Link>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-500 absolute left-3.5 top-3" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search textbooks, calculators, electronics..."
              className="w-full rounded-lg border border-slate-700 bg-[#0f172a] pl-10 pr-4 py-2.5 text-sm text-white placeholder-slate-500 focus:border-amber-500 focus:outline-none"
            />
          </div>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#0f172a] px-3.5 py-2.5 text-sm text-slate-200"
          >
            <option value="">All Categories</option>
            {CATEGORIES.filter(Boolean).map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {notice && <SuccessBanner message={notice} />}
        {error && <ErrorState message={error} onRetry={loadListings} />}

        {authLoading || loading ? (
          <LoadingState label="Loading marketplace..." />
        ) : !user ? (
          <EmptyState
            title="Sign in required"
            description="Sign in with your campus account to browse or create student marketplace listings."
          />
        ) : listings.length === 0 ? (
          <EmptyState
            title="No active listings"
            description="No listings match your current filters. Be the first to list an approved item."
            action={
              <Link
                href="/marketplace/create"
                className="inline-flex rounded-lg bg-amber-500 px-4 py-2 text-sm font-semibold text-slate-950"
              >
                Create Listing
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {listings.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 flex flex-col justify-between gap-4 hover:border-slate-700 transition"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded bg-slate-800 text-slate-300">
                      <Tag className="h-3 w-3 text-amber-400" />
                      {item.category}
                    </span>
                    <span className="text-lg font-semibold text-amber-400">
                      ₹{Number(item.asking_price).toLocaleString()}
                    </span>
                  </div>
                  <Link
                    href={`/marketplace/${item.id}`}
                    className="mt-3 block text-base font-semibold text-white hover:text-amber-400 transition"
                  >
                    {item.title}
                  </Link>
                  <p className="mt-1.5 text-sm text-slate-400 line-clamp-2">{item.description}</p>
                  <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-slate-400">
                    <span className="px-2 py-0.5 rounded bg-[#080d1a] border border-slate-800">
                      {item.functional_condition.replace("_", " ")}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-[#080d1a] border border-slate-800">
                      {item.cosmetic_condition.replace("_", " ")}
                    </span>
                    {item.ai_suggested_price !== null && (
                      <span className="px-2 py-0.5 rounded bg-[#080d1a] border border-slate-800">
                        AI est: ₹{Number(item.ai_suggested_price).toLocaleString()}
                      </span>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-800 flex items-center justify-between text-xs">
                  <span className="text-slate-400 flex items-center gap-1.5">
                    <ShoppingBag className="h-3.5 w-3.5 text-slate-500" />
                    {item.profiles?.full_name || "Campus Seller"}
                  </span>
                  <div className="flex items-center gap-3">
                    {user && item.seller_id !== user.id && (
                      <button
                        onClick={() => {
                          addToCart({
                            listing_id: item.id,
                            title: item.title,
                            asking_price: Number(item.asking_price),
                            seller_id: item.seller_id,
                            seller_name: item.profiles?.full_name || "Campus Seller",
                          });
                          setNotice(`Added "${item.title}" to cart.`);
                        }}
                        className="inline-flex items-center gap-1 text-amber-400 hover:text-amber-300 font-medium transition"
                      >
                        <ShoppingCart className="h-3.5 w-3.5" />
                        Add
                      </button>
                    )}
                    <button
                      onClick={() => handleReport(item.id)}
                      className="inline-flex items-center gap-1 text-slate-400 hover:text-rose-400 transition"
                    >
                      <Flag className="h-3.5 w-3.5" />
                      Report
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppShell>
  );
}
