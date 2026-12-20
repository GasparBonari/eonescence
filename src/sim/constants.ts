/**
 * Tuning values. Starting points from docs/BRIEF.md; record every change and
 * its reason in docs/DECISIONS.md.
 */

/** Bump when a rule change makes old saves or recorded runs incompatible. */
export const ENGINE_VERSION = 13;

// ── Time ────────────────────────────────────────────────────────────────────
/** Fixed step: speed controls change how many ticks run per second, never this. */
export const TICKS_PER_SECOND = 10;
/** At 1× a day lasts six seconds. */
export const TICKS_PER_DAY = 6 * TICKS_PER_SECOND;
/** Villagers reconsider goals about twice per simulated second, staggered by id. */
export const DECISION_INTERVAL_TICKS = 5;

// ── Map ─────────────────────────────────────────────────────────────────────
/** The map is GRID_SIZE × GRID_SIZE cells of one world unit, centred on the origin. */
export const GRID_SIZE = 48;
export const MAP_HALF_SIZE = GRID_SIZE / 2;

// ── Villagers ───────────────────────────────────────────────────────────────
export const VILLAGER_COUNT = 50;
export const WALK_SPEED_PER_SECOND = 1.8;
/** Patches within this distance are seen and remembered. */
export const PERCEPTION_RADIUS = 7;
/** Villagers start out knowing food sites within this distance of home (plus one at random). */
export const HOME_KNOWLEDGE_RADIUS = 12;
/** How many food sites a villager can remember. */
export const MEMORY_SIZE = 8;
export const RECENT_EVENTS = 10;
/** A site seen empty is worth checking again after this long, since it may have regrown. */
export const RECHECK_AFTER_TICKS = TICKS_PER_DAY;
export const EAT_TICKS = 10;
/** Villagers keep eating portions until hunger falls below this or the food runs out. */
export const SATED_HUNGER = 20;
/** A search for food walks to random places between these distances (cells); the far limit scales with curiosity. */
export const SEARCH_MIN_DISTANCE = 5;
export const SEARCH_MAX_DISTANCE = 12;
/** Villagers further than this (in path cells) from home rest where they are. */
export const REST_AT_HOME_MAX_STEPS = 8;

// ── Needs (0–100, changes per simulated day) ────────────────────────────────
export const HUNGER_PER_DAY = 8;
export const ENERGY_WALK_COST_PER_DAY = 10;
export const ENERGY_IDLE_COST_PER_DAY = 2;
export const ENERGY_REST_GAIN_PER_DAY = 40;
export const RESTED_ENERGY = 95;
/** At or above this hunger, starvation costs health. */
export const STARVING_HUNGER = 90;
export const STARVATION_HEALTH_PER_DAY = 25;
/** Below this hunger, health slowly recovers. */
export const RECOVERY_MAX_HUNGER = 50;
export const HEALTH_RECOVERY_PER_DAY = 6;

// ── Utility scores (rule-based choice between seeking food, resting, wandering)
export const FOOD_UTILITY_PER_HUNGER = 1;
export const REST_UTILITY_PER_FATIGUE = 0.8;
export const WANDER_UTILITY = 35;
/** Bonus for the current task, so villagers don't flip between goals. */
export const TASK_PERSISTENCE_BONUS = 10;

// ── Food ────────────────────────────────────────────────────────────────────
export const BERRY_PATCH_COUNT = 14;
export const PATCH_CAPACITY = 8;
export const PATCH_REGROWTH_PER_DAY = 1.3;
export const NOURISHING_HUNGER_RELIEF = 35;
export const HARDY_HUNGER_RELIEF = 25;
export const HARDY_HEALTH_LOSS = 8;
export const HARDY_SICKNESS_CHANCE = 0.7;
/** Regrowth multipliers during drought, by berry role. */
export const DROUGHT_REGROWTH_NOURISHING = 0.2;
export const DROUGHT_REGROWTH_HARDY = 0.8;
export const FOOD_DROP_PORTIONS = 12;
/** Villagers within this distance notice a food drop as soon as it lands. */
export const FOOD_DROP_NOTICE_RADIUS = 10;

// ── Learning (docs/BRIEF.md §3) ─────────────────────────────────────────────
/** Hunger at or above this is the "high" band of the learning state. */
export const HIGH_HUNGER = 60;
export const LEARNING_RATE = 0.2;
/** Chance of a random try among valid actions instead of the highest value (ε). */
export const RANDOM_TRY_CHANCE = 0.1;
export const REWARD_PER_HUNGER_REDUCED = 0.2;
/**
 * Above this hunger health stops recovering, so each point of hunger reduced
 * above it is worth this much more: a meal matters more the closer a villager
 * is to starving (docs/DECISIONS.md).
 */
export const URGENT_HUNGER = RECOVERY_MAX_HUNGER;
export const REWARD_PER_URGENT_HUNGER_REDUCED = 0.8;
export const REWARD_PER_HEALTH_LOST = 1;
export const FAILED_TRIP_PENALTY = 1;
/** A search (the explore action) gives up as a failed trip if it finds no new food in this time. */
export const SEARCH_TICKS = TICKS_PER_DAY;
/** Learning updates kept per villager for the inspector. */
export const RECENT_UPDATES = 6;
/** Social learning: awake villagers within this distance of a neighbour's berry meal (good or bad) update their own value for that berry, at this rate (half of learning from their own meals). */
export const SOCIAL_NOTICE_RADIUS = PERCEPTION_RADIUS;
export const SOCIAL_LEARNING_RATE = 0.1;

// ── Wood and the granary (docs/BRIEF.md §3) ──────────────────────────────────
export const GRANARY_WOOD = 20;
export const GRANARY_CAPACITY = 40;
/** Grain in each field: ripe at the start, it grows back in normal weather and not at all in a drought. */
export const FIELD_CAPACITY = 12;
export const FIELD_GRAIN_PER_DAY = 2;
export const GRAIN_HUNGER_RELIEF = 30;
/** Reaping one basket of grain. */
export const HARVEST_TICKS = 10;
export const HARVEST_BASKET = 4;
/** The granary is a reserve: villagers take from it only at this hunger or above. */
export const GRANARY_OPEN_HUNGER = 60;
/** Score of the work goal when there is work to do; wandering scores WANDER_UTILITY. */
export const WORK_UTILITY = 40;
export const CUT_WOOD_TICKS = TICKS_PER_DAY / 2;

// ── Neural network learner ──────────────────────────────────────────────────
export const HIDDEN_UNITS = 8;
/** Network outputs are values in units of this many reward points. */
export const NETWORK_VALUE_SCALE = 10;
export const NETWORK_LEARNING_RATE = 0.1;
export const NETWORK_SOCIAL_LEARNING_RATE = 0.05;

// ── Created villagers (sandbox) ─────────────────────────────────────────────
/** How many villagers the player can add to one world. */
export const MAX_CREATED_VILLAGERS = 5;
export const VILLAGER_NAME_MAX_LENGTH = 16;
/** Trait range for created villagers. 1 is the village norm. */
export const TRAIT_MIN = 0.5;
export const TRAIT_MAX = 1.5;
/** Generated villagers get every trait between these, uniformly. */
export const GENERATED_TRAIT_MIN = 0.6;
export const GENERATED_TRAIT_MAX = 1.4;

// ── The Long Dry (challenge) ────────────────────────────────────────────────
export const CHALLENGE_DAYS = 30;
/** Brief: 40. Raised to 43 when learning got better at droughts, then to 45 when the granary made droughts easier, to keep the balance (docs/DECISIONS.md). */
export const CHALLENGE_SURVIVORS_NEEDED = 45;
export const CHALLENGE_DROUGHT_FIRST_DAY = 6;
export const CHALLENGE_DROUGHT_LAST_DAY = 24;
export const CHALLENGE_DROPS = 3;
export const CHALLENGE_RAIN_BURSTS = 2;
/** A rain burst restores normal regrowth for this long. */
export const RAIN_BURST_TICKS = 2 * TICKS_PER_DAY;

// ── Weather visuals ─────────────────────────────────────────────────────────
/** Ticks for the visible drought level to go fully from 0 to 1 (regrowth changes at once). */
export const DROUGHT_TRANSITION_TICKS = 3 * TICKS_PER_SECOND;
