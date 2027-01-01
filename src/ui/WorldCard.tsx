import { Fragment, type ReactNode } from 'react';
import {
  CHALLENGES,
  ENGINE_VERSION,
  GATHERED_DAYS,
  GATHERED_REACH,
  MAX_CREATED_VILLAGERS,
  SEASON_DAYS,
  TICKS_PER_DAY,
  VILLAGER_COUNT,
  type Founding,
  type Season,
  type Sky,
  type VillageStats,
} from '../sim';
import { CLOTHING, HAIR, LAND_COLOURS } from '../scene/palette';
import { SHEET_MAX_WIDTH } from '../scene/views';
import { useAppStore } from '../state/store';
import { Alert } from './Alert';
import { HowItLearnsButton } from './HowItLearns';
import {
  agesText,
  challengeWeatherText,
  fieldsText,
  dayOf,
  herbText,
  landText,
  plantingText,
  plural,
  SEASON_NAMES,
  seasonText,
} from './describe';
import { descentText, familiesOf, fullName } from './family';
import { CHALLENGE_KINDS, CHALLENGE_TEXT } from './challenges';
import {
  BackIcon,
  BerriesIcon,
  CalendarIcon,
  ChevronIcon,
  BridgeIcon,
  ChronicleIcon,
  CompareIcon,
  CrateIcon,
  FamilyIcon,
  FireIcon,
  FishIcon,
  FlowerIcon,
  FoodIcon,
  GlobeIcon,
  GranaryIcon,
  GraveIcon,
  HerbIcon,
  HouseIcon,
  IllIcon,
  LandIcon,
  LeafIcon,
  LearnedIcon,
  NewPersonIcon,
  PeopleIcon,
  RainIcon,
  RestartIcon,
  SavedIcon,
  SnowIcon,
  SproutIcon,
  StormIcon,
  SunIcon,
  TentIcon,
  VillageIcon,
} from './icons';
import { dailyLabel, dailySeed, resultText } from './runs';
import { randomSeed } from './seeds';
import { rulesText } from './villageText';

const SEASON_ICONS: Record<Season, ReactNode> = {
  spring: <SproutIcon />,
  summer: <FlowerIcon />,
  autumn: <LeafIcon />,
  winter: <SnowIcon />,
};

/** What the sky is doing to people now, and for how long. Null under clear skies. */
function skyAlert(kind: Sky, untilTick: number, tick: number, wintry: boolean) {
  const left = Math.max(0, (untilTick - tick) / TICKS_PER_DAY);
  const days = `${left.toFixed(1)} ${left.toFixed(1) === '1.0' ? 'day' : 'days'}`;
  switch (kind) {
    case 'clear':
      return null;
    case 'clouds':
      return { tone: 'warn', icon: <StormIcon />, title: `Storm in ${days}`, text: 'Clouds are gathering.' } as const;
    case 'storm':
      return {
        tone: 'bad',
        icon: <StormIcon />,
        title: wintry ? 'Snowstorm' : 'Storm',
        text: `${days} left. Tents tear, and anyone outside gets cold.`,
      } as const;
    case 'cold':
      return {
        tone: 'cold',
        icon: <SnowIcon />,
        title: 'Cold spell',
        text: `${days} left. It is warmer inside.`,
      } as const;
  }
}

/** One of the things the village fills or builds: how far it is. The words say it all, so the bar is for the eye only. */
function Progress({
  name,
  icon,
  note,
  value,
  max,
  unit,
  testId,
}: {
  name: string;
  icon: ReactNode;
  note?: string;
  value: number;
  max: number;
  unit: string;
  testId: string;
}) {
  return (
    <li className={note} data-testid={testId}>
      {icon}
      <p>
        <span>
          {name}
          {note && <span className="muted"> {note}</span>}
        </span>{' '}
        <span className="amount">
          {value} of {max} {unit}
        </span>
      </p>
      <div className="bar" aria-hidden="true">
        <div className="fill" style={{ width: `${(value / max) * 100}%` }} />
      </div>
    </li>
  );
}

/** Who founded a village: the first settlers, or people whose panel a click opens. */
function FoundedBy({ founding: { tick, by, coming } }: { founding: Founding }) {
  const world = useAppStore((s) => s.world)!;
  const select = useAppStore((s) => s.select);
  if (tick === 0) return `On day 1, by the first ${by.length} settlers`;
  const families = familiesOf(world.villagers, world.seed);
  const who: ReactNode[] = by.flatMap((id) => {
    const person = world.villagers[id];
    if (!person) return [];
    return [
      <button key={id} type="button" className="link" onClick={() => select(id)}>
        {fullName(person, families)}
      </button>,
    ];
  });
  if (coming > 0) who.push(`${coming} more on their way there`);
  return (
    <>
      On day {dayOf(tick)}, by{' '}
      {who.map((one, k) => (
        <Fragment key={k}>
          {k > 0 && (k === who.length - 1 ? ' and ' : ', ')}
          {one}
        </Fragment>
      ))}
    </>
  );
}

/** What a village has built and laid in. */
function Stores({ granary, campfire, plots, bridge }: Pick<VillageStats, 'granary' | 'campfire' | 'plots' | 'bridge'>) {
  return (
    <ul className="progress-list">
      <Progress
        name="Granary"
        icon={<GranaryIcon />}
        value={granary.built ? granary.grain : granary.wood}
        max={granary.built ? granary.capacity : granary.woodNeeded}
        unit={granary.built ? 'grain' : 'logs'}
        testId="granary"
      />
      <Progress
        name="Campfire"
        icon={<FireIcon />}
        note={campfire.burning ? 'burning' : ''}
        value={Math.floor(campfire.wood)}
        max={campfire.capacity}
        unit="firewood"
        testId="campfire"
      />
      <Progress
        name="Cottages"
        icon={<HouseIcon />}
        value={plots.filter((p) => p.built).length}
        max={plots.length}
        unit="built"
        testId="cottages"
      />
      {bridge && (
        <Progress
          name="New bridge"
          icon={<BridgeIcon />}
          value={bridge.wood}
          max={bridge.woodNeeded}
          unit="logs"
          testId="bridge"
        />
      )}
    </ul>
  );
}

/** The land that a village lives from, or that each of them does, and the button that shows it on the map. Nothing before there is any. */
function LivesFrom({ village }: { village: number | null }) {
  const villages = useAppStore((s) => s.stats!.villages);
  const landShown = useAppStore((s) => s.landShown);
  const wide = useAppStore((s) => s.world!.terrain.wilds.length > 0);
  const flyTo = useAppStore((s) => s.flyTo);
  const toggle = () => {
    useAppStore.setState({ landShown: !landShown });
    // On phones the card of a village hides the map; that of the whole valley leaves room.
    if (!landShown && wide && window.innerWidth <= SHEET_MAX_WIDTH) flyTo('valley');
  };
  if (!landShown && villages.every((v) => v.land.share === 0)) return null;
  return (
    <div className="lives-from" data-testid="land">
      <p>
        {landShown && village !== null ? (
          <i className="land-dot" style={{ background: LAND_COLOURS[village] }} aria-hidden="true" />
        ) : (
          <LandIcon />
        )}
        <span>{village === null ? 'The land each village lives from' : landText(villages[village]!)}</span>
        <button type="button" className="link small" onClick={toggle}>
          {landShown ? 'Hide' : 'Show'}
          <span className="visually-hidden"> the land each village lives from on the map</span>
        </button>
      </p>
      {landShown && (
        <p className="muted">
          Up to {GATHERED_REACH} cells from where its people gathered something at least twice in the last{' '}
          {GATHERED_DAYS} days. They don’t know of it, and it keeps nobody out.
        </p>
      )}
    </div>
  );
}

/** One item of a strip: an icon and a few words, set apart from the next by a line. */
function Item({
  icon,
  kind,
  testId,
  children,
}: {
  icon: ReactNode;
  /** Colours the icon of what comes in colours. */
  kind?: 'amber' | 'violet';
  testId: string;
  children: ReactNode;
}) {
  return (
    <li className={kind} data-testid={testId}>
      {icon} <span>{children}</span>
    </li>
  );
}

function percent(fraction: number): string {
  return `${Math.round(fraction * 100)}%`;
}

/** Upper left: place name, goal and real counts straight from the simulation, of the village the camera is on. */
export function WorldCard() {
  const stats = useAppStore((s) => s.stats);
  const world = useAppStore((s) => s.world);
  const challenge = useAppStore((s) => s.challenge);
  const tick = useAppStore((s) => s.tick);
  const startWorld = useAppStore((s) => s.startWorld);
  const startExperiment = useAppStore((s) => s.startExperiment);
  const setCreateVillagerOpen = useAppStore((s) => s.setCreateVillagerOpen);
  const follow = useAppStore((s) => s.follow);
  const watching = useAppStore((s) => s.watching);
  const village = useAppStore((s) => s.village);
  const rulesChanged = useAppStore((s) => s.rulesChanged);
  const takenOver = useAppStore((s) => s.takenOver);
  const setSavedVillagesOpen = useAppStore((s) => s.setSavedVillagesOpen);
  const setChronicleOpen = useAppStore((s) => s.setChronicleOpen);
  const bests = useAppStore((s) => s.bests);
  const shownVillage = useAppStore((s) => s.shownVillage);
  const zoomedOut = useAppStore((s) => s.zoomedOut);
  const foundings = useAppStore((s) => s.foundings);
  if (!stats || !world) return null;
  // Of several villages, the one the camera is on; or, seen from far off, none of them but the whole valley.
  const several = stats.villages.length > 1;
  const shown = several && zoomedOut ? null : (stats.villages[several ? shownVillage : 0] ?? stats.villages[0]!);
  const figures = several && shown ? { ...shown, alive: shown.people.length } : stats;
  const daily = dailyLabel(world.seed);
  const best = bests.find((b) => b.seed === world.seed && b.challenge === challenge?.kind);
  const rules = challenge && CHALLENGES[challenge.kind];
  const yours = world.villagers.filter((v) => v.created);
  const { regrowth } = stats;
  const { food, housed, ages } = figures;
  const lost = stats.total - stats.alive;
  const drought = stats.weather === 'drought';
  const regrowthText = `Regrowth: amber ${percent(regrowth.amber)}, violet ${percent(regrowth.violet)}.`;
  const wintry = stats.season === 'winter' && stats.thaw === 0;
  const sky = skyAlert(stats.sky.kind, stats.sky.untilTick, tick, wintry);
  const seasonDay = Math.floor(stats.yearDay % SEASON_DAYS) + 1;
  // The Long Dry is played entirely in summer.
  const seasons = challenge?.kind !== 'longDry';
  const { herbs } = stats;
  const planting = plantingText(shown ? [shown] : stats.villages);
  const founding = shown && foundings[stats.villages.indexOf(shown)];
  const people = (shown ? [shown] : stats.villages).flatMap((v) => v.people);
  const deserted = stats.villages.filter((v) => v.people.length === 0).length;
  const title = challenge ? CHALLENGE_TEXT[challenge.kind].name : (village?.name ?? 'The village');
  const name = several ? (shown?.name ?? 'The whole valley') : title;
  const rulesLived = village && rulesText(village.rules);

  return (
    <section className={zoomedOut ? 'world-card panel far' : 'world-card panel'} aria-label={`${name} status`}>
      <div className="village-name">
        <VillageIcon />
        <h2>{name}</h2>
      </div>
      {challenge && (daily || watching) && (
        <p className="run-kind" data-testid="run-kind">
          {[watching && 'Watching a shared run', daily && `World of the day · ${daily}`].filter(Boolean).join(' · ')}
        </p>
      )}
      {takenOver && village && (
        <div className="save-note" role="alert" data-testid="taken-over">
          <p>
            <strong>No longer saved here.</strong> {title} was opened in another tab.
          </p>
          <button type="button" className="link small" onClick={() => startWorld({ kind: 'saved', id: village.id })}>
            Go on from there
          </button>
        </div>
      )}
      {rulesChanged.length > 0 && (
        <div className="save-note" role="status" data-testid="rules-changed">
          <p>
            <strong>The rules changed since you last played here.</strong> {rulesChanged.join(' ')}
          </p>
          <button type="button" className="link small" onClick={() => useAppStore.setState({ rulesChanged: [] })}>
            Got it
          </button>
        </div>
      )}
      {watching && watching.version !== ENGINE_VERSION && (
        <p className="notice">It was played with an older version of the rules, so this replay may not match it.</p>
      )}
      {challenge && !watching && best && (
        <p className="notice" data-testid="best">
          Your best here: {resultText(best)}.
        </p>
      )}
      {rules && (
        <p className="goal" data-testid="goal">
          Keep {rules.survivorsNeeded} of {VILLAGER_COUNT} alive through day {rules.days}.{' '}
          <span className="muted">
            Day {Math.min(dayOf(tick), rules.days)} of {rules.days}
            {stats.survivors < stats.alive && ` · ${stats.survivors} left, and children born since, who don’t count`}
          </span>
        </p>
      )}
      <ul className="strip">
        <Item icon={<PeopleIcon />} testId="population">
          {plural(figures.alive, 'person', 'people')}
        </Item>
        {!shown && (
          <Item icon={<HouseIcon />} testId="villages">
            {stats.villages.length} villages{deserted > 0 && `, ${deserted} empty`}
          </Item>
        )}
        <Item icon={<IllIcon />} testId="sick-count">
          {figures.sick} ill
        </Item>
      </ul>
      <ul className="strip">
        <Item icon={<BerriesIcon />} kind="amber" testId="amber">
          {food.amber} amber
        </Item>
        <Item icon={<BerriesIcon />} kind="violet" testId="violet">
          {food.violet} violet
        </Item>
        <Item icon={<FishIcon />} testId="fish">
          {food.fish} fish
        </Item>
      </ul>
      {stats.alive === 0 && !challenge && (
        <Alert tone="bad" icon={<GraveIcon />} title="Nobody is left" testId="nobody-left">
          All {stats.total} people who lived here have died.{' '}
          <button type="button" className="link small" onClick={() => useAppStore.getState().readEnding()}>
            Read how it ended
          </button>{' '}
          <button type="button" className="link small" onClick={() => useAppStore.getState().meetVillager()}>
            Look up one of them
          </button>
        </Alert>
      )}
      {drought && (
        <Alert
          tone="warn"
          icon={<SunIcon />}
          title={challenge ? challengeWeatherText(tick, challenge) : 'Drought'}
          testId="weather"
        >
          {regrowthText}
        </Alert>
      )}
      {sky && (
        <Alert tone={sky.tone} icon={sky.icon} title={sky.title} testId="sky">
          {sky.text}
        </Alert>
      )}
      <ul className="strip quiet">
        {seasons && (
          <Item icon={SEASON_ICONS[stats.season]} testId="season">
            {SEASON_NAMES[stats.season]}, day {seasonDay}
          </Item>
        )}
        {challenge && !drought && (
          <Item icon={seasons ? <SnowIcon /> : <RainIcon />} testId="weather">
            {challengeWeatherText(tick, challenge)}
          </Item>
        )}
        {!sky && !challenge && (
          <Item icon={<SunIcon />} testId="sky">
            {wintry ? 'Clear, but chilly' : 'Clear skies'}
          </Item>
        )}
        {figures === stats && lost > 0 && (
          <Item icon={<GraveIcon />} testId="lost">
            {lost} lost{stats.unburied > 0 && `, ${stats.unburied} unburied`}
          </Item>
        )}
        {food.drop > 0 && (
          <Item icon={<CrateIcon />} testId="dropped">
            {plural(food.drop, 'portion', 'portions')} dropped
          </Item>
        )}
      </ul>
      {several && shown?.people.length === 0 && <p className="village-shown">Nobody lives here any more.</p>}
      {shown && <Stores {...shown} />}
      <LivesFrom village={shown && stats.villages.indexOf(shown)} />
      {yours.length > 0 && (
        <div className="your-villagers" role="group" aria-label="Your villagers">
          <span className="muted">Yours</span>
          {yours.map((v) => (
            <button
              key={v.id}
              type="button"
              className="chip"
              aria-label={`Find ${v.name}`}
              onClick={() => follow(v.id)}
            >
              <span className="looks-badge" aria-hidden="true">
                <span style={{ background: HAIR[v.hair] }} />
                <span style={{ background: CLOTHING[v.clothing] }} />
              </span>
              {v.name}
            </button>
          ))}
        </div>
      )}
      <details className="more">
        <summary>
          More about the {shown ? 'village' : 'valley'} <ChevronIcon />
        </summary>
        <dl>
          {seasons && (
            <>
              <dt>
                <SproutIcon /> Season
              </dt>
              <dd data-testid="growth">
                Day {seasonDay} of {SEASON_DAYS}: {seasonText(stats.seasonGrowth)}
              </dd>
            </>
          )}
          {!challenge && !drought && (
            <>
              <dt>
                <RainIcon /> Rain
              </dt>
              <dd data-testid="weather">Normal rainfall</dd>
            </>
          )}
          <dt>
            <PeopleIcon /> Ages
          </dt>
          <dd data-testid="ages">{figures.alive > 0 ? agesText(ages) : 'Nobody is left'}</dd>
          <dt>
            <FoodIcon /> Fields
          </dt>
          <dd data-testid="fields">{fieldsText(shown ? [shown] : stats.villages)}</dd>
          {planting && (
            <>
              <dt>
                <FoodIcon /> Planted
              </dt>
              <dd data-testid="planting">{planting}</dd>
            </>
          )}
          <dt>
            <TentIcon /> Homes
          </dt>
          <dd data-testid="housing">
            {housed.tent} in tents, {housed.cottage} in cottages
            {housed.noBed > 0 && `, ${housed.noBed} without a bed of their own`}
          </dd>
          {founding && (
            <>
              <dt>
                <ChronicleIcon /> Founded
              </dt>
              <dd data-testid="founded">
                <FoundedBy founding={founding} />
              </dd>
            </>
          )}
          <dt>
            <FamilyIcon /> Descent
          </dt>
          <dd data-testid="descent">{descentText(people, world.villagers, familiesOf(world.villagers, world.seed))}</dd>
          {(herbs.found || herbs.useless.length > 0) && (
            <>
              <dt>
                <HerbIcon /> Herbs
              </dt>
              <dd data-testid="herbs">
                {herbText(
                  { ...herbs, know: figures.herbs.know },
                  figures.alive,
                  (id) => world.villagers[id]?.name ?? 'someone',
                )}
              </dd>
            </>
          )}
          {rulesLived && (
            <>
              <dt>
                <CalendarIcon /> Rules
              </dt>
              <dd data-testid="rules">{rulesLived}</dd>
            </>
          )}
        </dl>
        <p className="muted">
          Villagers learn what to do from what happens to them and to neighbours they see, and tell each other.
        </p>
      </details>
      <div className="world-actions">
        {/* Keyed apart, or a button that was pressed becomes another one and keeps the focus: Space would press that. */}
        {challenge ? (
          <Fragment key="challenge">
            <button
              type="button"
              className={watching ? 'primary small' : 'link'}
              onClick={() => startWorld({ kind: 'new', seed: world.seed, mode: challenge.kind })}
            >
              {!watching && <RestartIcon />} {watching ? 'Play this world yourself' : 'Restart'}
            </button>
            <button
              type="button"
              className="link"
              onClick={() => startWorld({ kind: 'latest', mode: 'sandbox', seed: null, fresh: world.seed })}
            >
              <BackIcon /> Back to the sandbox
            </button>
          </Fragment>
        ) : (
          <Fragment key="sandbox">
            <div className="challenge-buttons" role="group" aria-labelledby="challenges-heading">
              <h3 id="challenges-heading">Challenges</h3>
              {CHALLENGE_KINDS.map((kind) => (
                <button
                  key={kind}
                  type="button"
                  aria-label={`Play ${CHALLENGE_TEXT[kind].name}`}
                  onClick={() => startWorld({ kind: 'new', seed: world.seed, mode: kind })}
                >
                  {kind === 'winter' ? <SnowIcon /> : <SunIcon />} {CHALLENGE_TEXT[kind].name}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="link"
              title="The Long Dry on a world everyone shares today"
              onClick={() => startWorld({ kind: 'new', seed: dailySeed(new Date()), mode: 'longDry' })}
            >
              <CalendarIcon /> World of the day
            </button>
            {yours.length < MAX_CREATED_VILLAGERS && (
              <button type="button" className="link" onClick={() => setCreateVillagerOpen(true)}>
                <NewPersonIcon /> Create a villager
              </button>
            )}
            <button
              type="button"
              className="link"
              onClick={() => startWorld({ kind: 'new', seed: randomSeed(), mode: 'sandbox' })}
            >
              <GlobeIcon /> New world
            </button>
            <button type="button" className="link" onClick={() => setSavedVillagesOpen(true)}>
              <SavedIcon /> Saved villages
            </button>
          </Fragment>
        )}
        <button type="button" className="link" onClick={() => setChronicleOpen(true)}>
          <ChronicleIcon /> Chronicle
        </button>
        {/* Phones have no tabs, so Compare worlds is here too. */}
        <button type="button" className="link phone-only" onClick={startExperiment}>
          <CompareIcon /> Compare worlds
        </button>
        <HowItLearnsButton className="link" icon={<LearnedIcon />} />
      </div>
    </section>
  );
}
