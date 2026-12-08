import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";

export interface TourStep {
  id: string;
  selector: string;
  title: string;
  body: string;
  padding?: number;
  radius?: number;
}

const TOUR_STEPS: readonly TourStep[] = [
  {
    id: "ask",
    selector: '[data-tour="ask-input"]',
    title: "Ask in your own words",
    body: "Tell Meal Maker what you're craving, what you have, or how much time you've got — it replies with up to two tailored picks.",
    padding: 8,
    radius: 16,
  },
  {
    id: "mode",
    selector: '[data-tour="mode-toggle"]',
    title: "Or browse with Manual filters",
    body: "Prefer tapping filters over chatting? Switch to Manual anytime to narrow recipes live by time and flavour.",
    padding: 6,
    radius: 14,
  },
  {
    id: "recipe",
    selector: '[data-tour="first-recipe"]',
    title: "Cook or save in one tap",
    body: "Every meal here already fits your kitchen. Open any recipe to scale portions automatically and check off steps.",
    padding: 6,
    radius: 16,
  },
  {
    id: "profile",
    selector: '[data-tour="diet-kitchen"]',
    title: "Your diet & kitchen stay saved",
    body: "Update your dietary preference or unavailable appliances here anytime — everything updates immediately.",
    padding: 6,
    radius: 12,
  },
];

interface CutoutRect {
  x: number;
  y: number;
  width: number;
  height: number;
  radius: number;
}

interface SpotlightTourProps {
  isOpen: boolean;
  onClose: () => void;
}

const VIEWPORT_MARGIN = 16;
const POPOVER_GAP = 14;
const MAX_POPOVER_WIDTH = 328;

export function SpotlightTour({ isOpen, onClose }: SpotlightTourProps) {
  const prefersReducedMotion = useReducedMotion();
  const [availableSteps, setAvailableSteps] = useState<TourStep[]>([]);
  const [stepIndex, setStepIndex] = useState<number>(0);
  const [cutout, setCutout] = useState<CutoutRect | null>(null);
  const [popoverSize, setPopoverSize] = useState<{ width: number; height: number }>({
    width: MAX_POPOVER_WIDTH,
    height: 172,
  });
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const nextButtonRef = useRef<HTMLButtonElement | null>(null);

  const currentStep = availableSteps[stepIndex] ?? null;

  // Resolve available DOM steps whenever tour opens
  useEffect(() => {
    if (!isOpen) {
      setCutout(null);
      return;
    }

    const resolveSteps = () => {
      const present = TOUR_STEPS.filter((step) => {
        const el = document.querySelector(step.selector);
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
      });

      if (present.length === 0) {
        onClose();
        return;
      }

      setAvailableSteps(present);
      setStepIndex(0);
    };

    const rafId = window.requestAnimationFrame(resolveSteps);
    return () => window.cancelAnimationFrame(rafId);
  }, [isOpen, onClose]);

  const measureCurrentTarget = useCallback(() => {
    if (!isOpen || !currentStep) return;
    const el = document.querySelector(currentStep.selector);
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const pad = currentStep.padding ?? 8;
    const radius = currentStep.radius ?? 14;
    const x = Math.max(4, rect.left - pad);
    const y = Math.max(4, rect.top - pad);
    const width = Math.min(window.innerWidth - x - 4, rect.width + pad * 2);
    const height = rect.height + pad * 2;

    setCutout((prev) => {
      if (
        prev &&
        Math.abs(prev.x - x) < 0.5 &&
        Math.abs(prev.y - y) < 0.5 &&
        Math.abs(prev.width - width) < 0.5 &&
        Math.abs(prev.height - height) < 0.5 &&
        prev.radius === radius
      ) {
        return prev;
      }
      return { x, y, width, height, radius };
    });
  }, [currentStep, isOpen]);

  // Ensure target is scrolled comfortably into view and track layout/scroll updates
  useEffect(() => {
    if (!isOpen || !currentStep) return;
    const el = document.querySelector(currentStep.selector);
    if (!el) return;

    const rect = el.getBoundingClientRect();
    const isHeaderTarget = currentStep.id === "profile";
    const needsScroll =
      !isHeaderTarget &&
      (rect.top < 76 || rect.bottom > window.innerHeight - 150);

    if (needsScroll) {
      el.scrollIntoView({
        behavior: prefersReducedMotion ? "auto" : "smooth",
        block: "center",
      });
    }

    measureCurrentTarget();

    // Re-measure briefly while smooth scroll settles
    const settleIds = [
      window.setTimeout(measureCurrentTarget, 120),
      window.setTimeout(measureCurrentTarget, 320),
    ];

    let rafId = 0;
    const scheduleMeasure = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        measureCurrentTarget();
      });
    };

    window.addEventListener("scroll", scheduleMeasure, { passive: true });
    window.addEventListener("resize", scheduleMeasure, { passive: true });

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(scheduleMeasure);
      observer.observe(el);
    }

    return () => {
      for (const id of settleIds) window.clearTimeout(id);
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", scheduleMeasure);
      window.removeEventListener("resize", scheduleMeasure);
      observer?.disconnect();
    };
  }, [currentStep, isOpen, measureCurrentTarget, prefersReducedMotion]);

  // Measure popover card height for exact above/below clamping
  useLayoutEffect(() => {
    if (!isOpen || !popoverRef.current) return;
    const rect = popoverRef.current.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setPopoverSize((prev) =>
        Math.abs(prev.width - rect.width) < 1 &&
        Math.abs(prev.height - rect.height) < 1
          ? prev
          : { width: rect.width, height: rect.height }
      );
    }
  }, [isOpen, stepIndex, currentStep]);

  // Focus primary action when tour opens
  useEffect(() => {
    if (!isOpen || !cutout) return;
    const id = window.setTimeout(() => {
      nextButtonRef.current?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(id);
  }, [isOpen, Boolean(cutout)]);

  const handleNext = useCallback(() => {
    if (stepIndex >= availableSteps.length - 1) {
      onClose();
    } else {
      setStepIndex((i) => i + 1);
    }
  }, [availableSteps.length, onClose, stepIndex]);

  const handlePrev = useCallback(() => {
    setStepIndex((i) => Math.max(0, i - 1));
  }, []);

  // Keyboard navigation: Esc, ArrowRight, ArrowLeft
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      } else if (event.key === "ArrowRight") {
        event.preventDefault();
        handleNext();
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        handlePrev();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [handleNext, handlePrev, isOpen, onClose]);

  const springTransition = prefersReducedMotion
    ? { duration: 0 }
    : { type: "spring" as const, duration: 0.36, bounce: 0 };

  // Compute responsive clamped popover coordinates
  let popoverX = VIEWPORT_MARGIN;
  let popoverY = VIEWPORT_MARGIN;
  if (cutout && typeof window !== "undefined") {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const cardW = Math.min(MAX_POPOVER_WIDTH, vw - VIEWPORT_MARGIN * 2);
    const cardH = popoverSize.height;

    const targetCenterX = cutout.x + cutout.width / 2;
    const idealX = targetCenterX - cardW / 2;
    popoverX = Math.max(
      VIEWPORT_MARGIN,
      Math.min(idealX, vw - cardW - VIEWPORT_MARGIN)
    );

    const belowY = cutout.y + cutout.height + POPOVER_GAP;
    const aboveY = cutout.y - cardH - POPOVER_GAP;

    if (belowY + cardH <= vh - VIEWPORT_MARGIN) {
      popoverY = belowY;
    } else if (aboveY >= VIEWPORT_MARGIN) {
      popoverY = aboveY;
    } else {
      // Fallback: keep cleanly inside viewport
      popoverY = Math.max(
        VIEWPORT_MARGIN,
        Math.min(belowY, vh - cardH - VIEWPORT_MARGIN)
      );
    }
  }

  const isFirstStep = stepIndex === 0;
  const isLastStep = stepIndex >= availableSteps.length - 1;

  return (
    <AnimatePresence>
      {isOpen && currentStep && cutout && (
        <motion.div
          key="spotlight-tour-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{
            opacity: 0,
            transition: {
              duration: prefersReducedMotion ? 0 : 0.16,
              ease: [0.4, 0, 1, 1],
            },
          }}
          transition={{
            duration: prefersReducedMotion ? 0 : 0.2,
            ease: [0.215, 0.61, 0.355, 1],
          }}
          className="fixed inset-0 z-(--z-tour)"
        >
          {/* Dimmed backdrop with smooth spring-animated rounded spotlight cutout */}
          <svg
            aria-hidden="true"
            onClick={onClose}
            className="fixed inset-0 h-full w-full cursor-pointer"
          >
            <defs>
              <mask id="meal-maker-tour-cutout">
                <rect x="0" y="0" width="100%" height="100%" fill="white" />
                <motion.rect
                  initial={false}
                  animate={{
                    x: cutout.x,
                    y: cutout.y,
                    width: cutout.width,
                    height: cutout.height,
                    rx: cutout.radius,
                    ry: cutout.radius,
                  }}
                  transition={springTransition}
                  fill="black"
                />
              </mask>
            </defs>
            <rect
              x="0"
              y="0"
              width="100%"
              height="100%"
              fill="rgba(9, 9, 11, 0.34)"
              mask="url(#meal-maker-tour-cutout)"
            />
          </svg>

          {/* Crisp highlight ring synced with the cutout */}
          <motion.div
            aria-hidden="true"
            initial={false}
            animate={{
              x: cutout.x,
              y: cutout.y,
              width: cutout.width,
              height: cutout.height,
              borderRadius: cutout.radius,
            }}
            transition={springTransition}
            style={{
              boxShadow:
                "0 0 0 2px rgb(255 255 255 / 0.95), 0 0 0 4px oklch(0.427 0.081 158.5 / 0.28)",
            }}
            className="pointer-events-none fixed top-0 left-0"
          />

          {/* Floating tooltip card */}
          <motion.div
            ref={popoverRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="tour-step-title"
            aria-describedby="tour-step-body"
            initial={
              prefersReducedMotion
                ? { x: popoverX, y: popoverY, opacity: 1 }
                : { x: popoverX, y: popoverY + 6, opacity: 0, scale: 0.97 }
            }
            animate={{ x: popoverX, y: popoverY, opacity: 1, scale: 1 }}
            exit={
              prefersReducedMotion
                ? { opacity: 0 }
                : {
                    opacity: 0,
                    scale: 0.97,
                    transition: { duration: 0.14, ease: [0.4, 0, 1, 1] },
                  }
            }
            transition={springTransition}
            style={{
              width: "min(328px, calc(100vw - 32px))",
            }}
            className="fixed top-0 left-0 rounded-2xl bg-white p-4 shadow-toast"
          >
            {/* Header: step dots + count + close */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5" aria-hidden="true">
                {availableSteps.map((step, idx) => (
                  <span
                    key={step.id}
                    className={`h-1.5 rounded-full transition-[width,background-color] duration-200 ease-out ${
                      idx === stepIndex
                        ? "w-4 bg-accent"
                        : idx < stepIndex
                          ? "w-1.5 bg-accent/40"
                          : "w-1.5 bg-zinc-200"
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                <span className="font-mono text-[11px] font-medium text-zinc-500 tabular-nums">
                  {stepIndex + 1}/{availableSteps.length}
                </span>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close tour"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 select-none transition-[transform,background-color,color] duration-150 ease-out hover:bg-zinc-100 hover:text-zinc-700 active:scale-[0.95]"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* Step copy with crisp crossfade */}
            <div className="mt-2.5 min-h-[68px]">
              <AnimatePresence mode="wait" initial={false}>
                <motion.div
                  key={currentStep.id}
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
                          transition: { duration: 0.11, ease: [0.4, 0, 1, 1] },
                        }
                  }
                  transition={{
                    duration: prefersReducedMotion ? 0 : 0.18,
                    ease: [0.215, 0.61, 0.355, 1],
                  }}
                >
                  <h2
                    id="tour-step-title"
                    className="text-sm font-bold tracking-tight text-zinc-900"
                  >
                    {currentStep.title}
                  </h2>
                  <p
                    id="tour-step-body"
                    className="mt-1 text-xs leading-relaxed text-zinc-600"
                  >
                    {currentStep.body}
                  </p>
                </motion.div>
              </AnimatePresence>
            </div>

            {/* Footer actions */}
            <div className="mt-4 flex items-center justify-between gap-2">
              {isFirstStep ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex min-h-[36px] items-center rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-500 select-none transition-[transform,background-color,color] duration-150 ease-out hover:bg-zinc-100 hover:text-zinc-800 active:scale-[0.96]"
                >
                  Skip
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handlePrev}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-zinc-600 select-none transition-[transform,background-color,color] duration-150 ease-out hover:bg-zinc-100 hover:text-zinc-900 active:scale-[0.96]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  Back
                </button>
              )}

              <button
                ref={nextButtonRef}
                type="button"
                onClick={handleNext}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-accent px-3.5 py-1.5 text-xs font-medium text-white select-none transition-[transform,background-color] duration-150 ease-out hover:bg-accent-hover active:scale-[0.96]"
              >
                <span>{isLastStep ? "Got it" : "Next"}</span>
                {!isLastStep && (
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
