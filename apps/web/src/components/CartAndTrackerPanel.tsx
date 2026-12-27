"use client";

import React from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  Check,
  Clock,
  Loader2,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  XCircle,
} from "lucide-react";
import type { Cart, CartItem, DietPreference, Order, OrderStatus } from "@/lib/types";
import { DishImage } from "@/components/ui/dish-image";

interface CartAndTrackerPanelProps {
  cart: Cart | null;
  activeOrder: Order | null;
  userBudget?: number;
  userDiet?: DietPreference;
  userAllergens?: string[];
  isUpdatingCart: boolean;
  isPlacingOrder: boolean;
  isCancellingOrder: boolean;
  actionError: string | null;
  onUpdateCartQty: (dishId: string, quantity: number) => void;
  onPlaceOrder: (confirmHighValue: boolean) => void;
  onCancelOrder: (orderId: string) => void;
  onDismissError: () => void;
}

const LIVE_STATUS_HINT: Record<OrderStatus, string> = {
  PLACED: "Waiting for kitchen confirmation",
  ACCEPTED: "Kitchen accepted your order",
  PREPARING: "Chef is preparing your meal",
  OUT_FOR_DELIVERY: "Rider is on the way",
  DELIVERED: "Order delivered",
  CANCELLED: "Order cancelled",
};

function formatTimelineTime(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function DietDot({ vegType }: { vegType: CartItem["vegType"] }) {
  const palette =
    vegType === "veg"
      ? { border: "border-[#15803D]", dot: "bg-[#15803D]", label: "Pure Veg" }
      : vegType === "egg"
        ? { border: "border-[#B45309]", dot: "bg-[#B45309]", label: "Eggetarian" }
        : { border: "border-[#DC2626]", dot: "bg-[#DC2626]", label: "Non-Veg" };

  return (
    <span
      className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[3px] border-[1.5px] ${palette.border}`}
      title={palette.label}
      aria-label={palette.label}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${palette.dot}`} />
    </span>
  );
}

function UnifiedCartItemRow({
  item,
  isBusy,
  onDecrease,
  onIncrease,
}: {
  item: CartItem;
  isBusy: boolean;
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  const dietLabel = item.jainFriendly
    ? "Jain Safe"
    : item.vegType === "veg"
      ? "Pure Veg"
      : item.vegType === "egg"
        ? "Eggetarian"
        : "Non-Veg";

  const lineTotal = item.unitPrice * item.quantity;

  return (
    <div className="rounded-2xl border border-[#E7E5E4] bg-white p-3.5 shadow-2xs">
      {/* Top Row: Thumbnail + Full Dish Name (max 2 lines) + Compact Pill Stepper (h-8) */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex min-w-0 items-start gap-2.5">
          <div className="h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-[#E7E5E4]/80">
            <DishImage
              dishId={item.dishId}
              name={item.name}
              category={item.restaurantName}
              aspectClassName="aspect-square"
              sizes="44px"
            />
          </div>
          <p className="line-clamp-2 text-[15px] font-semibold leading-snug text-[#1C1917]">
            {item.name}
          </p>
        </div>

        <div className="inline-flex h-8 shrink-0 items-center rounded-full border border-[#E7E5E4] bg-[#FAF8F5] px-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={onDecrease}
            aria-label={`Decrease quantity of ${item.name}`}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#1C1917] transition-colors hover:bg-[#E7E5E4]/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {item.quantity === 1 ? (
              <Trash2 className="h-3.5 w-3.5 text-[#DC2626]" aria-hidden="true" />
            ) : (
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
          <span className="min-w-6 text-center text-xs font-bold text-[#1C1917] tabular-nums">
            {item.quantity}
          </span>
          <button
            type="button"
            disabled={isBusy}
            onClick={onIncrease}
            aria-label={`Increase quantity of ${item.name}`}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#1C1917] transition-colors hover:bg-[#E7E5E4]/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Bottom Row: FSSAI Diet Dot + Tag on Left, Tabular Price on Right */}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <DietDot vegType={item.vegType} />
          <span className="text-xs font-medium text-[#57534E]">{dietLabel}</span>
          {item.quantity > 1 && (
            <span className="text-xs text-[#57534E]/75 tabular-nums">
              · ₹{item.unitPrice.toLocaleString("en-IN")} ea
            </span>
          )}
        </div>

        <span className="text-sm font-bold text-[#1C1917] tabular-nums">
          ₹{lineTotal.toLocaleString("en-IN")}
        </span>
      </div>
    </div>
  );
}

export function CartAndTrackerPanel({
  cart,
  activeOrder,
  userBudget,
  userDiet,
  userAllergens = [],
  isUpdatingCart,
  isPlacingOrder,
  isCancellingOrder,
  actionError,
  onUpdateCartQty,
  onPlaceOrder,
  onCancelOrder,
  onDismissError,
}: CartAndTrackerPanelProps) {
  const [highValueConfirmed, setHighValueConfirmed] = React.useState(false);

  const hasItems = Boolean(cart && cart.items.length > 0);
  const needsHighValueAck = Boolean(cart?.requiresHighValueConfirmation);
  const totalCount = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  const restaurantGroups = React.useMemo(() => {
    if (!cart?.items.length) return [];
    const map = new Map<string, { restaurantName: string; items: CartItem[] }>();
    for (const item of cart.items) {
      const existing = map.get(item.restaurantId);
      if (existing) {
        existing.items.push(item);
      } else {
        map.set(item.restaurantId, {
          restaurantName: item.restaurantName,
          items: [item],
        });
      }
    }
    return Array.from(map.entries()).map(([restaurantId, group]) => ({
      restaurantId,
      ...group,
    }));
  }, [cart]);

  const exceedsBudget = typeof userBudget === "number" && Boolean(cart && cart.total > userBudget);
  const cartItemsList = cart?.items ?? [];
  const dietLabel = React.useMemo(() => {
    if (cartItemsList.length === 0) {
      return userDiet ? userDiet.charAt(0).toUpperCase() + userDiet.slice(1) : null;
    }
    if (cartItemsList.every((i) => i.jainFriendly)) return "Jain Safe";
    if (cartItemsList.every((i) => i.vegType === "veg")) return "Pure Veg";
    if (cartItemsList.some((i) => i.vegType === "nonveg")) return "Non-Veg";
    return "Eggetarian";
  }, [cartItemsList, userDiet]);
  const hasCartAllergenConflict = React.useMemo(() => {
    if (!cart) return false;
    if (!cart.allergenSafetyVerified) return true;
    if (userAllergens.length === 0) return false;
    const blocked = new Set(userAllergens.map((a) => a.toLowerCase()));
    return cart.items.some((ci) => ci.allergens.some((a) => blocked.has(a.toLowerCase())));
  }, [cart, userAllergens]);
  const allergenSummary =
    userAllergens.length > 0
      ? `No ${userAllergens.map((a) => a.replace(/_/g, " ")).join(", ")}`
      : null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {actionError && (
        <div
          role="alert"
          className="flex shrink-0 items-start justify-between gap-3 rounded-2xl border border-[#DC2626]/25 bg-[#FEF2F2] p-3 text-sm text-[#1C1917]"
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
            <span>{actionError}</span>
          </div>
          <button
            type="button"
            onClick={onDismissError}
            className="min-h-8 shrink-0 cursor-pointer rounded-lg px-2 text-xs font-semibold text-[#57534E] hover:bg-white"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Compact Vertical Connected Order Timeline (21st.dev style) */}
      {activeOrder && (
        <motion.section
          aria-label="Live Order Tracker"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 320, damping: 28 }}
          className="shrink-0 rounded-3xl border border-[#E7E5E4] bg-white p-4 shadow-xs"
        >
          {/* Compact Header Row */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#EA580C]">
                {activeOrder.status === "CANCELLED"
                  ? "Order Cancelled"
                  : activeOrder.status === "DELIVERED"
                    ? "Order Delivered"
                    : "Live Order"}
              </span>
              <h2 className="mt-0.5 truncate text-base font-bold tracking-tight text-[#1C1917]">
                {activeOrder.restaurantName}
              </h2>
              <p className="font-mono text-xs text-[#57534E] tabular-nums">
                {activeOrder.id} · ₹{activeOrder.total.toLocaleString("en-IN")}
              </p>
            </div>

            {activeOrder.status !== "CANCELLED" && activeOrder.status !== "DELIVERED" && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#E7E5E4] bg-[#FAF8F5] px-2.5 py-1 text-xs font-semibold text-[#1C1917] tabular-nums">
                <Clock className="h-3.5 w-3.5 text-[#EA580C]" aria-hidden="true" />
                <span>ETA {activeOrder.etaMinutes}m</span>
              </span>
            )}
          </div>

          {/* 5-Stage Vertical Connected Timeline */}
          {activeOrder.status !== "CANCELLED" ? (
            <ol className="mt-3.5 space-y-0" aria-label="Order progress stages">
              {activeOrder.timeline.map((step, idx) => {
                const isLast = idx === activeOrder.timeline.length - 1;
                const isCurrent =
                  step.status === activeOrder.status && activeOrder.status !== "DELIVERED";
                const isCompleted =
                  step.completed && !isCurrent;
                const formattedTime = formatTimelineTime(step.timestamp);

                return (
                  <li key={step.status} className="relative flex gap-3 pb-3 last:pb-0">
                    {/* Vertical 2px Connector Track */}
                    {!isLast && (
                      <span
                        aria-hidden="true"
                        className={`absolute left-[11px] top-6 bottom-0 w-0.5 transition-colors duration-300 ${
                          isCompleted
                            ? "bg-emerald-600"
                            : isCurrent
                              ? "bg-gradient-to-b from-orange-500 to-stone-200"
                              : "bg-stone-200"
                        }`}
                      />
                    )}

                    {/* Step Node */}
                    <div className="relative z-10 mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center">
                      {isCompleted ? (
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white shadow-2xs">
                          <Check className="h-3 w-3 stroke-[2.75]" aria-hidden="true" />
                        </span>
                      ) : isCurrent ? (
                        <span className="h-3.5 w-3.5 animate-pulse rounded-full bg-orange-600 ring-4 ring-orange-100" />
                      ) : (
                        <span className="h-4 w-4 rounded-full border-2 border-stone-300 bg-white" />
                      )}
                    </div>

                    {/* Step Content & Right-Aligned Timestamp */}
                    <div className="flex min-w-0 flex-1 items-start justify-between gap-2 pt-0.5">
                      <div className="min-w-0">
                        <p
                          className={`text-sm leading-tight ${
                            isCurrent
                              ? "font-bold text-[#1C1917]"
                              : isCompleted
                                ? "font-semibold text-[#1C1917]"
                                : "font-medium text-stone-400"
                          }`}
                        >
                          {step.label}
                        </p>
                        {isCurrent && (
                          <p className="mt-0.5 text-xs font-medium text-[#EA580C]">
                            {LIVE_STATUS_HINT[step.status]}
                          </p>
                        )}
                      </div>

                      <span className="shrink-0 text-xs text-stone-400 tabular-nums">
                        {isCompleted || isCurrent
                          ? formattedTime ?? "Now"
                          : "Pending"}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="mt-3 rounded-xl bg-[#FEF2F2] p-2.5 text-xs font-medium text-[#B91C1C]">
              {activeOrder.cancellationReason ?? "This order has been cancelled."}
            </p>
          )}

          {/* Clean Footer Action */}
          {activeOrder.status !== "CANCELLED" && activeOrder.status !== "DELIVERED" && (
            <div className="mt-3 border-t border-stone-100 pt-2.5">
              <button
                type="button"
                disabled={!activeOrder.cancellable || isCancellingOrder}
                onClick={() => onCancelOrder(activeOrder.id)}
                className="flex min-h-9 w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-xs font-semibold text-[#1C1917] transition-colors hover:border-rose-300 hover:bg-rose-50/40 hover:text-rose-600 disabled:cursor-not-allowed disabled:opacity-55 disabled:hover:border-stone-200 disabled:hover:bg-white disabled:hover:text-[#1C1917]"
              >
                {isCancellingOrder ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>
                  {activeOrder.cancellable
                    ? "Cancel Order"
                    : "Kitchen has started preparing your order"}
                </span>
              </button>
            </div>
          )}
        </motion.section>
      )}

      {/* Live Cart Card: Strict Flex-Column Layout */}
      <section
        aria-label="Live Cart"
        className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-[#E7E5E4] bg-white shadow-xs"
      >
        {/* Top (Sticky Header + Merged Safety Pill + Compact Budget Warning) */}
        <div className="shrink-0 space-y-2 border-b border-[#E7E5E4]/70 px-4 pb-3 pt-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <ShoppingBag className="h-5 w-5 text-[#EA580C]" aria-hidden="true" />
              <h2 className="text-lg font-bold tracking-tight text-[#1C1917]">Your Cart</h2>
            </div>
            {hasItems && (
              <span className="rounded-full bg-[#FAF8F5] px-2.5 py-0.5 text-xs font-semibold text-[#57534E] tabular-nums ring-1 ring-[#E7E5E4]">
                {totalCount} {totalCount === 1 ? "item" : "items"}
              </span>
            )}
          </div>

          {cart && hasItems && (
            <div className="space-y-1.5">
              <div
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold ${
                  !hasCartAllergenConflict
                    ? "bg-[#F0FDF4] text-[#15803D]"
                    : "bg-[#FEF2F2] text-[#DC2626]"
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {!hasCartAllergenConflict
                    ? [
                        `All ${totalCount} ${totalCount === 1 ? "item" : "items"} safe`,
                        dietLabel,
                        allergenSummary,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : "Allergen conflict detected in your cart"}
                </span>
              </div>

              {exceedsBudget && typeof userBudget === "number" && (
                <div className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                  <span className="tabular-nums">
                    ₹{cart.total.toLocaleString("en-IN")} exceeds your ₹
                    {userBudget.toLocaleString("en-IN")} meal budget
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {!hasItems ? (
          <div className="flex flex-1 flex-col items-center justify-center px-5 py-10 text-center">
            <div className="rounded-2xl border border-dashed border-[#E7E5E4] bg-[#FAF8F5] px-5 py-8">
              <p className="text-base font-medium text-[#1C1917]">Your plate is empty</p>
              <p className="mt-1 text-sm text-[#57534E]">
                Ask Twiggy Genie for dishes or tap ADD on any recommendation card.
              </p>
            </div>
          </div>
        ) : (
          <>
            {/* Middle (Scrollable Grouped Restaurant Sections) */}
            <div className="editorial-scroll min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-3.5">
              {restaurantGroups.map((group) => {
                const groupCount = group.items.reduce((s, i) => s + i.quantity, 0);
                return (
                  <div key={group.restaurantId} className="space-y-2">
                    <div className="flex items-center justify-between px-0.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#57534E]">
                        {group.restaurantName}
                      </p>
                      <span className="text-[11px] font-medium text-[#57534E] tabular-nums">
                        {groupCount} {groupCount === 1 ? "item" : "items"}
                      </span>
                    </div>

                    <div className="space-y-2">
                      {group.items.map((item) => (
                        <UnifiedCartItemRow
                          key={item.dishId}
                          item={item}
                          isBusy={isUpdatingCart}
                          onDecrease={() => onUpdateCartQty(item.dishId, item.quantity - 1)}
                          onIncrease={() => onUpdateCartQty(item.dishId, item.quantity + 1)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}

              {/* High-Value (> ₹2,000) Confirmation Banner */}
              {needsHighValueAck && cart && (
                <div className="rounded-2xl border border-[#EA580C]/35 bg-[#FFF7ED] p-3">
                  <div className="flex items-start gap-2">
                    <AlertTriangle
                      className="mt-0.5 h-4 w-4 shrink-0 text-[#EA580C]"
                      aria-hidden="true"
                    />
                    <div>
                      <p className="text-xs font-semibold text-[#1C1917]">
                        High-Value Confirmation (Over ₹
                        {cart.highValueThreshold.toLocaleString("en-IN")})
                      </p>
                      <label className="mt-2 flex min-h-9 cursor-pointer items-center gap-2 text-xs font-medium text-[#1C1917]">
                        <input
                          type="checkbox"
                          checked={highValueConfirmed}
                          onChange={(e) => setHighValueConfirmed(e.target.checked)}
                          className="h-4 w-4 rounded border-[#E7E5E4] accent-[#EA580C]"
                        />
                        <span>Yes, confirm ₹{cart.total.toLocaleString("en-IN")} order</span>
                      </label>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom (Pinned Bill Summary + Confirm Order CTA with Safe-Area Padding) */}
            {cart && (
              <div className="shrink-0 border-t border-stone-200 bg-white px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3">
                <div className="space-y-1 text-xs text-[#57534E]">
                  <div className="flex items-center justify-between">
                    <span>Subtotal</span>
                    <span className="font-medium text-[#1C1917] tabular-nums">
                      ₹{cart.subtotal.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>GST (5%)</span>
                    <span className="font-medium text-[#1C1917] tabular-nums">
                      ₹{cart.taxes.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span>Delivery Fee</span>
                    <span className="font-medium text-[#1C1917] tabular-nums">
                      ₹{cart.deliveryFee.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t border-stone-200/80 pt-2 text-base font-bold text-[#1C1917]">
                    <span>Total</span>
                    <span className="tabular-nums">₹{cart.total.toLocaleString("en-IN")}</span>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={
                    isPlacingOrder ||
                    isUpdatingCart ||
                    (needsHighValueAck && !highValueConfirmed)
                  }
                  onClick={() => onPlaceOrder(highValueConfirmed)}
                  className="mt-3 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-[#FF7A1A] via-[#FF5A1F] to-[#E0430D] px-5 text-base font-semibold text-white shadow-md shadow-[#FF5A1F]/20 transition-all duration-150 hover:brightness-95 active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-none disabled:bg-[#E7E5E4] disabled:text-[#57534E] disabled:shadow-none motion-reduce:transition-none motion-reduce:active:scale-100"
                >
                  {isPlacingOrder ? (
                    <>
                      <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
                      <span>Confirming Order…</span>
                    </>
                  ) : (
                    <span className="tabular-nums">
                      Confirm Order · ₹{cart.total.toLocaleString("en-IN")}
                    </span>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
