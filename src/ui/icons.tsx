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
/** Two pines and a cottage, beside the village's name. */
export const VillageIcon = () => (
  <Icon viewBox="0 0 48 38" width="44" height="35">
    <path d="M8 13l-4.5 7h2.5l-4 7h12l-4-7h2.5zM8 27v9" />
    <path d="M22 3l-6 9h3l-5 8h3.5L14 28h16l-3.5-8H30l-5-8h3zM22 28v8" />
    <path d="M31 29l7.5-7 7.5 7M33 27.5V36h11v-8.5M37 36v-5h3v5M2 36h44" />
  </Icon>
);
/** A folded map. */
export const ValleyIcon = () => (
  <Icon>
    <path d="M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5zM9 4v13.5M15 6.5V20" />
  </Icon>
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

/** Icons beside a line of text. */
const SMALL = { width: 18, height: 18 };

export const CompanyIcon = () => (
  <Icon {...SMALL}>
    <circle cx="8" cy="8" r="3" />
    <circle cx="16" cy="8" r="3" />
    <path d="M2.5 19c0-3.3 2.3-5.5 5.5-5.5 1.6 0 3 .6 4 1.6 1-1 2.4-1.6 4-1.6 3.2 0 5.5 2.2 5.5 5.5" />
  </Icon>
);
export const HungerIcon = () => (
  <Icon {...SMALL}>
    <path d="M7 3v6a2.5 2.5 0 0 0 5 0V3M9.5 3v18M17 3c-1.7 1.5-2.5 4-2.5 7 0 1.6 1 2.5 2.5 2.5zM17 12v9" />
  </Icon>
);
export const EnergyIcon = () => (
  <Icon {...SMALL}>
    <path d="M13 3L5 14h6l-1 7 8-11h-6z" />
  </Icon>
);
export const HealthIcon = () => (
  <Icon {...SMALL}>
    <path d="M12 20S4 15 4 9.3A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 8 2.3C20 15 12 20 12 20z" />
  </Icon>
);
export const FireIcon = () => (
  <Icon {...SMALL}>
    <path d="M12 3c.5 3.5 5.5 5.5 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2 1-3.5 2-4.5.3 1.5 1 2.3 2 2.5C10 8.5 10.5 5.5 12 3z" />
  </Icon>
);
export const IllIcon = () => (
  <Icon {...SMALL}>
    <path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z" />
  </Icon>
);
export const HouseIcon = () => (
  <Icon {...SMALL}>
    <path d="M3 11.5L12 4l9 7.5M6 9.5V20h12V9.5M10 20v-5h4v5" />
  </Icon>
);
export const GranaryIcon = () => (
  <Icon {...SMALL}>
    <path d="M3 9l9-5 9 5M5 8.5V17h14V8.5M5 12.7h14M7 17v3M17 17v3" />
  </Icon>
);
export const BridgeIcon = () => (
  <Icon {...SMALL}>
    <path d="M2 13c6-5 14-5 20 0M2 18c6-5 14-5 20 0M7 10.2v4.9M12 9.2v5M17 10.2v4.9" />
  </Icon>
);
export const LandIcon = () => (
  <Icon {...SMALL}>
    <path d="M5 8c2-4 7-5 10-3 4 2 6 6 4 10s-6 5-10 4-6-7-4-11z" strokeDasharray="3.2 2.6" />
    <path d="M9.5 14v-3L12 9l2.5 2v3z" />
  </Icon>
);
export const SnowIcon = () => (
  <Icon {...SMALL}>
    <path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5" />
  </Icon>
);
export const ChevronIcon = () => (
  <Icon {...SMALL}>
    <path d="M6 9l6 6 6-6" />
  </Icon>
);
export const OverviewIcon = () => (
  <Icon>
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 21c0-4 3.3-6.5 7.5-6.5s7.5 2.5 7.5 6.5" />
  </Icon>
);
/** Two above and one below, joined by lines. */
export const FamilyIcon = () => (
  <Icon>
    <circle cx="6" cy="5.5" r="2.7" />
    <circle cx="18" cy="5.5" r="2.7" />
    <circle cx="12" cy="18.5" r="2.7" />
    <path d="M6 8.2V12h12V8.2M12 12v3.8" />
  </Icon>
);
export const DiaryIcon = () => (
  <Icon>
    <path d="M12 6.5C10 5 7 4.5 3.5 4.5v14c3.5 0 6.5.5 8.5 2 2-1.5 5-2 8.5-2v-14C17 4.5 14 5 12 6.5zM12 6.5v14" />
  </Icon>
);
export const WorkIcon = () => (
  <Icon>
    <path d="M13 10.5L5 19.5 3.5 18l9-8M9.5 6.5C12 3.5 16 3 18.5 4.5l-2 2.5 3.5 3.5-2.5 2.5-5-5z" />
  </Icon>
);
export const WhyIcon = () => (
  <Icon>
    <circle cx="12" cy="12" r="9" />
    <path d="M9.5 9.5a2.5 2.5 0 1 1 3.7 2.2c-.8.5-1.2 1-1.2 1.9M12 16.8v.1" />
  </Icon>
);
export const LearnedIcon = () => (
  <Icon>
    <path d="M9.5 18h5M10.5 21h3M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" />
  </Icon>
);
/** Three berries, filled so that the colour of the kind shows. The gaps between them are the card behind. */
export const BerriesIcon = () => (
  <Icon {...SMALL} fill="currentColor" stroke="none">
    <circle cx="12" cy="7.5" r="4.6" />
    <circle cx="6.7" cy="16.3" r="4.6" />
    <circle cx="17.3" cy="16.3" r="4.6" />
  </Icon>
);
export const FishIcon = () => (
  <Icon {...SMALL}>
    <path d="M3 12c3-5 10-6 14 0-4 6-11 5-14 0zM17 12l4-4v8zM7.5 11h.01" />
  </Icon>
);
export const CrateIcon = () => (
  <Icon {...SMALL}>
    <path d="M4 7h16v13H4zM4 11.5h16M4 15.7h16M8 7v13M16 7v13" />
  </Icon>
);
export const GraveIcon = () => (
  <Icon {...SMALL}>
    <path d="M6 20v-9a6 6 0 0 1 12 0v9M3.5 20h17M12 9v6M9.7 11.2h4.6" />
  </Icon>
);
export const SproutIcon = () => (
  <Icon {...SMALL}>
    <path d="M12 21v-9M12 13C12 9 9 7 4.5 7c0 4 3 6 7.5 6zM12 11c0-4 2.5-6.5 7.5-6.5C19.5 9 17 11 12 11z" />
  </Icon>
);
export const FlowerIcon = () => (
  <Icon {...SMALL}>
    <circle cx="12" cy="9" r="2" />
    <path d="M12 7c-2-4 2-4 0 0zM14 9c4-2 4 2 0 0zM12 11c2 4-2 4 0 0zM10 9c-4 2-4-2 0 0z" />
    <path d="M12 14v7M12 19c2.5 0 4-1.2 4.5-3" />
  </Icon>
);
export const LeafIcon = () => (
  <Icon {...SMALL}>
    <path d="M5 19c-2-8 4-14 15-14 0 11-6 17-14 14M4 21c2-5 5-8.5 10-10.5" />
  </Icon>
);
export const TentIcon = () => (
  <Icon {...SMALL}>
    <path d="M12 5L3 20h18zM12 5l1.5-2M12 5l-1.5-2M12 12l-3.5 8M12 12l3.5 8" />
  </Icon>
);
export const HerbIcon = () => (
  <Icon {...SMALL}>
    <path d="M12 21V4M12 9c-3 0-5-1.5-5-4.5 3 0 5 1.5 5 4.5zM12 9c3 0 5-1.5 5-4.5-3 0-5 1.5-5 4.5zM12 16c-3.5 0-6-1.5-6-5 3.5 0 6 1.5 6 5zM12 16c3.5 0 6-1.5 6-5-3.5 0-6 1.5-6 5z" />
  </Icon>
);
export const CalendarIcon = () => (
  <Icon {...SMALL}>
    <path d="M4 6h16v14H4zM4 10.5h16M8.5 3.5V8M15.5 3.5V8" />
  </Icon>
);
export const NewPersonIcon = () => (
  <Icon {...SMALL}>
    <circle cx="10" cy="8" r="3.5" />
    <path d="M3.5 20c0-3.7 2.8-6 6.5-6s6.5 2.3 6.5 6M19 7v6M16 10h6" />
  </Icon>
);
export const GlobeIcon = () => (
  <Icon {...SMALL}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17M12 3.5c5 5 5 12 0 17M12 3.5c-5 5-5 12 0 17" />
  </Icon>
);
export const SavedIcon = () => (
  <Icon {...SMALL}>
    <path d="M4 8h16v11H4zM6 4.5h12M9.5 12.5h5" />
  </Icon>
);
export const ChronicleIcon = () => (
  <Icon {...SMALL}>
    <path d="M12 6.5C10 5 7 4.5 4 5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5zM12 6.5v13" />
  </Icon>
);
export const CompareIcon = () => (
  <Icon {...SMALL}>
    <path d="M4 5h6.5v14H4zM13.5 5H20v14h-6.5z" />
  </Icon>
);
export const RestartIcon = () => (
  <Icon {...SMALL}>
    <path d="M5 12a7.5 7.5 0 1 0 2.5-5.5L5 9M5 4v5h5" />
  </Icon>
);
export const BackIcon = () => (
  <Icon {...SMALL}>
    <path d="M10 6l-6 6 6 6M4 12h16" />
  </Icon>
);
