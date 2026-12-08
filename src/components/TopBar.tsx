import { HelpCircle, SlidersHorizontal } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { MealMakerIcon } from "./MealMakerIcon.tsx";

export type AppView = "setup" | "saved" | "cook";

interface TopBarProps {
  activeView: AppView;
  hasSavedProfile: boolean;
  isEditingProfile: boolean;
  savedCount: number;
  onNavigate: (view: AppView) => void;
  onOpenProfile: () => void;
  onStartTour: () => void;
}

export function TopBar({
  activeView,
  hasSavedProfile,
  isEditingProfile,
  savedCount,
  onNavigate,
  onOpenProfile,
  onStartTour,
}: TopBarProps) {
  const prefersReducedMotion = useReducedMotion();

  const navItems: Array<{ id: AppView; label: string; tabular?: boolean }> = [
    { id: "setup", label: "Home" },
    {
      id: "saved",
      label: savedCount > 0 ? `Saved (${savedCount})` : "Saved",
      tabular: true,
    },
  ];

  return (
    <header className="border-b-hairline sticky top-0 z-(--z-header) bg-white/95 backdrop-blur-sm">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-zinc-900 focus:px-3 focus:py-2 focus:text-xs focus:font-medium focus:text-white"
      >
        Skip to content
      </a>

      <div className="mx-auto flex h-14 max-h-[14dvh] min-h-[48px] max-w-5xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6">
        <button
          type="button"
          onClick={() => onNavigate("setup")}
          className="relative inline-flex min-h-[44px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg px-1 font-display text-base font-bold tracking-tight text-zinc-900 select-none transition-[color] duration-150 ease-out hover:text-accent"
        >
          <MealMakerIcon
            className="h-[19px] w-[18px] shrink-0 translate-y-[1px] text-accent"
            strokeWidth={3.2}
          />
          <span>Meal Maker</span>
        </button>

        {hasSavedProfile && (
          <nav
            aria-label="Primary"
            className="flex h-full items-stretch gap-5 text-sm font-medium select-none sm:gap-7"
          >
            {navItems.map((item) => {
              const isActive = activeView === item.id && !isEditingProfile;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-current={isActive ? "page" : undefined}
                  className={`relative inline-flex min-h-[44px] shrink-0 items-center whitespace-nowrap transition-[color] duration-150 ease-out ${
                    item.tabular ? "tabular-nums" : ""
                  } ${
                    isActive
                      ? "text-zinc-900"
                      : "text-zinc-600 hover:text-zinc-900"
                  }`}
                >
                  {item.label}
                  {isActive && (
                    <motion.span
                      layoutId="topbar-active-indicator"
                      transition={
                        prefersReducedMotion
                          ? { duration: 0 }
                          : { type: "spring", duration: 0.28, bounce: 0 }
                      }
                      className="pointer-events-none absolute right-0 bottom-0 left-0 h-[2px] rounded-full bg-accent"
                    />
                  )}
                </button>
              );
            })}
          </nav>
        )}

        <div className="flex shrink-0 items-center gap-2">
          {hasSavedProfile && (
            <>
              <button
                type="button"
                onClick={onStartTour}
                aria-label="Take a quick tour"
                title="Quick tour"
                className="relative inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-zinc-500 select-none transition-[transform,background-color,color] duration-150 ease-out before:absolute before:-inset-1 hover:bg-zinc-100 hover:text-zinc-900 active:scale-[0.96]"
              >
                <HelpCircle className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-tour="diet-kitchen"
                onClick={onOpenProfile}
                aria-pressed={isEditingProfile}
                className={`relative inline-flex min-h-[36px] shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-medium select-none transition-[transform,box-shadow,background-color,color] duration-150 ease-out before:absolute before:-inset-x-1 before:-inset-y-1.5 active:scale-[0.96] ${
                  isEditingProfile
                    ? "bg-accent-soft text-accent shadow-selected"
                    : "bg-white text-zinc-800 shadow-control hover:bg-zinc-50 hover:text-zinc-900 hover:shadow-control-hover"
                }`}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Diet &amp; kitchen</span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
