export type DishCategory =
  | "biryani"
  | "south-indian"
  | "north-indian"
  | "curry"
  | "dessert"
  | "beverage"
  | "starter"
  | "bread";

export const DEFAULT_DISH_FALLBACK = "/dishes/default-plate.webp";

const ALLOWED_CDN_HOSTS = new Set(["images.unsplash.com"]);

const FILLER_WORDS = new Set([
  "special",
  "heritage",
  "style",
  "fresh",
  "homestyle",
  "classic",
  "authentic",
  "combo",
  "bowl",
  "plate",
  "with",
  "and",
  "in",
  "of",
  "the",
  "house",
  "signature",
  "mini",
  "jumbo",
  "platter",
  "royal",
  "chef",
]);

const MEAT_TOKENS = new Set([
  "chicken",
  "mutton",
  "lamb",
  "fish",
  "prawn",
  "prawns",
  "seafood",
  "keema",
  "meat",
  "beef",
  "pork",
]);

const SOUTH_INDIAN_TIFFIN_RICE_TOKENS = new Set([
  "idli",
  "sambar",
  "vada",
  "medu",
  "dosa",
  "rice",
  "lemon",
  "curd",
  "pongal",
  "uttapam",
  "upma",
]);

export const DISH_CATEGORY_IMAGES: Record<DishCategory, string> = {
  biryani: "/dishes/veg-biryani.webp",
  "south-indian": "/dishes/masala-dosa.webp",
  "north-indian": "/dishes/paneer-curry.webp",
  curry: "/dishes/paneer-curry.webp",
  dessert: "/dishes/rasmalai.webp",
  beverage: "/dishes/beverage.webp",
  starter: "/dishes/paneer-tikka.webp",
  bread: "/dishes/chaat.webp",
};

interface AliasEntry {
  key: string;
  aliases: string[];
  category: DishCategory;
  imageUrl: string;
  isMeat?: boolean;
  isTiffinOrRice?: boolean;
}

const DISH_ALIAS_ENTRIES: AliasEntry[] = [
  {
    key: "chettinad-chicken",
    aliases: [
      "chettinad chicken",
      "chicken curry",
      "chicken masala",
      "chicken roast",
      "pepper chicken",
      "butter chicken",
      "chicken 65",
      "chicken",
    ],
    category: "curry",
    imageUrl: "/dishes/chettinad-chicken.webp",
    isMeat: true,
  },
  {
    key: "chicken-biryani",
    aliases: [
      "chicken biryani",
      "kozhikode chicken dum biryani",
      "mutton biryani",
      "dum biryani",
      "egg biryani",
    ],
    category: "biryani",
    imageUrl: "/dishes/chicken-biryani.webp",
    isMeat: true,
  },
  {
    key: "veg-biryani",
    aliases: ["veg biryani", "vegetable biryani", "kaju corn pulao", "pulao", "khichdi", "biryani"],
    category: "biryani",
    imageUrl: "/dishes/veg-biryani.webp",
  },
  {
    key: "peanut-chikki",
    aliases: ["peanut chikki", "chikki", "groundnut chikki", "peanut bar"],
    category: "starter",
    imageUrl: "/dishes/peanut-chikki.webp",
  },
  {
    key: "medu-vada",
    aliases: ["medu vada", "sambar vada", "uzhunnu vada", "vada"],
    category: "south-indian",
    imageUrl: "/dishes/medu-vada.webp",
    isTiffinOrRice: true,
  },
  {
    key: "masala-dosa",
    aliases: [
      "masala dosa",
      "mysore masala dosa",
      "plain dosa",
      "ghee roast dosa",
      "rava dosa",
      "uttapam",
      "dosa",
    ],
    category: "south-indian",
    imageUrl: "/dishes/masala-dosa.webp",
    isTiffinOrRice: true,
  },
  {
    key: "idli",
    aliases: ["idli", "thatte idli", "ghee podi thatte idli", "mini idli", "rava idli"],
    category: "south-indian",
    imageUrl: "/dishes/idli.webp",
    isTiffinOrRice: true,
  },
  {
    key: "sambar",
    aliases: ["sambar", "sambhar", "tiffin sambar", "drumstick sambar", "sambar bowl"],
    category: "south-indian",
    imageUrl: "/dishes/sambar.webp",
    isTiffinOrRice: true,
  },
  {
    key: "lemon-rice",
    aliases: ["lemon rice", "chitranna", "tamarind rice", "puliyogare"],
    category: "south-indian",
    imageUrl: "/dishes/lemon-rice.webp",
    isTiffinOrRice: true,
  },
  {
    key: "curd-rice",
    aliases: ["curd rice", "thayir sadam", "dahi chawal"],
    category: "south-indian",
    imageUrl: "/dishes/curd-rice.webp",
    isTiffinOrRice: true,
  },
  {
    key: "paneer-tikka",
    aliases: ["paneer tikka", "tandoori paneer", "tikka", "kebab"],
    category: "starter",
    imageUrl: "/dishes/paneer-tikka.webp",
  },
  {
    key: "paneer-curry",
    aliases: [
      "paneer lababdar",
      "jain paneer lababdar",
      "paneer butter masala",
      "kadai paneer",
      "paneer",
      "dal makhani",
      "dal tadka",
      "dal",
      "chole",
      "rajma",
      "sabzi",
      "korma",
      "curry",
      "gravy",
    ],
    category: "north-indian",
    imageUrl: "/dishes/paneer-curry.webp",
  },
  {
    key: "gulab-jamun",
    aliases: ["gulab jamun", "jamun"],
    category: "dessert",
    imageUrl: "/dishes/gulab-jamun.webp",
  },
  {
    key: "rasmalai",
    aliases: ["rasmalai", "kheer", "payasam", "halwa", "dessert"],
    category: "dessert",
    imageUrl: "/dishes/rasmalai.webp",
  },
  {
    key: "chaat",
    aliases: [
      "chaat",
      "samosa",
      "kachori",
      "pani puri",
      "bhel puri",
      "papdi chaat",
      "roti",
      "naan",
      "paratha",
      "parotta",
      "kulcha",
      "chapati",
    ],
    category: "starter",
    imageUrl: "/dishes/chaat.webp",
  },
  {
    key: "appam-egg",
    aliases: ["appam egg roast", "egg roast", "egg curry", "omelette"],
    category: "curry",
    imageUrl: "/dishes/appam-egg.webp",
  },
  {
    key: "beverage",
    aliases: ["filter coffee", "masala chai", "chai", "coffee", "lassi", "buttermilk"],
    category: "beverage",
    imageUrl: "/dishes/beverage.webp",
  },
];

const CLIENT_MEDIA_CACHE = new Map<string, string>();

export function normalizeDishName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((tok) => tok.length > 0 && !FILLER_WORDS.has(tok))
    .join(" ");
}

export function toDishSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function isAllowlistedDishImageUrl(url?: string | null): url is string {
  if (!url) return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  const lower = trimmed.toLowerCase();
  if (
    lower.includes("mascot") ||
    lower.includes("genie-loading") ||
    lower.includes("loading-genie") ||
    lower.includes("/logo")
  ) {
    return false;
  }
  if (trimmed.startsWith("/dishes/")) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && ALLOWED_CDN_HOSTS.has(parsed.hostname);
  } catch {
    return false;
  }
}

function scoreAliasMatch(
  normalizedName: string,
  tokens: Set<string>,
  hasMeatToken: boolean,
  hasTiffinOrRiceToken: boolean
): AliasEntry | null {
  let bestEntry: AliasEntry | null = null;
  let bestScore = 0;

  for (const entry of DISH_ALIAS_ENTRIES) {
    if (hasMeatToken && entry.isTiffinOrRice) continue;
    if (hasTiffinOrRiceToken && !hasMeatToken && entry.isMeat) continue;

    for (const alias of entry.aliases) {
      const aliasTokens = alias.split(" ");
      let score = 0;
      if (normalizedName === alias) {
        score = 100 + aliasTokens.length * 10;
      } else if (aliasTokens.every((at) => tokens.has(at))) {
        score = 50 + aliasTokens.length * 10;
      } else if (normalizedName.includes(alias)) {
        score = 35 + aliasTokens.length * 5;
      }
      if (score > bestScore) {
        bestScore = score;
        bestEntry = entry;
      }
    }
  }
  return bestEntry;
}

export interface ResolveDishImageInput {
  dishId?: string | null;
  slug?: string | null;
  name?: string | null;
  category?: string | null;
  imageUrl?: string | null;
}

export function resolveDishImage({
  name,
  slug,
  category,
  imageUrl,
}: ResolveDishImageInput): string {
  const rawName = name ?? slug ?? "";
  const normalizedName = normalizeDishName(rawName);
  const cacheKey = `${normalizedName}::${(category ?? "").toLowerCase().trim()}`;
  const cached = CLIENT_MEDIA_CACHE.get(cacheKey);
  if (cached) return cached;

  const tokenList = normalizedName ? normalizedName.split(" ") : [];
  const tokens = new Set(tokenList);
  const hasMeatToken = tokenList.some((t) => MEAT_TOKENS.has(t));
  const hasTiffinOrRiceToken = tokenList.some((t) => SOUTH_INDIAN_TIFFIN_RICE_TOKENS.has(t));

  const matched = scoreAliasMatch(
    normalizedName,
    tokens,
    hasMeatToken,
    hasTiffinOrRiceToken
  );

  let resolved = DEFAULT_DISH_FALLBACK;
  if (matched) {
    resolved = matched.imageUrl;
  } else if (hasMeatToken) {
    resolved = "/dishes/chettinad-chicken.webp";
  } else if (hasTiffinOrRiceToken) {
    resolved = DEFAULT_DISH_FALLBACK;
  } else if (isAllowlistedDishImageUrl(imageUrl)) {
    resolved = imageUrl;
  }

  if (cacheKey !== "::") {
    CLIENT_MEDIA_CACHE.set(cacheKey, resolved);
  }
  return resolved;
}

export function resolveDishCategoryFallback(input: {
  category?: string | null;
  name?: string | null;
  slug?: string | null;
}): string {
  const rawName = input.name ?? input.slug ?? "";
  const normalizedName = normalizeDishName(rawName);
  const tokenList = normalizedName ? normalizedName.split(" ") : [];
  const hasMeatToken = tokenList.some((t) => MEAT_TOKENS.has(t));
  const hasTiffinOrRiceToken = tokenList.some((t) => SOUTH_INDIAN_TIFFIN_RICE_TOKENS.has(t));
  if (hasMeatToken) return "/dishes/chettinad-chicken.webp";
  if (hasTiffinOrRiceToken) return DEFAULT_DISH_FALLBACK;
  return DEFAULT_DISH_FALLBACK;
}
