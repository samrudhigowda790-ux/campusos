"use client";

export interface CartItem {
  listing_id: string;
  title: string;
  asking_price: number;
  seller_id: string;
  seller_name: string;
  quantity: number;
}

const CART_KEY = "campusos_marketplace_cart_v1";
const CART_EVENT = "campusos-cart-updated";

export function getCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CART_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveCart(items: CartItem[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(CART_KEY, JSON.stringify(items));
  window.dispatchEvent(new Event(CART_EVENT));
}

export function addToCart(item: Omit<CartItem, "quantity">, quantity = 1): CartItem[] {
  const current = getCart();
  const existing = current.find((c) => c.listing_id === item.listing_id);
  const next = existing
    ? current.map((c) =>
        c.listing_id === item.listing_id
          ? { ...c, quantity: Math.min(50, c.quantity + quantity) }
          : c
      )
    : [...current, { ...item, quantity: Math.max(1, Math.min(50, quantity)) }];
  saveCart(next);
  return next;
}

export function updateCartQuantity(listingId: string, quantity: number): CartItem[] {
  const current = getCart();
  const next =
    quantity <= 0
      ? current.filter((c) => c.listing_id !== listingId)
      : current.map((c) =>
          c.listing_id === listingId ? { ...c, quantity: Math.min(50, quantity) } : c
        );
  saveCart(next);
  return next;
}

export function removeFromCart(listingId: string): CartItem[] {
  const next = getCart().filter((c) => c.listing_id !== listingId);
  saveCart(next);
  return next;
}

export function clearCart(): void {
  saveCart([]);
}

export function subscribeCart(cb: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CART_EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(CART_EVENT, cb);
    window.removeEventListener("storage", cb);
  };
}
