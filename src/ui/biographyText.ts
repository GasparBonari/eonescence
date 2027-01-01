/**
 * Somebody's life in a few sentences, from birth to grave. Each names the records it comes from: lines of its own
 * diary, of the diaries of those who heard something from it, and counts the engine kept as it lived.
 */
import {
  JOB_WORK,
  JOBS,
  MAIN_WORK_MIN_DAYS,
  TICKS_PER_DAY,
  yearsOld,
  type DiaryEntry,
  type HerbKind,
  type Person,
} from '../sim';
import type { LifeDetail } from '../worker/protocol';
import { discoveryText, seasonName, seasonThen, yearOf, type Naming } from './chronicleText';
import { dayOf, foodName, legacyText, listText, plural, TOPIC_WORDS, WORK_WORDS, yearsText } from './describe';
import { diaryText } from './diaryText';

/** A line in somebody's diary, or what else is on record. */
export type Source = { whose: number; entry: DiaryEntry } | { record: string };
export interface Sentence {
  text: string;
  from: Source[];
}
export interface Chapter {
  title: string;
  sentences: Sentence[];
}

const BUILT = { builtGranary: 'the granary', builtCottage: 'a cottage', builtBridge: 'a bridge' };
/** More names than this in a row are counted. The records have them all. */
const MOST_NAMES = 6;
function names(all: readonly string[]): string {
  if (all.length <= MOST_NAMES) return listText(all);
  const more = all.length - MOST_NAMES + 1;
  return listText([...all.slice(0, MOST_NAMES - 1), `${more} more`]);
}

/** Entries that share something, in the order the first of each came. */
function groups<T, K>(all: readonly T[], by: (x: T) => K): [K, T[]][] {
  const found = new Map<K, T[]>();
  for (const x of all) found.set(by(x), [...(found.get(by(x)) ?? []), x]);
  return [...found];
}

export function biography(
  info: Person,
  name: string,
  detail: LifeDetail,
  naming: Naming,
  now: { tick: number; firstYearDay: number },
): Chapter[] {
  const { diary, alive, death, deeds, skills, timeSpent, taught, firsts, telling, factsTold } = detail;
  const { person, village } = naming;
  const the = <K extends DiaryEntry['kind']>(kind: K) =>
    diary.filter((e): e is Extract<DiaryEntry, { kind: K }> => e.kind === kind);
  const own = (...entries: DiaryEntry[]): Source[] => entries.map((entry) => ({ whose: info.id, entry }));
  const year = (tick: number) => yearOf(seasonThen(tick, now.firstYearDay));
  const when = (tick: number) =>
    `in the ${seasonName(seasonThen(tick, now.firstYearDay)).toLowerCase()} of year ${year(tick)}`;
  /** "Cy (year 3)" */
  const inYear = (words: string, { tick }: { tick: number }) => `${words} (year ${year(tick)})`;
  /** "in year 1 about storms and herbs; in year 3 about grain" */
  const byYear = (all: readonly { tick: number; words: string }[], about = '') =>
    groups(all, ({ tick }) => year(tick))
      .map(([y, its]) => `in year ${y} ${about}${listText(its.map(({ words }) => words))}`)
      .join('; ');

  const chapters: Chapter[] = [];
  const chapter = (title: string, ...sentences: (Sentence | null | false | undefined)[]) => {
    const told = sentences.filter((s): s is Sentence => !!s);
    if (told.length > 0) chapters.push({ title, sentences: told });
  };

  // ── How it began ──
  const age = (tick: number) => {
    const years = yearsOld(info, tick);
    return years === null ? null : yearsText(years);
  };
  const [born, joined, takenIn, setOut, grewUp] = [
    the('born')[0],
    the('joined')[0],
    the('takenIn')[0],
    the('setOut')[0],
    the('grewUp')[0],
  ];
  const register: Source = {
    record: 'The list of everyone who ever lived here: its parents, its age and where it came from',
  };
  const began = (): Sentence => {
    if (info.parents && info.born !== null)
      return {
        text: `${name} was born ${when(info.born)} to ${listText(info.parents.map(person))}.`,
        from: [register, ...(born ? own(born) : [])],
      };
    if (info.created)
      return {
        text: `${name} joined the village${joined ? ` ${when(joined.tick)}` : ''}, made by the player.`,
        from: [register, ...(joined ? own(joined) : [])],
      };
    const years = age(0);
    const [arrived] = the('arrived');
    return {
      text: `${name} came ${arrived?.village ? `to ${village(arrived.village)} ` : ''}with the first settlers${years ? `, ${years} old` : ''}${info.elder ? ' and one of the elders' : ''}.`,
      from: [register, ...(arrived ? own(arrived) : [])],
    };
  };
  const homes = the('settled');
  const visits = the('visited');
  const cottage = [...the('movedIn'), ...the('movedHome').filter((e) => e.why === 'cottage')].sort(
    (a, b) => a.tick - b.tick,
  )[0];
  const helped = cottage?.kind === 'movedIn' && cottage.built;
  chapter(
    'Its life',
    began(),
    takenIn && {
      text: `${person(takenIn.neighbourId)} took it in ${when(takenIn.tick)}, when its parents had died.`,
      from: own(takenIn),
    },
    setOut && {
      text: `It left home for the first time ${when(setOut.tick)}${grewUp ? `, and grew up ${when(grewUp.tick)}` : ''}.`,
      from: own(setOut, ...(grewUp ? [grewUp] : [])),
    },
    cottage && {
      text: `It moved from a tent into a cottage${helped ? ' it had helped build' : ''} ${when(cottage.tick)}.`,
      from: own(cottage),
    },
    homes.length > 0 && {
      text: `It ${listText(homes.map((e) => inYear(`${e.founded ? 'founded' : 'made its home in'} ${village(e.village)}`, e)))}.`,
      from: own(...homes),
    },
    visits.length > 0 && {
      text: `It went to ${listText(visits.map((e) => inYear(`${village(e.village!)} to see ${person(e.neighbourId)}`, e)))}.`,
      from: own(...visits),
    },
  );

  // ── Its family ──
  const partings = [...the('parted'), ...the('lostClose').filter((e) => e.partner)];
  const couples = the('becameCouple').map((e): Sentence => {
    const end = partings.find((p) => p.neighbourId === e.neighbourId && p.tick >= e.tick);
    const how = !end
      ? ''
      : end.kind === 'parted'
        ? `; they parted ${when(end.tick)}`
        : `, until ${person(e.neighbourId)} died of ${end.cause} ${when(end.tick)}`;
    return {
      text: `It became a couple with ${person(e.neighbourId)} ${when(e.tick)}${how}.`,
      from: own(e, ...(end ? [end] : [])),
    };
  });
  const children = groups(the('hadChild'), (e) => e.neighbourId).map(([other, had]): Sentence => {
    const who = listText(had.map((e) => inYear(person(e.childId), e)));
    return {
      text: `It had ${had.length === 1 ? 'a child' : `${had.length} children`} with ${person(other)}: ${who}.`,
      from: own(...had),
    };
  });
  const tookIn = the('tookIn');
  chapter(
    'Family',
    ...couples,
    ...children,
    tookIn.length > 0 && {
      text: `It took in ${listText(tookIn.map((e) => inYear(person(e.babyId), e)))}, whose parents had died.`,
      from: own(...tookIn),
    },
  );

  // ── Its work ──
  const spent = JOBS.map((job) => ({ job, ticks: JOB_WORK[job].reduce((sum, a) => sum + timeSpent[a], 0) }));
  const worked = spent.reduce((sum, { ticks }) => sum + ticks, 0) / TICKS_PER_DAY;
  const most = spent.reduce((a, b) => (b.ticks > a.ticks ? b : a));
  const lastLogs = [...the('builtGranary'), ...the('builtCottage'), ...the('builtBridge')].sort(
    (a, b) => a.tick - b.tick,
  );
  const buried = the('buried');
  const healed = skills.healing.loads;
  chapter(
    'Work',
    worked >= MAIN_WORK_MIN_DAYS && {
      text: `It worked for about ${plural(Math.round(worked), 'day', 'days')}${alive ? ' so far' : ''}, and spent more of that on ${WORK_WORDS[most.job][2]} than on anything else (${Math.round((most.ticks / TICKS_PER_DAY / worked) * 100)}%).`,
      from: [
        {
          record: `Its time, counted as it went by: ${listText(spent.map(({ job, ticks }) => `${(ticks / TICKS_PER_DAY).toFixed(1)} days ${WORK_WORDS[job][2]}`))}`,
        },
      ],
    },
    deeds.cottages > 0 && {
      text: `It helped build ${deeds.cottages === 1 ? 'a cottage that stands' : `${deeds.cottages} cottages that stand`} today.`,
      from: [{ record: 'Every building’s list of who brought logs to it' }],
    },
    lastLogs.length > 0 && {
      text: `It brought the last log to ${listText(lastLogs.map((e) => inYear(BUILT[e.kind], e)))}.`,
      from: own(...lastLogs),
    },
    healed > 0 && {
      // Its own illnesses too.
      text: `${healed === 1 ? 'Once' : `${healed} times`} it treated an illness with the herb that heals.`,
      from: [{ record: `Its doses of the herb that heals, counted as it gave or took them: ${healed}` }],
    },
    buried.length > 0 && {
      text: `It buried ${names(buried.map((e) => inYear(person(e.bodyId), e)))}.`,
      from: own(...buried),
    },
  );

  // ── What it found out ──
  type Found = { tick: number; words: string; entry: DiaryEntry };
  const [lived, seen, told]: [Found[], Found[], Found[]] = [[], [], []];
  const herbs = new Set<HerbKind>();
  const skies = new Set<'cold' | 'storm'>();
  for (const entry of diary) {
    const { tick } = entry;
    const add = (to: Found[], words: string) => to.push({ tick, words, entry });
    switch (entry.kind) {
      case 'ate':
        if (entry.illness > 0) add(lived, `that ${foodName(entry.food)} can make it ill`);
        break;
      case 'weathered':
        if (!skies.has(entry.sky))
          add(lived, entry.sky === 'storm' ? 'what a storm is like' : 'what a cold spell is like');
        skies.add(entry.sky);
        break;
      case 'foundHerb':
      case 'gaveHerbs':
      case 'tookHerbs':
        if (herbs.has(entry.herb) || (entry.kind !== 'foundHerb' && entry.points <= 0)) break;
        add(lived, `that ${entry.herb} heals`);
        herbs.add(entry.herb);
        break;
      case 'foundOut': {
        const who = entry.of === null ? '' : ` (${person(entry.of)})`;
        // The body that made it ill is somebody's, but the illness was its own.
        if (entry.topic === 'bodies')
          add(lived, `that an unburied body makes people ill${entry.of === null ? '' : ` (${person(entry.of)}’s)`}`);
        else if (entry.topic === 'catching') add(lived, `that illness passes from one person to another${who}`);
        else if (entry.topic === 'herbs') add(seen, `that ${entry.herb} heals${who}`);
        else
          add(
            entry.of === null ? lived : seen,
            {
              starving: 'what starving costs',
              collapse: 'what running out of energy does',
              illness: 'what an illness costs',
            }[entry.topic] + who,
          );
        break;
      }
      case 'sawYield':
        add(lived, `what a ${entry.crop} that people make brings`);
        break;
      case 'sawIll':
        add(seen, `that ${foodName(entry.food)} can make people ill (${person(entry.neighbourId)})`);
        break;
      case 'toldFact':
      case 'toldBerry':
      case 'toldSeason':
        add(told, `${subjectOf(entry)} (${person(entry.neighbourId)})`);
        break;
    }
  }
  const foundOut = (how: string, all: Found[], about?: string) =>
    all.length > 0 && { text: `${how} ${byYear(all, about)}.`, from: own(...all.map(({ entry }) => entry)) };
  const shaped = the('shaped');
  const inYears = (all: readonly DiaryEntry[]) => {
    const its = [...new Set(all.map((e) => String(year(e.tick))))];
    return `${its.length === 1 ? 'year' : 'years'} ${listText(its)}`;
  };
  const likes = the('prefers');
  const liked = likes.at(-1);
  chapter(
    'What it found out',
    firsts.length > 0 && {
      text: `It was the first of all to ${listText(firsts.map((e) => inYear(discoveryText(e), e)))}.`,
      from: firsts.map((e) => ({ record: `The chronicle, day ${dayOf(e.tick)}: first to ${discoveryText(e)}` })),
    },
    foundOut('By living through it, it learned', lived),
    foundOut('By seeing what became of others, it learned', seen),
    foundOut('Others told it', told, 'about '),
    shaped.length > 0 && {
      text: `Single days shaped what it expected of ${listText(groups(shaped, (e) => TOPIC_WORDS[e.topic]).map(([of, its]) => `${of} (${inYears(its)})`))}.`,
      from: own(...shaped),
    },
    liked && {
      text: `It came to expect more from ${foodName(liked.food)} than from ${liked.food === 'amber' ? 'violet' : 'amber'} ones${likes.length > 1 ? `, after changing its mind ${likes.length === 2 ? 'once' : `${likes.length - 1} times`}` : ` ${when(liked.tick)}`}.`,
      from: own(...likes),
    },
  );

  // ── Whom it taught ──
  const pupils = new Set(taught.map(({ id }) => id)).size;
  const subjects = new Set(taught.map(({ entry }) => subjectOf(entry))).size;
  // By person or by subject, whichever says it in fewer words.
  const about =
    pupils <= subjects
      ? groups(taught, ({ id }) => id).map(
          ([id, its]) => `${person(id)} about ${listText(its.map(({ entry }) => subjectOf(entry)))}`,
        )
      : groups(taught, ({ entry }) => subjectOf(entry)).map(
          ([subject, its]) => `${names(its.map(({ id }) => person(id)))} about ${subject}`,
        );
  const legacy = legacyText(info.name, telling);
  chapter(
    'Whom it taught',
    factsTold > 0 && {
      text: `It told others something new to them ${factsTold === 1 ? 'once' : `${factsTold} times`}.`,
      from: [{ record: `What it told others, counted as they took its word: ${factsTold}` }],
    },
    pupils > 0 && {
      text: `${plural(pupils, 'person', 'people')} first heard of something from it: ${about.join('; ')}.`,
      from: taught.map(({ id, entry }) => ({ whose: id, entry })),
    },
    legacy !== null && { text: legacy, from: [{ record: 'What everyone alive knows, and who found it out' }] },
  );

  // ── Hard times ──
  const close = the('closeCall').filter((e) => e.over !== null);
  const well = the('gotWell');
  const lost = the('lostClose').filter((e) => !e.partner);
  chapter(
    'Hard times',
    close.length > 0 && {
      text: `It came close to dying ${listText(close.map((e) => inYear(`of ${e.cause}`, e)))}.`,
      from: own(...close),
    },
    well.length > 0 && {
      text: `It got over a serious illness in ${inYears(well)}.`,
      from: own(...well),
    },
    lost.length > 0 && {
      text: `It lost ${names(lost.map((e) => inYear(person(e.neighbourId), e)))}: few had done it as much good.`,
      from: own(...lost),
    },
  );

  // ── How it ended ──
  const years = age(death?.tick ?? now.tick);
  const grave = death?.grave;
  const body = grave
    ? ` ${person(grave.by)} buried it.`
    : death?.state === 'gone'
      ? ' Nobody ever buried it.'
      : death
        ? ' It isn’t buried yet.'
        : '';
  chapter(
    alive ? 'Today' : 'Its end',
    death
      ? {
          text: `It died of ${death.cause} ${when(death.tick)}${years ? `, ${years} old` : ''}.${body}`,
          from: [
            { record: `The list of the dead: day ${dayOf(death.tick)}, of ${death.cause}` },
            ...own(...the('died'), ...the('wasBuried')),
          ],
        }
      : { text: `It is alive${years ? `, and ${years} old` : ''}.`, from: [register] },
  );
  return chapters;
}

/** What somebody was told about. */
function subjectOf(e: LifeDetail['taught'][number]['entry']): string {
  if (e.kind === 'toldFact') return e.herb ? 'which herb heals' : TOPIC_WORDS[e.topic];
  return e.kind === 'toldBerry' ? foodName(e.food) : `how little grows in ${e.season}`;
}

/** A record in words. `own`: whose life it is, and its whole diary, which says whether something was the first of its sort. */
export function sourceText(
  source: Source,
  own: { id: number; diary: readonly DiaryEntry[] },
  { person }: Naming,
): string {
  if ('record' in source) return source.record;
  const { whose, entry } = source;
  const line = `day ${dayOf(entry.tick)}: ${diaryText(entry, whose === own.id ? own.diary.slice(0, own.diary.indexOf(entry)) : [], person, whose)}`;
  return whose === own.id ? `Its diary, ${line}` : `The diary of ${person(whose)}, ${line}`;
}
