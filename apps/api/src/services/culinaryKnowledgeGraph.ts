/**
 * Culinary-Nutrition Knowledge Graph (Ontology)
 * Maps user nutritional & culinary goals to:
 *   1. Target dish categories & semantic tags
 *   2. Preferred hotel/restaurant cuisine affinities
 *   3. Macro scoring weights
 */

export type NutritionGoal =
  | "high-protein"
  | "low-calorie"
  | "high-veggie"
  | "high-fiber"
  | "rich-carbs"
  | "high-sugar"
  | "low-sugar"
  | "low-carb";

export interface KnowledgeGraphNode {
  goal: NutritionGoal;
  triggerPatterns: RegExp[];
  preferredCategories: string[];
  preferredTags: string[];
  preferredHotelCuisines: string[];
}

export const CULINARY_KNOWLEDGE_GRAPH: Record<NutritionGoal, KnowledgeGraphNode> = {
  "high-protein": {
    goal: "high-protein",
    triggerPatterns: [/\b(high[\s-]?protein|protein[\s-]?rich|protein|muscle|gym)\b/i],
    preferredCategories: ["egg", "chicken", "seafood", "paneer", "dal-lentils", "bowl"],
    preferredTags: ["high-protein", "grilled", "boiled"],
    preferredHotelCuisines: ["tandoor", "grill", "chettinad", "malabar", "coastal", "north indian", "healthy"],
  },
  "low-calorie": {
    goal: "low-calorie",
    triggerPatterns: [/\b(low[\s-]?cal|low[\s-]?calorie|low[\s-]?calories|light|lean|diet)\b/i],
    preferredCategories: ["veggie", "bowl", "dal-lentils", "egg", "tiffin"],
    preferredTags: ["low-calorie", "boiled", "grilled", "high-fiber"],
    preferredHotelCuisines: ["sattvic", "healthy", "south indian", "tiffin", "bowl"],
  },
  "high-veggie": {
    goal: "high-veggie",
    triggerPatterns: [
      /\b(high[\s-]?veg(?:gie|gies|etable|etables)?|veggies|vegetables|greens|salad|plant[\s-]?based|kai\s*kari)\b/i,
    ],
    preferredCategories: ["veggie", "bowl", "dal-lentils"],
    preferredTags: ["high-veggie", "high-fiber", "veg"],
    preferredHotelCuisines: ["sattvic", "vegetarian", "healthy", "south indian", "udupi", "bowl"],
  },
  "high-fiber": {
    goal: "high-fiber",
    triggerPatterns: [/\b(high[\s-]?fiber|fiber|fibre|roughage|gut[\s-]?friendly)\b/i],
    preferredCategories: ["veggie", "dal-lentils", "bowl"],
    preferredTags: ["high-fiber", "high-veggie"],
    preferredHotelCuisines: ["sattvic", "vegetarian", "healthy", "south indian"],
  },
  "rich-carbs": {
    goal: "rich-carbs",
    triggerPatterns: [/\b(rich[\s-]?carb(?:s|o|ohydrate|ohydrates)?|high[\s-]?carb(?:s|o)?|carbo|carbs|energy|heavy[\s-]?meal)\b/i],
    preferredCategories: ["rice", "tiffin", "dessert"],
    preferredTags: ["rich-carbs"],
    preferredHotelCuisines: ["biryani", "mughlai", "hyderabadi", "south indian", "north indian"],
  },
  "high-sugar": {
    goal: "high-sugar",
    triggerPatterns: [/\b(sugar[\s-]?content|high[\s-]?sugar|sweet|sweets|dessert|desserts|mithai|sugary)\b/i],
    preferredCategories: ["dessert", "beverage"],
    preferredTags: ["high-sugar"],
    preferredHotelCuisines: ["mithai", "sweets", "dessert", "bakery", "north indian", "bengali"],
  },
  "low-sugar": {
    goal: "low-sugar",
    triggerPatterns: [/\b(low[\s-]?sugar|no[\s-]?sugar|sugar[\s-]?free|diabetic[\s-]?friendly)\b/i],
    preferredCategories: ["veggie", "dal-lentils", "egg", "chicken", "tiffin"],
    preferredTags: ["low-sugar", "high-fiber", "high-protein"],
    preferredHotelCuisines: ["sattvic", "healthy", "south indian", "tandoor", "grill"],
  },
  "low-carb": {
    goal: "low-carb",
    triggerPatterns: [/\b(low[\s-]?carb(?:s|o)?|keto|no[\s-]?carb)\b/i],
    preferredCategories: ["egg", "chicken", "seafood", "paneer", "veggie"],
    preferredTags: ["low-carb", "high-protein", "grilled"],
    preferredHotelCuisines: ["tandoor", "grill", "coastal", "sattvic", "healthy"],
  },
};

export function extractKnowledgeGraphGoals(message: string): NutritionGoal[] {
  const goals: NutritionGoal[] = [];
  for (const node of Object.values(CULINARY_KNOWLEDGE_GRAPH)) {
    if (node.triggerPatterns.some((re) => re.test(message))) {
      goals.push(node.goal);
    }
  }
  return goals;
}

export function computeHotelAffinityScore(params: {
  restaurantName: string;
  restaurantCuisine: string;
  restaurantDescription: string;
  goals: NutritionGoal[];
  keywords: string[];
}): number {
  const restText = `${params.restaurantName} ${params.restaurantCuisine} ${params.restaurantDescription}`.toLowerCase();
  let score = 4; // baseline for open kitchen in target city

  for (const goal of params.goals) {
    const node = CULINARY_KNOWLEDGE_GRAPH[goal];
    if (node.preferredHotelCuisines.some((c) => restText.includes(c))) {
      score += 8;
    }
  }

  for (const kw of params.keywords) {
    if (restText.includes(kw)) {
      score += 5;
    }
  }

  return Math.min(20, score);
}
