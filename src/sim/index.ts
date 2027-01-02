/**
 * The simulation engine. Pure TypeScript: no DOM, no rendering, no wall-clock
 * time, no unseeded randomness. Enforced by tsconfig.sim.json and ESLint.
 */
export * from './constants';
export * from './rng';
export * from './types';
export * from './grid';
export { findPath, reachableFrom } from './pathfinding';
export { changeLand, type CellChange } from './land';
export { createWorld, CLOTHING_COLOURS, HAIR_COLOURS, type WorldOptions } from './world';
export { step } from './step';
export {
  applyCommand,
  checkFoodPlacement,
  placementProblem,
  replayTo,
  applyScheduled,
  COMMAND_MESSAGES,
  newVillagerProblem,
  type CommandProblem,
  type PlacementProblem,
  type CommandResult,
} from './commands';
export { worldStats, type VillageStats, type WorldStats } from './stats';
export {
  forkBranch,
  forkScenario,
  sampleBranch,
  EXPERIMENT_DAYS,
  EXPERIMENT_SCENARIOS,
  EXPERIMENT_TICKS,
  type BranchSample,
  type ExperimentScenario,
} from './branches';
export { bushChance, roomFor } from './bushes';
export { unmatched } from './diary';
export { expectations, momentOf, shapingDay, type Expectation } from './shaping';
export { companyOf, createCompanySense, createNature, expectedCompany, lonelinessCost, worthOf } from './company';
export { babyHeldBy, bearerOf, feederOf, layBabyDown, mealSpares, nextToFeed } from './babies';
export { isChild, leaderOf, rememberBabyhood, sizeOf, whomToFollow } from './childhood';
export { partOf } from './terrain';
export {
  AVERAGE,
  birthChance,
  chilled,
  hungerPerDay,
  illnessPerDay,
  lasting,
  mendPerDay,
  oldFrom,
  restPerDay,
} from './body';
export { createAge, isBaby, stageOf, strengthOf, vigour, yearsOld } from './ages';
export { areRelated, mayHaveChild } from './families';
export { GENE_KEYS, genesBehind, inherit, middle, settlerRange, shownBy, type Shown } from './genes';
export { varietyByChance } from './kinship';
export { beyondChance, changeOver, generationsOf, silentGenes, type Generation } from './evolution';
export { chronicleFromRecords, standing } from './chronicle';
export { isCatching } from './catching';
export { createPools } from './fish';
export { roleOf, regrowthMultiplier, edibleCounts, type FoodCounts } from './food';
export { isWalking, regionAt, currentCell, storedGrain, validActions, sense, knowsFood, walkTolls } from './villager';
export {
  createLands,
  illnessToll,
  known,
  loadOf,
  placeOf,
  planFor,
  planValues,
  validActivities,
  wellbeing,
} from './activity';
export { abilityFor, canDo, herbCure, JOB_WORK, mainWork, roleFit, roleFor, ROLE_WORK } from './skills';
export { careAt, closest, worthSoFar } from './ties';
export { pack, unpack } from './pack';
export { isSerious } from './illness';
export { factsOn, legacyOf } from './talk';
export { COPIES, COPY_DAYS, GROWN_NEEDED, learnAs, liveOn, reasonsFor, type Lived, type Reason } from './customs';
export { waysOf, type VillageWays } from './ways';
export { IDEAS, treeOf, type Coming, type Idea, type IdeaTree, type Knower } from './ideas';
export { bridgesOf } from './bridges';
export { bodyState, deathOf, everyDeath, gravesNow } from './burial';
export {
  everyone,
  headcount,
  layToRest,
  lifeOf,
  lifeOfAncestor,
  pupilsOf,
  personById,
  personOf,
  survivors,
  villagerById,
} from './people';
export { bedsFree, homeDoor, homeOf, isInside, nextPlot, housedShare, exposure, raises } from './homes';
export { foundingsOf, type Founding } from './founding';
export { homePart, moveWorth, villageIn } from './moving';
export { createTally, isRuin, sameVillage, villageNumber, villageOf } from './village';
export { SEED_WORDS, villageName } from './names';
export { warmthLossPerDay } from './weather';
export { firstDayOf, isThawing, seasonAt, seasonOf, yearDayAt } from './seasons';
export {
  berryValues,
  choiceReward,
  createLearning,
  hungerBand,
  hungerCost,
  networkValues,
  valueParts,
  lessTolls,
} from './learning';
export type { Network } from './network';
export { challengeEndTick, DROUGHT_END_TICK, DROUGHT_START_TICK, isOver, scheduledWeather } from './challenge';
