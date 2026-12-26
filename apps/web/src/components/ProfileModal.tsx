"use client";

import React, { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertCircle,
  Check,
  Loader2,
  LogOut,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { api, normalizeApiError } from "@/lib/api";
import type {
  AuthSession,
  DietPreference,
  ProfileCatalogOptions,
  UserProfile,
} from "@/lib/types";

interface ProfileModalProps {
  isOpen: boolean;
  user: UserProfile | null;
  onClose: () => void;
  onSessionChange: (session: AuthSession | null) => void;
  onProfileUpdated: (profile: UserProfile) => void;
}

type ModalTab = "preferences" | "login" | "signup";

export function ProfileModal({
  isOpen,
  user,
  onClose,
  onSessionChange,
  onProfileUpdated,
}: ProfileModalProps) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <ProfileModalContent
          key={user?.id ?? "guest"}
          user={user}
          onClose={onClose}
          onSessionChange={onSessionChange}
          onProfileUpdated={onProfileUpdated}
        />
      )}
    </AnimatePresence>
  );
}

function ProfileModalContent({
  user,
  onClose,
  onSessionChange,
  onProfileUpdated,
}: Omit<ProfileModalProps, "isOpen">) {
  const catalog: ProfileCatalogOptions = api.getProfileCatalogOptions();

  const [tab, setTab] = useState<ModalTab>(user ? "preferences" : "login");
  const [name, setName] = useState(user?.name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState(user?.city ?? catalog.cities[0] ?? "Bengaluru");
  const [diet, setDiet] = useState<DietPreference>(user?.diet ?? "veg");
  const [allergens, setAllergens] = useState<string[]>(user?.allergens ?? []);
  const [budgetPerMeal, setBudgetPerMeal] = useState<number>(user?.budgetPerMeal ?? 500);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const toggleAllergen = (item: string) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const handleSavePreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const updated = await api.updateProfile({
        name: name.trim() || user?.name,
        city,
        diet,
        allergens,
        budgetPerMeal: Math.max(100, Number(budgetPerMeal) || 500),
      });
      onProfileUpdated(updated);
      onClose();
    } catch (err) {
      setErrorMsg(normalizeApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const session = await api.login({ email, password });
      onSessionChange(session);
      onClose();
    } catch (err) {
      setErrorMsg(normalizeApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      const session = await api.signup({
        name: name.trim() || "Guest",
        email,
        password,
        city,
        diet,
        allergens,
        budgetPerMeal: Math.max(100, Number(budgetPerMeal) || 500),
      });
      onSessionChange(session);
      onClose();
    } catch (err) {
      setErrorMsg(normalizeApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = async () => {
    setIsSubmitting(true);
    try {
      await api.logout();
      onSessionChange(null);
      setTab("login");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-modal-title"
        >
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-[#1C1917]/40 backdrop-blur-xs"
          />

          {/* Modal Card */}
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 24, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 360, damping: 30 }}
            className="relative z-10 max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-[#E7E5E4] bg-[#FAF8F5] p-5 shadow-xl sm:max-w-lg sm:rounded-3xl sm:p-6"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFF7ED] text-[#EA580C]">
                  <ShieldCheck className="h-5 w-5" aria-hidden="true" />
                </div>
                <div>
                  <h2
                    id="profile-modal-title"
                    className="text-lg font-bold tracking-tight text-[#1C1917]"
                  >
                    {tab === "preferences"
                      ? "Dining & Safety Profile"
                      : tab === "login"
                        ? "Sign in to Twiggy Genie"
                        : "Create your Genie profile"}
                  </h2>
                  <p className="text-sm text-[#57534E]">
                    Used by our guardrails to filter every dish
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full border border-[#E7E5E4] bg-white text-[#1C1917] transition-colors hover:bg-[#FAF8F5]"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            {/* Tabs */}
            <div className="mt-4 flex gap-2 rounded-2xl border border-[#E7E5E4] bg-white p-1">
              {user && (
                <button
                  type="button"
                  onClick={() => setTab("preferences")}
                  className={`min-h-12 flex-1 cursor-pointer rounded-xl px-3 text-sm font-semibold transition-colors ${
                    tab === "preferences"
                      ? "bg-[#1C1917] text-white"
                      : "text-[#57534E] hover:text-[#1C1917]"
                  }`}
                >
                  Preferences
                </button>
              )}
              <button
                type="button"
                onClick={() => setTab("login")}
                className={`min-h-12 flex-1 cursor-pointer rounded-xl px-3 text-sm font-semibold transition-colors ${
                  tab === "login"
                    ? "bg-[#1C1917] text-white"
                    : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setTab("signup")}
                className={`min-h-12 flex-1 cursor-pointer rounded-xl px-3 text-sm font-semibold transition-colors ${
                  tab === "signup"
                    ? "bg-[#1C1917] text-white"
                    : "text-[#57534E] hover:text-[#1C1917]"
                }`}
              >
                Sign Up
              </button>
            </div>

            {errorMsg && (
              <div
                role="alert"
                className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#DC2626]/25 bg-[#FEF2F2] p-3 text-sm text-[#1C1917]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
                <span>{errorMsg}</span>
              </div>
            )}

            {tab === "login" && (
              <form onSubmit={handleLogin} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="login-email" className="block text-sm font-semibold text-[#1C1917]">
                    Email address
                  </label>
                  <input
                    id="login-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="mt-1.5 min-h-12 w-full rounded-xl border border-[#E7E5E4] bg-white px-3.5 text-base text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                  />
                </div>
                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-sm font-semibold text-[#1C1917]"
                  >
                    Password
                  </label>
                  <input
                    id="login-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="mt-1.5 min-h-12 w-full rounded-xl border border-[#E7E5E4] bg-white px-3.5 text-base text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#EA580C] px-5 text-base font-semibold text-white transition-colors hover:bg-[#C2410C] disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                  <span>Sign In</span>
                </button>
              </form>
            )}

            {(tab === "preferences" || tab === "signup") && (
              <form
                onSubmit={tab === "preferences" ? handleSavePreferences : handleSignup}
                className="mt-5 space-y-5"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label
                      htmlFor="profile-name"
                      className="block text-sm font-semibold text-[#1C1917]"
                    >
                      Your Name
                    </label>
                    <input
                      id="profile-name"
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="mt-1.5 min-h-12 w-full rounded-xl border border-[#E7E5E4] bg-white px-3.5 text-base text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="profile-city"
                      className="block text-sm font-semibold text-[#1C1917]"
                    >
                      City
                    </label>
                    <select
                      id="profile-city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="mt-1.5 min-h-12 w-full rounded-xl border border-[#E7E5E4] bg-white px-3.5 text-base text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                    >
                      {catalog.cities.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {tab === "signup" && (
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="signup-email"
                        className="block text-sm font-semibold text-[#1C1917]"
                      >
                        Email address
                      </label>
                      <input
                        id="signup-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="mt-1.5 min-h-12 w-full rounded-xl border border-[#E7E5E4] bg-white px-3.5 text-base text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="signup-password"
                        className="block text-sm font-semibold text-[#1C1917]"
                      >
                        Password
                      </label>
                      <input
                        id="signup-password"
                        type="password"
                        required
                        minLength={4}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="mt-1.5 min-h-12 w-full rounded-xl border border-[#E7E5E4] bg-white px-3.5 text-base text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {/* Diet Preference */}
                <div>
                  <span className="block text-sm font-semibold text-[#1C1917]">
                    Dietary Preference
                  </span>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {catalog.diets.map((option) => {
                      const active = diet === option.value;
                      return (
                        <button
                          key={option.value}
                          type="button"
                          onClick={() => setDiet(option.value)}
                          aria-pressed={active}
                          className={`flex min-h-12 cursor-pointer flex-col items-start justify-center rounded-xl border px-3 py-2 text-left transition-all ${
                            active
                              ? "border-[#15803D] bg-[#F0FDF4] text-[#15803D] ring-1 ring-[#15803D]"
                              : "border-[#E7E5E4] bg-white text-[#1C1917] hover:border-[#57534E]/40"
                          }`}
                        >
                          <span className="text-sm font-semibold">{option.label}</span>
                          <span className="text-xs opacity-80">{option.description}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Allergens Multi-select */}
                <div>
                  <span className="block text-sm font-semibold text-[#1C1917]">
                    Allergens to Block Automatically
                  </span>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {catalog.allergens.map((item) => {
                      const selected = allergens.includes(item);
                      return (
                        <button
                          key={item}
                          type="button"
                          onClick={() => toggleAllergen(item)}
                          aria-pressed={selected}
                          className={`inline-flex min-h-12 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium capitalize transition-colors ${
                            selected
                              ? "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C]"
                              : "border-[#E7E5E4] bg-white text-[#1C1917] hover:bg-[#FAF8F5]"
                          }`}
                        >
                          {selected && <Check className="h-4 w-4" aria-hidden="true" />}
                          <span>{item.replace("_", " ")}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Budget per Meal */}
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="profile-budget"
                      className="text-sm font-semibold text-[#1C1917]"
                    >
                      Typical Budget per Meal
                    </label>
                    <span className="font-mono text-base font-bold text-[#EA580C] tabular-nums">
                      ₹{budgetPerMeal.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <input
                    id="profile-budget"
                    type="range"
                    min={150}
                    max={2500}
                    step={50}
                    value={budgetPerMeal}
                    onChange={(e) => setBudgetPerMeal(Number(e.target.value))}
                    className="mt-2 h-2 w-full cursor-pointer accent-[#EA580C]"
                  />
                </div>

                <div className="flex flex-col gap-2.5 pt-1 sm:flex-row">
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="flex min-h-12 flex-1 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#EA580C] px-5 text-base font-semibold text-white transition-colors hover:bg-[#C2410C] disabled:opacity-60"
                  >
                    {isSubmitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <UserCheck className="h-4 w-4" aria-hidden="true" />
                    )}
                    <span>{tab === "preferences" ? "Save Preferences" : "Create Account"}</span>
                  </button>

                  {user && tab === "preferences" && (
                    <button
                      type="button"
                      disabled={isSubmitting}
                      onClick={handleLogout}
                      className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border border-[#E7E5E4] bg-white px-4 text-sm font-semibold text-[#57534E] transition-colors hover:bg-[#FAF8F5] hover:text-[#1C1917]"
                    >
                      <LogOut className="h-4 w-4" aria-hidden="true" />
                      <span>Sign Out</span>
                    </button>
                  )}
                </div>
              </form>
            )}
          </motion.div>
        </div>
  );
}
