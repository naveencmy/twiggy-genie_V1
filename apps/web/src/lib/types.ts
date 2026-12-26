import { z } from "zod";

export const DietPreferenceSchema = z.enum(["veg", "jain", "eggetarian", "nonveg", "vegan"]);
export type DietPreference = z.infer<typeof DietPreferenceSchema>;

export const PreferredLanguageSchema = z.enum(["English", "Tamil", "Tanglish", "Hindi"]);
export type PreferredLanguage = z.infer<typeof PreferredLanguageSchema>;

export const SpicePreferenceSchema = z.enum([
  "No Spice / Mild",
  "Mild",
  "Medium",
  "Spicy",
  "Extra Spicy",
]);
export type SpicePreference = z.infer<typeof SpicePreferenceSchema>;

export const VegTypeSchema = z.enum(["veg", "egg", "nonveg"]);
export type VegType = z.infer<typeof VegTypeSchema>;

export const OrderStatusSchema = z.enum([
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
  "CANCELLED",
]);
export type OrderStatus = z.infer<typeof OrderStatusSchema>;

export const UserProfileSchema = z.object({
  id: z.string(),
  name: z.string().min(1),
  email: z.string().email(),
  phone: z.string().nullable().optional(),
  city: z.string().min(1),
  diet: DietPreferenceSchema,
  primaryDietLabel: z.string().nullable().optional(),
  dietaryFlags: z.array(z.string()).optional(),
  allergens: z.array(z.string()),
  tasteProfile: z.array(z.string()).optional(),
  budgetPerMeal: z.number().int().positive(),
  hasCompletedOnboarding: z.boolean().optional(),
  preferredLanguage: PreferredLanguageSchema.optional(),
  defaultSpiceLevel: SpicePreferenceSchema.optional(),
  requireCheckoutConfirmation: z.boolean().optional(),
  allowVoiceInput: z.boolean().optional(),
});
export type UserProfile = z.infer<typeof UserProfileSchema>;

export const AuthSessionSchema = z.object({
  token: z.string().min(1),
  user: UserProfileSchema,
});
export type AuthSession = z.infer<typeof AuthSessionSchema>;

export const RestaurantSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  rating: z.number(),
  openHours: z.string(),
  isOpen: z.boolean(),
  priceBand: z.number().int().min(1).max(4),
  etaMinutes: z.number().int().positive().optional(),
});
export type Restaurant = z.infer<typeof RestaurantSchema>;

export const DishSchema = z.object({
  id: z.string(),
  dishId: z.string().optional(),
  slug: z.string().optional(),
  imageKey: z.string().optional(),
  category: z.string().optional(),
  restaurantId: z.string(),
  restaurantName: z.string().optional(),
  name: z.string(),
  description: z.string().optional(),
  vegType: VegTypeSchema,
  jainFriendly: z.boolean(),
  spiceLevel: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  price: z.number().nonnegative(),
  originalPrice: z.number().nonnegative().optional(),
  portion: z.string().optional(),
  proteinG: z.number().nonnegative().optional(),
  calories: z.number().nonnegative().optional(),
  imageUrl: z.string().optional(),
  prepMinutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});
export type Dish = z.infer<typeof DishSchema>;

export const CartItemSchema = z.object({
  dishId: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  name: z.string(),
  vegType: VegTypeSchema,
  jainFriendly: z.boolean(),
  allergens: z.array(z.string()),
  unitPrice: z.number().nonnegative(),
  quantity: z.number().int().positive(),
});
export type CartItem = z.infer<typeof CartItemSchema>;

export const CartSchema = z.object({
  id: z.string(),
  restaurantId: z.string().nullable(),
  restaurantName: z.string().nullable(),
  items: z.array(CartItemSchema),
  subtotal: z.number().nonnegative(),
  deliveryFee: z.number().nonnegative(),
  taxes: z.number().nonnegative(),
  total: z.number().nonnegative(),
  allergenSafetyVerified: z.boolean(),
  requiresHighValueConfirmation: z.boolean(),
  highValueThreshold: z.number().nonnegative().default(2000),
  blockedReason: z.string().nullable().optional(),
});
export type Cart = z.infer<typeof CartSchema>;

export const OrderTimelineEventSchema = z.object({
  status: OrderStatusSchema,
  label: z.string(),
  timestamp: z.string().nullable(),
  completed: z.boolean(),
});
export type OrderTimelineEvent = z.infer<typeof OrderTimelineEventSchema>;

export const OrderSchema = z.object({
  id: z.string(),
  orderId: z.string().optional(),
  title: z.string().optional(),
  restaurantName: z.string(),
  items: z.array(CartItemSchema),
  total: z.number().nonnegative(),
  status: OrderStatusSchema,
  etaMinutes: z.number().int().nonnegative(),
  placedAt: z.string(),
  cancellable: z.boolean(),
  cancellationReason: z.string().nullable().optional(),
  timeline: z.array(OrderTimelineEventSchema),
});
export type Order = z.infer<typeof OrderSchema>;

export const OrderHistoryItemSchema = z.object({
  id: z.string(),
  orderId: z.string(),
  title: z.string(),
  total: z.number().nonnegative(),
  status: OrderStatusSchema,
  restaurantName: z.string(),
  items: z.array(CartItemSchema),
  createdAt: z.string(),
  etaMinutes: z.number().int().nonnegative().optional(),
  cancellable: z.boolean().optional(),
  cancellationReason: z.string().nullable().optional(),
  timeline: z.array(OrderTimelineEventSchema).optional(),
});
export type OrderHistoryItem = z.infer<typeof OrderHistoryItemSchema>;

export const McpApiKeyItemSchema = z.object({
  id: z.string(),
  label: z.string(),
  keyPrefix: z.string(),
  lastUsedAt: z.string().nullable().optional(),
  createdAt: z.string(),
  revokedAt: z.string().nullable().optional(),
});
export type McpApiKeyItem = z.infer<typeof McpApiKeyItemSchema>;

export const McpApiKeyCreatedSchema = z.object({
  id: z.string(),
  label: z.string(),
  keyPrefix: z.string(),
  createdAt: z.string(),
  token: z.string(),
});
export type McpApiKeyCreated = z.infer<typeof McpApiKeyCreatedSchema>;

export const ToolTraceStatusSchema = z.enum(["running", "success", "blocked", "error"]);
export type ToolTraceStatus = z.infer<typeof ToolTraceStatusSchema>;

export const ToolTraceSchema = z.object({
  id: z.string(),
  toolName: z.string(),
  status: ToolTraceStatusSchema,
  summary: z.string(),
  durationMs: z.number().nonnegative().optional(),
  sanitizedInput: z.record(z.string(), z.unknown()).optional(),
  sanitizedOutput: z.record(z.string(), z.unknown()).optional(),
});
export type ToolTrace = z.infer<typeof ToolTraceSchema>;

export const SuggestedPromptSchema = z.object({
  id: z.string(),
  label: z.string(),
  prompt: z.string(),
  tag: z.string().optional(),
});
export type SuggestedPrompt = z.infer<typeof SuggestedPromptSchema>;

export const ChatStreamEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("tool_trace"),
    trace: ToolTraceSchema,
  }),
  z.object({
    type: z.literal("token"),
    content: z.string(),
  }),
  z.object({
    type: z.literal("dishes"),
    dishes: z.array(DishSchema),
    restaurants: z.array(RestaurantSchema).optional(),
  }),
  z.object({
    type: z.literal("cart_updated"),
    cart: CartSchema,
  }),
  z.object({
    type: z.literal("order_created"),
    order: OrderSchema,
  }),
  z.object({
    type: z.literal("error"),
    code: z.string(),
    message: z.string(),
    recoverable: z.boolean().default(true),
  }),
  z.object({
    type: z.literal("done"),
    suggestions: z.array(z.string()).optional(),
  }),
]);
export type ChatStreamEvent = z.infer<typeof ChatStreamEventSchema>;

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
  toolTraces?: ToolTrace[];
  dishes?: Dish[];
  isStreaming?: boolean;
  error?: {
    code: string;
    message: string;
    recoverable: boolean;
  };
}

export interface ApiNormalizedError {
  code: string;
  message: string;
  status?: number;
  recoverable: boolean;
}

export interface LoginPayload {
  email: string;
  password: string;
}

export interface SignupPayload {
  name: string;
  email: string;
  password: string;
  city: string;
  diet: DietPreference;
  allergens: string[];
  budgetPerMeal: number;
}

export interface ProfileUpdatePayload {
  name?: string;
  email?: string;
  phone?: string | null;
  city?: string;
  diet?: DietPreference;
  primaryDietLabel?: string | null;
  dietaryFlags?: string[];
  allergens?: string[];
  tasteProfile?: string[];
  budgetPerMeal?: number;
  hasCompletedOnboarding?: boolean;
  preferredLanguage?: PreferredLanguage;
  defaultSpiceLevel?: SpicePreference;
  requireCheckoutConfirmation?: boolean;
  allowVoiceInput?: boolean;
}

export interface ProfileCatalogOptions {
  cities: string[];
  allergens: string[];
  allergenOptions: Array<{
    value: string;
    label: string;
    detail?: string;
  }>;
  languages: PreferredLanguage[];
  spiceLevels: SpicePreference[];
  tasteProfiles: string[];
  primaryDietOptions: Array<{
    label: string;
    dietType: DietPreference;
    description: string;
  }>;
  dietaryFlagOptions: string[];
  diets: Array<{
    value: DietPreference;
    label: string;
    description: string;
  }>;
}
