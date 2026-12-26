"use client";

import * as React from "react";
import { Loader2, Minus, Plus, ShieldCheck, Trash2, UtensilsCrossed } from "lucide-react";
import type { CartItem } from "@/lib/types";

export interface BillingItemCardProps {
  item: CartItem;
  isHighlighted?: boolean;
  isBusy?: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
}

export function BillingItemCard({
  item,
  isHighlighted = false,
  isBusy = false,
  onDecrease,
  onIncrease,
}: BillingItemCardProps) {
  const vegLabel =
    item.vegType === "veg"
      ? "Pure Veg"
      : item.vegType === "egg"
        ? "Eggetarian"
        : "Non-Veg";

  const safetyTag = item.jainFriendly ? "Jain Safe" : vegLabel;

  return (
    <div
      className={`flex items-center justify-between gap-3 rounded-3xl p-3.5 transition-all duration-150 motion-reduce:transition-none ${
        isHighlighted
          ? "bg-gradient-to-br from-[#FF7A1A] via-[#FF5A1F] to-[#E0430D] text-white shadow-lg shadow-[#FF5A1F]/20"
          : "bg-card text-foreground ring-1 ring-border shadow-2xs"
      }`}
    >
      {/* Left: Dish Thumbnail Tile */}
      <div
        className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl border shadow-inner ${
          isHighlighted
            ? "border-white/25 bg-white/15 text-white"
            : "border-border bg-muted/60 text-primary"
        }`}
        aria-hidden="true"
      >
        <UtensilsCrossed className="h-6 w-6" />
      </div>

      {/* Center: Dish Name, Customization & Safety Pills */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-base font-bold tracking-tight">{item.name}</p>
        <p
          className={`mt-0.5 truncate text-xs ${
            isHighlighted ? "text-white/85" : "text-muted-foreground"
          }`}
        >
          {item.restaurantName} · {item.quantity} {item.quantity === 1 ? "portion" : "portions"}
        </p>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              isHighlighted
                ? "bg-white/20 text-white backdrop-blur-sm"
                : "bg-[#F0FDF4] text-[#15803D]"
            }`}
          >
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
            {safetyTag}
          </span>

          {item.allergens.length === 0 && (
            <span
              className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                isHighlighted
                  ? "bg-white/20 text-white backdrop-blur-sm"
                  : "bg-muted text-muted-foreground"
              }`}
            >
              Allergen Free
            </span>
          )}

          <span
            className={`inline-flex items-center rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
              isHighlighted
                ? "bg-white/20 text-white backdrop-blur-sm"
                : "bg-muted text-foreground"
            }`}
          >
            ₹{item.unitPrice.toLocaleString("en-IN")}
          </span>
        </div>
      </div>

      {/* Right: Translucent Stepper Buttons (min 40px touch target) */}
      <div
        className={`flex shrink-0 items-center gap-1.5 rounded-2xl p-1 ${
          isHighlighted ? "bg-white/15 backdrop-blur-sm" : "bg-muted/70 ring-1 ring-border/70"
        }`}
      >
        <button
          type="button"
          disabled={isBusy}
          onClick={onDecrease}
          aria-label={`Decrease quantity of ${item.name}`}
          className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl transition-transform duration-150 hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100 ${
            isHighlighted
              ? "bg-white/20 text-white hover:bg-white/30"
              : "bg-card text-foreground shadow-2xs hover:bg-muted"
          }`}
        >
          {item.quantity === 1 ? (
            <Trash2 className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Minus className="h-4 w-4" aria-hidden="true" />
          )}
        </button>

        <span className="min-w-6 text-center text-sm font-bold tabular-nums">
          {item.quantity}
        </span>

        <button
          type="button"
          disabled={isBusy}
          onClick={onIncrease}
          aria-label={`Increase quantity of ${item.name}`}
          className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl transition-transform duration-150 hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100 ${
            isHighlighted
              ? "bg-white/20 text-white hover:bg-white/30"
              : "bg-card text-foreground shadow-2xs hover:bg-muted"
          }`}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

export interface BillingReceiptSummaryProps {
  subtotal: number;
  taxes: number;
  deliveryFee: number;
  total: number;
  budgetLimit?: number;
  isBusy?: boolean;
  isDisabled?: boolean;
  onConfirmOrder: () => void;
}

export function BillingReceiptSummary({
  subtotal,
  taxes,
  deliveryFee,
  total,
  budgetLimit,
  isBusy = false,
  isDisabled = false,
  onConfirmOrder,
}: BillingReceiptSummaryProps) {
  const withinBudget = typeof budgetLimit === "number" ? total <= budgetLimit : true;

  return (
    <div className="rounded-3xl border border-border bg-card p-4 shadow-2xs">
      <div className="space-y-2 text-sm text-muted-foreground">
        <div className="flex items-center justify-between">
          <span>Subtotal</span>
          <span className="font-medium text-foreground tabular-nums">
            ₹{subtotal.toLocaleString("en-IN")}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>GST &amp; Taxes</span>
          <span className="font-medium text-foreground tabular-nums">
            ₹{taxes.toLocaleString("en-IN")}
          </span>
        </div>
        <div className="flex items-center justify-between">
          <span>Delivery Fee</span>
          <span className="font-medium text-foreground tabular-nums">
            ₹{deliveryFee.toLocaleString("en-IN")}
          </span>
        </div>

        {typeof budgetLimit === "number" && (
          <div className="flex items-center justify-between pt-1">
            <span>Budget Guardrail</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums ${
                withinBudget
                  ? "bg-[#F0FDF4] text-[#15803D]"
                  : "bg-[#FFF7ED] text-[#C2410C]"
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              {withinBudget
                ? `Within ₹${budgetLimit.toLocaleString("en-IN")} limit`
                : `Above ₹${budgetLimit.toLocaleString("en-IN")} limit`}
            </span>
          </div>
        )}

        <div className="flex items-center justify-between border-t border-border pt-3 text-base font-bold text-foreground">
          <span>Total</span>
          <span className="tabular-nums">₹{total.toLocaleString("en-IN")}</span>
        </div>
      </div>

      <button
        type="button"
        disabled={isBusy || isDisabled}
        onClick={onConfirmOrder}
        className="mt-4 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#FF7A1A] via-[#FF5A1F] to-[#E0430D] px-5 text-base font-semibold text-white shadow-md shadow-[#FF5A1F]/20 transition-all duration-150 hover:brightness-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-none disabled:bg-muted disabled:text-muted-foreground disabled:shadow-none motion-reduce:transition-none motion-reduce:active:scale-100"
      >
        {isBusy ? (
          <>
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            <span>Confirming Order…</span>
          </>
        ) : (
          <span className="tabular-nums">Confirm Order · ₹{total.toLocaleString("en-IN")}</span>
        )}
      </button>
    </div>
  );
}
