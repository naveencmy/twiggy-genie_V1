"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AnimatePresence, motion, type PanInfo } from "framer-motion";
import {
  ChevronDown,
  ChevronUp,
  History,
  MapPin,
  ShieldCheck,
  ShoppingBag,
  SlidersHorizontal,
  User,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { api, normalizeApiError } from "@/lib/api";
import type {
  AuthSession,
  Cart,
  ChatMessage,
  DietPreference,
  Dish,
  Order,
  OrderHistoryItem,
  SuggestedPrompt,
  UserProfile,
} from "@/lib/types";
import { CartAndTrackerPanel } from "./CartAndTrackerPanel";
import { ChatPane } from "./ChatPane";
import { OrderHistoryDrawer } from "./OrderHistoryDrawer";
import { ProfileModal } from "./ProfileModal";

export function GenieShell() {
  const router = useRouter();
  const [user, setUser] = useState<UserProfile | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [activeOrder, setActiveOrder] = useState<Order | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [suggestedPrompts, setSuggestedPrompts] = useState<SuggestedPrompt[]>([]);
  const [isLoadingPrompts, setIsLoadingPrompts] = useState(true);
  const [isStreaming, setIsStreaming] = useState(false);

  const [pendingDishId, setPendingDishId] = useState<string | null>(null);
  const [isUpdatingCart, setIsUpdatingCart] = useState(false);
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [isCancellingOrder, setIsCancellingOrder] = useState(false);
  const [panelError, setPanelError] = useState<string | null>(null);

  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isPrefPopoverOpen, setIsPrefPopoverOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [orderHistory, setOrderHistory] = useState<OrderHistoryItem[]>([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);
  const [isMobileSheetOpen, setIsMobileSheetOpen] = useState(false);
  const [isUpdatingProfile, setIsUpdatingProfile] = useState(false);

  const prefPopoverRef = useRef<HTMLDivElement | null>(null);
  const catalog = api.getProfileCatalogOptions();

  const loadHistory = useCallback(async () => {
    setIsLoadingHistory(true);
    try {
      const list = await api.getOrderHistory();
      setOrderHistory(list);
    } catch {
      // Keep UI resilient
    } finally {
      setIsLoadingHistory(false);
    }
  }, []);

  const toggleHistoryDrawer = (next?: boolean) => {
    setIsHistoryOpen((prev) => {
      const value = typeof next === "boolean" ? next : !prev;
      if (typeof window !== "undefined" && window.innerWidth >= 1024) {
        try {
          window.localStorage.setItem("twiggy_history_open", String(value));
        } catch {
          // Ignore storage errors
        }
      }
      if (value) {
        loadHistory();
      }
      return value;
    });
  };

  const streamAbortRef = useRef<AbortController | null>(null);
  const lastTurnRef = useRef<{ prompt: string; ts: number }>({ prompt: "", ts: 0 });

  // Bootstrap initial session, cart, and personalized suggestions
  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const [session, initialCart] = await Promise.all([
          api.getInitialSession(),
          api.getCart(),
        ]);
        if (!active) return;
        const currentUser = session?.user ?? null;
        if (currentUser && currentUser.hasCompletedOnboarding === false) {
          router.replace("/onboarding");
          return;
        }
        setUser(currentUser);
        setCart(initialCart);
        if (typeof window !== "undefined" && window.innerWidth >= 1024) {
          const saved = window.localStorage.getItem("twiggy_history_open");
          if (saved === "true") {
            setIsHistoryOpen(true);
          }
        }

        const [prompts] = await Promise.all([
          api.getSuggestedPrompts(currentUser),
          currentUser ? loadHistory() : Promise.resolve(),
        ]);
        if (!active) return;
        setSuggestedPrompts(prompts);
      } catch {
        // Keep shell resilient even on cold start error
      } finally {
        if (active) setIsLoadingPrompts(false);
      }
    }
    bootstrap();
    return () => {
      active = false;
    };
  }, [router, loadHistory]);

  // Poll active order status until terminal state
  useEffect(() => {
    if (
      !activeOrder ||
      activeOrder.status === "DELIVERED" ||
      activeOrder.status === "CANCELLED"
    ) {
      return;
    }

    const timer = setInterval(async () => {
      try {
        const refreshed = await api.getOrder(activeOrder.id);
        setActiveOrder(refreshed);
      } catch {
        // Silent retry on next interval
      }
    }, 5000);

    return () => clearInterval(timer);
  }, [activeOrder]);

  // Close mobile bottom sheet or preference popover on Esc / outside click
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMobileSheetOpen(false);
        setIsPrefPopoverOpen(false);
        setIsHistoryOpen(false);
      }
    };
    const onPointerDown = (e: MouseEvent) => {
      if (
        isPrefPopoverOpen &&
        prefPopoverRef.current &&
        !prefPopoverRef.current.contains(e.target as Node)
      ) {
        setIsPrefPopoverOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("mousedown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("mousedown", onPointerDown);
    };
  }, [isPrefPopoverOpen]);

  const refreshSuggestions = useCallback(async (profile: UserProfile | null) => {
    setIsLoadingPrompts(true);
    try {
      const prompts = await api.getSuggestedPrompts(profile);
      setSuggestedPrompts(prompts);
    } finally {
      setIsLoadingPrompts(false);
    }
  }, []);

  const handleSendMessage = useCallback(
    async (text: string) => {
      const normalizedPrompt = text.trim().toLowerCase();
      if (!normalizedPrompt || isStreaming) return;

      const now = Date.now();
      const isRapidDuplicate =
        lastTurnRef.current.prompt === normalizedPrompt &&
        now - lastTurnRef.current.ts < 3000;
      if (isRapidDuplicate) return;

      // Prevent stacking repeated error bubbles for identical consecutive prompts
      const lastUserMsg = [...messages].reverse().find((m) => m.role === "user");
      const lastAssistantMsg = messages[messages.length - 1];
      if (
        lastUserMsg &&
        lastUserMsg.content.trim().toLowerCase() === normalizedPrompt &&
        lastAssistantMsg?.role === "assistant" &&
        lastAssistantMsg.error
      ) {
        return;
      }

      lastTurnRef.current = { prompt: normalizedPrompt, ts: now };
      const userMsgId = `msg_u_${now}`;
      const assistantMsgId = `msg_a_${now + 1}`;

      setMessages((prev) => [
        ...prev,
        {
          id: userMsgId,
          role: "user",
          content: text,
          createdAt: new Date().toISOString(),
        },
        {
          id: assistantMsgId,
          role: "assistant",
          content: "",
          createdAt: new Date().toISOString(),
          toolTraces: [],
          dishes: [],
          isStreaming: true,
        },
      ]);

      const controller = new AbortController();
      streamAbortRef.current = controller;
      setIsStreaming(true);

      try {
        await api.sendMessage(text, {
          signal: controller.signal,
          userProfile: user,
          onEvent: (event) => {
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantMsgId) return m;
                switch (event.type) {
                  case "tool_trace": {
                    const existingIdx = (m.toolTraces ?? []).findIndex(
                      (t) => t.id === event.trace.id
                    );
                    const nextTraces = [...(m.toolTraces ?? [])];
                    if (existingIdx >= 0) {
                      nextTraces[existingIdx] = event.trace;
                    } else {
                      nextTraces.push(event.trace);
                    }
                    return { ...m, toolTraces: nextTraces };
                  }
                  case "token":
                    return { ...m, content: m.content + event.content };
                  case "dishes":
                    return { ...m, dishes: event.dishes };
                  case "cart_updated":
                    setCart(event.cart);
                    return m;
                  case "order_created":
                    setActiveOrder(event.order);
                    return m;
                  case "error":
                    return {
                      ...m,
                      isStreaming: false,
                      error: {
                        code: event.code,
                        message: event.message,
                        recoverable: event.recoverable,
                      },
                    };
                  case "done":
                    if (event.suggestions && event.suggestions.length > 0) {
                      setSuggestedPrompts(
                        event.suggestions.map((text, idx) => ({
                          id: `turn_${Date.now()}_${idx}`,
                          label: text,
                          prompt: text,
                        }))
                      );
                    }
                    return { ...m, isStreaming: false };
                  default:
                    return m;
                }
              })
            );
          },
        });
      } catch (err) {
        const normalized = normalizeApiError(err);
        if (normalized.code !== "REQUEST_TIMEOUT" || !controller.signal.aborted) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    isStreaming: false,
                    error: {
                      code: normalized.code,
                      message: normalized.message,
                      recoverable: normalized.recoverable,
                    },
                  }
                : m
            )
          );
        }
      } finally {
        setIsStreaming(false);
        streamAbortRef.current = null;
      }
    },
    [user, isStreaming, messages]
  );

  const handleStopStreaming = () => {
    streamAbortRef.current?.abort();
    setIsStreaming(false);
    setMessages((prev) =>
      prev.map((m) => (m.isStreaming ? { ...m, isStreaming: false } : m))
    );
  };

  const handleRetryMessage = (failedAssistantMsgId: string) => {
    const idx = messages.findIndex((m) => m.id === failedAssistantMsgId);
    if (idx <= 0) return;
    const precedingUser = [...messages]
      .slice(0, idx)
      .reverse()
      .find((m) => m.role === "user");
    if (precedingUser) {
      handleSendMessage(precedingUser.content);
    }
  };

  const handleAddDish = async (dish: Dish) => {
    setPanelError(null);
    setPendingDishId(dish.id);
    try {
      const updated = await api.addToCart(dish, 1);
      setCart(updated);
    } catch (err) {
      const normalized = normalizeApiError(err);
      setPanelError(normalized.message);
      setIsMobileSheetOpen(true);
    } finally {
      setPendingDishId(null);
    }
  };

  const handleUpdateCartQty = async (dishId: string, nextQty: number) => {
    setPanelError(null);
    setPendingDishId(dishId);
    setIsUpdatingCart(true);
    try {
      const updated = await api.updateCartItemQuantity(dishId, nextQty);
      setCart(updated);
    } catch (err) {
      setPanelError(normalizeApiError(err).message);
    } finally {
      setPendingDishId(null);
      setIsUpdatingCart(false);
    }
  };

  const handlePlaceOrder = async (confirmHighValue: boolean) => {
    setPanelError(null);
    setIsPlacingOrder(true);
    try {
      const order = await api.placeOrder({ confirmHighValue });
      setActiveOrder(order);
      loadHistory();
      const emptyCart = await api.getCart();
      setCart(emptyCart);
    } catch (err) {
      setPanelError(normalizeApiError(err).message);
    } finally {
      setIsPlacingOrder(false);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    setPanelError(null);
    setIsCancellingOrder(true);
    try {
      const cancelled = await api.cancelOrder(orderId);
      setActiveOrder(cancelled);
    } catch (err) {
      setPanelError(normalizeApiError(err).message);
    } finally {
      setIsCancellingOrder(false);
    }
  };

  const handleSessionChange = (session: AuthSession | null) => {
    const nextUser = session?.user ?? null;
    setUser(nextUser);
    refreshSuggestions(nextUser);
  };

  const handleProfileUpdated = (profile: UserProfile) => {
    setUser(profile);
    refreshSuggestions(profile);
    api.getCart().then(setCart).catch(() => {});
  };

  const handleSheetDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (info.offset.y > 90 || info.velocity.y > 500) {
      setIsMobileSheetOpen(false);
    }
  };

  const handleInlineProfilePatch = async (patch: {
    city?: string;
    diet?: DietPreference;
    allergens?: string[];
    budgetPerMeal?: number;
    defaultSpiceLevel?: UserProfile["defaultSpiceLevel"];
  }) => {
    if (!user) {
      setIsProfileOpen(true);
      return;
    }
    setIsUpdatingProfile(true);
    try {
      const updated = await api.updateProfile(patch);
      handleProfileUpdated(updated);
    } catch {
      // Keep UI responsive
    } finally {
      setIsUpdatingProfile(false);
    }
  };

  const totalItems = cart?.items.reduce((sum, item) => sum + item.quantity, 0) ?? 0;

  return (
    <div className="flex h-dvh w-screen flex-col overflow-hidden bg-[#FAF8F5] text-[#1C1917]">
      {/* Editorial Top Bar */}
      <header className="flex shrink-0 items-center justify-between border-b border-[#E7E5E4] bg-[#FAF8F5]/95 px-4 py-2.5 backdrop-blur-md sm:px-6">
        <div className="flex shrink-0 items-center gap-3">
          <div className="flex shrink-0 items-center gap-2.5">
            <div className="h-9 w-9 shrink-0 overflow-hidden rounded-xl border border-[#E7E5E4] bg-[#FAF8F5] shadow-2xs">
              <Image
                src="/brand/mascot.jpg"
                alt="Twiggy Genie logo"
                width={36}
                height={36}
                unoptimized
                priority
                className="h-9 w-9 scale-125 object-cover"
              />
            </div>
            <span className="whitespace-nowrap font-sans text-xl font-bold tracking-tight leading-none">
              <span className="text-[#1C1917]">Twiggy </span>
              <span className="text-[#EA580C]">Genie</span>
            </span>
          </div>
          {user && (
            <p className="hidden shrink-0 items-center gap-1 rounded-full border border-[#E7E5E4] bg-white px-2.5 py-1 text-xs font-medium text-[#57534E] sm:inline-flex">
              <MapPin className="h-3.5 w-3.5 text-[#EA580C]" aria-hidden="true" />
              <span>{user.city}</span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-2.5">
          {/* History Drawer Toggle */}
          {user && (
            <button
              type="button"
              onClick={() => toggleHistoryDrawer()}
              aria-expanded={isHistoryOpen}
              className={`inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-semibold transition-colors ${
                isHistoryOpen
                  ? "border-[#EA580C]/40 bg-[#FFF7ED] text-[#EA580C]"
                  : "border-[#E7E5E4] bg-white text-[#1C1917] hover:bg-[#FAF8F5]"
              }`}
            >
              <History className="h-3.5 w-3.5 text-[#EA580C]" aria-hidden="true" />
              <span className="hidden sm:inline">History</span>
            </button>
          )}

          {/* Clean Concierge Tab */}
          <span className="hidden min-h-8 items-center rounded-full bg-[#1C1917] px-3.5 text-xs font-semibold text-white sm:inline-flex">
            Concierge view
          </span>

          {user ? (
            <div ref={prefPopoverRef} className="relative">
              <button
                type="button"
                onClick={() => setIsPrefPopoverOpen((prev) => !prev)}
                aria-expanded={isPrefPopoverOpen}
                aria-haspopup="dialog"
                className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-[#E7E5E4] bg-white px-3 py-1.5 text-sm font-semibold text-[#1C1917] shadow-2xs transition-colors hover:bg-[#FAF8F5]"
              >
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#EA580C]/12 text-xs font-bold text-[#EA580C]">
                  {user.name
                    .split(" ")
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((p) => p[0]?.toUpperCase())
                    .join("") || "U"}
                </span>
                <span className="max-w-28 truncate sm:max-w-40">{user.name}</span>
                <ChevronDown
                  className={`h-4 w-4 text-[#57534E] transition-transform duration-150 ${
                    isPrefPopoverOpen ? "rotate-180" : ""
                  }`}
                  aria-hidden="true"
                />
              </button>

              {/* Focused Active Preferences Popover (Desktop & Mobile) */}
              <AnimatePresence>
                {isPrefPopoverOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 8, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 8, scale: 0.98 }}
                    transition={{ duration: 0.16, ease: "easeOut" }}
                    role="dialog"
                    aria-label="Active Preferences"
                    className="fixed inset-x-3 top-16 z-50 max-h-[80dvh] overflow-y-auto rounded-3xl border border-[#E7E5E4] bg-white p-4 shadow-xl sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-88"
                  >
                    <div className="flex items-center justify-between border-b border-[#E7E5E4] pb-3">
                      <div className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
                        <span className="text-sm font-bold text-[#1C1917]">Active Preferences</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setIsPrefPopoverOpen(false)}
                        aria-label="Close preferences"
                        className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#57534E] hover:bg-[#FAF8F5]"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>

                    <div className="mt-3.5 space-y-3.5">
                      {/* City & Spice */}
                      <div className="grid grid-cols-2 gap-2.5">
                        <div>
                          <label
                            htmlFor="pop-city"
                            className="block text-[11px] font-semibold uppercase tracking-wider text-[#57534E]"
                          >
                            City
                          </label>
                          <select
                            id="pop-city"
                            disabled={isUpdatingProfile}
                            value={user.city}
                            onChange={(e) => handleInlineProfilePatch({ city: e.target.value })}
                            className="mt-1 min-h-9 w-full rounded-xl border border-[#E7E5E4] bg-[#FAF8F5] px-2.5 text-xs font-semibold text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                          >
                            {catalog.cities.map((c) => (
                              <option key={c} value={c}>
                                {c}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label
                            htmlFor="pop-spice"
                            className="block text-[11px] font-semibold uppercase tracking-wider text-[#57534E]"
                          >
                            Spice
                          </label>
                          <select
                            id="pop-spice"
                            disabled={isUpdatingProfile}
                            value={user.defaultSpiceLevel ?? "Medium"}
                            onChange={(e) =>
                              handleInlineProfilePatch({
                                defaultSpiceLevel: e.target.value as UserProfile["defaultSpiceLevel"],
                              })
                            }
                            className="mt-1 min-h-9 w-full rounded-xl border border-[#E7E5E4] bg-[#FAF8F5] px-2.5 text-xs font-semibold text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                          >
                            {catalog.spiceLevels.map((lvl) => (
                              <option key={lvl} value={lvl}>
                                {lvl}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {/* Diet */}
                      <div>
                        <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                          Diet
                        </span>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {catalog.diets.map((d) => {
                            const active = user.diet === d.value;
                            return (
                              <button
                                key={d.value}
                                type="button"
                                disabled={isUpdatingProfile}
                                onClick={() => handleInlineProfilePatch({ diet: d.value })}
                                className={`min-h-8 cursor-pointer rounded-full border px-2.5 text-xs font-semibold transition-colors ${
                                  active
                                    ? "border-[#15803D] bg-[#F0FDF4] text-[#15803D]"
                                    : "border-[#E7E5E4] bg-[#FAF8F5] text-[#57534E] hover:text-[#1C1917]"
                                }`}
                              >
                                {d.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Allergens */}
                      <div>
                        <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#57534E]">
                          Blocked Allergens
                        </span>
                        <div className="mt-1.5 flex flex-wrap gap-1.5">
                          {catalog.allergenOptions.slice(0, 6).map((item) => {
                            const blocked = user.allergens.includes(item.value);
                            const nextAllergens = blocked
                              ? user.allergens.filter((a) => a !== item.value)
                              : [...user.allergens, item.value];
                            return (
                              <button
                                key={item.value}
                                type="button"
                                disabled={isUpdatingProfile}
                                onClick={() =>
                                  handleInlineProfilePatch({ allergens: nextAllergens })
                                }
                                className={`min-h-8 cursor-pointer rounded-full border px-2.5 text-xs font-medium transition-colors ${
                                  blocked
                                    ? "border-rose-300 bg-rose-50 text-[#B91C1C]"
                                    : "border-[#E7E5E4] bg-[#FAF8F5] text-[#57534E] hover:text-[#1C1917]"
                                }`}
                              >
                                {blocked ? `No ${item.label}` : item.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Meal Budget */}
                      <div>
                        <div className="flex items-center justify-between">
                          <label
                            htmlFor="pop-budget"
                            className="text-[11px] font-semibold uppercase tracking-wider text-[#57534E]"
                          >
                            Meal Budget
                          </label>
                          <span className="font-mono text-xs font-bold text-[#EA580C] tabular-nums">
                            ₹{user.budgetPerMeal.toLocaleString("en-IN")}
                          </span>
                        </div>
                        <input
                          id="pop-budget"
                          type="range"
                          min={150}
                          max={2500}
                          step={50}
                          value={user.budgetPerMeal}
                          onChange={(e) =>
                            handleInlineProfilePatch({ budgetPerMeal: Number(e.target.value) })
                          }
                          className="mt-1.5 h-1.5 w-full cursor-pointer accent-[#EA580C]"
                        />
                      </div>

                      {/* Edit Profile Link */}
                      <div className="border-t border-[#E7E5E4] pt-3">
                        <Link
                          href="/personal"
                          onClick={() => setIsPrefPopoverOpen(false)}
                          className="flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-[#FAF8F5] px-4 text-xs font-semibold text-[#1C1917] ring-1 ring-[#E7E5E4] transition-colors hover:bg-[#FFF7ED] hover:text-[#EA580C]"
                        >
                          <SlidersHorizontal className="h-3.5 w-3.5 text-[#EA580C]" aria-hidden="true" />
                          <span>Edit Profile &amp; Full Taste Settings</span>
                        </Link>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <Link
              href="/sign-in"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#E7E5E4] bg-white px-3.5 text-sm font-semibold text-[#1C1917] shadow-2xs transition-colors hover:bg-[#FAF8F5]"
            >
              <User className="h-4 w-4 text-[#EA580C]" aria-hidden="true" />
              <span>Sign In</span>
            </Link>
          )}
        </div>
      </header>

      {/* Main Responsive 2-Pane Shell (Desktop) / Single-Pane + Sheet (Mobile) */}
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden lg:grid lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_400px]">
        {/* Center/Left Pane: Genie Streaming Chat */}
        <section
          aria-label="Genie Culinary Chat"
          className="flex h-full min-h-0 flex-1 flex-col overflow-hidden lg:border-r lg:border-[#E7E5E4]"
        >
          <ChatPane
            messages={messages}
            suggestedPrompts={suggestedPrompts}
            isLoadingPrompts={isLoadingPrompts}
            isStreaming={isStreaming}
            user={user}
            cart={cart}
            pendingDishId={pendingDishId}
            onSendMessage={handleSendMessage}
            onStopStreaming={handleStopStreaming}
            onRetryMessage={handleRetryMessage}
            onAddDish={handleAddDish}
            onUpdateDishQty={handleUpdateCartQty}
            onOpenProfile={() => (user ? setIsPrefPopoverOpen(true) : setIsProfileOpen(true))}
          />
        </section>

        {/* Right Pane (Desktop): Independently Scrollable Cart & Order Timeline */}
        <aside
          aria-label="Cart and Live Order Tracker"
          className="hidden h-full min-h-0 flex-col overflow-hidden bg-[#FAF8F5] p-4 lg:flex"
        >
          <CartAndTrackerPanel
            cart={cart}
            activeOrder={activeOrder}
            userBudget={user?.budgetPerMeal}
            userDiet={user?.diet}
            userAllergens={user?.allergens}
            isUpdatingCart={isUpdatingCart}
            isPlacingOrder={isPlacingOrder}
            isCancellingOrder={isCancellingOrder}
            actionError={panelError}
            onUpdateCartQty={handleUpdateCartQty}
            onPlaceOrder={handlePlaceOrder}
            onCancelOrder={handleCancelOrder}
            onDismissError={() => setPanelError(null)}
          />
        </aside>
      </main>

      {/* Mobile Sticky Floating Cart / Order Pill (< 1024px) */}
      {(totalItems > 0 || activeOrder) && (
        <div className="border-t border-[#E7E5E4] bg-[#FAF8F5] px-4 py-2 lg:hidden">
          <button
            type="button"
            onClick={() => setIsMobileSheetOpen(true)}
            className="flex min-h-12 w-full cursor-pointer items-center justify-between rounded-2xl bg-[#1C1917] px-4 py-2.5 text-sm font-semibold text-white shadow-md transition-transform active:scale-[0.99]"
          >
            <span className="flex items-center gap-2">
              <ShoppingBag className="h-4 w-4 text-[#EA580C]" aria-hidden="true" />
              {totalItems > 0 ? (
                <span className="tabular-nums">
                  {totalItems} {totalItems === 1 ? "item" : "items"} · ₹
                  {cart?.total.toLocaleString("en-IN")}
                </span>
              ) : (
                <span className="tabular-nums">
                  Order {activeOrder?.status.replace(/_/g, " ")} · {activeOrder?.etaMinutes}m
                </span>
              )}
            </span>
            <span className="inline-flex items-center gap-1 text-[#EA580C]">
              <span>View</span>
              <ChevronUp className="h-4 w-4" aria-hidden="true" />
            </span>
          </button>
        </div>
      )}

      {/* Mobile Drag-to-Dismiss Bottom Sheet (< 1024px) */}
      <AnimatePresence>
        {isMobileSheetOpen && (
          <div
            className="fixed inset-0 z-40 flex items-end lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Cart and Order Tracker"
          >
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsMobileSheetOpen(false)}
              className="fixed inset-0 bg-[#1C1917]/40 backdrop-blur-xs"
            />
            <motion.div
              drag="y"
              dragConstraints={{ top: 0 }}
              dragElastic={0.2}
              onDragEnd={handleSheetDragEnd}
              initial={{ y: "100%" }}
              animate={{ y: 0 }}
              exit={{ y: "100%" }}
              transition={{ type: "spring", stiffness: 360, damping: 32 }}
              className="relative z-10 flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-3xl border-t border-[#E7E5E4] bg-[#FAF8F5] px-4 pt-3 shadow-2xl"
            >
              <div className="mx-auto mb-2.5 h-1.5 w-12 shrink-0 rounded-full bg-[#D6D3CD]" />
              <div className="mb-3 flex shrink-0 items-center justify-between">
                <span className="text-base font-bold text-[#1C1917]">Cart &amp; Order Status</span>
                <button
                  type="button"
                  onClick={() => setIsMobileSheetOpen(false)}
                  aria-label="Close cart sheet"
                  className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border border-[#E7E5E4] bg-white text-[#1C1917]"
                >
                  <X className="h-5 w-5" aria-hidden="true" />
                </button>
              </div>
              <div className="min-h-0 flex-1 pb-2">
                <CartAndTrackerPanel
                  cart={cart}
                  activeOrder={activeOrder}
                  userBudget={user?.budgetPerMeal}
                  userDiet={user?.diet}
                  userAllergens={user?.allergens}
                  isUpdatingCart={isUpdatingCart}
                  isPlacingOrder={isPlacingOrder}
                  isCancellingOrder={isCancellingOrder}
                  actionError={panelError}
                  onUpdateCartQty={handleUpdateCartQty}
                  onPlaceOrder={handlePlaceOrder}
                  onCancelOrder={handleCancelOrder}
                  onDismissError={() => setPanelError(null)}
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Collapsible Order History Slide-Over Drawer */}
      <OrderHistoryDrawer
        isOpen={isHistoryOpen}
        orders={orderHistory}
        isLoading={isLoadingHistory}
        onClose={() => toggleHistoryDrawer(false)}
        onRefresh={loadHistory}
        onSelectOrder={(item) => {
          setActiveOrder({
            id: item.orderId,
            orderId: item.orderId,
            title: item.title,
            restaurantName: item.restaurantName,
            items: item.items,
            total: item.total,
            status: item.status,
            etaMinutes: item.etaMinutes ?? 0,
            placedAt: item.createdAt,
            cancellable: item.cancellable ?? false,
            cancellationReason: item.cancellationReason ?? null,
            timeline: item.timeline ?? [],
          });
          toggleHistoryDrawer(false);
          if (typeof window !== "undefined" && window.innerWidth < 1024) {
            setIsMobileSheetOpen(true);
          }
        }}
        onReorderOrder={async (orderId) => {
          setPanelError(null);
          setIsUpdatingCart(true);
          try {
            const rehydratedCart = await api.reorderOrder(orderId);
            setCart(rehydratedCart);
            toggleHistoryDrawer(false);
            if (typeof window !== "undefined" && window.innerWidth < 1024) {
              setIsMobileSheetOpen(true);
            }
          } catch (err) {
            setPanelError(normalizeApiError(err).message);
          } finally {
            setIsUpdatingCart(false);
          }
        }}
      />

      {/* Profile / Auth Modal */}
      <ProfileModal
        isOpen={isProfileOpen}
        user={user}
        onClose={() => setIsProfileOpen(false)}
        onSessionChange={handleSessionChange}
        onProfileUpdated={handleProfileUpdated}
      />
    </div>
  );
}
