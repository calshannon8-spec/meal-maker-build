import { useEffect } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { RECIPES } from "../utils/recipes.ts";
import { MealMakerIcon } from "./MealMakerIcon.tsx";

interface SplashScreenProps {
  isVisible: boolean;
  onComplete: () => void;
}

const SPLASH_DURATION_MS = 780;
const REDUCED_SPLASH_DURATION_MS = 140;

export function SplashScreen({ isVisible, onComplete }: SplashScreenProps) {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    if (!isVisible) return;

    // Warm & decode above-the-fold recipe photos during the splash so Home paints with zero pop-in
    const preloadTargets = RECIPES.slice(0, 6)
      .map((r) => r.image)
      .filter((src): src is string => Boolean(src));
    for (const src of preloadTargets) {
      const img = new Image();
      img.decoding = "async";
      img.src = src;
      if (typeof img.decode === "function") {
        void img.decode().catch(() => undefined);
      }
    }

    let cancelled = false;
    let remainingMs = prefersReducedMotion
      ? REDUCED_SPLASH_DURATION_MS
      : SPLASH_DURATION_MS;
    let startedAt = Date.now();
    let timerId: number | null = null;

    const finish = () => {
      if (cancelled) return;
      const fontsReady =
        typeof document !== "undefined" && "fonts" in document
          ? Promise.race([
              document.fonts.ready.then(() => undefined),
              new Promise<void>((resolve) => window.setTimeout(resolve, 250)),
            ])
          : Promise.resolve();

      void fontsReady.then(() => {
        if (!cancelled) {
          onComplete();
        }
      });
    };

    const startTimer = () => {
      startedAt = Date.now();
      timerId = window.setTimeout(finish, Math.max(0, remainingMs));
    };

    // Pause splash countdown when tab is hidden (emil-touch-and-accessibility)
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

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" ||
        event.key === "Enter" ||
        event.key === " "
      ) {
        onComplete();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isVisible, onComplete, prefersReducedMotion]);

  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key="meal-maker-splash"
          role="status"
          aria-live="polite"
          aria-label="Loading Meal Maker"
          onClick={onComplete}
          initial={{ opacity: 1 }}
          exit={{
            opacity: 0,
            transition: {
              duration: prefersReducedMotion ? 0 : 0.24,
              ease: [0.215, 0.61, 0.355, 1],
            },
          }}
          className="fixed inset-0 z-(--z-splash) flex cursor-pointer items-center justify-center bg-white select-none"
        >
          <motion.div
            initial={
              prefersReducedMotion
                ? { opacity: 1 }
                : { opacity: 0, scale: 0.96 }
            }
            animate={{ opacity: 1, scale: 1 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: 1.03 }
            }
            transition={{
              duration: prefersReducedMotion ? 0 : 0.24,
              ease: [0.215, 0.61, 0.355, 1],
            }}
          >
            <MealMakerIcon
              className="h-14 w-14 text-accent"
              animated={!prefersReducedMotion}
            />
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
