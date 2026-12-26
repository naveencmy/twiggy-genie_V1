import "dotenv/config";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

function normalizeAllergens(allergens: unknown): string[] {
  if (!Array.isArray(allergens)) return [];
  const normalized = allergens
    .filter((item): item is string => typeof item === "string")
    .map((item) => item.trim().toLowerCase())
    .filter((item) => item.length > 0);
  return Array.from(new Set(normalized));
}

function chunkArray<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not set in environment variables.");
  }

  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    const dataDir = path.resolve(process.cwd(), "data");
    const restaurantsRaw: RawRestaurant[] = JSON.parse(
      readFileSync(path.join(dataDir, "restaurants.json"), "utf-8")
    );
    const dishesRaw: RawDish[] = JSON.parse(
      readFileSync(path.join(dataDir, "dishes.json"), "utf-8")
    );

    const restaurantRows = restaurantsRaw.map((r) => ({
      id: r.id,
      name: r.name.trim(),
      city: r.city.trim(),
      cuisine: r.cuisine.trim(),
      description: r.description.trim(),
      lat: r.lat,
      lng: r.lng,
      rating: r.rating,
      open_hours: r.open_hours.trim(),
      is_open: Boolean(r.is_open),
      price_band: r.price_band,
    }));

    const restaurantResult = await prisma.restaurant.createMany({
      data: restaurantRows,
      skipDuplicates: true,
    });

    const dishRows = dishesRaw.map((d) => ({
      id: d.id,
      restaurant_id: d.restaurant_id,
      name: d.name.trim(),
      veg_type: d.veg_type.trim().toLowerCase(),
      jain_friendly: Boolean(d.jain_friendly),
      spice_level: d.spice_level,
      allergens: normalizeAllergens(d.allergens),
      price: d.price,
      prep_minutes: d.prep_minutes,
      rating: d.rating,
    }));

    let dishesInserted = 0;
    for (const batch of chunkArray(dishRows, 500)) {
      const result = await prisma.dish.createMany({
        data: batch,
        skipDuplicates: true,
      });
      dishesInserted += result.count;
    }

    const demoEmail = (process.env.DEMO_USER_EMAIL ?? "aarav@twiggygenie.in").trim().toLowerCase();
    const demoCity = (process.env.DEMO_USER_CITY ?? "Bengaluru").trim();
    const demoAllergens = normalizeAllergens(
      (process.env.DEMO_USER_ALLERGENS ?? "peanut").split(",")
    );
    const demoBudget = Math.max(100, Number(process.env.DEMO_USER_BUDGET ?? 500) || 500);
    const demoPasswordHash = await bcrypt.hash(
      process.env.DEMO_USER_PASSWORD ?? randomUUID(),
      10
    );

    await prisma.user.upsert({
      where: { email: demoEmail },
      update: {
        name: "Aarav",
        city: demoCity,
        address: `Indiranagar 100ft Road, ${demoCity}`,
        lat: 12.9716,
        lng: 77.5946,
        diet: "veg",
        allergens: demoAllergens,
        defaultBudget: demoBudget,
        isEphemeral: false,
        hasCompletedOnboarding: true,
      },
      create: {
        email: demoEmail,
        passwordHash: demoPasswordHash,
        name: "Aarav",
        city: demoCity,
        address: `Indiranagar 100ft Road, ${demoCity}`,
        lat: 12.9716,
        lng: 77.5946,
        diet: "veg",
        allergens: demoAllergens,
        defaultBudget: demoBudget,
        isEphemeral: false,
        hasCompletedOnboarding: true,
      },
    });

    const [totalRestaurants, totalDishes, totalUsers] = await Promise.all([
      prisma.restaurant.count(),
      prisma.dish.count(),
      prisma.user.count(),
    ]);

    console.log(`Seeded Restaurants: ${restaurantResult.count} (Total in DB: ${totalRestaurants})`);
    console.log(`Seeded Dishes: ${dishesInserted} (Total in DB: ${totalDishes})`);
    console.log(`Seeded Demo User: ${demoEmail} (Total Users in DB: ${totalUsers})`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
