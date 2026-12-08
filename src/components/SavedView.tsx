import { useEffect, useState } from "react";
import { ChefHat, RotateCcw, Trash2 } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import type { Recipe } from "../types.ts";
import { getRecipeById } from "../utils/recipes.ts";
import { MealMakerIcon } from "./MealMakerIcon.tsx";
import { RecipeThumbnail } from "./RecipeThumbnail.tsx";

interface SavedViewProps {
  savedIds: string[];
  onCook: (recipe: Recipe) => void;
  onRemove: (recipeId: string) => void;
  onRestore: (recipeId: string, index: number) => void;
  onGoToSetup: () => void;
}

interface PendingUndo {
  recipe: Recipe;
  index: number;
}

const UNDO_TOAST_MS = 4500;

export function SavedView({
  savedIds,
  onCook,
  onRemove,
  onRestore,
  onGoToSetup,
}: SavedViewProps) {
  const prefersReducedMotion = useReducedMotion();
  const [pendingUndo, setPendingUndo] = useState<PendingUndo | null>(null);

  const savedRecipes = savedIds
    .map((id) => getRecipeById(id))
    .filter((recipe): recipe is Recipe => recipe !== undefined);

  useEffect(() => {
    if (!pendingUndo) return;

    let remainingMs = UNDO_TOAST_MS;
    let startedAt = Date.now();
    let timerId: number | null = null;

    const startTimer = () => {
      startedAt = Date.now();
      timerId = window.setTimeout(() => {
        setPendingUndo(null);
      }, Math.max(0, remainingMs));
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (timerId !== null) {
          window.clearTimeout(timerId);
          timerId = null;
          remainingMs = Math.max(0, remainingMs - (Date.now() - startedAt));
        }
      } else if (timerId === null) {
        startTimer();
      }
    };

    if (!document.hidden) {
      startTimer();
    }

    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [pendingUndo]);

  const handleRemoveWithUndo = (recipe: Recipe, index: number) => {
    setPendingUndo({ recipe, index });
    onRemove(recipe.id);
  };

  const handleUndo = () => {
    if (!pendingUndo) return;
    onRestore(pendingUndo.recipe.id, pendingUndo.index);
    setPendingUndo(null);
  };

  return (
    <section className="mx-auto w-full max-w-4xl py-8 sm:py-10">
      <div className="border-b-hairline flex items-baseline justify-between pb-5">
        <div>
          <h1 className="text-xl leading-[1.2] font-bold tracking-tight text-zinc-900 sm:text-2xl">
            Saved meals
          </h1>
          <p className="mt-1 text-sm text-zinc-600 tabular-nums">
            {savedRecipes.length === 0
              ? "Stored locally in this browser"
              : `${savedRecipes.length} ${
                  savedRecipes.length === 1 ? "meal" : "meals"
                } saved in this browser`}
          </p>
        </div>
      </div>

      {savedRecipes.length === 0 ? (
        <div className="mt-8 flex min-h-[280px] flex-col items-center justify-center rounded-xl bg-zinc-50/70 p-8 text-center shadow-raised">
          <MealMakerIcon
            className="pointer-events-none h-9 w-9 text-accent/35 select-none"
            strokeWidth={2.9}
          />
          <h2 className="mt-4 text-base font-semibold text-zinc-900">
            No saved meals yet
          </h2>
          <p className="mt-1.5 max-w-[40ch] text-sm text-zinc-600">
            Save a meal from home or chat to reopen and scale it anytime.
          </p>
          <button
            type="button"
            onClick={onGoToSetup}
            className="mt-6 inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-lg bg-accent px-5 py-2.5 text-sm font-medium text-white select-none transition-[transform,background-color] duration-150 ease-out hover:bg-accent-hover active:scale-[0.96]"
          >
            Find a meal
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-6 md:grid-cols-2">
          <AnimatePresence mode="popLayout" initial={false}>
            {savedRecipes.map((recipe, index) => (
              <motion.article
                key={recipe.id}
                layout={!prefersReducedMotion}
                initial={
                  prefersReducedMotion ? false : { opacity: 0, scale: 0.97 }
                }
                animate={{ opacity: 1, scale: 1 }}
                exit={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        scale: 0.96,
                        transition: { duration: 0.16, ease: [0.4, 0, 1, 1] },
                      }
                }
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : { type: "spring", duration: 0.34, bounce: 0 }
                }
                className="flex flex-col overflow-hidden rounded-xl bg-white shadow-raised"
              >
                <RecipeThumbnail recipe={recipe} priority={index < 2} />

                <div className="flex flex-1 flex-col p-5">
                  <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-500 tabular-nums">
                    <span className="font-medium text-zinc-700">
                      {recipe.estimated_time_minutes}&nbsp;min
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{recipe.equipment_label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{recipe.serving_temperature_label}</span>
                  </div>

                  <h2 className="mt-1.5 text-lg leading-[1.25] font-bold tracking-tight text-zinc-900">
                    {recipe.name}
                  </h2>

                  <p className="mt-1.5 text-xs text-zinc-500">
                    {recipe.diet.label}
                  </p>

                  <div className="mt-auto flex items-center justify-between gap-4 pt-5">
                    <button
                      type="button"
                      onClick={() => onCook(recipe)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-accent pr-4 pl-3.5 py-2 text-sm font-medium text-white select-none transition-[transform,background-color] duration-150 ease-out hover:bg-accent-hover active:scale-[0.96]"
                    >
                      <ChefHat className="h-4 w-4" aria-hidden="true" />
                      Cook
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRemoveWithUndo(recipe, index)}
                      aria-label={`Remove ${recipe.name} from saved meals`}
                      className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium text-zinc-500 select-none transition-[transform,background-color,color] duration-150 ease-out hover:bg-zinc-100 hover:text-zinc-900 active:scale-[0.96]"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                </div>
              </motion.article>
            ))}
          </AnimatePresence>
        </div>
      )}

      {/* Undo toast for removed meals */}
      <AnimatePresence>
        {pendingUndo && (
          <motion.div
            key={pendingUndo.recipe.id}
            role="status"
            aria-live="polite"
            initial={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 0, y: 16, scale: 0.97 }
            }
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    y: 10,
                    scale: 0.97,
                    transition: { duration: 0.16, ease: [0.4, 0, 1, 1] },
                  }
            }
            transition={{
              duration: prefersReducedMotion ? 0 : 0.22,
              ease: [0.215, 0.61, 0.355, 1],
            }}
            style={{
              bottom: "calc(1.25rem + env(safe-area-inset-bottom, 0px))",
            }}
            className="fixed left-1/2 z-(--z-toast) flex w-[calc(100%-2rem)] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-xl bg-zinc-900 py-2 pr-2 pl-4 text-sm text-white shadow-toast"
          >
            <span className="truncate">
              Removed <span className="font-medium">{pendingUndo.recipe.name}</span>
            </span>
            <button
              type="button"
              onClick={handleUndo}
              className="inline-flex min-h-[36px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-white/12 px-3 py-1.5 text-xs font-medium text-white select-none transition-[transform,background-color] duration-150 ease-out hover:bg-white/20 active:scale-[0.96]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Undo
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </section>
  );
}
