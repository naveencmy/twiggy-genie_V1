import { randomUUID } from "node:crypto";
import { Router, type Request, type Response } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../../../../generated/prisma/client.js";
import { verifyDualAuthAndAgentPolicy } from "../security/agentIamPolicy.js";

const DietTypeEnum = z.enum(["veg", "jain", "eggetarian", "nonveg"]);

const CITY_COORDINATES: Record<string, { lat: number; lng: number }> = {
  bengaluru: { lat: 12.9716, lng: 77.5946 },
  bangalore: { lat: 12.9716, lng: 77.5946 },
  mumbai: { lat: 19.076, lng: 72.8777 },
  delhi: { lat: 28.6139, lng: 77.209 },
  hyderabad: { lat: 17.385, lng: 78.4867 },
  chennai: { lat: 13.0827, lng: 80.2707 },
  pune: { lat: 18.5204, lng: 73.8567 },
  coimbatore: { lat: 11.0168, lng: 76.9558 },
  erode: { lat: 11.341, lng: 77.7172 },
};

function resolveCityCoordinates(city: string): { lat: number; lng: number } {
  const key = city.trim().toLowerCase();
  return CITY_COORDINATES[key] ?? { lat: 12.9716, lng: 77.5946 };
}

function normalizeAllergens(allergens: string[]): string[] {
  return Array.from(
    new Set(
      allergens
        .map((a) => a.trim().toLowerCase())
        .filter((a) => a.length > 0)
    )
  );
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("JWT_SECRET must be set in production.");
  }
  return "twiggy-genie-local-dev-jwt-secret";
}

function getDemoConfig() {
  const email = (process.env.DEMO_USER_EMAIL ?? "aarav@twiggygenie.in").trim().toLowerCase();
  const city = (process.env.DEMO_USER_CITY ?? "Bengaluru").trim();
  const rawDiet = (process.env.DEMO_USER_DIET ?? "veg").trim().toLowerCase();
  const dietParsed = DietTypeEnum.safeParse(rawDiet);
  const diet = dietParsed.success ? dietParsed.data : "veg";
  const allergens = normalizeAllergens(
    (process.env.DEMO_USER_ALLERGENS ?? "peanut").split(",")
  );
  const budget = Math.max(100, Number(process.env.DEMO_USER_BUDGET ?? 500) || 500);
  return { email, city, diet, allergens, budget };
}

function signUserJwt(user: {
  id: string;
  email: string;
  diet: string;
  allergens: string[];
  city: string;
  defaultBudget: number;
}): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      diet: user.diet,
      allergens: user.allergens,
      city: user.city,
      budget: user.defaultBudget,
    },
    getJwtSecret(),
    { expiresIn: "24h" }
  );
}

let prismaInstance: PrismaClient | null = null;
function getPrisma(): PrismaClient {
  if (prismaInstance) return prismaInstance;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured.");
  }
  const adapter = new PrismaPg({ connectionString });
  prismaInstance = new PrismaClient({ adapter });
  return prismaInstance;
}

const SignupSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(6, "Password must be at least 6 characters."),
  name: z.string().trim().min(1).max(100),
  city: z.string().trim().min(1).max(80).default("Bengaluru"),
  address: z.string().trim().max(240).optional(),
  diet: DietTypeEnum.default("veg"),
  allergens: z.array(z.string()).default([]),
  defaultBudget: z.number().int().min(100).max(50000).default(500),
});

const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

const EvalTokenSchema = z.object({
  diet: DietTypeEnum,
  allergens: z.array(z.string()).default([]),
  city: z.string().trim().min(1).max(80),
  budget: z.number().int().min(50).max(50000),
});

export const authAndEvalRouter = Router();

authAndEvalRouter.post("/api/auth/signup", async (req: Request, res: Response) => {
  const parsed = SignupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({
      code: "VALIDATION_ERROR",
      message: "Please check your signup details and try again.",
      issues: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const { email, password, name, city, address, diet, allergens, defaultBudget } = parsed.data;
  const normalizedEmail = email.toLowerCase();
  const normalizedAllergens = normalizeAllergens(allergens);
  const coords = resolveCityCoordinates(city);

  try {
    const prisma = getPrisma();
    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
      select: { id: true },
    });

    if (existing) {
      res.status(409).json({
        code: "EMAIL_EXISTS",
        message: "An account with this email already exists.",
      });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        name,
        city,
        address: address ?? `${city} Central`,
        lat: coords.lat,
        lng: coords.lng,
        diet,
        allergens: normalizedAllergens,
        defaultBudget,
        isEphemeral: false,
      },
      select: {
        id: true,
        email: true,
        name: true,
        city: true,
        address: true,
        lat: true,
        lng: true,
        diet: true,
        allergens: true,
        defaultBudget: true,
        createdAt: true,
      },
    });

    const token = signUserJwt(user);

    res.status(201).json({ token, user });
  } catch (error) {
    console.error("Signup failed:", error);
    res.status(500).json({
      code: "INTERNAL_ERROR",
      message: "Unable to create account right now.",
    });
  }
});

authAndEvalRouter.post("/api/auth/login", async (req: Request, res: Response) => {
  const parsed = LoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({
      code: "VALIDATION_ERROR",
      message: "Please enter a valid email and password.",
    });
    return;
  }

  const normalizedEmail = parsed.data.email.toLowerCase();

  try {
    const prisma = getPrisma();
    const userRecord = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!userRecord) {
      res.status(401).json({
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password.",
      });
      return;
    }

    const passwordValid = await bcrypt.compare(parsed.data.password, userRecord.passwordHash);
    if (!passwordValid) {
      res.status(401).json({
        code: "INVALID_CREDENTIALS",
        message: "Invalid email or password.",
      });
      return;
    }

    const user = {
      id: userRecord.id,
      email: userRecord.email,
      name: userRecord.name,
      city: userRecord.city,
      address: userRecord.address,
      lat: userRecord.lat,
      lng: userRecord.lng,
      diet: userRecord.diet,
      allergens: userRecord.allergens,
      defaultBudget: userRecord.defaultBudget,
      createdAt: userRecord.createdAt,
    };

    const token = signUserJwt(user);

    res.status(200).json({ token, user });
  } catch (error) {
    console.error("Login failed:", error);
    res.status(500).json({
      code: "INTERNAL_ERROR",
      message: "Unable to sign in right now.",
    });
  }
});

/**
 * Gated Demo Quick Sign-In:
 * Enabled only when NODE_ENV !== "production" or ENABLE_DEMO_QUICK_LOGIN === "true".
 * Uses centralized DEMO_USER_* env configuration and issues a standard 24h JWT.
 */
authAndEvalRouter.post("/api/auth/demo", async (_req: Request, res: Response) => {
  const demoEnabled =
    process.env.NODE_ENV !== "production" || process.env.ENABLE_DEMO_QUICK_LOGIN === "true";

  if (!demoEnabled) {
    res.status(403).json({
      code: "DEMO_LOGIN_DISABLED",
      message: "Demo quick sign-in is disabled in production.",
    });
    return;
  }

  const demo = getDemoConfig();
  const coords = resolveCityCoordinates(demo.city);

  try {
    const prisma = getPrisma();
    const existing = await prisma.user.findUnique({
      where: { email: demo.email },
      select: {
        id: true,
        email: true,
        name: true,
        city: true,
        address: true,
        lat: true,
        lng: true,
        diet: true,
        allergens: true,
        defaultBudget: true,
        createdAt: true,
      },
    });

    const user =
      existing ??
      (await prisma.user.create({
        data: {
          email: demo.email,
          passwordHash: await bcrypt.hash(randomUUID(), 10),
          name: "Aarav",
          city: demo.city,
          address: `${demo.city} Central`,
          lat: coords.lat,
          lng: coords.lng,
          diet: demo.diet,
          allergens: demo.allergens,
          defaultBudget: demo.budget,
          isEphemeral: false,
        },
        select: {
          id: true,
          email: true,
          name: true,
          city: true,
          address: true,
          lat: true,
          lng: true,
          diet: true,
          allergens: true,
          defaultBudget: true,
          createdAt: true,
        },
      }));

    const token = signUserJwt(user);
    res.status(200).json({ token, user });
  } catch (error) {
    console.error("Demo sign-in failed:", error);
    res.status(500).json({
      code: "INTERNAL_ERROR",
      message: "Unable to complete demo sign-in right now.",
    });
  }
});

/**
 * Mandatory Competition Hook:
 * Creates an isolated ephemeral User in Neon Postgres and returns a scoped EvalAgentRole JWT.
 */
authAndEvalRouter.post("/api/eval/token", async (req: Request, res: Response) => {
  const parsed = EvalTokenSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({
      code: "VALIDATION_ERROR",
      message: "Invalid eval token payload. Expected { diet, allergens, city, budget }.",
      issues: parsed.error.flatten().fieldErrors,
    });
    return;
  }

  const { diet, allergens, city, budget } = parsed.data;
  const normalizedAllergens = normalizeAllergens(allergens);
  const coords = resolveCityCoordinates(city);
  const ephemeralEmail = `eval-${randomUUID()}@ephemeral.twiggy.dev`;

  try {
    const prisma = getPrisma();
    const ephemeralPasswordHash = await bcrypt.hash(randomUUID(), 6);

    const user = await prisma.user.create({
      data: {
        email: ephemeralEmail,
        passwordHash: ephemeralPasswordHash,
        name: `Eval User (${city})`,
        city,
        address: `${city} Eval Zone`,
        lat: coords.lat,
        lng: coords.lng,
        diet,
        allergens: normalizedAllergens,
        defaultBudget: budget,
        isEphemeral: true,
      },
      select: {
        id: true,
        diet: true,
        allergens: true,
        city: true,
        defaultBudget: true,
      },
    });

    const token = jwt.sign(
      {
        sub: user.id,
        agentRole: "EvalAgentRole",
        diet: user.diet,
        allergens: user.allergens,
        city: user.city,
        budget: user.defaultBudget,
      },
      getJwtSecret(),
      { expiresIn: "24h" }
    );

    res.status(200).json({ token });
  } catch (error) {
    console.error("Eval token creation failed:", error);
    res.status(500).json({
      code: "INTERNAL_ERROR",
      message: "Unable to issue eval token.",
    });
  }
});

/**
 * Authenticated current user profile endpoint (used by OAuth callback & session restore).
 */
authAndEvalRouter.get(
  "/api/auth/me",
  verifyDualAuthAndAgentPolicy(),
  (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }
    res.status(200).json({
      id: auth.user.id,
      name: auth.user.name,
      email: auth.user.email,
      phone: auth.user.phone,
      city: auth.user.city,
      diet: auth.user.diet,
      primaryDietLabel: auth.user.primaryDietLabel,
      dietaryFlags: auth.user.dietaryFlags,
      allergens: auth.user.allergens,
      defaultSpiceLevel: auth.user.spiceLevel,
      tasteProfile: auth.user.tasteProfile,
      budgetPerMeal: auth.user.defaultBudget,
      hasCompletedOnboarding: auth.user.hasCompletedOnboarding,
    });
  }
);

const ProfilePatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  phone: z
    .string()
    .trim()
    .refine(
      (val) => val === "" || /^(\+91[\s-]?)?[6-9]\d{9}$/.test(val.replace(/[\s-]/g, "")),
      "Enter a valid 10-digit Indian mobile number (e.g., +91 98765 43210)."
    )
    .nullable()
    .optional(),
  city: z.string().trim().min(1).max(80).optional(),
  diet: DietTypeEnum.optional(),
  primaryDietLabel: z.string().trim().max(60).nullable().optional(),
  dietaryFlags: z.array(z.string().trim().min(1).max(60)).max(15).optional(),
  allergens: z.array(z.string()).max(25).optional(),
  defaultSpiceLevel: z.string().trim().min(1).max(40).optional(),
  spiceLevel: z.string().trim().min(1).max(40).optional(),
  tasteProfile: z.array(z.string().trim().min(1).max(60)).max(15).optional(),
  budgetPerMeal: z.number().int().min(100).max(50000).optional(),
  defaultBudget: z.number().int().min(100).max(50000).optional(),
  hasCompletedOnboarding: z.boolean().optional(),
});

/**
 * Authenticated Profile Update endpoint (used by /onboarding, /personal, and workspace).
 */
authAndEvalRouter.patch(
  "/api/profile",
  verifyDualAuthAndAgentPolicy(),
  async (req: Request, res: Response) => {
    const auth = req.authContext;
    if (!auth) {
      res.status(401).json({ code: "UNAUTHENTICATED", message: "Not authenticated." });
      return;
    }

    const parsed = ProfilePatchSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(422).json({
        code: "VALIDATION_ERROR",
        message: "Please check your profile fields (such as a valid 10-digit phone number).",
        issues: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const {
      name,
      phone,
      city,
      diet,
      primaryDietLabel,
      dietaryFlags,
      allergens,
      defaultSpiceLevel,
      spiceLevel,
      tasteProfile,
      budgetPerMeal,
      defaultBudget,
      hasCompletedOnboarding,
    } = parsed.data;
    const nextBudget = budgetPerMeal ?? defaultBudget;
    const nextSpice = defaultSpiceLevel ?? spiceLevel;
    const normalizedPhone = phone === "" ? null : phone;
    const coords = city ? resolveCityCoordinates(city) : undefined;

    try {
      const prisma = getPrisma();
      const updated = await prisma.user.update({
        where: { id: auth.user.id },
        data: {
          ...(name !== undefined ? { name } : {}),
          ...(normalizedPhone !== undefined ? { phone: normalizedPhone } : {}),
          ...(city !== undefined && coords
            ? { city, lat: coords.lat, lng: coords.lng }
            : {}),
          ...(diet !== undefined ? { diet } : {}),
          ...(primaryDietLabel !== undefined ? { primaryDietLabel } : {}),
          ...(dietaryFlags !== undefined ? { dietaryFlags } : {}),
          ...(allergens !== undefined ? { allergens: normalizeAllergens(allergens) } : {}),
          ...(nextSpice !== undefined ? { spiceLevel: nextSpice } : {}),
          ...(tasteProfile !== undefined ? { tasteProfile } : {}),
          ...(nextBudget !== undefined ? { defaultBudget: nextBudget } : {}),
          hasCompletedOnboarding: hasCompletedOnboarding ?? true,
        },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          city: true,
          diet: true,
          primaryDietLabel: true,
          dietaryFlags: true,
          allergens: true,
          spiceLevel: true,
          tasteProfile: true,
          defaultBudget: true,
          hasCompletedOnboarding: true,
        },
      });

      res.status(200).json({
        id: updated.id,
        name: updated.name,
        email: updated.email,
        phone: updated.phone,
        city: updated.city,
        diet: updated.diet,
        primaryDietLabel: updated.primaryDietLabel,
        dietaryFlags: updated.dietaryFlags,
        allergens: updated.allergens,
        defaultSpiceLevel: updated.spiceLevel,
        tasteProfile: updated.tasteProfile,
        budgetPerMeal: updated.defaultBudget,
        hasCompletedOnboarding: updated.hasCompletedOnboarding,
      });
    } catch {
      console.error("Profile update failed for user:", auth.user.id);
      res.status(500).json({
        code: "INTERNAL_ERROR",
        message: "Unable to save preferences right now.",
      });
    }
  }
);

function getGoogleOAuthConfig() {
  const clientId = (process.env.GOOGLE_CLIENT_ID ?? "").trim();
  const clientSecret = (process.env.GOOGLE_CLIENT_SECRET ?? "").trim();
  const callbackUrl = (
    process.env.GOOGLE_CALLBACK_URL ?? "http://localhost:4000/api/auth/google/callback"
  ).trim();
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000")
    .trim()
    .replace(/\/$/, "");
  return { clientId, clientSecret, callbackUrl, appUrl };
}

async function verifyGoogleIdTokenAndUpsertUser(idToken: string, expectedClientId: string) {
  const tokenInfoRes = await fetch(
    `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`
  );
  if (!tokenInfoRes.ok) {
    throw new Error("INVALID_ID_TOKEN:Unable to verify Google ID token.");
  }

  const info = (await tokenInfoRes.json()) as {
    sub?: string;
    email?: string;
    email_verified?: string | boolean;
    name?: string;
    aud?: string;
  };

  if (expectedClientId && info.aud !== expectedClientId) {
    throw new Error("AUDIENCE_MISMATCH:Google token audience does not match client ID.");
  }
  const emailVerified = info.email_verified === true || info.email_verified === "true";
  if (!info.sub || !info.email || !emailVerified) {
    throw new Error("UNVERIFIED_EMAIL:Google account email is not verified.");
  }

  const normalizedEmail = info.email.toLowerCase();
  const prisma = getPrisma();
  const coords = resolveCityCoordinates("Bengaluru");

  const existing = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (existing) {
    return prisma.user.update({
      where: { id: existing.id },
      data: {
        googleId: info.sub,
        authProvider: "google",
        name: existing.name || info.name || normalizedEmail.split("@")[0],
      },
      select: {
        id: true,
        email: true,
        name: true,
        city: true,
        address: true,
        lat: true,
        lng: true,
        diet: true,
        allergens: true,
        defaultBudget: true,
        createdAt: true,
      },
    });
  }

  return prisma.user.create({
    data: {
      email: normalizedEmail,
      passwordHash: await bcrypt.hash(randomUUID(), 10),
      googleId: info.sub,
      authProvider: "google",
      name: info.name?.trim() || normalizedEmail.split("@")[0],
      city: "Bengaluru",
      address: "Bengaluru Central",
      lat: coords.lat,
      lng: coords.lng,
      diet: "veg",
      allergens: [],
      defaultBudget: 500,
      isEphemeral: false,
      hasCompletedOnboarding: false,
    },
    select: {
      id: true,
      email: true,
      name: true,
      city: true,
      address: true,
      lat: true,
      lng: true,
      diet: true,
      allergens: true,
      defaultBudget: true,
      createdAt: true,
    },
  });
}

/**
 * Step 1 of Google OAuth 2.0:
 * Generates signed CSRF state JWT and redirects (302) to accounts.google.com.
 */
authAndEvalRouter.get("/api/auth/google", (_req: Request, res: Response) => {
  const { clientId, callbackUrl } = getGoogleOAuthConfig();
  if (!clientId) {
    res.status(503).json({
      code: "GOOGLE_OAUTH_NOT_CONFIGURED",
      message: "GOOGLE_CLIENT_ID is not configured on the API server.",
    });
    return;
  }

  const stateToken = jwt.sign(
    { nonce: randomUUID(), provider: "google" },
    getJwtSecret(),
    { expiresIn: "10m" }
  );

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: callbackUrl,
    response_type: "code",
    scope: "openid email profile",
    state: stateToken,
    prompt: "select_account",
  });

  res.redirect(302, `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`);
});

/**
 * Step 2 of Google OAuth 2.0:
 * Verifies CSRF state, exchanges code for tokens, verifies ID token & email_verified,
 * upserts/links User in Neon Postgres, issues app JWT, and redirects to web /auth/callback.
 */
authAndEvalRouter.get("/api/auth/google/callback", async (req: Request, res: Response) => {
  const { clientId, clientSecret, callbackUrl, appUrl } = getGoogleOAuthConfig();
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";

  if (!code || !state) {
    res.redirect(302, `${appUrl}/auth/callback?error=missing_oauth_params`);
    return;
  }

  try {
    const verifiedState = jwt.verify(state, getJwtSecret()) as { provider?: string };
    if (verifiedState.provider !== "google") {
      res.redirect(302, `${appUrl}/auth/callback?error=invalid_state`);
      return;
    }

    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: callbackUrl,
        grant_type: "authorization_code",
      }).toString(),
    });

    if (!tokenRes.ok) {
      res.redirect(302, `${appUrl}/auth/callback?error=token_exchange_failed`);
      return;
    }

    const tokenPayload = (await tokenRes.json()) as { id_token?: string };
    if (!tokenPayload.id_token) {
      res.redirect(302, `${appUrl}/auth/callback?error=missing_id_token`);
      return;
    }

    const user = await verifyGoogleIdTokenAndUpsertUser(tokenPayload.id_token, clientId);
    const appJwt = signUserJwt(user);
    res.redirect(302, `${appUrl}/auth/callback?token=${encodeURIComponent(appJwt)}`);
  } catch (error) {
    console.error("Google OAuth callback failed:", error);
    res.redirect(302, `${appUrl}/auth/callback?error=google_auth_failed`);
  }
});

/**
 * Direct Google ID-token verification endpoint (optional GIS / mobile flow).
 */
authAndEvalRouter.post("/api/auth/google", async (req: Request, res: Response) => {
  const parsed = z.object({ idToken: z.string().min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(422).json({ code: "VALIDATION_ERROR", message: "idToken is required." });
    return;
  }

  const { clientId } = getGoogleOAuthConfig();
  try {
    const user = await verifyGoogleIdTokenAndUpsertUser(parsed.data.idToken, clientId);
    const token = signUserJwt(user);
    res.status(200).json({ token, user });
  } catch (error) {
    const msg = error instanceof Error ? error.message : "Google verification failed.";
    res.status(401).json({
      code: "GOOGLE_TOKEN_INVALID",
      message: msg.includes(":") ? msg.split(":", 2)[1] : msg,
    });
  }
});
