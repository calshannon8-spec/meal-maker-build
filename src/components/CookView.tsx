import { useEffect, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  BookmarkCheck,
  Check,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { Recipe } from "../types.ts";
import { formatIngredientLine } from "../utils/recipes.ts";
import { RecipeThumbnail } from "./RecipeThumbnail.tsx";

interface CookViewProps {
  recipe: Recipe;
  backLabel: string;
  isSaved: boolean;
  onBack: () => void;
  onToggleSave: (recipeId: string) => void;
}

const MIN_SERVINGS = 1;
const MAX_SERVINGS = 8;

export function CookView({
  recipe,
  backLabel,
  isSaved,
  onBack,
  onToggleSave,
}: CookViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const [servings, setServings] = useState<number>(recipe.base_servings);
  const [checkedIngredients, setCheckedIngredients] = useState<Set<number>>(
    () => new Set()
  );
  const [completedSteps, setCompletedSteps] = useState<Set<number>>(
    () => new Set()
  );

  // Reset servings and check states whenever a different recipe is opened
  useEffect(() => {
    setServings(recipe.base_servings);
    setCheckedIngredients(new Set());
    setCompletedSteps(new Set());
  }, [recipe.id, recipe.base_servings]);

  const toggleIngredient = (idx: number) => {
    setCheckedIngredients((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  const toggleStep = (idx: number) => {
    setCompletedSteps((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  };

  const nutrition = recipe.estimated_nutrition_per_serving;
  const isScaled = servings !== recipe.base_servings;

  return (
    <article className="mx-auto w-full max-w-4xl py-8 sm:py-10">
      {/* Top action bar */}
      <div className="mb-6 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg bg-white pr-4 pl-3.5 py-2 text-sm font-medium text-zinc-800 shadow-control select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out hover:bg-zinc-50 hover:text-zinc-900 hover:shadow-control-hover active:scale-[0.96]"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {backLabel}
        </button>

        <button
          type="button"
          onClick={() => onToggleSave(recipe.id)}
          aria-pressed={isSaved}
          className={`inline-flex min-h-[44px] min-w-[96px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg pr-4 pl-3.5 py-2 text-sm font-medium select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out active:scale-[0.96] ${
            isSaved
              ? "bg-accent-soft text-accent shadow-selected"
              : "bg-white text-zinc-800 shadow-control hover:bg-zinc-50 hover:shadow-control-hover"
          }`}
        >
          <span
            aria-hidden="true"
            className="relative flex h-4 w-4 items-center justify-center"
          >
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span
                key={isSaved ? "saved" : "save"}
                initial={
                  prefersReducedMotion
                    ? false
                    : { scale: 0.3, opacity: 0, filter: "blur(3px)" }
                }
                animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
                exit={{ scale: 0.3, opacity: 0, filter: "blur(3px)" }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { type: "spring", duration: 0.35, bounce: 0 }
                }
                className="flex items-center justify-center"
              >
                {isSaved ? (
                  <BookmarkCheck className="h-4 w-4" />
                ) : (
                  <Bookmark className="h-4 w-4" />
                )}
              </motion.span>
            </AnimatePresence>
          </span>
          <span>{isSaved ? "Saved" : "Save"}</span>
        </button>
      </div>

      {/* Recipe header */}
      <header className="border-b-hairline grid grid-cols-1 gap-6 pb-8 md:grid-cols-12 md:items-start md:gap-8">
        <div className="overflow-hidden rounded-xl shadow-raised md:col-span-5">
          <RecipeThumbnail recipe={recipe} priority />
        </div>

        <div className="md:col-span-7">
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-zinc-500 tabular-nums">
            <span className="font-semibold text-zinc-800">
              {recipe.estimated_time_minutes}&nbsp;min
            </span>
            <span aria-hidden="true">·</span>
            <span>{recipe.equipment_label}</span>
            <span aria-hidden="true">·</span>
            <span>{recipe.serving_temperature_label}</span>
            <span aria-hidden="true">·</span>
            <span>{recipe.diet.label}</span>
          </div>

          <h1 className="mt-2 text-2xl leading-[1.15] font-bold tracking-tight text-zinc-900 sm:text-3xl">
            {recipe.name}
          </h1>

          {recipe.diet.conditional_note && (
            <p className="mt-3 max-w-[65ch] text-sm text-zinc-700">
              {recipe.diet.conditional_note}
            </p>
          )}

          {recipe.prepared_ingredient_assumptions.length > 0 && (
            <div className="mt-4 rounded-lg bg-zinc-50/80 px-3.5 py-2.5 text-xs leading-relaxed text-zinc-700 ring-1 ring-black/[0.06]">
              <span className="font-semibold text-zinc-900">
                Prepared-ingredient note:{" "}
              </span>
              {recipe.prepared_ingredient_assumptions.join(" ")}
            </div>
          )}

          <p className="mt-3 max-w-[65ch] text-xs text-zinc-500">
            Dietary labels depend on the exact products you use. Always check
            ingredient packaging for allergens.
          </p>
        </div>
      </header>

      {/* Main cooking workspace: Ingredients + Nutrition on left, Steps on right */}
      <div className="mt-8 grid grid-cols-1 gap-10 lg:grid-cols-12">
        {/* Ingredients & Nutrition column */}
        <div className="lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <h2 className="text-lg font-bold tracking-tight text-zinc-900">
                Ingredients
              </h2>
              {checkedIngredients.size > 0 && (
                <span className="font-mono text-xs text-zinc-500 tabular-nums">
                  {checkedIngredients.size}/{recipe.ingredients.length}
                </span>
              )}
            </div>

            {/* Servings scaler (computed strictly in app code) */}
            <div className="flex items-center gap-1.5">
              <div
                className="inline-flex items-center overflow-hidden rounded-lg bg-white shadow-control"
                role="group"
                aria-label="Servings"
              >
                <button
                  type="button"
                  onClick={() =>
                    setServings((s) => Math.max(MIN_SERVINGS, s - 1))
                  }
                  disabled={servings <= MIN_SERVINGS}
                  aria-label="Decrease servings"
                  className="flex h-11 w-11 items-center justify-center text-zinc-700 select-none transition-[transform,background-color,color] duration-150 ease-out hover:bg-zinc-50 hover:text-zinc-900 active:scale-[0.96] disabled:text-zinc-300 disabled:hover:bg-transparent disabled:active:scale-100"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span
                  data-testid="servings-count"
                  className="min-w-[88px] px-2 text-center font-mono text-xs font-medium text-zinc-900 tabular-nums select-none"
                >
                  {servings} {servings === 1 ? "serving" : "servings"}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setServings((s) => Math.min(MAX_SERVINGS, s + 1))
                  }
                  disabled={servings >= MAX_SERVINGS}
                  aria-label="Increase servings"
                  className="flex h-11 w-11 items-center justify-center text-zinc-700 select-none transition-[transform,background-color,color] duration-150 ease-out hover:bg-zinc-50 hover:text-zinc-900 active:scale-[0.96] disabled:text-zinc-300 disabled:hover:bg-transparent disabled:active:scale-100"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>

              {isScaled && (
                <button
                  type="button"
                  onClick={() => setServings(recipe.base_servings)}
                  title={`Reset to base ${recipe.base_servings} ${
                    recipe.base_servings === 1 ? "serving" : "servings"
                  }`}
                  className="inline-flex h-11 items-center gap-1 whitespace-nowrap rounded-lg px-2.5 text-xs font-medium text-zinc-600 select-none transition-[transform,background-color,color] duration-150 ease-out hover:bg-zinc-100 hover:text-zinc-900 active:scale-[0.96]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Reset
                </button>
              )}
            </div>
          </div>

          <ul className="border-t-hairline divide-hairline mt-4">
            {recipe.ingredients.map((ingredient, idx) => {
              const { measure, name, note } = formatIngredientLine(
                ingredient,
                recipe.base_servings,
                servings
              );
              const checked = checkedIngredients.has(idx);
              return (
                <li key={`${ingredient.name}-${idx}`}>
                  <button
                    type="button"
                    onClick={() => toggleIngredient(idx)}
                    aria-pressed={checked}
                    className="flex min-h-[44px] w-full items-start gap-3 rounded-lg px-1 py-2.5 text-left select-none transition-[background-color] duration-150 ease-out hover:bg-zinc-50/80"
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-[background-color,border-color] duration-150 ease-out ${
                        checked
                          ? "border-accent bg-accent text-white"
                          : "border-zinc-300 bg-white"
                      }`}
                    >
                      <AnimatePresence initial={false}>
                        {checked && (
                          <motion.span
                            key="check"
                            initial={
                              prefersReducedMotion
                                ? false
                                : { scale: 0.3, opacity: 0, filter: "blur(3px)" }
                            }
                            animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
                            exit={{ scale: 0.3, opacity: 0, filter: "blur(3px)" }}
                            transition={
                              prefersReducedMotion
                                ? { duration: 0 }
                                : { type: "spring", duration: 0.28, bounce: 0 }
                            }
                            className="flex items-center justify-center"
                          >
                            <Check className="h-3 w-3" strokeWidth={2.75} />
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </span>
                    <span
                      className={`text-sm leading-snug transition-[color] duration-150 ease-out ${
                        checked ? "text-zinc-400 line-through" : "text-zinc-800"
                      }`}
                    >
                      {measure && (
                        <span
                          className={`mr-1.5 font-mono text-[13px] font-medium tabular-nums ${
                            checked ? "text-zinc-400" : "text-zinc-900"
                          }`}
                        >
                          {measure}
                        </span>
                      )}
                      <span>{name}</span>
                      {note && (
                        <span className="ml-1 text-xs text-zinc-500">
                          ({note})
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Estimated nutrition per serving — intentionally unchanged when scaled */}
          <section
            aria-label="Estimated nutrition per serving"
            className="border-t-hairline mt-8 pt-6"
          >
            <h2 className="text-sm font-bold text-zinc-900">
              Estimated nutrition (per serving)
            </h2>
            <p className="mt-1 text-xs text-zinc-500">
              Approximate per single serving; values stay fixed when portions
              are scaled.
            </p>

            {nutrition ? (
              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-2">
                <div className="rounded-lg bg-zinc-50/75 px-3.5 py-2.5 ring-1 ring-black/[0.05]">
                  <dt className="text-xs text-zinc-500">Calories</dt>
                  <dd className="mt-0.5 font-mono text-base font-medium text-zinc-900 tabular-nums">
                    {nutrition.calories_kcal}&nbsp;kcal
                  </dd>
                </div>
                <div className="rounded-lg bg-zinc-50/75 px-3.5 py-2.5 ring-1 ring-black/[0.05]">
                  <dt className="text-xs text-zinc-500">Protein</dt>
                  <dd className="mt-0.5 font-mono text-base font-medium text-zinc-900 tabular-nums">
                    {nutrition.protein_g}&nbsp;g
                  </dd>
                </div>
                <div className="rounded-lg bg-zinc-50/75 px-3.5 py-2.5 ring-1 ring-black/[0.05]">
                  <dt className="text-xs text-zinc-500">Carbs</dt>
                  <dd className="mt-0.5 font-mono text-base font-medium text-zinc-900 tabular-nums">
                    {nutrition.carbs_g}&nbsp;g
                  </dd>
                </div>
                <div className="rounded-lg bg-zinc-50/75 px-3.5 py-2.5 ring-1 ring-black/[0.05]">
                  <dt className="text-xs text-zinc-500">Fat</dt>
                  <dd className="mt-0.5 font-mono text-base font-medium text-zinc-900 tabular-nums">
                    {nutrition.fat_g}&nbsp;g
                  </dd>
                </div>
              </dl>
            ) : (
              <p className="mt-3 rounded-lg bg-zinc-50/75 px-3.5 py-3 text-xs text-zinc-600 ring-1 ring-black/[0.05]">
                Estimated nutrition per serving is unavailable for this recipe.
              </p>
            )}
          </section>
        </div>

        {/* Steps column */}
        <div className="lg:col-span-7">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="text-lg font-bold tracking-tight text-zinc-900">
              Method
            </h2>
            {completedSteps.size > 0 && (
              <span className="font-mono text-xs text-zinc-500 tabular-nums">
                {completedSteps.size}/{recipe.steps.length} done
              </span>
            )}
          </div>
          <ol className="border-t-hairline mt-4 space-y-3 pt-4">
            {recipe.steps.map((stepText, idx) => {
              const done = completedSteps.has(idx);
              return (
                <li key={idx}>
                  <button
                    type="button"
                    onClick={() => toggleStep(idx)}
                    aria-pressed={done}
                    className={`flex w-full items-start gap-4 rounded-xl p-4 text-left select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out active:scale-[0.99] ${
                      done
                        ? "bg-zinc-50/85 text-zinc-400 ring-1 ring-black/[0.04]"
                        : "bg-white text-zinc-800 shadow-raised hover:shadow-raised-hover"
                    }`}
                  >
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-medium tabular-nums transition-[background-color,border-color,color] duration-150 ease-out ${
                        done
                          ? "bg-accent text-white"
                          : "border border-zinc-300 text-zinc-700"
                      }`}
                    >
                      <AnimatePresence mode="popLayout" initial={false}>
                        <motion.span
                          key={done ? "done" : "num"}
                          initial={
                            prefersReducedMotion
                              ? false
                              : { scale: 0.3, opacity: 0, filter: "blur(3px)" }
                          }
                          animate={{ scale: 1, opacity: 1, filter: "blur(0px)" }}
                          exit={{ scale: 0.3, opacity: 0, filter: "blur(3px)" }}
                          transition={
                            prefersReducedMotion
                              ? { duration: 0 }
                              : { type: "spring", duration: 0.28, bounce: 0 }
                          }
                          className="flex items-center justify-center"
                        >
                          {done ? (
                            <Check className="h-3.5 w-3.5" strokeWidth={2.75} />
                          ) : (
                            idx + 1
                          )}
                        </motion.span>
                      </AnimatePresence>
                    </span>
                    <span
                      className={`max-w-[65ch] text-[15px] leading-relaxed ${
                        done ? "line-through" : ""
                      }`}
                    >
                      {stepText}
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </article>
  );
}
