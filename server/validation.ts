import type {
  DietOption,
  EquipmentType,
  FollowUpTurn,
  Recipe,
  RecommendationItem,
  RecommendationResponse,
  RecommendationStatus,
  TastePreferences,
} from "../src/types.ts";

const VALID_STATUSES: ReadonlySet<string> = new Set([
  "match",
  "near_match",
  "no_match",
  "needs_clarification",
  "out_of_scope",
  "recipe_info",
]);

export interface ParsedConstraints {
  diet: DietOption;
  excludedIngredients: Set<string>;
  unavailableEquipment: Set<EquipmentType>;
  hardTimeCapMinutes: number | null;
  timeExplicitlyFlexible: boolean;
}

const DIET_STRICTNESS: Record<DietOption, number> = {
  none: 0,
  no_red_meat: 1,
  pescatarian: 2,
  vegetarian: 3,
  vegan: 4,
};

function stricterDiet(a: DietOption, b: DietOption): DietOption {
  return DIET_STRICTNESS[b] > DIET_STRICTNESS[a] ? b : a;
}

function extractExplicitMinutes(text: string): number | null {
  if (!text) return null;
  const trimmed = text.trim();

  // Bare number reply like "15" or "5"
  if (/^\d{1,3}$/.test(trimmed)) {
    const n = Number(trimmed);
    return n > 0 && n <= 300 ? n : null;
  }

  // Phrases like "2 minutes", "15 mins", "5 min", "10m", "half an hour", "1 hour"
  const minuteMatch = trimmed.match(
    /(?:only(?:\s+have)?|max(?:imum)?|under|within|at\s+most|about|around|have|spare|up\s+to)?\s*(\d{1,3})\s*(?:minutes?|mins?|m\b)/i
  );
  if (minuteMatch) {
    const n = Number(minuteMatch[1]);
    if (n > 0 && n <= 300) return n;
  }

  if (/\bhalf\s+(?:an\s+)?hour\b/i.test(trimmed)) {
    return 30;
  }
  const hourMatch = trimmed.match(/\b(\d(?:\.\d)?)\s*hours?\b/i);
  if (hourMatch) {
    const mins = Math.round(Number(hourMatch[1]) * 60);
    if (mins > 0 && mins <= 300) return mins;
  }

  return null;
}

function extractOfferedMinutesFromAssistant(text: string): number | null {
  const match = text.match(/(\d{1,3})\s*(?:minutes?|mins?)/i);
  if (!match) return null;
  const n = Number(match[1]);
  return n > 0 && n <= 300 ? n : null;
}

function isAffirmativeTimeReply(reply: string): boolean {
  const lower = reply.toLowerCase();
  if (/\b(no|nope|firm|strict|can'?t|cannot|don'?t have|too long)\b/.test(lower)) {
    return false;
  }
  return /\b(yes|yeah|yep|sure|ok|okay|fine|spare|can do|works|go ahead|longer)\b/.test(
    lower
  );
}

function parseTextRestrictions(
  text: string,
  excludedIngredients: Set<string>,
  unavailableEquipment: Set<EquipmentType>,
  currentDiet: DietOption
): DietOption {
  if (!text) return currentDiet;
  let diet = currentDiet;
  const lower = text.toLowerCase();

  // Diet upgrades from notes
  if (/\bvegan\b/.test(lower) && !/\bnot\s+vegan\b/.test(lower)) {
    diet = stricterDiet(diet, "vegan");
  } else if (/\bvegetarian\b/.test(lower) && !/\bnot\s+vegetarian\b/.test(lower)) {
    diet = stricterDiet(diet, "vegetarian");
  } else if (/\bpescatarian\b/.test(lower)) {
    diet = stricterDiet(diet, "pescatarian");
  } else if (/\b(no\s+meat|meatless|meat-free)\b/.test(lower)) {
    diet = stricterDiet(diet, "vegetarian");
  }

  // Ingredient exclusions from notes
  const exclusionRules: Array<[RegExp, string]> = [
    [/\b(no\s+beef|beef-free|don'?t\s+eat\s+beef)\b/i, "beef"],
    [/\b(no\s+chicken|chicken-free|don'?t\s+eat\s+chicken)\b/i, "chicken"],
    [/\b(no\s+turkey|turkey-free|don'?t\s+eat\s+turkey)\b/i, "turkey"],
    [/\b(no\s+fish|fish-free|no\s+seafood|no\s+salmon)\b/i, "fish"],
    [/\b(no\s+eggs?|egg-free|allergic\s+to\s+eggs?)\b/i, "egg"],
    [/\b(no\s+dairy|dairy-free|lactose|no\s+cheese|no\s+yogurt)\b/i, "dairy"],
    [/\b(no\s+peanuts?|peanut-free|no\s+nuts|nut-free|nut\s+allergy|peanut\s+allergy)\b/i, "peanuts"],
    [/\b(no\s+soy|soy-free|soy\s+allergy)\b/i, "soy"],
    [/\b(no\s+gluten|gluten-free|celiac|coeliac)\b/i, "gluten"],
    [/\b(no\s+sesame|sesame-free)\b/i, "sesame"],
  ];

  for (const [pattern, ingredientKey] of exclusionRules) {
    if (pattern.test(lower)) {
      excludedIngredients.add(ingredientKey);
    }
  }

  // Explicit equipment unavailability
  if (/\b(no|without|don'?t\s+have(?:\s+a|\s+an)?|broken|missing)\s+(?:a\s+|an\s+)?oven\b/i.test(lower)) {
    unavailableEquipment.add("oven");
  }
  if (/\b(no|without|don'?t\s+have(?:\s+a|\s+an)?|broken|missing)\s+(?:a\s+|an\s+)?(stovetop|stove|hob|burner|pan|cooker)\b/i.test(lower)) {
    unavailableEquipment.add("stovetop");
  }
  if (/\b(no|without|don'?t\s+have(?:\s+a|\s+an)?|broken|missing)\s+(?:a\s+|an\s+)?microwave\b/i.test(lower)) {
    unavailableEquipment.add("microwave");
  }

  // "Only have X" equipment patterns
  if (/\b(only(?:\s+have)?(?:\s+a)?\s+microwave|microwave\s+only|just\s+a\s+microwave)\b/i.test(lower)) {
    unavailableEquipment.add("stovetop");
    unavailableEquipment.add("oven");
  }
  if (/\b(only(?:\s+have)?(?:\s+a)?\s+(?:stovetop|stove|hob)|(?:stovetop|stove)\s+only)\b/i.test(lower)) {
    unavailableEquipment.add("oven");
    unavailableEquipment.add("microwave");
  }
  if (/\b(only(?:\s+have)?(?:\s+an?)?\s+oven|oven\s+only)\b/i.test(lower)) {
    unavailableEquipment.add("stovetop");
    unavailableEquipment.add("microwave");
  }
  if (/\b(no\s+kitchen|no\s+cooking\s+equipment|no\s+appliances|no-cook\s+only|no\s+cook\s+only)\b/i.test(lower)) {
    unavailableEquipment.add("stovetop");
    unavailableEquipment.add("oven");
    unavailableEquipment.add("microwave");
  }

  return diet;
}

export function extractConstraints(
  preferences: TastePreferences,
  followUps: FollowUpTurn[] = []
): ParsedConstraints {
  const excludedIngredients = new Set<string>();
  const unavailableEquipment = new Set<EquipmentType>(
    preferences.unavailableEquipment || []
  );

  let diet = parseTextRestrictions(
    preferences.notes,
    excludedIngredients,
    unavailableEquipment,
    preferences.diet
  );

  let hardTimeCapMinutes: number | null =
    typeof preferences.timeMinutes === "number" && preferences.timeMinutes > 0
      ? preferences.timeMinutes
      : null;

  let timeExplicitlyFlexible =
    /\b(no\s+time\s+limit|any\s+amount\s+of\s+time|plenty\s+of\s+time|unlimited\s+time)\b/i.test(
      preferences.notes || ""
    );

  // Check if notes specify an explicit time cap (e.g. "I only have 2 minutes")
  const notesMinutes = extractExplicitMinutes(preferences.notes || "");
  if (notesMinutes !== null) {
    if (hardTimeCapMinutes === null || notesMinutes < hardTimeCapMinutes) {
      hardTimeCapMinutes = notesMinutes;
    }
  }

  // Apply follow-up answers in chronological order while preserving original constraints
  for (const turn of followUps) {
    diet = parseTextRestrictions(
      turn.userReply,
      excludedIngredients,
      unavailableEquipment,
      diet
    );

    if (
      /\b(no\s+time\s+limit|any\s+time|plenty\s+of\s+time|doesn'?t\s+matter)\b/i.test(
        turn.userReply
      )
    ) {
      timeExplicitlyFlexible = true;
      hardTimeCapMinutes = null;
      continue;
    }

    const replyMinutes = extractExplicitMinutes(turn.userReply);
    if (replyMinutes !== null) {
      hardTimeCapMinutes = replyMinutes;
      continue;
    }

    if (isAffirmativeTimeReply(turn.userReply)) {
      const offered = extractOfferedMinutesFromAssistant(turn.assistantMessage);
      if (offered !== null) {
        hardTimeCapMinutes = offered;
      }
    }
  }

  return {
    diet,
    excludedIngredients,
    unavailableEquipment,
    hardTimeCapMinutes,
    timeExplicitlyFlexible,
  };
}

export function recipeMatchesDietAndEquipment(
  recipe: Recipe,
  constraints: ParsedConstraints
): boolean {
  // Check structured diet suitability
  if (constraints.diet !== "none") {
    if (!recipe.diet.suitable_for.includes(constraints.diet)) {
      return false;
    }
  }

  // Check explicitly excluded ingredients
  for (const excluded of constraints.excludedIngredients) {
    if (recipe.diet.contains.includes(excluded)) {
      return false;
    }
  }

  // Check unavailable equipment (no_cook never requires an appliance)
  for (const reqEquip of recipe.equipment) {
    if (reqEquip !== "no_cook" && constraints.unavailableEquipment.has(reqEquip)) {
      return false;
    }
  }

  return true;
}

export function recipeMatchesAllConstraints(
  recipe: Recipe,
  constraints: ParsedConstraints
): boolean {
  if (!recipeMatchesDietAndEquipment(recipe, constraints)) {
    return false;
  }

  if (
    constraints.hardTimeCapMinutes !== null &&
    recipe.estimated_time_minutes > constraints.hardTimeCapMinutes
  ) {
    return false;
  }

  return true;
}

export function validateAndFilterModelResponse(
  rawParsed: unknown,
  catalogue: Recipe[],
  preferences: TastePreferences,
  followUps: FollowUpTurn[],
  outOfScopeCount: number
): RecommendationResponse {
  const recipesById = new Map<string, Recipe>(catalogue.map((r) => [r.id, r]));
  const constraints = extractConstraints(preferences, followUps);

  if (!rawParsed || typeof rawParsed !== "object") {
    throw new Error("Model response was not a valid JSON object.");
  }

  const obj = rawParsed as Record<string, unknown>;
  const rawStatus = typeof obj.status === "string" ? obj.status : "";
  if (!VALID_STATUSES.has(rawStatus)) {
    throw new Error(`Model returned invalid status: ${String(obj.status)}`);
  }

  let status = rawStatus as RecommendationStatus;
  let message: string | null =
    typeof obj.message === "string" && obj.message.trim().length > 0
      ? obj.message.trim()
      : null;

  // Enforce unrelated Q&A limit: do not answer a series of unrelated questions
  if (status === "out_of_scope") {
    if (outOfScopeCount >= 1) {
      return {
        status: "out_of_scope",
        recommendations: [],
        message:
          "I’m here to help with meals. Tell me your diet, how much time you have, or flavours you’re in the mood for.",
        effectiveTimeMinutes: constraints.hardTimeCapMinutes,
      };
    }
    return {
      status: "out_of_scope",
      recommendations: [],
      message:
        message ??
        "I’m here to help with meals. Tell me what you feel like cooking and how much time you have.",
      effectiveTimeMinutes: constraints.hardTimeCapMinutes,
    };
  }

  // Allow direct answers about a specific catalogue recipe (ingredients, steps, nutrition, allergens)
  if (status === "recipe_info") {
    const rawInfoRecs = Array.isArray(obj.recommendations)
      ? obj.recommendations
      : [];
    const infoRecs: RecommendationItem[] = [];
    const seenInfoIds = new Set<string>();
    for (const item of rawInfoRecs) {
      if (!item || typeof item !== "object") continue;
      const rec = item as Record<string, unknown>;
      const recipeId =
        typeof rec.recipe_id === "string" ? rec.recipe_id.trim() : "";
      const reason = typeof rec.reason === "string" ? rec.reason.trim() : "";
      if (!recipeId || seenInfoIds.has(recipeId)) continue;
      const recipe = recipesById.get(recipeId);
      if (!recipe || !recipeMatchesDietAndEquipment(recipe, constraints)) continue;
      seenInfoIds.add(recipeId);
      infoRecs.push({
        recipe_id: recipeId,
        reason:
          reason ||
          `From the catalogue (${recipe.estimated_time_minutes} min, ${recipe.equipment_label}).`,
      });
      if (infoRecs.length >= 2) break;
    }

    return {
      status: "recipe_info",
      recommendations: infoRecs,
      message:
        message ??
        "Here are the details from the recipe catalogue.",
      effectiveTimeMinutes: constraints.hardTimeCapMinutes,
    };
  }

  // Guardrail: if no time limit was provided anywhere and the request is about meals, ask for time first
  if (
    constraints.hardTimeCapMinutes === null &&
    !constraints.timeExplicitlyFlexible &&
    status !== "needs_clarification" &&
    status !== "no_match"
  ) {
    return {
      status: "needs_clarification",
      recommendations: [],
      message: "How much time do you have to cook?",
      effectiveTimeMinutes: null,
    };
  }

  const rawRecs = Array.isArray(obj.recommendations) ? obj.recommendations : [];
  const seenIds = new Set<string>();
  const filteredRecs: RecommendationItem[] = [];

  for (const item of rawRecs) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const recipeId = typeof rec.recipe_id === "string" ? rec.recipe_id.trim() : "";
    const reason = typeof rec.reason === "string" ? rec.reason.trim() : "";

    if (!recipeId || seenIds.has(recipeId)) continue;
    const recipe = recipesById.get(recipeId);
    if (!recipe) continue; // Reject unknown recipe IDs

    // Filter any result violating explicitly stated dietary, equipment, or hard time constraints
    if (!recipeMatchesAllConstraints(recipe, constraints)) {
      continue;
    }

    seenIds.add(recipeId);
    filteredRecs.push({
      recipe_id: recipeId,
      reason: reason || `Fits your ${recipe.flavour_tags.slice(0, 2).join(" and ")} taste.`,
    });

    if (filteredRecs.length >= 2) break;
  }

  // If status is needs_clarification or no_match, always keep recommendations empty
  if (status === "needs_clarification") {
    return {
      status: "needs_clarification",
      recommendations: [],
      message: message ?? "How much time do you have to cook?",
      effectiveTimeMinutes: constraints.hardTimeCapMinutes,
    };
  }

  if (status === "no_match") {
    return {
      status: "no_match",
      recommendations: [],
      message:
        message ??
        "No recipes in the catalogue match your current dietary, time, and equipment requirements.",
      effectiveTimeMinutes: constraints.hardTimeCapMinutes,
    };
  }

  // If recommendations were expected (match / near_match) but all were rejected by validation/filtering
  if (filteredRecs.length === 0) {
    const dietEquipMatches = catalogue
      .filter((r) => recipeMatchesDietAndEquipment(r, constraints))
      .sort((a, b) => a.estimated_time_minutes - b.estimated_time_minutes);

    const lastReply = followUps.length > 0 ? followUps[followUps.length - 1].userReply : "";
    const userConfirmedFirmLimit = /\b(firm|strict|no\b|nope|can'?t|cannot|too long)\b/i.test(
      lastReply
    );

    if (
      constraints.hardTimeCapMinutes !== null &&
      dietEquipMatches.length > 0 &&
      !userConfirmedFirmLimit
    ) {
      const shortest = dietEquipMatches[0];
      if (shortest.estimated_time_minutes > constraints.hardTimeCapMinutes) {
        return {
          status: "needs_clarification",
          recommendations: [],
          message: `Nothing in the catalogue fits your ${constraints.hardTimeCapMinutes}-minute limit. The shortest compatible recipe takes ${shortest.estimated_time_minutes} minutes — is your time limit firm, or can you spare ${shortest.estimated_time_minutes} minutes?`,
          effectiveTimeMinutes: constraints.hardTimeCapMinutes,
        };
      }
    }

    return {
      status: "no_match",
      recommendations: [],
      message:
        "No recipes in the catalogue satisfy all of your dietary, equipment, and time constraints.",
      effectiveTimeMinutes: constraints.hardTimeCapMinutes,
    };
  }

  // Ensure near_match keeps a clear message if present
  if (status === "near_match" && !message) {
    message =
      "This is slightly different from what you asked for, but it fits your diet, equipment, and time limit.";
  }

  return {
    status,
    recommendations: filteredRecs,
    message,
    effectiveTimeMinutes: constraints.hardTimeCapMinutes,
  };
}
