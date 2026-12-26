"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Loader2 } from "lucide-react";
import { api, normalizeApiError } from "@/lib/api";

function AuthCallbackContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const errorParam = searchParams.get("error");
  const tokenParam = searchParams.get("token");

  const [asyncError, setAsyncError] = React.useState<string | null>(null);

  const errorMessage =
    asyncError ??
    (errorParam
      ? "Google sign-in could not be completed. Please try again."
      : !tokenParam
        ? "Missing authentication token from Google callback."
        : null);

  React.useEffect(() => {
    if (errorParam || !tokenParam) return;

    let active = true;
    api
      .completeOAuthCallback(tokenParam)
      .then((session) => {
        if (!active) return;
        if (session.user.hasCompletedOnboarding === false) {
          router.replace("/onboarding");
        } else {
          router.replace("/");
        }
      })
      .catch((err) => {
        if (active) setAsyncError(normalizeApiError(err).message);
      });

    return () => {
      active = false;
    };
  }, [errorParam, router, tokenParam]);

  return (
    <div className="flex min-h-svh items-center justify-center bg-background p-6">
      <div className="w-full max-w-md rounded-3xl border border-border bg-card p-8 text-center shadow-sm">
        {errorMessage ? (
          <div className="space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-rose-50 text-[#DC2626]">
              <AlertCircle className="h-6 w-6" aria-hidden="true" />
            </div>
            <h1 className="text-xl font-bold text-foreground">Sign-in interrupted</h1>
            <p className="text-sm text-muted-foreground">{errorMessage}</p>
            <Link
              href="/sign-in"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground hover:brightness-95"
            >
              Back to Sign In
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" aria-hidden="true" />
            <h1 className="text-lg font-bold text-foreground">Completing Google Sign-In…</h1>
            <p className="text-sm text-muted-foreground">
              Syncing your dietary profile with Twiggy Genie.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-svh items-center justify-center bg-background p-6">
          <Loader2 className="h-8 w-8 animate-spin text-primary" aria-hidden="true" />
        </div>
      }
    >
      <AuthCallbackContent />
    </React.Suspense>
  );
}
