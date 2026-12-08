interface MealMakerIconProps {
  className?: string;
  animated?: boolean;
  strokeWidth?: number;
}

export function MealMakerIcon({
  className = "h-5 w-5",
  animated = false,
  strokeWidth = 3.1,
}: MealMakerIconProps) {
  return (
    <svg
      viewBox="8 7 32 34"
      fill="none"
      aria-hidden="true"
      className={`overflow-visible ${className}`}
    >
      <path
        d="M15.2 19.5C15.2 16.8 17.6 16.2 17.6 13.5C17.6 11.8 16.7 10.8 15.7 10"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        className={animated ? "simmer-steam simmer-steam-1" : undefined}
      />
      <path
        d="M23.2 19.5C23.2 16 25.7 15.2 25.7 11.6C25.7 9.8 24.7 8.6 23.5 7.8"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        className={animated ? "simmer-steam simmer-steam-2" : undefined}
      />
      <path
        d="M31.2 19.5C31.2 16.8 33.6 16.2 33.6 13.5C33.6 11.8 32.7 10.8 31.7 10"
        stroke="currentColor"
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        className={animated ? "simmer-steam simmer-steam-3" : undefined}
      />
      <path
        d="M9 25.5C9 24.4 9.9 23.5 11 23.5H37C38.1 23.5 39 24.4 39 25.5C39 33.6 32.3 39.8 24 39.8C15.7 39.8 9 33.6 9 25.5Z"
        fill="currentColor"
      />
    </svg>
  );
}
