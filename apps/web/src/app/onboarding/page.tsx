"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  Check,
  CheckCircle2,
  Loader2,
  MapPin,
} from "lucide-react";
import { api, normalizeApiError } from "@/lib/api";
import type { DietPreference, ProfileCatalogOptions } from "@/lib/types";

export default function OnboardingPage() {
  const router = useRouter();
  const catalog: ProfileCatalogOptions = api.getProfileCatalogOptions();

  const [city, setCity] = React.useState("Bengaluru");
  const [diet, setDiet] = React.useState<DietPreference>("veg");
  const [allergens, setAllergens] = React.useState<string[]>([]);
  const [budgetPerMeal, setBudgetPerMeal] = React.useState<number>(500);
  const [isSaving, setIsSaving] = React.useState(false);
  const [isSaved, setIsSaved] = React.useState(false);
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null);

  const toggleAllergen = (item: string) => {
    setAllergens((prev) =>
      prev.includes(item) ? prev.filter((a) => a !== item) : [...prev, item]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setIsSaving(true);
    try {
      await api.updateProfile({
        city,
        diet,
        allergens,
        budgetPerMeal,
        hasCompletedOnboarding: true,
      });
      setIsSaved(true);
    } catch (err) {
      setErrorMsg(normalizeApiError(err).message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex min-h-dvh w-full items-center justify-center bg-[#FAF8F5] p-4 sm:p-6">
      <div className="w-full max-w-2xl rounded-4xl border border-[#E7E5E4] bg-white p-6 shadow-sm sm:p-10">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 shrink-0 overflow-hidden rounded-2xl border border-[#E7E5E4] bg-[#FAF8F5]">
            <Image
              src="/logo.png"
              alt="Twiggy Genie"
              width={48}
              height={48}
              unoptimized
              className="h-12 w-12 scale-125 object-cover"
            />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-[#1C1917]">
              Set Your Dietary Preferences
            </h1>
            <p className="text-sm text-[#57534E]">
              Tell Twiggy Genie what you eat and what to avoid before your first order.
            </p>
          </div>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="mt-5 flex items-start gap-2.5 rounded-2xl border border-[#DC2626]/25 bg-[#FEF2F2] p-3.5 text-sm text-[#1C1917]"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
            <span>{errorMsg}</span>
          </div>
        )}

        {isSaved ? (
          <div className="mt-8 space-y-6 rounded-3xl border border-[#15803D]/25 bg-[#F0FDF4] p-6 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#15803D] text-white">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-[#1C1917]">You&apos;re all set!</h2>
              <p className="mt-1 text-sm text-[#57534E]">
                Your {diet} profile in {city} (max ₹{budgetPerMeal.toLocaleString("en-IN")}) is
                saved.
              </p>
            </div>
            <div className="flex flex-col justify-center gap-3 sm:flex-row">
              <button
                type="button"
                onClick={() => router.replace("/")}
                className="inline-flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#EA580C] px-6 text-base font-semibold text-white hover:bg-[#C2410C]"
              >
                <span>Return to Chat</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
              <Link
                href="/personal"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#E7E5E4] bg-white px-5 text-sm font-semibold text-[#1C1917] hover:bg-[#FAF8F5]"
              >
                Open Personal View
              </Link>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-7 space-y-6">
            {/* Diet */}
            <div>
              <span className="block text-sm font-semibold text-[#1C1917]">
                1. Dietary Preference
              </span>
              <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {catalog.diets.map((option) => {
                  const active = diet === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setDiet(option.value)}
                      aria-pressed={active}
                      className={`flex min-h-12 cursor-pointer flex-col items-start justify-center rounded-2xl border px-4 py-2.5 text-left transition-all ${
                        active
                          ? "border-[#15803D] bg-[#F0FDF4] text-[#15803D] ring-2 ring-[#15803D]/20"
                          : "border-[#E7E5E4] bg-white text-[#1C1917] hover:bg-[#FAF8F5]"
                      }`}
                    >
                      <span className="text-sm font-semibold">{option.label}</span>
                      <span className="text-xs opacity-80">{option.description}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Allergens */}
            <div>
              <span className="block text-sm font-semibold text-[#1C1917]">
                2. Allergies to Avoid
              </span>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {catalog.allergens.map((item) => {
                  const blocked = allergens.includes(item);
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleAllergen(item)}
                      aria-pressed={blocked}
                      className={`inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-medium capitalize transition-colors ${
                        blocked
                          ? "border-[#DC2626] bg-rose-50 text-[#B91C1C]"
                          : "border-[#E7E5E4] bg-white text-[#1C1917] hover:bg-[#FAF8F5]"
                      }`}
                    >
                      {blocked && <Check className="h-4 w-4" aria-hidden="true" />}
                      <span>{item.replace("_", " ")}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* City & Budget */}
            <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="onboard-city"
                  className="flex items-center gap-1.5 text-sm font-semibold text-[#1C1917]"
                >
                  <MapPin className="h-4 w-4 text-[#EA580C]" aria-hidden="true" />
                  <span>3. Delivery City</span>
                </label>
                <select
                  id="onboard-city"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="mt-2 min-h-12 w-full rounded-xl border border-[#E7E5E4] bg-white px-3.5 text-base text-[#1C1917] focus:border-[#EA580C] focus:outline-none"
                >
                  {catalog.cities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="onboard-budget" className="text-sm font-semibold text-[#1C1917]">
                    4. Meal Budget
                  </label>
                  <span className="font-mono text-base font-bold text-[#EA580C] tabular-nums">
                    ₹{budgetPerMeal.toLocaleString("en-IN")}
                  </span>
                </div>
                <input
                  id="onboard-budget"
                  type="range"
                  min={150}
                  max={2500}
                  step={50}
                  value={budgetPerMeal}
                  onChange={(e) => setBudgetPerMeal(Number(e.target.value))}
                  className="mt-4 h-2 w-full cursor-pointer accent-[#EA580C]"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                disabled={isSaving}
                className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-[#EA580C] px-6 text-base font-semibold text-white shadow-sm transition-colors hover:bg-[#C2410C] disabled:opacity-60"
              >
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>Save &amp; Continue</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
