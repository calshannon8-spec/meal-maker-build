import recipesData from "../../recipes.json";
import type { DietOption, EquipmentType, Recipe, RecipeIngredient } from "../types.ts";

export const RECIPES: Recipe[] = recipesData as Recipe[];

export const RECIPES_BY_ID: Record<string, Recipe> = Object.fromEntries(
  RECIPES.map((recipe) => [recipe.id, recipe])
);

export function getRecipeById(id: string): Recipe | undefined {
  return RECIPES_BY_ID[id];
}

export function filterRecipesByProfile(
  diet: DietOption,
  unavailableEquipment: EquipmentType[]
): Recipe[] {
  const blocked = new Set(unavailableEquipment);
  return RECIPES.filter((recipe) => {
    if (diet !== "none" && !recipe.diet.suitable_for.includes(diet)) {
      return false;
    }
    for (const eq of recipe.equipment) {
      if (blocked.has(eq)) {
        return false;
      }
    }
    return true;
  });
}

const FLAVOUR_CHIP_TAGS: Record<string, readonly string[]> = {
  Savoury: ["savoury"],
  "Soy & garlic": ["soy", "garlic"],
  "Spicy & smoky": ["spicy", "smoky"],
  "Tex-Mex & cheesy": ["tex-mex", "taco spices", "cheesy", "lime"],
  "Lemon & herbs": ["lemon", "herbs"],
  Nutty: ["nutty"],
  "Sweet & berry": ["sweet", "berry"],
  "Tangy & fresh": ["tangy", "crunchy", "lime"],
  Tomato: ["tomato"],
};

function countFlavourMatches(recipe: Recipe, selectedFlavours: string[]): number {
  if (selectedFlavours.length === 0) return 0;
  const recipeTags = recipe.flavour_tags.map((t) => t.toLowerCase());
  let matches = 0;

  for (const chip of selectedFlavours) {
    const keywords = FLAVOUR_CHIP_TAGS[chip] ?? [chip.toLowerCase()];
    const matched = keywords.some((kw) =>
      recipeTags.some((tag) => tag.includes(kw))
    );
    if (matched) {
      matches += 1;
    }
  }

  return matches;
}

export function filterAndRankRecipes(
  diet: DietOption,
  unavailableEquipment: EquipmentType[],
  timeMinutes: number | null,
  flavours: string[]
): {
  recipes: Recipe[];
  shortestCompatibleMinutes: number | null;
  profileMatchCount: number;
} {
  const baseCompatible = filterRecipesByProfile(diet, unavailableEquipment);

  const shortestCompatibleMinutes =
    baseCompatible.length > 0
      ? Math.min(...baseCompatible.map((r) => r.estimated_time_minutes))
      : null;

  const withinTime =
    timeMinutes !== null
      ? baseCompatible.filter((r) => r.estimated_time_minutes <= timeMinutes)
      : baseCompatible;

  if (flavours.length === 0) {
    return {
      recipes: withinTime,
      shortestCompatibleMinutes,
      profileMatchCount: baseCompatible.length,
    };
  }

  const scored = withinTime
    .map((recipe, originalIndex) => ({
      recipe,
      flavourHits: countFlavourMatches(recipe, flavours),
      originalIndex,
    }))
    .filter((entry) => entry.flavourHits > 0)
    .sort((a, b) => {
      if (b.flavourHits !== a.flavourHits) return b.flavourHits - a.flavourHits;
      if (
        a.recipe.estimated_time_minutes !== b.recipe.estimated_time_minutes
      ) {
        return (
          a.recipe.estimated_time_minutes - b.recipe.estimated_time_minutes
        );
      }
      return a.originalIndex - b.originalIndex;
    });

  return {
    recipes: scored.map((entry) => entry.recipe),
    shortestCompatibleMinutes,
    profileMatchCount: baseCompatible.length,
  };
}

const FRACTION_MAP: Array<[number, string]> = [
  [0.125, "⅛"],
  [0.25, "¼"],
  [1 / 3, "⅓"],
  [0.375, "⅜"],
  [0.5, "½"],
  [0.625, "⅝"],
  [2 / 3, "⅔"],
  [0.75, "¾"],
  [0.875, "⅞"],
];

/**
 * Formats a scaled ingredient amount cleanly in application code.
 * Uses culinary fractions for small spoon/cup/count measures and clean
 * rounded numbers for metric weights (g, ml).
 */
export function formatScaledAmount(
  amount: number | null,
  unit: string,
  baseServings: number,
  targetServings: number
): string {
  if (amount === null) {
    return unit ? unit : "";
  }

  const ratio = targetServings / Math.max(1, baseServings);
  const scaled = amount * ratio;
  const normalizedUnit = unit.trim().toLowerCase();

  const isMetricWeight =
    normalizedUnit === "g" || normalizedUnit === "ml" || normalizedUnit === "kg";

  let formattedNum: string;
  if (isMetricWeight) {
    if (scaled >= 10) {
      formattedNum = String(Math.round(scaled));
    } else {
      const rounded = Math.round(scaled * 2) / 2;
      formattedNum = Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
    }
  } else {
    const whole = Math.floor(scaled + 1e-6);
    const remainder = scaled - whole;

    if (remainder < 0.06) {
      formattedNum = String(Math.max(0, whole));
    } else if (remainder > 0.94) {
      formattedNum = String(whole + 1);
    } else {
      let bestFraction: string | null = null;
      let bestDiff = 0.055;
      for (const [val, symbol] of FRACTION_MAP) {
        const diff = Math.abs(remainder - val);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestFraction = symbol;
        }
      }

      if (bestFraction) {
        formattedNum = whole > 0 ? `${whole}${bestFraction}` : bestFraction;
      } else {
        const rounded = Math.round(scaled * 10) / 10;
        formattedNum = Number.isInteger(rounded) ? String(rounded) : String(rounded);
      }
    }
  }

  if (!unit) {
    return formattedNum;
  }

  // Pluralise simple cup unit cleanly when scaled
  if (normalizedUnit === "cup" || normalizedUnit === "cups") {
    const pluralUnit = scaled > 1.01 ? "cups" : "cup";
    return `${formattedNum} ${pluralUnit}`;
  }

  return `${formattedNum} ${unit}`;
}

export function formatIngredientLine(
  ingredient: RecipeIngredient,
  baseServings: number,
  targetServings: number
): { measure: string; name: string; note?: string } {
  const measure = formatScaledAmount(
    ingredient.amount,
    ingredient.unit,
    baseServings,
    targetServings
  );
  return {
    measure,
    name: ingredient.name,
    note: ingredient.note,
  };
}
