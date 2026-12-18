/** Bump when a rule change makes old saves or recorded runs incompatible. */
export const ENGINE_VERSION = 1;

/** Fixed step: speed controls change how many ticks run per second, never this. */
export const TICKS_PER_SECOND = 10;
/** At 1× a day lasts six seconds. */
export const TICKS_PER_DAY = 6 * TICKS_PER_SECOND;

export const VILLAGER_COUNT = 50;
/** The square map spans -MAP_HALF_SIZE..MAP_HALF_SIZE on x and z, in world units. */
export const MAP_HALF_SIZE = 24;

/** Placeholder wandering, to be replaced by foraging in milestone 1. */
export const WALK_SPEED_PER_SECOND = 1.4;
export const WANDER_RADIUS = 12;
export const REST_TICKS_MIN = 10;
export const REST_TICKS_MAX = 40;
