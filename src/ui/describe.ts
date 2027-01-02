/**
 * Turns simulation state into words. Every sentence comes from real state or
 * recorded events; nothing here invents a villager's reasoning.
 */
import {
  ADULT_YEARS,
  bushChance,
  CHALLENGES,
  challengeEndTick,
  VILLAGER_COUNT,
  DEATH_CAUSES,
  DROUGHT_END_TICK,
  DROUGHT_START_TICK,
  FORAGE_ACTIONS,
  HERBS,
  HUNGER_BANDS,
  isBaby,
  MAIN_WORK_MIN_DAYS,
  RANDOM_TRY_CHANCE,
  REGIONS,
  roomFor,
  TICKS_PER_DAY,
  type BushChoice,
  type BushSense,
  type ChallengeState,
  type DeathCause,
  type FoodKind,
  type Beliefs,
  type HerbKind,
  type Job,
  type PatchKind,
  type PortionChoice,
  type ForageAction,
  type ForageDecision,
  type GrainChoice,
  type LearningUpdate,
  type LoggedCommand,
  type Person,
  type RegionId,
  type Place,
  ILLNESS_BANDS,
  type ShapedPart,
  type ShapedTopic,
  type Sense,
  SENSES,
  SEASON_DAYS,
  oldFrom,
  stageOf,
  vigour,
  YEAR_DAYS,
  yearsOld,
  type Stage,
  type Season,
  type Terrain,
  type Traits,
  type ValueParts,
  type Topic,
  type VillageStats,
  type WorldStats,
  type VillagerEvent,
  type WildFood,
} from '../sim';
import type { AncestorDetail, LifeDetail, PatchInfo, VillagerDetail } from '../worker/protocol';

export function foodName(kind: FoodKind | PatchKind): string {
  if (kind === 'drop') return 'the food drop';
  if (kind === 'granary') return 'the granary';
  if (kind === 'grain' || kind === 'fish') return kind;
  return `${kind} berries`;
}

export function placePhrase(terrain: Terrain, cell: number): string {
  return REGIONS[(terrain.regions[cell] ?? 0) as RegionId].phrase;
}

export function dayOf(tick: number): number {
  return Math.floor(tick / TICKS_PER_DAY) + 1;
}

export function taskText(
  v: VillagerDetail | AncestorDetail,
  patches: PatchInfo[],
  terrain: Terrain,
  nameOf: (id: number) => string = () => 'a neighbour',
): string {
  if (v.buried) return bodyText(v, nameOf);
  const task = v.task;
  switch (task.kind) {
    case 'dead':
      return bodyText(v, nameOf);
    case 'fetchBody':
      return `Going to fetch ${nameOf(task.bodyId)}'s body ${placePhrase(terrain, task.destination)}`;
    case 'bury':
      return task.untilTick === null ? 'Carrying a body to the graveyard' : 'Digging a grave';
    case 'forage': {
      const patch = patches[task.patchId];
      if (!patch) return 'Going for food';
      if (patch.kind === 'fish')
        return `${v.route.length > 0 ? 'Going fishing' : 'Fishing'} ${placePhrase(terrain, patch.cell)}`;
      const what = `${foodName(patch.kind)} ${placePhrase(terrain, patch.cell)}`;
      return v.route.length > 0 ? `Walking to ${what}` : `Reaching for ${what}`;
    }
    case 'eat': {
      const patch = patches[task.patchId];
      if (!patch) return 'Eating';
      if (patch.kind === 'granary') return 'Eating grain from the granary';
      return `Eating ${patch.kind === 'drop' ? 'from ' : ''}${foodName(patch.kind)}`;
    }
    case 'explore':
      return `Looking for food ${placePhrase(terrain, task.destination)}`;
    case 'pickHerbs':
      return task.untilTick === null
        ? `Walking to pick ${herbsText(task.herbs)} ${placePhrase(terrain, task.destination)}`
        : `Picking ${herbsText(task.herbs)} ${placePhrase(terrain, task.destination)}`;
    case 'treat':
      return `Taking ${herbsText(v.herbs)} to ${nameOf(task.patientId)}`;
    case 'rest':
      if (v.sick) return task.resting ? 'Resting to get well' : 'Walking home to rest, ill';
      return task.resting ? 'Resting' : 'Walking home to rest';
    case 'wander':
      return `Strolling ${placePhrase(terrain, task.destination)}`;
    case 'visit':
      return task.untilTick === null
        ? `Going to ${task.away ? `${task.away.village} to ` : ''}see ${nameOf(task.hostId)}`
        : `Keeping ${nameOf(task.hostId)} company ${placePhrase(terrain, task.destination)}`;
    case 'scout':
      return `Scouting for food ${placePhrase(terrain, task.destination)}`;
    case 'chop':
      return task.untilTick === null
        ? `Walking to cut wood ${placePhrase(terrain, task.destination)}`
        : `Cutting wood ${placePhrase(terrain, task.destination)}`;
    case 'gather':
      return task.untilTick === null
        ? `Walking to gather firewood ${placePhrase(terrain, task.destination)}`
        : `Gathering firewood ${placePhrase(terrain, task.destination)}`;
    case 'lightFire':
      return task.untilTick === null ? 'Going to the campfire to put wood on' : 'Putting wood on the campfire';
    case 'harvest':
      return task.untilTick === null ? 'Walking to the fields to harvest grain' : 'Harvesting grain';
    case 'dig': {
      const what = `ground for ${task.crop === 'field' ? 'a field' : 'a berry bush'} ${placePhrase(terrain, task.destination)}`;
      return task.untilTick === null ? `Walking to dig ${what}` : `Digging ${what}`;
    }
    case 'deliver':
      if (task.to === 'campfire')
        return `Carrying ${plural(v.carryCount, 'piece', 'pieces')} of firewood to the campfire`;
      if (v.carrying !== 'wood')
        return `Carrying ${plural(v.carryCount, 'portion', 'portions')} of grain to the granary`;
      return `Carrying ${v.carryCount === 1 ? 'a log' : `${v.carryCount} logs`} to ${task.to === 'granary' ? 'the granary' : task.to === 'bridge' ? 'a new bridge' : 'a cottage plot'}`;
    case 'shelter':
      if (task.fire) return task.inside ? 'Sitting by the campfire' : 'Going to the campfire to keep warm';
      return task.inside ? 'Inside, out of the weather' : 'Going home to get out of the weather';
    case 'mend':
      return task.untilTick === null ? 'Walking home to mend the tent' : 'Mending the tent';
    case 'idle':
      return 'Standing about';
    case 'feed':
      return `${task.untilTick === null ? 'Going to feed' : 'Feeding'} ${nameOf(task.babyId)}`;
    case 'follow':
      return `${task.resting ? 'Asleep beside' : 'Staying with'} ${nameOf(task.leaderId)}`;
    case 'bringHome':
      return 'Going home to lay the baby down';
    case 'held':
      return `In ${nameOf(task.by)}'s arms`;
    case 'move':
      return `On its way to live elsewhere, heading for a place ${placePhrase(terrain, task.destination)}`;
  }
}

/** The parts of a wide valley, along the rows from the north-west (partOf). shortcut: four of them, as many as WIDE_ACROSS makes. */
const PART_WORDS = ['north-west', 'north-east', 'south-west', 'south-east'];

/** Where a part of the land is: the village in it, or else which open land it is. */
export function partText(part: number, villages: readonly (string | null)[]): string {
  return villages[part] ? `in ${villages[part]}` : `on the open land in the ${PART_WORDS[part]}`;
}

/** Where a baby is, for its first half year. */
export function babyText(v: VillagerDetail, nameOf: (id: number) => string): string {
  if (v.task.kind === 'held') return `In ${nameOf(v.task.by)}'s arms`;
  return v.place === 'outside' ? 'Lying outside, with nobody to hold it' : 'Asleep at home';
}

/** Doses of herbs by name: several kinds are taken along to try. */
function herbsText(doses: readonly HerbKind[]): string {
  const kinds = [...new Set(doses)];
  return kinds.length > 1 ? `${listText(kinds)} to try` : (kinds[0] ?? 'herbs');
}

/** What a dose of a herb did. */
function doseText(points: number): string {
  return points > 0 ? `it took away ${Math.round(points)} points of illness` : 'it did nothing';
}

/** What has become of someone who died. */
function bodyText({ death }: LifeDetail, nameOf: (id: number) => string): string {
  if (!death) return 'Dead';
  if (death.grave) {
    const buried = `Buried by ${nameOf(death.grave.by)} on day ${dayOf(death.grave.tick)}`;
    return death.state === 'madeRoom' && death.inGrave !== null
      ? `${buried}, in the grave where ${nameOf(death.inGrave)} lies now`
      : buried;
  }
  if (death.state === 'gone') return 'Never buried. After a year in the open nothing was left of the body';
  if (death.carrier === null) return 'Not buried yet';
  const carrier = nameOf(death.carrier);
  return death.state === 'atGrave'
    ? `${carrier} is digging the grave`
    : `${carrier} is carrying the body to the graveyard`;
}

/** The words on a grave, from what is on record: who it was, how, where and when it died, and what it did for others. */
export function epitaph(info: Person, { death, deeds }: LifeDetail): { died: string; deeds: string | null } | null {
  if (!death) return null;
  const years = yearsOld(info, death.tick);
  const { cottages, burials, herb } = deeds;
  const did = [
    herb !== null && `was the first to heal with ${herb}`,
    cottages > 0 && `helped build ${plural(cottages, 'cottage', 'cottages')}`,
    burials > 0 && `buried ${plural(burials, 'neighbour', 'neighbours')}`,
  ].filter((x) => x !== false);
  const list = listText(did);
  return {
    died: `${info.name}${info.elder ? ', elder' : ''}. Died of ${death.cause} ${REGIONS[death.region].phrase} on day ${dayOf(death.tick)}${years === null ? '' : `, aged ${yearsText(years)}`}.`,
    deeds: list ? `${list.charAt(0).toUpperCase()}${list.slice(1)}.` : null,
  };
}

const STAGE_WORDS: Record<Stage, string> = { child: 'Child', adult: 'Grown up', old: 'Old' };

/** "4 years", or in days before the first birthday. */
export function yearsText(years: number): string {
  return years < 1 ? plural(Math.floor(years * YEAR_DAYS), 'day', 'days') : plural(Math.floor(years), 'year', 'years');
}

/** How old someone is, or was when it died. Null for those who died before villagers had ages. */
export function ageText(info: Person, { alive, death }: LifeDetail, tick: number): string | null {
  const years = yearsOld(info, death?.tick ?? tick);
  if (years === null) return null;
  const stage = isBaby(info, tick) ? 'Baby' : STAGE_WORDS[stageOf(years, oldFrom(info.traits))];
  return alive ? `${stage}, ${yearsText(years)}` : `Lived ${yearsText(years)}`;
}

/** What age does to the strength of the young and the old. Null in between. */
export function vigourText(years: number, old: number): string | null {
  const has = `${Math.round(vigour(years, old) * 100)}%`;
  switch (stageOf(years, old)) {
    case 'child':
      return `It is still growing, and has ${has} of the strength it will have at ${ADULT_YEARS} years.`;
    case 'adult':
      return null;
    case 'old':
      return `It is old, and ${has} of its strength is left.`;
  }
}

/** Living villagers by age: "6 children, 39 grown up, 5 old". */
export function agesText({ child, adult, old }: WorldStats['ages']): string {
  return `${plural(child, 'child', 'children')}, ${adult} grown up, ${old} old`;
}

/** What stands ripe on these villages' fields, and how much their soil still bears if it is tired. */
export function fieldsText(villages: readonly Pick<VillageStats, 'fields' | 'bears'>[]): string {
  const ripe = villages.flatMap((v) => v.fields).reduce((sum, grain) => sum + grain, 0);
  const all = villages.flatMap((v) => v.bears);
  const bears = Math.round((100 * all.reduce((sum, b) => sum + b, 0)) / all.length);
  return `${ripe} grain ripe${bears < 100 ? ` · tired soil bears ${bears}%` : ''}`;
}

/** What the people of these villages have made, and where they are digging now. Null if there is nothing to say. */
export function plantingText(villages: readonly Pick<VillageStats, 'planted' | 'digging'>[]): string | null {
  const [bushes, fields] = (['bush', 'field'] as const).map((crop) =>
    villages.reduce((sum, v) => sum + v.planted[crop], 0),
  ) as [number, number];
  const made = [
    ...(bushes > 0 ? [plural(bushes, 'bush', 'bushes')] : []),
    ...(fields > 0 ? [plural(fields, 'field', 'fields')] : []),
  ];
  const dug = villages.flatMap((v) => v.digging).map((d) => `${d.work} of ${d.trips} trips dug for a ${d.crop}`);
  return [...(made.length > 0 ? [listText(made)] : []), ...dug].join(' · ') || null;
}

/** How much of the valley a village lives from. */
export function landText({ land: { share }, people }: Pick<VillageStats, 'land' | 'people'>): string {
  if (share === 0) return people.length > 0 ? 'Has no land it lives from yet' : 'Nobody lives from its land any more';
  return `Lives from ${share < 0.01 ? 'less than 1' : Math.round(share * 100)}% of the valley`;
}

/** Whose child someone is, who took it in, with whom it is a couple, and what children it had. Null if there is nothing to say. */
export function familyText(
  { parents }: Person,
  { alive, partner, raisedBy = null }: { alive: boolean; partner: number | null; raisedBy?: number | null },
  children: readonly string[],
  nameOf: (id: number) => string,
): string | null {
  const count = children.length;
  const lines = [
    parents && `${alive ? 'Child' : 'Was the child'} of ${listText(parents.map(nameOf))}.`,
    raisedBy !== null && `Taken in by ${nameOf(raisedBy)}.`,
    alive && partner !== null && `A couple with ${nameOf(partner)}.`,
    count > 0 && `${alive ? 'Has' : 'Had'} ${plural(count, 'child', 'children')}: ${listText(children)}.`,
  ].filter(Boolean);
  return lines.length > 0 ? lines.join(' ') : null;
}

/** What a villager mostly works at: for the living, for the dead, and as what the time went to. */
export const WORK_WORDS: Record<Job, [now: string, then: string, doing: string]> = {
  building: ['Mostly brings wood', 'Mostly brought wood', 'bringing wood'],
  farming: ['Mostly works the land', 'Mostly worked the land', 'harvesting, clearing fields and planting'],
  healing: ['Mostly heals the sick', 'Mostly healed the sick', 'healing the sick'],
  foraging: ['Mostly scouts for food', 'Mostly scouted for food', 'scouting for food'],
};

/** What it mostly works at, in a few words. It is about the time it spent, not about how good it is. */
export function mainWorkText({ alive, mainWork: { job } }: LifeDetail): string {
  return job ? WORK_WORDS[job][alive ? 0 : 1] : 'No main work';
}

/** What that goes by. */
export function mainWorkReason({ alive, mainWork: { job, days, worked, share } }: LifeDetail): string {
  const span = days <= 1 ? (alive ? 'Today' : 'On its last day') : `In ${alive ? 'the' : 'its'} last ${days} days`;
  const time = `${span} it worked ${worked.toFixed(1)} days`;
  if (job) return `${time}, ${Math.round(share * 100)}% of that ${WORK_WORDS[job][2]}.`;
  if (worked < MAIN_WORK_MIN_DAYS) return `${time}: too little to say what it mostly does.`;
  return `${time}, no more than half of that on any one thing.`;
}

export const TOPIC_WORDS: Record<Topic, string> = {
  berries: 'the berries',
  starving: 'starving',
  collapse: 'running out of energy',
  illness: 'illness',
  herbs: 'herbs',
  bodies: 'unburied bodies',
  catching: 'keeping the ill company',
  storms: 'storms',
  coldSpells: 'cold spells',
  campfire: 'the campfire',
  grain: 'grain',
  land: 'what it is like elsewhere',
  planting: 'what fields and bushes bring',
};

export const PLACE_WORDS: Record<Place, string> = {
  outside: 'outside',
  tent: 'in a whole tent',
  tornTent: 'in a torn tent',
  cottage: 'in a cottage',
};
const PART = 100 / ILLNESS_BANDS;
const asBadAs = (band: number) => `as bad as ${band * PART}–${(band + 1) * PART}`;

/** An expectation that a single day can shape, as a number: points, or days of rest. */
export function amountText(topic: ShapedTopic, value: number): string {
  if (topic !== 'collapse') return String(Math.round(value));
  const days = (value / TICKS_PER_DAY).toFixed(1);
  return `${days} ${days === '1.0' ? 'day' : 'days'}`;
}

/** The same as a whole claim: "a day of storm costs about 24 health outside". */
export function claimText(topic: ShapedTopic, part: ShapedPart, value: number): string {
  const n = amountText(topic, value);
  switch (topic) {
    case 'collapse':
      return `running out of energy costs about ${n} of rest`;
    case 'illness':
      return `an illness ${asBadAs(part as number)} costs about ${n} health`;
    case 'herbs':
      return `a dose of ${part} takes away about ${n} points of sickness`;
    case 'bodies':
      return `a body left unburied brings on about ${n} points of sickness a day`;
    case 'storms':
    case 'coldSpells':
      return `a day of ${topic === 'storms' ? 'storm' : 'cold spell'} costs about ${n} health ${PLACE_WORDS[part as Place]}`;
  }
}

/** What such an expectation is of: "storms outside". */
export function claimSubject(topic: ShapedTopic, part: ShapedPart): string {
  if (topic === 'herbs') return String(part);
  if (topic === 'illness') return `illnesses ${asBadAs(part as number)}`;
  return part === null ? TOPIC_WORDS[topic] : `${TOPIC_WORDS[topic]} ${PLACE_WORDS[part as Place]}`;
}

/** Who still goes by what a villager found out, or null if nobody does. */
export function legacyText(name: string, { people, topics }: LifeDetail['telling']): string | null {
  if (people === 0) return null;
  return `${plural(people, 'neighbour goes', 'neighbours go')} by what ${name} found out about ${listText(topics.map((t) => TOPIC_WORDS[t]))}, without having seen it themselves.`;
}

/** Event text. `nameOf` turns a villager id into a name, for events about neighbours. */
export function eventText(
  e: VillagerEvent,
  nameOf: (id: number) => string = () => 'a neighbour',
  ownId: number | null = null,
): string {
  const where = 'region' in e ? REGIONS[e.region].phrase : '';
  switch (e.kind) {
    case 'ate': {
      const ill = e.illness > 0 ? `, and fell ill (sickness +${Math.round(e.illness)})` : '';
      const from = e.stored ? 'from the granary' : where;
      return `Ate ${foodName(e.food)} ${from} (hunger −${Math.round(e.hungerRelief)})${ill}`;
    }
    case 'leftBerries':
      return `Left the rest of the ${foodName(e.food)} ${where}: getting ill would cost it more than its hunger`;
    case 'emptyPatch':
      if (e.food === 'fish') return `Caught no fish ${where}`;
      return `Found ${foodName(e.food)} ${where} already eaten`;
    case 'found':
      return `Spotted ${foodName(e.food)} ${where}`;
    case 'noticedDrop':
      return `Noticed a food drop ${where}`;
    case 'unreachable':
      return `Couldn't find a way to ${foodName(e.food)} ${where}`;
    case 'exploring':
      return e.knewFood ? `Set out to explore ${where}` : `Knew of no food, so set out to explore ${where}`;
    case 'starving':
      return 'Started starving';
    case 'joined':
      return 'Joined the village';
    case 'died':
      return `Died of ${e.cause}`;
    case 'sawIll':
      return `Saw ${nameOf(e.neighbourId)} fall ill after eating ${foodName(e.food)} ${where}`;
    case 'told':
      return e.empty
        ? `Heard from ${nameOf(e.neighbourId)} that ${e.food === 'granary' ? 'the granary is empty' : `the ${foodName(e.food)} ${where} are gone`}`
        : `Heard from ${nameOf(e.neighbourId)} that ${e.food === 'granary' ? 'the granary has grain' : e.food === 'drop' ? `there is a food drop ${where}` : `there are ${foodName(e.food)} ${where}`}`;
    case 'toldSeason':
      return `Heard from ${nameOf(e.neighbourId)}, an elder, that less food grows in ${e.season}`;
    case 'toldFact':
      return `Heard from ${nameOf(e.neighbourId)} ${e.herb ? `that ${e.herb} heals` : `about ${TOPIC_WORDS[e.topic]}`}${e.from === e.neighbourId ? '' : `, as ${nameOf(e.from)} found out`}`;
    case 'toldBerry':
      return `Heard from ${nameOf(e.neighbourId)} that ${foodName(e.food)} ${e.value > 0 ? 'are' : "aren't"} worth eating (${signed(e.value)} points)`;
    case 'delivered':
      if (e.item === 'firewood')
        return `Brought ${plural(Math.round(e.count), 'piece', 'pieces')} of firewood to the campfire`;
      return e.item === 'wood'
        ? `Brought ${plural(e.count, 'log', 'logs')} to ${e.to === 'cottage' ? 'a cottage plot' : e.to === 'bridge' ? 'a new bridge' : 'the granary'}`
        : `Brought ${plural(e.count, 'portion', 'portions')} of grain to the granary`;
    case 'builtGranary':
      return 'Brought the last log: the granary is finished';
    case 'builtBridge':
      return `Brought the last log: a new bridge is finished${e.others > 0 ? `, built with ${plural(e.others, 'other', 'others')}` : ''}`;
    case 'builtCottage':
      return `Brought the last log: a cottage ${where} is finished`;
    case 'movedIn':
      return e.built ? `Moved into the cottage it helped build ${where}` : `Moved from a tent into a cottage ${where}`;
    case 'movedHome': {
      const place = `a ${e.to} ${where}`;
      if (e.why === 'child') return `Moved to ${place} with ${nameOf(e.with!)}`;
      if (e.why === 'partner') return `Moved in with ${nameOf(e.with!)}, in ${place}`;
      return e.why === 'cottage' ? `Moved from a tent into ${place}` : `Moved to ${place} with more room`;
    }
    case 'settled': {
      const { village, founded, others, again } = e;
      if (!founded) return `Made its home in ${village}${again ? ', where nobody lived any more' : ''}`;
      return `Founded ${village}${others > 0 ? ` with ${plural(others, 'other', 'others')}` : ''}`;
    }
    case 'leaving': {
      const others = plural(e.others, 'other grown-up', 'other grown-ups');
      if (e.village)
        return `Made up its mind to live in ${e.village}${e.others > 0 ? `, where ${others} ${e.others === 1 ? 'lives or goes' : 'live or go'}` : ', where nobody lives now'}`;
      return `Made up its mind to live on open land ${e.others > 0 ? `with ${others}` : 'by itself'}`;
    }
    case 'staying':
      return `Changed its mind about living ${e.village ? `in ${e.village}` : 'on open land'}`;
    case 'becameCouple':
      return `Became a couple with ${nameOf(e.neighbourId)}`;
    case 'parted':
      return `Parted from ${nameOf(e.neighbourId)}`;
    case 'born':
      return `Was born to ${listText(e.parents.map(nameOf))}`;
    case 'hadChild':
      return `Had a child with ${nameOf(e.neighbourId)}: ${nameOf(e.childId)}`;
    case 'fedBaby':
      return `Fed ${nameOf(e.babyId)} (its hunger −${Math.round(e.points)})`;
    case 'wasFed':
      return `Was fed by ${nameOf(e.neighbourId)} (hunger −${Math.round(e.points)})`;
    case 'tookIn':
      return `Took in ${nameOf(e.babyId)}, whose parents had died`;
    case 'takenIn':
      return `Was taken in by ${nameOf(e.neighbourId)}`;
    case 'cold': {
      const weather = e.storm ? 'the storm' : 'the cold spell';
      const place =
        e.where === 'outside' ? 'out in' : e.where === 'tent' ? 'in its tent during' : 'in its cottage during';
      return `Got dangerously cold ${place} ${weather}`;
    }
    case 'caughtCold':
      return 'Fell ill from the cold';
    case 'caughtFromBody':
      return `Fell ill from being near ${nameOf(e.bodyId)}'s body, left unburied`;
    case 'caughtFromPerson':
      return `Fell ill from keeping ${nameOf(e.from)} company`;
    case 'buried':
      return `Buried ${nameOf(e.bodyId)}`;
    case 'wasBuried':
      return `Was buried by ${nameOf(e.neighbourId)}`;
    case 'recovered':
      return `Got well again after ${e.days < 0.95 ? 'less than a day' : plural(Math.round(e.days), 'day', 'days')}`;
    case 'gaveHerbs':
      return `Gave ${e.herb} to ${nameOf(e.patientId)}: ${doseText(e.points)}`;
    case 'tookHerbs':
      return `${e.healerId === ownId ? `Took ${e.herb}` : `Was given ${e.herb} by ${nameOf(e.healerId)}`}: ${doseText(e.points)}`;
    case 'mended':
      return 'Mended its tent';
    case 'planted': {
      const others = e.others > 0 ? ` with ${plural(e.others, 'other', 'others')}` : '';
      return `${e.food ? `Planted a bush of ${foodName(e.food)}` : 'Finished clearing a field'}${others}`;
    }
    case 'sawYield':
      return `Saw what a ${e.crop} it dug for brings in a season: ${plural(e.portions, 'portion', 'portions')}`;
    case 'litFire':
      return e.fed ? 'Put more wood on the campfire' : 'Lit the campfire';
    case 'tentDamaged':
      return 'The storm tore its tent';
    case 'visited':
      return `Went to see ${nameOf(e.neighbourId)} ${e.village ? `in ${e.village}` : where}`;
  }
}

// ── Herbs ───────────────────────────────────────────────────────────────────

/** What the village has found out about its herbs so far. */
export function herbText(
  { found, know, useless }: WorldStats['herbs'],
  living: number,
  nameOf: (id: number) => string,
): string {
  if (!found) return `No herb found yet that heals · not ${listText(useless)}`;
  return `${found.herb.charAt(0).toUpperCase()}${found.herb.slice(1)} heals: ${nameOf(found.by)} found out on day ${dayOf(found.tick)} · ${know} of ${living} know`;
}

/** Which herb a villager gives the sick and why, from what it has learned (herbsToGive). */
export function herbChoiceText({ herbRelief: relief }: Pick<Beliefs, 'herbRelief'>): string {
  const tried = HERBS.filter((h) => relief[h].count > 0);
  const best = tried.reduce<HerbKind | null>((a, h) => (relief[h].mean > (a ? relief[a].mean : 0) ? h : a), null);
  if (best) return `Gives ${best}: ${relief[best].told ? 'it was told that helps' : 'it has seen that help'}.`;
  if (tried.length === 0) return 'Doesn’t know yet which herb helps: it will try different ones.';
  return `Doesn’t know yet which herb helps, only that ${listText(tried)} ${tried.length === 1 ? 'does' : 'do'} nothing: it will try the others.`;
}

// ── Learning ────────────────────────────────────────────────────────────────

/** How far from the village norm (1) a trait must be to describe it. */
const NOTABLE_TRAIT = 0.2;
const TRAIT_WORDS: Record<keyof Traits, [high: string, low: string]> = {
  curiosity: ['searches far for food', 'keeps food searches short'],
  stamina: ['tires slowly', 'tires quickly'],
  sociability: ['notices neighbours from far away', 'only notices close neighbours'],
  restfulness: ['rests often', 'rarely stops to rest'],
  strength: ['carries heavy loads', 'carries light loads'],
  intelligence: ['learns quickly', 'learns slowly'],
  coldResistance: ['bears cold well', 'suffers in the cold'],
  illnessResistance: ['bears illness well', 'suffers badly when ill'],
  metabolism: ['burns food fast', 'lives on little food'],
  longevity: ['ages late', 'ages early'],
};

/** What stands out in someone, by trait. */
function standsOut(traits: Traits): string[] {
  return (Object.keys(TRAIT_WORDS) as (keyof Traits)[]).flatMap((key) => {
    const [high, low] = TRAIT_WORDS[key];
    if (traits[key] >= 1 + NOTABLE_TRAIT - 1e-9) return [high];
    if (traits[key] <= 1 - NOTABLE_TRAIT + 1e-9) return [low];
    return [];
  });
}

/** The traits that stand out, as one sentence, e.g. "Searches far for food and rests often." */
export function personalityText(traits: Traits): string {
  const parts = standsOut(traits);
  if (parts.length === 0) return 'Close to the village norm in every trait.';
  const list = listText(parts);
  return `${list.charAt(0).toUpperCase()}${list.slice(1)}.`;
}

/** What stands out in someone and in its parents too, e.g. "Like Niamh, it tires slowly." Null if nothing does. */
export function resemblanceText(traits: Traits, parents: readonly Pick<Person, 'name' | 'traits'>[]): string | null {
  const own = standsOut(traits);
  const [first = [], second = []] = parents.map((p) => standsOut(p.traits).filter((part) => own.includes(part)));
  const both = first.filter((part) => second.includes(part));
  const lines = [
    both.length > 0 && `Like both its parents, it ${listText(both)}.`,
    ...[first, second].map((shared, i) => {
      const alone = shared.filter((part) => !both.includes(part));
      return alone.length > 0 && `Like ${parents[i]!.name}, it ${listText(alone)}.`;
    }),
  ].filter(Boolean);
  return lines.length > 0 ? lines.join(' ') : null;
}

export const ACTION_LABELS: Record<ForageAction, string> = {
  amber: 'Amber',
  violet: 'Violet',
  explore: 'Explore',
  granary: 'Granary',
  drop: 'Food drop',
  fish: 'Fish',
};
/** What each of the network's inputs is, in words. */
export const SENSE_LABELS: Record<Sense, string> = {
  hunger: 'hunger',
  hungerAboveHalf: 'hunger above 50',
  health: 'health',
  energy: 'energy',
  amberNear: 'how near an amber site is',
  violetNear: 'how near a violet site is',
  amberLikely: 'how likely it is to eat there',
  violetLikely: 'how likely it is to eat there',
  dryLand: 'dry land',
  sitesKnown: 'food sites known',
  granaryNear: 'how near the granary is',
  granaryHadFood: 'granary had grain',
  dropNear: 'how near a food drop is',
  fishNear: 'how near the fish are',
  fishLikely: 'how likely it is to catch one',
};
/** Parts smaller than this are not named. */
const NOTABLE_PART = 0.05;
const OPTION_NAMES: Record<ForageAction, string> = {
  amber: 'amber berries',
  violet: 'violet berries',
  explore: 'searching for new food',
  granary: 'grain from the granary',
  drop: 'the food drop',
  fish: 'fish',
};
const CHOICE_NAMES: Record<ForageAction, string> = {
  amber: 'amber berries',
  violet: 'violet berries',
  explore: 'to search for new food',
  granary: 'grain from the granary',
  drop: 'the food drop',
  fish: 'to go fishing',
};

/** A value in reward points with an explicit sign, e.g. +0.8 or −2.1. */
export function signed(x: number, digits = 1): string {
  const rounded = Number(x.toFixed(digits));
  return `${rounded < 0 ? '−' : '+'}${Math.abs(rounded).toFixed(digits)}`;
}

export function listText(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

export function plural(n: number, one: string, many: string): string {
  return `${n} ${n === 1 ? one : many}`;
}

function knownText(valid: readonly ForageAction[]): string {
  const colours = valid.filter((a) => a === 'amber' || a === 'violet');
  const others = `${valid.includes('granary') ? '; the granary had grain' : ''}${valid.includes('drop') ? '; there was a food drop' : ''}${valid.includes('fish') ? '; there were fish in the river' : ''}`;
  if (colours.length === 0) return `knew of no bush to try${others}`;
  if (colours.length === 1) return `knew of ${colours[0]} bushes only${others}`;
  return `knew of amber and violet bushes${others}`;
}

/** Why it leaves the grain it knows of in the store, or null if it doesn't. */
export function leftGrainText(name: string, grain: GrainChoice | null | undefined, now = false): string | null {
  if (!grain || grain.takes) return null;
  return `${name} ${now ? 'leaves' : 'left'} the grain in the store: a portion may spare someone ${Math.round(grain.worth)} points of starving there, and ${now ? 'is' : 'was'} worth ${Math.round(grain.gain)} to it.`;
}

type Lessons = Pick<LifeDetail['learning'], 'tries' | 'seen' | 'seenFailed' | 'heard'>;

/** Times neighbours told it about an option: they only talk about berries and fish. */
export function timesTold(heard: Lessons['heard'], a: ForageAction): number {
  return a === 'amber' || a === 'violet' || a === 'fish' ? heard[a].times : 0;
}

/** Own trips, neighbours' meals, searches and failed trips seen, and what neighbours told it: all that taught the network about an option. */
export function lessons({ tries, seen, seenFailed, heard }: Lessons, a: ForageAction): number {
  return HUNGER_BANDS.reduce((n, b) => n + tries[b][a] + seen[b][a], timesTold(heard, a) + seenFailed[a]);
}

/**
 * One sentence on what the villager's network expects right now, among the options it has now; of the dead, on what
 * it expected in the end.
 */
export function preferenceSummary(
  name: string,
  learning: Lessons & { now: { values: Record<ForageAction, number> } },
  options: readonly ForageAction[],
  alive = true,
): string {
  const tried = options.filter((a) => lessons(learning, a) > 0);
  if (FORAGE_ACTIONS.every((a) => lessons(learning, a) === 0))
    return alive ? `${name} hasn't learned anything yet. Every option starts at 0.` : `${name} never learned anything.`;
  if (tried.length === 0) return `Right now ${name} has only options it has never tried, so they count as 0.`;
  const v = learning.now.values;
  const best = tried.reduce((a, b) => (v[b] > v[a] ? b : a));
  if (v[best] > NOTABLE_PART) {
    const avoided = tried.filter((a) => a !== best && v[a] < -NOTABLE_PART).map((a) => OPTION_NAMES[a]);
    return `${alive ? `Right now ${name} expects` : `In the end ${name} expected`} the most from ${OPTION_NAMES[best]}${avoided.length ? ` and ${alive ? 'avoids' : 'avoided'} ${listText(avoided)}` : ''}.`;
  }
  if (!alive) return `In the end nothing looked good to ${name}: ${OPTION_NAMES[best]} looked least bad.`;
  const untried = tried.length < options.length ? ' Untried options still count as 0.' : '';
  return `Right now nothing looks good to ${name}: ${OPTION_NAMES[best]} ${best === 'explore' ? 'looks' : 'look'} least bad.${untried}`;
}

/**
 * What a network value is made of, largest parts first, e.g. "hunger +3.0,
 * dry land −1.2 and +0.4 from its baseline and other senses", and what it reckons a long walk would cost it. They add up to the value.
 */
export function partsText(p: ValueParts, toll = 0, top = 3): string {
  const ranked = SENSES.map((sense, i) => ({ sense, v: p.parts[i] ?? 0 })).sort(
    (a, b) => Math.abs(b.v) - Math.abs(a.v),
  );
  const shown = ranked.slice(0, top).filter((x) => Math.abs(x.v) >= NOTABLE_PART);
  const rest = p.baseline + ranked.filter((x) => !shown.includes(x)).reduce((t, x) => t + x.v, 0);
  const named = shown.map((x) => `${SENSE_LABELS[x.sense]} ${signed(x.v)}`);
  if (toll > 0) named.unshift(`starving on the way there ${signed(-toll)}`);
  if (named.length === 0) return `${signed(rest)}, with no sense standing out`;
  return `${listText([...named, `${signed(rest)} from its baseline and other senses`])}`;
}

/** What a berry has done to the villager so far, e.g. "So far: ill after 3 of 4 portions". */
export function berryRecord(eaten: { portions: number; ill: number }, mealsSeen = 0, told = 0, failedSeen = 0): string {
  if (eaten.portions === 0) {
    const from = [
      mealsSeen > 0 && `learned from ${mealsSeen === 1 ? "a neighbour's meal" : `${mealsSeen} neighbours' meals`}`,
      failedSeen > 0 && `saw ${plural(failedSeen, 'trip', 'trips')} fail`,
      told > 0 && `told about ${told === 1 ? 'once' : `${told} times`}`,
    ].filter((x) => x !== false);
    return from.length > 0 ? `Not eaten yet; ${listText(from)}` : 'Not eaten yet';
  }
  if (eaten.ill === 0) return `So far: ${plural(eaten.portions, 'portion', 'portions')}, never ill`;
  return `So far: ill after ${eaten.ill} of ${plural(eaten.portions, 'portion', 'portions')}`;
}

/** What it knows of food in the granary, of a food drop or of fish: the meals it had there, or those it saw or was told of. */
export function mealRecord(own: number, mealsSeen: number, failedSeen: number, told = 0): string {
  if (own > 0) return `Went there ${own === 1 ? 'once' : `${own} times`}`;
  return berryRecord({ portions: 0, ill: 0 }, mealsSeen, told, failedSeen).replace('Not eaten', 'Not tried');
}

/** What it knows searching from: its own searches, or else those it saw neighbours make. */
export function searchRecord(own: number, found: number, failed: number): string {
  if (own > 0) return `Tried ${own} ${own === 1 ? 'time' : 'times'}`;
  if (found + failed === 0) return 'Not tried yet';
  return `Not tried yet; saw ${plural(found + failed, 'search', 'searches')}, ${failed} for nothing`;
}

/** What it reckons a long walk would cost it, behind the value that was taken off. */
export function tollText(toll = 0): string {
  return toll > 0 ? ` (${signed(-toll)} for starving on the way there)` : '';
}

/** The last food choice, from the values it was made with: what was chosen and why, then the context. */
export function choiceText(name: string, d: ForageDecision): { main: string; context: string } {
  const left = leftGrainText(name, d.grain);
  const hunger = `Hunger ${Math.round(d.hunger)}, ${knownText(d.valid)}.${left ? ` ${left}` : ''}`;
  if (d.valid.length === 1) {
    return {
      main: `Searched for new food: ${name} knew of no bush to try, so there was nothing to choose between and nothing to learn.`,
      context: hunger,
    };
  }
  const values = `Values then: ${d.valid.map((a) => `${ACTION_LABELS[a].toLowerCase()} ${signed(d.values[a])}${tollText(d.tolls?.[a])}`).join(', ')}.`;
  const made = d.parts ? ` ${ACTION_LABELS[d.action]} came from ${partsText(d.parts, d.tolls?.[d.action])}.` : '';
  let main: string;
  if (d.random) {
    main = `Made a random try: ${CHOICE_NAMES[d.action]}. ${Math.round(RANDOM_TRY_CHANCE * 100)}% of choices are random, so other options keep getting tested.`;
  } else {
    const best = d.values[d.action];
    const tied = d.valid.filter((a) => d.values[a] === best).length > 1;
    main = tied
      ? `Chose ${CHOICE_NAMES[d.action]}: tied for the highest value, picked at random.`
      : `Chose ${CHOICE_NAMES[d.action]}, the highest value.`;
  }
  return { main, context: `${hunger} ${values}${made}` };
}

function hungerChange(reduced: number): string {
  const r = Math.round(reduced);
  if (r === 0) return 'hunger unchanged';
  return r > 0 ? `hunger −${r}` : `hunger +${-r}`;
}

/** What one learning update measured (`detail`) and how the value moved (`headline`). */
export function updateText(
  u: LearningUpdate,
  nameOf: (id: number) => string = () => 'a neighbour',
): { headline: string; detail: string } {
  const headline = `${ACTION_LABELS[u.action]}: ${signed(u.before)} → ${signed(u.after)}`;
  const measured = `${hungerChange(u.hungerReduced)}${u.healthLost > 0 ? `, health −${Math.round(u.healthLost)}` : ''}${u.sickness > 0 ? `, sickness +${Math.round(u.sickness)}` : ''}, reward ${signed(u.reward)}${u.ahead === null ? '' : `, and ${signed(u.ahead)} for the best it could still do`}`;
  const portions = plural(u.portions, 'portion', 'portions');
  if (u.source === 'neighbour') {
    const who = u.neighbourId === null ? 'a neighbour' : nameOf(u.neighbourId);
    const of = u.action === 'explore' ? '' : ` of ${OPTION_NAMES[u.action]}`;
    const seenWhat =
      u.outcome === 'failed'
        ? `Saw ${who} ${u.action === 'explore' ? 'search for food and find nothing' : u.action === 'fish' ? 'go fishing and catch nothing' : `go for ${OPTION_NAMES[u.action]} and find none`} (−1 for a wasted trip)`
        : u.outcome === 'died'
          ? `Saw ${who} die after eating ${portions}${of}`
          : u.sickness > 0
            ? `Saw ${who} fall ill after eating ${portions}${of}`
            : `Saw ${who} eat ${portions}${of} without falling ill`;
    return { headline, detail: `${seenWhat} (${measured}).` };
  }
  let what: string;
  switch (u.outcome) {
    case 'ate':
      what = u.action === 'explore' ? `Found new food and ate ${portions}` : `Ate ${portions}`;
      break;
    case 'failed':
      what =
        u.action === 'explore'
          ? 'Found no new food (−1 for a wasted trip)'
          : `${u.action === 'fish' ? 'Caught nothing' : 'The food was gone'} (−1 for a wasted trip)`;
      break;
    case 'died':
      what = 'Died before it was over';
      break;
  }
  return { headline, detail: `${what} (${measured}).` };
}

/** Whether another portion of a berry was worth it: what it expected of it, and what it did. */
export function portionText(name: string, c: PortionChoice): string {
  const worth = `At hunger ${Math.round(c.hunger)}, another portion of ${foodName(c.food)} was worth ${signed(c.gain)} points against its hunger`;
  if (c.cost < NOTABLE_PART) return `${worth}, and ${name} expected no harm from it. It ate on.`;
  return `${worth}, and the illness it might bring on ${signed(-c.cost)}. It ${c.ate ? 'ate on' : 'left the rest'}.`;
}

const percent = (x: number) => `${Math.round(x * 100)}%`;

/** How long ago, in words: "just before", "0.5 days before". */
function daysBefore(ticks: number): string {
  const days = ticks / TICKS_PER_DAY;
  return days < 0.05 ? 'just before' : `${days.toFixed(1)} days before`;
}

/** The last bush or pool it set out for: what it had seen there, the chance it expected, and how the trip ended. */
export function bushText(name: string, b: BushChoice, onItsWay: boolean): string {
  const fish = b.food === 'fish';
  const seen =
    b.portionsSeen > 0
      ? fish
        ? `${b.portionsSeen} of them`
        : plural(b.portionsSeen, 'portion', 'portions')
      : 'nothing';
  const nearer =
    b.nearer === null
      ? ''
      : ` It went past a nearer ${fish ? 'pool' : 'bush'}, where it expected ${percent(b.nearer)}.`;
  const end =
    b.ate === true
      ? 'It ate there.'
      : b.ate === false
        ? fish
          ? 'It caught nothing.'
          : 'The bush turned out to be empty.'
        : onItsWay
          ? 'It is on its way.'
          : 'It broke off the trip.';
  return `${name} set out for ${foodName(b.food)} ${REGIONS[b.region].phrase}, where it had seen ${seen} ${daysBefore(b.age)}. It expected a ${percent(b.chance)} chance of eating there.${nearer} ${end}`;
}

/** What it has learned of trips to one berry's bushes, or to fish, from its own weights; null before the first trip it learned from. */
export function bushSenseText(food: WildFood, s: BushSense): string | null {
  if (s.own + s.seen === 0) return null;
  const room = roomFor(food);
  const chances = (portions: number) =>
    `${percent(bushChance(s, portions, 0, room))}, or ${percent(bushChance(s, portions, 2 * TICKS_PER_DAY, room))} two days later`;
  const [place, left] = food === 'fish' ? ['pool', 'fish'] : ['bush', 'portions'];
  return `${ACTION_LABELS[food]}: at a full ${place} it expects to eat ${chances(room)}; with ${room / 4} ${left} left, ${chances(room / 4)}. Learned from ${plural(s.own, 'trip', 'trips')} of its own and ${s.seen} it saw.`;
}

// ── The challenges ────────────────────────────────────────────────────────────

/** One intervention, e.g. "Day 12 · Food drop in the village". */
export function interventionText(entry: LoggedCommand, terrain: Terrain): string {
  const when = `Day ${dayOf(entry.tick)}`;
  switch (entry.command.type) {
    case 'placeFood':
      return `${when} · Food drop ${placePhrase(terrain, entry.command.cell)}`;
    case 'rainBurst':
      return `${when} · Rain burst`;
    case 'thaw':
      return `${when} · Thaw`;
    case 'setWeather':
      return `${when} · ${entry.command.weather === 'drought' ? 'Drought' : 'Rain'}`;
    case 'addVillager':
      return `${when} · ${entry.command.name.trim()} joined`;
    case 'storm':
      return `${when} · Storm`;
  }
}

/** The challenge's weather in words, from the schedule and any rain burst or thaw. */
export function challengeWeatherText(tick: number, challenge: ChallengeState): string {
  const winter = challenge.kind === 'winter';
  if (challenge.burstUntilTick !== null && tick < challenge.burstUntilTick) {
    const days = (challenge.burstUntilTick - tick) / TICKS_PER_DAY;
    const left = `${days.toFixed(1)} more ${days > 1.05 ? 'days' : 'day'}`;
    return winter ? `Thaw · like spring for ${left}` : `Rain burst · full regrowth for ${left}`;
  }
  if (winter && tick >= challengeEndTick('winter')) return 'Spring has come';
  if (winter)
    return tick < SEASON_DAYS * TICKS_PER_DAY
      ? `Winter from day ${SEASON_DAYS + 1}`
      : `Winter until the end of day ${CHALLENGES.winter.days}`;
  if (tick < DROUGHT_START_TICK) return `Normal rainfall · drought from day ${dayOf(DROUGHT_START_TICK)}`;
  if (tick < DROUGHT_END_TICK) return `Drought until the end of day ${dayOf(DROUGHT_END_TICK - 1)}`;
  return 'The rain is back · full regrowth';
}

export function lossesText(losses: Record<DeathCause, number>): string {
  const parts = DEATH_CAUSES.filter((c) => losses[c] > 0).map((c) => `${losses[c]} to ${c}`);
  return parts.length ? parts.join(', ') : 'none';
}

/** The children born during a challenge, e.g. "2, 1 of them alive. Only those it began with count." Null if there are none. */
export function bornSinceText({
  total,
  alive,
  survivors,
}: Pick<WorldStats, 'total' | 'alive' | 'survivors'>): string | null {
  const born = total - VILLAGER_COUNT;
  if (born === 0) return null;
  const living = alive - survivors;
  const now =
    living === born
      ? born === 1
        ? 'alive'
        : 'all alive'
      : living === 0
        ? born === 1
          ? 'dead'
          : 'none of them alive'
        : `${living} of them alive`;
  return `${born}, ${now}. Only those it began with count.`;
}

export const SEASON_NAMES: Record<Season, string> = {
  spring: 'Spring',
  summer: 'Summer',
  autumn: 'Autumn',
  winter: 'Winter',
};

/** What the time of year does to food: growth against a normal summer's. */
export function seasonText({ berries, grain }: WorldStats['seasonGrowth']): string {
  const rate = (x: number) => `${Math.round(x * 100)}%`;
  if (berries === 1 && grain === 1) return 'berries and grain grow at the full rate';
  return `berries grow at ${rate(berries)} of the summer rate, ${grain === 0 ? 'grain not at all' : `grain at ${rate(grain)}`}`;
}
