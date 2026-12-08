/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { CookView } from "./components/CookView.tsx";
import { SavedView } from "./components/SavedView.tsx";
import { SplashScreen } from "./components/SplashScreen.tsx";
import { SpotlightTour } from "./components/SpotlightTour.tsx";
import { TasteSetup } from "./components/TasteSetup.tsx";
import { TopBar } from "./components/TopBar.tsx";
import type { AppView } from "./components/TopBar.tsx";
import type {
  ChatTurn,
  DietOption,
  EquipmentType,
  FollowUpTurn,
  Recipe,
  RecommendationResponse,
  SavedProfile,
  TastePreferences,
} from "./types.ts";
import { getRecipeById } from "./utils/recipes.ts";

const SAVED_STORAGE_KEY = "meal_maker_saved_ids_v1";
const PROFILE_STORAGE_KEY = "meal_maker_profile_v1";
const TOUR_STORAGE_KEY = "meal_maker_tour_seen_v1";

function hasSeenTour(): boolean {
  try {
    return window.localStorage.getItem(TOUR_STORAGE_KEY) === "1";
  } catch {
    return true;
  }
}

const VALID_DIETS = new Set<DietOption>([
  "none",
  "vegetarian",
  "vegan",
  "pescatarian",
  "no_red_meat",
]);

const VALID_UNAVAILABLE_EQUIPMENT = new Set<EquipmentType>([
  "stovetop",
  "oven",
  "microwave",
]);

function createMealPreferences(profile: SavedProfile | null): TastePreferences {
  return {
    diet: profile?.diet ?? "none",
    timeMinutes: null,
    flavours: [],
    unavailableEquipment: profile?.unavailableEquipment ?? [],
    notes: "",
  };
}

function loadSavedIds(): string[] {
  try {
    const raw = window.localStorage.getItem(SAVED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (id): id is string => typeof id === "string" && Boolean(getRecipeById(id))
    );
  } catch {
    return [];
  }
}

function loadSavedProfile(): SavedProfile | null {
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== "object") return null;

    const diet =
      typeof parsed.diet === "string" &&
      VALID_DIETS.has(parsed.diet as DietOption)
        ? (parsed.diet as DietOption)
        : "none";

    const unavailableEquipment = Array.isArray(parsed.unavailableEquipment)
      ? parsed.unavailableEquipment.filter(
          (item): item is EquipmentType =>
            typeof item === "string" &&
            VALID_UNAVAILABLE_EQUIPMENT.has(item as EquipmentType)
        )
      : [];

    return { diet, unavailableEquipment };
  } catch {
    return null;
  }
}

function summarizeAssistantTurn(response: RecommendationResponse | null): string {
  if (!response) return "How much time do you have to cook?";
  const parts: string[] = [];
  if (response.message && response.message.trim()) {
    parts.push(response.message.trim());
  }
  if (response.recommendations.length > 0) {
    const names = response.recommendations
      .map((rec) => getRecipeById(rec.recipe_id)?.name ?? rec.recipe_id)
      .join(", ");
    parts.push(`Recommended: ${names}`);
  }
  return parts.length > 0 ? parts.join(" — ") : "Asked about meal preferences.";
}

export default function App() {
  const prefersReducedMotion = useReducedMotion();
  const hasNavigatedRef = useRef<boolean>(false);
  const [showSplash, setShowSplash] = useState<boolean>(true);
  const [activeView, setActiveView] = useState<AppView>("setup");
  const [previousView, setPreviousView] = useState<AppView>("setup");

  const [savedProfile, setSavedProfile] = useState<SavedProfile | null>(() =>
    loadSavedProfile()
  );
  const [isEditingProfile, setIsEditingProfile] = useState<boolean>(false);
  const [preferences, setPreferences] = useState<TastePreferences>(() =>
    createMealPreferences(loadSavedProfile())
  );

  const [chatTurns, setChatTurns] = useState<ChatTurn[]>([]);
  const [outOfScopeCount, setOutOfScopeCount] = useState<number>(0);
  const requestIdRef = useRef<number>(0);

  const [savedIds, setSavedIds] = useState<string[]>(() => loadSavedIds());
  const [activeRecipe, setActiveRecipe] = useState<Recipe | null>(null);
  const [isTourOpen, setIsTourOpen] = useState<boolean>(false);
  const [tourResetSignal, setTourResetSignal] = useState<number>(0);
  const tourStartTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (tourStartTimerRef.current !== null) {
        window.clearTimeout(tourStartTimerRef.current);
      }
    };
  }, []);

  // Auto-trigger brief spotlight tour once on first visit to Home
  useEffect(() => {
    if (
      showSplash ||
      isTourOpen ||
      activeView !== "setup" ||
      savedProfile === null ||
      isEditingProfile ||
      chatTurns.length > 0 ||
      hasSeenTour()
    ) {
      return;
    }

    const id = window.setTimeout(() => {
      setTourResetSignal((n) => n + 1);
      setIsTourOpen(true);
    }, 340);

    return () => window.clearTimeout(id);
  }, [
    activeView,
    chatTurns.length,
    isEditingProfile,
    isTourOpen,
    savedProfile,
    showSplash,
  ]);

  const handleCloseTour = useCallback(() => {
    if (tourStartTimerRef.current !== null) {
      window.clearTimeout(tourStartTimerRef.current);
      tourStartTimerRef.current = null;
    }
    setIsTourOpen(false);
    try {
      window.localStorage.setItem(TOUR_STORAGE_KEY, "1");
    } catch {
      // Ignore storage quota or private mode failures cleanly
    }
  }, []);

  const handleStartTour = useCallback(() => {
    if (tourStartTimerRef.current !== null) {
      window.clearTimeout(tourStartTimerRef.current);
    }
    hasNavigatedRef.current = true;
    setIsEditingProfile(false);
    requestIdRef.current += 1;
    setChatTurns([]);
    setOutOfScopeCount(0);
    setActiveView("setup");
    setTourResetSignal((n) => n + 1);
    window.scrollTo({ top: 0, behavior: "auto" });
    tourStartTimerRef.current = window.setTimeout(() => {
      tourStartTimerRef.current = null;
      setIsTourOpen(true);
    }, 180);
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(savedIds));
    } catch {
      // Ignore storage quota or private mode failures cleanly
    }
  }, [savedIds]);

  const persistProfile = useCallback((profile: SavedProfile) => {
    setSavedProfile(profile);
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore storage quota or private mode failures cleanly
    }
  }, []);

  const handleUpdatePreferences = useCallback(
    (patch: Partial<TastePreferences>) => {
      setPreferences((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const handleSaveProfile = useCallback(
    (profile: SavedProfile) => {
      const prevDiet = savedProfile?.diet ?? preferences.diet;
      const prevEquip = new Set(
        savedProfile?.unavailableEquipment ?? preferences.unavailableEquipment
      );
      const equipChanged =
        prevEquip.size !== profile.unavailableEquipment.length ||
        profile.unavailableEquipment.some((eq) => !prevEquip.has(eq));
      const profileChanged = prevDiet !== profile.diet || equipChanged;

      persistProfile(profile);
      setPreferences((prev) => ({
        ...prev,
        diet: profile.diet,
        unavailableEquipment: profile.unavailableEquipment,
      }));
      if (profileChanged) {
        requestIdRef.current += 1;
        setChatTurns([]);
        setOutOfScopeCount(0);
      }
      setIsEditingProfile(false);
      setActiveView("setup");
    },
    [
      persistProfile,
      preferences.diet,
      preferences.unavailableEquipment,
      savedProfile,
    ]
  );

  const handleOpenProfile = useCallback(() => {
    setIsEditingProfile(true);
    setActiveView("setup");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const runChatRequest = useCallback(
    async (
      turnId: string,
      basePrompt: string,
      followUps: FollowUpTurn[],
      priorOutOfScope: number
    ) => {
      const reqId = ++requestIdRef.current;

      const askPrefs: TastePreferences = {
        diet: preferences.diet,
        timeMinutes: null,
        flavours: [],
        unavailableEquipment: preferences.unavailableEquipment,
        notes: basePrompt,
      };

      try {
        const res = await fetch("/api/recommend", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            preferences: askPrefs,
            followUps,
            outOfScopeCount: priorOutOfScope,
          }),
        });

        const payload = await res.json().catch(() => null);

        if (!res.ok) {
          throw new Error(
            (payload && typeof payload.error === "string" && payload.error) ||
              "Could not get meal recommendations right now."
          );
        }

        if (reqId !== requestIdRef.current) return;

        const data = payload as RecommendationResponse;
        setChatTurns((prev) =>
          prev.map((turn) =>
            turn.id === turnId
              ? { ...turn, response: data, error: null, isLoading: false }
              : turn
          )
        );
        if (data.status === "out_of_scope") {
          setOutOfScopeCount((c) => c + 1);
        }
      } catch (err) {
        if (reqId !== requestIdRef.current) return;
        const message =
          err instanceof Error
            ? err.message
            : "Something went wrong while fetching recommendations.";
        setChatTurns((prev) =>
          prev.map((turn) =>
            turn.id === turnId
              ? { ...turn, response: null, error: message, isLoading: false }
              : turn
          )
        );
      }
    },
    [preferences.diet, preferences.unavailableEquipment]
  );

  const handleSendChatMessage = useCallback(
    (rawMessage: string) => {
      const trimmed = rawMessage.trim();
      if (!trimmed) return;

      persistProfile({
        diet: preferences.diet,
        unavailableEquipment: preferences.unavailableEquipment,
      });

      const turnId = `turn-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const completedTurns = chatTurns.filter((t) => t.response !== null);

      let basePrompt = trimmed;
      const followUps: FollowUpTurn[] = [];

      if (completedTurns.length > 0) {
        basePrompt = completedTurns[0].userMessage;
        for (let i = 1; i < completedTurns.length; i++) {
          followUps.push({
            assistantMessage: summarizeAssistantTurn(
              completedTurns[i - 1].response
            ),
            userReply: completedTurns[i].userMessage,
          });
        }
        followUps.push({
          assistantMessage: summarizeAssistantTurn(
            completedTurns[completedTurns.length - 1].response
          ),
          userReply: trimmed,
        });
      }

      setChatTurns((prev) => [
        ...prev,
        {
          id: turnId,
          userMessage: trimmed,
          response: null,
          error: null,
          isLoading: true,
        },
      ]);

      void runChatRequest(turnId, basePrompt, followUps, outOfScopeCount);
    },
    [
      chatTurns,
      outOfScopeCount,
      persistProfile,
      preferences.diet,
      preferences.unavailableEquipment,
      runChatRequest,
    ]
  );

  const handleRetryTurn = useCallback(
    (turnId: string) => {
      const idx = chatTurns.findIndex((t) => t.id === turnId);
      if (idx === -1) return;

      const target = chatTurns[idx];
      const priorCompleted = chatTurns
        .slice(0, idx)
        .filter((t) => t.response !== null);

      let basePrompt = target.userMessage;
      const followUps: FollowUpTurn[] = [];

      if (priorCompleted.length > 0) {
        basePrompt = priorCompleted[0].userMessage;
        for (let i = 1; i < priorCompleted.length; i++) {
          followUps.push({
            assistantMessage: summarizeAssistantTurn(
              priorCompleted[i - 1].response
            ),
            userReply: priorCompleted[i].userMessage,
          });
        }
        followUps.push({
          assistantMessage: summarizeAssistantTurn(
            priorCompleted[priorCompleted.length - 1].response
          ),
          userReply: target.userMessage,
        });
      }

      setChatTurns((prev) =>
        prev.map((t) =>
          t.id === turnId ? { ...t, error: null, isLoading: true } : t
        )
      );

      void runChatRequest(turnId, basePrompt, followUps, outOfScopeCount);
    },
    [chatTurns, outOfScopeCount, runChatRequest]
  );

  const handleExitChat = useCallback(() => {
    requestIdRef.current += 1;
    setChatTurns([]);
    setOutOfScopeCount(0);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleToggleSave = useCallback((recipeId: string) => {
    if (!getRecipeById(recipeId)) return;
    setSavedIds((prev) =>
      prev.includes(recipeId)
        ? prev.filter((id) => id !== recipeId)
        : [recipeId, ...prev]
    );
  }, []);

  const handleRemoveSaved = useCallback((recipeId: string) => {
    setSavedIds((prev) => prev.filter((id) => id !== recipeId));
  }, []);

  const handleRestoreSaved = useCallback((recipeId: string, index: number) => {
    if (!getRecipeById(recipeId)) return;
    setSavedIds((prev) => {
      if (prev.includes(recipeId)) return prev;
      const next = [...prev];
      const clampedIndex = Math.max(0, Math.min(index, next.length));
      next.splice(clampedIndex, 0, recipeId);
      return next;
    });
  }, []);

  const handleOpenCook = useCallback(
    (recipe: Recipe) => {
      hasNavigatedRef.current = true;
      const origin: AppView = activeView === "saved" ? "saved" : "setup";
      setPreviousView(origin);
      setActiveRecipe(recipe);
      setActiveView("cook");
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [activeView]
  );

  const handleResetMealFilters = useCallback(() => {
    setPreferences(createMealPreferences(savedProfile));
  }, [savedProfile]);

  const handleNavigate = useCallback((view: AppView) => {
    hasNavigatedRef.current = true;
    setIsEditingProfile(false);
    if (view === "setup") {
      requestIdRef.current += 1;
      setChatTurns([]);
      setOutOfScopeCount(0);
    }
    setActiveView(view);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const handleSplashComplete = useCallback(() => {
    setShowSplash(false);
  }, []);

  const cookBackLabel =
    previousView === "saved"
      ? "Back to saved"
      : chatTurns.length > 0
        ? "Back to chat"
        : "Back to home";

  const handleBackFromCook = useCallback(() => {
    hasNavigatedRef.current = true;
    setIsEditingProfile(false);
    setActiveView(previousView);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [previousView]);

  const viewTransitionKey =
    activeView === "cook" && activeRecipe
      ? `cook-${activeRecipe.id}`
      : activeView;

  return (
    <div className="min-h-screen bg-white text-zinc-900">
      <SplashScreen
        isVisible={showSplash}
        onComplete={handleSplashComplete}
      />

      <TopBar
        activeView={activeView}
        hasSavedProfile={savedProfile !== null}
        isEditingProfile={isEditingProfile}
        savedCount={savedIds.length}
        onNavigate={handleNavigate}
        onOpenProfile={handleOpenProfile}
        onStartTour={handleStartTour}
      />

      <SpotlightTour isOpen={isTourOpen} onClose={handleCloseTour} />

      <main
        id="main-content"
        className={`mx-auto w-full max-w-5xl px-4 sm:px-6 ${
          activeView === "setup" &&
          savedProfile !== null &&
          !isEditingProfile &&
          chatTurns.length > 0
            ? "pb-0"
            : "pb-16"
        }`}
      >
        <motion.div
          key={viewTransitionKey}
          initial={
            prefersReducedMotion || !hasNavigatedRef.current
              ? false
              : { opacity: 0, y: 6 }
          }
          animate={{ opacity: 1, y: 0 }}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.18,
            ease: [0.215, 0.61, 0.355, 1],
          }}
        >
          {activeView === "setup" && (
            <TasteSetup
              preferences={preferences}
              hasSavedProfile={savedProfile !== null}
              isEditingProfile={isEditingProfile}
              chatTurns={chatTurns}
              savedIds={savedIds}
              tourResetSignal={tourResetSignal}
              onUpdatePreferences={handleUpdatePreferences}
              onResetMealFilters={handleResetMealFilters}
              onOpenEditProfile={() => setIsEditingProfile(true)}
              onCancelEditProfile={() => setIsEditingProfile(false)}
              onSaveProfile={handleSaveProfile}
              onSendChatMessage={handleSendChatMessage}
              onRetryTurn={handleRetryTurn}
              onExitChat={handleExitChat}
              onCook={handleOpenCook}
              onToggleSave={handleToggleSave}
            />
          )}

          {activeView === "saved" && (
            <SavedView
              savedIds={savedIds}
              onCook={handleOpenCook}
              onRemove={handleRemoveSaved}
              onRestore={handleRestoreSaved}
              onGoToSetup={() => handleNavigate("setup")}
            />
          )}

          {activeView === "cook" && activeRecipe && (
            <CookView
              recipe={activeRecipe}
              backLabel={cookBackLabel}
              isSaved={savedIds.includes(activeRecipe.id)}
              onBack={handleBackFromCook}
              onToggleSave={handleToggleSave}
            />
          )}
        </motion.div>
      </main>
    </div>
  );
}
