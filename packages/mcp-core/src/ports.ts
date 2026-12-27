export type DietType = "veg" | "jain" | "eggetarian" | "nonveg";

export interface McpUserContext {
  id: string;
  email: string;
  name: string;
  city: string;
  lat: number;
  lng: number;
  diet: DietType;
  allergens: string[];
  defaultBudget: number;
}

export interface McpAuthContext {
  user: McpUserContext;
  agentRole: string;
  requestId: string;
}

export interface McpRestaurantRecord {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  is_open: boolean;
  price_band: number;
}

export interface McpDishRecord {
  id: string;
  restaurant_id: string;
  name: string;
  slug?: string;
  imageKey?: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
  restaurant: McpRestaurantRecord;
}

export interface McpCartItemRecord {
  dishId: string;
  restaurantId: string;
  quantity: number;
  dish: McpDishRecord;
}

export interface McpConfirmationRecord {
  confirmationId: string;
  userId: string;
  cartHash: string;
  totalAmount: number;
  requiresHighValueAck: boolean;
  expiresAt: Date;
  used: boolean;
}

export interface McpOrderRecord {
  id: string;
  userId: string;
  title?: string | null;
  restaurantName: string;
  itemsJson: unknown;
  subtotal: number;
  gst: number;
  deliveryFee: number;
  totalAmount: number;
  status: string;
  etaMins: number;
  statusTimeline: unknown;
  cancellationReason?: string | null;
  createdAt: Date;
}

export interface DbPort {
  searchRestaurants(params: {
    city: string;
    query?: string;
    cuisine?: string;
    maxPrice?: number;
    minRating?: number;
  }): Promise<McpRestaurantRecord[]>;
  getRestaurantMenu(params: {
    restaurantId: string;
    maxPrice?: number;
    maxSpice?: number;
  }): Promise<{ restaurant: McpRestaurantRecord; dishes: McpDishRecord[] } | null>;
  getDishById(dishId: string): Promise<McpDishRecord | null>;
  upsertCartItem(params: {
    userId: string;
    dishId: string;
    restaurantId: string;
    quantity: number;
  }): Promise<void>;
  getCartItems(userId: string): Promise<McpCartItemRecord[]>;
  createOrderConfirmation(params: {
    userId: string;
    cartHash: string;
    totalAmount: number;
    requiresHighValueAck: boolean;
    expiresAt: Date;
  }): Promise<McpConfirmationRecord>;
  placeOrderTransaction(params: {
    userId: string;
    confirmationId: string;
    highValueAck: boolean;
    computeCartHash: (items: Array<{ dishId: string; quantity: number; price: number }>) => string;
    computeEtaMins: (args: {
      prepTimeMins: number;
      restaurantLat: number;
      restaurantLng: number;
      userLat: number;
      userLng: number;
    }) => number;
  }): Promise<McpOrderRecord>;
  getOrderById(orderId: string): Promise<McpOrderRecord | null>;
  cancelOrder(params: {
    orderId: string;
    userId: string;
    reason?: string;
  }): Promise<Record<string, unknown>>;
}

export interface AuthPort {
  verifyBearerToken(authHeader: string | undefined): Promise<McpAuthContext | null>;
  evaluateAgentPolicy(
    agentRole: string,
    action: string
  ): { allowed: boolean; reason?: string };
}

export interface IdempotencyPort {
  get(key: string): Promise<Record<string, unknown> | null>;
  set(key: string, value: Record<string, unknown>, ttlMs: number): Promise<void>;
}

export interface LlmPort {
  completeJson(params: {
    systemPrompt: string;
    userPrompt: string;
  }): Promise<Record<string, unknown> | null>;
}

export interface AuditPort {
  log(event: {
    requestId: string;
    userId?: string;
    action: string;
    status: "ok" | "blocked" | "error";
    durationMs: number;
    meta?: Record<string, unknown>;
  }): void;
}

export interface McpCoreDeps {
  db: DbPort;
  auth: AuthPort;
  idempotency: IdempotencyPort;
  llm?: LlmPort;
  audit: AuditPort;
}
