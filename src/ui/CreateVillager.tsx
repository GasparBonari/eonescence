import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  COMMAND_MESSAGES,
  ENERGY_IDLE_COST_PER_DAY,
  ENERGY_WALK_COST_PER_DAY,
  GENERATED_TRAIT_MAX,
  GENERATED_TRAIT_MIN,
  MAX_CREATED_VILLAGERS,
  REST_UTILITY_PER_FATIGUE,
  SEARCH_MAX_DISTANCE,
  SOCIAL_NOTICE_RADIUS,
  TASK_PERSISTENCE_BONUS,
  TRAIT_MAX,
  TRAIT_MIN,
  VILLAGER_NAME_MAX_LENGTH,
  WANDER_UTILITY,
  newVillagerProblem,
  type CommandProblem,
  type Traits,
} from '../sim';
import { useAppStore } from '../state/store';

const AVERAGE: Traits = { curiosity: 1, stamina: 1, sociability: 1, restfulness: 1 };
const cells = (x: number) => `${Math.round(x)} ${Math.round(x) === 1 ? 'cell' : 'cells'}`;
const oneDecimal = (x: number) => (Math.round(x * 10) / 10).toString();

/**
 * The energy below which a wandering villager stops to rest: where the rest
 * score, (100 − energy) × REST_UTILITY_PER_FATIGUE × restfulness, beats
 * wandering's score plus the bonus for carrying on. 0 or less: never.
 */
export function restStopEnergy(restfulness: number): number {
  return 100 - (WANDER_UTILITY + TASK_PERSISTENCE_BONUS) / (REST_UTILITY_PER_FATIGUE * restfulness);
}

const restText = (restfulness: number) => {
  const energy = restStopEnergy(restfulness);
  return energy <= 0 ? 'never' : `when energy falls below ${Math.round(energy)}`;
};

/** What each trait does, in words, from the same constants the engine uses. */
export function traitEffects(traits: Traits): Record<keyof Traits, string> {
  const range = (f: (x: number) => number) =>
    `${oneDecimal(f(GENERATED_TRAIT_MIN))}–${oneDecimal(f(GENERATED_TRAIT_MAX))}`;
  return {
    curiosity: `Searches for food up to ${cells(SEARCH_MAX_DISTANCE * traits.curiosity)} away. Others: ${Math.round(
      SEARCH_MAX_DISTANCE * GENERATED_TRAIT_MIN,
    )}–${cells(SEARCH_MAX_DISTANCE * GENERATED_TRAIT_MAX)}.`,
    stamina: `Walking costs ${oneDecimal(ENERGY_WALK_COST_PER_DAY / traits.stamina)} energy a day, standing ${oneDecimal(
      ENERGY_IDLE_COST_PER_DAY / traits.stamina,
    )}. Others: walking ${oneDecimal(ENERGY_WALK_COST_PER_DAY / GENERATED_TRAIT_MAX)}–${oneDecimal(
      ENERGY_WALK_COST_PER_DAY / GENERATED_TRAIT_MIN,
    )}.`,
    sociability: `Learns from neighbours' meals up to ${oneDecimal(SOCIAL_NOTICE_RADIUS * traits.sociability)} cells away. Others: ${range((s) => SOCIAL_NOTICE_RADIUS * s)}.`,
    restfulness: `Stops wandering to rest ${restText(traits.restfulness)}. Others: below ${Math.round(
      restStopEnergy(GENERATED_TRAIT_MIN),
    )}–${Math.round(restStopEnergy(GENERATED_TRAIT_MAX))}.`,
  };
}

const TRAITS: { key: keyof Traits; label: string }[] = [
  { key: 'curiosity', label: 'Curiosity' },
  { key: 'stamina', label: 'Stamina' },
  { key: 'sociability', label: 'Sociability' },
  { key: 'restfulness', label: 'Restfulness' },
];

/** Sandbox dialog: name a villager, set four traits, and add it to the running world. */
export function CreateVillager() {
  const open = useAppStore((s) => s.createVillagerOpen);
  const setOpen = useAppStore((s) => s.setCreateVillagerOpen);
  const addVillager = useAppStore((s) => s.addVillager);
  const world = useAppStore((s) => s.world);
  const ref = useRef<HTMLDialogElement>(null);
  const [name, setName] = useState('');
  const [traits, setTraits] = useState<Traits>(AVERAGE);
  const [problem, setProblem] = useState<CommandProblem | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const villagers = world?.villagers ?? [];
  const added = villagers.filter((v) => v.created).length;
  const effects = traitEffects(traits);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const local = newVillagerProblem(
      villagers.map((v) => v.name),
      added,
      name,
      traits,
    );
    if (local) {
      setProblem(local);
      return;
    }
    setBusy(true);
    void addVillager(name, traits).then((refused) => {
      setBusy(false);
      setProblem(refused);
      if (!refused) {
        setName('');
        setTraits(AVERAGE);
      }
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
        <p className="muted">
          Your villager joins at the plaza, moves into a cottage and knows the berry sites near it, like everyone else.
          It learns which berry to seek from scratch. Each trait changes one rule; 1 is the village norm.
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
            Add to Riverbend
          </button>
          <span className="muted">
            {MAX_CREATED_VILLAGERS - added} of {MAX_CREATED_VILLAGERS} places left in this world
          </span>
        </div>
      </form>
    </dialog>
  );
}
