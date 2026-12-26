"use client";

import * as React from "react";
import { AnimatePresence, motion } from "motion/react";
import { Clock, History, PackageCheck, RefreshCw, X } from "lucide-react";
import type { OrderHistoryItem } from "@/lib/types";
import { DishImage } from "@/components/ui/dish-image";

interface OrderHistoryDrawerProps {
  isOpen: boolean;
  orders: OrderHistoryItem[];
  isLoading: boolean;
  onClose: () => void;
  onRefresh: () => void;
  onSelectOrder: (item: OrderHistoryItem) => void;
  onReorderOrder?: (orderId: string) => void;
}

function getDateBucket(isoDate: string): string {
  const d = new Date(isoDate);
  if (Number.isNaN(d.getTime())) return "Earlier";

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const targetStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((todayStart - targetStart) / (24 * 60 * 60 * 1000));

  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Yesterday";
  if (diffDays === 2) return "Day before yesterday";

  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

export function OrderHistoryDrawer({
  isOpen,
  orders,
  isLoading,
  onClose,
  onRefresh,
  onSelectOrder,
  onReorderOrder,
}: OrderHistoryDrawerProps) {
  const grouped = React.useMemo(() => {
    const map = new Map<string, OrderHistoryItem[]>();
    for (const order of orders) {
      const label = getDateBucket(order.createdAt);
      const list = map.get(label) ?? [];
      list.push(order);
      map.set(label, list);
    }
    return Array.from(map.entries());
  }, [orders]);

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-40 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Order History"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1C1917]/30 backdrop-blur-[2px]"
          />

          {/* Slide-Over Panel */}
          <motion.aside
            initial={{ x: "-100%" }}
            animate={{ x: 0 }}
            exit={{ x: "-100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 34 }}
            className="relative z-10 flex h-dvh w-80 max-w-[88vw] flex-col border-r border-[#E7E5E4] bg-[#FAF8F5] shadow-2xl sm:w-96"
          >
            <div className="flex shrink-0 items-center justify-between border-b border-[#E7E5E4] bg-white px-4 py-3">
              <div className="flex items-center gap-2">
                <History className="h-4 w-4 text-[#EA580C]" aria-hidden="true" />
                <h2 className="text-base font-bold tracking-tight text-[#1C1917]">
                  Order History
                </h2>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onRefresh}
                  aria-label="Refresh order history"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#57534E] transition-colors hover:bg-[#FAF8F5] hover:text-[#1C1917]"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${isLoading ? "animate-spin text-[#EA580C]" : ""}`}
                    aria-hidden="true"
                  />
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close order history"
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full text-[#57534E] transition-colors hover:bg-[#FAF8F5] hover:text-[#1C1917]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="editorial-scroll min-h-0 flex-1 space-y-5 overflow-y-auto p-4">
              {isLoading && orders.length === 0 ? (
                <div className="space-y-3">
                  {[1, 2, 3].map((n) => (
                    <div
                      key={n}
                      className="bistro-shimmer h-20 rounded-2xl border border-[#E7E5E4]"
                    />
                  ))}
                </div>
              ) : grouped.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[#E7E5E4] bg-white px-4 py-10 text-center">
                  <PackageCheck
                    className="mx-auto h-7 w-7 text-[#57534E]/70"
                    aria-hidden="true"
                  />
                  <p className="mt-2.5 text-sm font-semibold text-[#1C1917]">No orders yet</p>
                  <p className="mt-1 text-xs text-[#57534E]">
                    Your placed orders will appear here grouped by day.
                  </p>
                </div>
              ) : (
                grouped.map(([dateLabel, items]) => (
                  <div key={dateLabel} className="space-y-2">
                    <p className="px-1 text-[11px] font-bold uppercase tracking-wider text-[#57534E]">
                      {dateLabel}
                    </p>
                    <div className="space-y-2">
                      {items.map((ord) => {
                        const count = ord.items.reduce((s, i) => s + i.quantity, 0);
                        const primaryItem = ord.items[0];
                        const isLive =
                          ord.status !== "DELIVERED" && ord.status !== "CANCELLED";
                        return (
                          <div
                            key={ord.id}
                            className="w-full rounded-2xl border border-[#E7E5E4] bg-white p-3.5 text-left shadow-2xs transition-all hover:border-[#EA580C]/45 hover:shadow-sm"
                          >
                            <button
                              type="button"
                              onClick={() => onSelectOrder(ord)}
                              className="flex w-full cursor-pointer items-start gap-3 text-left"
                            >
                              <div className="h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-[#E7E5E4]/80">
                                <DishImage
                                  dishId={primaryItem?.dishId}
                                  name={primaryItem?.name ?? ord.title}
                                  category={ord.restaurantName}
                                  aspectClassName="aspect-square"
                                  sizes="48px"
                                />
                              </div>

                              <div className="min-w-0 flex-1">
                                <div className="flex items-start justify-between gap-2">
                                  <p className="line-clamp-1 text-sm font-bold text-[#1C1917]">
                                    {ord.title}
                                  </p>
                                  <span
                                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                                      ord.status === "CANCELLED"
                                        ? "bg-rose-50 text-[#B91C1C]"
                                        : ord.status === "DELIVERED"
                                          ? "bg-[#F0FDF4] text-[#15803D]"
                                          : "bg-[#FFF7ED] text-[#EA580C]"
                                    }`}
                                  >
                                    {ord.status.replace(/_/g, " ")}
                                  </span>
                                </div>

                                <p className="mt-0.5 truncate text-xs text-[#57534E]">
                                  {ord.restaurantName}
                                </p>

                                <div className="mt-2 flex items-center justify-between text-xs text-[#57534E]">
                                  <span className="font-mono tabular-nums">
                                    {ord.orderId} · {count} {count === 1 ? "item" : "items"}
                                  </span>
                                  <span className="inline-flex items-center gap-1 font-bold text-[#1C1917] tabular-nums">
                                    {isLive && (
                                      <Clock className="h-3 w-3 text-[#EA580C]" aria-hidden="true" />
                                    )}
                                    ₹{ord.total.toLocaleString("en-IN")}
                                  </span>
                                </div>
                              </div>
                            </button>
                            {onReorderOrder && ord.items.length > 0 && (
                              <div className="mt-2.5 flex justify-end border-t border-[#E7E5E4]/60 pt-2">
                                <button
                                  type="button"
                                  onClick={() => onReorderOrder(ord.orderId)}
                                  className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#FFF7ED] px-3 text-xs font-semibold text-[#EA580C] transition-colors hover:bg-[#EA580C] hover:text-white"
                                >
                                  <RefreshCw className="h-3 w-3" aria-hidden="true" />
                                  <span>Reorder</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
