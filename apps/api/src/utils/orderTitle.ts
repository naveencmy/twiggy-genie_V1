export interface OrderTitleItem {
  name: string;
  quantity: number;
}

export interface OrderTitleContext {
  diet?: string;
  allergens?: string[];
}

/**
 * Generates a concise, readable AI-style order title from ordered items and user context.
 */
export function generateOrderTitle(
  items: OrderTitleItem[],
  context: OrderTitleContext = {}
): string {
  if (items.length === 0) return "Twiggy Genie Order";

  const first = items[0].name.replace(/\s*\([^)]*\)\s*/g, "").trim();
  const totalQty = items.reduce((sum, i) => sum + i.quantity, 0);

  if (items.length === 1) {
    return totalQty > 1 ? `${first} (${totalQty}x)` : first;
  }

  if (items.length === 2) {
    const second = items[1].name.replace(/\s*\([^)]*\)\s*/g, "").trim();
    const combined = `${first} & ${second}`;
    if (combined.length <= 42) return combined;
  }

  const prefix =
    context.allergens && context.allergens.length > 0
      ? `${context.allergens[0].charAt(0).toUpperCase() + context.allergens[0].slice(1)}-Free `
      : context.diet === "jain"
        ? "Jain "
        : "";

  return `${prefix}${first} + ${items.length - 1} more`.slice(0, 56);
}
