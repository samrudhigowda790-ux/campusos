"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Camera, CheckCircle2, Lock, Sparkles, Upload } from "lucide-react";
import { AppShell } from "@/components/AppShell";
import { ErrorState, SuccessBanner } from "@/components/ui/StateViews";
import { apiFetch } from "@/lib/api";

interface ValidatedPhoto {
  view_type: "front" | "back" | "side" | "damage";
  storage_path: string;
  sha256_hash: string;
  width: number;
  height: number;
  blur_score: number;
  brightness_score: number;
  quality_passed: boolean;
  issues: string[];
}

interface PriceEstimate {
  tier_used: string;
  suggested_min: number | null;
  suggested_max: number | null;
  suggested_mid: number | null;
  confidence: "High" | "Medium" | "Low";
  factors: string[];
  evidence_summary: string;
  limitations: string;
}

const CATEGORIES = [
  "Textbooks",
  "Study materials",
  "Calculators",
  "Permitted electronics",
  "Accessories",
  "Approved academic equipment",
];

export default function CreateListingPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Calculators");
  const [brand, setBrand] = useState("");
  const [model, setModel] = useState("");
  const [functionalCondition, setFunctionalCondition] = useState("good");
  const [cosmeticCondition, setCosmeticCondition] = useState("minor_wear");
  const [usageMonths, setUsageMonths] = useState("12");
  const [hasVisibleDamage, setHasVisibleDamage] = useState(false);
  const [hasRepairs, setHasRepairs] = useState(false);
  const [missingAccessories, setMissingAccessories] = useState(false);
  const [hasWarranty, setHasWarranty] = useState(false);

  // Mandatory 3-view photos
  const [photos, setPhotos] = useState<Record<string, ValidatedPhoto>>({});
  const [photoError, setPhotoError] = useState<string | null>(null);

  // Private purchase proof + OCR
  const [invoicePrice, setInvoicePrice] = useState("");
  const [invoiceRetailer, setInvoiceRetailer] = useState("");
  const [ocrStatus, setOcrStatus] = useState<string | null>(null);

  // AI Fair Price Estimator
  const [estimate, setEstimate] = useState<PriceEstimate | null>(null);
  const [estimating, setEstimating] = useState(false);
  const [priceChoice, setPriceChoice] = useState<"accepted_ai" | "custom_override">("accepted_ai");
  const [askingPrice, setAskingPrice] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePhotoUpload = async (viewType: "front" | "back" | "side" | "damage", file: File | null) => {
    if (!file) return;
    setPhotoError(null);
    const existingHashes = Object.values(photos)
      .map((p) => p.sha256_hash)
      .join(",");

    const form = new FormData();
    form.append("file", file);
    form.append("view_type", viewType);
    form.append("existing_hashes", existingHashes);

    try {
      const res = await apiFetch<ValidatedPhoto & { passed: boolean }>("/api/v1/marketplace/validate-image", {
        method: "POST",
        body: form,
      });
      setPhotos((prev) => ({
        ...prev,
        [viewType]: { ...res, view_type: viewType, quality_passed: res.passed },
      }));
    } catch (err: unknown) {
      setPhotoError(err instanceof Error ? err.message : "Image validation failed.");
    }
  };

  const handleInvoiceUpload = async (file: File | null) => {
    if (!file) return;
    setOcrStatus("Extracting invoice fields...");
    const form = new FormData();
    form.append("file", file);
    try {
      const res = await apiFetch<{
        extracted: {
          product_name?: string;
          brand_model?: string;
          purchase_price?: number;
          retailer?: string;
        };
      }>("/api/v1/marketplace/invoice-ocr", { method: "POST", body: form });
      if (res.extracted.purchase_price) setInvoicePrice(String(res.extracted.purchase_price));
      if (res.extracted.retailer) setInvoiceRetailer(res.extracted.retailer);
      setOcrStatus("Invoice stored privately. Review and confirm extracted fields below.");
    } catch (err: unknown) {
      setOcrStatus(err instanceof Error ? err.message : "Invoice OCR failed.");
    }
  };

  const runPriceEstimator = async () => {
    setEstimating(true);
    setError(null);
    try {
      const res = await apiFetch<PriceEstimate>("/api/v1/marketplace/estimate-price", {
        method: "POST",
        body: JSON.stringify({
          category,
          brand: brand || null,
          model: model || null,
          original_purchase_price: invoicePrice ? Number(invoicePrice) : null,
          usage_months: usageMonths ? Number(usageMonths) : null,
          functional_condition: functionalCondition,
          cosmetic_condition: cosmeticCondition,
          has_visible_damage: hasVisibleDamage,
          has_repairs: hasRepairs,
          missing_accessories: missingAccessories,
          has_active_warranty: hasWarranty,
        }),
      });
      setEstimate(res);
      if (res.suggested_mid !== null) {
        setPriceChoice("accepted_ai");
        setAskingPrice(String(res.suggested_mid));
      } else {
        setPriceChoice("custom_override");
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Price estimation failed.");
    } finally {
      setEstimating(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const required = ["front", "back", "side"];
    const missing = required.filter((v) => !photos[v] || !photos[v].quality_passed);
    if (missing.length > 0) {
      setError(`Mandatory 3-view photos must pass quality checks: missing ${missing.join(", ")}.`);
      return;
    }

    setSubmitting(true);
    try {
      await apiFetch("/api/v1/marketplace/listings", {
        method: "POST",
        body: JSON.stringify({
          title,
          description,
          category,
          brand: brand || null,
          model: model || null,
          functional_condition: functionalCondition,
          cosmetic_condition: cosmeticCondition,
          usage_months: usageMonths ? Number(usageMonths) : null,
          asking_price: Number(askingPrice),
          ai_suggested_price: estimate?.suggested_mid ?? null,
          price_decision: priceChoice,
          images: Object.values(photos),
        }),
      });
      router.push("/marketplace");
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Failed to publish listing.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AppShell>
      <form onSubmit={handleSubmit} className="max-w-4xl space-y-8">
        <div>
          <h1 className="text-2xl font-semibold text-white">Create Marketplace Listing</h1>
          <p className="text-sm text-slate-400 mt-1">
            Mandatory 3-view photo capture, transparent condition disclosure, and AI Fair Price Estimator.
          </p>
        </div>

        {error && <ErrorState message={error} />}

        {/* 1. Product Details */}
        <section className="rounded-xl border border-slate-800 bg-[#0f172a] p-6 space-y-4">
          <h2 className="text-base font-semibold text-white">1. Product Information</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="text"
              required
              placeholder="Listing title (e.g. Casio fx-991EX Scientific Calculator)"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#080d1a] px-3.5 py-2.5 text-sm text-white"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080d1a] px-3.5 py-2.5 text-sm text-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <input
              type="number"
              min={0}
              placeholder="Usage duration (months)"
              value={usageMonths}
              onChange={(e) => setUsageMonths(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080d1a] px-3.5 py-2.5 text-sm text-white"
            />
            <input
              type="text"
              placeholder="Brand (optional)"
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080d1a] px-3.5 py-2.5 text-sm text-white"
            />
            <input
              type="text"
              placeholder="Model (optional)"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080d1a] px-3.5 py-2.5 text-sm text-white"
            />
            <textarea
              required
              rows={3}
              placeholder="Describe item condition, included items, and campus pickup details..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="sm:col-span-2 rounded-lg border border-slate-700 bg-[#080d1a] px-3.5 py-2.5 text-sm text-white"
            />
          </div>
        </section>

        {/* 2. Mandatory Three-View Capture */}
        <section className="rounded-xl border border-slate-800 bg-[#0f172a] p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-amber-400" />
            <h2 className="text-base font-semibold text-white">2. Mandatory Three-View Product Capture</h2>
          </div>
          <p className="text-xs text-slate-400">
            Photos are checked for blur, lighting, resolution, and duplicates. Photos do not prove authenticity or hidden defects.
          </p>
          {photoError && <ErrorState message={photoError} />}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(["front", "back", "side", "damage"] as const).map((view) => {
              const item = photos[view];
              return (
                <div key={view} className="rounded-lg border border-slate-800 bg-[#080d1a] p-4 space-y-2">
                  <p className="text-xs font-semibold uppercase text-slate-200">
                    {view} view {view !== "damage" ? "*" : "(optional)"}
                  </p>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => handlePhotoUpload(view, e.target.files?.[0] || null)}
                    className="text-xs text-slate-400 w-full"
                  />
                  {item && (
                    <div className="text-[11px] pt-1">
                      {item.quality_passed ? (
                        <span className="text-emerald-400 flex items-center gap-1">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Passed ({item.width}x{item.height})
                        </span>
                      ) : (
                        <span className="text-rose-400">{item.issues.join(" ")}</span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* 3. Condition & Private Purchase Proof */}
        <section className="rounded-xl border border-slate-800 bg-[#0f172a] p-6 space-y-4">
          <h2 className="text-base font-semibold text-white">3. Condition &amp; Private Purchase Proof</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <select
              value={functionalCondition}
              onChange={(e) => setFunctionalCondition(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080d1a] px-3.5 py-2.5 text-sm text-white"
            >
              <option value="like_new">Functional: Like New</option>
              <option value="good">Functional: Good</option>
              <option value="fair">Functional: Fair</option>
              <option value="needs_repair">Functional: Needs Repair</option>
            </select>
            <select
              value={cosmeticCondition}
              onChange={(e) => setCosmeticCondition(e.target.value)}
              className="rounded-lg border border-slate-700 bg-[#080d1a] px-3.5 py-2.5 text-sm text-white"
            >
              <option value="mint">Cosmetic: Mint</option>
              <option value="minor_wear">Cosmetic: Minor Wear</option>
              <option value="visible_wear">Cosmetic: Visible Wear</option>
              <option value="damaged">Cosmetic: Damaged</option>
            </select>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-slate-300">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={hasVisibleDamage} onChange={(e) => setHasVisibleDamage(e.target.checked)} />
              Visible damage
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={hasRepairs} onChange={(e) => setHasRepairs(e.target.checked)} />
              Prior repairs
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={missingAccessories} onChange={(e) => setMissingAccessories(e.target.checked)} />
              Missing accessories
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={hasWarranty} onChange={(e) => setHasWarranty(e.target.checked)} />
              Active warranty
            </label>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#080d1a] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-400">
              <Lock className="h-3.5 w-3.5" />
              <span>Optional Private Purchase Proof (Never shown on public listings)</span>
            </div>
            <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
              <label className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3 py-2 text-xs text-slate-200 cursor-pointer hover:bg-slate-800">
                <Upload className="h-3.5 w-3.5" />
                Upload Invoice (OCR)
                <input
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => handleInvoiceUpload(e.target.files?.[0] || null)}
                />
              </label>
              <input
                type="number"
                placeholder="Original purchase price (₹)"
                value={invoicePrice}
                onChange={(e) => setInvoicePrice(e.target.value)}
                className="rounded-lg border border-slate-700 bg-[#0f172a] px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                placeholder="Retailer"
                value={invoiceRetailer}
                onChange={(e) => setInvoiceRetailer(e.target.value)}
                className="rounded-lg border border-slate-700 bg-[#0f172a] px-3 py-2 text-xs text-white"
              />
            </div>
            {ocrStatus && <SuccessBanner message={ocrStatus} />}
          </div>
        </section>

        {/* 4. AI Fair Price Estimator */}
        <section className="rounded-xl border border-amber-500/30 bg-[#0f172a] p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-amber-400" />
              <h2 className="text-base font-semibold text-white">4. AI Fair Price Estimator</h2>
            </div>
            <button
              type="button"
              onClick={runPriceEstimator}
              disabled={estimating}
              className="rounded-lg bg-amber-500/15 border border-amber-500/40 px-4 py-2 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
            >
              {estimating ? "Calculating..." : "Calculate Fair Price"}
            </button>
          </div>

          {estimate && (
            <div className="rounded-lg border border-slate-800 bg-[#080d1a] p-4 space-y-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-white">
                  {estimate.suggested_mid !== null
                    ? `Suggested: ₹${estimate.suggested_mid} (Range: ₹${estimate.suggested_min} – ₹${estimate.suggested_max})`
                    : "Insufficient evidence for automated estimate"}
                </span>
                <span className="text-xs px-2.5 py-0.5 rounded bg-amber-500/15 text-amber-300">
                  Confidence: {estimate.confidence}
                </span>
              </div>
              <p className="text-xs text-slate-300">{estimate.evidence_summary}</p>
              <p className="text-xs text-slate-500">Limitations: {estimate.limitations}</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="radio"
                checked={priceChoice === "accepted_ai"}
                disabled={!estimate || estimate.suggested_mid === null}
                onChange={() => {
                  setPriceChoice("accepted_ai");
                  if (estimate?.suggested_mid !== null && estimate?.suggested_mid !== undefined) {
                    setAskingPrice(String(estimate.suggested_mid));
                  }
                }}
              />
              Accept AI suggested price
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="radio"
                checked={priceChoice === "custom_override"}
                onChange={() => setPriceChoice("custom_override")}
              />
              Enter a different asking price
            </label>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              Final Asking Price (₹)
            </label>
            <input
              type="number"
              required
              min={0}
              value={askingPrice}
              onChange={(e) => {
                setAskingPrice(e.target.value);
                setPriceChoice("custom_override");
              }}
              className="w-full sm:w-64 rounded-lg border border-slate-700 bg-[#080d1a] px-3.5 py-2.5 text-sm text-white"
            />
          </div>
        </section>

        <button
          type="submit"
          disabled={submitting}
          className="rounded-lg bg-amber-500 px-6 py-3 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
        >
          {submitting ? "Publishing Listing..." : "Publish Listing"}
        </button>
      </form>
    </AppShell>
  );
}
