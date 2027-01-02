import { expect, test, type Page } from '@playwright/test';
import {
  createWorld,
  everyDeath,
  expectations,
  momentOf,
  personById,
  shapingDay,
  step,
  TICKS_PER_DAY,
  type Villager,
  worthSoFar,
} from '../src/sim';
import { worldToText } from '../src/storage/kept/format';

async function currentTick(page: Page): Promise<number> {
  return Number(await page.getByTestId('day').getAttribute('data-tick'));
}

/** Shows one of the villager panel's tabs. */
async function openTab(page: Page, name: 'Overview' | 'Life' | 'Family' | 'Work' | 'Why' | 'Learned'): Promise<void> {
  await page.getByRole('tab', { name }).click();
  await expect(page.getByRole('tabpanel', { name })).toBeVisible();
}

const villagerList = (page: Page) => page.getByRole('listbox', { name: 'Villagers' });

/** Shows a villager by name, from the list under the name in the panel. */
async function show(page: Page, name: string): Promise<void> {
  await page.getByTitle('Show another villager').click();
  await page.getByRole('combobox', { name: 'Find a villager' }).fill(name);
  await villagerList(page)
    .getByRole('option')
    .filter({ has: page.getByText(name, { exact: true }) })
    .click();
  await expect(page.getByRole('complementary')).toHaveAccessibleName(`Selected villager: ${name}`);
}

/**
 * Whom a test can count on in the village "riverbend". The engine lives through the same days here as in the browser, so
 * these are worked out, and a rule that gives the village another life needs no new names.
 */
function peopleOfRiverbend() {
  const world = createWorld('riverbend', { villages: 2 });
  const live = (until: number) => {
    while (world.tick < until) step(world);
  };
  const buried = () => everyDeath(world).filter((d) => d.grave);
  live(10 * TICKS_PER_DAY);
  const ateEarly = world.villagers.filter((v) => v.alive && v.learning.updates.some((u) => u.source === 'own'));
  const mornings: string[] = [];
  while (buried().length === 0) {
    if (world.tick % TICKS_PER_DAY === 0) mornings.push(worldToText(world));
    step(world);
  }
  const firstBuried = personById(world, buried()[0]!.id)!.name;
  /** Someone alive then who has weighed a portion of berries, chosen a bush, and found out whose company does it good. */
  const weighed = (v: Villager) =>
    v.learning.lastPortion !== null &&
    v.learning.lastPortion.gain > 0 &&
    v.learning.lastBush !== null &&
    v.mind.beliefs.ties.length === 16 &&
    v.mind.beliefs.ties.some((t) => worthSoFar(t) > 20);
  /** Someone who by then has treated the sick, seen which herb heals and left an ill neighbour to others. */
  const foundHerb = (v: Villager) => {
    const relief = v.mind.beliefs.herbRelief[world.herbs.heals];
    return v.skills.healing.loads > 0 && relief.count > 0 && !relief.told && v.mind.left.healing.times > 0;
  };
  /** Someone for whom one day counts most in what it expects of something, as its diary tells. */
  const wasShaped = (v: Villager) =>
    expectations(v.mind.beliefs).some((e) => {
      const most = shapingDay(e);
      return most !== null && momentOf(v.diary, e, most.day) !== undefined;
    });
  let [weighers, healers, shaped] = [weighed, foundHerb, wasShaped].map((is) =>
    world.villagers.filter((v) => v.alive && is(v)),
  );
  // The test looks some days after the funeral, so what it looks for has to stay true for a while.
  for (let day = 1; day <= 12; day++) {
    live(world.tick + TICKS_PER_DAY);
    weighers = weighers!.filter((v) => v.alive && weighed(v));
    healers = healers!.filter((v) => v.alive && foundHerb(v));
    shaped = shaped!.filter((v) => v.alive && wasShaped(v));
  }
  live(45 * TICKS_PER_DAY);
  const name = (some: Villager[] | undefined) => some!.find((v) => v.alive)!.name;
  return {
    firstBuried,
    /** The village some two days before that funeral. */
    beforeFuneral: mornings.at(-3)!,
    ateEarly: name(ateEarly),
    weighed: name(weighers),
    foundHerb: name(healers),
    shaped: name(shaped),
  };
}

/** Width of the view in playwright.config.ts. */
const VIEW_WIDTH = 1440;

/**
 * Screen point over the river for seed "riverbend" with the default camera at
 * 1440×900. Update it if the camera framing or terrain generation changes.
 */
const RIVER_POINT = { x: 1235, y: 690 };

test('opens straight into a moving village without errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });

  await page.goto('/');
  // The first load builds the world and compiles shaders in software rendering: allow for a busy machine.
  await expect(page.getByTestId('population')).toHaveText(/25 people/);
  await expect(page.getByText('Try a drought. Can the village still find food?')).toBeVisible();
  // The granary starts unbuilt: villagers cut the wood for it.
  await expect(page.getByTestId('granary')).toContainText(/Granary \d+ of (20 logs|120 grain)/);
  await expect(page.getByTestId('campfire')).toContainText(/Campfire \d+ of 40 firewood/);
  // There is one way into each view: the tabs, named as the views are.
  await expect(page.getByRole('navigation', { name: 'Views' })).toHaveText('WorldVillagersCompare worlds');
  await expect(page.getByRole('button', { name: 'Compare worlds' })).toHaveCount(1);
  // Nobody is singled out: no name is shown until a villager is pointed at or selected.
  await expect(page.locator('.name-tag:visible')).toHaveCount(0);

  const canvas = page.locator('canvas');
  await expect(canvas).toBeVisible();
  // The canvas fills the viewport once React Three Fiber has measured it.
  await expect.poll(async () => (await canvas.boundingBox())?.width).toBe(1440);
  expect((await canvas.boundingBox())?.height).toBe(900);

  const before = await currentTick(page);
  await expect.poll(() => currentTick(page)).toBeGreaterThan(before);
  expect(errors).toEqual([]);
});

test('Space pauses and resumes the world', async ({ page }) => {
  await page.goto('/');
  await expect.poll(() => currentTick(page)).toBeGreaterThan(0);

  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Resume (Space)' })).toBeVisible();
  // A snapshot already in flight when Space is pressed may still arrive.
  await page.waitForTimeout(250);
  const frozen = await currentTick(page);
  await page.waitForTimeout(800);
  expect(await currentTick(page)).toBe(frozen);

  await page.keyboard.press('Space');
  await expect.poll(() => currentTick(page)).toBeGreaterThan(frozen);
});

test('a seed in the URL changes the world', async ({ page }) => {
  await page.goto('/?seed=dry-summer');
  await expect(page.getByTestId('population')).toHaveText(/25 people/);
});

test('any village is two clicks away: up to see the whole valley, and down on a name', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('population')).toHaveText(/25 people/);
  const names = page.locator('.village-tag:visible');
  await expect(names).toHaveCount(0);
  // From wherever the camera is, also with somebody's panel open.
  await page.getByRole('button', { name: 'Meet a villager' }).click();
  await page.getByRole('button', { name: 'The whole valley' }).click();
  await expect(names).toHaveText([/^Riverbend 25$/, /^Barleybrook 25$/]);
  await expect(page.getByRole('complementary')).toHaveCount(0);
  await names.first().click();
  await expect(names).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'The whole valley' })).toHaveAttribute('aria-pressed', 'false');
});

test('drought changes regrowth immediately, and rain restores it', async ({ page }) => {
  await page.goto('/');
  // The sandbox starts in spring; what the season does to food is said under More.
  await expect(page.getByTestId('day')).toContainText('Spring');
  await expect(page.getByTestId('season')).toHaveText(/Spring, day \d+$/);
  await expect(page.getByTestId('growth')).toBeHidden();
  await page.getByText('More about the village').click();
  await expect(page.getByTestId('growth')).toBeVisible();
  await expect(page.getByTestId('growth')).toContainText('berries grow at 120% of the summer rate');
  await expect(page.getByTestId('weather')).toHaveText(/Normal rainfall/);
  await page.getByRole('button', { name: 'Drought', exact: true }).click();
  await expect(page.getByTestId('weather')).toHaveText(
    // 20% and 80% of a spring's growth.
    /Drought Regrowth: (amber 24%, violet 96%|amber 96%, violet 24%)\./,
  );
  await page.getByRole('button', { name: 'Rain' }).click();
  await expect(page.getByTestId('weather')).toHaveText(/Normal rainfall/);
});

test('the opening prompt starts the drought it suggests', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('population')).toHaveText(/25 people/);
  await page.getByRole('button', { name: 'Start a drought' }).click();
  await expect(page.getByTestId('weather')).toHaveText(/^Drought/);
  await expect(page.getByText('Try a drought.')).toBeHidden();
});

test('your villager wears the chosen colours, can be found again, and comes back in a new world', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?seed=riverbend');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByTestId('population')).toHaveText(/25 people/);
  await page.getByRole('button', { name: 'Create a villager' }).click();
  let dialog = page.getByRole('dialog', { name: 'Create a villager' });
  await expect(dialog.getByRole('heading', { name: 'Bring back one of your villagers' })).toBeHidden();
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Ottilie');
  await dialog.getByRole('radio', { name: 'Rose' }).check();
  await dialog.getByRole('radio', { name: 'Blond' }).check();
  await dialog.getByRole('button', { name: 'Add to the valley' }).click();
  const panel = page.getByRole('complementary', { name: 'Selected villager: Ottilie' });
  await expect(panel).toBeVisible();

  // Find it again from the world card.
  await panel.getByRole('button', { name: 'Close (Escape)' }).click();
  await expect(panel).toBeHidden();
  await page.getByRole('group', { name: 'Your villagers' }).getByRole('button', { name: 'Find Ottilie' }).click();
  await expect(panel.getByRole('button', { name: 'Following Ottilie' })).toHaveAttribute('aria-pressed', 'true');

  // A new world: Ottilie is kept in the browser and can be brought back.
  await panel.getByRole('button', { name: 'Close (Escape)' }).click();
  await page.getByRole('button', { name: 'New world' }).click();
  await expect(page.getByRole('group', { name: 'Your villagers' })).toBeHidden();
  await expect(page.getByTestId('population')).toHaveText(/25 people/);
  await page.getByRole('button', { name: 'Create a villager' }).click();
  dialog = page.getByRole('dialog', { name: 'Create a villager' });
  await expect(dialog.getByText('They join knowing nothing', { exact: false })).toBeVisible();
  await dialog.getByRole('button', { name: 'Bring back Ottilie' }).click();
  await expect(panel).toBeVisible();
  await expect(page.getByTestId('population')).toHaveText(/26 people/);
  await expect(page.getByRole('group', { name: 'Your villagers' })).toContainText('Ottilie');
});

test('Meet a villager opens a random villager’s panel with real needs, labelled and followed', async ({ page }) => {
  // Many clicks, and in software rendering each waits a second or two for its frames.
  test.setTimeout(90_000);
  await page.goto('/');
  await expect(page.getByTestId('population')).toHaveText(/25 people/);
  await page.getByRole('button', { name: 'Meet a villager' }).click();
  const panel = page.getByRole('complementary', { name: /^Selected villager: / });
  await expect(panel).toBeVisible();
  const name = (await panel.getByRole('heading', { level: 2 }).textContent()) ?? '';
  await expect(panel.getByTestId('task')).not.toBeEmpty();
  // On the first day nobody has worked long enough to go by it.
  await expect(panel.getByTestId('main-work')).toHaveText('No main work');
  await expect(panel.getByTestId('personality')).toHaveText(/\.$/);
  await expect(panel.getByRole('meter', { name: 'Hunger' })).toBeVisible();
  await expect(panel.getByRole('meter', { name: 'Company' })).toBeVisible();
  await expect(panel.getByRole('button', { name: `Following ${name}` })).toHaveAttribute('aria-pressed', 'true');
  // The tabs work with the arrow keys, and stay as they are when another villager is shown.
  await expect(panel.getByRole('region', { name: 'Its last choice' })).toContainText(
    /chosen on day|No choice made yet/,
  );
  await panel.getByRole('tab', { name: 'Overview' }).focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await expect(panel.getByRole('tab', { name: 'Work' })).toBeFocused();
  await expect(panel.getByRole('tab', { name: 'Work' })).toHaveAttribute('aria-selected', 'true');
  await expect(panel.getByTestId('main-work-reason')).toHaveText(/it worked \d+\.\d days: too little to say/);
  await expect(panel.getByRole('meter', { name: 'Hunger' })).toBeHidden();
  await show(page, name === 'Mira' ? 'Nico' : 'Mira');
  await expect(page.getByTestId('work')).toBeVisible();
  await show(page, name);
  // The selected villager is labelled (a label whose root remounted used to render empty).
  await expect(page.locator('.name-tag.selected', { hasText: name })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
});

test('the panel gives everyone’s age, and what it does to the strength of the young and the old', async ({ page }) => {
  // Three people looked up one after the other, in software 3D.
  test.setTimeout(90_000);
  await page.goto('/?seed=riverbend');
  await expect(page.getByTestId('population')).toHaveText(/25 people/);
  await page.getByText('More about the village').click();
  await expect(page.getByTestId('ages')).toHaveText('3 children, 18 grown up, 4 old');
  await page.getByRole('button', { name: 'Meet a villager' }).click();
  const age = page.getByTestId('age');
  const vigour = page.getByTestId('vigour');
  await show(page, 'Fenna');
  await expect(age).toHaveText('Child, 1 year');
  await expect(vigour).toHaveText(/^It is still growing, and has 6\d% of the strength it will have at 2 years\.$/);
  await show(page, 'Kestrel');
  await expect(age).toHaveText('Old, 8 years');
  await expect(vigour).toHaveText(/^It is old, and 9\d% of its strength is left\.$/);
  await show(page, 'Dalia');
  await expect(age).toHaveText(/^Grown up, [45] years$/);
  await expect(vigour).toHaveCount(0);
});

test('villagers can be pointed at and clicked in the 3D view, with the mouse over it while it loads', async ({
  page,
}) => {
  // A pointer over the view as the villagers appear used to fix their hit bounds before they
  // were placed, so no villager could ever be hovered or clicked.
  test.setTimeout(120_000);
  // Only once the page has begun to load: a move sent while the browser switches to it can hang for good.
  await page.goto('/?seed=riverbend', { waitUntil: 'commit' });
  const population = page.getByTestId('population');
  let paused = false;
  for (let i = 0; i < 20 || !paused; i++) {
    await page.mouse.move(700 + (i % 10) * 8, 500);
    // Paused at once: the storm of the first days sends people into their tents, where they can't be pointed at.
    if (!paused && (await population.isVisible())) {
      await page.keyboard.press('Space');
      paused = true;
    }
    await page.waitForTimeout(50);
  }
  await expect(page.getByRole('button', { name: 'Resume (Space)' })).toBeVisible();
  await expect(population).toHaveText(/25 people/);

  // The browser hands over a mouse move once per drawn frame, and software rendering draws only one or two a second.
  // So wait for frames, not for milliseconds: otherwise the pointer skips villagers, and the tag is still a neighbour's.
  const frames = (count: number) =>
    page.evaluate(`new Promise((done) => {
      const next = (left) => (left > 0 ? requestAnimationFrame(() => next(left - 1)) : done());
      next(${count});
    })`);
  const selected = page.locator('.name-tag.selected');
  let found: { x: number; y: number } | null = null;
  // Now and then the villager met is one of the few inside a tent, who can't be pointed at. Then meet another.
  for (let met = 0; met < 3 && !found; met++) {
    // Where a villager is on screen: its name tag while selected. Then nobody is selected, and the pointer looks below it.
    await page.getByRole('button', { name: 'Meet a villager' }).click();
    // The tag is named at once, but only the next frame puts it where the villager is.
    await expect(selected).toBeVisible();
    await frames(2);
    // The camera glides until the villager is in the middle of the view.
    await expect
      .poll(async () => {
        const tag = await selected.boundingBox();
        return tag ? Math.abs(tag.x + tag.width / 2 - VIEW_WIDTH / 2) : Infinity;
      })
      .toBeLessThan(1);
    const box = await selected.boundingBox();
    if (!box) throw new Error('The selected villager has no name tag');
    await page.keyboard.press('Escape');
    await expect(page.locator('.name-tag:visible')).toHaveCount(0);
    const x = box.x + box.width / 2;
    for (let y = box.y + box.height + 4; y < box.y + box.height + 90 && !found; y += 6) {
      await page.mouse.move(x, y);
      await frames(2);
      if ((await page.locator('body').getAttribute('style'))?.includes('cursor: pointer')) found = { x, y };
    }
  }
  expect(found).not.toBeNull();
  await frames(3);
  const tag = page.locator('.name-tag:visible');
  await expect(tag).toHaveCount(1);
  const name = (await tag.textContent()) ?? '';
  await page.mouse.click(found?.x ?? 0, found?.y ?? 0);
  await expect(page.getByRole('complementary', { name: `Selected villager: ${name}` })).toBeVisible();
});

test("a villager's learned preferences show a real decision and the value it changed", async ({ page }) => {
  // Waits for a whole foraging trip at 4×.
  test.setTimeout(120_000);
  await page.goto('/?seed=riverbend');
  await page.getByRole('button', { name: 'Meet a villager' }).click();
  const { ateEarly: name } = peopleOfRiverbend();
  await show(page, name);
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('4');
  await openTab(page, 'Learned');
  const learned = page.getByRole('region', { name: `What ${name} has learned about food` });
  // Amber, violet, fish, searching, the granary and a food drop.
  await expect(learned.getByRole('listitem')).toHaveCount(6);
  await expect(learned).toContainText(/Right now |hasn't learned anything yet/);
  // Someone decides what to seek once they are hungry, and the value moves once the trip is over.
  await openTab(page, 'Why');
  await expect(page.getByTestId('decision')).toContainText(/Chose|random try|Searched for new food/, {
    timeout: 45_000,
  });
  await expect(page.getByTestId('decision')).toContainText(/Result: .* → /, { timeout: 45_000 });
  // What the best value is made of, sense by sense, from its own network; early on, no sense may stand out yet.
  await openTab(page, 'Learned');
  await expect(learned.getByTestId('value-parts')).toContainText(
    /right now: .*(from its baseline and other senses|with no sense standing out)/,
  );
});

test('a created villager joins with the chosen traits, labelled and selected', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?seed=riverbend');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByTestId('population')).toHaveText(/25 people/);
  // Paused, or later events push its joining off the list of recent ones before this gets to look.
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Resume (Space)' })).toBeVisible();
  await page.getByRole('button', { name: 'Create a villager' }).click();
  const dialog = page.getByRole('dialog', { name: 'Create a villager' });
  await expect(dialog).toBeVisible();

  const add = dialog.getByRole('button', { name: 'Add to the valley' });
  await add.click();
  await expect(dialog.getByRole('alert')).toHaveText('Give your villager a name.');
  await dialog.getByRole('textbox', { name: 'Name' }).fill('mira');
  await add.click();
  await expect(dialog.getByRole('alert')).toHaveText('Someone here already has that name.');

  await dialog.getByRole('textbox', { name: 'Name' }).fill('Ottilie');
  await dialog.getByRole('slider', { name: 'Stamina' }).fill('1.5');
  await expect(dialog.getByText('Walking costs 6.7 energy a day, standing 1.3.', { exact: false })).toBeVisible();
  await expect(dialog).toContainText('what work it is good at: nobody knows that yet');
  await dialog.getByRole('slider', { name: 'Restfulness' }).fill('1.5');
  await expect(dialog.getByText('Weighs tiredness 0.4 points an energy point', { exact: false })).toBeVisible();
  await add.click();

  await expect(dialog).toBeHidden();
  const panel = page.getByRole('complementary', { name: 'Selected villager: Ottilie' });
  await openTab(page, 'Life');
  await expect(panel.getByRole('region', { name: 'Recent events' })).toContainText('Joined the village');
  await expect(panel.getByRole('region', { name: 'Diary' })).toContainText('Joined the village');
  await openTab(page, 'Work');
  await expect(panel.getByRole('region', { name: 'Work' })).toContainText('doesn’t know what it is good at');
  await openTab(page, 'Overview');
  await expect(panel.getByTestId('personality')).toHaveText('Tires slowly and rests often.');
  await expect(panel.getByTestId('age')).toHaveText(/^Grown up, [2-5] years$/);
  await panel.getByText("Ottilie's traits").click();
  await expect(panel.getByRole('region', { name: 'Traits' })).toContainText('Stamina 1.5×');
  await expect(panel.getByRole('button', { name: 'Following Ottilie' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('population')).toHaveText(/26 people/);
  // A created villager stays labelled when it isn't selected: it is yours.
  await panel.getByRole('button', { name: 'Close (Escape)' }).click();
  await expect(page.locator('.name-tag:not(.selected)', { hasText: 'Ottilie' })).toBeVisible();
});

test('the Storm tool gathers clouds in the sandbox, and a storm is on its way', async ({ page }) => {
  await page.goto('/?seed=riverbend');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByTestId('sky')).toHaveText('Clear skies');
  const storm = page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: 'Storm' });
  await storm.click();
  await expect(page.getByTestId('sky')).toHaveText(/^Storm in \d\.\d days? Clouds are gathering\.$/);
  await expect(storm).toBeDisabled();
  await expect(page.getByTestId('housing')).toContainText('in tents');
});

test('food can be dropped on land but not in the river', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.getByTestId('dropped')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add food' }).click();

  // The ground takes the pointer only once the 3D view is there. Then it says beside it what a click would do.
  await expect(async () => {
    await page.mouse.move(RIVER_POINT.x - 8, RIVER_POINT.y);
    await page.mouse.move(RIVER_POINT.x, RIVER_POINT.y, { steps: 4 });
    await expect(page.locator('.place-hint.invalid')).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 40_000 });
  await page.mouse.click(RIVER_POINT.x, RIVER_POINT.y);
  await expect(page.getByRole('alert')).toHaveText('Food would wash away in the river.');

  await page.mouse.move(820, 700, { steps: 4 });
  await page.mouse.click(820, 700);
  await expect(page.getByTestId('dropped')).toHaveText('12 portions dropped');

  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'true');
});

test('The Long Dry shows its goal and counts down the food drops', async ({ page }) => {
  await page.goto('/?seed=riverbend');
  await page.getByRole('button', { name: 'Play The Long Dry' }).click();
  await expect(page.getByTestId('goal')).toContainText('Keep 45 of 50 alive through day 30');
  await expect(page).toHaveURL(/mode=challenge/);
  const tools = page.getByRole('navigation', { name: 'Tools' });
  await expect(tools.getByRole('button', { name: 'Drought', exact: true })).toHaveCount(0);
  await expect(tools.getByRole('button', { name: /Rain burst/ })).toBeDisabled(); // no drought before day 6
  await expect(tools.getByRole('button', { name: /Add food/ })).toContainText('3 left');
  await expect(page.getByRole('button', { name: 'Create a villager' })).toHaveCount(0);

  await tools.getByRole('button', { name: /Add food/ }).click();
  await page.mouse.move(820, 700, { steps: 4 });
  await page.mouse.click(820, 700);
  await expect(tools.getByRole('button', { name: /Add food/ })).toContainText('2 left');
  // The tool disarms after each drop in the challenge.
  await expect(tools.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'true');

  // Back in the sandbox Space pauses: the button that was pressed used to turn into World of the day and keep the focus.
  await page.getByRole('button', { name: 'Back to the sandbox' }).click();
  await expect(page.getByRole('button', { name: 'World of the day' })).toBeVisible();
  await page.keyboard.press('Space');
  await expect(page.getByRole('button', { name: 'Resume (Space)' })).toBeVisible();
  await expect(page.getByTestId('goal')).toHaveCount(0);
});

test('The Long Winter shows its goal, runs from autumn and keeps its thaws for winter', async ({ page }) => {
  await page.goto('/?seed=riverbend');
  await page.getByRole('button', { name: 'Play The Long Winter' }).click();
  await expect(page.getByTestId('goal')).toContainText('Keep 30 of 50 alive through day 60');
  await expect(page).toHaveURL(/mode=winter/);
  await expect(page.getByTestId('season')).toHaveText(/Autumn, day 1$/);
  await expect(page.getByTestId('weather')).toHaveText('Winter from day 31');
  const thaw = page.getByRole('navigation', { name: 'Tools' }).getByRole('button', { name: /Thaw/ });
  await expect(thaw).toContainText('2 left');
  await expect(thaw).toBeDisabled(); // nothing to thaw in autumn
  // The address opens the same challenge again.
  await page.reload();
  await expect(page.getByTestId('goal')).toContainText('Keep 30 of 50');
});

test('reloading resumes the saved world instead of starting over', async ({ page }) => {
  await page.goto('/?seed=riverbend');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('4');
  const day = page.getByTestId('day');
  await expect.poll(async () => Number(await day.getAttribute('data-tick')), { timeout: 20_000 }).toBeGreaterThan(150);
  await page.keyboard.press('Space'); // pausing saves
  await page.waitForTimeout(500);
  const savedTick = Number(await day.getAttribute('data-tick'));

  await page.reload();
  await expect.poll(async () => Number(await day.getAttribute('data-tick'))).toBeGreaterThanOrEqual(savedTick);
});

const savedVillages = (page: Page) => page.getByRole('dialog', { name: 'Saved villages' });
const villageRow = (page: Page, name: string) => savedVillages(page).getByRole('listitem').filter({ hasText: name });

test('villages are kept side by side, named, opened again where they were, and deleted', async ({ page }) => {
  // Four worlds, one after the other, in software 3D.
  test.setTimeout(90_000);
  await page.goto('/?seed=riverbend');
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('4');
  await expect.poll(() => currentTick(page), { timeout: 20_000 }).toBeGreaterThan(70);
  const left = await currentTick(page);

  // A challenge doesn't cost the village, and there is a way back to it.
  await page.getByRole('button', { name: 'Play The Long Dry' }).click();
  await expect(page.getByTestId('goal')).toBeVisible();
  await page.getByRole('button', { name: 'Back to the sandbox' }).click();
  await expect(page.getByRole('heading', { name: 'Riverbend' })).toBeVisible();
  expect(await currentTick(page)).toBeGreaterThanOrEqual(left);

  // Nor does another village.
  await page.getByRole('button', { name: 'Saved villages' }).click();
  await savedVillages(page).getByRole('button', { name: 'Start a new village' }).click();
  await expect(page.getByRole('heading', { name: 'Riverbend' })).toHaveCount(0);
  await expect.poll(() => currentTick(page)).toBeLessThan(left);
  await page.getByRole('button', { name: 'Saved villages' }).click();
  await savedVillages(page).getByRole('listitem').filter({ hasText: 'open now' }).getByText('Rename').click();
  await page.keyboard.type('Second Try');
  await page.keyboard.press('Enter');
  await expect(villageRow(page, 'Second Try')).toContainText('open now');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Second Try' })).toBeVisible();
  await page.getByRole('button', { name: 'Saved villages' }).click();
  await expect(villageRow(page, 'Riverbend')).toContainText(/Day \d+ · \d+ people · played/);
  await villageRow(page, 'Riverbend').getByRole('button', { name: 'Open Riverbend' }).click();
  await expect(page.getByRole('heading', { name: 'Riverbend' })).toBeVisible();
  await expect(page).toHaveURL(/seed=riverbend/);
  expect(await currentTick(page)).toBeGreaterThanOrEqual(left);

  // Deleting asks first.
  await page.getByRole('button', { name: 'Saved villages' }).click();
  await villageRow(page, 'Second Try').getByRole('button', { name: 'Delete Second Try' }).click();
  await savedVillages(page).getByRole('button', { name: 'Keep it' }).click();
  await villageRow(page, 'Second Try').getByRole('button', { name: 'Delete Second Try' }).click();
  await savedVillages(page).getByRole('button', { name: 'Delete for good' }).click();
  await expect(villageRow(page, 'Second Try')).toHaveCount(0);
  await expect(villageRow(page, 'Riverbend')).toBeVisible();
});

test('the village saved before there were several is still there, and a too old one is not lost silently', async ({
  page,
}) => {
  // The village opens three times, in software 3D.
  test.setTimeout(90_000);
  await page.goto('/?seed=riverbend');
  await expect.poll(() => currentTick(page), { timeout: 20_000 }).toBeGreaterThan(20);
  await page.keyboard.press('Space'); // pausing saves
  await page.waitForTimeout(500);
  const saved = await currentTick(page);
  /** Puts the one village back as it was saved then. The page is one without the app, which would save meanwhile. */
  const asBefore = async (engineVersion: string) => {
    await page.goto('/favicon.svg');
    // Browser code, so passed as text.
    await page.evaluate(`new Promise((resolve) => {
      const request = indexedDB.open('eonescence', 1);
      request.onsuccess = () => {
        const tx = request.result.transaction('saves', 'readwrite');
        const store = tx.objectStore('saves');
        const worlds = store.getAll(IDBKeyRange.bound('world:', 'world:z'));
        worlds.onsuccess = () => {
          const [world] = worlds.result;
          world.engineVersion = ${engineVersion};
          store.clear();
          store.put({ engineVersion: world.engineVersion, savedAt: 0, world }, 'autosave');
        };
        tx.oncomplete = () => {
          request.result.close();
          resolve();
        };
      };
    })`);
    await page.goto('/');
  };

  await asBefore('world.engineVersion');
  await expect(page.getByRole('heading', { name: 'Riverbend' })).toBeVisible();
  expect(await currentTick(page)).toBeGreaterThanOrEqual(saved);

  await asBefore('34');
  await expect(page.getByRole('alert')).toContainText('came from an older version');
  await page.getByRole('button', { name: 'Saved villages' }).click();
  await expect(villageRow(page, 'too old to open')).toContainText('Riverbend');
  await expect(villageRow(page, 'too old to open').getByRole('button', { name: /^Open/ })).toHaveCount(0);
});

test('a tab left open does not undo what another tab played since', async ({ page, context }) => {
  // The second page stands still for up to 11 s while two villages are drawn in software 3D.
  test.setTimeout(120_000);
  await page.goto('/?seed=riverbend');
  await expect.poll(() => currentTick(page), { timeout: 20_000 }).toBeGreaterThan(20);
  await page.keyboard.press('Space');
  await page.waitForTimeout(500);
  const left = await currentTick(page);

  const other = await context.newPage();
  await other.goto('/?seed=riverbend');
  await expect.poll(() => currentTick(other), { timeout: 60_000 }).toBeGreaterThan(left + 60);
  await other.keyboard.press('Space');
  await other.waitForTimeout(500);
  const played = await currentTick(other);
  await other.close();

  await page.keyboard.press('Space');
  await expect.poll(() => currentTick(page)).toBeGreaterThan(left);
  await page.keyboard.press('Space');
  await expect(page.getByTestId('taken-over')).toContainText(
    'No longer saved here. Riverbend was opened in another tab',
  );
  expect(await currentTick(page)).toBeLessThan(played);
  await page.getByRole('button', { name: 'Go on from there' }).click();
  await expect.poll(() => currentTick(page)).toBeGreaterThanOrEqual(played);
  await expect(page.getByTestId('taken-over')).toHaveCount(0);
});

test('someone who dies is buried by a neighbour, and the panel shows the words on the grave', async ({ page }) => {
  test.setTimeout(150_000);
  const { firstBuried, beforeFuneral, weighed, foundHerb, shaped } = peopleOfRiverbend();
  await openVillage(page, beforeFuneral);
  await page.getByLabel('Simulation speed').selectOption('4');
  await page.getByRole('button', { name: 'Villagers', exact: true }).click();
  await show(page, firstBuried);
  await expect(page.getByTestId('epitaph')).toHaveText(
    /^\w+ \w+(, elder)?\. Died of [\w ]+ .+ on day \d+, aged \d+ years?\./,
    {
      timeout: 60_000,
    },
  );
  await expect(page.getByTestId('task')).toHaveText(/^Buried by \w+ on day \d+$/, { timeout: 60_000 });
  // The rest is about the living as they are now.
  await page.getByRole('button', { name: 'Pause (Space)' }).click();
  // From far off the card counts the dead of the whole valley.
  await page.getByRole('button', { name: 'The whole valley' }).click();
  await expect(page.getByTestId('lost')).toHaveText(/\d+ lost/);
  await page.getByRole('button', { name: 'Villagers', exact: true }).click();
  await show(page, firstBuried);
  // Its diary holds its whole life, from the first day to the grave.
  const diary = page.getByRole('region', { name: 'Diary' });
  await expect(diary).toContainText(/Was buried by \w+\./);
  await expect(diary).not.toContainText('with the first settlers');
  await diary.getByRole('button', { name: /^Read all \d+ entries$/ }).click();
  await expect(page.getByRole('tab', { name: 'Life' })).toBeFocused();
  await expect(page.locator('.events')).toContainText('Was buried by');
  await expect(diary).toContainText('Day 1 · spring');
  await expect(diary).toContainText(/Arrived (in \w+ )?with the first settlers\./);
  await expect(diary).toContainText(/Learned /);
  // What it learned is kept too, and told as past; what it last weighed isn't.
  await expect(page.getByRole('tab', { name: 'Why' })).toHaveCount(0);
  await openTab(page, 'Learned');
  await expect(page.getByTestId('learned')).toContainText(/In the end /);
  // Its life in a few sentences, each with the records it comes from. The names in it open that person.
  await openTab(page, 'Life');
  const life = page.getByRole('region', { name: 'Biography' });
  await expect(life).toContainText(
    / came (to \w+ )?with the first settlers.+It died of [\w ]+ in the \w+ of year 1.+ buried it\./,
  );
  await expect(life.getByRole('listitem')).toHaveCount(0);
  await life.getByRole('button', { name: 'Show where each sentence comes from' }).click();
  await expect(life.getByRole('listitem').last()).toHaveText(/^Its diary, day \d+: Was buried by \w+$/);
  const buriedBy = life.locator('.name-link').last();
  const name = await buriedBy.textContent();
  await buriedBy.click();
  await expect(page.getByRole('complementary', { name: `Selected villager: ${name}` })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Life' })).toBeFocused();
  await expect(life).toContainText('It buried ');
  await show(page, firstBuried);
  await openTab(page, 'Overview');
  // By then the living have told each other what they found out.
  await openTab(page, 'Overview');
  await page.getByRole('button', { name: 'Meet another villager' }).click();
  await openTab(page, 'Learned');
  await expect(page.getByTestId('telling')).toHaveText(/^Told neighbours something new \d+ times?\./);
  // Anyone who has eaten berries has weighed another portion.
  await show(page, weighed);
  await openTab(page, 'Why');
  await expect(page.getByTestId('weighing')).toContainText(
    /At hunger \d+, another portion of (amber|violet) berries was worth \+\d+\.\d points/,
  );
  // And chose a bush by how likely it thought it was to eat there, which it learns from how trips end.
  await expect(page.getByTestId('bush')).toContainText(
    /set out for (amber|violet) berries .+ It expected a \d+% chance of eating there\./,
  );
  await expect(page.getByTestId('bush')).toContainText(/Learned from \d+ trips? of its own and \d+ it saw\./);
  // It has found out who does it good, and every tie says what it comes from.
  await openTab(page, 'Learned');
  await expect(page.getByTestId('ties')).toContainText(/Friends?: [\w, ]+, for |\w+ did it most good so far, for /);
  await expect(page.getByTestId('ties')).toContainText(/So it cares for them \d\.\d× as much as for a stranger/);
  const ties = page.getByTestId('ties').locator('.tie');
  await expect(ties).toHaveCount(16);
  for (const tie of await ties.all())
    expect(await tie.locator('.tie-experiences').textContent()).toMatch(/points|did nothing/);
  // Where one day counts for most in what it expects, the panel leads to that day in its diary.
  await show(page, shaped);
  await openTab(page, 'Learned');
  const since = page.locator('.world-facts .since').first();
  await expect(since).toHaveText(
    /^Above all since the \w+ of year 1: without day \d+ it would (know nothing of|think that) .+\.$/,
  );
  const dayLink = since.getByRole('button');
  const day = (await dayLink.textContent())!.replace('day', 'Day');
  await dayLink.click();
  await expect(page.getByRole('tab', { name: 'Life' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('.timeline > li:focus .timeline-day')).toContainText(`${day} ·`);
  // Someone has found out which herb heals, and the others hear of it.
  await expect(page.getByTestId('herbs')).toHaveText(
    /^(Yarrow|Tansy|Mallow|Borage) heals: \w+ found out on day \d+ · \d+ of \d+ know$/,
  );
  await show(page, foundHerb);
  await openTab(page, 'Work');
  await expect(page.getByTestId('healer-herb')).toHaveText(/^Gives \w+: it has seen that help\.$/);
  // What it is good at it finds out from its own work.
  await expect(page.getByTestId('work')).toContainText(/Made the sick better (once|twice|\d+ times)/);
  // And what others do it finds out from what became of the work it left.
  await expect(page.getByTestId('left-to-others')).toContainText(/\d+ of \d+ ill neighbours were treated/);
  // From whoever found the herb, the chronicle leads step by step to somebody who goes by it today.
  const finder = /: (\w+) found out/.exec((await page.getByTestId('herbs').textContent())!)![1]!;
  await page.getByRole('button', { name: 'Chronicle' }).click();
  await page.getByRole('button', { name: 'Ideas' }).click();
  const ideas = page.getByRole('region', { name: 'Ideas' });
  await expect(ideas).toContainText(
    new RegExp(`^.*${finder} was the first to know that \\w+ heals\\. In all, \\d+ people`),
  );
  const way = ideas.locator('.timeline > li');
  await expect(way.first()).toContainText(new RegExp(`^${finder}Tried \\w+, and found out in the \\w+ of year 1\\.`));
  await expect(way.last()).toContainText(/year 1\.(Lived in \w+ then\. )?Alive/);
  // At each step everyone else who had it from the same person: pressing one turns off there.
  await way
    .first()
    .getByText(/^\d+ people first had it from /)
    .click();
  const pupil = way.first().locator('.person').last();
  const turned = (await pupil.locator('.person-name').textContent())!.replace('† ', '');
  await pupil.click();
  await expect(way).toHaveCount(2);
  await expect(way.last()).toBeFocused();
  await expect(way.last()).toContainText(new RegExp(`^${turned}(Was told by|Saw|Was ill, and) ${finder}`));
});

/** Opens a village that the engine has lived up to here, as a saved one. `text` is from `worldToText`. */
async function openVillage(page: Page, text: string): Promise<void> {
  // A page without the app, so that the save is in place before it starts.
  await page.goto('/favicon.svg');
  // Browser code, so passed as text.
  await page.evaluate(`new Promise((resolve, reject) => {
    const bytes = (_, value) => (value && value.bytes ? Uint8Array.from(value.bytes) : value);
    const world = JSON.parse(${JSON.stringify(text)}, bytes);
    const request = indexedDB.open('eonescence', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('saves');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const tx = request.result.transaction('saves', 'readwrite');
      tx.objectStore('saves').put({ engineVersion: world.engineVersion, savedAt: 0, world }, 'autosave');
      tx.oncomplete = () => {
        request.result.close();
        resolve();
      };
    };
  })`);
  await page.goto('/');
}

test('a couple has a child, who comes into the village while it is watched', async ({ page }) => {
  test.setTimeout(90_000);
  // The engine lives alone up to the evening before the first birth.
  const world = createWorld('riverbend', { villages: 2 });
  let evening = '';
  while (!world.villagers.some((v) => v.parents)) {
    if ((world.tick + 12) % TICKS_PER_DAY === 0) evening = worldToText(world);
    step(world);
  }
  const child = world.villagers.at(-1)!;
  const [one, other] = child.parents!.map((id) => world.villagers.find((v) => v.id === id)!.name);

  await openVillage(page, evening);
  await page.getByRole('button', { name: 'Meet a villager' }).click();
  // In the list as soon as it is born, without loading the village anew.
  await show(page, child.name);
  const panel = page.getByRole('complementary');
  await expect(page.getByTestId('age')).toHaveText(/^Baby, \d+ days?$/);
  await expect(page.getByTestId('family')).toContainText(`Child of ${one} and ${other}.`);
  // It can do nothing for itself, but it has needs, and somebody holds it or it sleeps at home.
  await expect(page.getByTestId('baby')).toContainText('Someone has to feed it');
  await expect(page.getByTestId('task')).toHaveText(/^(In \w+'s arms|Asleep at home)$/);
  await expect(panel.getByRole('region', { name: 'Needs' })).toHaveText(
    /^\s*Hunger\s*\d+\s*Health\s*\d+\s*Warmth\s*\d+$/,
  );
  // It has done and decided nothing yet.
  await expect(panel.getByRole('tab')).toHaveText(['Overview', 'Life', 'Family']);
  // Its traits stand beside its parents'.
  await panel.getByText(`${child.name}'s traits`).click();
  await expect(panel.getByRole('columnheader')).toHaveText([child.name, one!, other!]);
  await expect(panel.getByRole('rowheader', { name: 'Strength' }).locator('..').getByRole('cell').first()).toHaveText(
    `${child.traits.strength.toFixed(1)}×`,
  );
  // From its tree a parent opens with the mouse, and the child again with the keyboard alone.
  await page.getByRole('button', { name: 'See its family tree' }).click();
  const tree = page.getByRole('group', { name: /^Family tree of / });
  await expect(tree.getByRole('button')).toHaveCount(3);
  await tree.getByRole('button', { name: new RegExp(`^${one} `) }).click();
  await expect(panel).toHaveAccessibleName(`Selected villager: ${one}`);
  await expect(tree.getByRole('button', { name: new RegExp(`^${one} `) })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(tree.getByRole('button', { name: new RegExp(`^${child.name} `) })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(panel).toHaveAccessibleName(`Selected villager: ${child.name}`);
  // It has the family name of one of them.
  const familyName = (name: string) => tree.getByRole('button', { name: new RegExp(`^${name} `) }).innerText();
  const names = await Promise.all([one!, other!, child.name].map(familyName));
  const [oneFamily, otherFamily, childFamily] = names.map((text) => text.split('\n').at(-1)!.trim());
  expect([oneFamily, otherFamily]).toContain(childFamily);
  await show(page, one!);
  await openTab(page, 'Overview');
  await expect(page.getByTestId('family')).toContainText(`A couple with ${other}. Has 1 child: ${child.name}.`);
  await page.getByRole('button', { name: 'Chronicle' }).click();
  await expect(page.getByRole('dialog', { name: 'Chronicle' })).toContainText(
    new RegExp(`${child.name} \\(day \\d+\\) to ${one} and ${other}`),
  );
});

test('comparing worlds runs both branches while the village waits', async ({ page }) => {
  await page.goto('/?seed=riverbend');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('4');
  await expect.poll(() => currentTick(page)).toBeGreaterThan(20);

  const before = await currentTick(page);
  const clicked = Date.now();
  await page.getByRole('button', { name: 'Compare worlds' }).click();
  await expect(page.getByTestId('branch-b')).toContainText('Drought');
  const opened = Date.now();
  const progress = page.getByRole('progressbar', { name: 'Days run' });
  await expect
    .poll(async () => Number(await progress.getAttribute('aria-valuenow')), { timeout: 20_000 })
    .toBeGreaterThanOrEqual(3);
  const panel = page.getByRole('region', { name: 'Experiment' });
  await expect(panel.locator('svg')).toHaveCount(3);
  await expect(panel).toContainText('Only the weather differs');
  await expect(page.getByTestId('experiment-summary')).toHaveText(/^By day \d+, (both worlds have|B has)/);

  // Choose what to compare: B stops learning; both restart from the same fork.
  const picker = page.getByRole('group', { name: 'What to compare' });
  await picker.getByRole('button', { name: 'No learning' }).click();
  await expect(picker.getByRole('button', { name: 'No learning' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('heading', { name: 'What if villagers stopped learning?' })).toBeVisible();
  await expect(page.getByTestId('branch-b')).toContainText('Random choices');
  await expect(panel).toContainText('in B they pick at random from now on');

  const leaving = Date.now();
  await page.getByRole('button', { name: 'Back to the world' }).click();
  await expect(page.getByTestId('day')).toBeVisible();
  const moved = (await currentTick(page)) - before;
  // The village may only move while the comparison is closed: 40 ticks a second at 4×. Buttons can
  // take seconds to respond in software 3D, so that time is measured rather than assumed.
  const insideSeconds = (leaving - opened) / 1000;
  const outsideSeconds = (Date.now() - clicked) / 1000 - insideSeconds;
  expect(insideSeconds).toBeGreaterThan(2);
  expect(moved).toBeLessThan(outsideSeconds * 40 + 40);
});

test('a simulation failure shows a restart screen with the error', async ({ page }) => {
  // A worker that reports an uncaught error 1.5 s after starting (browser code, so passed as text).
  await page.addInitScript({
    content: `{
      const RealWorker = window.Worker;
      window.Worker = class extends RealWorker {
        constructor(url, options) {
          super(url, options);
          setTimeout(() => this.dispatchEvent(new ErrorEvent('error', { message: 'test failure' })), 1500);
        }
      };
    }`,
  });
  await page.goto('/');
  const dialog = page.getByRole('alertdialog', { name: 'The village stopped' });
  await expect(dialog).toContainText('Error: test failure');
  await expect(dialog.getByRole('button', { name: 'Reload' })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Start a new village' })).toBeVisible();
});

test('without WebGL the page explains why nothing is drawn', async ({ page }) => {
  await page.addInitScript({ content: 'HTMLCanvasElement.prototype.getContext = () => null;' });
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Eonescence needs WebGL');
});

test('How it learns shows the measured comparison and closes with Escape', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'How it learns' }).click();
  const dialog = page.getByRole('dialog', { name: 'How it learns' });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(/chose the hardy berry in \d+\.\d% of choices on days 1–10/);
  await expect(dialog).toContainText('one-hidden-layer ReLU network');
  // The network is measured against the value table it replaced.
  await expect(dialog.getByTestId('network-result')).toContainText(/\d+\.\d with the network, \d+\.\d with the table/);
  // What the granary adds, measured with building switched off for comparison.
  await expect(dialog.getByTestId('granary-result')).toContainText(/\d+\.\d with the granary, \d+\.\d without/);
  // Learning from neighbours is part of how villagers learn, with what it adds measured.
  await expect(dialog).toContainText('They notice good meals and illness alike.');
  await expect(dialog.getByTestId('seasons-result')).toContainText(/\d+\.\d after winter/);
  await expect(dialog.getByTestId('campfire-result')).toContainText(/\d+\.\d of 50 were alive with it/);
  await expect(dialog.getByTestId('company-result')).toContainText(
    /\d+\.\d points on average, against \d+\.\d if what each had learned about people was mixed up/,
  );
  await expect(dialog.getByTestId('births-result')).toContainText(/\d+ villages still had people at the end/);
  await expect(dialog.getByTestId('genes-result')).toContainText(/\d+ generations/);
  await expect(dialog.getByTestId('babies-result')).toContainText(/\d+% lived to be half a year old/);
  await expect(dialog.getByTestId('childhood-result')).toContainText(/after \d+\.\d days on average/);
  await expect(dialog.getByTestId('loss-result')).toContainText(/\d+\.\d points less company/);
  await expect(dialog.getByTestId('facts-result')).toContainText(/\d+\.\d were alive after 30 days/);
  await expect(dialog.getByTestId('herbs-result')).toContainText(/a village found it on day \d+\.\d/);
  await expect(dialog.getByTestId('weighing-result')).toContainText(/\d+\.\d were alive after a year, against \d+\.\d/);
  await expect(dialog.getByTestId('bushes-result')).toContainText(
    /villagers expected to eat on \d+% of their trips and did on \d+%/,
  );
  await expect(dialog.getByTestId('aftermath-result')).toContainText(
    /\d+% of choices in the last 5 days were for a bush that bears nothing any more, instead of \d+%/,
  );
  await expect(dialog.getByTestId('talk-result')).toContainText(/on day 10, \d+% knew what starving costs/);
  await expect(dialog.getByTestId('elders-result')).toContainText(/\d+\.\d were alive with 5 elders/);
  await expect(dialog.getByTestId('sickness-result')).toContainText(/survived with the sick treated/);
  await expect(dialog.getByTestId('work-result')).toContainText(/after a year \d+\.\d of 50 were alive/);
  await expect(dialog.getByTestId('leaving-result')).toContainText(/\d+\.\d if nobody counted on others/);
  await expect(dialog.getByTestId('social-learning-result')).toContainText(
    /Harmful choices: \d+\.\d% on days 1–5 with neighbours \(\d+\.\d% without\)/,
  );
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});

test('the chronicle tells what happened here, goes on while it is open, and is kept with the village', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.goto('/?seed=riverbend');
  await page.getByRole('button', { name: 'Drought', exact: true }).click();
  // Paused, so that a slow computer has all the time it needs: a day lasts six seconds.
  await page.getByRole('button', { name: 'Pause (Space)' }).click();
  const open = page.getByRole('button', { name: 'Chronicle' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: 'Chronicle' });
  await expect(dialog.getByRole('heading', { name: 'Spring, year 1' })).toBeVisible();
  await expect(dialog).toContainText('Founded Riverbend, by 25 people, 4 elders among them.');
  const drought = dialog.getByText(/^You brought on a drought on day [12]\.$/);
  await expect(drought).toBeVisible();
  const mine = await drought.innerText();
  await expect(dialog).toContainText(`a drought since ${/day \d/.exec(mine)![0]}.`);
  const before = await dialog.innerText();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(open).toBeFocused();

  // Someone falls ill from berries within days. From which kind first depends on when the drought began.
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('4');
  await page.getByRole('button', { name: 'Resume (Space)' }).click();
  await open.click();
  const illness = dialog.getByText(/^First to fall ill from (amber|violet) berries: \w+ in \w+, on day \d+\.$/).first();
  await expect(illness).toBeVisible({ timeout: 40_000 });
  const told = await illness.innerText();
  // On a slow computer the village may have come so far before it was paused. Then the next entry is waited for.
  await expect.poll(() => dialog.innerText(), { timeout: 40_000 }).not.toBe(before);
  await page.keyboard.press('Escape');

  await page.getByRole('button', { name: 'Pause (Space)' }).click(); // Saves.
  await page.waitForTimeout(500);
  await page.reload();
  await page.getByRole('button', { name: 'The whole valley' }).click();
  await expect(page.locator('.village-tag:visible')).toHaveCount(2);
  const alive = (await page.getByTestId('population').innerText()).match(/\d+/)![0];
  await open.click();
  await expect(dialog).toContainText(mine);
  await expect(dialog).toContainText(told);

  // Only what somebody found out; then a name opens that person, and the chronicle is still as it was.
  const kinds = dialog.getByRole('group', { name: 'What to show' });
  await kinds.getByRole('button', { name: 'Named events' }).click();
  await expect(dialog.getByText(/^A season has a name if /)).toBeVisible();
  await kinds.getByRole('button', { name: 'Knowledge' }).click();
  await expect(dialog).not.toContainText(mine);
  const who = dialog.getByRole('listitem').getByText(told).getByRole('button').first();
  const name = await who.innerText();
  await who.click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('complementary')).toHaveAccessibleName(`Selected villager: ${name}`);
  await open.click();
  await expect(kinds.getByRole('button', { name: 'Knowledge' })).toHaveAttribute('aria-pressed', 'true');
  // A year closes to its big events.
  await dialog.getByRole('button', { name: 'Year 1', exact: true }).click();
  await expect(dialog.getByRole('heading', { name: 'Spring, year 1' })).toBeHidden();
  await expect(dialog.getByText(/^First to .*fall ill from (amber|violet) berries/)).toBeVisible();

  // The graphs say the same as the card from far off, and show another moment with the keys.
  await dialog.getByRole('button', { name: 'Graphs' }).click();
  await expect(dialog.getByRole('figure').first()).toContainText(`People${alive} people`);
  const moment = dialog.getByRole('slider', { name: 'Moment to show' });
  await expect(moment).toHaveAttribute('aria-valuetext', /^Now · /);
  await dialog.getByText('Show as table').click();
  await expect(dialog.getByRole('columnheader', { name: 'died of cold' })).toBeVisible();
  // The first generation isn't shown before ten of it have been born.
  await dialog.getByRole('button', { name: 'Traits' }).click();
  await expect(dialog).toContainText(
    /Nobody has been born here yet|A generation is shown once 10 of it have been born/,
  );
});

test('two villages are compared, and the page finds out why they differ while they live on', async ({ page }) => {
  test.setTimeout(150_000);
  const world = createWorld('riverbend', { villages: 2 });
  while (world.tick < 5 * TICKS_PER_DAY) step(world);
  await openVillage(page, worldToText(world));
  await page.getByRole('button', { name: 'Chronicle' }).click();
  await page.getByRole('button', { name: 'Villages', exact: true }).click();
  const villages = page.getByRole('region', { name: 'Villages' });
  for (const { name } of world.villages)
    await expect(villages.getByRole('columnheader', { name, exact: true })).toBeVisible();
  await expect(villages.getByRole('row', { name: /^Amber berries \d/ })).toBeVisible();
  const asked = await currentTick(page);
  await villages.getByRole('button', { name: 'Find out why they differ' }).click();
  await expect(villages.getByRole('button', { name: 'Ask again' })).toBeVisible({ timeout: 90_000 });
  await expect(villages.getByRole('status')).toContainText(/custom.*Asked on day \d+\./s);
  await expect(villages.getByRole('row', { name: /(Custom|The place|Doesn’t last|May be chance)$/ })).toHaveCount(13);
  expect(await currentTick(page)).toBeGreaterThan(asked);
});

test('world of the day starts The Long Dry on today’s shared world', async ({ page }) => {
  await page.goto('/?seed=riverbend');
  await expect(page.getByTestId('population')).toHaveText(/25 people/);
  await page.getByRole('button', { name: 'World of the day' }).click();
  await expect(page.getByTestId('run-kind')).toContainText('World of the day');
  await expect(page.getByTestId('goal')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('seed')).toMatch(/^day-\d{4}-\d{2}-\d{2}$/);
});

test('a finished Long Dry is kept as a personal best, and its share link replays the same run', async ({ page }) => {
  test.setTimeout(180_000);
  // balance-4 is nearly always lost early, so the run ends quickly at 4×. The moment the food lands
  // decides now and then, so what is expected below comes from the result, whichever it was.
  await page.goto('/?seed=balance-4&mode=challenge');
  await expect(page.getByTestId('population')).toHaveText(/50 people/);
  const addFood = page.getByRole('button', { name: 'Add food' });
  await addFood.focus();
  await page.keyboard.press('Enter');
  const announcement = page.locator('.tool-bar [aria-live="polite"]');
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press(i % 2 ? 'ArrowRight' : 'ArrowDown');
    if ((await announcement.textContent())?.includes('press Enter to drop')) break;
  }
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('dropped')).toBeVisible();
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('4');

  const end = page.getByRole('dialog', { name: /The Long Dry|fell below/ });
  await expect(end).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('personal-best')).toHaveText('Your first result on this world.');
  const outcome = (await page.getByTestId('outcome').textContent()) ?? '';
  const [, lostOn] = /^On day (\d+) only/.exec(outcome) ?? [];
  const [, alive] = /^(\d+) of 50 villagers were alive/.exec(outcome) ?? [];
  expect(lostOn ?? alive, outcome).toBeDefined();
  const interventions = await end.locator('.events').textContent();
  const link = await end.getByRole('textbox', { name: 'Share this run' }).inputValue();
  expect(link).toMatch(/[?&]run=f[0-9a-z]+\.[0-9a-z]+&v=\d+/);

  // The link replays the run: watch-only, same interventions, same ending, and nothing recorded.
  await page.goto(link);
  await expect(page.getByTestId('run-kind')).toHaveText('Watching a shared run');
  await expect(page.getByRole('navigation', { name: 'Tools' })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Simulation speed' }).selectOption('4');
  const replayEnd = page.getByRole('dialog', { name: /The Long Dry|fell below/ });
  await expect(replayEnd).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('outcome')).toHaveText(outcome);
  await expect(replayEnd.locator('.events')).toHaveText(interventions ?? '');
  await expect(replayEnd.getByRole('heading', { name: 'Their interventions' })).toBeVisible();
  await expect(page.getByTestId('personal-best')).toHaveCount(0);
  await replayEnd.getByRole('button', { name: 'Play this world yourself' }).click();
  await expect(page.getByRole('navigation', { name: 'Tools' })).toBeVisible();
  await expect(page.getByTestId('best')).toHaveText(
    `Your best here: ${lostOn ? `lost on day ${lostOn}` : `won with ${alive} alive`}.`,
  );
  expect(new URL(page.url()).searchParams.get('run')).toBeNull();
});

test('food can be dropped and villagers chosen with the keyboard alone', async ({ page }) => {
  await page.goto('/?seed=riverbend');
  await page.getByRole('button', { name: 'Dismiss' }).click();
  const addFood = page.getByRole('button', { name: 'Add food' });
  await addFood.focus();
  await page.keyboard.press('Enter');
  await expect(addFood).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('move with the arrow keys and press Enter')).toBeVisible();
  // From the plaza, step until the announcement says the cell accepts food, then drop it.
  const announcement = page.locator('.tool-bar [aria-live="polite"]');
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press(i % 2 ? 'ArrowRight' : 'ArrowDown');
    if ((await announcement.textContent())?.includes('press Enter to drop')) break;
  }
  await expect(announcement).toContainText('press Enter to drop');
  await page.keyboard.press('Enter');
  // Someone may eat from it before this looks.
  await expect(page.getByTestId('dropped')).toHaveText(/\d+ portions? dropped$/);

  await page.getByRole('button', { name: 'Select' }).click();
  await page.getByRole('button', { name: 'Villagers' }).click();
  // The name opens the list of villagers. Typing goes to the best match, and the arrow keys on from there.
  const panel = page.getByRole('complementary');
  const opener = page.getByTitle('Show another villager');
  await opener.focus();
  await page.keyboard.press('Enter');
  const search = page.getByRole('combobox', { name: 'Find a villager' });
  await expect(search).toBeFocused();
  await expect(villagerList(page).getByRole('option')).toHaveCount(50);
  await page.keyboard.type('AN');
  await expect(villagerList(page).getByRole('option')).toHaveText([/^Ansel /, /^Xander /]);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(panel).toHaveAccessibleName('Selected villager: Xander');
  await expect(opener).toBeFocused();
  // Escape closes the list and leaves the panel; so does leaving it with Tab.
  await page.keyboard.press('Enter');
  await search.fill('nobody');
  await expect(page.getByText('Nobody called “nobody” has lived here.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(search).toBeHidden();
  await expect(panel).toBeVisible();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  await expect(search).toBeHidden();
});
