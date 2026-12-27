export const DEFAULT_DISH_FALLBACK = "/dishes/default-plate.webp";

export interface DishMediaResult {
  name: string;
  normalizedName: string;
  imageKey: string;
  imageUrl: string;
  category: string;
}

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

interface AliasEntry {
  key: string;
  aliases: string[];
  category: string;
  imageUrl: string;
  isMeat?: boolean;
  isTiffinOrRice?: boolean;
}

const DISH_ALIAS_ENTRIES: AliasEntry[] = [
  {
    key: "chettinad-chicken",
    aliases: ["chettinad chicken", "chicken curry", "chicken masala", "chicken roast", "pepper chicken", "butter chicken", "chicken 65", "chicken"],
    category: "non-veg-curry",
    imageUrl: "/dishes/chettinad-chicken.webp",
    isMeat: true,
  },
  {
    key: "chicken-biryani",
    aliases: ["chicken biryani", "kozhikode chicken dum biryani", "mutton biryani", "dum biryani", "egg biryani"],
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
    category: "snack",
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
    aliases: ["masala dosa", "mysore masala dosa", "plain dosa", "ghee roast dosa", "rava dosa", "uttapam", "dosa"],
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
    aliases: ["paneer lababdar", "jain paneer lababdar", "paneer butter masala", "kadai paneer", "paneer", "dal makhani", "dal tadka", "dal", "chole", "rajma", "sabzi", "korma", "curry", "gravy"],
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
    aliases: ["chaat", "samosa", "kachori", "pani puri", "bhel puri", "papdi chaat", "roti", "naan", "paratha", "parotta", "kulcha", "chapati"],
    category: "starter",
    imageUrl: "/dishes/chaat.webp",
  },
  {
    key: "appam-egg",
    aliases: ["appam egg roast", "egg roast", "egg curry", "omelette"],
    category: "egg",
    imageUrl: "/dishes/appam-egg.webp",
  },
  {
    key: "beverage",
    aliases: ["filter coffee", "masala chai", "chai", "coffee", "lassi", "buttermilk"],
    category: "beverage",
    imageUrl: "/dishes/beverage.webp",
  },
];

const MEDIA_CACHE = new Map<string, DishMediaResult>();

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

function scoreAliasMatch(
  normalizedName: string,
  tokens: Set<string>,
  hasMeatToken: boolean,
  hasTiffinOrRiceToken: boolean
): AliasEntry | null {
  let bestEntry: AliasEntry | null = null;
  let bestScore = 0;

  for (const entry of DISH_ALIAS_ENTRIES) {
    // Cross-category guards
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

export function resolveDishMedia(name: string, cuisine?: string): DishMediaResult {
  const normalizedName = normalizeDishName(name);
  const cacheKey = `${normalizedName}::${(cuisine ?? "").toLowerCase().trim()}`;
  const cached = MEDIA_CACHE.get(cacheKey);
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

  let result: DishMediaResult;
  if (matched) {
    result = {
      name,
      normalizedName,
      imageKey: matched.key,
      imageUrl: matched.imageUrl,
      category: matched.category,
    };
  } else if (hasMeatToken) {
    // Cross-category guard: meat dishes never fall back to veg/tiffin/toast
    result = {
      name,
      normalizedName,
      imageKey: "chettinad-chicken",
      imageUrl: "/dishes/chettinad-chicken.webp",
      category: "non-veg-curry",
    };
  } else if (hasTiffinOrRiceToken) {
    // Cross-category guard: rice/tiffin dishes never fall back to unrelated meat/paneer
    result = {
      name,
      normalizedName,
      imageKey: "default-plate",
      imageUrl: DEFAULT_DISH_FALLBACK,
      category: "south-indian",
    };
  } else {
    result = {
      name,
      normalizedName,
      imageKey: "default-plate",
      imageUrl: DEFAULT_DISH_FALLBACK,
      category: cuisine?.toLowerCase() || "indian",
    };
  }

  MEDIA_CACHE.set(cacheKey, result);
  return result;
}

export function resolveDishImage(params: {
  id?: string;
  name: string;
  cuisine?: string;
}): string {
  return resolveDishMedia(params.name, params.cuisine).imageUrl;
}
