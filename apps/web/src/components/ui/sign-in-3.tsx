"use client";

import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { z } from "zod";
import {
  AlertCircle,
  ArrowLeft,
  Eye,
  EyeOff,
  Sparkles,
} from "lucide-react";
import { api, normalizeApiError } from "@/lib/api";
import {
  Button,
  Checkbox,
  FancyButton,
  Field,
  FieldError,
  FieldLabel,
  Input,
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/sign-in-3-utils";
import { SignInSlideshow } from "@/components/auth/SignInSlideshow";

const SignInFormSchema = z.object({
  email: z.string().trim().email("Please enter a valid email address."),
  password: z.string().min(4, "Password must be at least 4 characters."),
});

export function SignIn3() {
  const router = useRouter();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [rememberMe, setRememberMe] = React.useState(true);
  const [showPassword, setShowPassword] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<{ email?: string; password?: string }>({});
  const [serverError, setServerError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [isDemoLoading, setIsDemoLoading] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);
    const parsed = SignInFormSchema.safeParse({ email, password });

    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors({
        email: flat.email?.[0],
        password: flat.password?.[0],
      });
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);
    try {
      await api.login(parsed.data);
      router.push("/profile");
    } catch (err) {
      setServerError(normalizeApiError(err).message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDemoQuickSignIn = async () => {
    setServerError(null);
    setFieldErrors({});
    setIsDemoLoading(true);
    try {
      await api.demoQuickSignIn();
      router.push("/profile");
    } catch (err) {
      setServerError(normalizeApiError(err).message);
    } finally {
      setIsDemoLoading(false);
    }
  };

  return (
    <div className="grid min-h-dvh w-full grid-cols-1 bg-background lg:h-dvh lg:w-screen lg:grid-cols-2 lg:overflow-hidden">
      {/* Left Column — Compact Single-Viewport Sign In Form */}
      <div className="flex flex-col justify-between px-6 py-4 sm:px-10 lg:h-full lg:overflow-y-auto lg:px-14 lg:py-5">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex min-h-10 items-center gap-2 rounded-full px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>Back to Concierge</span>
          </Link>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-semibold text-muted-foreground">
            Personal · v1
          </span>
        </div>

        <div className="mx-auto my-auto w-full max-w-md py-3">
          {/* Centered Brand Logo Badge */}
          <div className="mb-3 flex justify-center">
            <div className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-full bg-card shadow-xs ring-4 ring-primary/10">
              <Image
                src="/logo.png"
                alt="Twiggy Genie"
                width={48}
                height={48}
                unoptimized
                priority
                className="h-12 w-12 scale-125 object-cover"
              />
            </div>
          </div>

          <h1 className="text-center text-2xl font-bold tracking-tight text-foreground">
            Welcome back to Twiggy Genie
          </h1>
          <p className="mt-1 text-center text-sm text-muted-foreground">
            Sign in to manage your diet, allergies, and AI ordering concierge.
          </p>

          {serverError && (
            <div
              role="alert"
              className="mt-3 flex items-start gap-2.5 rounded-2xl border border-[#DC2626]/25 bg-[#FEF2F2] p-3 text-sm text-foreground"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#DC2626]" aria-hidden="true" />
              <span>{serverError}</span>
            </div>
          )}

          {/* Demo Quick Sign-In */}
          <div className="mt-4">
            <Button
              type="button"
              variant="outline"
              disabled={isDemoLoading || isSubmitting}
              onClick={handleDemoQuickSignIn}
              className="w-full justify-center border-primary/30 bg-primary/5 text-foreground hover:bg-primary/10"
            >
              <Sparkles className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>
                {isDemoLoading ? "Signing in with Demo Token…" : "Demo Quick Sign-In (Aarav · Bengaluru)"}
              </span>
            </Button>
          </div>

          <form onSubmit={handleSubmit} noValidate className="mt-4 space-y-3">
            <Field>
              <FieldLabel htmlFor="signin-email">Email</FieldLabel>
              <Input
                id="signin-email"
                type="email"
                autoComplete="email"
                placeholder="aarav@twiggygenie.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                aria-invalid={Boolean(fieldErrors.email)}
              />
              <FieldError>{fieldErrors.email}</FieldError>
            </Field>

            <Field>
              <div className="flex items-center justify-between">
                <FieldLabel htmlFor="signin-password">Password</FieldLabel>
                <button
                  type="button"
                  onClick={handleDemoQuickSignIn}
                  className="cursor-pointer text-xs font-semibold text-primary hover:underline"
                >
                  Use demo session
                </button>
              </div>
              <InputGroup>
                <InputGroupInput
                  id="signin-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  aria-invalid={Boolean(fieldErrors.password)}
                />
                <InputGroupAddon>
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </InputGroupAddon>
              </InputGroup>
              <FieldError>{fieldErrors.password}</FieldError>
            </Field>

            <div className="flex items-center justify-between pt-1">
              <label
                htmlFor="remember-me"
                className="flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-muted-foreground"
              >
                <Checkbox
                  id="remember-me"
                  checked={rememberMe}
                  onCheckedChange={setRememberMe}
                  aria-label="Keep me signed in"
                />
                <span>Keep me signed in</span>
              </label>
            </div>

            <FancyButton type="submit" isLoading={isSubmitting}>
              Sign in
            </FancyButton>
          </form>

          {/* Divider */}
          <div className="relative my-4 flex items-center">
            <div className="flex-grow border-t border-border" />
            <span className="mx-3 shrink text-xs font-medium uppercase tracking-wider text-muted-foreground">
              or continue with
            </span>
            <div className="flex-grow border-t border-border" />
          </div>

          {/* Google OAuth Button */}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              window.location.href = api.getGoogleAuthUrl();
            }}
            aria-label="Continue with Google"
            className="w-full justify-center"
          >
            <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="currentColor"
                d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27c3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10c5.35 0 9.25-3.67 9.25-9.09c0-1.15-.15-1.81-.15-1.81Z"
              />
            </svg>
            <span>Continue with Google</span>
          </Button>
        </div>

        <p className="text-xs text-muted-foreground">
          Protected by deterministic dietary &amp; allergen MCP guardrails.
        </p>
      </div>

      {/* Right Column — Full-Bleed 3-Slide Editorial Visual Showcase */}
      <div className="lg:h-full lg:min-h-0">
        <SignInSlideshow />
      </div>
    </div>
  );
}
