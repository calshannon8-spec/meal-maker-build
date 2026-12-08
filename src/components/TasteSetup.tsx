import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, KeyboardEvent, ReactNode } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Bookmark,
  BookmarkCheck,
  Check,
  ChefHat,
  RotateCcw,
} from "lucide-react";
import {
  AnimatePresence,
  LayoutGroup,
  motion,
  useReducedMotion,
} from "motion/react";
import type {
  ChatTurn,
  DietOption,
  EquipmentType,
  Recipe,
  SavedProfile,
  TastePreferences,
} from "../types.ts";
import {
  filterAndRankRecipes,
  filterRecipesByProfile,
  getRecipeById,
} from "../utils/recipes.ts";
import { MealMakerIcon } from "./MealMakerIcon.tsx";
import { RecipeThumbnail } from "./RecipeThumbnail.tsx";

type FinderMode = "ask" | "manual";

interface TasteSetupProps {
  preferences: TastePreferences;
  hasSavedProfile: boolean;
  isEditingProfile: boolean;
  chatTurns: ChatTurn[];
  savedIds: string[];
  tourResetSignal?: number;
  onUpdatePreferences: (patch: Partial<TastePreferences>) => void;
  onResetMealFilters: () => void;
  onOpenEditProfile: () => void;
  onCancelEditProfile: () => void;
  onSaveProfile: (profile: SavedProfile) => void;
  onSendChatMessage: (message: string) => void;
  onRetryTurn: (turnId: string) => void;
  onExitChat: () => void;
  onCook: (recipe: Recipe) => void;
  onToggleSave: (recipeId: string) => void;
}

const DIET_CHOICES: Array<{ value: DietOption; label: string; detail: string }> = [
  {
    value: "none",
    label: "No restriction",
    detail: "Meat, fish, vegetarian, and vegan",
  },
  {
    value: "vegetarian",
    label: "Vegetarian",
    detail: "No meat or fish",
  },
  {
    value: "vegan",
    label: "Vegan",
    detail: "Plant-based ingredients only",
  },
  {
    value: "pescatarian",
    label: "Pescatarian",
    detail: "Fish and vegetarian meals",
  },
  {
    value: "no_red_meat",
    label: "No beef or pork",
    detail: "Poultry, fish, and vegetarian",
  },
];

const NUMERIC_TIME_PRESETS: Array<{ value: number; label: string }> = [
  { value: 5, label: "5 min" },
  { value: 10, label: "10 min" },
  { value: 15, label: "15 min" },
  { value: 20, label: "20 min" },
  { value: 25, label: "25 min" },
  { value: 40, label: "35+ min" },
];

const FLAVOUR_CHOICES: string[] = [
  "Savoury",
  "Soy & garlic",
  "Spicy & smoky",
  "Tex-Mex & cheesy",
  "Lemon & herbs",
  "Nutty",
  "Sweet & berry",
  "Tangy & fresh",
  "Tomato",
];

const EQUIPMENT_TOGGLES: Array<{ value: EquipmentType; label: string }> = [
  { value: "stovetop", label: "No stovetop" },
  { value: "oven", label: "No oven" },
  { value: "microwave", label: "No microwave" },
];

const QUICK_TIME_REPLIES = [
  "5 minutes",
  "10 minutes",
  "15 minutes",
  "20 minutes",
  "35 minutes",
];

function extractOfferedMinutes(message: string | null): number | null {
  if (!message) return null;
  const match = message.match(/(\d{1,3})\s*(?:minutes?|mins?)/i);
  if (!match) return null;
  const n = Number(match[1]);
  return n > 0 && n <= 180 ? n : null;
}

function renderInlineBold(text: string): ReactNode[] {
  const segments = text.split(/(\*\*[^*]+\*\*)/g);
  return segments.map((segment, index) => {
    if (segment.startsWith("**") && segment.endsWith("**") && segment.length > 4) {
      return (
        <strong key={index} className="font-semibold text-zinc-900">
          {segment.slice(2, -2)}
        </strong>
      );
    }
    return segment;
  });
}

function FormattedChatMessage({ text }: { text: string }) {
  // Expand inline "• " lists (e.g. "Ingredients: • 250 g beef • 2 cups rice") onto separate bullet lines
  const normalizedText =
    (text.match(/•\s+/g)?.length ?? 0) >= 2
      ? text.replace(/\s*•\s+/g, "\n• ")
      : text;
  const lines = normalizedText.split(/\r?\n/);
  const blocks: Array<
    | { kind: "paragraph"; text: string }
    | { kind: "ul"; items: string[] }
    | { kind: "ol"; items: string[] }
  > = [];

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const bulletMatch = line.match(/^(?:[-*•])\s+(.+)$/);
    if (bulletMatch) {
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "ul") {
        prev.items.push(bulletMatch[1]);
      } else {
        blocks.push({ kind: "ul", items: [bulletMatch[1]] });
      }
      continue;
    }

    const orderedMatch = line.match(/^\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      const prev = blocks[blocks.length - 1];
      if (prev && prev.kind === "ol") {
        prev.items.push(orderedMatch[1]);
      } else {
        blocks.push({ kind: "ol", items: [orderedMatch[1]] });
      }
      continue;
    }

    blocks.push({ kind: "paragraph", text: line });
  }

  return (
    <div className="max-w-[65ch] space-y-2.5 text-[15px] leading-relaxed text-zinc-800">
      {blocks.map((block, idx) => {
        if (block.kind === "ul") {
          return (
            <ul key={idx} className="space-y-1 pl-4">
              {block.items.map((item, itemIdx) => (
                <li
                  key={itemIdx}
                  className="relative pl-2 text-sm leading-relaxed text-zinc-800 before:absolute before:top-[0.6em] before:-left-2.5 before:h-1 before:w-1 before:rounded-full before:bg-zinc-400 sm:text-[15px]"
                >
                  {renderInlineBold(item)}
                </li>
              ))}
            </ul>
          );
        }
        if (block.kind === "ol") {
          return (
            <ol key={idx} className="list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-zinc-800 sm:text-[15px]">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="pl-1">
                  {renderInlineBold(item)}
                </li>
              ))}
            </ol>
          );
        }
        return <p key={idx}>{renderInlineBold(block.text)}</p>;
      })}
    </div>
  );
}

function ThinkingTurnState({
  isInitialTurn,
  prefersReducedMotion,
}: {
  isInitialTurn: boolean;
  prefersReducedMotion: boolean;
}) {
  const [phase, setPhase] = useState<0 | 1>(0);

  useEffect(() => {
    const id = window.setTimeout(() => setPhase(1), 1050);
    return () => window.clearTimeout(id);
  }, []);

  const statusText = isInitialTurn
    ? phase === 0
      ? "Checking your diet & kitchen…"
      : "Matching flavours & cook time…"
    : phase === 0
      ? "Reading your message…"
      : "Checking recipe details…";

  return (
    <div role="status" aria-live="polite" className="space-y-4">
      <div className="h-5 overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <motion.p
            key={statusText}
            initial={
              prefersReducedMotion
                ? false
                : { opacity: 0, y: 4, filter: "blur(2px)" }
            }
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    y: -3,
                    filter: "blur(2px)",
                    transition: { duration: 0.12, ease: [0.4, 0, 1, 1] },
                  }
            }
            transition={{
              duration: prefersReducedMotion ? 0 : 0.2,
              ease: [0.215, 0.61, 0.355, 1],
            }}
            className="text-sm text-zinc-500"
          >
            {statusText}
          </motion.p>
        </AnimatePresence>
      </div>

      {isInitialTurn ? (
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {[0, 1].map((idx) => (
            <motion.div
              key={idx}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: prefersReducedMotion ? 0 : 0.24,
                delay: prefersReducedMotion ? 0 : idx * 0.05,
                ease: [0.215, 0.61, 0.355, 1],
              }}
              className="flex flex-col overflow-hidden rounded-xl bg-white shadow-raised"
            >
              <div className="skeleton-shimmer aspect-[4/3] w-full" />
              <div className="flex flex-1 flex-col p-4 sm:p-5">
                <div className="skeleton-shimmer h-3 w-36 rounded-md" />
                <div className="skeleton-shimmer mt-2.5 h-5 w-48 rounded-md" />
                <div className="mt-3 space-y-2">
                  <div className="skeleton-shimmer h-3.5 w-full rounded-md" />
                  <div className="skeleton-shimmer h-3.5 w-4/5 rounded-md" />
                </div>
                <div className="mt-5 flex gap-2.5">
                  <div className="skeleton-shimmer h-11 flex-1 rounded-lg" />
                  <div className="skeleton-shimmer h-11 w-24 rounded-lg" />
                </div>
              </div>
            </motion.div>
          ))}
        </div>
      ) : (
        <div className="max-w-md space-y-2 pt-0.5">
          <div className="skeleton-shimmer h-3.5 w-full rounded-md" />
          <div className="skeleton-shimmer h-3.5 w-2/3 rounded-md" />
        </div>
      )}
    </div>
  );
}

interface CatalogueGridProps {
  recipes: Recipe[];
  savedIdSet: ReadonlySet<string>;
  prefersReducedMotion: boolean;
  onCook: (recipe: Recipe) => void;
  onToggleSave: (recipeId: string) => void;
}

const CatalogueGrid = memo(function CatalogueGrid({
  recipes,
  savedIdSet,
  prefersReducedMotion,
  onCook,
  onToggleSave,
}: CatalogueGridProps) {
  return (
    <LayoutGroup id="catalogue-grid">
      <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
        <AnimatePresence mode="popLayout" initial={false}>
          {recipes.map((recipe, index) => {
            const isSaved = savedIdSet.has(recipe.id);
            return (
              <motion.article
                key={recipe.id}
                data-tour={index === 0 ? "first-recipe" : undefined}
                layout={prefersReducedMotion ? false : "position"}
                initial={
                  prefersReducedMotion ? false : { opacity: 0, scale: 0.96 }
                }
                animate={{ opacity: 1, scale: 1 }}
                exit={
                  prefersReducedMotion
                    ? { opacity: 0 }
                    : {
                        opacity: 0,
                        scale: 0.95,
                        transition: {
                          duration: 0.15,
                          ease: [0.4, 0, 1, 1],
                        },
                      }
                }
                transition={
                  prefersReducedMotion
                    ? { duration: 0 }
                    : {
                        layout: {
                          type: "spring",
                          duration: 0.36,
                          bounce: 0,
                        },
                        opacity: {
                          duration: 0.18,
                          ease: [0.215, 0.61, 0.355, 1],
                        },
                        scale: {
                          duration: 0.2,
                          ease: [0.215, 0.61, 0.355, 1],
                        },
                      }
                }
                className="flex flex-col overflow-hidden rounded-xl bg-white shadow-raised"
              >
                <RecipeThumbnail recipe={recipe} priority={index < 3} />

                <div className="flex flex-1 flex-col p-4">
                  <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-500 tabular-nums">
                    <span className="font-medium text-zinc-700">
                      {recipe.estimated_time_minutes}&nbsp;min
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{recipe.equipment_label}</span>
                    <span aria-hidden="true">·</span>
                    <span>{recipe.serving_temperature_label}</span>
                  </div>

                  <h3 className="mt-1.5 text-sm leading-snug font-bold tracking-tight text-zinc-900">
                    {recipe.name}
                  </h3>

                  <p className="mt-1 text-xs text-zinc-500">
                    {recipe.diet.label}
                  </p>

                  <div className="mt-auto flex items-center gap-2 pt-4">
                    <button
                      type="button"
                      onClick={() => onCook(recipe)}
                      className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-zinc-50 pr-3.5 pl-3 py-2 text-sm font-medium text-zinc-900 shadow-control select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out hover:bg-accent-soft hover:text-accent hover:shadow-selected active:scale-[0.96]"
                    >
                      <ChefHat className="h-4 w-4" aria-hidden="true" />
                      Cook
                    </button>

                    <button
                      type="button"
                      onClick={() => onToggleSave(recipe.id)}
                      aria-pressed={isSaved}
                      aria-label={
                        isSaved
                          ? `Remove ${recipe.name} from saved`
                          : `Save ${recipe.name}`
                      }
                      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out active:scale-[0.96] ${
                        isSaved
                          ? "bg-accent-soft text-accent shadow-selected"
                          : "bg-white text-zinc-600 shadow-control hover:bg-zinc-50 hover:text-zinc-900 hover:shadow-control-hover"
                      }`}
                    >
                      <AnimatePresence mode="popLayout" initial={false}>
                        <motion.span
                          key={isSaved ? "saved" : "save"}
                          initial={
                            prefersReducedMotion
                              ? false
                              : {
                                  scale: 0.3,
                                  opacity: 0,
                                  filter: "blur(3px)",
                                }
                          }
                          animate={{
                            scale: 1,
                            opacity: 1,
                            filter: "blur(0px)",
                          }}
                          exit={{
                            scale: 0.3,
                            opacity: 0,
                            filter: "blur(3px)",
                          }}
                          transition={
                            prefersReducedMotion
                              ? { duration: 0 }
                              : {
                                  type: "spring",
                                  duration: 0.35,
                                  bounce: 0,
                                }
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
                    </button>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </AnimatePresence>
      </div>
    </LayoutGroup>
  );
});

export function TasteSetup({
  preferences,
  hasSavedProfile,
  isEditingProfile,
  chatTurns,
  savedIds,
  tourResetSignal = 0,
  onUpdatePreferences,
  onResetMealFilters,
  onOpenEditProfile,
  onCancelEditProfile,
  onSaveProfile,
  onSendChatMessage,
  onRetryTurn,
  onExitChat,
  onCook,
  onToggleSave,
}: TasteSetupProps) {
  const prefersReducedMotion = useReducedMotion();

  const [mode, setMode] = useState<FinderMode>("ask");
  const [composerText, setComposerText] = useState<string>("");
  const [panelHeight, setPanelHeight] = useState<number | "auto">("auto");
  const [showScrollDown, setShowScrollDown] = useState<boolean>(false);
  const panelMeasureRef = useRef<HTMLDivElement | null>(null);
  const hasInteractedWithModeRef = useRef<boolean>(false);
  const chatInputRef = useRef<HTMLTextAreaElement | null>(null);

  const [draftDiet, setDraftDiet] = useState<DietOption>(preferences.diet);
  const [draftEquipment, setDraftEquipment] = useState<EquipmentType[]>(
    preferences.unavailableEquipment
  );
  const [customDraft, setCustomDraft] = useState<string>(() => {
    if (
      preferences.timeMinutes !== null &&
      !NUMERIC_TIME_PRESETS.some((p) => p.value === preferences.timeMinutes)
    ) {
      return String(preferences.timeMinutes);
    }
    return "";
  });

  const savedIdSet = useMemo(() => new Set(savedIds), [savedIds]);

  const manualResult = useMemo(
    () =>
      filterAndRankRecipes(
        preferences.diet,
        preferences.unavailableEquipment,
        preferences.timeMinutes,
        preferences.flavours
      ),
    [
      preferences.diet,
      preferences.unavailableEquipment,
      preferences.timeMinutes,
      preferences.flavours,
    ]
  );

  const profileRecipes = useMemo(
    () =>
      filterRecipesByProfile(
        preferences.diet,
        preferences.unavailableEquipment
      ),
    [preferences.diet, preferences.unavailableEquipment]
  );

  const isChatActive = hasSavedProfile && !isEditingProfile && chatTurns.length > 0;
  const isAnyTurnLoading = chatTurns.some((t) => t.isLoading);

  // Ensure Ask mode is visible whenever the guided tour starts
  useEffect(() => {
    if (tourResetSignal > 0) {
      setMode("ask");
    }
  }, [tourResetSignal]);

  // Keep profile editor draft in sync when opening first-time setup or editing
  useEffect(() => {
    if (!hasSavedProfile || isEditingProfile) {
      setDraftDiet(preferences.diet);
      setDraftEquipment(preferences.unavailableEquipment);
    }
  }, [
    hasSavedProfile,
    isEditingProfile,
    preferences.diet,
    preferences.unavailableEquipment,
  ]);

  // Clear custom draft when preset is chosen or filters reset
  useEffect(() => {
    if (
      preferences.timeMinutes === null ||
      NUMERIC_TIME_PRESETS.some((p) => p.value === preferences.timeMinutes)
    ) {
      setCustomDraft((current) => {
        if (!current) return current;
        const parsed = Number.parseInt(current, 10);
        return parsed === preferences.timeMinutes ? current : "";
      });
    }
  }, [preferences.timeMinutes]);

  // Smoothly track Ask / Manual panel height via ResizeObserver (no abrupt jump below)
  useEffect(() => {
    if (isChatActive) return;
    const node = panelMeasureRef.current;
    if (!node || typeof ResizeObserver === "undefined") return;

    const updateHeight = () => {
      const next = Math.ceil(node.getBoundingClientRect().height);
      if (next > 0) {
        setPanelHeight(next);
      }
    };

    updateHeight();
    const observer = new ResizeObserver(updateHeight);
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasSavedProfile, isEditingProfile, isChatActive, mode]);

  const scrollToLatest = useCallback(
    (instant = false) => {
      const targetTop = Math.max(
        0,
        document.documentElement.scrollHeight - window.innerHeight
      );
      window.scrollTo({
        top: targetTop,
        behavior: instant || prefersReducedMotion ? "auto" : "smooth",
      });
    },
    [prefersReducedMotion]
  );

  // Track whether user scrolled up inside an active chat
  useEffect(() => {
    if (!isChatActive) {
      setShowScrollDown(false);
      return;
    }

    const handleScroll = () => {
      const distanceFromBottom =
        document.documentElement.scrollHeight -
        (window.scrollY + window.innerHeight);
      setShowScrollDown(distanceFromBottom > 180);
    };

    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, [isChatActive]);

  // Smoothly scroll conversation to latest turn when sending or receiving a response
  const latestTurn = chatTurns[chatTurns.length - 1];
  const latestTurnSignature = latestTurn
    ? `${chatTurns.length}-${latestTurn.id}-${latestTurn.isLoading}-${latestTurn.response?.status ?? ""}-${latestTurn.response?.recommendations.length ?? 0}-${latestTurn.error ?? ""}`
    : "";

  useEffect(() => {
    if (!isChatActive || !latestTurnSignature) return;

    const rafId = window.requestAnimationFrame(() => {
      scrollToLatest(false);
    });
    // Second pass after Motion enter/card layout settles so tall cards & lists stay fully in view
    const settleId = window.setTimeout(() => {
      scrollToLatest(false);
    }, 160);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(settleId);
    };
  }, [isChatActive, latestTurnSignature, scrollToLatest]);

  // Focus bottom chat composer on desktop when entering chat (skip on touch devices)
  useEffect(() => {
    if (!isChatActive) return;
    const isTouch =
      typeof window !== "undefined" &&
      ("ontouchstart" in window || navigator.maxTouchPoints > 0);
    if (isTouch) return;
    const id = window.setTimeout(() => {
      chatInputRef.current?.focus();
    }, 80);
    return () => window.clearTimeout(id);
  }, [isChatActive]);

  // Auto-grow chat textarea cleanly up to 4 lines
  useEffect(() => {
    const el = chatInputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
  }, [composerText, isChatActive]);

  const handleSwitchMode = (nextMode: FinderMode) => {
    if (nextMode === mode) return;
    hasInteractedWithModeRef.current = true;
    setMode(nextMode);
  };

  const toggleFlavour = (flavour: string) => {
    const exists = preferences.flavours.includes(flavour);
    const next = exists
      ? preferences.flavours.filter((f) => f !== flavour)
      : [...preferences.flavours, flavour];
    onUpdatePreferences({ flavours: next });
  };

  const toggleDraftEquipment = (equipment: EquipmentType) => {
    setDraftEquipment((prev) =>
      prev.includes(equipment)
        ? prev.filter((e) => e !== equipment)
        : [...prev, equipment]
    );
  };

  const handleSelectTimePreset = (value: number | null) => {
    setCustomDraft("");
    onUpdatePreferences({ timeMinutes: value });
  };

  const handleCustomMinutesChange = (raw: string) => {
    const digitsOnly = raw.replace(/[^\d]/g, "").slice(0, 3);
    setCustomDraft(digitsOnly);
    if (!digitsOnly) {
      onUpdatePreferences({ timeMinutes: null });
      return;
    }
    const parsed = Number.parseInt(digitsOnly, 10);
    if (!Number.isNaN(parsed) && parsed > 0 && parsed <= 300) {
      onUpdatePreferences({ timeMinutes: parsed });
    }
  };

  const handleProfileFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    onSaveProfile({
      diet: draftDiet,
      unavailableEquipment: draftEquipment,
    });
  };

  const submitCurrentComposer = () => {
    const trimmed = composerText.trim();
    if (!trimmed || isAnyTurnLoading) return;
    setComposerText("");
    onSendChatMessage(trimmed);
  };

  const handleComposerSubmit = (event: FormEvent) => {
    event.preventDefault();
    submitCurrentComposer();
  };

  const handleChatTextareaKeyDown = (
    event: KeyboardEvent<HTMLTextAreaElement>
  ) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submitCurrentComposer();
    }
  };

  const handleQuickReply = (reply: string) => {
    if (isAnyTurnLoading) return;
    onSendChatMessage(reply);
  };

  // 1. One-time long-term setup (first visit) OR Diet & Kitchen settings editor
  if (!hasSavedProfile || isEditingProfile) {
    const isFirstTime = !hasSavedProfile;
    return (
      <section className="mx-auto w-full max-w-2xl py-8 sm:py-12">
        <form onSubmit={handleProfileFormSubmit} noValidate>
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: prefersReducedMotion ? 0 : 0.2,
              ease: [0.215, 0.61, 0.355, 1],
            }}
          >
            <h1 className="text-2xl leading-[1.15] font-bold tracking-tight text-zinc-900 sm:text-3xl">
              {isFirstTime ? "Set your diet & kitchen" : "Your diet & kitchen"}
            </h1>
            <p className="mt-2 max-w-[65ch] text-sm text-zinc-600">
              Saved in this browser so you only set this once. You can change it
              anytime.
            </p>

            <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {DIET_CHOICES.map((option, index) => {
                const selected = draftDiet === option.value;
                const isBaseline = index === 0;
                return (
                  <button
                    key={option.value}
                    type="button"
                    onClick={() => setDraftDiet(option.value)}
                    aria-pressed={selected}
                    className={`flex min-h-[64px] items-start justify-between rounded-xl p-4 text-left select-none transition-[transform,box-shadow,background-color] duration-150 ease-out active:scale-[0.98] ${
                      isBaseline ? "sm:col-span-2" : ""
                    } ${
                      selected
                        ? "bg-accent-soft text-zinc-900 shadow-selected"
                        : "bg-white text-zinc-900 shadow-raised hover:bg-zinc-50/50 hover:shadow-raised-hover"
                    }`}
                  >
                    <div className="pr-3">
                      <div className="text-sm font-semibold">{option.label}</div>
                      <div className="mt-0.5 text-xs text-zinc-600">
                        {option.detail}
                      </div>
                    </div>
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border transition-[background-color,border-color] duration-150 ease-out ${
                        selected
                          ? "border-accent bg-accent text-white"
                          : "border-zinc-300 bg-white"
                      }`}
                    >
                      <AnimatePresence initial={false}>
                        {selected && (
                          <motion.span
                            key="check"
                            initial={
                              prefersReducedMotion
                                ? false
                                : { scale: 0.3, opacity: 0, filter: "blur(3px)" }
                            }
                            animate={{
                              scale: 1,
                              opacity: 1,
                              filter: "blur(0px)",
                            }}
                            exit={{
                              scale: 0.3,
                              opacity: 0,
                              filter: "blur(3px)",
                            }}
                            transition={
                              prefersReducedMotion
                                ? { duration: 0 }
                                : { type: "spring", duration: 0.3, bounce: 0 }
                            }
                            className="flex items-center justify-center"
                          >
                            <Check className="h-3 w-3" strokeWidth={2.75} />
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="border-t-hairline mt-7 pt-6">
              <div className="text-xs font-medium text-zinc-600">
                Unavailable equipment (optional)
              </div>
              <div className="mt-2.5 flex flex-wrap gap-2.5">
                {EQUIPMENT_TOGGLES.map((item) => {
                  const selected = draftEquipment.includes(item.value);
                  return (
                    <button
                      key={item.value}
                      type="button"
                      onClick={() => toggleDraftEquipment(item.value)}
                      aria-pressed={selected}
                      className={`flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out active:scale-[0.96] ${
                        selected
                          ? "bg-accent-soft text-accent shadow-selected"
                          : "bg-white text-zinc-700 shadow-control hover:bg-zinc-50 hover:text-zinc-900 hover:shadow-control-hover"
                      }`}
                    >
                      <span
                        aria-hidden="true"
                        className={`flex h-4 w-4 items-center justify-center rounded-[4px] border transition-[background-color,border-color] duration-150 ease-out ${
                          selected
                            ? "border-accent bg-accent text-white"
                            : "border-zinc-300 bg-white"
                        }`}
                      >
                        <AnimatePresence initial={false}>
                          {selected && (
                            <motion.span
                              key="check"
                              initial={
                                prefersReducedMotion
                                  ? false
                                  : { scale: 0.3, opacity: 0, filter: "blur(3px)" }
                              }
                              animate={{
                                scale: 1,
                                opacity: 1,
                                filter: "blur(0px)",
                              }}
                              exit={{
                                scale: 0.3,
                                opacity: 0,
                                filter: "blur(3px)",
                              }}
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
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t-hairline mt-10 flex items-center justify-between pt-6">
              <div>
                {!isFirstTime && (
                  <button
                    type="button"
                    onClick={onCancelEditProfile}
                    className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg bg-white px-4 py-2 text-sm font-medium text-zinc-800 shadow-control select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out hover:bg-zinc-50 hover:text-zinc-900 hover:shadow-control-hover active:scale-[0.96]"
                  >
                    Cancel
                  </button>
                )}
              </div>

              <button
                type="submit"
                className="inline-flex min-h-[44px] items-center gap-2 whitespace-nowrap rounded-lg bg-accent pr-4 pl-5 py-2.5 text-sm font-medium text-white select-none transition-[transform,background-color] duration-150 ease-out hover:bg-accent-hover active:scale-[0.96]"
              >
                {isFirstTime ? (
                  <>
                    Continue to Meal Maker
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </>
                ) : (
                  "Save defaults"
                )}
              </button>
            </div>
          </motion.div>
        </form>
      </section>
    );
  }

  const isCustomActive =
    customDraft.length > 0 &&
    preferences.timeMinutes !== null &&
    String(preferences.timeMinutes) === customDraft;

  const hasManualFilters =
    preferences.flavours.length > 0 || preferences.timeMinutes !== null;

  const displayedGridRecipes =
    mode === "manual" ? manualResult.recipes : profileRecipes;

  return (
    <LayoutGroup id="meal-maker-home">
      {isChatActive ? (
        /* 2A. Active conversational chat view — morphs smoothly from Ask bar */
        <section className="mx-auto flex min-h-[calc(100dvh-56px)] w-full max-w-3xl flex-col">
          {/* Sticky minimal thread bar */}
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{
              duration: prefersReducedMotion ? 0 : 0.2,
              ease: [0.215, 0.61, 0.355, 1],
            }}
            className="border-b-hairline sticky top-14 z-20 -mx-4 flex items-center justify-between gap-3 bg-white/95 px-4 py-2.5 backdrop-blur-sm sm:-mx-6 sm:px-6"
          >
            <button
              type="button"
              onClick={() => {
                setMode("ask");
                onExitChat();
              }}
              className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg pr-3 pl-2 py-1.5 text-sm font-medium text-zinc-600 select-none transition-[transform,background-color,color] duration-150 ease-out hover:bg-zinc-100 hover:text-zinc-900 active:scale-[0.96]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Browse all
            </button>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setComposerText("");
                  setMode("ask");
                  onExitChat();
                }}
                className="inline-flex min-h-[40px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-500 select-none transition-[transform,background-color,color] duration-150 ease-out hover:bg-zinc-100 hover:text-zinc-900 active:scale-[0.96]"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                New chat
              </button>
              <button
                type="button"
                onClick={() => {
                  hasInteractedWithModeRef.current = false;
                  setMode("manual");
                  onExitChat();
                }}
                className="inline-flex min-h-[40px] items-center whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-500 select-none transition-[transform,background-color,color] duration-150 ease-out hover:bg-zinc-100 hover:text-zinc-900 active:scale-[0.96]"
              >
                Manual
              </button>
            </div>
          </motion.div>

          {/* Back-and-forth message stream */}
          <div className="flex-1 space-y-8 pt-6 pb-8">
            {chatTurns.map((turn, turnIdx) => {
              const isLatestTurn = turnIdx === chatTurns.length - 1;
              const resolvedCards = (turn.response?.recommendations ?? [])
                .map((item) => {
                  const recipe = getRecipeById(item.recipe_id);
                  return recipe ? { recipe, reason: item.reason } : null;
                })
                .filter(
                  (entry): entry is { recipe: Recipe; reason: string } =>
                    entry !== null
                )
                .slice(0, 2);

              const isAskingMissingTime =
                turn.response?.status === "needs_clarification" &&
                !!turn.response.message &&
                /how much time/i.test(turn.response.message);

              const offeredMinutes =
                turn.response?.status === "needs_clarification" &&
                !isAskingMissingTime
                  ? extractOfferedMinutes(turn.response.message)
                  : null;

              return (
                <motion.div
                  key={turn.id}
                  initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.24,
                    ease: [0.215, 0.61, 0.355, 1],
                  }}
                  className="space-y-5"
                >
                  {/* User message */}
                  <div className="flex justify-end">
                    <div className="max-w-[82%] rounded-2xl rounded-br-md bg-zinc-100/95 px-4 py-2.5 text-sm leading-relaxed text-zinc-900 sm:text-[15px]">
                      {turn.userMessage}
                    </div>
                  </div>

                  {/* Meal Maker assistant turn */}
                  <div className="space-y-3.5">
                    <div className="flex items-center gap-2">
                      <MealMakerIcon
                        animated={turn.isLoading && !prefersReducedMotion}
                        className="h-[18px] w-[17px] shrink-0 text-accent"
                        strokeWidth={3.2}
                      />
                      <span className="font-display text-xs font-bold tracking-tight text-zinc-900">
                        Meal Maker
                      </span>
                    </div>

                    <AnimatePresence mode="wait" initial={false}>
                      {turn.isLoading ? (
                        <motion.div
                          key="loading"
                          initial={
                            prefersReducedMotion ? false : { opacity: 0, y: 4 }
                          }
                          animate={{ opacity: 1, y: 0 }}
                          exit={
                            prefersReducedMotion
                              ? { opacity: 0 }
                              : {
                                  opacity: 0,
                                  y: -3,
                                  transition: {
                                    duration: 0.12,
                                    ease: [0.4, 0, 1, 1],
                                  },
                                }
                          }
                          transition={{
                            duration: prefersReducedMotion ? 0 : 0.2,
                            ease: [0.215, 0.61, 0.355, 1],
                          }}
                        >
                          <ThinkingTurnState
                            isInitialTurn={turnIdx === 0}
                            prefersReducedMotion={Boolean(prefersReducedMotion)}
                          />
                        </motion.div>
                      ) : turn.error ? (
                        <motion.div
                          key="error"
                          initial={
                            prefersReducedMotion ? false : { opacity: 0, y: 6 }
                          }
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: prefersReducedMotion ? 0 : 0.22,
                            ease: [0.215, 0.61, 0.355, 1],
                          }}
                          className="rounded-xl border border-red-200/90 bg-red-50/60 p-4"
                          role="alert"
                        >
                          <div className="flex items-start gap-3">
                            <AlertCircle
                              className="mt-0.5 h-4 w-4 shrink-0 text-red-700"
                              aria-hidden="true"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-red-950">
                                {turn.error}
                              </p>
                              <button
                                type="button"
                                onClick={() => onRetryTurn(turn.id)}
                                className="mt-3 min-h-[38px] whitespace-nowrap rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-white select-none transition-[transform,background-color] duration-150 ease-out hover:bg-accent-hover active:scale-[0.96]"
                              >
                                Try again
                              </button>
                            </div>
                          </div>
                        </motion.div>
                      ) : (
                        <motion.div
                          key="ready"
                          initial={
                            prefersReducedMotion ? false : { opacity: 0, y: 6 }
                          }
                          animate={{ opacity: 1, y: 0 }}
                          transition={{
                            duration: prefersReducedMotion ? 0 : 0.24,
                            ease: [0.215, 0.61, 0.355, 1],
                          }}
                          className="space-y-3.5"
                        >
                          {/* Assistant message text (supports bullet lists, steps, and bold) */}
                          {turn.response?.message && (
                            <FormattedChatMessage text={turn.response.message} />
                          )}

                          {/* Quick-tap clarification replies on latest turn */}
                          {isLatestTurn &&
                            turn.response?.status === "needs_clarification" && (
                              <div className="flex flex-wrap gap-2 pt-0.5">
                                {isAskingMissingTime &&
                                  QUICK_TIME_REPLIES.map((label) => (
                                    <button
                                      key={label}
                                      type="button"
                                      onClick={() => handleQuickReply(label)}
                                      className="min-h-[42px] whitespace-nowrap rounded-lg bg-white px-3.5 py-2 text-sm font-medium text-zinc-800 tabular-nums shadow-control select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out hover:bg-accent-soft hover:text-accent hover:shadow-selected active:scale-[0.96]"
                                    >
                                      {label}
                                    </button>
                                  ))}

                                {offeredMinutes !== null && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleQuickReply(
                                          `Yes, I can spare ${offeredMinutes} minutes`
                                        )
                                      }
                                      className="min-h-[42px] whitespace-nowrap rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white tabular-nums select-none transition-[transform,background-color] duration-150 ease-out hover:bg-accent-hover active:scale-[0.96]"
                                    >
                                      I can spare {offeredMinutes}&nbsp;min
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleQuickReply(
                                          "No, my time limit is firm"
                                        )
                                      }
                                      className="min-h-[42px] whitespace-nowrap rounded-lg bg-white px-4 py-2 text-sm font-medium text-zinc-800 shadow-control select-none transition-[transform,box-shadow,background-color] duration-150 ease-out hover:bg-zinc-50 hover:shadow-control-hover active:scale-[0.96]"
                                    >
                                      My time limit is firm
                                    </button>
                                  </>
                                )}
                              </div>
                            )}

                          {/* Inline matched recipe cards (1–2 picks with brief rundown) */}
                          {resolvedCards.length > 0 && (
                            <div className="grid grid-cols-1 gap-5 pt-1 sm:grid-cols-2">
                              {resolvedCards.map(({ recipe, reason }, index) => {
                                const isSaved = savedIdSet.has(recipe.id);
                                return (
                                  <motion.article
                                    key={recipe.id}
                                    initial={
                                      prefersReducedMotion
                                        ? false
                                        : { opacity: 0, y: 8 }
                                    }
                                    animate={{ opacity: 1, y: 0 }}
                                    transition={{
                                      duration: prefersReducedMotion ? 0 : 0.24,
                                      delay: prefersReducedMotion
                                        ? 0
                                        : index * 0.055,
                                      ease: [0.215, 0.61, 0.355, 1],
                                    }}
                                    className="flex flex-col overflow-hidden rounded-xl bg-white shadow-raised"
                                  >
                                    <RecipeThumbnail recipe={recipe} priority />

                                    <div className="flex flex-1 flex-col p-4 sm:p-5">
                                      <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-zinc-500 tabular-nums">
                                        {index === 0 &&
                                          resolvedCards.length > 1 && (
                                            <>
                                              <span className="font-semibold text-accent">
                                                Best match
                                              </span>
                                              <span aria-hidden="true">·</span>
                                            </>
                                          )}
                                        <span className="font-medium text-zinc-700">
                                          {recipe.estimated_time_minutes}
                                          &nbsp;min
                                        </span>
                                        <span aria-hidden="true">·</span>
                                        <span>{recipe.equipment_label}</span>
                                        <span aria-hidden="true">·</span>
                                        <span>
                                          {recipe.serving_temperature_label}
                                        </span>
                                      </div>

                                      <h3 className="mt-1.5 text-base leading-[1.25] font-bold tracking-tight text-zinc-900">
                                        {recipe.name}
                                      </h3>

                                      <p className="mt-2 max-w-[65ch] text-sm leading-relaxed text-zinc-700">
                                        {reason}
                                      </p>

                                      {recipe.diet.conditional_note && (
                                        <p className="mt-2 text-xs text-zinc-500">
                                          {recipe.diet.conditional_note}
                                        </p>
                                      )}

                                      <div className="mt-auto flex items-center gap-2.5 pt-4">
                                        <button
                                          type="button"
                                          onClick={() => onCook(recipe)}
                                          className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-accent pr-4 pl-3.5 py-2 text-sm font-medium text-white select-none transition-[transform,background-color] duration-150 ease-out hover:bg-accent-hover active:scale-[0.96]"
                                        >
                                          <ChefHat
                                            className="h-4 w-4"
                                            aria-hidden="true"
                                          />
                                          Cook
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() =>
                                            onToggleSave(recipe.id)
                                          }
                                          aria-pressed={isSaved}
                                          className={`inline-flex min-h-[44px] min-w-[92px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg pr-3.5 pl-3 py-2 text-sm font-medium select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out active:scale-[0.96] ${
                                            isSaved
                                              ? "bg-accent-soft text-accent shadow-selected"
                                              : "bg-white text-zinc-800 shadow-control hover:bg-zinc-50 hover:shadow-control-hover"
                                          }`}
                                        >
                                          <span
                                            aria-hidden="true"
                                            className="relative flex h-4 w-4 items-center justify-center"
                                          >
                                            <AnimatePresence
                                              mode="popLayout"
                                              initial={false}
                                            >
                                              <motion.span
                                                key={isSaved ? "saved" : "save"}
                                                initial={
                                                  prefersReducedMotion
                                                    ? false
                                                    : {
                                                        scale: 0.3,
                                                        opacity: 0,
                                                        filter: "blur(3px)",
                                                      }
                                                }
                                                animate={{
                                                  scale: 1,
                                                  opacity: 1,
                                                  filter: "blur(0px)",
                                                }}
                                                exit={{
                                                  scale: 0.3,
                                                  opacity: 0,
                                                  filter: "blur(3px)",
                                                }}
                                                transition={
                                                  prefersReducedMotion
                                                    ? { duration: 0 }
                                                    : {
                                                        type: "spring",
                                                        duration: 0.35,
                                                        bounce: 0,
                                                      }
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
                                          <span>
                                            {isSaved ? "Saved" : "Save"}
                                          </span>
                                        </button>
                                      </div>
                                    </div>
                                  </motion.article>
                                );
                              })}
                            </div>
                          )}
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                </motion.div>
              );
            })}
          </div>

          {/* Sticky bottom chat composer — smoothly morphed from Home Ask input */}
          <div
            style={{
              paddingBottom: "calc(1rem + env(safe-area-inset-bottom, 0px))",
            }}
            className="border-t-hairline sticky bottom-0 z-20 -mx-4 bg-white/95 px-4 pt-3 backdrop-blur-md sm:-mx-6 sm:px-6"
          >
            {/* Jump to latest pill when user scrolls up */}
            <AnimatePresence>
              {showScrollDown && (
                <motion.button
                  type="button"
                  onClick={() => scrollToLatest(false)}
                  aria-label="Scroll to latest message"
                  initial={
                    prefersReducedMotion
                      ? { opacity: 1 }
                      : { opacity: 0, y: 6, scale: 0.94 }
                  }
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={
                    prefersReducedMotion
                      ? { opacity: 0 }
                      : {
                          opacity: 0,
                          y: 4,
                          scale: 0.94,
                          transition: { duration: 0.14, ease: [0.4, 0, 1, 1] },
                        }
                  }
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.18,
                    ease: [0.215, 0.61, 0.355, 1],
                  }}
                  className="absolute -top-12 left-1/2 flex h-9 w-9 -translate-x-1/2 items-center justify-center rounded-full bg-white text-zinc-700 shadow-raised select-none transition-[transform,box-shadow,color] duration-150 ease-out before:absolute before:-inset-1.5 hover:text-zinc-900 hover:shadow-raised-hover active:scale-[0.96]"
                >
                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                </motion.button>
              )}
            </AnimatePresence>

            <motion.form
              layoutId={prefersReducedMotion ? undefined : "ask-composer-bar"}
              layout={prefersReducedMotion ? false : "position"}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : { type: "spring", duration: 0.42, bounce: 0 }
              }
              onSubmit={handleComposerSubmit}
              noValidate
              className="flex items-end gap-2.5"
            >
              <label htmlFor="chat-followup-input" className="sr-only">
                Reply to Meal Maker
              </label>
              <textarea
                ref={chatInputRef}
                id="chat-followup-input"
                rows={1}
                maxLength={400}
                autoComplete="off"
                data-lpignore="true"
                data-1p-ignore="true"
                value={composerText}
                onChange={(e) => setComposerText(e.target.value)}
                onKeyDown={handleChatTextareaKeyDown}
                placeholder="Ask about ingredients, steps, nutrition, or try a different craving…"
                className="max-h-32 min-h-[46px] flex-1 resize-none rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-base leading-6 text-zinc-900 placeholder:text-zinc-400 transition-[border-color] duration-150 ease-out hover:border-zinc-400 md:text-sm"
              />
              <button
                type="submit"
                disabled={isAnyTurnLoading || !composerText.trim()}
                aria-label="Send message"
                className="inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl bg-accent text-white select-none transition-[transform,background-color] duration-150 ease-out hover:bg-accent-hover active:scale-[0.96] disabled:bg-accent-muted disabled:text-white/90"
              >
                <ArrowUp className="h-4 w-4" strokeWidth={2.4} aria-hidden="true" />
              </button>
            </motion.form>
          </div>
        </section>
      ) : (
        /* 2B. Resting Home view — Ask or Manual selector + Ready for your kitchen grid */
        <section className="mx-auto w-full max-w-4xl py-8 sm:py-10">
          {/* Unified finder card with Ask / Manual segmented switcher */}
          <div className="rounded-2xl bg-white p-5 shadow-raised sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-xl leading-[1.15] font-bold tracking-tight text-zinc-900 sm:text-2xl">
                What should you cook?
              </h1>

              {/* Segmented control: outer 10px radius, 4px padding, inner 6px radius */}
              <div
                data-tour="mode-toggle"
                role="tablist"
                aria-label="Meal finder mode"
                className="inline-flex items-center rounded-[10px] bg-zinc-100/90 p-1 select-none"
              >
                {(
                  [
                    { id: "ask", label: "Ask" },
                    { id: "manual", label: "Manual" },
                  ] as const
                ).map((tab) => {
                  const active = mode === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => handleSwitchMode(tab.id)}
                      className={`relative min-h-[34px] rounded-[6px] px-3.5 py-1 text-sm font-medium transition-[color] duration-150 ease-out ${
                        active
                          ? "text-zinc-900"
                          : "text-zinc-500 hover:text-zinc-800"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="finder-mode-pill"
                          transition={
                            prefersReducedMotion
                              ? { duration: 0 }
                              : { type: "spring", duration: 0.28, bounce: 0 }
                          }
                          className="pointer-events-none absolute inset-0 rounded-[6px] bg-white shadow-control"
                        />
                      )}
                      <span className="relative z-10">{tab.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <motion.div
              initial={false}
              animate={{
                height:
                  prefersReducedMotion || !hasInteractedWithModeRef.current
                    ? "auto"
                    : panelHeight,
              }}
              transition={
                prefersReducedMotion
                  ? { duration: 0 }
                  : {
                      height: {
                        duration: 0.28,
                        ease: [0.32, 0.72, 0, 1],
                      },
                    }
              }
              className="-mx-2 -mb-2 overflow-hidden px-2"
            >
              <div ref={panelMeasureRef} className="relative pt-4 pb-2">
                <AnimatePresence mode="popLayout" initial={false}>
                  {mode === "ask" ? (
                    <motion.form
                      key="ask-panel"
                      layoutId={
                        prefersReducedMotion ? undefined : "ask-composer-bar"
                      }
                      layout={prefersReducedMotion ? false : "position"}
                      onSubmit={handleComposerSubmit}
                      noValidate
                      initial={
                        prefersReducedMotion
                          ? false
                          : { opacity: 0, y: 4, filter: "blur(2px)" }
                      }
                      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                      exit={
                        prefersReducedMotion
                          ? { opacity: 0 }
                          : {
                              opacity: 0,
                              y: -3,
                              filter: "blur(2px)",
                              transition: {
                                duration: 0.13,
                                ease: [0.4, 0, 1, 1],
                              },
                            }
                      }
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : {
                              layout: {
                                type: "spring",
                                duration: 0.42,
                                bounce: 0,
                              },
                              duration: 0.22,
                              ease: [0.215, 0.61, 0.355, 1],
                            }
                      }
                    >
                      <div
                        data-tour="ask-input"
                        className="flex flex-col gap-3 sm:flex-row sm:items-center"
                      >
                        <label htmlFor="ask-meal-input" className="sr-only">
                          Tell Meal Maker what you want to cook
                        </label>
                        <input
                          id="ask-meal-input"
                          type="text"
                          maxLength={400}
                          autoComplete="off"
                          data-lpignore="true"
                          data-1p-ignore="true"
                          value={composerText}
                          onChange={(e) => setComposerText(e.target.value)}
                          placeholder="Tell me what you feel like — e.g. something hot in 10 min, microwave only, or spicy chicken"
                          className="min-h-[46px] flex-1 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-base text-zinc-900 placeholder:text-zinc-400 transition-[border-color] duration-150 ease-out hover:border-zinc-400 md:text-sm"
                        />

                        <button
                          type="submit"
                          disabled={!composerText.trim()}
                          className="inline-flex min-h-[46px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-accent pr-4 pl-5 py-2.5 text-sm font-medium text-white select-none transition-[transform,background-color] duration-150 ease-out hover:bg-accent-hover active:scale-[0.96] disabled:bg-accent-muted disabled:text-white/90"
                        >
                          <span>Ask</span>
                          <ArrowRight className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </motion.form>
                  ) : (
                    <motion.div
                      key="manual-panel"
                      initial={
                        prefersReducedMotion
                          ? false
                          : { opacity: 0, y: 4, filter: "blur(2px)" }
                      }
                      animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                      exit={
                        prefersReducedMotion
                          ? { opacity: 0 }
                          : {
                              opacity: 0,
                              y: -3,
                              filter: "blur(2px)",
                              transition: {
                                duration: 0.13,
                                ease: [0.4, 0, 1, 1],
                              },
                            }
                      }
                      transition={{
                        duration: prefersReducedMotion ? 0 : 0.22,
                        ease: [0.215, 0.61, 0.355, 1],
                      }}
                      className="pt-1"
                    >
                      {/* Time */}
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-zinc-600">
                            Time available
                          </span>
                          {hasManualFilters && (
                            <button
                              type="button"
                              onClick={() => {
                                setCustomDraft("");
                                onResetMealFilters();
                              }}
                              className="relative rounded-md px-2 py-0.5 text-xs font-medium text-zinc-500 select-none transition-[color,background-color] duration-150 ease-out before:absolute before:-inset-2 hover:bg-zinc-100 hover:text-zinc-900"
                            >
                              Reset
                            </button>
                          )}
                        </div>

                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {NUMERIC_TIME_PRESETS.map((preset) => {
                            const selected =
                              !isCustomActive &&
                              preferences.timeMinutes === preset.value;
                            return (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() =>
                                  handleSelectTimePreset(preset.value)
                                }
                                aria-pressed={selected}
                                className={`min-h-[40px] whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium tabular-nums select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out active:scale-[0.96] ${
                                  selected
                                    ? "bg-accent-soft text-accent shadow-selected"
                                    : "bg-white text-zinc-800 shadow-control hover:bg-zinc-50 hover:text-zinc-900 hover:shadow-control-hover"
                                }`}
                              >
                                {preset.label}
                              </button>
                            );
                          })}

                          <button
                            type="button"
                            onClick={() => handleSelectTimePreset(null)}
                            aria-pressed={preferences.timeMinutes === null}
                            className={`min-h-[40px] whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out active:scale-[0.96] ${
                              preferences.timeMinutes === null
                                ? "bg-accent-soft text-accent shadow-selected"
                                : "bg-white text-zinc-600 shadow-control hover:bg-zinc-50 hover:text-zinc-900 hover:shadow-control-hover"
                            }`}
                          >
                            Any time
                          </button>

                          <div className="flex items-center pl-0.5">
                            <label htmlFor="exact-minutes" className="sr-only">
                              Exact maximum minutes
                            </label>
                            <input
                              id="exact-minutes"
                              type="text"
                              inputMode="numeric"
                              pattern="[0-9]*"
                              autoComplete="off"
                              spellCheck={false}
                              data-lpignore="true"
                              data-1p-ignore="true"
                              placeholder="Exact min"
                              value={customDraft}
                              onChange={(e) =>
                                handleCustomMinutesChange(e.target.value)
                              }
                              className="min-h-[40px] w-24 rounded-lg border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-base text-zinc-900 tabular-nums placeholder:font-sans placeholder:text-zinc-400 transition-[border-color] duration-150 ease-out hover:border-zinc-400 md:text-sm"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Flavours */}
                      <div className="mt-5">
                        <div className="text-xs font-medium text-zinc-600">
                          Flavours{" "}
                          <span className="font-normal text-zinc-400">
                            (optional)
                          </span>
                        </div>
                        <div className="mt-2 flex flex-wrap gap-2">
                          {FLAVOUR_CHOICES.map((flavour) => {
                            const selected =
                              preferences.flavours.includes(flavour);
                            return (
                              <button
                                key={flavour}
                                type="button"
                                onClick={() => toggleFlavour(flavour)}
                                aria-pressed={selected}
                                className={`inline-flex min-h-[38px] items-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out active:scale-[0.96] ${
                                  selected
                                    ? "bg-accent-soft text-accent shadow-selected"
                                    : "bg-white text-zinc-700 shadow-control hover:bg-zinc-50 hover:text-zinc-900 hover:shadow-control-hover"
                                }`}
                              >
                                <span>{flavour}</span>
                                {selected && (
                                  <Check
                                    className="h-3.5 w-3.5 shrink-0"
                                    strokeWidth={2.5}
                                    aria-hidden="true"
                                  />
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          </div>

          {/* Ready for your kitchen grid */}
          <div className="mt-10">
            <div className="border-b-hairline pb-3.5">
              <h2 className="text-base font-bold tracking-tight text-zinc-900 sm:text-lg">
                Ready for your kitchen
              </h2>
            </div>

            {displayedGridRecipes.length === 0 ? (
              <motion.div
                key="empty-filter-state"
                initial={prefersReducedMotion ? false : { opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: prefersReducedMotion ? 0 : 0.2,
                  ease: [0.215, 0.61, 0.355, 1],
                }}
                className="mt-6 flex min-h-[200px] flex-col items-center justify-center rounded-xl bg-zinc-50/75 p-6 text-center shadow-raised"
              >
                {profileRecipes.length === 0 ? (
                  <>
                    <p className="text-sm font-medium text-zinc-900">
                      No catalogue recipes match your current diet and equipment
                    </p>
                    <p className="mt-1 max-w-[44ch] text-xs text-zinc-600">
                      Update your saved diet or equipment defaults to see
                      available meals.
                    </p>
                    <button
                      type="button"
                      onClick={onOpenEditProfile}
                      className="mt-4 inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-lg bg-white px-4 py-2 text-sm font-medium text-zinc-800 shadow-control select-none transition-[transform,box-shadow,background-color] duration-150 ease-out hover:bg-zinc-50 hover:shadow-control-hover active:scale-[0.96]"
                    >
                      Edit diet &amp; kitchen
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-medium text-zinc-900">
                      {preferences.timeMinutes !== null &&
                      manualResult.shortestCompatibleMinutes !== null &&
                      preferences.timeMinutes <
                        manualResult.shortestCompatibleMinutes
                        ? `Nothing fits under ${preferences.timeMinutes}\u00A0min`
                        : "No recipes match those filters"}
                    </p>
                    <p className="mt-1 max-w-[46ch] text-xs text-zinc-600">
                      {preferences.timeMinutes !== null &&
                      manualResult.shortestCompatibleMinutes !== null &&
                      preferences.timeMinutes <
                        manualResult.shortestCompatibleMinutes
                        ? `The quickest compatible recipe takes ${manualResult.shortestCompatibleMinutes}\u00A0min.`
                        : "Try widening your time cap or clearing a flavour tag."}
                    </p>
                    <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                      {preferences.timeMinutes !== null &&
                        manualResult.shortestCompatibleMinutes !== null &&
                        preferences.timeMinutes <
                          manualResult.shortestCompatibleMinutes && (
                          <button
                            type="button"
                            onClick={() =>
                              handleSelectTimePreset(
                                manualResult.shortestCompatibleMinutes
                              )
                            }
                            className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-lg bg-accent px-4 py-2 text-sm font-medium text-white tabular-nums select-none transition-[transform,background-color] duration-150 ease-out hover:bg-accent-hover active:scale-[0.96]"
                          >
                            Try {manualResult.shortestCompatibleMinutes}&nbsp;min
                          </button>
                        )}
                      {preferences.flavours.length > 0 && (
                        <button
                          type="button"
                          onClick={() => onUpdatePreferences({ flavours: [] })}
                          className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-lg bg-white px-4 py-2 text-sm font-medium text-zinc-800 shadow-control select-none transition-[transform,box-shadow,background-color] duration-150 ease-out hover:bg-zinc-50 hover:shadow-control-hover active:scale-[0.96]"
                        >
                          Clear flavours
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setCustomDraft("");
                          onUpdatePreferences({
                            timeMinutes: null,
                            flavours: [],
                          });
                        }}
                        className="inline-flex min-h-[44px] items-center justify-center whitespace-nowrap rounded-lg bg-white px-4 py-2 text-sm font-medium text-zinc-700 shadow-control select-none transition-[transform,box-shadow,background-color] duration-150 ease-out hover:bg-zinc-50 hover:text-zinc-900 hover:shadow-control-hover active:scale-[0.96]"
                      >
                        Show all
                      </button>
                    </div>
                  </>
                )}
              </motion.div>
            ) : (
              <CatalogueGrid
                recipes={displayedGridRecipes}
                savedIdSet={savedIdSet}
                prefersReducedMotion={Boolean(prefersReducedMotion)}
                onCook={onCook}
                onToggleSave={onToggleSave}
              />
            )}
          </div>
        </section>
      )}
    </LayoutGroup>
  );
}
