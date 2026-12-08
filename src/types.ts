export type DietOption =
  | "none"
  | "vegetarian"
  | "vegan"
  | "pescatarian"
  | "no_red_meat";

export type EquipmentType = "stovetop" | "oven" | "microwave" | "no_cook";

export interface RecipeDietInfo {
  category: "meat" | "fish" | "vegetarian" | "vegan";
  contains: string[];
  suitable_for: string[];
  label: string;
  conditional_note: string | null;
}

export interface RecipeIngredient {
  name: string;
  amount: number | null;
  unit: string;
  note?: string;
}

export interface NutritionEstimate {
  calories_kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface Recipe {
  id: string;
  name: string;
  estimated_time_minutes: number;
  diet: RecipeDietInfo;
  flavour_tags: string[];
  equipment: EquipmentType[];
  equipment_label: string;
  serving_temperature: "hot" | "cold";
  serving_temperature_label: string;
  base_servings: number;
  prepared_ingredient_assumptions: string[];
  image: string | null;
  ingredients: RecipeIngredient[];
  steps: string[];
  estimated_nutrition_per_serving: NutritionEstimate | null;
}

export interface TastePreferences {
  diet: DietOption;
  timeMinutes: number | null;
  flavours: string[];
  unavailableEquipment: EquipmentType[];
  notes: string;
}

export interface SavedProfile {
  diet: DietOption;
  unavailableEquipment: EquipmentType[];
}

export interface FollowUpTurn {
  assistantMessage: string;
  userReply: string;
}

export type RecommendationStatus =
  | "match"
  | "near_match"
  | "no_match"
  | "needs_clarification"
  | "out_of_scope"
  | "recipe_info";

export interface RecommendationItem {
  recipe_id: string;
  reason: string;
}

export interface RecommendationResponse {
  status: RecommendationStatus;
  recommendations: RecommendationItem[];
  message: string | null;
  effectiveTimeMinutes?: number | null;
}

export interface ChatTurn {
  id: string;
  userMessage: string;
  response: RecommendationResponse | null;
  error: string | null;
  isLoading: boolean;
}
