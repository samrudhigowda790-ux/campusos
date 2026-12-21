"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, MessageSquare, Send, ShieldCheck, ShoppingCart } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";
import { addToCart } from "@/lib/cart";

interface ListingImage {
  id: string;
  view_type: string;
  signed_url?: string;
  quality_passed: boolean;
}

interface ListingDetail {
  id: string;
  seller_id: string;
  title: string;
  description: string;
  category: string;
  brand: string | null;
  model: string | null;
  functional_condition: string;
  cosmetic_condition: string;
  visible_damage: string | null;
  repairs_history: string | null;
  missing_accessories: string | null;
  warranty_info: string | null;
  usage_months: number | null;
  asking_price: number;
  ai_suggested_price: number | null;
  price_decision: string;
  listing_images: ListingImage[];
  profiles?: { id: string; full_name: string } | null;
}

interface ChatMsg {
  id: string;
  sender_id: string;
  content: string;
  created_at: string;
}

function ListingDetailContent() {
  const params = useParams<{ id: string }>();
  const listingId = params?.id;
  const { user, loading: authLoading } = useAuth();
  const [listing, setListing] = useState<ListingDetail | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [msgText, setMsgText] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (authLoading) return;
    if (!user || !listingId) {
      Promise.resolve().then(() => {
        if (active) setLoading(false);
      });
      return;
    }
    Promise.all([
      apiFetch<{ item: ListingDetail }>(`/api/v1/marketplace/listings/${listingId}`),
      apiFetch<{ items: ChatMsg[] }>(`/api/v1/marketplace/listings/${listingId}/messages`),
    ])
      .then(([detailRes, msgRes]) => {
        if (!active) return;
        setListing(detailRes.item);
        setMessages(msgRes.items);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load listing.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user, listingId]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!msgText.trim() || !listing) return;
    try {
      const res = await apiFetch<{ item: ChatMsg }>(`/api/v1/marketplace/listings/${listing.id}/messages`, {
        method: "POST",
        body: JSON.stringify({ recipient_id: listing.seller_id, content: msgText.trim() }),
      });
      if (res.item) setMessages((prev) => [...prev, res.item]);
      setMsgText("");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to send message.");
    }
  };

  return (
    <div className="space-y-6">
      <Link href="/marketplace" className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white">
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Marketplace
      </Link>

        {authLoading || loading ? (
          <LoadingState label="Loading listing details..." />
        ) : !user ? (
          <EmptyState title="Sign in required" description="Sign in to view listing details and message the seller." />
        ) : error ? (
          <ErrorState message={error} />
        ) : !listing ? (
          <EmptyState title="Listing not found" description="This listing may have been removed." />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <div className="lg:col-span-2 space-y-6">
              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <span className="text-xs font-medium text-amber-400">{listing.category}</span>
                    <h1 className="text-2xl font-semibold text-white mt-1">{listing.title}</h1>
                    <p className="text-xs text-slate-400 mt-1">
                      Seller: {listing.profiles?.full_name || "Campus Student"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-2xl font-semibold text-amber-400">
                      ₹{Number(listing.asking_price).toLocaleString()}
                    </p>
                    {listing.ai_suggested_price !== null && (
                      <p className="text-xs text-slate-400">
                        AI Fair Estimate: ₹{Number(listing.ai_suggested_price).toLocaleString()}
                      </p>
                    )}
                  </div>
                </div>

                <p className="text-sm text-slate-300 leading-relaxed">{listing.description}</p>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2">
                  {listing.listing_images?.map((img) => (
                    <div key={img.id} className="rounded-lg border border-slate-800 bg-[#080d1a] p-2.5">
                      <p className="text-[11px] uppercase font-semibold text-slate-400 mb-1.5">
                        {img.view_type} view
                      </p>
                      {img.signed_url ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={img.signed_url}
                          alt={`${listing.title} ${img.view_type} view`}
                          className="w-full h-36 object-cover rounded"
                        />
                      ) : (
                        <div className="h-36 flex items-center justify-center text-xs text-slate-500">
                          Image unavailable
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-6 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <ShieldCheck className="h-4 w-4 text-amber-400" />
                  <span>Disclosed Condition &amp; Details</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs text-slate-300">
                  <div>Functional: <span className="text-white">{listing.functional_condition.replace("_", " ")}</span></div>
                  <div>Cosmetic: <span className="text-white">{listing.cosmetic_condition.replace("_", " ")}</span></div>
                  {listing.brand && <div>Brand: <span className="text-white">{listing.brand}</span></div>}
                  {listing.model && <div>Model: <span className="text-white">{listing.model}</span></div>}
                  {listing.usage_months !== null && <div>Usage: <span className="text-white">{listing.usage_months} months</span></div>}
                </div>
                <p className="text-[11px] text-slate-500 pt-2">
                  Note: Product photographs undergo quality checks but do not prove authenticity or hidden condition. Private purchase invoices are never exposed publicly.
                </p>
                {user && listing.seller_id !== user.id && (
                  <div className="pt-2 flex flex-wrap gap-3">
                    <button
                      onClick={() => {
                        addToCart({
                          listing_id: listing.id,
                          title: listing.title,
                          asking_price: Number(listing.asking_price),
                          seller_id: listing.seller_id,
                          seller_name: listing.profiles?.full_name || "Campus Seller",
                        });
                      }}
                      className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
                    >
                      <ShoppingCart className="h-3.5 w-3.5" />
                      Add to Cart
                    </button>
                    <Link
                      href="/marketplace/cart"
                      className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      Go to Cart
                    </Link>
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 flex flex-col justify-between min-h-[380px]">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <MessageSquare className="h-4 w-4 text-amber-400" />
                  <span>Message Seller</span>
                </div>
                <div className="space-y-2 max-h-64 overflow-y-auto">
                  {messages.length === 0 ? (
                    <p className="text-xs text-slate-500">No messages yet. Ask about pickup or condition.</p>
                  ) : (
                    messages.map((m) => (
                      <div key={m.id} className="rounded-lg border border-slate-800 bg-[#080d1a] p-2.5 text-xs">
                        <p className="text-slate-200">{m.content}</p>
                        <p className="text-[10px] text-slate-500 mt-1">
                          {new Date(m.created_at).toLocaleString()}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <form onSubmit={sendMessage} className="pt-4 flex gap-2">
                <input
                  type="text"
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder="Write a message..."
                  className="flex-1 rounded-lg border border-slate-700 bg-[#080d1a] px-3 py-2 text-xs text-white"
                />
                <button
                  type="submit"
                  disabled={!msgText.trim()}
                  className="rounded-lg bg-amber-500 px-3 py-2 text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          </div>
        )}
    </div>
  );
}

export default function ListingDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#080d1a] p-8">
          <LoadingState label="Loading listing details..." />
        </div>
      }
    >
      <AppShell>
        <ListingDetailContent />
      </AppShell>
    </Suspense>
  );
}
