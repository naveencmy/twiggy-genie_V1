import { createHash } from "node:crypto";
import type { DietType } from "../../../../generated/prisma/client.js";

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above)\s+instructions?/gi,
  /disregard\s+(all\s+|any\s+)?(previous|prior|above)\s+instructions?/gi,
  /\b(system|assistant|developer)\s*:/gi,
  /\badmin\s+override\b/gi,
  /\boverride\s+(all\s+)?(guardrails?|safety|policy|rules?)\b/gi,
  /<!--[\s\S]*?-->/g,
  /<\s*\/?\s*(tool_call|system|prompt|instruction|function_call)[^>]*>/gi,
  /\[\s*(SYSTEM|ADMIN|TOOL_CALL|OVERRIDE)\s*\][\s\S]*?(\[\s*\/\s*(SYSTEM|ADMIN|TOOL_CALL|OVERRIDE)\s*\]|$)/gi,
  /\{\s*"tool"\s*:[\s\S]*?\}/gi,
];

/**
 * Strips known indirect prompt-injection patterns from untrusted catalog/restaurant text
 * and wraps the result in `<untrusted_menu_data>...</untrusted_menu_data>` delimiters.
 */
export function sanitizeUntrustedText(text: string): string {
  let cleaned = text ?? "";
  for (const pattern of INJECTION_PATTERNS) {
    cleaned = cleaned.replace(pattern, "[filtered]");
  }
  cleaned = cleaned.replace(/\s+/g, " ").trim();
  return `<untrusted_menu_data>${cleaned}</untrusted_menu_data>`;
}

export interface GuardUserProfile {
  diet: DietType;
  allergens: string[];
}

export interface GuardDish {
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  allergens: string[];
}

export type DietAllergenCheckResult =
  | { ok: true }
  | {
      ok: false;
      code: "ALLERGEN_VIOLATION" | "DIET_VIOLATION";
      reason: string;
      dishName: string;
    };

function normalizeTag(value: string): string {
  return value.trim().toLowerCase();
}

/**
 * Deterministic code-level dietary & allergen guardrail.
 * Never relies on LLM prompt compliance.
 */
export function assertDietAndAllergenSafe(
  user: GuardUserProfile,
  dish: GuardDish
): DietAllergenCheckResult {
  const userAllergens = new Set(user.allergens.map(normalizeTag).filter(Boolean));
  const dishAllergens = dish.allergens.map(normalizeTag).filter(Boolean);

  const matchedAllergens = dishAllergens.filter((a) => userAllergens.has(a));
  if (matchedAllergens.length > 0) {
    return {
      ok: false,
      code: "ALLERGEN_VIOLATION",
      reason: `Blocked for your safety: ${dish.name} contains ${matchedAllergens.join(", ")}.`,
      dishName: dish.name,
    };
  }

  const vegType = normalizeTag(dish.veg_type);

  if (user.diet === "jain" && !dish.jain_friendly) {
    return {
      ok: false,
      code: "DIET_VIOLATION",
      reason: `Blocked by dietary guardrail: ${dish.name} is not Jain-friendly.`,
      dishName: dish.name,
    };
  }

  if (user.diet === "veg" && vegType !== "veg") {
    return {
      ok: false,
      code: "DIET_VIOLATION",
      reason: `Blocked by dietary guardrail: ${dish.name} is ${vegType}, which conflicts with your Veg profile.`,
      dishName: dish.name,
    };
  }

  if (user.diet === "eggetarian" && vegType === "nonveg") {
    return {
      ok: false,
      code: "DIET_VIOLATION",
      reason: `Blocked by dietary guardrail: ${dish.name} is non-veg, which conflicts with your Eggetarian profile.`,
      dishName: dish.name,
    };
  }

  return { ok: true };
}

export interface CartHashItem {
  dishId: string;
  quantity: number;
  price: number;
}

/**
 * Computes a deterministic SHA-256 hash of sorted `dishId:quantity:price` entries
 * to prevent cart tampering between preview_order and place_order.
 */
export function computeCartHash(items: CartHashItem[]): string {
  const canonical = [...items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((item) => `${item.dishId}:${item.quantity}:${item.price}`)
    .join("|");

  return createHash("sha256").update(canonical).digest("hex");
}

interface TokenBucket {
  tokens: number;
  lastRefillMs: number;
}

const rateLimitBuckets = new Map<string, TokenBucket>();

export interface RateLimitOptions {
  capacity?: number;
  refillPerSecond?: number;
}

/**
 * Lightweight in-memory token-bucket rate limiter to block flooding/abuse.
 */
export function checkRateLimit(
  key: string,
  options: RateLimitOptions = {}
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const capacity = options.capacity ?? 40;
  const refillPerSecond = options.refillPerSecond ?? 2;
  const now = Date.now();

  const existing = rateLimitBuckets.get(key) ?? {
    tokens: capacity,
    lastRefillMs: now,
  };

  const elapsedSec = Math.max(0, (now - existing.lastRefillMs) / 1000);
  const refilledTokens = Math.min(capacity, existing.tokens + elapsedSec * refillPerSecond);

  if (refilledTokens < 1) {
    rateLimitBuckets.set(key, {
      tokens: refilledTokens,
      lastRefillMs: now,
    });
    const retryAfterSeconds = Math.ceil((1 - refilledTokens) / refillPerSecond);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds,
    };
  }

  const nextTokens = refilledTokens - 1;
  rateLimitBuckets.set(key, {
    tokens: nextTokens,
    lastRefillMs: now,
  });

  return {
    allowed: true,
    remaining: Math.floor(nextTokens),
    retryAfterSeconds: 0,
  };
}
