import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client.js";
import { resolveDishMedia, toDishSlug } from "../apps/api/src/utils/dishImages.js";

function inferCategoryAndNutrition(params: {
  name: string;
  vegType: string;
  spiceLevel: number;
  cuisine: string;
}): {
  category: string;
  proteinG: number;
  carbsG: number;
  fiberG: number;
  sugarG: number;
  fatG: number;
  calories: number;
  tags: string[];
} {
  const text = `${params.name} ${params.cuisine}`.toLowerCase();
  const tags = new Set<string>();

  if (params.spiceLevel >= 4) tags.add("spicy");
  if (params.vegType === "veg") tags.add("veg");
  if (params.vegType === "egg") tags.add("egg");
  if (params.vegType === "nonveg") tags.add("non-veg");

  let category = "indian";
  let proteinG = 12;
  let carbsG = 42;
  let fiberG = 4;
  let sugarG = 4;
  let fatG = 12;
  let calories = 360;

  if (/\b(egg|omelette|anda|bhurji|appam.*egg)\b/.test(text)) {
    category = "egg";
    proteinG = /\b(double|3|boiled|bhurji|omelette)\b/.test(text) ? 22 : 16;
    carbsG = /\b(boiled|omelette|bhurji)\b/.test(text) ? 6 : 24;
    fiberG = 2;
    sugarG = 2;
    fatG = /\bboiled\b/.test(text) ? 8 : 14;
    calories = /\b(boiled|poached)\b/.test(text) ? 180 : 280;
    tags.add("egg");
    tags.add("high-protein");
    if (calories <= 280) tags.add("low-calorie");
    if (carbsG <= 15) tags.add("low-carb");
    if (/\bboiled\b/.test(text)) tags.add("boiled");
  } else if (/\b(chicken|murgh|mutton|lamb|keema|fish|prawn|seafood)\b/.test(text)) {
    category = /\b(fish|prawn|seafood)\b/.test(text) ? "seafood" : "chicken";
    proteinG = /\b(tandoori|tikka|grilled|roast|kebab)\b/.test(text) ? 32 : 26;
    carbsG = /\b(biryani|rice|noodles|pasta)\b/.test(text) ? 48 : 12;
    fiberG = 3;
    sugarG = 3;
    fatG = /\b(tandoori|tikka|grilled)\b/.test(text) ? 10 : 18;
    calories = /\b(tandoori|tikka|grilled)\b/.test(text) ? 310 : 440;
    tags.add("high-protein");
    if (carbsG <= 15) tags.add("low-carb");
    if (/\b(tandoori|tikka|grilled|roast)\b/.test(text)) {
      tags.add("grilled");
      tags.add("low-calorie");
    }
  } else if (/\b(palak|spinach|veg|vegetable|veggie|avial|poriyal|kootu|sabzi|broccoli|gobi|bhindi|baingan|beans|carrot|salad|bowl|quinoa|sprouts)\b/.test(text)) {
    category = /\b(bowl|salad|quinoa)\b/.test(text) ? "bowl" : "veggie";
    proteinG = /\b(paneer|tofu|sprouts|palak)\b/.test(text) ? 18 : 10;
    carbsG = /\b(salad|poriyal|kootu|bhindi|palak)\b/.test(text) ? 22 : 34;
    fiberG = 9;
    sugarG = 4;
    fatG = 9;
    calories = 250;
    tags.add("high-veggie");
    tags.add("high-fiber");
    tags.add("low-calorie");
    if (proteinG >= 16) tags.add("high-protein");
  } else if (/\b(paneer|tofu|soya)\b/.test(text)) {
    category = "paneer";
    proteinG = /\b(tikka|grilled|bhurji)\b/.test(text) ? 24 : 20;
    carbsG = 18;
    fiberG = 4;
    sugarG = 4;
    fatG = 22;
    calories = /\b(tikka|grilled)\b/.test(text) ? 290 : 420;
    tags.add("high-protein");
    if (/\b(tikka|grilled)\b/.test(text)) tags.add("grilled");
    if (calories <= 320) tags.add("low-calorie");
  } else if (/\b(dal|lentil|rajma|chana|chole|sambar|moong)\b/.test(text)) {
    category = "dal-lentils";
    proteinG = 16;
    carbsG = 36;
    fiberG = 8;
    sugarG = 3;
    fatG = 7;
    calories = 270;
    tags.add("high-protein");
    tags.add("high-fiber");
    tags.add("low-calorie");
  } else if (/\b(biryani|pulao|rice|khichdi|parotta|naan|roti|kulcha|pasta|noodles)\b/.test(text)) {
    category = "rice";
    proteinG = params.vegType === "nonveg" ? 24 : 10;
    carbsG = 68;
    fiberG = 4;
    sugarG = 4;
    fatG = 15;
    calories = 490;
    tags.add("rich-carbs");
    if (params.vegType === "nonveg") tags.add("high-protein");
  } else if (/\b(dosa|idli|vada|uttapam|pongal|upma|appam)\b/.test(text)) {
    category = "tiffin";
    proteinG = /\b(pesarattu|moong|adai)\b/.test(text) ? 14 : 8;
    carbsG = /\b(masala\s*dosa|pongal|uttapam)\b/.test(text) ? 54 : 38;
    fiberG = 4;
    sugarG = 2;
    fatG = /\bidli\b/.test(text) ? 4 : 11;
    calories = /\bidli\b/.test(text) ? 210 : 320;
    if (carbsG >= 50) tags.add("rich-carbs");
    if (calories <= 240) tags.add("low-calorie");
  } else if (/\b(jamun|rasmalai|kheer|payasam|halwa|dessert|cake|mysore\s*pak|jalebi|laddu|barfi)\b/.test(text)) {
    category = "dessert";
    proteinG = 5;
    carbsG = 48;
    fiberG = 1;
    sugarG = 34;
    fatG = 14;
    calories = 340;
    tags.add("high-sugar");
    tags.add("rich-carbs");
  } else if (/\b(chai|coffee|lassi|buttermilk|juice|tea|milkshake|falooda)\b/.test(text)) {
    category = "beverage";
    proteinG = /\blassi\b/.test(text) ? 7 : 2;
    carbsG = /\b(lassi|milkshake|falooda|juice)\b/.test(text) ? 32 : 12;
    fiberG = 0;
    sugarG = /\b(lassi|milkshake|falooda|juice)\b/.test(text) ? 24 : 8;
    fatG = /\b(lassi|milkshake)\b/.test(text) ? 5 : 2;
    calories = /\b(tea|chai|coffee|buttermilk)\b/.test(text) ? 90 : 210;
    tags.add("low-calorie");
    if (sugarG >= 20) tags.add("high-sugar");
  }

  if (sugarG <= 4) tags.add("low-sugar");

  return {
    category,
    proteinG,
    carbsG,
    fiberG,
    sugarG,
    fatG,
    calories,
    tags: Array.from(tags),
  };
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL is not set");
  const adapter = new PrismaPg({ connectionString });
  const prisma = new PrismaClient({ adapter });

  try {
    const restaurants = await prisma.restaurant.findMany();
    for (const r of restaurants) {
      const reviewCount = Math.max(45, Math.round(r.rating * 85 + r.price_band * 35));
      await prisma.restaurant.update({
        where: { id: r.id },
        data: { reviewCount },
      });
    }

    const dishes = await prisma.dish.findMany({
      include: { restaurant: true },
    });

    const BATCH = 25;
    let updated = 0;
    for (let i = 0; i < dishes.length; i += BATCH) {
      const chunk = dishes.slice(i, i + BATCH);
      await Promise.all(
        chunk.map((d) => {
          const slug = toDishSlug(d.name);
          const media = resolveDishMedia(d.name, d.restaurant.cuisine);
          const nutrition = inferCategoryAndNutrition({
            name: d.name,
            vegType: d.veg_type,
            spiceLevel: d.spice_level,
            cuisine: d.restaurant.cuisine,
          });
          return prisma.dish.update({
            where: { id: d.id },
            data: {
              slug,
              imageKey: media.imageKey,
              isVeg: d.veg_type === "veg",
              hasEgg: d.veg_type === "egg" || /\begg\b/i.test(d.name),
              cuisine: d.restaurant.cuisine,
              category: nutrition.category,
              proteinG: nutrition.proteinG,
              carbsG: nutrition.carbsG,
              fiberG: nutrition.fiberG,
              sugarG: nutrition.sugarG,
              fatG: nutrition.fatG,
              calories: nutrition.calories,
              tags: nutrition.tags,
            },
          });
        })
      );
      updated += chunk.length;
    }

    console.log(`Backfilled ${restaurants.length} restaurants and ${updated} dishes.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
