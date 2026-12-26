"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  KeyRound,
  Lock,
  LogOut,
  MapPin,
  Mic,
  Phone,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import { api, normalizeApiError } from "@/lib/api";
import type {
  DietPreference,
  McpApiKeyItem,
  PreferredLanguage,
  ProfileCatalogOptions,
  SpicePreference,
  UserProfile,
} from "@/lib/types";
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  Button,
  Checkbox,
  FancyButton,
  Field,
  FieldError,
  FieldLabel,
  Input,
} from "@/components/ui/sign-in-3-utils";

interface FormSnapshot {
  name: string;
  email: string;
  phone: string;
  city: string;
  preferredLanguage: PreferredLanguage;
  diet: DietPreference;
  primaryDietLabel: string;
  dietaryFlags: string[];
  allergens: string[];
  budgetPerMeal: number;
  defaultSpiceLevel: SpicePreference;
  tasteProfile: string[];
  requireCheckoutConfirmation: boolean;
  allowVoiceInput: boolean;
}

const DEFAULT_SNAPSHOT: FormSnapshot = {
  name: "Aarav Menon",
  email: "aarav@twiggygenie.in",
  phone: "",
  city: "Bengaluru",
  preferredLanguage: "Tanglish",
  diet: "veg",
  primaryDietLabel: "Pure Veg",
  dietaryFlags: [],
  allergens: ["peanut"],
  budgetPerMeal: 500,
  defaultSpiceLevel: "Medium",
  tasteProfile: [],
  requireCheckoutConfirmation: true,
  allowVoiceInput: true,
};

export default function ProfilePage() {
  const router = useRouter();
  const catalog: ProfileCatalogOptions = api.getProfileCatalogOptions();

  const [isLoaded, setIsLoaded] = React.useState(false);
  const [savedSnapshot, setSavedSnapshot] = React.useState<FormSnapshot>(DEFAULT_SNAPSHOT);

  const [name, setName] = React.useState(DEFAULT_SNAPSHOT.name);
  const [email, setEmail] = React.useState(DEFAULT_SNAPSHOT.email);
  const [phone, setPhone] = React.useState(DEFAULT_SNAPSHOT.phone);
  const [phoneError, setPhoneError] = React.useState<string | null>(null);
  const [city, setCity] = React.useState(DEFAULT_SNAPSHOT.city);
  const [preferredLanguage, setPreferredLanguage] = React.useState<PreferredLanguage>(
    DEFAULT_SNAPSHOT.preferredLanguage
  );
  const [diet, setDiet] = React.useState<DietPreference>(DEFAULT_SNAPSHOT.diet);
  const [primaryDietLabel, setPrimaryDietLabel] = React.useState(
    DEFAULT_SNAPSHOT.primaryDietLabel
  );
  const [dietaryFlags, setDietaryFlags] = React.useState<string[]>(DEFAULT_SNAPSHOT.dietaryFlags);
  const [allergens, setAllergens] = React.useState<string[]>(DEFAULT_SNAPSHOT.allergens);
  const [allergenQuery, setAllergenQuery] = React.useState("");
  const [budgetPerMeal, setBudgetPerMeal] = React.useState<number>(DEFAULT_SNAPSHOT.budgetPerMeal);
  const [defaultSpiceLevel, setDefaultSpiceLevel] = React.useState<SpicePreference>(
    DEFAULT_SNAPSHOT.defaultSpiceLevel
  );
  const [tasteProfile, setTasteProfile] = React.useState<string[]>(DEFAULT_SNAPSHOT.tasteProfile);
  const [requireCheckoutConfirmation, setRequireCheckoutConfirmation] = React.useState(
    DEFAULT_SNAPSHOT.requireCheckoutConfirmation
  );
  const [allowVoiceInput, setAllowVoiceInput] = React.useState(DEFAULT_SNAPSHOT.allowVoiceInput);

  const [isSaving, setIsSaving] = React.useState(false);
  const [toastMessage, setToastMessage] = React.useState<string | null>(null);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  // Connect with MCP API Keys state
  const [mcpKeys, setMcpKeys] = React.useState<McpApiKeyItem[]>([]);
  const [newKeyLabel, setNewKeyLabel] = React.useState("Gemini App");
  const [newlyCreatedToken, setNewlyCreatedToken] = React.useState<string | null>(null);
  const [isCreatingKey, setIsCreatingKey] = React.useState(false);
  const [copiedField, setCopiedField] = React.useState<string | null>(null);
  const mcpEndpointUrl = api.getMcpEndpointUrl();

  const applySnapshot = (snap: FormSnapshot) => {
    setName(snap.name);
    setEmail(snap.email);
    setPhone(snap.phone);
    setPhoneError(null);
    setCity(snap.city);
    setPreferredLanguage(snap.preferredLanguage);
    setDiet(snap.diet);
    setPrimaryDietLabel(snap.primaryDietLabel);
    setDietaryFlags(snap.dietaryFlags);
    setAllergens(snap.allergens);
    setBudgetPerMeal(snap.budgetPerMeal);
    setDefaultSpiceLevel(snap.defaultSpiceLevel);
    setTasteProfile(snap.tasteProfile);
    setRequireCheckoutConfirmation(snap.requireCheckoutConfirmation);
    setAllowVoiceInput(snap.allowVoiceInput);
  };

  React.useEffect(() => {
    let active = true;
    async function loadSession() {
      try {
        const session = await api.getInitialSession();
        if (!active) return;
        const user: UserProfile | null = session?.user ?? null;
        if (user) {
          const matchingDiet =
            catalog.primaryDietOptions.find((o) => o.label === user.primaryDietLabel) ??
            catalog.primaryDietOptions.find((o) => o.dietType === user.diet);
          const nextSnap: FormSnapshot = {
            name: user.name,
            email: user.email,
            phone: user.phone ?? "",
            city: user.city,
            preferredLanguage: user.preferredLanguage ?? "Tanglish",
            diet: user.diet,
            primaryDietLabel: user.primaryDietLabel ?? matchingDiet?.label ?? "Pure Veg",
            dietaryFlags: user.dietaryFlags ?? [],
            allergens: user.allergens ?? [],
            budgetPerMeal: user.budgetPerMeal,
            defaultSpiceLevel: user.defaultSpiceLevel ?? "Medium",
            tasteProfile: user.tasteProfile ?? [],
            requireCheckoutConfirmation: user.requireCheckoutConfirmation ?? true,
            allowVoiceInput: user.allowVoiceInput ?? true,
          };
          setSavedSnapshot(nextSnap);
          setName(nextSnap.name);
          setEmail(nextSnap.email);
          setPhone(nextSnap.phone);
          setCity(nextSnap.city);
          setPreferredLanguage(nextSnap.preferredLanguage);
          setDiet(nextSnap.diet);
          setPrimaryDietLabel(nextSnap.primaryDietLabel);
          setDietaryFlags(nextSnap.dietaryFlags);
          setAllergens(nextSnap.allergens);
          setBudgetPerMeal(nextSnap.budgetPerMeal);
          setDefaultSpiceLevel(nextSnap.defaultSpiceLevel);
          setTasteProfile(nextSnap.tasteProfile);
          setRequireCheckoutConfirmation(nextSnap.requireCheckoutConfirmation);
          setAllowVoiceInput(nextSnap.allowVoiceInput);
        }
        if (active) {
          api
            .listMcpKeys()
            .then((keys) => {
              if (active) setMcpKeys(keys);
            })
            .catch(() => {});
        }
      } finally {
        if (active) setIsLoaded(true);
      }
    }
    loadSession();
    return () => {
      active = false;
    };
  }, [catalog.primaryDietOptions]);

  const toggleAllergen = (item: string) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const toggleFlag = (flag: string) => {
    setDietaryFlags((prev) =>
      prev.includes(flag) ? prev.filter((f) => f !== flag) : [...prev, flag]
    );
  };

  const toggleTaste = (taste: string) => {
    setTasteProfile((prev) =>
      prev.includes(taste) ? prev.filter((t) => t !== taste) : [...prev, taste]
    );
  };

  const validatePhone = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) {
      setPhoneError(null);
      return true;
    }
    const compact = trimmed.replace(/[\s-]/g, "");
    const valid = /^(\+91)?[6-9]\d{9}$/.test(compact);
    setPhoneError(
      valid ? null : "Enter a valid 10-digit Indian mobile number (e.g., +91 98765 43210)."
    );
    return valid;
  };

  const handleCancel = () => {
    applySnapshot(savedSnapshot);
    setErrorMessage(null);
    setToastMessage(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setToastMessage(null);

    if (!validatePhone(phone)) return;

    setIsSaving(true);
    try {
      const updated = await api.updateProfile({
        name: name.trim() || "Aarav Menon",
        email: email.trim(),
        phone: phone.trim() || null,
        city,
        diet,
        primaryDietLabel,
        dietaryFlags,
        allergens,
        budgetPerMeal: Math.max(100, Number(budgetPerMeal) || 500),
        preferredLanguage,
        defaultSpiceLevel,
        tasteProfile,
        requireCheckoutConfirmation,
        allowVoiceInput,
        hasCompletedOnboarding: true,
      });

      const nextSnap: FormSnapshot = {
        name: updated.name,
        email: updated.email,
        phone: updated.phone ?? "",
        city: updated.city,
        preferredLanguage,
        diet: updated.diet,
        primaryDietLabel: updated.primaryDietLabel ?? primaryDietLabel,
        dietaryFlags: updated.dietaryFlags ?? dietaryFlags,
        allergens: updated.allergens,
        budgetPerMeal: updated.budgetPerMeal,
        defaultSpiceLevel: updated.defaultSpiceLevel ?? defaultSpiceLevel,
        tasteProfile: updated.tasteProfile ?? tasteProfile,
        requireCheckoutConfirmation,
        allowVoiceInput,
      };
      setSavedSnapshot(nextSnap);
      setToastMessage("Preferences saved and synced to Twiggy Genie.");
      setTimeout(() => setToastMessage(null), 4000);
    } catch (err) {
      setErrorMessage(normalizeApiError(err).message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSignOut = async () => {
    await api.logout();
    router.push("/sign-in");
  };

  const copyToClipboard = async (text: string, fieldKey: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(fieldKey);
      setTimeout(() => setCopiedField(null), 1800);
    } catch {
      // Ignore clipboard errors
    }
  };

  const handleGenerateMcpKey = async () => {
    setIsCreatingKey(true);
    setErrorMessage(null);
    try {
      const created = await api.createMcpKey(newKeyLabel.trim() || "My Assistant");
      setNewlyCreatedToken(created.token);
      setMcpKeys((prev) => [
        {
          id: created.id,
          label: created.label,
          keyPrefix: created.keyPrefix,
          createdAt: created.createdAt,
          lastUsedAt: null,
          revokedAt: null,
        },
        ...prev,
      ]);
    } catch (err) {
      setErrorMessage(normalizeApiError(err).message);
    } finally {
      setIsCreatingKey(false);
    }
  };

  const handleRevokeMcpKey = async (id: string) => {
    try {
      await api.revokeMcpKey(id);
      setMcpKeys((prev) =>
        prev.map((k) => (k.id === id ? { ...k, revokedAt: new Date().toISOString() } : k))
      );
    } catch (err) {
      setErrorMessage(normalizeApiError(err).message);
    }
  };

  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");

  const filteredAllergens = catalog.allergenOptions.filter((opt) => {
    const q = allergenQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      opt.label.toLowerCase().includes(q) ||
      (opt.detail?.toLowerCase().includes(q) ?? false)
    );
  });

  return (
    <div className="flex min-h-dvh w-full flex-col bg-background lg:h-dvh lg:overflow-hidden">
      {/* Top-Edge View Switcher */}
      <header className="flex shrink-0 items-center justify-between border-b border-border bg-card/80 px-4 py-2 backdrop-blur-md sm:px-6">
        <div className="flex items-center gap-2">
          <Link
            href="/"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-full px-3 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Concierge view</span>
          </Link>
          <span className="inline-flex min-h-9 items-center rounded-full bg-[#1C1917] px-3 text-xs font-semibold text-white">
            Personal view
          </span>
        </div>
        <span className="rounded-full border border-border bg-background px-3 py-1 text-xs font-semibold text-muted-foreground">
          Personal · v1
        </span>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-12">
        {/* Left Column — Fixed Linear Personal Summary Card */}
        <aside className="relative flex flex-col justify-between overflow-hidden rounded-4xl bg-muted/60 p-6 lg:col-span-4 lg:h-full">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-linear-to-t from-primary/20 via-primary/5 to-transparent"
          />

          <div className="relative z-10 space-y-5">
            <div className="flex items-center gap-4">
              <Avatar className="h-16 w-16 ring-4 ring-primary/15">
                <AvatarImage src="/logo.png" alt={name} />
                <AvatarFallback>{initials || "TG"}</AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <h1 className="truncate text-2xl font-bold tracking-tight text-foreground">
                  {isLoaded ? name : "Loading…"}
                </h1>
                <p className="mt-0.5 flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
                  <span>{city}</span>
                  <span>·</span>
                  <span>{preferredLanguage}</span>
                </p>
              </div>
            </div>

            {/* Active Preferences */}
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Active Preferences
              </p>
              <div className="flex flex-wrap gap-1.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-[#F0FDF4] px-3 py-1 text-xs font-semibold text-[#15803D] ring-1 ring-[#15803D]/25">
                  <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  {primaryDietLabel}
                </span>
                <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF7ED] px-3 py-1 text-xs font-semibold text-[#EA580C] ring-1 ring-[#EA580C]/25">
                  <Flame className="h-3.5 w-3.5" aria-hidden="true" />
                  {defaultSpiceLevel}
                </span>
                {allergens.length > 0 ? (
                  allergens.slice(0, 4).map((allergen) => (
                    <span
                      key={allergen}
                      className="inline-flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold capitalize text-[#B91C1C] ring-1 ring-rose-200"
                    >
                      <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                      No {allergen.replace("_", " ")}
                    </span>
                  ))
                ) : (
                  <span className="inline-flex items-center rounded-full bg-card px-3 py-1 text-xs font-medium text-muted-foreground ring-1 ring-border">
                    No known allergies
                  </span>
                )}
                {allergens.length > 4 && (
                  <span className="inline-flex items-center rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-[#B91C1C] ring-1 ring-rose-200">
                    +{allergens.length - 4} more
                  </span>
                )}
                <span className="inline-flex items-center rounded-full bg-card px-3 py-1 font-mono text-xs font-semibold text-foreground ring-1 ring-border tabular-nums">
                  Max ₹{budgetPerMeal.toLocaleString("en-IN")}
                </span>
              </div>
            </div>
          </div>

          {/* Agent Privileges Mini-Card */}
          <div className="relative z-10 mt-6 rounded-3xl border border-border/70 bg-card/90 p-4 shadow-xs backdrop-blur-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <Lock className="h-4 w-4" aria-hidden="true" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-foreground">Agent Privileges</p>
                  <p className="text-[11px] text-muted-foreground">Active concierge session</p>
                </div>
              </div>
              <span className="h-2.5 w-2.5 rounded-full bg-[#15803D]" title="Active" />
            </div>

            <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
              Can search kitchens, check allergies, and manage your cart with your confirmation.
            </p>

            <div className="mt-3 border-t border-border pt-2.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={handleSignOut}
                className="w-full justify-center text-muted-foreground hover:text-[#DC2626]"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign out</span>
              </Button>
            </div>
          </div>
        </aside>

        {/* Right Column — Scrollable Taste & Preferences Form */}
        <main className="editorial-scroll rounded-4xl bg-card p-6 ring-1 ring-border/60 sm:p-8 lg:col-span-8 lg:h-full lg:overflow-y-auto">
          <div className="mx-auto max-w-3xl">
            <div className="flex flex-col gap-2 border-b border-border pb-5 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-foreground">
                  Profile &amp; Taste Preferences
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Configure how Twiggy Genie filters menus, spice, allergies, and checkout.
                </p>
              </div>
              <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                Synced with AI
              </span>
            </div>

            {toastMessage && (
              <div
                role="status"
                className="mt-5 flex items-center gap-2.5 rounded-2xl border border-[#15803D]/25 bg-[#F0FDF4] p-3.5 text-sm font-medium text-[#15803D]"
              >
                <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{toastMessage}</span>
              </div>
            )}

            {errorMessage && (
              <div
                role="alert"
                className="mt-5 flex items-center gap-2.5 rounded-2xl border border-[#DC2626]/25 bg-[#FEF2F2] p-3.5 text-sm font-medium text-[#B91C1C]"
              >
                <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{errorMessage}</span>
              </div>
            )}

            <form onSubmit={handleSave} className="mt-7 space-y-8">
              {/* Section 1: Personal Details */}
              <section aria-labelledby="section-personal">
                <h3 id="section-personal" className="text-base font-bold text-foreground">
                  1. Personal Details
                </h3>
                <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="pref-name">Full Name</FieldLabel>
                    <Input
                      id="pref-name"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      required
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="pref-email">Email Address</FieldLabel>
                    <Input
                      id="pref-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                    />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="pref-phone">Phone Number (Optional)</FieldLabel>
                    <div className="relative">
                      <Phone
                        className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <Input
                        id="pref-phone"
                        type="tel"
                        placeholder="+91 98765 43210"
                        value={phone}
                        onChange={(e) => {
                          setPhone(e.target.value);
                          if (phoneError) validatePhone(e.target.value);
                        }}
                        className="pl-10 tabular-nums"
                      />
                    </div>
                    <FieldError>{phoneError}</FieldError>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="pref-city">Default City</FieldLabel>
                    <select
                      id="pref-city"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      className="min-h-11 w-full rounded-xl border border-input bg-card px-3.5 text-base text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/15"
                    >
                      {catalog.cities.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="pref-language">Preferred Language</FieldLabel>
                    <select
                      id="pref-language"
                      value={preferredLanguage}
                      onChange={(e) => setPreferredLanguage(e.target.value as PreferredLanguage)}
                      className="min-h-11 w-full rounded-xl border border-input bg-card px-3.5 text-base text-foreground focus-visible:border-primary focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-primary/15"
                    >
                      {catalog.languages.map((lang) => (
                        <option key={lang} value={lang}>
                          {lang}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              </section>

              {/* Section 2: Dietary & Lifestyle Preferences */}
              <section
                aria-labelledby="section-diet"
                className="border-t border-border pt-7"
              >
                <h3 id="section-diet" className="text-base font-bold text-foreground">
                  2. Dietary &amp; Lifestyle Preferences
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Choose your primary diet and optional nutritional lifestyle preferences.
                </p>

                <div className="mt-4 space-y-5">
                  <div>
                    <span className="text-sm font-semibold text-foreground">Primary Diet</span>
                    <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                      {catalog.primaryDietOptions.map((option) => {
                        const active = primaryDietLabel === option.label;
                        return (
                          <button
                            key={option.label}
                            type="button"
                            onClick={() => {
                              setPrimaryDietLabel(option.label);
                              setDiet(option.dietType);
                            }}
                            aria-pressed={active}
                            className={`flex min-h-11 cursor-pointer flex-col items-start justify-center rounded-2xl border px-3.5 py-2.5 text-left transition-all ${
                              active
                                ? "border-[#15803D] bg-[#F0FDF4] text-[#15803D] ring-2 ring-[#15803D]/20"
                                : "border-border bg-card text-foreground hover:bg-muted/50"
                            }`}
                          >
                            <span className="text-sm font-semibold">{option.label}</span>
                            <span className="text-xs opacity-80">{option.description}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="text-sm font-semibold text-foreground">
                      Optional Lifestyle Flags
                    </span>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {catalog.dietaryFlagOptions.map((flag) => {
                        const active = dietaryFlags.includes(flag);
                        return (
                          <button
                            key={flag}
                            type="button"
                            onClick={() => toggleFlag(flag)}
                            aria-pressed={active}
                            className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                              active
                                ? "border-[#15803D] bg-[#F0FDF4] text-[#15803D]"
                                : "border-border bg-card text-foreground hover:bg-muted/60"
                            }`}
                          >
                            {active && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                            <span>{flag}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>

              {/* Section 3: Allergens */}
              <section
                aria-labelledby="section-allergies"
                className="border-t border-border pt-7"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <h3 id="section-allergies" className="text-base font-bold text-foreground">
                      3. Allergies to Block
                    </h3>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      Dishes containing selected allergens are blocked automatically.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAllergens([])}
                    aria-pressed={allergens.length === 0}
                    className={`inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition-colors ${
                      allergens.length === 0
                        ? "border-[#15803D] bg-[#F0FDF4] text-[#15803D]"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>No known allergies</span>
                  </button>
                </div>

                {/* Search Allergens */}
                <div className="relative mt-3.5">
                  <Search
                    className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <Input
                    type="search"
                    value={allergenQuery}
                    onChange={(e) => setAllergenQuery(e.target.value)}
                    placeholder="Filter allergens (e.g., peanut, dairy, sulfites)…"
                    aria-label="Filter allergens"
                    className="pl-10"
                  />
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredAllergens.map((opt) => {
                    const blocked = allergens.includes(opt.value);
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => toggleAllergen(opt.value)}
                        aria-pressed={blocked}
                        className={`flex min-h-11 cursor-pointer items-start gap-2.5 rounded-2xl border px-3.5 py-2.5 text-left transition-all ${
                          blocked
                            ? "border-[#DC2626] bg-rose-50 text-[#B91C1C] ring-1 ring-[#DC2626]/25"
                            : "border-border bg-card text-foreground hover:bg-muted/60"
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                            blocked
                              ? "border-[#DC2626] bg-[#DC2626] text-white"
                              : "border-border bg-card text-transparent"
                          }`}
                        >
                          <Check className="h-3 w-3 stroke-[2.5]" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold">{opt.label}</span>
                          {opt.detail && (
                            <span className="block text-[11px] opacity-80">{opt.detail}</span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Section 4: Taste & Spice Profile */}
              <section
                aria-labelledby="section-taste"
                className="border-t border-border pt-7"
              >
                <h3 id="section-taste" className="text-base font-bold text-foreground">
                  4. Spice Level &amp; Taste Profile
                </h3>
                <p className="mt-1 text-sm text-muted-foreground">
                  Helps Twiggy Genie tailor dish recommendations to your palate.
                </p>

                <div className="mt-4 space-y-5">
                  <div>
                    <span className="block text-sm font-semibold text-foreground">
                      Preferred Spice Level
                    </span>
                    <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                      {catalog.spiceLevels.map((lvl) => {
                        const active = defaultSpiceLevel === lvl;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setDefaultSpiceLevel(lvl)}
                            aria-pressed={active}
                            className={`min-h-11 cursor-pointer rounded-xl border px-3 text-sm font-semibold transition-colors ${
                              active
                                ? "border-primary bg-primary/10 text-primary ring-1 ring-primary/30"
                                : "border-border bg-card text-foreground hover:bg-muted/60"
                            }`}
                          >
                            {lvl}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <span className="block text-sm font-semibold text-foreground">
                      Taste &amp; Flavor Preferences
                    </span>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {catalog.tasteProfiles.map((taste) => {
                        const selected = tasteProfile.includes(taste);
                        return (
                          <button
                            key={taste}
                            type="button"
                            onClick={() => toggleTaste(taste)}
                            aria-pressed={selected}
                            className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                              selected
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border bg-card text-foreground hover:bg-muted/60"
                            }`}
                          >
                            {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                            <span>{taste}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </section>

              {/* Section 5: Budget & Agent Permissions */}
              <section
                aria-labelledby="section-permissions"
                className="border-t border-border pt-7"
              >
                <h3 id="section-permissions" className="text-base font-bold text-foreground">
                  5. Budget &amp; Concierge Settings
                </h3>

                <div className="mt-4">
                  <div className="flex items-center justify-between">
                    <FieldLabel htmlFor="pref-budget">Max Dish Budget</FieldLabel>
                    <span className="font-mono text-base font-bold text-primary tabular-nums">
                      ₹{budgetPerMeal.toLocaleString("en-IN")}
                    </span>
                  </div>
                  <input
                    id="pref-budget"
                    type="range"
                    min={150}
                    max={2500}
                    step={50}
                    value={budgetPerMeal}
                    onChange={(e) => setBudgetPerMeal(Number(e.target.value))}
                    className="mt-3 h-2 w-full cursor-pointer accent-primary"
                  />
                </div>

                <div className="mt-5 space-y-3">
                  <label
                    htmlFor="perm-checkout"
                    className="flex min-h-12 cursor-pointer items-center justify-between rounded-2xl border border-border bg-background/60 px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-semibold text-foreground">
                        Require confirmation before checkout
                      </p>
                      <p className="text-xs text-muted-foreground">
                        The concierge will never place an order without your explicit tap.
                      </p>
                    </div>
                    <Checkbox
                      id="perm-checkout"
                      checked={requireCheckoutConfirmation}
                      onCheckedChange={setRequireCheckoutConfirmation}
                      aria-label="Require confirmation before checkout"
                    />
                  </label>

                  <label
                    htmlFor="perm-voice"
                    className="flex min-h-12 cursor-pointer items-center justify-between rounded-2xl border border-border bg-background/60 px-4 py-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <Mic className="h-4 w-4 text-primary" aria-hidden="true" />
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          Allow voice input (Web Speech)
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Enable hands-free multilingual dictation in English, Tamil &amp; Hindi.
                        </p>
                      </div>
                    </div>
                    <Checkbox
                      id="perm-voice"
                      checked={allowVoiceInput}
                      onCheckedChange={setAllowVoiceInput}
                      aria-label="Allow voice input"
                    />
                  </label>
                </div>
              </section>

              {/* Inline Bottom Action Bar (Normal Document Flow — No Floating Overlap) */}
              <div className="flex items-center justify-end gap-3 border-t border-border pt-6 pb-2">
                <Button type="button" variant="ghost" onClick={handleCancel}>
                  Cancel
                </Button>
                <FancyButton type="submit" isLoading={isSaving} className="w-auto min-w-44">
                  Save Preferences
                </FancyButton>
              </div>
            </form>

            {/* Section 6: Connect with MCP (External AI Clients) */}
            <section
              aria-labelledby="section-mcp"
              className="mt-10 rounded-3xl border border-border bg-background/60 p-5 sm:p-6"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary">
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 id="section-mcp" className="text-base font-bold text-foreground">
                      Connect with MCP
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      Connect Twiggy Genie to Gemini or your favorite AI assistant with your live
                      dietary profile.
                    </p>
                  </div>
                </div>
              </div>

              {/* Copyable MCP Endpoint URL */}
              <div className="mt-4">
                <span className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  MCP Endpoint URL
                </span>
                <div className="mt-1.5 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded-xl border border-border bg-card px-3 py-2 font-mono text-xs text-foreground">
                    {mcpEndpointUrl}
                  </code>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => copyToClipboard(mcpEndpointUrl, "endpoint")}
                  >
                    {copiedField === "endpoint" ? (
                      <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>{copiedField === "endpoint" ? "Copied" : "Copy"}</span>
                  </Button>
                </div>
              </div>

              {/* Generate API Key */}
              <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                <Input
                  value={newKeyLabel}
                  onChange={(e) => setNewKeyLabel(e.target.value)}
                  placeholder="Gemini App"
                  aria-label="Assistant connection name"
                  className="flex-1"
                />
                <Button
                  type="button"
                  disabled={isCreatingKey}
                  onClick={handleGenerateMcpKey}
                  className="shrink-0"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>{isCreatingKey ? "Generating…" : "Generate API Key"}</span>
                </Button>
              </div>

              {newlyCreatedToken && (
                <div className="mt-3 rounded-2xl border border-[#15803D]/30 bg-[#F0FDF4] p-3.5">
                  <p className="text-xs font-semibold text-[#15803D]">
                    Save this key now — it won&apos;t be shown again.
                  </p>
                  <div className="mt-2 flex items-center gap-2">
                    <code className="min-w-0 flex-1 truncate rounded-lg bg-white px-2.5 py-1.5 font-mono text-xs text-[#1C1917] ring-1 ring-[#15803D]/20">
                      {newlyCreatedToken}
                    </code>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => copyToClipboard(newlyCreatedToken, "new_token")}
                    >
                      {copiedField === "new_token" ? (
                        <Check className="h-3.5 w-3.5 text-[#15803D]" aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>{copiedField === "new_token" ? "Copied" : "Copy"}</span>
                    </Button>
                  </div>
                </div>
              )}

              {/* Active & Revoked Keys List */}
              {mcpKeys.length > 0 && (
                <div className="mt-4 space-y-2">
                  <span className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    Connected Assistants
                  </span>
                  <ul className="divide-y divide-border rounded-2xl border border-border bg-card">
                    {mcpKeys.map((k) => {
                      const isRevoked = Boolean(k.revokedAt);
                      const maskedPrefix = `${k.keyPrefix.slice(0, 7)}••••`;
                      const dateStr = new Date(k.lastUsedAt ?? k.createdAt).toLocaleDateString(
                        "en-IN",
                        { day: "numeric", month: "short", year: "numeric" }
                      );
                      return (
                        <li
                          key={k.id}
                          className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-foreground">{k.label}</p>
                            <p className="font-mono text-[11px] text-muted-foreground">
                              {maskedPrefix} · {k.lastUsedAt ? `Last used ${dateStr}` : `Created ${dateStr}`}
                              {isRevoked ? " · Revoked" : ""}
                            </p>
                          </div>
                          {!isRevoked && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleRevokeMcpKey(k.id)}
                              className="text-muted-foreground hover:text-[#DC2626]"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Revoke</span>
                            </Button>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              {/* Minimal Gemini Connection Helper */}
              <div className="mt-4 rounded-2xl border border-border bg-card p-4">
                <p className="text-xs font-semibold text-foreground">Connect with Gemini</p>
                <ol className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                  <li className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-foreground">1. Server URL:</span>
                    <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] text-foreground">
                      {mcpEndpointUrl}
                    </code>
                  </li>
                  <li>
                    <span className="font-semibold text-foreground">2. API Key:</span> Paste the
                    key you generated above.
                  </li>
                </ol>
              </div>
            </section>
          </div>
        </main>
      </div>
    </div>
  );
}
