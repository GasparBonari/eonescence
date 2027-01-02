import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  COMMAND_MESSAGES,
  AVERAGE,
  birthChance,
  chilled,
  ENERGY_IDLE_COST_PER_DAY,
  ENERGY_WALK_COST_PER_DAY,
  CUT_WOOD_TICKS,
  FATIGUE_COST,
  GENERATED_TRAIT_MAX,
  GENERATED_TRAIT_MIN,
  MAX_CREATED_VILLAGERS,
  NETWORK_LEARNING_RATE,
  SEARCH_MAX_DISTANCE,
  SEEN_WEIGHT,
  SOCIAL_NOTICE_RADIUS,
  TICKS_PER_DAY,
  TRAIT_MAX,
  TRAIT_MIN,
  VILLAGE_SHARE,
  WARMTH_LOSS_STORM_PER_DAY,
  VILLAGER_NAME_MAX_LENGTH,
  hungerPerDay,
  illnessPerDay,
  LIFE_YEARS_MAX,
  LIFE_YEARS_MIN,
  lasting,
  loadOf,
  lonelinessCost,
  mendPerDay,
  NEWCOMER_YEARS,
  newVillagerProblem,
  oldFrom,
  restPerDay,
  type CommandProblem,
  type Looks,
  type Traits,
} from '../sim';
import { CLOTHING, CLOTHING_NAMES, HAIR, HAIR_NAMES } from '../scene/palette';
import { useAppStore } from '../state/store';
import { forgetCharacter, loadCharacters, rememberCharacter, type SavedCharacter } from '../storage/characters';
import { personalityText } from './describe';

const cells = (x: number) => `${Math.round(x)} ${Math.round(x) === 1 ? 'cell' : 'cells'}`;
const oneDecimal = (x: number) => (Math.round(x * 10) / 10).toString();

const twoDecimals = (x: number) => x.toFixed(2);
const percent = (x: number) => `${Math.round(x * 100)}%`;

/** What each trait does, in words, from the same constants the engine uses. */
export function traitEffects(traits: Traits): Record<keyof Traits, string> {
  const range = (f: (x: number) => number) =>
    `${oneDecimal(f(GENERATED_TRAIT_MIN))}–${oneDecimal(f(GENERATED_TRAIT_MAX))}`;
  // A day's hunger follows from two traits, so each says what it comes to with both.
  const hungry = `it gets ${oneDecimal(hungerPerDay(traits))} points hungrier a day (the norm is ${oneDecimal(hungerPerDay(AVERAGE))})`;
  const mends = `${oneDecimal(mendPerDay(traits))} points of health a day when it is well and fed (the norm is ${oneDecimal(mendPerDay(AVERAGE))})`;
  const aged = (longevity: number) => oldFrom({ ...AVERAGE, longevity });
  return {
    curiosity: `Searches for food up to ${cells(SEARCH_MAX_DISTANCE * traits.curiosity)} away. Settlers: ${Math.round(
      SEARCH_MAX_DISTANCE * GENERATED_TRAIT_MIN,
    )}–${cells(SEARCH_MAX_DISTANCE * GENERATED_TRAIT_MAX)}.`,
    stamina: `Walking costs ${oneDecimal(ENERGY_WALK_COST_PER_DAY / traits.stamina)} energy a day, standing ${oneDecimal(
      ENERGY_IDLE_COST_PER_DAY / traits.stamina,
    )}. Settlers: walking ${oneDecimal(ENERGY_WALK_COST_PER_DAY / GENERATED_TRAIT_MAX)}–${oneDecimal(
      ENERGY_WALK_COST_PER_DAY / GENERATED_TRAIT_MIN,
    )}.`,
    sociability: `Learns from what happens to neighbours up to ${oneDecimal(SOCIAL_NOTICE_RADIUS * traits.sociability)} cells away and tells whoever is that near what it has learned, and counts what its work does for a stranger ${twoDecimals(VILLAGE_SHARE * traits.sociability)} as much as for itself, and for whoever does it good more. Being quite alone weighs ${oneDecimal(lonelinessCost(0) * traits.sociability)} points when it plans. Settlers: ${range((s) => SOCIAL_NOTICE_RADIUS * s)} cells, ${twoDecimals(VILLAGE_SHARE * GENERATED_TRAIT_MIN)}–${twoDecimals(VILLAGE_SHARE * GENERATED_TRAIT_MAX)}, ${range((s) => lonelinessCost(0) * s)} points.`,
    restfulness: `Weighs tiredness ${oneDecimal(FATIGUE_COST * traits.restfulness)} points an energy point when it plans, so it rests sooner. Settlers: ${range((r) => FATIGUE_COST * r)}.`,
    strength: `Cuts a load of wood in ${oneDecimal(CUT_WOOD_TICKS / TICKS_PER_DAY / traits.strength)} days and carries ${
      loadOf(traits.strength, 'wood') === 1 ? '1 log' : `${loadOf(traits.strength, 'wood')} logs`
    } or ${loadOf(traits.strength, 'grain')} grain a trip, before practice and what it turns out to be good at. Settlers: ${loadOf(GENERATED_TRAIT_MIN, 'wood')}–${loadOf(GENERATED_TRAIT_MAX, 'wood')} logs, ${loadOf(GENERATED_TRAIT_MIN, 'grain')}–${loadOf(GENERATED_TRAIT_MAX, 'grain')} grain.`,
    intelligence: `Trains its food network in steps of ${twoDecimals(NETWORK_LEARNING_RATE * traits.intelligence)} after its own meals, and counts what it sees happen to neighbours ${percent(SEEN_WEIGHT * traits.intelligence)} as much as what happens to itself. It starts out knowing no more than anyone. Settlers: ${twoDecimals(NETWORK_LEARNING_RATE * GENERATED_TRAIT_MIN)}–${twoDecimals(NETWORK_LEARNING_RATE * GENERATED_TRAIT_MAX)}, ${percent(SEEN_WEIGHT * GENERATED_TRAIT_MIN)}–${percent(SEEN_WEIGHT * GENERATED_TRAIT_MAX)}.`,
    coldResistance: `Loses ${Math.round(WARMTH_LOSS_STORM_PER_DAY * chilled(traits))} warmth a day out in a storm. Keeping warm takes food: ${hungry}. Settlers: ${Math.round(WARMTH_LOSS_STORM_PER_DAY * chilled({ ...AVERAGE, coldResistance: GENERATED_TRAIT_MAX }))}–${Math.round(WARMTH_LOSS_STORM_PER_DAY * chilled({ ...AVERAGE, coldResistance: GENERATED_TRAIT_MIN }))} warmth.`,
    illnessResistance: `The worst illness takes ${oneDecimal(illnessPerDay(traits))} health a day from it. In return its body mends more slowly the better it resists: ${mends}. Settlers: ${range((x) => illnessPerDay({ ...AVERAGE, illnessResistance: GENERATED_TRAIT_MIN + GENERATED_TRAIT_MAX - x }))} health.`,
    metabolism: `A day’s rest gives back ${oneDecimal(restPerDay(traits))} energy, and it mends ${mends}. That takes food: ${hungry}. Settlers: ${range((metabolism) => restPerDay({ ...AVERAGE, metabolism }))} energy.`,
    longevity: `Begins to grow old at ${oneDecimal(oldFrom(traits))} years, and dies of old age at about ${oneDecimal(((LIFE_YEARS_MIN + LIFE_YEARS_MAX) / 2) * lasting(traits))}. In return it has children more rarely: with a partner like itself the chance is ${percent(birthChance(traits, traits))} on a day when nothing stands in the way (the norm is ${percent(birthChance(AVERAGE, AVERAGE))}). Settlers: old at ${range(aged)}.`,
  };
}

export const TRAITS: { key: keyof Traits; label: string }[] = [
  { key: 'curiosity', label: 'Curiosity' },
  { key: 'stamina', label: 'Stamina' },
  { key: 'sociability', label: 'Sociability' },
  { key: 'restfulness', label: 'Restfulness' },
  { key: 'strength', label: 'Strength' },
  { key: 'intelligence', label: 'Intelligence' },
  { key: 'coldResistance', label: 'Cold resistance' },
  { key: 'illnessResistance', label: 'Illness resistance' },
  { key: 'metabolism', label: 'Metabolism' },
  { key: 'longevity', label: 'Longevity' },
];

/** Two colour radio groups: clothing and hair, from the scene's own palette. */
function LooksPicker({ looks, onChange }: { looks: Looks; onChange: (looks: Looks) => void }) {
  const groups = [
    { key: 'clothing', legend: 'Clothing', colours: CLOTHING, names: CLOTHING_NAMES },
    { key: 'hair', legend: 'Hair', colours: HAIR, names: HAIR_NAMES },
  ] as const;
  return (
    <>
      {groups.map(({ key, legend, colours, names }) => (
        <fieldset className="looks" key={key}>
          <legend>{legend}</legend>
          {colours.map((colour, i) => (
            <label className="swatch" key={colour} title={names[i]}>
              <input
                type="radio"
                name={`looks-${key}`}
                aria-label={names[i]}
                checked={looks[key] === i}
                onChange={() => onChange({ ...looks, [key]: i })}
              />
              <span style={{ background: colour }} aria-hidden="true" />
            </label>
          ))}
        </fieldset>
      ))}
    </>
  );
}

/** A saved villager's colours, small. */
function LooksBadge({ looks }: { looks: Looks }) {
  return (
    <span className="looks-badge" aria-hidden="true">
      <span style={{ background: HAIR[looks.hair] }} />
      <span style={{ background: CLOTHING[looks.clothing] }} />
    </span>
  );
}

/**
 * Sandbox dialog: bring back one of your saved villagers, or name a new one,
 * choose its colours and traits, and add it to the running world.
 */
export function CreateVillager() {
  const open = useAppStore((s) => s.createVillagerOpen);
  const setOpen = useAppStore((s) => s.setCreateVillagerOpen);
  const addVillager = useAppStore((s) => s.addVillager);
  const world = useAppStore((s) => s.world);
  // Of several villages, it goes to whichever has most room.
  const several = useAppStore((s) => (s.stats?.villages.filter((v) => v.people.length > 0).length ?? 0) > 1);
  const villageName = useAppStore((s) => s.village?.name ?? 'the village');
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [traits, setTraits] = useState<Traits>(AVERAGE);
  const [chosenLooks, setLooks] = useState<Looks | null>(null);
  const [saved, setSaved] = useState<SavedCharacter[]>([]);
  const [problem, setProblem] = useState<CommandProblem | null>(null);
  const [busy, setBusy] = useState(false);

  const villagers = world?.villagers ?? [];
  const added = villagers.filter((v) => v.created).length;
  const effects = traitEffects(traits);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      void loadCharacters().then(setSaved);
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  // Until the player picks, a different outfit for each new villager in this world.
  const looks = chosenLooks ?? { clothing: villagers.length % CLOTHING.length, hair: villagers.length % HAIR.length };

  const here = new Set(villagers.map((v) => v.name.toLowerCase()));
  const away = saved.filter((c) => !here.has(c.name.toLowerCase()));

  /** Adds a villager and keeps it in Your villagers. Returns false if refused. */
  const join = (who: { name: string; traits: Traits; looks: Looks }) => {
    const local = newVillagerProblem(
      villagers.map((v) => v.name),
      added,
      who.name,
      who.traits,
      who.looks,
    );
    if (local) {
      setProblem(local);
      return Promise.resolve(false);
    }
    setBusy(true);
    return addVillager(who.name, who.traits, who.looks).then((refused) => {
      setBusy(false);
      setProblem(refused);
      if (refused) return false;
      void rememberCharacter({ ...who, name: who.name.trim(), savedAt: Date.now() }).then(setSaved);
      return true;
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    void join({ name, traits, looks }).then((ok) => {
      if (!ok) return;
      setName('');
      setTraits(AVERAGE);
      setLooks(null);
    });
  };

  return (
    <dialog
      ref={ref}
      className="how-it-learns create-villager"
      aria-labelledby="create-title"
      onClose={() => setOpen(false)}
      onClick={(event) => {
        if (event.target === event.currentTarget) setOpen(false);
      }}
    >
      <form className="how-content" onSubmit={submit} noValidate>
        <header className="how-head">
          <h2 id="create-title">Create a villager</h2>
          <button type="button" className="icon-button" aria-label="Close" onClick={() => setOpen(false)}>
            ✕
          </button>
        </header>

        {away.length > 0 && (
          <section aria-labelledby="bring-back-title" className="bring-back">
            <h3 id="bring-back-title">Bring back one of your villagers</h3>
            <p className="muted">
              Kept in this browser. They join knowing nothing: which berry is harmful changes from world to world.
            </p>
            <ul>
              {away.map((c) => (
                <li key={c.name}>
                  <LooksBadge looks={c.looks} />
                  <span className="saved-name">
                    <strong>{c.name}</strong> <span className="muted">{personalityText(c.traits)}</span>
                  </span>
                  <button
                    type="button"
                    className="primary small"
                    disabled={busy}
                    aria-label={`Bring back ${c.name}`}
                    onClick={() => void join(c)}
                  >
                    Bring back
                  </button>
                  <button
                    type="button"
                    className="link"
                    aria-label={`Forget ${c.name}`}
                    onClick={() => void forgetCharacter(c.name).then(setSaved)}
                  >
                    Forget
                  </button>
                </li>
              ))}
            </ul>
            <h3>Or create a new one</h3>
          </section>
        )}

        <p className="muted">
          Your villager comes grown up, between {NEWCOMER_YEARS.join(' and ')} years old. It joins at the plaza, moves
          into a home with room and knows the berry sites near it, like everyone else. It learns which berry to seek
          from scratch, and what work it is good at: nobody knows that yet, and it is different in every world. Each
          trait changes real rules; 1 is the village norm. It is kept in this browser, so you can bring it into other
          worlds.
        </p>

        <label className="field">
          <span>Name</span>
          <input
            type="text"
            value={name}
            maxLength={VILLAGER_NAME_MAX_LENGTH}
            autoComplete="off"
            aria-invalid={problem?.startsWith('name') ? true : undefined}
            aria-describedby="create-problem"
            onChange={(e) => {
              setName(e.target.value);
              setProblem(null);
            }}
          />
        </label>

        <LooksPicker looks={looks} onChange={setLooks} />

        {TRAITS.map(({ key, label }) => (
          <div className="trait" key={key}>
            <label htmlFor={`trait-${key}`}>{label}</label>
            <input
              id={`trait-${key}`}
              type="range"
              min={TRAIT_MIN}
              max={TRAIT_MAX}
              step={0.1}
              value={traits[key]}
              aria-describedby={`trait-${key}-effect`}
              aria-valuetext={`${traits[key].toFixed(1)}×`}
              onChange={(e) => setTraits({ ...traits, [key]: Number(e.target.value) })}
            />
            <output htmlFor={`trait-${key}`}>{traits[key].toFixed(1)}×</output>
            <p id={`trait-${key}-effect`} className="trait-effect">
              {effects[key]}
            </p>
          </div>
        ))}

        <p id="create-problem" className="form-problem" role="alert">
          {problem ? COMMAND_MESSAGES[problem] : ''}
        </p>
        <div className="world-actions">
          <button type="submit" className="primary small" disabled={busy}>
            Add to {several ? 'the valley' : villageName}
          </button>
          <span className="muted">
            {MAX_CREATED_VILLAGERS - added} of {MAX_CREATED_VILLAGERS} places left in this world
          </span>
        </div>
      </form>
    </dialog>
  );
}
