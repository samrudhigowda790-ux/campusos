"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Minus, Plus, ShoppingCart, Trash2 } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorState } from "@/components/ui/StateViews";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";
import { CartItem, clearCart, getCart, removeFromCart, subscribeCart, updateCartQuantity } from "@/lib/cart";

export default function MarketplaceCartPage() {
  const router = useRouter();
  const { user, loading: authLoading } = useAuth();
  const [items, setItems] = useState<CartItem[]>(() => getCart());
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return subscribeCart(() => setItems(getCart()));
  }, []);

  const groupedBySeller = useMemo(() => {
    const map = new Map<string, { sellerName: string; items: CartItem[]; subtotal: number }>();
    for (const item of items) {
      const existing = map.get(item.seller_id) || {
        sellerName: item.seller_name || "Campus Seller",
        items: [],
        subtotal: 0,
      };
      existing.items.push(item);
      existing.subtotal += item.asking_price * item.quantity;
      map.set(item.seller_id, existing);
    }
    return Array.from(map.entries());
  }, [items]);

  const grandTotal = useMemo(
    () => items.reduce((sum, i) => sum + i.asking_price * i.quantity, 0),
    [items]
  );

  const handleCheckout = async () => {
    if (!items.length || !user) return;
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch("/api/v1/marketplace/checkout", {
        method: "POST",
        body: JSON.stringify({
          items: items.map((i) => ({ listing_id: i.listing_id, quantity: i.quantity })),
          notes: notes.trim() || null,
        }),
      });
      clearCart();
      router.push("/marketplace/orders");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Checkout failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <div className="max-w-4xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/marketplace"
              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Marketplace
            </Link>
            <h1 className="text-2xl font-semibold text-white">Your Cart</h1>
          </div>
          <Link
            href="/marketplace/orders"
            className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
          >
            View Orders
          </Link>
        </div>

        {error && <ErrorState message={error} />}

        {!authLoading && !user ? (
          <EmptyState
            title="Sign in to checkout"
            description="Sign in with your campus account to place marketplace orders."
          />
        ) : items.length === 0 ? (
          <EmptyState
            title="Your cart is empty"
            description="Add items from the Campus Marketplace to place an order."
          />
        ) : (
          <div className="space-y-5">
            {groupedBySeller.map(([sellerId, group]) => (
              <div
                key={sellerId}
                className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 space-y-3"
              >
                <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                  <p className="text-xs font-medium text-amber-400">
                    Seller: {group.sellerName}
                  </p>
                  <p className="text-xs text-slate-300">
                    Seller Subtotal: <span className="font-semibold text-white">₹{group.subtotal.toFixed(2)}</span>
                  </p>
                </div>

                <div className="space-y-3">
                  {group.items.map((item) => (
                    <div
                      key={item.listing_id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#080d1a] p-3"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/marketplace/${item.listing_id}`}
                          className="text-sm font-medium text-white hover:text-amber-300"
                        >
                          {item.title}
                        </Link>
                        <p className="text-xs text-slate-400">₹{item.asking_price} each</p>
                      </div>

                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0f172a] px-2 py-1">
                          <button
                            onClick={() => updateCartQuantity(item.listing_id, item.quantity - 1)}
                            aria-label="Decrease quantity"
                            className="p-1 text-slate-300 hover:text-white"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="w-6 text-center text-xs font-medium text-white">
                            {item.quantity}
                          </span>
                          <button
                            onClick={() => updateCartQuantity(item.listing_id, item.quantity + 1)}
                            aria-label="Increase quantity"
                            className="p-1 text-slate-300 hover:text-white"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <span className="w-20 text-right text-sm font-semibold text-white">
                          ₹{(item.asking_price * item.quantity).toFixed(2)}
                        </span>

                        <button
                          onClick={() => removeFromCart(item.listing_id)}
                          aria-label="Remove item"
                          className="p-1.5 rounded text-rose-400 hover:bg-rose-500/15"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}

            <div className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 space-y-4">
              <textarea
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional pickup/meetup notes for sellers..."
                className="w-full rounded-lg border border-slate-700 bg-[#080d1a] px-3.5 py-2 text-xs text-white"
              />
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-slate-400">
                    {groupedBySeller.length} separate seller order{groupedBySeller.length > 1 ? "s" : ""} will be created
                  </p>
                  <p className="text-lg font-semibold text-white">
                    Total: ₹{grandTotal.toFixed(2)}
                  </p>
                </div>
                <button
                  onClick={handleCheckout}
                  disabled={submitting}
                  className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
                >
                  <ShoppingCart className="h-4 w-4" />
                  {submitting ? "Placing Orders..." : "Checkout"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </AppShell>
  );
}
