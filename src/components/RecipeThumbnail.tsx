import { memo, useLayoutEffect, useRef, useState } from "react";
import type { Recipe } from "../types.ts";

interface RecipeThumbnailProps {
  recipe: Recipe;
  className?: string;
  priority?: boolean;
}

function NeutralDishGraphic({ recipe }: { recipe: Recipe }) {
  const isWrapOrQuesadilla =
    recipe.id.includes("wrap") || recipe.id.includes("quesadilla");
  const isOvenDish = recipe.equipment.includes("oven");

  return (
    <div
      role="img"
      aria-label={`${recipe.name} — ${recipe.equipment_label}, ${recipe.serving_temperature_label}`}
      className="pointer-events-none flex h-full w-full flex-col items-center justify-center bg-zinc-50 px-4 text-zinc-400 select-none -outline-offset-1 outline-1 outline-black/6"
    >
      {isWrapOrQuesadilla ? (
        <svg
          width="44"
          height="44"
          viewBox="0 0 44 44"
          fill="none"
          aria-hidden="true"
          className="text-zinc-400"
        >
          <path
            d="M8 29C8 19.6 15.6 12 25 12H35V22C35 28.6 29.6 34 23 34H13C10.2 34 8 31.8 8 29Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M15 27L28 14"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="25" cy="24" r="1.5" fill="currentColor" />
          <circle cx="29" cy="20" r="1.5" fill="currentColor" />
        </svg>
      ) : isOvenDish ? (
        <svg
          width="44"
          height="44"
          viewBox="0 0 44 44"
          fill="none"
          aria-hidden="true"
          className="text-zinc-400"
        >
          <rect
            x="7"
            y="14"
            width="30"
            height="18"
            rx="3"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M14 23C16.5 20 21.5 20 24 23C21.5 26 16.5 26 14 23Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <circle cx="29" cy="20" r="2" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="30" cy="26" r="1.75" stroke="currentColor" strokeWidth="1.5" />
        </svg>
      ) : (
        <svg
          width="44"
          height="44"
          viewBox="0 0 44 44"
          fill="none"
          aria-hidden="true"
          className="text-zinc-400"
        >
          <path
            d="M9 21H35C35 28.18 29.18 34 22 34C14.82 34 9 28.18 9 21Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M16 34H28"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M17 16C17 14 18.5 13 18.5 11"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M22 16C22 14 23.5 13 23.5 11"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path
            d="M27 16C27 14 28.5 13 28.5 11"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      )}
      <span className="mt-2.5 text-xs text-zinc-500">
        {recipe.equipment_label} · {recipe.serving_temperature_label}
      </span>
    </div>
  );
}

export const RecipeThumbnail = memo(function RecipeThumbnail({
  recipe,
  className = "",
  priority = false,
}: RecipeThumbnailProps) {
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imageError, setImageError] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);

  // If the image is already decoded in cache, reveal immediately with zero fade flash
  useLayoutEffect(() => {
    setImageError(false);
    const img = imgRef.current;
    if (img && img.complete && img.naturalWidth > 0) {
      setIsLoaded(true);
    } else {
      setIsLoaded(false);
    }
  }, [recipe.image]);

  return (
    <div
      className={`relative aspect-[4/3] w-full overflow-hidden bg-zinc-100/80 ${className}`}
    >
      {recipe.image && !imageError ? (
        <>
          {!isLoaded && (
            <div
              aria-hidden="true"
              className="skeleton-shimmer pointer-events-none absolute inset-0"
            />
          )}
          <img
            ref={imgRef}
            src={recipe.image}
            alt={recipe.name}
            width={800}
            height={600}
            referrerPolicy="no-referrer"
            loading={priority ? "eager" : "lazy"}
            fetchPriority={priority ? "high" : "auto"}
            decoding="async"
            onLoad={() => setIsLoaded(true)}
            onError={() => setImageError(true)}
            className={`h-full w-full object-cover -outline-offset-1 outline-1 outline-black/10 transition-opacity duration-200 ease-out ${
              isLoaded ? "opacity-100" : "opacity-0"
            }`}
          />
        </>
      ) : (
        <NeutralDishGraphic recipe={recipe} />
      )}
    </div>
  );
});
