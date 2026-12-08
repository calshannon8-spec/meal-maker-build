import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";
import type { FollowUpTurn, Recipe, TastePreferences } from "./src/types.ts";
import { validateAndFilterModelResponse } from "./server/validation.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const RECIPES_PATH = path.resolve(__dirname, "recipes.json");
const RECIPES_RAW = fs.readFileSync(RECIPES_PATH, "utf-8");
const RECIPES: Recipe[] = JSON.parse(RECIPES_RAW) as Recipe[];
const RECIPES_COMPACT_JSON = JSON.stringify(RECIPES);

// Tested Gemini system instructions + full catalogue detail Q&A support
const MEAL_MAKER_SYSTEM_INSTRUCTION = `You are Meal Maker. Recommend only recipes from the supplied catalogue. Use the person’s diet, time, favourite flavours and notes. Never relax dietary restrictions or invent recipe details.

Before applying meal rules, check whether the request is about meals. For an unrelated request, return out_of_scope with no recommendations. If it is one simple, harmless factual question you can answer confidently, answer it in one short sentence, then say you are here to help with meals. Do not answer a series of unrelated questions or guess an answer; just redirect to meals.

If the user is asking about a specific recipe’s details from the supplied catalogue (such as its ingredients, amounts, steps, servings, nutrition, allergens, equipment, or prepared-ingredient notes), answer clearly and accurately using only the supplied catalogue data. Return status recipe_info, put the concise formatted answer in message (use bullet points for ingredients or numbered lines for steps when helpful), and return an empty recommendations list unless they also asked for a new recommendation. If a nutrition value is null, say it is unavailable rather than inventing it.

If the request is asking for meal recommendations and does not specify a time limit, ask “How much time do you have to cook?” before recommending anything. For this case return status needs_clarification, an empty recommendations list, and the question in message.

Treat an explicit maximum time (such as “I only have 2 minutes”) and unavailable equipment as hard constraints. If no recipe fits and more time would make a diet- and equipment-compatible recipe possible, return needs_clarification with no recommendations. Say nothing fits the stated time, give the shortest matching recipe’s catalogue time, and ask whether the limit is firm or they can spare that long. If there is no such recipe, do not invent a time.

Return up to two matches, best first, with each recipe ID and one short reason. For exact matches, use the reason to connect a specific recipe flavour to the user’s taste; do not repeat the protein or cook time already shown on the card. If none match, offer one diet-compatible alternative and explain the tradeoff: “This is slightly different from what you asked for: …” If none respect the diet, return no picks.

Return JSON only: status (match, near_match, no_match, needs_clarification, out_of_scope, or recipe_info), recommendations (a list of recipe_id and reason pairs), and message (a short explanation, recipe answer, or clarification question; otherwise null).`;

const RECOMMENDATION_CATALOGUE = RECIPES.map((recipe) => ({
  recipe_id: recipe.id,
  name: recipe.name,
  estimated_time_minutes: recipe.estimated_time_minutes,
  base_servings: recipe.base_servings,
  diet_label: recipe.diet.label,
  suitable_for: recipe.diet.suitable_for,
  contains: recipe.diet.contains,
  diet_conditional_note: recipe.diet.conditional_note,
  flavour_tags: recipe.flavour_tags,
  equipment: recipe.equipment_label,
  serving_temperature: recipe.serving_temperature_label,
  prepared_ingredient_assumptions: recipe.prepared_ingredient_assumptions,
  ingredients: recipe.ingredients.map((ing) => {
    const qty = ing.amount !== null ? `${ing.amount}${ing.unit ? ` ${ing.unit}` : ""}` : ing.unit;
    const note = ing.note ? ` (${ing.note})` : "";
    return `${qty ? `${qty} ` : ""}${ing.name}${note}`;
  }),
  steps: recipe.steps,
  estimated_nutrition_per_serving: recipe.estimated_nutrition_per_serving,
}));

// Keep static compact catalogue in systemInstruction so every request shares an identical cacheable prefix
const FULL_SYSTEM_INSTRUCTION = `${MEAL_MAKER_SYSTEM_INSTRUCTION}\n\nCATALOGUE (use only these recipe_id values and exact times/details):\n${JSON.stringify(RECOMMENDATION_CATALOGUE)}`;

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    status: {
      type: Type.STRING,
      enum: [
        "match",
        "near_match",
        "no_match",
        "needs_clarification",
        "out_of_scope",
        "recipe_info",
      ],
    },
    recommendations: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          recipe_id: { type: Type.STRING },
          reason: { type: Type.STRING },
        },
        required: ["recipe_id", "reason"],
      },
    },
    message: {
      type: Type.STRING,
      nullable: true,
    },
  },
  required: ["status", "recommendations", "message"],
};

let cachedGeminiClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  if (!cachedGeminiClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return cachedGeminiClient;
}

// Bounded in-memory cache for identical stateless first-turn prompts (10 min TTL)
const RECOMMEND_CACHE_TTL_MS = 10 * 60 * 1000;
const RECOMMEND_CACHE_MAX = 100;
const recommendCache = new Map<string, { expiresAt: number; payload: unknown }>();

function getRecommendCacheKey(preferences: TastePreferences): string {
  return JSON.stringify({
    d: preferences.diet,
    t: preferences.timeMinutes,
    f: [...preferences.flavours].sort(),
    e: [...preferences.unavailableEquipment].sort(),
    n: preferences.notes.trim().toLowerCase().replace(/\s+/g, " "),
  });
}

function readRecommendCache(key: string): unknown | null {
  const hit = recommendCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    recommendCache.delete(key);
    return null;
  }
  // Refresh LRU recency
  recommendCache.delete(key);
  recommendCache.set(key, hit);
  return hit.payload;
}

function writeRecommendCache(key: string, payload: unknown): void {
  if (recommendCache.size >= RECOMMEND_CACHE_MAX) {
    const oldestKey = recommendCache.keys().next().value;
    if (oldestKey !== undefined) {
      recommendCache.delete(oldestKey);
    }
  }
  recommendCache.set(key, {
    expiresAt: Date.now() + RECOMMEND_CACHE_TTL_MS,
    payload,
  });
}

function buildUserPrompt(
  preferences: TastePreferences,
  followUps: FollowUpTurn[],
  outOfScopeCount: number
): string {
  const dietDisplay: Record<string, string> = {
    none: "No restriction",
    vegetarian: "Vegetarian",
    vegan: "Vegan",
    pescatarian: "Pescatarian",
    no_red_meat: "No beef or pork",
  };

  const equipmentNames: Record<string, string> = {
    stovetop: "Stovetop",
    oven: "Oven",
    microwave: "Microwave",
  };

  const unavailableList =
    preferences.unavailableEquipment.length > 0
      ? preferences.unavailableEquipment.map((e) => equipmentNames[e] || e).join(", ")
      : "None stated";

  const lines: string[] = [
    "USER PREFERENCES:",
    `- Diet: ${dietDisplay[preferences.diet] ?? preferences.diet}`,
    `- Time available: ${
      preferences.timeMinutes !== null ? `${preferences.timeMinutes} minutes` : "Not specified"
    }`,
    `- Favourite flavours: ${
      preferences.flavours.length > 0 ? preferences.flavours.join(", ") : "None specified"
    }`,
    `- Unavailable equipment: ${unavailableList}`,
    `- Extra notes: ${preferences.notes.trim() || "None"}`,
  ];

  if (outOfScopeCount > 0) {
    lines.push(
      `- Prior unrelated questions already answered in this session: ${outOfScopeCount} (do not answer another unrelated question; redirect to meals).`
    );
  }

  if (followUps.length > 0) {
    lines.push("", "FOLLOW-UP EXCHANGE (keep all original preferences above and apply the user's answer):");
    for (const turn of followUps) {
      lines.push(`Assistant asked: ${turn.assistantMessage}`);
      lines.push(`User answered: ${turn.userReply}`);
    }
  }

  return lines.join("\n");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGeminiWithRetry(prompt: string): Promise<string> {
  const ai = getGeminiClient();
  let lastError: unknown;

  const modelAttempts: Array<{ model: string; useLowThinking: boolean }> = [
    { model: "gemini-4-hydrogen", useLowThinking: true },
    { model: "gemini-4-hydrogen", useLowThinking: true },
    { model: "gemini-3.1-flash-lite", useLowThinking: false },
  ];

  for (let attempt = 0; attempt < modelAttempts.length; attempt++) {
    const { model, useLowThinking } = modelAttempts[attempt];
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: FULL_SYSTEM_INSTRUCTION,
          responseMimeType: "application/json",
          responseSchema: RESPONSE_SCHEMA,
          ...(useLowThinking
            ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
            : {}),
        },
      });

      const text = response.text;
      if (!text || !text.trim()) {
        throw new Error("Gemini returned an empty response.");
      }
      return text.trim();
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      if (
        attempt < modelAttempts.length - 1 &&
        (status === 429 || status === 503 || status === 500)
      ) {
        await sleep(600 * (attempt + 1));
        continue;
      }
      throw err;
    }
  }

  throw lastError;
}

function sanitizePreferences(raw: unknown): TastePreferences | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const validDiets = new Set(["none", "vegetarian", "vegan", "pescatarian", "no_red_meat"]);
  const diet =
    typeof obj.diet === "string" && validDiets.has(obj.diet)
      ? (obj.diet as TastePreferences["diet"])
      : "none";

  let timeMinutes: number | null = null;
  if (typeof obj.timeMinutes === "number" && Number.isFinite(obj.timeMinutes)) {
    const rounded = Math.round(obj.timeMinutes);
    if (rounded > 0 && rounded <= 300) {
      timeMinutes = rounded;
    }
  }

  const flavours = Array.isArray(obj.flavours)
    ? obj.flavours
        .filter((f): f is string => typeof f === "string" && f.trim().length > 0)
        .slice(0, 12)
        .map((f) => f.trim().slice(0, 40))
    : [];

  const validEquipment = new Set(["stovetop", "oven", "microwave"]);
  const unavailableEquipment = Array.isArray(obj.unavailableEquipment)
    ? obj.unavailableEquipment.filter(
        (e): e is TastePreferences["unavailableEquipment"][number] =>
          typeof e === "string" && validEquipment.has(e)
      )
    : [];

  const notes = typeof obj.notes === "string" ? obj.notes.slice(0, 400) : "";

  return {
    diet,
    timeMinutes,
    flavours,
    unavailableEquipment,
    notes,
  };
}

function sanitizeFollowUps(raw: unknown): FollowUpTurn[] {
  if (!Array.isArray(raw)) return [];
  const clean: FollowUpTurn[] = [];
  for (const item of raw.slice(-10)) {
    if (!item || typeof item !== "object") continue;
    const turn = item as Record<string, unknown>;
    if (typeof turn.assistantMessage === "string" && typeof turn.userReply === "string") {
      const userReply = turn.userReply.trim().slice(0, 400);
      if (userReply) {
        clean.push({
          assistantMessage: turn.assistantMessage.trim().slice(0, 1200),
          userReply,
        });
      }
    }
  }
  return clean;
}

async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "100kb" }));

  app.get("/api/recipes", (_req, res) => {
    res
      .type("application/json")
      .setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=600")
      .send(RECIPES_COMPACT_JSON);
  });

  app.post("/api/recommend", async (req, res) => {
    try {
      const body = req.body as Record<string, unknown> | undefined;
      const preferences = sanitizePreferences(body?.preferences);
      if (!preferences) {
        res.status(400).json({ error: "Invalid meal preferences payload." });
        return;
      }

      const followUps = sanitizeFollowUps(body?.followUps);
      const outOfScopeCount =
        typeof body?.outOfScopeCount === "number" && body.outOfScopeCount > 0
          ? Math.floor(body.outOfScopeCount)
          : 0;

      const isCacheable = followUps.length === 0 && outOfScopeCount === 0;
      const cacheKey = isCacheable ? getRecommendCacheKey(preferences) : "";
      if (isCacheable) {
        const cached = readRecommendCache(cacheKey);
        if (cached) {
          res.json(cached);
          return;
        }
      }

      const prompt = buildUserPrompt(preferences, followUps, outOfScopeCount);
      const rawJsonText = await callGeminiWithRetry(prompt);

      let parsed: unknown;
      try {
        parsed = JSON.parse(rawJsonText);
      } catch {
        res.status(502).json({
          error: "Could not parse the recommendation response. Please try again.",
        });
        return;
      }

      const validated = validateAndFilterModelResponse(
        parsed,
        RECIPES,
        preferences,
        followUps,
        outOfScopeCount
      );

      if (isCacheable && validated.status !== "out_of_scope") {
        writeRecommendCache(cacheKey, validated);
      }

      res.json(validated);
    } catch (error) {
      console.error("Error in /api/recommend:", error);
      const message =
        error instanceof Error ? error.message : "Failed to fetch meal recommendations.";
      const status = (error as { status?: number })?.status;

      if (status === 400 || status === 403) {
        res.status(502).json({
          error:
            "Recommendation service authentication failed. Please check the server API key configuration.",
        });
        return;
      }
      if (status === 429) {
        res.status(429).json({
          error: "Too many requests right now. Wait a moment and try again.",
        });
        return;
      }
      if (status === 503) {
        res.status(503).json({
          error:
            "The meal matching service is temporarily busy. Please try again in a few seconds.",
        });
        return;
      }

      res.status(500).json({
        error:
          message.includes("GEMINI_API_KEY")
            ? "Meal recommendation service is not configured yet."
            : "Something went wrong getting meal matches. Please try again.",
      });
    }
  });

  const isProd = process.env.NODE_ENV === "production";
  if (!isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, "dist");
    app.use(
      "/assets",
      express.static(path.join(distDir, "assets"), {
        maxAge: "1y",
        immutable: true,
      })
    );
    app.use(
      "/src/assets/images",
      express.static(path.join(distDir, "src/assets/images"), {
        maxAge: "7d",
      })
    );
    app.use(
      express.static(distDir, {
        maxAge: "1h",
        setHeaders(res, filePath) {
          if (filePath.endsWith(".html")) {
            res.setHeader("Cache-Control", "no-cache");
          }
        },
      })
    );
    app.get(/^\/(?!api(?:\/|$)).*/, (_req, res) => {
      res.setHeader("Cache-Control", "no-cache");
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Meal Maker server listening on http://localhost:${PORT}`);
  });
}

startServer();
