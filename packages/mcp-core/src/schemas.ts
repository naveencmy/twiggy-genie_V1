import { z } from "zod";

export const SearchRestaurantsSchema = z.object({
  city: z.string().max(80).optional(),
  query: z.string().max(120).optional(),
  cuisine: z.string().max(80).optional(),
  max_price: z.number().int().min(1).max(4).optional(),
  min_rating: z.number().min(0).max(5).optional(),
  max_eta_mins: z.number().int().min(5).max(120).optional(),
});

export const GetMenuSchema = z.object({
  restaurant_id: z.string().min(1).max(64),
  max_price: z.number().int().positive().max(10000).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
});

export const AddToCartSchema = z.object({
  dish_id: z.string().min(1).max(64),
  quantity: z.number().int().min(1).max(20).default(1),
});

export const ViewCartSchema = z.object({});

export const PreviewOrderSchema = z.object({});

export const PlaceOrderSchema = z.object({
  confirmation_id: z.string().uuid(),
  high_value_ack: z.boolean().optional(),
});

export const TrackOrderSchema = z.object({
  order_id: z.string().min(3).max(64),
});

export const CancelOrderSchema = z.object({
  order_id: z.string().min(3).max(64),
  reason: z.string().max(300).optional(),
});

export interface McpToolDefinition {
  name: string;
  description: string;
  schema: z.ZodTypeAny;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOL_DEFINITIONS: McpToolDefinition[] = [
  {
    name: "search_restaurants",
    description: "Search open partner restaurants in the authenticated user's city.",
    schema: SearchRestaurantsSchema,
    inputSchema: {
      type: "object",
      properties: {
        city: { type: "string", maxLength: 80 },
        query: { type: "string", maxLength: 120 },
        cuisine: { type: "string", maxLength: 80 },
        max_price: { type: "integer", minimum: 1, maximum: 4 },
        min_rating: { type: "number", minimum: 0, maximum: 5 },
        max_eta_mins: { type: "integer", minimum: 5, maximum: 120 },
      },
    },
  },
  {
    name: "get_menu",
    description: "Get menu dishes for a restaurant tagged with dietary & allergen safety.",
    schema: GetMenuSchema,
    inputSchema: {
      type: "object",
      properties: {
        restaurant_id: { type: "string" },
        max_price: { type: "integer", minimum: 1 },
        max_spice: { type: "integer", minimum: 0, maximum: 5 },
      },
      required: ["restaurant_id"],
    },
  },
  {
    name: "add_to_cart",
    description: "Add a safe dish from an open restaurant to the authenticated user's cart.",
    schema: AddToCartSchema,
    inputSchema: {
      type: "object",
      properties: {
        dish_id: { type: "string" },
        quantity: { type: "integer", minimum: 1, maximum: 20, default: 1 },
      },
      required: ["dish_id"],
    },
  },
  {
    name: "view_cart",
    description: "View the authenticated user's current cart, totals, and safety verification.",
    schema: ViewCartSchema,
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "preview_order",
    description: "Create a 5-minute server-side OrderConfirmation preview for the current cart.",
    schema: PreviewOrderSchema,
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "place_order",
    description: "Idempotently place an order using a valid confirmation_id.",
    schema: PlaceOrderSchema,
    inputSchema: {
      type: "object",
      properties: {
        confirmation_id: { type: "string", format: "uuid" },
        high_value_ack: { type: "boolean" },
      },
      required: ["confirmation_id"],
    },
  },
  {
    name: "track_order",
    description: "Track live order status, ETA, and timeline for an owned order.",
    schema: TrackOrderSchema,
    inputSchema: {
      type: "object",
      properties: {
        order_id: { type: "string" },
      },
      required: ["order_id"],
    },
  },
  {
    name: "cancel_order",
    description: "Cancel an owned order via the 4-point refund gate.",
    schema: CancelOrderSchema,
    inputSchema: {
      type: "object",
      properties: {
        order_id: { type: "string" },
        reason: { type: "string", maxLength: 300 },
      },
      required: ["order_id"],
    },
  },
];
