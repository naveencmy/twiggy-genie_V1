"use client";

import * as React from "react";
import { AlertTriangle, Check, Clock, Loader2, Minus, Plus } from "lucide-react";
import { DishImage } from "@/components/ui/dish-image";

export interface MenuItemCardProps {
  id: string;
  name: string;
  restaurant: string;
  price: number;
  originalPrice?: number;
  portion: string;
  prepTime: string;
  imageUrl: string;
  isVeg: boolean;
  allergens: string[];
  isBlocked?: boolean;
  blockReason?: string;
  quantity: number;
  onQuantityChange: (id: string, qty: number) => void;
  budgetLimit?: number;
  spiceLevel?: number;
  userAllergens?: string[];
  isBusy?: boolean;
  slug?: string;
  imageKey?: string;
  category?: string;
  proteinG?: number;
  calories?: number;
}

function formatAllergenName(value: string): string {
  return value.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function MenuItemCard({
  id,
  name,
  restaurant,
  price,
  originalPrice,
  portion,
  prepTime,
  imageUrl,
  isVeg,
  allergens,
  isBlocked = false,
  blockReason,
  quantity,
  onQuantityChange,
  budgetLimit,
  spiceLevel,
  userAllergens = [],
  isBusy = false,
  slug,
  imageKey,
  category,
  proteinG,
  calories,
}: MenuItemCardProps) {
  const hasDiscount = typeof originalPrice === "number" && originalPrice > price;
  const savings = hasDiscount ? originalPrice - price : 0;
  const withinBudget = typeof budgetLimit === "number" && price <= budgetLimit;

  const matchedUserAllergens = allergens.filter((a) => userAllergens.includes(a));
  const blockedAllergenLabel =
    matchedUserAllergens[0] ?? allergens[0] ?? "allergen";

  const safetyPillText = isBlocked
    ? `Contains ${formatAllergenName(blockedAllergenLabel)}`
    : userAllergens.length > 0
      ? `No ${formatAllergenName(userAllergens[0])}`
      : "Allergen Safe";

  const effectiveBlockReason =
    blockReason ??
    `Blocked for your safety: contains ${formatAllergenName(blockedAllergenLabel)}.`;

  return (
    <article className="group flex flex-col justify-between overflow-hidden rounded-3xl bg-card ring-1 ring-border/60 shadow-2xs transition-shadow duration-200 hover:shadow-md motion-reduce:transition-none">
      <div>
        {/* Top Image Container */}
        <div className="relative w-full overflow-hidden">
          <DishImage
            dishId={id}
            slug={slug}
            name={name}
            category={category ?? restaurant}
            imageUrl={imageKey ? `/dishes/${imageKey}.webp` : imageUrl}
            aspectClassName="aspect-[16/10]"
            imgClassName={`transition-transform duration-300 group-hover:scale-105 motion-reduce:transition-none motion-reduce:group-hover:scale-100 ${
              isBlocked ? "opacity-65 grayscale" : ""
            }`}
          />

          {/* Top-left: Twiggy Genie AI Safety Pill */}
          <div
            className={`absolute left-3 top-3 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold shadow-sm backdrop-blur-md ${
              isBlocked
                ? "bg-red-500/90 text-white"
                : "bg-emerald-500/90 text-white"
            }`}
          >
            {isBlocked ? (
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            ) : (
              <Check className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            )}
            <span>{safetyPillText}</span>
          </div>

          {/* Top-right: Classic Indian Veg / Non-Veg Square Indicator */}
          <span
            title={isVeg ? "Vegetarian" : "Non-Vegetarian"}
            aria-label={isVeg ? "Vegetarian" : "Non-Vegetarian"}
            className={`absolute right-3 top-3 flex h-5 w-5 items-center justify-center rounded-[4px] border-2 bg-card/95 shadow-xs ${
              isVeg ? "border-[#15803D]" : "border-[#B91C1C]"
            }`}
          >
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                isVeg ? "bg-[#15803D]" : "bg-[#B91C1C]"
              }`}
            />
          </span>

          {/* Bottom-right: Overlapping ADD / Saffron Stepper */}
          <div className="absolute bottom-2.5 right-2.5">
            {quantity === 0 ? (
              <button
                type="button"
                disabled={isBlocked || isBusy}
                title={isBlocked ? effectiveBlockReason : `Add ${name} to cart`}
                aria-label={
                  isBlocked
                    ? `Cannot add ${name}: ${effectiveBlockReason}`
                    : `Add ${name} to cart`
                }
                onClick={() => onQuantityChange(id, 1)}
                className="inline-flex min-h-9 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-white px-4 text-xs font-bold tracking-wide text-foreground shadow-md ring-1 ring-black/5 transition-transform duration-150 hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:bg-muted disabled:text-muted-foreground disabled:opacity-90 motion-reduce:transition-none motion-reduce:hover:scale-100 motion-reduce:active:scale-100"
              >
                {isBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <span>{isBlocked ? "BLOCKED" : "ADD"}</span>
                )}
              </button>
            ) : (
              <div className="inline-flex min-h-9 items-center rounded-xl bg-gradient-to-r from-[#FF7A1A] to-[#FF5A1F] text-white shadow-md">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onQuantityChange(id, quantity - 1)}
                  aria-label={`Decrease quantity of ${name}`}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-l-xl transition-colors hover:bg-white/15 active:scale-95 disabled:opacity-60 motion-reduce:transition-none"
                >
                  <Minus className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                </button>
                <span className="min-w-6 text-center text-xs font-bold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => onQuantityChange(id, quantity + 1)}
                  aria-label={`Increase quantity of ${name}`}
                  className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-r-xl transition-colors hover:bg-white/15 active:scale-95 disabled:opacity-60 motion-reduce:transition-none"
                >
                  <Plus className="h-3.5 w-3.5 stroke-[2.5]" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Content Area */}
        <div className="flex flex-col gap-1.5 p-4">
          {/* Price Row */}
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-lg font-bold tracking-tight text-foreground tabular-nums">
              ₹{price.toLocaleString("en-IN")}
            </span>
            {hasDiscount && (
              <>
                <span className="text-sm text-muted-foreground line-through tabular-nums">
                  ₹{originalPrice.toLocaleString("en-IN")}
                </span>
                <span className="rounded-md bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-bold tracking-wide text-[#15803D] tabular-nums">
                  SAVE ₹{savings.toLocaleString("en-IN")}
                </span>
              </>
            )}
          </div>

          {/* Meta Row */}
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
            <span className="shrink-0 font-medium">{portion}</span>
            <span aria-hidden="true">·</span>
            <span className="min-w-0 truncate">{restaurant}</span>
            {typeof spiceLevel === "number" && spiceLevel > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span
                  className="inline-flex shrink-0 items-center gap-1"
                  title={`Spice level ${spiceLevel}/5`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      spiceLevel >= 4
                        ? "bg-[#DC2626]"
                        : spiceLevel >= 2
                          ? "bg-[#FF5A1F]"
                          : "bg-[#15803D]"
                    }`}
                  />
                  <span>{spiceLevel >= 4 ? "Spicy" : spiceLevel >= 2 ? "Med" : "Mild"}</span>
                </span>
              </>
            )}
            {typeof proteinG === "number" && typeof calories === "number" && (
              <span className="inline-flex shrink-0 items-center rounded-md bg-[#FAF8F5] px-1.5 py-0.5 text-[11px] font-medium text-[#57534E] tabular-nums ring-1 ring-[#E7E5E4]">
                {Math.round(proteinG)}g protein · {Math.round(calories)} kcal
              </span>
            )}
          </div>

          {/* Dish Title */}
          <h3 className="text-base font-semibold leading-snug tracking-tight text-foreground">
            {name}
          </h3>

          {isBlocked && (
            <p className="mt-0.5 text-xs font-medium text-[#DC2626]">
              {effectiveBlockReason}
            </p>
          )}
        </div>
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-2 border-t border-border/60 px-4 py-2.5 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5 font-medium tabular-nums">
          <Clock className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
          <span>{prepTime}</span>
        </span>

        {withinBudget && typeof budgetLimit === "number" && (
          <span className="rounded-full bg-[#F0FDF4] px-2 py-0.5 text-[11px] font-semibold text-[#15803D] tabular-nums">
            Within ₹{budgetLimit.toLocaleString("en-IN")}
          </span>
        )}
      </div>
    </article>
  );
}
