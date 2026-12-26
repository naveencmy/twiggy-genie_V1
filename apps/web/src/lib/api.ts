import { z } from "zod";
import { sanitizeAssistantText } from "./sanitize";
import { resolveDishImage } from "./dishImages";
import {
  type ApiNormalizedError,
  type AuthSession,
  AuthSessionSchema,
  type Cart,
  CartSchema,
  type ChatStreamEvent,
  ChatStreamEventSchema,
  DietPreferenceSchema,
  type Dish,
  type LoginPayload,
  type McpApiKeyCreated,
  McpApiKeyCreatedSchema,
  type McpApiKeyItem,
  McpApiKeyItemSchema,
  type Order,
  type OrderHistoryItem,
  OrderHistoryItemSchema,
  OrderSchema,
  type OrderStatus,
  type ProfileCatalogOptions,
  type ProfileUpdatePayload,
  type Restaurant,
  type SignupPayload,
  type SuggestedPrompt,
  SuggestedPromptSchema,
  type UserProfile,
  UserProfileSchema,
} from "./types";

const USE_MOCK_ADAPTER = process.env.NEXT_PUBLIC_USE_MOCK === "true";
const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
const TOKEN_STORAGE_KEY = "twiggy_genie_jwt";
const USER_STORAGE_KEY = "twiggy_genie_user";
const DEFAULT_TIMEOUT_MS = 15000;
const STREAM_TIMEOUT_MS = 45000;
const HIGH_VALUE_THRESHOLD = 2000;

export class GenieApiError extends Error implements ApiNormalizedError {
  code: string;
  status?: number;
  recoverable: boolean;

  constructor(err: ApiNormalizedError) {
    super(err.message);
    this.name = "GenieApiError";
    this.code = err.code;
    this.status = err.status;
    this.recoverable = err.recoverable;
  }
}

export function normalizeApiError(error: unknown, fallbackMessage?: string): GenieApiError {
  if (error instanceof GenieApiError) {
    return error;
  }
  if (error instanceof DOMException && error.name === "AbortError") {
    return new GenieApiError({
      code: "REQUEST_TIMEOUT",
      message: "The kitchen is taking a little longer than usual to respond. Please try again in a moment.",
      recoverable: true,
    });
  }
  if (error instanceof TypeError) {
    return new GenieApiError({
      code: "NETWORK_UNREACHABLE",
      message: "We couldn't reach Twiggy Genie right now. Please check your connection and tap retry.",
      recoverable: true,
    });
  }
  if (error instanceof Error) {
    // Never surface raw JSON or stack traces
    const clean = error.message.trim();
    const looksTechnical =
      clean.startsWith("{") ||
      clean.startsWith("[") ||
      clean.includes("ECONNREFUSED") ||
      clean.includes("SyntaxError") ||
      clean.length > 220;
    return new GenieApiError({
      code: "UNEXPECTED_ERROR",
      message:
        !looksTechnical && clean.length > 0
          ? clean
          : fallbackMessage ?? "Something went sideways on our end. Let's give that another try.",
      recoverable: true,
    });
  }
  return new GenieApiError({
    code: "UNKNOWN_ERROR",
    message: fallbackMessage ?? "Something unexpected happened. Please try again.",
    recoverable: true,
  });
}

function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

function setStoredSession(session: AuthSession | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!session) {
      window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      window.localStorage.removeItem(USER_STORAGE_KEY);
      return;
    }
    window.localStorage.setItem(TOKEN_STORAGE_KEY, session.token);
    window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(session.user));
  } catch {
    // Ignore storage quota errors
  }
}

function getStoredUser(): UserProfile | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(USER_STORAGE_KEY);
    if (!raw) return null;
    const parsed = UserProfileSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  path: string,
  init: RequestInit = {},
  timeoutMs: number = DEFAULT_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  try {
    const response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      signal: init.signal ?? controller.signal,
    });
    return response;
  } catch (err) {
    throw normalizeApiError(err);
  } finally {
    clearTimeout(timeoutId);
  }
}

async function parseJsonResponse<T>(response: Response, schema: z.ZodType<T>): Promise<T> {
  if (!response.ok) {
    let serverMessage: string | undefined;
    let serverCode = `HTTP_${response.status}`;
    try {
      const errBody = await response.json();
      if (typeof errBody?.message === "string") serverMessage = errBody.message;
      if (typeof errBody?.error === "string") serverMessage = errBody.error;
      if (typeof errBody?.code === "string") serverCode = errBody.code;
    } catch {
      // Ignore non-JSON error bodies
    }

    const friendlyMap: Record<number, string> = {
      401: "Your session has expired. Please sign in again to continue.",
      403: "You don't have permission for that action.",
      404: "We couldn't find what you were looking for.",
      409: serverMessage ?? "That action can no longer be completed in the current state.",
      422: serverMessage ?? "Please double-check your details and try again.",
      429: "You're sending requests a bit too fast. Take a breath and try again in a moment.",
      500: "Our kitchen servers hit a brief snag. Please try again.",
      503: "Twiggy Genie is temporarily busy. Please try again shortly.",
    };

    throw new GenieApiError({
      code: serverCode,
      status: response.status,
      message: friendlyMap[response.status] ?? serverMessage ?? "We couldn't complete that request. Please try again.",
      recoverable: response.status !== 403,
    });
  }

  let json: unknown;
  try {
    json = await response.json();
  } catch {
    throw new GenieApiError({
      code: "INVALID_RESPONSE",
      message: "We received an unexpected response from the server. Please try again.",
      recoverable: true,
    });
  }

  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new GenieApiError({
      code: "SCHEMA_VALIDATION_FAILED",
      message: "Some details from the server looked incomplete. Please refresh and try again.",
      recoverable: true,
    });
  }

  return parsed.data;
}

// ============================================================================
// MOCK ADAPTER (Active only when NEXT_PUBLIC_USE_MOCK === "true")
// ============================================================================

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const MOCK_CATALOG_OPTIONS: ProfileCatalogOptions = {
  cities: ["Bengaluru", "Chennai", "Coimbatore", "Erode", "Mumbai", "Delhi", "Hyderabad"],
  allergens: [
    "peanut",
    "tree_nut",
    "dairy",
    "eggs",
    "gluten",
    "soy",
    "fish",
    "shellfish",
    "sesame",
    "mustard",
    "sulfites",
    "celery",
    "lupin",
  ],
  allergenOptions: [
    { value: "peanut", label: "Peanut" },
    { value: "tree_nut", label: "Tree Nuts", detail: "Almonds, cashews, walnuts, pistachios" },
    { value: "dairy", label: "Dairy / Milk" },
    { value: "eggs", label: "Eggs" },
    { value: "gluten", label: "Gluten / Wheat" },
    { value: "soy", label: "Soy" },
    { value: "fish", label: "Fish" },
    { value: "shellfish", label: "Shellfish / Crustaceans" },
    { value: "sesame", label: "Sesame" },
    { value: "mustard", label: "Mustard" },
    { value: "sulfites", label: "Sulfites" },
    { value: "celery", label: "Celery" },
    { value: "lupin", label: "Lupin" },
  ],
  languages: ["English", "Tamil", "Tanglish", "Hindi"],
  spiceLevels: ["No Spice / Mild", "Medium", "Spicy", "Extra Spicy"],
  tasteProfiles: [
    "Savory / Umami",
    "Tangy / Sour",
    "Sweet",
    "Rich & Creamy",
    "Smoky / Roasted",
    "Garlicky / Bold",
    "Light & Fresh",
    "Herbal / Aromatic",
    "Crispy / Crunchy",
  ],
  primaryDietOptions: [
    { label: "Pure Veg", dietType: "veg", description: "100% vegetarian kitchens & dishes" },
    { label: "Vegetarian", dietType: "veg", description: "Plant-based & dairy, no meat or egg" },
    { label: "Eggetarian", dietType: "eggetarian", description: "Vegetarian plus egg dishes" },
    { label: "Vegan", dietType: "vegan", description: "No dairy, egg, or animal products" },
    { label: "Non-Vegetarian", dietType: "nonveg", description: "Includes poultry, meat & seafood" },
    { label: "Pescatarian", dietType: "nonveg", description: "Vegetarian plus fish & seafood" },
    { label: "Jain", dietType: "jain", description: "No onion, garlic, or root vegetables" },
    { label: "Halal", dietType: "nonveg", description: "Halal-certified kitchens & meats" },
    { label: "Keto / Low-Carb", dietType: "nonveg", description: "Low-carb, high-protein meals" },
  ],
  dietaryFlagOptions: [
    "Sattvic",
    "Gluten-Free",
    "Dairy-Free",
    "Nut-Free",
    "Low-Sodium",
    "Low-Sugar / Diabetic-Friendly",
    "High-Protein",
  ],
  diets: [
    { value: "veg", label: "Pure Veg / Veg", description: "Plant-based & dairy, no meat or egg" },
    { value: "jain", label: "Jain", description: "Strict vegetarian, no root vegetables" },
    { value: "vegan", label: "Vegan", description: "100% plant-based, no dairy or animal products" },
    { value: "eggetarian", label: "Eggetarian", description: "Vegetarian plus egg dishes" },
    { value: "nonveg", label: "Non-Veg", description: "All cuisines including meat & seafood" },
  ],
};

const MOCK_RESTAURANTS: Restaurant[] = [
  {
    id: "R001",
    name: "Vidyarthi Bhavan Heritage",
    city: "Bengaluru",
    cuisine: "South Indian",
    description: "Crisp ghee-roasted dosas and filter kaapi crafted fresh.",
    rating: 4.8,
    openHours: "07:00-22:30",
    isOpen: true,
    priceBand: 2,
    etaMinutes: 24,
  },
  {
    id: "R002",
    name: "Saffron & Sattvic Kitchen",
    city: "Bengaluru",
    cuisine: "North Indian · Jain",
    description: "Dedicated Jain & pure-veg kitchen with zero cross-contamination.",
    rating: 4.7,
    openHours: "10:00-23:00",
    isOpen: true,
    priceBand: 2,
    etaMinutes: 28,
  },
  {
    id: "R003",
    name: "Malabar Coast Bistro",
    city: "Bengaluru",
    cuisine: "Coastal & Biryani",
    description: "Slow-cooked spice blends, appams, and fragrant dum biryanis.",
    rating: 4.6,
    openHours: "11:00-23:30",
    isOpen: true,
    priceBand: 3,
    etaMinutes: 32,
  },
  {
    id: "R004",
    name: "Dakshin Tiffin Room",
    city: "Chennai",
    cuisine: "South Indian",
    description: "Traditional Mylapore-style tiffin, pongal, and podi idli.",
    rating: 4.8,
    openHours: "07:00-22:00",
    isOpen: true,
    priceBand: 1,
    etaMinutes: 20,
  },
  {
    id: "R005",
    name: "Bombay Brasserie Express",
    city: "Mumbai",
    cuisine: "Modern Indian",
    description: "Artisanal pav bhaji, coastal bowls, and charcoal-grilled kebabs.",
    rating: 4.6,
    openHours: "10:30-23:30",
    isOpen: true,
    priceBand: 3,
    etaMinutes: 26,
  },
];

const MOCK_DISHES: Dish[] = [
  {
    id: "D0001",
    restaurantId: "R001",
    restaurantName: "Vidyarthi Bhavan Heritage",
    name: "Mysore Masala Dosa",
    description: "Crisp fermented crepe with red garlic chutney and spiced potato.",
    vegType: "veg",
    jainFriendly: false,
    spiceLevel: 3,
    allergens: ["dairy"],
    price: 220,
    originalPrice: 280,
    portion: "Serves 1 · 180 g",
    imageUrl: "https://images.unsplash.com/photo-1668236543090-82eba5ee5976?auto=format&fit=crop&w=800&q=80",
    prepMinutes: 12,
    rating: 4.8,
  },
  {
    id: "D0002",
    restaurantId: "R001",
    restaurantName: "Vidyarthi Bhavan Heritage",
    name: "Ghee Podi Thatte Idli",
    description: "Steamed pillowy rice cakes tossed in house-roasted lentil podi.",
    vegType: "veg",
    jainFriendly: true,
    spiceLevel: 2,
    allergens: ["dairy", "sesame"],
    price: 185,
    originalPrice: 230,
    portion: "2 pcs · Serves 1",
    imageUrl: "https://images.unsplash.com/photo-1589301760014-d929f3979dbc?auto=format&fit=crop&w=800&q=80",
    prepMinutes: 10,
    rating: 4.7,
  },
  {
    id: "D0003",
    restaurantId: "R002",
    restaurantName: "Saffron & Sattvic Kitchen",
    name: "Jain Paneer Lababdar",
    description: "Rich tomato-cashew gravy without onion or garlic, soft malai paneer.",
    vegType: "veg",
    jainFriendly: true,
    spiceLevel: 2,
    allergens: ["dairy", "tree_nut"],
    price: 360,
    originalPrice: 440,
    portion: "350 ml · Serves 2",
    imageUrl: "https://images.unsplash.com/photo-1631452180519-c014fe946bc7?auto=format&fit=crop&w=800&q=80",
    prepMinutes: 18,
    rating: 4.7,
  },
  {
    id: "D0004",
    restaurantId: "R002",
    restaurantName: "Saffron & Sattvic Kitchen",
    name: "Kaju Corn Pulao (Jain)",
    description: "Fragrant basmati rice with sweet corn, saffron, and roasted cashews.",
    vegType: "veg",
    jainFriendly: true,
    spiceLevel: 1,
    allergens: ["tree_nut", "dairy"],
    price: 295,
    originalPrice: 360,
    portion: "450 g · Serves 1",
    imageUrl: "https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?auto=format&fit=crop&w=800&q=80",
    prepMinutes: 15,
    rating: 4.6,
  },
  {
    id: "D0005",
    restaurantId: "R003",
    restaurantName: "Malabar Coast Bistro",
    name: "Peanut Masala Chettinad Roast",
    description: "Fiery roasted spices with crushed peanut crumble and curry leaves.",
    vegType: "nonveg",
    jainFriendly: false,
    spiceLevel: 5,
    allergens: ["peanut"],
    price: 420,
    originalPrice: 499,
    portion: "320 g · Serves 1",
    imageUrl: resolveDishImage({ dishId: "D0005", name: "Peanut Masala Chettinad Roast", category: "starter" }),
    prepMinutes: 20,
    rating: 4.5,
  },
  {
    id: "D0006",
    restaurantId: "R003",
    restaurantName: "Malabar Coast Bistro",
    name: "Kozhikode Chicken Dum Biryani",
    description: "Jeerakasala short-grain rice layered with tender spiced chicken.",
    vegType: "nonveg",
    jainFriendly: false,
    spiceLevel: 3,
    allergens: ["dairy"],
    price: 390,
    originalPrice: 470,
    portion: "500 g · Serves 1",
    imageUrl: resolveDishImage({ dishId: "D0006", name: "Kozhikode Chicken Dum Biryani", category: "biryani" }),
    prepMinutes: 22,
    rating: 4.8,
  },
  {
    id: "D0007",
    restaurantId: "R003",
    restaurantName: "Malabar Coast Bistro",
    name: "Appam & Egg Roast",
    description: "Lacy fermented rice hoppers paired with caramelized masala egg roast.",
    vegType: "egg",
    jainFriendly: false,
    spiceLevel: 3,
    allergens: [],
    price: 280,
    originalPrice: 340,
    portion: "2 Appams · Serves 1",
    imageUrl: resolveDishImage({ dishId: "D0007", name: "Appam & Egg Roast", category: "south-indian" }),
    prepMinutes: 15,
    rating: 4.6,
  },
  {
    id: "D0008",
    restaurantId: "R002",
    restaurantName: "Saffron & Sattvic Kitchen",
    name: "Bistro Family Feast Platter",
    description: "Curated 6-course sharing feast with assorted breads, curries, and mithai.",
    vegType: "veg",
    jainFriendly: true,
    spiceLevel: 2,
    allergens: ["dairy", "gluten"],
    price: 1150,
    originalPrice: 1450,
    portion: "Serves 4",
    imageUrl: "https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80",
    prepMinutes: 25,
    rating: 4.9,
  },
];

let mockUser: UserProfile = {
  id: "usr_demo_01",
  name: "Aarav Menon",
  email: "aarav@twiggygenie.in",
  city: "Bengaluru",
  diet: "veg",
  allergens: ["peanut"],
  budgetPerMeal: 500,
  preferredLanguage: "Tanglish",
  defaultSpiceLevel: "Medium",
  requireCheckoutConfirmation: true,
  allowVoiceInput: true,
};

let mockCart: Cart = {
  id: "cart_01",
  restaurantId: null,
  restaurantName: null,
  items: [],
  subtotal: 0,
  deliveryFee: 0,
  taxes: 0,
  total: 0,
  allergenSafetyVerified: true,
  requiresHighValueConfirmation: false,
  highValueThreshold: HIGH_VALUE_THRESHOLD,
  blockedReason: null,
};

const mockOrders = new Map<string, { order: Order; createdAtMs: number }>();

function recomputeMockCart(items: Cart["items"]): Cart {
  const subtotal = items.reduce((acc, item) => acc + item.unitPrice * item.quantity, 0);
  const uniqueRestaurants = Array.from(new Set(items.map((i) => i.restaurantId)));
  const deliveryFee = items.length > 0 ? 35 + Math.max(0, uniqueRestaurants.length - 1) * 15 : 0;
  const taxes = items.length > 0 ? Math.round(subtotal * 0.05) : 0;
  const total = subtotal + deliveryFee + taxes;
  const first = items[0] ?? null;
  const hasAllergenConflict = items.some((item) =>
    item.allergens.some((a) => mockUser.allergens.includes(a))
  );

  return {
    id: "cart_01",
    restaurantId: uniqueRestaurants.length === 1 && first ? first.restaurantId : null,
    restaurantName:
      uniqueRestaurants.length === 1 && first
        ? first.restaurantName
        : uniqueRestaurants.length > 1
          ? `${uniqueRestaurants.length} Kitchens`
          : null,
    items,
    subtotal,
    deliveryFee,
    taxes,
    total,
    allergenSafetyVerified: !hasAllergenConflict,
    requiresHighValueConfirmation: total > HIGH_VALUE_THRESHOLD,
    highValueThreshold: HIGH_VALUE_THRESHOLD,
    blockedReason: null,
  };
}

function isDishAllowedForUser(dish: Dish, user: UserProfile): { allowed: boolean; reason?: string } {
  const matchedAllergen = dish.allergens.find((a) => user.allergens.includes(a));
  if (matchedAllergen) {
    return {
      allowed: false,
      reason: `Blocked for your safety: ${dish.name} contains ${matchedAllergen} (in your allergen profile).`,
    };
  }
  if (user.diet === "jain" && !dish.jainFriendly) {
    return {
      allowed: false,
      reason: `Blocked by dietary guardrail: ${dish.name} is not Jain-friendly.`,
    };
  }
  if (user.diet === "vegan" && (dish.vegType !== "veg" || dish.allergens.includes("dairy"))) {
    return {
      allowed: false,
      reason: `Blocked by dietary guardrail: ${dish.name} is not vegan-friendly.`,
    };
  }
  if (user.diet === "veg" && dish.vegType !== "veg") {
    return {
      allowed: false,
      reason: `Blocked by dietary guardrail: ${dish.name} is ${dish.vegType}, while your profile is Pure Veg.`,
    };
  }
  if (user.diet === "eggetarian" && dish.vegType === "nonveg") {
    return {
      allowed: false,
      reason: `Blocked by dietary guardrail: ${dish.name} is non-veg.`,
    };
  }
  return { allowed: true };
}

function buildOrderTimeline(status: OrderStatus, placedAt: string): Order["timeline"] {
  const stages: Array<{ status: OrderStatus; label: string }> = [
    { status: "PLACED", label: "Order Placed" },
    { status: "ACCEPTED", label: "Kitchen Accepted" },
    { status: "PREPARING", label: "Chef Preparing" },
    { status: "OUT_FOR_DELIVERY", label: "Out for Delivery" },
    { status: "DELIVERED", label: "Delivered" },
  ];
  const currentIdx = stages.findIndex((s) => s.status === status);
  return stages.map((stage, idx) => ({
    status: stage.status,
    label: stage.label,
    timestamp: idx <= currentIdx ? placedAt : null,
    completed: idx <= currentIdx,
  }));
}

function refreshMockOrderProgress(entry: { order: Order; createdAtMs: number }): Order {
  if (entry.order.status === "CANCELLED" || entry.order.status === "DELIVERED") {
    return entry.order;
  }
  const elapsedSec = (Date.now() - entry.createdAtMs) / 1000;
  let nextStatus: OrderStatus = "PLACED";
  let etaMinutes = 26;

  if (elapsedSec >= 48) {
    nextStatus = "DELIVERED";
    etaMinutes = 0;
  } else if (elapsedSec >= 30) {
    nextStatus = "OUT_FOR_DELIVERY";
    etaMinutes = 8;
  } else if (elapsedSec >= 18) {
    nextStatus = "PREPARING";
    etaMinutes = 15;
  } else if (elapsedSec >= 8) {
    nextStatus = "ACCEPTED";
    etaMinutes = 22;
  }

  const updated: Order = {
    ...entry.order,
    status: nextStatus,
    etaMinutes,
    cancellable: nextStatus === "PLACED" || nextStatus === "ACCEPTED",
    timeline: buildOrderTimeline(nextStatus, entry.order.placedAt),
  };
  entry.order = updated;
  return updated;
}

// ============================================================================
// PUBLIC API GATEWAY
// ============================================================================

export const api = {
  isMockMode(): boolean {
    return USE_MOCK_ADAPTER;
  },

  getProfileCatalogOptions(): ProfileCatalogOptions {
    return MOCK_CATALOG_OPTIONS;
  },

  async getInitialSession(): Promise<AuthSession | null> {
    const token = getStoredToken();
    const user = getStoredUser();

    if (USE_MOCK_ADAPTER) {
      await sleep(120);
      if (user) {
        mockUser = user;
        return { token: token ?? "mock_jwt_twiggy_genie", user };
      }
      const defaultSession: AuthSession = {
        token: "mock_jwt_twiggy_genie",
        user: mockUser,
      };
      setStoredSession(defaultSession);
      return defaultSession;
    }

    if (!token) return null;
    try {
      const response = await fetchWithTimeout("/api/auth/me", { method: "GET" });
      const fetchedUser = await parseJsonResponse(response, UserProfileSchema);
      const session = { token, user: fetchedUser };
      setStoredSession(session);
      return session;
    } catch {
      return user ? { token, user } : null;
    }
  },

  async login(payload: LoginPayload): Promise<AuthSession> {
    if (USE_MOCK_ADAPTER) {
      await sleep(320);
      if (!payload.email.includes("@") || payload.password.length < 4) {
        throw new GenieApiError({
          code: "INVALID_CREDENTIALS",
          status: 401,
          message: "Please enter a valid email and a password with at least 4 characters.",
          recoverable: true,
        });
      }
      mockUser = {
        ...mockUser,
        email: payload.email.trim().toLowerCase(),
        name: payload.email.split("@")[0].replace(/[._-]/g, " ") || "Guest",
      };
      const session: AuthSession = {
        token: `mock_jwt_${Date.now()}`,
        user: mockUser,
      };
      setStoredSession(session);
      return session;
    }

    const response = await fetchWithTimeout("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const session = await parseJsonResponse(response, AuthSessionSchema);
    setStoredSession(session);
    return session;
  },

  getGoogleAuthUrl(): string {
    return `${API_BASE_URL || "http://localhost:4000"}/api/auth/google`;
  },

  async completeOAuthCallback(token: string): Promise<AuthSession> {
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
      } catch {
        // Ignore storage error
      }
    }

    const response = await fetchWithTimeout("/api/auth/me", {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    const user = await parseJsonResponse(response, UserProfileSchema);
    const session: AuthSession = { token, user };
    setStoredSession(session);
    return session;
  },

  async demoQuickSignIn(): Promise<AuthSession> {
    if (USE_MOCK_ADAPTER) {
      await sleep(220);
      const session: AuthSession = {
        token: `mock_eval_jwt_${Date.now()}`,
        user: mockUser,
      };
      setStoredSession(session);
      return session;
    }

    const response = await fetchWithTimeout("/api/auth/demo", {
      method: "POST",
      body: JSON.stringify({}),
    });
    const DemoResponseSchema = z.object({
      token: z.string().min(1),
      user: z
        .object({
          id: z.string(),
          name: z.string(),
          email: z.string().email(),
          city: z.string(),
          diet: DietPreferenceSchema,
          allergens: z.array(z.string()),
          budgetPerMeal: z.number().int().positive().optional(),
          defaultBudget: z.number().int().positive().optional(),
        })
        .optional(),
    });
    const demoData = await parseJsonResponse(response, DemoResponseSchema);
    const session: AuthSession = {
      token: demoData.token,
      user: demoData.user
        ? {
            id: demoData.user.id,
            name: demoData.user.name,
            email: demoData.user.email,
            city: demoData.user.city,
            diet: demoData.user.diet,
            allergens: demoData.user.allergens,
            budgetPerMeal: demoData.user.budgetPerMeal ?? demoData.user.defaultBudget ?? 500,
          }
        : {
            id: "demo_aarav",
            name: "Aarav",
            email: "aarav@twiggygenie.in",
            city: "Bengaluru",
            diet: "veg",
            allergens: ["peanut"],
            budgetPerMeal: 500,
          },
    };
    setStoredSession(session);
    return session;
  },

  async signup(payload: SignupPayload): Promise<AuthSession> {
    if (USE_MOCK_ADAPTER) {
      await sleep(380);
      mockUser = {
        id: `usr_${Date.now()}`,
        name: payload.name.trim(),
        email: payload.email.trim().toLowerCase(),
        city: payload.city,
        diet: payload.diet,
        allergens: payload.allergens,
        budgetPerMeal: payload.budgetPerMeal,
      };
      const session: AuthSession = {
        token: `mock_jwt_${Date.now()}`,
        user: mockUser,
      };
      setStoredSession(session);
      return session;
    }

    const response = await fetchWithTimeout("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    const session = await parseJsonResponse(response, AuthSessionSchema);
    setStoredSession(session);
    return session;
  },

  async logout(): Promise<void> {
    setStoredSession(null);
    if (!USE_MOCK_ADAPTER) {
      try {
        await fetchWithTimeout("/api/auth/logout", { method: "POST" });
      } catch {
        // Best effort
      }
    }
  },

  async updateProfile(payload: ProfileUpdatePayload): Promise<UserProfile> {
    if (USE_MOCK_ADAPTER) {
      await sleep(260);
      mockUser = UserProfileSchema.parse({
        ...mockUser,
        ...payload,
      });
      mockCart = recomputeMockCart(mockCart.items);
      const token = getStoredToken() ?? "mock_jwt_twiggy_genie";
      setStoredSession({ token, user: mockUser });
      return mockUser;
    }

    const response = await fetchWithTimeout("/api/profile", {
      method: "PATCH",
      body: JSON.stringify(payload),
    });
    const updated = await parseJsonResponse(response, UserProfileSchema);
    const token = getStoredToken();
    if (token) setStoredSession({ token, user: updated });
    return updated;
  },

  async getSuggestedPrompts(userProfile: UserProfile | null): Promise<SuggestedPrompt[]> {
    if (USE_MOCK_ADAPTER) {
      await sleep(160);
      const city = userProfile?.city ?? "Bengaluru";
      const dietLabel =
        userProfile?.diet === "jain"
          ? "Jain-friendly"
          : userProfile?.diet === "veg"
            ? "pure veg"
            : userProfile?.diet === "eggetarian"
              ? "eggetarian"
              : "top-rated";
      const budget = userProfile?.budgetPerMeal ?? 500;
      const allergenNote =
        userProfile && userProfile.allergens.length > 0
          ? ` without ${userProfile.allergens.join(" or ")}`
          : "";

      return [
        {
          id: "sp_1",
          label: `Best ${dietLabel} meals in ${city} under ₹${budget}`,
          prompt: `Find ${dietLabel} dishes in ${city} under ₹${budget}${allergenNote}`,
          tag: "Personalized",
        },
        {
          id: "sp_2",
          label: "Crispy Mysore Masala Dosa & filter coffee",
          prompt: "Show me authentic South Indian dosa options nearby",
          tag: "Quick Bite",
        },
        {
          id: "sp_3",
          label: "Test allergen guardrail (peanut dish)",
          prompt: "Add Peanut Masala Chettinad Roast to my cart",
          tag: "Safety Check",
        },
        {
          id: "sp_4",
          label: "Family feast platter (high-value order)",
          prompt: "Show me family feast platters for dinner",
          tag: "Group",
        },
      ];
    }

    const query = new URLSearchParams();
    if (userProfile?.city) query.set("city", userProfile.city);
    if (userProfile?.diet) query.set("diet", userProfile.diet);
    const response = await fetchWithTimeout(`/api/prompts/suggested?${query.toString()}`, {
      method: "GET",
    });
    return parseJsonResponse(response, z.array(SuggestedPromptSchema));
  },

  async getCart(): Promise<Cart> {
    if (USE_MOCK_ADAPTER) {
      await sleep(140);
      return mockCart;
    }

    const response = await fetchWithTimeout("/api/cart", { method: "GET" });
    return parseJsonResponse(response, CartSchema);
  },

  async addToCart(dish: Dish, quantity: number = 1): Promise<Cart> {
    if (USE_MOCK_ADAPTER) {
      await sleep(180);
      const check = isDishAllowedForUser(dish, mockUser);
      if (!check.allowed) {
        throw new GenieApiError({
          code: "ALLERGEN_OR_DIET_GUARDRAIL",
          status: 409,
          message: check.reason ?? "This dish conflicts with your dietary or allergen safety profile.",
          recoverable: true,
        });
      }

      const existing = mockCart.items.find((i) => i.dishId === dish.id);
      const nextItems = existing
        ? mockCart.items.map((i) =>
            i.dishId === dish.id ? { ...i, quantity: i.quantity + quantity } : i
          )
        : [
            ...mockCart.items,
            {
              dishId: dish.id,
              restaurantId: dish.restaurantId,
              restaurantName: dish.restaurantName ?? "Partner Kitchen",
              name: dish.name,
              vegType: dish.vegType,
              jainFriendly: dish.jainFriendly,
              allergens: dish.allergens,
              unitPrice: dish.price,
              quantity,
            },
          ];

      mockCart = recomputeMockCart(nextItems);
      return mockCart;
    }

    const response = await fetchWithTimeout("/api/cart/items", {
      method: "POST",
      body: JSON.stringify({ dishId: dish.id, quantity }),
    });
    return parseJsonResponse(response, CartSchema);
  },

  async updateCartItemQuantity(dishId: string, quantity: number): Promise<Cart> {
    if (USE_MOCK_ADAPTER) {
      await sleep(160);
      const nextItems =
        quantity <= 0
          ? mockCart.items.filter((i) => i.dishId !== dishId)
          : mockCart.items.map((i) => (i.dishId === dishId ? { ...i, quantity } : i));
      mockCart = recomputeMockCart(nextItems);
      return mockCart;
    }

    const response = await fetchWithTimeout(`/api/cart/items/${encodeURIComponent(dishId)}`, {
      method: quantity <= 0 ? "DELETE" : "PATCH",
      body: quantity <= 0 ? undefined : JSON.stringify({ quantity }),
    });
    return parseJsonResponse(response, CartSchema);
  },

  async placeOrder(options: { confirmHighValue?: boolean } = {}): Promise<Order> {
    if (USE_MOCK_ADAPTER) {
      await sleep(340);
      if (mockCart.items.length === 0) {
        throw new GenieApiError({
          code: "EMPTY_CART",
          status: 400,
          message: "Your cart is empty. Add a dish before placing an order.",
          recoverable: true,
        });
      }
      if (mockCart.requiresHighValueConfirmation && !options.confirmHighValue) {
        throw new GenieApiError({
          code: "HIGH_VALUE_CONFIRMATION_REQUIRED",
          status: 409,
          message: `Orders over ₹${mockCart.highValueThreshold.toLocaleString("en-IN")} require your explicit confirmation before checkout.`,
          recoverable: true,
        });
      }

      const id = `ORD-${Math.floor(100000 + Math.random() * 900000)}`;
      const placedAt = new Date().toISOString();
      const order: Order = {
        id,
        restaurantName: mockCart.restaurantName ?? "Partner Kitchen",
        items: [...mockCart.items],
        total: mockCart.total,
        status: "PLACED",
        etaMinutes: 26,
        placedAt,
        cancellable: true,
        timeline: buildOrderTimeline("PLACED", placedAt),
      };
      mockOrders.set(id, { order, createdAtMs: Date.now() });
      mockCart = recomputeMockCart([]);
      return order;
    }

    const response = await fetchWithTimeout("/api/orders", {
      method: "POST",
      body: JSON.stringify({ confirmHighValue: Boolean(options.confirmHighValue) }),
    });
    return parseJsonResponse(response, OrderSchema);
  },

  async getOrderHistory(): Promise<OrderHistoryItem[]> {
    if (USE_MOCK_ADAPTER) {
      await sleep(140);
      return Array.from(mockOrders.values())
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .map((entry) => ({
          id: entry.order.id,
          orderId: entry.order.id,
          title: entry.order.title ?? entry.order.restaurantName,
          total: entry.order.total,
          status: entry.order.status,
          restaurantName: entry.order.restaurantName,
          items: entry.order.items,
          createdAt: entry.order.placedAt,
          etaMinutes: entry.order.etaMinutes,
          cancellable: entry.order.cancellable,
          cancellationReason: entry.order.cancellationReason,
          timeline: entry.order.timeline,
        }));
    }

    const response = await fetchWithTimeout("/api/orders/history", { method: "GET" });
    return parseJsonResponse(response, z.array(OrderHistoryItemSchema));
  },

  getMcpEndpointUrl(): string {
    return `${API_BASE_URL || "http://localhost:4000"}/mcp`;
  },

  async listMcpKeys(): Promise<McpApiKeyItem[]> {
    if (USE_MOCK_ADAPTER) {
      return [];
    }
    const response = await fetchWithTimeout("/api/mcp/keys", { method: "GET" });
    return parseJsonResponse(response, z.array(McpApiKeyItemSchema));
  },

  async createMcpKey(label: string): Promise<McpApiKeyCreated> {
    if (USE_MOCK_ADAPTER) {
      return {
        id: `key_${Date.now()}`,
        label,
        keyPrefix: "tg_mcp_mock…",
        createdAt: new Date().toISOString(),
        token: `tg_mcp_mock_${Date.now()}`,
      };
    }
    const response = await fetchWithTimeout("/api/mcp/keys", {
      method: "POST",
      body: JSON.stringify({ label }),
    });
    return parseJsonResponse(response, McpApiKeyCreatedSchema);
  },

  async revokeMcpKey(id: string): Promise<void> {
    if (USE_MOCK_ADAPTER) return;
    const response = await fetchWithTimeout(`/api/mcp/keys/${encodeURIComponent(id)}`, {
      method: "DELETE",
    });
    if (!response.ok) {
      await parseJsonResponse(response, z.unknown());
    }
  },

  async getOrder(orderId: string): Promise<Order> {
    if (USE_MOCK_ADAPTER) {
      await sleep(160);
      const entry = mockOrders.get(orderId);
      if (!entry) {
        throw new GenieApiError({
          code: "ORDER_NOT_FOUND",
          status: 404,
          message: "We couldn't find that order.",
          recoverable: false,
        });
      }
      return refreshMockOrderProgress(entry);
    }

    const response = await fetchWithTimeout(`/api/orders/${encodeURIComponent(orderId)}`, {
      method: "GET",
    });
    return parseJsonResponse(response, OrderSchema);
  },

  async cancelOrder(orderId: string): Promise<Order> {
    if (USE_MOCK_ADAPTER) {
      await sleep(260);
      const entry = mockOrders.get(orderId);
      if (!entry) {
        throw new GenieApiError({
          code: "ORDER_NOT_FOUND",
          status: 404,
          message: "We couldn't find that order.",
          recoverable: false,
        });
      }
      const current = refreshMockOrderProgress(entry);
      if (current.status !== "PLACED" && current.status !== "ACCEPTED") {
        throw new GenieApiError({
          code: "ORDER_NOT_CANCELLABLE",
          status: 409,
          message: `Sorry, this order is already ${current.status.toLowerCase().replace(/_/g, " ")} and can no longer be cancelled.`,
          recoverable: false,
        });
      }
      const cancelled: Order = {
        ...current,
        status: "CANCELLED",
        etaMinutes: 0,
        cancellable: false,
        cancellationReason: "Cancelled by customer",
        timeline: buildOrderTimeline("PLACED", current.placedAt),
      };
      entry.order = cancelled;
      return cancelled;
    }

    const response = await fetchWithTimeout(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: "POST",
    });
    return parseJsonResponse(response, OrderSchema);
  },

  async reorderOrder(orderId: string): Promise<Cart> {
    if (USE_MOCK_ADAPTER) {
      const entry = mockOrders.get(orderId);
      if (!entry) {
        throw new GenieApiError({
          code: "ORDER_NOT_FOUND",
          status: 404,
          message: "We couldn't find that previous order.",
          recoverable: false,
        });
      }
      for (const item of entry.order.items) {
        const existing = mockCart.items.find((ci) => ci.dishId === item.dishId);
        if (existing) {
          existing.quantity = Math.min(20, existing.quantity + item.quantity);
        } else {
          mockCart.items.push({ ...item });
        }
      }
      mockCart = recomputeMockCart(mockCart.items);
      return { ...mockCart, items: mockCart.items.map((i) => ({ ...i })) };
    }

    const response = await fetchWithTimeout(`/api/orders/${encodeURIComponent(orderId)}/reorder`, {
      method: "POST",
    });
    return parseJsonResponse(response, CartSchema);
  },

  async sendMessage(
    message: string,
    options: {
      onEvent: (event: ChatStreamEvent) => void;
      signal?: AbortSignal;
      userProfile?: UserProfile | null;
    }
  ): Promise<void> {
    if (USE_MOCK_ADAPTER) {
      await runMockChatStream(message, options.onEvent, options.signal, options.userProfile ?? mockUser);
      return;
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), STREAM_TIMEOUT_MS);
    if (options.signal) {
      options.signal.addEventListener("abort", () => controller.abort(), { once: true });
    }

    try {
      const response = await fetchWithTimeout(
        "/api/chat",
        {
          method: "POST",
          headers: {
            Accept: "text/event-stream",
            "Content-Type": "application/json",
          },
          body: JSON.stringify({ message }),
          signal: controller.signal,
        },
        STREAM_TIMEOUT_MS
      );

      if (!response.ok) {
        await parseJsonResponse(response, z.unknown());
      }

      if (!response.body) {
        throw new GenieApiError({
          code: "EMPTY_STREAM",
          message: "The assistant stream closed unexpectedly. Please try again.",
          recoverable: true,
        });
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const lines = frame.split("\n");
          for (const line of lines) {
            if (!line.startsWith("data:")) continue;
            const rawData = line.slice(5).trim();
            if (!rawData || rawData === "[DONE]") continue;
            try {
              const parsed = ChatStreamEventSchema.safeParse(JSON.parse(rawData));
              if (parsed.success) {
                if (parsed.data.type === "token") {
                  const cleanChunk = sanitizeAssistantText(parsed.data.content);
                  if (cleanChunk || /^\s+$/.test(parsed.data.content)) {
                    options.onEvent({
                      ...parsed.data,
                      content: /^\s+$/.test(parsed.data.content)
                        ? parsed.data.content
                        : cleanChunk,
                    });
                  }
                } else {
                  options.onEvent(parsed.data);
                }
              }
            } catch {
              // Ignore malformed SSE chunk
            }
          }
        }
      }

      options.onEvent({ type: "done" });
    } catch (err) {
      throw normalizeApiError(err);
    } finally {
      clearTimeout(timeoutId);
    }
  },
};

// ============================================================================
// MOCK SSE STREAM GENERATOR
// ============================================================================

async function runMockChatStream(
  rawMessage: string,
  onEvent: (event: ChatStreamEvent) => void,
  signal: AbortSignal | undefined,
  user: UserProfile
): Promise<void> {
  const checkAborted = () => {
    if (signal?.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }
  };

  const lower = rawMessage.toLowerCase();

  // Simulated recoverable error trigger for QA verification
  if (lower.includes("simulate error") || lower.includes("trigger error")) {
    await sleep(300);
    checkAborted();
    onEvent({
      type: "error",
      code: "KITCHEN_TIMEOUT",
      message: "Our menu search service blinked for a second. Tap retry to re-run your request.",
      recoverable: true,
    });
    onEvent({ type: "done" });
    return;
  }

  // Allergen / Diet guardrail test
  if (lower.includes("peanut") || lower.includes("chettinad")) {
    const peanutDish = MOCK_DISHES.find((d) => d.id === "D0005");
    if (peanutDish) {
      const matchedAllergens = peanutDish.allergens.filter((a) => user.allergens.includes(a));
      const primaryAllergen = matchedAllergens[0] ?? peanutDish.allergens[0] ?? "allergen";
      const capitalizedAllergen =
        primaryAllergen.charAt(0).toUpperCase() + primaryAllergen.slice(1).replace(/_/g, " ");

      onEvent({
        type: "tool_trace",
        trace: {
          id: "tr_guard_1",
          toolName: "add_to_cart",
          status: "blocked",
          summary: `Blocked for your safety · ${capitalizedAllergen} allergy`,
          durationMs: 42,
          sanitizedInput: {
            dishId: peanutDish.id,
            dishName: peanutDish.name,
            dishVegType: peanutDish.vegType,
            userDiet: user.diet,
          },
          sanitizedOutput: {
            statusCode: 409,
            blocked: true,
            matchedAllergens,
            dietConflict:
              user.diet === "veg" && peanutDish.vegType !== "veg"
                ? `${peanutDish.vegType} dish conflicts with your ${user.diet} profile`
                : null,
            actionTaken: "Prevented from adding to your cart",
          },
        },
      });
      await sleep(220);
      checkAborted();
      const reply =
        "Here are freshly prepared, verified-safe dishes from our partner kitchens that match your profile instead:";
      for (const word of reply.split(" ")) {
        checkAborted();
        onEvent({ type: "token", content: `${word} ` });
        await sleep(22);
      }
      const safeDishes = MOCK_DISHES.filter((d) => isDishAllowedForUser(d, user).allowed).slice(0, 3);
      onEvent({ type: "dishes", dishes: safeDishes });
      onEvent({ type: "done" });
      return;
    }
  }

  // Normal search flow
  onEvent({
    type: "tool_trace",
    trace: {
      id: "tr_search_1",
      toolName: "search_restaurants",
      status: "running",
      summary: `Checking ${user.city} kitchens & safety filters…`,
      sanitizedInput: { city: user.city, diet: user.diet, maxBudget: user.budgetPerMeal },
    },
  });

  await sleep(320);
  checkAborted();

  let matchedDishes = MOCK_DISHES.filter((dish) => {
    const check = isDishAllowedForUser(dish, user);
    if (!check.allowed) return false;
    if (lower.includes("feast") || lower.includes("platter") || lower.includes("family")) {
      return dish.price >= 350;
    }
    if (lower.includes("dosa") || lower.includes("south indian") || lower.includes("idli")) {
      return dish.restaurantId === "R001";
    }
    if (lower.includes("jain")) {
      return dish.jainFriendly;
    }
    return dish.price <= user.budgetPerMeal || lower.includes("all");
  });

  if (matchedDishes.length === 0) {
    matchedDishes = MOCK_DISHES.filter((d) => isDishAllowedForUser(d, user).allowed).slice(0, 3);
  }

  onEvent({
    type: "tool_trace",
    trace: {
      id: "tr_search_1",
      toolName: "search_restaurants",
      status: "success",
      summary: `Safety verified · ${matchedDishes.length} dishes in ${user.city}`,
      durationMs: 148,
      sanitizedInput: {
        city: user.city,
        diet: user.diet,
        excludedAllergens: user.allergens,
        maxBudget: user.budgetPerMeal,
      },
      sanitizedOutput: {
        statusCode: 200,
        matchCount: matchedDishes.length,
        guardrailVerified: true,
        actionTaken: `Filtered ${matchedDishes.length} safe dishes for your profile`,
      },
    },
  });

  await sleep(180);
  checkAborted();

  const intro =
    lower.includes("feast") || lower.includes("platter")
      ? `Here are curated sharing platters in **${user.city}** verified against your **${user.diet}** & allergen profile. Note that orders above ₹${HIGH_VALUE_THRESHOLD.toLocaleString("en-IN")} will prompt a quick confirmation in your cart:`
      : `I found **${matchedDishes.length} dishes** in **${user.city}** that match your **${user.diet}** preference${
          user.allergens.length > 0 ? ` and are verified free of ${user.allergens.join(", ")}` : ""
        }. Tap **+ Add** on any card to build your order:`;

  for (const word of intro.split(" ")) {
    checkAborted();
    onEvent({ type: "token", content: `${word} ` });
    await sleep(24);
  }

  onEvent({
    type: "dishes",
    dishes: matchedDishes.slice(0, 4),
    restaurants: MOCK_RESTAURANTS,
  });

  onEvent({ type: "done" });
}
