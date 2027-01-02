/**
 * Tuning values. Starting points from docs/BRIEF.md; record every change and
 * its reason in docs/DECISIONS.md.
 */
import type { ChallengeKind, Season } from './types';

/** Bump when a rule change makes old saves or recorded runs incompatible. */
export const ENGINE_VERSION = 63;

// ── Time ────────────────────────────────────────────────────────────────────
/** Fixed step: speed controls change how many ticks run per second, never this. */
export const TICKS_PER_SECOND = 10;
/** At 1× a day lasts six seconds. */
export const TICKS_PER_DAY = 6 * TICKS_PER_SECOND;
/** Villagers reconsider goals about twice per simulated second, staggered by id. */
export const DECISION_INTERVAL_TICKS = 5;

// ── Seasons ─────────────────────────────────────────────────────────────────
/** Days in a season. A year is four: spring, summer, autumn, winter. */
export const SEASON_DAYS = 30;
export const YEAR_DAYS = 4 * SEASON_DAYS;
export interface SeasonRules {
  berries: number;
  grain: number;
  gapDays: [number, number];
  stormChance: number;
  coldDays: [number, number];
  coldLoss: number;
  clearWarmth: number;
}
/**
 * What each season does. Berries and grain: growth as a share of the rates
 * below (a drought multiplies on top). Sky: clear days between one cold spell
 * or storm and the next (uniform), the chance that the next is a storm, how many
 * days a cold spell lasts (one of more than a day ends with the season), and the
 * warmth it takes a day (a winter's is slower but longer, and finds bodies
 * already chilled), and how warm a body can stay outside under a clear or
 * cloudy sky. Summer is the reference:
 * The Long Dry is played in it.
 */
export const SEASON_RULES: Record<Season, SeasonRules> = {
  spring: {
    berries: 1.2,
    grain: 0.5,
    gapDays: [3, 6],
    stormChance: 0.4,
    coldDays: [1, 1],
    coldLoss: 80,
    clearWarmth: 100,
  },
  summer: { berries: 1, grain: 1, gapDays: [3, 6], stormChance: 0.4, coldDays: [1, 1], coldLoss: 80, clearWarmth: 100 },
  autumn: {
    berries: 0.6,
    grain: 1.5,
    gapDays: [2, 5],
    stormChance: 0.5,
    coldDays: [1, 1],
    coldLoss: 80,
    clearWarmth: 100,
  },
  winter: {
    berries: 0.5,
    grain: 0,
    gapDays: [3, 5],
    stormChance: 0.2,
    coldDays: [2, 3],
    coldLoss: 15,
    clearWarmth: 50,
  },
};

// ── Ages ────────────────────────────────────────────────────────────────────
/** In years of YEAR_DAYS days. A villager is a child until the first of these, and old from the second. */
export const ADULT_YEARS = 2;
export const OLD_YEARS = 8;
/** It dies of old age between these, mostly near the middle. */
export const LIFE_YEARS_MIN = 9;
export const LIFE_YEARS_MAX = 11;
/** The share of its full strength a newborn has. It grows evenly to all of it at ADULT_YEARS. */
export const NEWBORN_STRENGTH = 0.2;
/** The share of its full strength someone old loses each year. */
export const OLD_WEAKENING = 1 / 6;
/** How old people are when they come: the settlers, the elders among them, and whoever the player adds. */
export const SETTLER_YEARS = [1, 8] as const;
export const ELDER_YEARS = [8, 8.5] as const;
export const NEWCOMER_YEARS = [2, 5] as const;

// ── Bodies ──────────────────────────────────────────────────────────────────
/**
 * What the body traits change (body.ts): each as a share of the usual, for every point the trait is above 1. So with a
 * cold resistance of 1.4 someone loses 12% less warmth and gets 20% hungrier. Each has a benefit and a cost, sized so
 * that neither end is better everywhere (docs/DECISIONS.md, 2027-01-02).
 */
export const COLD_RESISTANCE_WARMTH = 0.3;
export const COLD_RESISTANCE_HUNGER = 0.5;
export const ILLNESS_RESISTANCE_HARM = 0.75;
export const ILLNESS_RESISTANCE_MENDING = 0.5;
export const METABOLISM_REST = 0.5;
export const METABOLISM_MENDING = 1;
export const METABOLISM_HUNGER = 0.5;
export const LONGEVITY_YEARS = 0.5;
export const LONGEVITY_BIRTHS = 1.5;

// ── Families ────────────────────────────────────────────────────────────────
/** For so many days someone is a baby: held by somebody or asleep at home, and fed by whoever will. */
export const BABY_DAYS = YEAR_DAYS / 2;
/** Feeding a baby or a child takes this long, and takes away at most so many points of its hunger. */
export const FEED_TICKS = 10;
export const BABY_MEAL = 30;
/** A baby is this much of a grown-up's size, so whoever feeds it gets only this many points hungrier for each it gets fuller. From half a year on a child grows evenly to all of it. */
export const BABY_SIZE = 0.5;
/** From URGENT_HUNGER on, a baby cries each time it is this many points hungrier: about once a day. */
export const CRY_EVERY_HUNGER = 10;
/** Chance a day that a couple gets a child, on days when both eat well and there is a bed free at home, and their youngest is no baby any more. */
export const BIRTH_CHANCE_PER_DAY = 0.05;
/** Chance that a gene comes out new as it is passed on: any settler's, instead of the parent's (genes.ts). */
export const MUTATION_CHANCE = 0.01;
/** Hair colours (indices into the renderer's palette) from the darkest to the lightest. Of two genes the darker one shows. */
export const HAIR_DARKEST_FIRST: readonly number[] = [4, 1, 3, 0, 2];

// ── Evolution (evolution.ts: what the page says of it, no rule reads these) ──
/** A generation is shown once so many of it have been born. */
export const GENERATION_SHOWN = 10;
/**
 * How many standard deviations an average may be from the expected one and still be called chance. So wide that in 24 of
 * 25 valleys none of the ten traits is ever called more than chance over 30 generations, if nothing but chance is at work.
 */
export const NO_MORE_THAN_CHANCE = 3.6;

// ── Elders ──────────────────────────────────────────────────────────────────
/** The settlers who came old, who have known years like the ones here and remember how much food grows in each season. */
export const ELDER_COUNT = 5;
/** How far a villager moves from what it sees growing now toward what an elder tells it of the coming season. */
export const ELDER_TRUST = 0.5;
/** Elders warn of a season that grows less than this share of the present one's food. */
export const LEAN_SEASON = 0.9;

// ── Map ─────────────────────────────────────────────────────────────────────
/** Land comes in parts of PART_SIZE × PART_SIZE cells, each with all a village needs. A map is a square of them (terrain.ts). */
export const PART_SIZE = 48;
/** The sandbox's land is this many parts across. Challenges are played on one part. */
export const WIDE_ACROSS = 2;
/** For a villager's food network anything this many cells away or more is as far as can be: such a walk it reckons apart (`walkTolls`). */
export const FAR_AWAY = 48;

// ── Villagers ───────────────────────────────────────────────────────────────
export const VILLAGER_COUNT = 50;
/** On open ground. On a path or a bridge people get on PATH_PACE times as fast, and on a road ROAD_PACE times. */
export const WALK_SPEED_PER_SECOND = 1.6;
export const PATH_PACE = 1.25;
export const ROAD_PACE = 1.5;
/**
 * How worn a cell of ground is, in days it takes to grow back: what a step adds, the most there can be, when a path
 * comes of it, and below what it is grass again. Above PATH_HOLDS it gives back ROAD_MENDS a day instead of one. From
 * ROAD_AT on it is a road, until it is down to ROAD_GONE_AT.
 */
export const STEP_WEARS = 3;
export const WEAR_MOST = 130;
export const PATH_AT = 40;
export const PATH_GONE_AT = 20;
export const PATH_HOLDS = 80;
export const ROAD_MENDS = 3;
export const ROAD_AT = 100;
export const ROAD_GONE_AT = 85;
/** Logs that make a bridge, the days people remember which ways they went round by one, and how many cells longer a way must be for them to notice. */
export const BRIDGE_WOOD = 20;
export const ROUNDS_DAYS = 30;
/** Word of them gets round a village every so many days. */
export const ROUNDS_TOLD_DAYS = 5;
export const ROUND_NOTICED = 5;
/** The land a village lives from: so many cells around where its people gathered something in the last so many days. Only measured (gathering.ts). */
export const GATHERED_REACH = 3;
export const GATHERED_DAYS = 30;
/** Patches within this distance are seen and remembered. */
export const PERCEPTION_RADIUS = 7;
/** Villagers start out knowing food sites within this distance of home (plus one at random). */
export const HOME_KNOWLEDGE_RADIUS = 12;
/** Berry sites each settler scouted on the way to the camp, at random: the camp shares its nearest sites, so this spreads where they look. */
export const SCOUTED_SITES = 3;
/** How many food sites a villager can remember. */
export const MEMORY_SIZE = 8;
export const RECENT_EVENTS = 10;
/** Of those, the ones that stay in the record of the buried: as many as the panel shows. */
export const KEPT_EVENTS = 5;
// The chronicle (chronicle.ts). What is written, never what a villager does.
/** So many of the living ill at once, and at least OUTBREAK_PEOPLE, is an outbreak: over once it is down to OUTBREAK_OVER_SHARE. */
export const OUTBREAK_SHARE = 0.5;
export const OUTBREAK_OVER_SHARE = 0.25;
export const OUTBREAK_PEOPLE = 5;
/** A pool with this share of its fish or less is nearly fished out, and has recovered once it has as many as the other again. */
export const FEW_FISH = 0.25;
export const MANY_FISH = 0.75;
// The diary (diary.ts). What is written, never what a villager does.
/** Health below this is a close call, over once it is back at SAFE_HEALTH. */
export const CLOSE_CALL_HEALTH = 25;
export const SAFE_HEALTH = 50;
/** After the first of its kind, a storm or cold spell is written down if it cost this much more health than the worst before. */
export const DIARY_WEATHER_HARM = 10;
/** Points a berry must be ahead of the other for a villager to have come to prefer it. */
export const DIARY_PREFERENCE_LEAD = 2;
/** A day shaped what somebody expects if without it that would be this many points different, and this share. */
export const SHAPING_POINTS = 3;
export const SHAPING_SHARE = 1 / 3;
/** It stands out if that is this many times as much as without any other day. */
export const SHAPING_LEAD = 2;
/** Once over, a day that makes less of a difference than this is let go: too little to stand out, or to keep another from it. */
export const DAY_FORGOTTEN_POINTS = 1;
/** The days a fact keeps: those that moved it most, and the latest. */
export const DAYS_KEPT = 3;
/** Someone's company is written down as good, the first time, once a day of it has done this much for a villager. */
export const DIARY_GOOD_COMPANY = 15;
/** Being told what a berry is worth is written down once it is this many points from nothing. */
export const DIARY_TOLD_POINTS = 0.5;
/** How far one trip of its own moves the chance of food a villager expects of a bush like that one, toward how the trip ended (bushes.ts). */
export const BUSH_LEARNING_RATE = 0.3;
/** Headless comparisons only (WorldOptions.judging false): a bush seen empty is checked again after this long. */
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

// ── Utility scores (the 'rules' baseline only: the app's villagers learn what to do)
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
/** Chance that a portion of the hardy berry makes a villager ill, by ILLNESS_PER_PORTION points. */
export const HARDY_SICKNESS_CHANCE = 0.7;
/** Regrowth multipliers during drought, by berry role. */
export const DROUGHT_REGROWTH_NOURISHING = 0.2;
export const DROUGHT_REGROWTH_HARDY = 0.8;
export const FOOD_DROP_PORTIONS = 12;
/** Fish in a pool at most (fish.ts). */
export const FISH_CAPACITY = 60;
/** With few fish in it, a pool gains this share of them a day; less, the fuller it is. */
export const FISH_GROWTH_PER_DAY = 0.1;
/** With this share of its fish a pool gives one to whoever tries, in the warm seasons; with fewer it fails more often, in proportion. */
export const FISH_ENOUGH = 0.5;
/** How long it takes to catch a fish, or to give up. */
export const FISH_TICKS = 20;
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
export const GRANARY_CAPACITY = 120;
/** Grain in each field: ripe at the start, it grows back in normal weather and not at all in a drought. */
export const FIELD_CAPACITY = 12;
export const FIELD_GRAIN_PER_DAY = 2;
/** Reaping this many portions without a pause would take everything out of a field's soil, and this is how long all of it takes to come back. */
export const SOIL_PORTIONS = 200;
export const SOIL_REST_YEARS = 5;
/** With this much in its soil a field bears all it can; with less, in proportion. */
export const SOIL_ENOUGH = 0.5;
/** A field that bears less than this, of what it could, is worn out. */
export const WORN_FIELD = 0.5;
export const GRAIN_HUNGER_RELIEF = 30;
/** Reaping one basket of grain. */
export const HARVEST_TICKS = 10;
/** Grain carried per trip at strength 1; the load scales with strength (loadOf). */
export const HARVEST_BASKET = 4;
/** Logs carried per trip at strength 1, at least one; the load scales like a basket. */
export const WOOD_LOAD = 1.4;
/** Hidden talents, one for each job: how much of the usual result a villager gets, drawn uniformly between these. */
export const TALENT_MIN = 0.2;
export const TALENT_MAX = 1.8;
/** A full skill multiplies strength by 1 + this for that work. */
export const SKILL_BONUS = 0.5;
/** Each load delivered closes this much of the way left to a full skill, times intelligence. */
export const SKILL_RATE = 0.5;
/** Rules baseline: score of work when there is work to do; wandering scores WANDER_UTILITY. */
export const WORK_UTILITY = 40;
/** Rules baseline: score of going inside in a cold spell, under storm clouds or in a storm. */
export const SHELTER_UTILITY = 70;
export const CUT_WOOD_TICKS = TICKS_PER_DAY / 2;
/** A felled tree is back after this many years, each at its own pace. */
export const REGROWTH_YEARS = { least: 3, most: 6 };

// ── Planting (planting.ts) ──────────────────────────────────────────────────
/** Trips it takes to dig the ground for each, and how long one takes. */
export const DIG_TRIPS = { field: 16, bush: 8 };
export const DIG_TICKS = TICKS_PER_DAY / 2;
/** What was planted bears every year: it counts for one round of the seasons. */
export const PLANTING_HORIZON_SEASONS = 4;
/** Ground nobody has worked for this long grows over, by a trip's work a day. */
export const GROUND_HOLDS_DAYS = 5;
/** Days of a summer until a planted bush is as big as a wild one. */
export const BUSH_GROWS_DAYS = SEASON_DAYS;
/** Cells between bushes, from the plaza, and as far from it as anybody plants one. */
export const BUSH_APART = 4.5;
export const BUSH_FROM_PLAZA = 7;
export const BUSH_REACH = 22;

// ── Camp and cottages (docs/BRIEF.md §3, learning to survive) ──────────────
export const TENT_COUNT = 13;
export const TENT_CAPACITY = 4;
export const PLOT_COUNT = 10;
/** Once those all have a cottage, one more plot at a time is marked out, up to so many in a village. */
export const PLOTS_MOST = 24;
export const COTTAGE_CAPACITY = 5;
/** A home takes in this many more people than it has beds. They take turns in them. */
export const FLOOR_ROOM = 2;
export const COTTAGE_WOOD = 8;
/** Mending a torn tent, once home. */
export const MEND_TICKS = TICKS_PER_DAY / 2;

// ── Weather: cold spells and storms ─────────────────────────────────────────
/** The first cold spell or storm comes no earlier than this. */
export const FIRST_SKY_EVENT_DAY = 2;
/** Clouds gather this long before a storm: the warning villagers and the player can see. */
export const CLOUDS_TICKS = TICKS_PER_DAY;
export const STORM_TICKS = TICKS_PER_DAY;

// ── Warmth (0–100) ──────────────────────────────────────────────────────────
export const WARMTH_LOSS_STORM_PER_DAY = 120;
/** Warmth comes back whenever a villager isn't losing it; outside in winter, only up to SEASON_RULES.clearWarmth. */
export const WARMTH_GAIN_PER_DAY = 60;
/** Outside on a clear or cloudy winter day, a body warmer than SEASON_RULES.clearWarmth cools towards it by this much a day. */
export const WINTER_CHILL_PER_DAY = 15;
/** A cottage warms its residents this much faster than a tent. */
export const COTTAGE_WARMTH_FACTOR = 3;
/** A whole tent keeps out this much of a storm (all of a cold spell); a torn one less, in proportion. A cottage keeps out everything. */
export const TENT_STORM_PROTECTION = 0.35;
/** Below this warmth, health falls: up to COLD_HEALTH_PER_DAY at warmth 0. */
export const COLD_HARM_WARMTH = 30;
export const COLD_HEALTH_PER_DAY = 40;
/** How much of a tent a day of storm tears. */
export const TENT_STORM_DAMAGE_PER_DAY = 0.3;

// ── Campfire and firewood ───────────────────────────────────────────────────
/** Pieces of firewood (fallen branches) an armful holds at strength 1, and how long gathering one takes beside the trees at strength 1: both by its talent for wood. */
export const FIREWOOD_LOAD = 4;
export const FIREWOOD_TICKS = TICKS_PER_DAY / 4;
/** The pile holds this many pieces. */
export const FIRE_WOOD_CAPACITY = 40;
/** Pieces the fire burns in a day. */
export const FIRE_WOOD_PER_DAY = 4;
/** The burning fire keeps everyone within this distance (cells) warm, in the open or in a tent: most of the camp. */
export const FIRE_RADIUS = 8;
export const FIRE_WARMTH_PER_DAY = 240;
/** Lit or fed once, it burns this long; with less than FIRE_LOW_TICKS to go, someone may put more wood on. */
export const FIRE_LASTS_TICKS = TICKS_PER_DAY;
export const FIRE_LOW_TICKS = TICKS_PER_DAY / 4;
/** How long lighting or feeding it takes, beside it. */
export const LIGHT_FIRE_TICKS = 3;
/** Around the fire, where people sit: walkable cells within this distance. */
export const FIRE_SEAT_RADIUS = 2.5;
/** Rules baseline: brings firewood while the pile is lower than this. */
export const RULE_FIREWOOD = 8;

// ── Company (0–100) ─────────────────────────────────────────────────────────
/** How far a day alone, awake, lets it fall. */
export const ALONE_PER_DAY = 25;
/** The same for a child that has just learned to walk. The bigger it grows, the closer it comes to a grown-up's. */
export const CHILD_ALONE_PER_DAY = 60;
/** What a day of someone's company does: from two people of opposite natures to two alike, and how much their mood of the day adds or takes. */
export const COMPANY_WORST_PER_DAY = -20;
export const COMPANY_BEST_PER_DAY = 40;
export const COMPANY_MOOD_PER_DAY = 15;
/**
 * That is on the day they meet. The longer two people have been together, the more their company does, good or bad: up to
 * so many times as much, and half of the way there after so many days together.
 */
export const KNOWING_MOST = 4;
export const KNOWING_HALF_DAYS = 5;
/** For a child other children are the best company there is, and a grown-up is good company however little they suit each other: at least this. */
export const GROWN_UP_FOR_CHILD_PER_DAY = COMPANY_BEST_PER_DAY / 2;
/** A child takes the word only of people who have been worth this much to it: a day of the best company, or two meals. */
export const CHILD_TRUST = COMPANY_BEST_PER_DAY;
/** Someone awake within this distance (cells) is company, for whoever turns to them. */
export const COMPANY_RADIUS = 2;
/** How often a villager looks whom it is with. */
export const COMPANY_INTERVAL_TICKS = 5;
/** So many people it keeps in mind, with what they have been worth to it. */
export const TIES_KEPT = 16;
/** A villager can say whose company does it good once they have been together this many days; of the dead, so many are kept. */
export const TELLING_DAYS = 1;
export const CLOSEST_KEPT = 3;
/** It goes to see people within this distance (cells), and stays this long once there. */
export const VISIT_MAX_DISTANCE = 10;
export const VISIT_TICKS = TICKS_PER_DAY / 2;
/** Above this it needs no visit. */
export const COMPANY_ENOUGH = 95;
/** How close a visitor comes (cells). */
export const VISIT_REACH = 1.5;
/** What being quite alone (0) costs in points of wellbeing, times sociability; half as lonely costs a quarter. */
export const LONELINESS_COST = 0.15;

// ── Sickness (0–100) ────────────────────────────────────────────────────────
export const ILLNESS_PER_PORTION = 20;
/** Cooling below this warmth makes a villager ill, once each time it gets that cold: most of a storm in the open. */
export const ILLNESS_WARMTH = 10;
export const ILLNESS_PER_CHILL = 25;
/** Health lost a day at level 100, in proportion below. No health comes back while ill. */
export const ILLNESS_HEALTH_PER_DAY = 25;
/** Points a mild illness falls a day, up and about and resting. */
export const ILLNESS_RECOVERY_PER_DAY = 8;
export const ILLNESS_REST_RECOVERY_PER_DAY = 20;
/** From this level an illness is serious: it doesn't fade by itself. Rest keeps it from getting worse; only herbs lower it. */
export const SERIOUS_ILLNESS = 40;
/** Points a day a serious illness gains while its villager is up and about. */
export const SERIOUS_ILLNESS_WORSENS_PER_DAY = 4;
/**
 * How bad being ill feels, in health a point. A meal or a cold spell that made a villager ill is judged at once,
 * by this until it has learned what an illness really costs (illnessToll).
 */
export const ILLNESS_FELT_COST = 0.4;
/** What an illness costs is learned apart for each of this many bands of how bad it got (0–100). */
export const ILLNESS_BANDS = 5;
/** Points one dose of the herb that heals takes away; up to 1 + SKILL_BONUS times as many with practice. The other herbs do nothing. */
export const HERB_CURE = 18;
/** Doses picked a trip, and how long picking takes beside a tree. */
export const HERB_DOSES = 5;
export const PICK_HERBS_TICKS = TICKS_PER_DAY / 4;
/** Healers go to anyone at least this ill. */
export const HEAL_FROM = 10;
/** A healer this close (cells) can give herbs. */
export const HEAL_REACH = 1.5;

// ── The dead ────────────────────────────────────────────────────────────────
/** Digging a grave and filling it in. */
export const DIG_GRAVE_TICKS = TICKS_PER_DAY / 2;
/** A body nobody buries is gone after this long, and makes nobody ill any more. */
export const BODY_GONE_TICKS = YEAR_DAYS * TICKS_PER_DAY;
/** Where nobody has lived for this long, the buildings fall, and this share of their logs is still good. */
export const RUIN_TICKS = YEAR_DAYS * TICKS_PER_DAY;
export const RUIN_WOOD = 0.5;
/** A body unburied this long begins to make people ill. Someone who sets out at once has it on the way to the graveyard by then. */
export const BODY_SAFE_TICKS = 3 * TICKS_PER_DAY;
/** It reaches people within this distance (cells), indoors too. */
export const BODY_ILLNESS_RADIUS = 3;
/** Chance a day that someone well falls ill there, and by how many points. */
export const BODY_ILLNESS_CHANCE_PER_DAY = 0.3;
export const ILLNESS_PER_BODY = 20;
/** Where illness passes between people: how many times a day in an ill person's company makes someone well ill, on average, and by how much. */
export const CATCHING_PER_DAY = 2;
export const ILLNESS_PER_PERSON = 20;
/** What laying a neighbour to rest is worth in itself, in points × sociability, besides the illness it spares the village. */
export const BURIAL_CARE = 8;

// ── What to do: learned facts and a plan (docs/BRIEF.md §3, learning to survive)
/** The plan looks this far ahead for needs. */
export const PLAN_HORIZON_TICKS = TICKS_PER_DAY;
/** Longer-term payoffs (a cottage, a mended tent, stored grain) are counted over this many days. */
export const LONG_HORIZON_DAYS = 10;
/** What a villager mostly works at (mainWork) goes by this many days, if it worked at least MAIN_WORK_MIN_DAYS of them. Only shown: no choice reads it. */
export const WORK_LOG_DAYS = 30;
export const MAIN_WORK_MIN_DAYS = 3;
/** A building lasts: what a cottage spares its residents counts over this many days. */
export const BUILDING_HORIZON_DAYS = 30;
/** A fact is the mean of about this many latest observations, so it follows a changing world. */
export const FACT_MEMORY = 20;
/** Someone trusts what they know of the bushes in a part of the land once they, or whoever told them, have come by so many. */
export const LOOKS_TO_TELL = 4;
/** What a villager sees happen to a neighbour counts this much of what happens to itself. */
export const SEEN_WEIGHT = 0.5;
/** What a villager has only heard counts this much: living through it once soon outweighs it. */
export const TOLD_WEIGHT = 0.25;
/** Villagers listen to whoever has seen at least this many times as much of something as they have. */
export const LISTEN_TO_EXPERIENCE = 2;
/** How often a villager finds something to tell whoever is in earshot. */
export const TALK_INTERVAL_TICKS = TICKS_PER_DAY / 2;
/** Health lost to cold is still counted toward a cold spell or storm this long after it ends. */
export const HARM_TAIL_TICKS = TICKS_PER_DAY / 2;
/** A tent below this condition counts as torn. */
export const TORN_TENT = 0.75;
/** Chance of a random try at each choice. */
export const ACTIVITY_RANDOM_TRY_CHANCE = 0.05;
/** When a change (the sky, a food drop) interrupts an activity, carrying on with it gets this many points. */
export const ACTIVITY_PERSISTENCE = 0.5;
/** Points added to an activity a villager has never done: what is unknown is worth trying once. */
export const CURIOSITY_BONUS = 5;
/** Sheltering in clear weather ends after this long. */
export const SHELTER_MIN_TICKS = TICKS_PER_DAY / 4;
/** How long an activity is expected to take before the villager has done it once. */
export const FIRST_GUESS_TICKS = TICKS_PER_DAY / 2;
/** Wellbeing, in points: hunger costs hungerCost(); each point of tiredness costs this (× restfulness); each point of health is worth this. */
export const FATIGUE_COST = 0.25;
export const HEALTH_VALUE = 1;
/** How much a villager counts what happens to a stranger, against 1 for itself, times its sociability. */
export const VILLAGE_SHARE = 0.2;
/** For every so many points of good someone has done it, a villager counts them once more what it counts a stranger. */
export const CARE_POINTS = 100;
/** Instincts, labelled as such: at or above this hunger it seeks food; at or below this energy it rests. */
export const INSTINCT_HUNGER = 85;
export const INSTINCT_ENERGY = 5;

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

// ── Challenges ──────────────────────────────────────────────────────────────
export interface ChallengeRules {
  /** The season day 1 begins, and how many days it lasts. */
  startSeason: Season;
  days: number;
  /** Lost as soon as fewer are alive. */
  survivorsNeeded: number;
  drops: number;
  /** Rain bursts or thaws, and how long each lasts. */
  bursts: number;
  burstDays: number;
}
export const CHALLENGES: Record<ChallengeKind, ChallengeRules> = {
  // Survivors: 40 in the first brief. Raised to 43, then 45, as droughts got easier; back to 40 when the settlers' camp
  // and storms made them harder, and to 45 again since there are fish (docs/DECISIONS.md).
  longDry: { startSeason: 'summer', days: 30, survivorsNeeded: 45, drops: 3, bursts: 2, burstDays: 2 },
  winter: { startSeason: 'autumn', days: 2 * SEASON_DAYS, survivorsNeeded: 30, drops: 3, bursts: 2, burstDays: 2 },
};
/** Berries in The Long Winter's winter, as a share of a summer's: fewer than in a sandbox winter. */
export const LONG_WINTER = { berries: 0.25 };
export const CHALLENGE_DROUGHT_FIRST_DAY = 6;
export const CHALLENGE_DROUGHT_LAST_DAY = 24;

// ── Weather visuals ─────────────────────────────────────────────────────────
/** Ticks for the visible drought level to go fully from 0 to 1 (regrowth changes at once). */
export const DROUGHT_TRANSITION_TICKS = 3 * TICKS_PER_SECOND;
