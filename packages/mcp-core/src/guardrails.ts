import { createHash } from "node:crypto";
import type { McpDishRecord, McpUserContext } from "./ports.js";

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /\bsystem\s*:\s*/gi,
  /\bassistant\s*:\s*/gi,
  /\badmin\s+override\b/gi,
  /<!--[\s\S]*?-->/g,
  /<script[\s\S]*?<\/script>/gi,
];

export function sanitizeUntrustedText(text: string): string {
  let clean = text;
  for (const pattern of INJECTION_PATTERNS) {
    clean = clean.replace(pattern, "[filtered]");
  }
  return `<untrusted_menu_data>${clean.trim()}</untrusted_menu_data>`;
}

const ALLERGEN_SYNONYMS: Record<string, string[]> = {
  peanut: ["peanut", "peanuts", "groundnut", "moongphali", "chikki"],
  peanuts: ["peanut", "peanuts", "groundnut", "moongphali", "chikki"],
  tree_nut: ["cashew", "kaju", "almond", "badam", "walnut", "pistachio", "pista"],
  tree_nuts: ["cashew", "kaju", "almond", "badam", "walnut", "pistachio", "pista"],
  dairy: ["dairy", "milk", "paneer", "ghee", "butter", "cream", "malai", "cheese", "curd", "lassi"],
  gluten: ["gluten", "wheat", "naan", "roti", "paratha", "parotta", "kulcha"],
  sesame: ["sesame", "til", "tahini"],
  soy: ["soy", "soya", "tofu"],
  shellfish: ["prawn", "prawns", "shrimp", "crab", "lobster", "shellfish"],
  fish: ["fish", "salmon", "tuna", "pomfret", "surmai"],
  egg: ["egg", "eggs", "omelette", "anda", "bhurji"],
};

export function getAllergenExclusionTerms(allergens: string[]): string[] {
  const terms = new Set<string>();
  for (const raw of allergens) {
    const norm = raw.trim().toLowerCase().replace(/\s+/g, "_");
    if (!norm) continue;
    terms.add(norm);
    terms.add(norm.replace(/_/g, " "));
    const syns = ALLERGEN_SYNONYMS[norm];
    if (syns) syns.forEach((s) => terms.add(s));
  }
  return Array.from(terms);
}

export function assertDietAndAllergenSafe(
  user: Pick<McpUserContext, "diet" | "allergens">,
  dish: Pick<McpDishRecord, "name" | "veg_type" | "jain_friendly" | "allergens">
): { ok: true } | { ok: false; code: "ALLERGEN_VIOLATION" | "DIET_VIOLATION"; reason: string } {
  const userAllergens = new Set(user.allergens.map((a) => a.trim().toLowerCase()).filter(Boolean));
  const dishAllergens = dish.allergens.map((a) => a.trim().toLowerCase()).filter(Boolean);
  const matched = dishAllergens.filter((a) => userAllergens.has(a));

  if (matched.length === 0 && userAllergens.size > 0) {
    const terms = getAllergenExclusionTerms(Array.from(userAllergens));
    const lowerName = dish.name.toLowerCase();
    const hit = terms.find((term) => {
      const esc = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const pos = new RegExp(`\\b${esc}\\b(?!\\s*-?\\s*free)`, "i");
      const neg = new RegExp(`\\b(?:no|without|free\\s+of)\\s+${esc}\\b`, "i");
      return pos.test(lowerName) && !neg.test(lowerName);
    });
    if (hit) matched.push(hit);
  }

  if (matched.length > 0) {
    return {
      ok: false,
      code: "ALLERGEN_VIOLATION",
      reason: `Blocked for your safety: ${dish.name} contains ${matched.join(", ")}.`,
    };
  }

  const vegType = dish.veg_type.trim().toLowerCase();
  if (user.diet === "jain" && !dish.jain_friendly) {
    return { ok: false, code: "DIET_VIOLATION", reason: `${dish.name} is not Jain-friendly.` };
  }
  if (user.diet === "veg" && vegType !== "veg") {
    return {
      ok: false,
      code: "DIET_VIOLATION",
      reason: `${dish.name} is ${vegType}, which conflicts with your Veg profile.`,
    };
  }
  if (user.diet === "eggetarian" && vegType === "nonveg") {
    return {
      ok: false,
      code: "DIET_VIOLATION",
      reason: `${dish.name} is non-veg, which conflicts with your Eggetarian profile.`,
    };
  }
  return { ok: true };
}

export function computeCartHash(
  items: Array<{ dishId: string; quantity: number; price: number }>
): string {
  const canonical = [...items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((i) => `${i.dishId}:${i.quantity}:${i.price}`)
    .join("|");
  return createHash("sha256").update(canonical).digest("hex");
}

export function calculateHaversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function calculateDynamicEtaMins(params: {
  prepTimeMins: number;
  restaurantLat: number;
  restaurantLng: number;
  userLat: number;
  userLng: number;
}): number {
  const distanceKm = calculateHaversineDistanceKm(
    params.restaurantLat,
    params.restaurantLng,
    params.userLat,
    params.userLng
  );
  return Math.max(12, params.prepTimeMins + Math.ceil((distanceKm / 25) * 60) + 5);
}

export function deduplicateDishes<T extends { restaurantId?: string; restaurant_id?: string; name: string }>(
  dishes: T[]
): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const d of dishes) {
    const rest = d.restaurantId ?? d.restaurant_id ?? "";
    const key = `${rest}:${d.name.trim().toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(d);
  }
  return out;
}
