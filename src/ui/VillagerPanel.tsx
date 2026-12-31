import { useState, type KeyboardEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { isBaby, isSerious, stageOf, TORN_TENT, vigour, yearsOld, type IllnessCause, type Job } from '../sim';
import { useAppStore } from '../state/store';
import { ActivityPlan, LastChoice, MovePlan, WorldFacts } from './ActivityPlan';
import { Alert } from './Alert';
import { Biography } from './Biography';
import {
  ageText,
  babyText,
  dayOf,
  epitaph,
  eventText,
  familyText,
  legacyText,
  mainWorkText,
  personalityText,
  resemblanceText,
  taskText,
  vigourText,
} from './describe';
import { dayId, Diary } from './Diary';
import {
  BerriesIcon,
  CloseIcon,
  CompanyIcon,
  DiaryIcon,
  EnergyIcon,
  FamilyIcon,
  FireIcon,
  FollowIcon,
  FoodIcon,
  HealthIcon,
  HerbIcon,
  HouseIcon,
  HungerIcon,
  IllIcon,
  LearnedIcon,
  OverviewIcon,
  WhyIcon,
  WorkIcon,
} from './icons';
import { traitEffects } from './CreateVillager';
import { orDead, TiesSection, tiesOf } from './Ties';
import { asFriend, companionText, lossText, shunsText, tiesText } from './tieText';
import { familiesOf, fullName } from './family';
import { FamilySection } from './FamilySection';
import { FoodChoices, LearnedPreferences } from './LearnedPreferences';
import { VillagerPicker } from './VillagerPicker';
import { WorkSection } from './WorkSection';

const JOB_ICONS: Record<Job, () => ReactNode> = {
  building: WorkIcon,
  farming: FoodIcon,
  healing: HerbIcon,
  foraging: BerriesIcon,
};

const TABS = [
  ['overview', 'Overview', OverviewIcon],
  ['life', 'Life', DiaryIcon],
  ['family', 'Family', FamilyIcon],
  ['work', 'Work', WorkIcon],
  ['why', 'Why', WhyIcon],
  ['learned', 'Learned', LearnedIcon],
] as const;
type Tab = (typeof TABS)[number][0];
const tabId = (tab: Tab) => `villager-tab-${tab}`;
const PANEL_ID = 'villager-tab-panel';
const DIARY_ID = 'villager-diary';

const TRAIT_LABELS = [
  ['curiosity', 'Curiosity'],
  ['stamina', 'Stamina'],
  ['sociability', 'Sociability'],
  ['restfulness', 'Restfulness'],
  ['strength', 'Strength'],
  ['intelligence', 'Intelligence'],
] as const;

const ILLNESS_CAUSES: Record<IllnessCause, string> = {
  food: 'from bad berries',
  cold: 'from the cold',
  body: 'from a body left unburied',
  person: 'caught from somebody it was with',
};

function Need({ label, icon, value, invert }: { label: string; icon: ReactNode; value: number; invert?: boolean }) {
  const level = invert ? 100 - value : value;
  const tone = level < 25 ? 'bad' : level < 50 ? 'warn' : 'good';
  return (
    <div className="need">
      <span className="need-name">
        {icon} {label}
      </span>
      <div
        className="bar"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(value)}
      >
        <div className={`fill ${tone}`} style={{ width: `${value}%` }} />
      </div>
      <span className="value">{Math.round(value)}</span>
    </div>
  );
}

/** The panel's tabs: left and right arrows, Home and End move between them, as in any tab list. */
function PanelTabs({
  tabs,
  tab,
  onChange,
}: {
  tabs: readonly (typeof TABS)[number][];
  tab: Tab;
  onChange: (tab: Tab) => void;
}) {
  const onKeyDown = (event: KeyboardEvent) => {
    const at = tabs.findIndex(([t]) => t === tab);
    const last = tabs.length - 1;
    const to = {
      ArrowRight: at === last ? 0 : at + 1,
      ArrowLeft: at === 0 ? last : at - 1,
      Home: 0,
      End: last,
    }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    // The arrow keys also move a food drop.
    event.stopPropagation();
    onChange(tabs[to]![0]);
  };
  return (
    <div className="panel-tabs" role="tablist" aria-label="About this villager" onKeyDown={onKeyDown}>
      {tabs.map(([t, label, TabIcon]) => (
        <button
          key={t}
          type="button"
          role="tab"
          id={tabId(t)}
          aria-selected={t === tab}
          aria-controls={PANEL_ID}
          tabIndex={t === tab ? 0 : -1}
          onClick={() => onChange(t)}
        >
          <TabIcon />
          {label}
        </button>
      ))}
    </div>
  );
}

export function VillagerPanel() {
  // Stays when another villager is shown, so the same thing can be compared between them.
  const [chosenTab, setTab] = useState<Tab>('overview');
  const world = useAppStore((s) => s.world);
  const patches = useAppStore((s) => s.ground?.patches);
  const selectedId = useAppStore((s) => s.selectedId);
  const detail = useAppStore((s) => s.selected);
  const following = useAppStore((s) => s.following);
  const select = useAppStore((s) => s.select);
  const setFollowing = useAppStore((s) => s.setFollowing);
  const meetVillager = useAppStore((s) => s.meetVillager);
  const tick = useAppStore((s) => s.tick);
  const yearDay = useAppStore((s) => s.stats?.yearDay);
  if (!world || selectedId === null) return null;
  const info = world.villagers[selectedId];
  if (!info) return null;

  // Of the buried only the life is kept, not what they last weighed.
  const inLife = detail && !detail.buried ? detail : null;
  const living = inLife?.alive ?? false;
  // A baby has done and decided nothing yet.
  const baby = detail?.alive === true && isBaby(info, tick);
  const tabs = baby
    ? TABS.filter(([t]) => t === 'overview' || t === 'life' || t === 'family')
    : detail?.buried
      ? TABS.filter(([t]) => t !== 'why')
      : TABS;
  const tab = tabs.some(([t]) => t === chosenTab) ? chosenTab : 'overview';

  const home = inLife?.home;
  const homeText = !home
    ? null
    : home.kind === 'cottage'
      ? 'Lives in a cottage.'
      : `Lives in a tent${home.condition < TORN_TENT ? ', torn by storms' : home.condition < 1 ? ', a little worn' : ''}.`;

  const years = inLife?.alive ? yearsOld(info, tick) : null;
  // The effects of its traits are those it has now: a child and the old have less strength.
  const traits = { ...info.traits, strength: info.traits.strength * (years === null ? 1 : vigour(years)) };
  const weaker = years === null ? null : vigourText(years);

  const job = detail?.mainWork.job ?? null;
  const JobIcon = job ? JOB_ICONS[job] : WorkIcon;

  const families = familiesOf(world.villagers, world.seed);
  const grave = detail && epitaph({ ...info, name: fullName(info, families) }, detail);
  const legacy = detail && legacyText(info.name, detail.telling);

  const nameOf = (id: number) => world.villagers[id]?.name ?? 'a neighbour';
  const children = families.children[info.id]!.map(nameOf);
  const parents = (info.parents ?? []).flatMap((id) => world.villagers[id] ?? []);
  const resemblance = resemblanceText(info.traits, parents);
  const family =
    detail &&
    familyText(
      info,
      { alive: detail.alive, partner: inLife?.partner ?? null, raisedBy: inLife?.raisedBy ?? null },
      children,
      nameOf,
    );
  const companion = inLife?.alive
    ? companionText(inLife, nameOf, (id) => isBaby(world.villagers[id] ?? { born: null }, tick))
    : null;
  /**
   * Also moves the focus to the tab: by arrow key it must follow, and a button inside the old tab is gone. `part` is
   * scrolled to, and takes the focus if it can.
   */
  const goTo = (to: Tab, part?: string) => {
    flushSync(() => setTab(to));
    document.getElementById(tabId(to))?.focus();
    const shown = part ? document.getElementById(part) : null;
    shown?.scrollIntoView();
    shown?.focus({ preventScroll: true });
  };

  return (
    <aside className="villager-panel panel" aria-label={`Selected villager: ${info.name}`}>
      <header className="villager-head">
        <div className="panel-heading">
          <VillagerPicker name={info.name} />
          <div className="heading-actions">
            {detail?.alive && (
              <button
                type="button"
                className="primary small follow"
                aria-pressed={following}
                aria-label={following ? `Following ${info.name}` : `Follow ${info.name}`}
                onClick={() => setFollowing(!following)}
              >
                <FollowIcon /> {following ? 'Following' : 'Follow'}
              </button>
            )}
            <button type="button" className="icon-button" onClick={() => select(null)} aria-label="Close (Escape)">
              <CloseIcon />
            </button>
          </div>
        </div>
        <div className="in-short">
          {/* What it turned out to do: the Work tab says what it goes by. A baby does nothing. */}
          <p className={job ? 'main-work' : 'main-work none'} data-testid="main-work">
            {detail && !baby && (
              <>
                <JobIcon /> {mainWorkText(detail)}
              </>
            )}
          </p>
          <p data-testid="age">{detail && ageText(info, detail, tick)}</p>
        </div>
        <p className="task" data-testid="task">
          {detail &&
            (baby && inLife
              ? babyText(inLife, nameOf)
              : inLife && inLife.fedBy !== null
                ? `Being fed by ${nameOf(inLife.fedBy)}`
                : taskText(detail, patches ?? [], world.terrain, nameOf))}
          {inLife &&
            inLife.holds !== null &&
            inLife.task.kind !== 'feed' &&
            `, with ${nameOf(inLife.holds)} in its arms`}
          {inLife?.task.kind === 'treat' && asFriend(inLife, inLife.task.patientId)}
        </p>
        <PanelTabs tabs={tabs} tab={tab} onChange={goTo} />
      </header>
      {/* A new element for each tab, so each opens at its top. */}
      <div key={tab} className="panel-body" role="tabpanel" id={PANEL_ID} aria-labelledby={tabId(tab)} tabIndex={0}>
        {detail && tab === 'overview' && (
          <>
            {grave && (
              <blockquote className="epitaph" data-testid="epitaph">
                <p>{grave.died}</p>
                {grave.deeds && <p>{grave.deeds}</p>}
                {legacy && <p>{legacy}</p>}
                <button type="button" className="link small" onClick={() => goTo('life')}>
                  Read its life
                </button>
              </blockquote>
            )}
            {!detail.alive && (
              <button type="button" className="primary small meet-another" onClick={meetVillager}>
                Meet another villager
              </button>
            )}
            {baby && (
              <p className="fine-print" data-testid="baby">
                Until it is half a year old it can do nothing for itself. Someone has to feed it, and nobody is told to.
                Then it leaves home for the first time, and has everything to find out. All it knows is who fed it.
              </p>
            )}
            {inLife?.alive && (
              <section aria-label="Needs">
                <Need label="Hunger" icon={<HungerIcon />} value={inLife.hunger} invert />
                {!baby && <Need label="Energy" icon={<EnergyIcon />} value={inLife.energy} />}
                <Need label="Health" icon={<HealthIcon />} value={inLife.health} />
                <Need label="Warmth" icon={<FireIcon />} value={inLife.warmth} />
                {!baby && <Need label="Company" icon={<CompanyIcon />} value={inLife.company} />}
                {inLife.sick && (
                  <>
                    <Need label="Sickness" icon={<IllIcon />} value={inLife.sick.level} invert />
                    <Alert
                      tone={isSerious(inLife) ? 'bad' : 'warn'}
                      icon={<IllIcon />}
                      title={`${isSerious(inLife) ? 'Seriously ill' : 'Ill'} since day ${dayOf(inLife.sick.since)}, ${ILLNESS_CAUSES[inLife.sick.cause]}.`}
                      testId="sick"
                    >
                      It loses health until it is well.{' '}
                      {isSerious(inLife)
                        ? 'Only the herb that heals can make it better; rest keeps it from getting worse.'
                        : 'Rest and the herb that heals help.'}
                    </Alert>
                  </>
                )}
                {inLife.shuns !== null && (
                  <p className="fine-print" data-testid="shuns">
                    {shunsText(inLife, nameOf)}
                  </p>
                )}
                {companion && (
                  <p className="fine-print" data-testid="companion">
                    {companion}
                  </p>
                )}
              </section>
            )}
            {inLife?.alive && !baby && (
              <section aria-label="Its last choice" className="activity-plan">
                <div className="section-head">
                  <h3>Why</h3>
                  <button type="button" className="link small" onClick={() => goTo('why')}>
                    See its options
                  </button>
                </div>
                <LastChoice detail={inLife} />
              </section>
            )}
            {yearDay !== undefined && (
              <Diary detail={detail} nameOf={nameOf} now={{ tick, yearDay }} onReadAll={() => goTo('life', DIARY_ID)} />
            )}
            <section aria-label="Who it is" className="who">
              <h3>Who it is</h3>
              <p data-testid="personality">{personalityText(info.traits)}</p>
              {info.elder && (
                <p data-testid="elder">
                  An elder, one of the oldest settlers. It has known years like the ones here, remembers how much food
                  each season grows, and warns neighbours when a leaner one is coming.
                </p>
              )}
              {weaker && !baby && <p data-testid="vigour">{weaker}</p>}
              {family && (
                <p data-testid="family">
                  {family}{' '}
                  <button type="button" className="link small" onClick={() => goTo('family')}>
                    See its family tree
                  </button>
                </p>
              )}
              {resemblance && <p data-testid="resemblance">{resemblance}</p>}
              {/* Of the buried only the best ties are kept: without any, there is nothing to say. */}
              {!baby && (!detail.buried || detail.closest.length > 0) && (
                <p data-testid="friends">
                  {tiesText(info.name, tiesOf(detail), living, living ? orDead(nameOf) : nameOf)}{' '}
                  {lossText(detail.diary, living, nameOf)}{' '}
                  <button type="button" className="link small" onClick={() => goTo('learned')}>
                    See what they did for it
                  </button>
                </p>
              )}
              {inLife?.alive && homeText && (
                <p className="home-line">
                  <HouseIcon /> {homeText}
                </p>
              )}
              <details>
                <summary>{info.name}&apos;s traits</summary>
                <section aria-label="Traits" className="traits">
                  <h3>Traits{info.created ? ', chosen by you' : ''}</h3>
                  {parents.length > 0 ? (
                    <table className="family-traits">
                      <thead>
                        <tr>
                          <td />
                          {[info, ...parents].map((p) => (
                            <th key={p.id} scope="col">
                              {p.name}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {TRAIT_LABELS.map(([key, label]) => (
                          <tr key={key}>
                            <th scope="row">{label}</th>
                            {[info, ...parents].map((p) => (
                              <td key={p.id}>{p.traits[key].toFixed(1)}×</td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="trait-row">
                      {TRAIT_LABELS.map(([key, label]) => (
                        <span key={key}>
                          {label} <strong>{info.traits[key].toFixed(1)}×</strong>
                        </span>
                      ))}
                    </p>
                  )}
                  <ul className="fine-print trait-effects">
                    {TRAIT_LABELS.map(([key, label]) => (
                      <li key={key}>
                        {label}: {traitEffects(traits)[key]}
                      </li>
                    ))}
                  </ul>
                </section>
              </details>
            </section>
          </>
        )}
        {detail && tab === 'life' && (
          <>
            <Biography
              key={info.id}
              info={info}
              name={fullName(info, families)}
              detail={detail}
              tick={tick}
              onPerson={(id) => {
                select(id);
                goTo('life');
              }}
            />
            <section aria-label="Recent events">
              <h3>Recent events</h3>
              {detail.events.length === 0 ? (
                <p className="muted">Nothing notable yet.</p>
              ) : (
                <ol className="events">
                  {[...detail.events].reverse().map((e, i) => (
                    <li key={`${e.tick}-${i}`}>
                      <span className="event-day">Day {dayOf(e.tick)}</span> {eventText(e, nameOf, info.id)}
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <div id={DIARY_ID}>
              {yearDay !== undefined && <Diary detail={detail} nameOf={nameOf} now={{ tick, yearDay }} />}
            </div>
          </>
        )}
        {/* Without waiting for the detail: whoever is opened from the tree takes the focus with them. */}
        {tab === 'family' && <FamilySection info={info} detail={detail} />}
        {detail && tab === 'work' && <WorkSection detail={detail} nameOf={nameOf} />}
        {inLife && tab === 'why' && (
          <>
            {inLife.alive && <ActivityPlan name={info.name} detail={inLife} />}
            <FoodChoices name={info.name} detail={inLife} />
            {inLife.alive && (
              <MovePlan name={info.name} child={years !== null && stageOf(years) === 'child'} detail={inLife} />
            )}
          </>
        )}
        {detail && tab === 'learned' && (
          <>
            <LearnedPreferences key={selectedId} name={info.name} detail={detail} nameOf={nameOf} />
            <TiesSection
              name={info.name}
              sociability={inLife?.alive ? info.traits.sociability : null}
              detail={detail}
              nameOf={nameOf}
            />
            {inLife?.alive && (
              <WorldFacts
                name={info.name}
                elder={info.elder}
                detail={inLife}
                tick={tick}
                nameOf={nameOf}
                onDay={(day) => goTo('life', dayId(day))}
              />
            )}
          </>
        )}
      </div>
    </aside>
  );
}
