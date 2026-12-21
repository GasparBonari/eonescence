/** Original line icons (24×24, stroke = currentColor). */
import type { SVGProps } from 'react';

function Icon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    />
  );
}

export const LogoIcon = () => (
  <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true">
    <path d="M4 26 L16 5 L28 26 Z" fill="#80f6b2" />
    <path d="M10 26 L16 15 L22 26 Z" fill="#1c2124" />
  </svg>
);
export const PointerIcon = () => (
  <Icon>
    <path d="M5 3l13 8-6 1.5L9 19z" />
  </Icon>
);
export const FoodIcon = () => (
  <Icon>
    <path d="M12 21V9M12 9c-3 0-4-3-4-5 2 0 4 1 4 5zm0 0c3 0 4-3 4-5-2 0-4 1-4 5zM12 14c-3 0-4-2.5-4-4.5 2 0 4 1 4 4.5zm0 0c3 0 4-2.5 4-4.5-2 0-4 1-4 4.5z" />
  </Icon>
);
export const SunIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
  </Icon>
);
export const RainIcon = () => (
  <Icon>
    <path d="M7 15a4 4 0 0 1 .5-8A5 5 0 0 1 17 8a3.5 3.5 0 0 1 0 7z" />
    <path d="M9 18l-1 2M13 18l-1 2M17 18l-1 2" />
  </Icon>
);
export const StormIcon = () => (
  <Icon>
    <path d="M7 14a4 4 0 0 1 .5-8A5 5 0 0 1 17 7a3.5 3.5 0 0 1 0 7z" />
    <path d="M12.5 14l-2 3.5h3l-2 3.5" />
  </Icon>
);
export const PauseIcon = () => (
  <Icon>
    <path d="M9 5v14M15 5v14" />
  </Icon>
);
export const PlayIcon = () => (
  <Icon>
    <path d="M7 5l12 7-12 7z" />
  </Icon>
);
export const PeopleIcon = () => (
  <Icon width="16" height="16">
    <circle cx="9" cy="8" r="3" />
    <path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M16 5a3 3 0 0 1 0 6M18 14c2 .7 3 3 3 6" />
  </Icon>
);
export const CloseIcon = () => (
  <Icon width="18" height="18">
    <path d="M6 6l12 12M18 6L6 18" />
  </Icon>
);
export const FollowIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="7" />
    <circle cx="12" cy="12" r="2" />
    <path d="M12 2v3M12 19v3M2 12h3M19 12h3" />
  </Icon>
);
