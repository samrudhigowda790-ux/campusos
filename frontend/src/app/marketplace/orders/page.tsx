"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { EmptyState, ErrorState, LoadingState } from "@/components/ui/StateViews";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";

interface OrderItemRow {
  id: string;
  listing_id: string;
  listing_title: string;
  quantity: number;
  unit_price: number;
  line_total: number;
}

interface OrderRow {
  id: string;
  buyer_id: string;
  seller_id: string;
  status: "pending" | "confirmed" | "completed" | "cancelled";
  total_amount: number;
  notes: string | null;
  created_at: string;
  marketplace_order_items: OrderItemRow[];
}

export default function MarketplaceOrdersPage() {
  const { user, loading: authLoading } = useAuth();
  const [roleFilter, setRoleFilter] = useState<"all" | "buyer" | "seller">("all");
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ items: OrderRow[] }>(`/api/v1/marketplace/orders?role=${roleFilter}`);
      setOrders(res.items);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to load orders.");
    } finally {
      setLoading(false);
    }
  }, [user, roleFilter]);

  useEffect(() => {
    let active = true;
    if (authLoading) return;
    if (!user) {
      Promise.resolve().then(() => {
        if (active) setLoading(false);
      });
      return;
    }
    apiFetch<{ items: OrderRow[] }>(`/api/v1/marketplace/orders?role=${roleFilter}`)
      .then((res) => {
        if (active) {
          setOrders(res.items);
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load orders.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user, roleFilter]);

  const updateStatus = async (orderId: string, status: "confirmed" | "completed" | "cancelled") => {
    setUpdatingId(orderId);
    setError(null);
    try {
      await apiFetch(`/api/v1/marketplace/orders/${orderId}/status`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      await loadOrders();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to update order status.");
    } finally {
      setUpdatingId(null);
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
            <h1 className="text-2xl font-semibold text-white">Marketplace Orders</h1>
          </div>

          <div className="flex items-center gap-2">
            {(["all", "buyer", "seller"] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRoleFilter(r)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium capitalize ${
                  roleFilter === r
                    ? "bg-amber-500 text-slate-950"
                    : "border border-slate-700 text-slate-300 hover:bg-slate-800"
                }`}
              >
                {r === "all" ? "All Orders" : r === "buyer" ? "My Purchases" : "My Sales"}
              </button>
            ))}
          </div>
        </div>

        {error && <ErrorState message={error} />}

        {authLoading || loading ? (
          <LoadingState label="Loading orders..." />
        ) : !user ? (
          <EmptyState title="Sign in required" description="Sign in to view your marketplace orders." />
        ) : orders.length === 0 ? (
          <EmptyState title="No orders found" description="Orders you place or receive will appear here." />
        ) : (
          <div className="space-y-4">
            {orders.map((order) => {
              const isSeller = order.seller_id === user.id;
              return (
                <div
                  key={order.id}
                  className="rounded-xl border border-slate-800 bg-[#0f172a] p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div className="text-xs text-slate-400">
                      <span className="font-semibold text-white mr-2">
                        {isSeller ? "Incoming Sale" : "Purchase Order"}
                      </span>
                      <span>{new Date(order.created_at).toLocaleString()}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs uppercase font-semibold text-amber-400">
                        {order.status}
                      </span>
                      <span className="text-sm font-semibold text-white">
                        ₹{Number(order.total_amount).toFixed(2)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {(order.marketplace_order_items || []).map((it) => (
                      <div key={it.id} className="flex items-center justify-between text-xs text-slate-300">
                        <span>
                          {it.listing_title} × {it.quantity}
                        </span>
                        <span>₹{Number(it.line_total).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>

                  {order.notes && (
                    <p className="text-xs text-slate-400 bg-[#080d1a] rounded-lg px-3 py-2">
                      Note: {order.notes}
                    </p>
                  )}

                  {(order.status === "pending" || order.status === "confirmed") && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      {isSeller && order.status === "pending" && (
                        <button
                          onClick={() => updateStatus(order.id, "confirmed")}
                          disabled={updatingId === order.id}
                          className="px-3 py-1.5 rounded-lg bg-amber-500/20 text-amber-300 text-xs font-medium hover:bg-amber-500/30 disabled:opacity-50"
                        >
                          Confirm Order
                        </button>
                      )}
                      {isSeller && order.status === "confirmed" && (
                        <button
                          onClick={() => updateStatus(order.id, "completed")}
                          disabled={updatingId === order.id}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 text-xs font-medium hover:bg-emerald-500/30 disabled:opacity-50"
                        >
                          Mark Complete
                        </button>
                      )}
                      <button
                        onClick={() => updateStatus(order.id, "cancelled")}
                        disabled={updatingId === order.id}
                        className="px-3 py-1.5 rounded-lg bg-rose-500/20 text-rose-300 text-xs font-medium hover:bg-rose-500/30 disabled:opacity-50"
                      >
                        Cancel Order
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
