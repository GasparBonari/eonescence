import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  Euler,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';
import {
  ACTIVITY_CODES,
  ADULT_YEARS,
  BABY_DAYS,
  BODY_CODES,
  CARRY_CODES,
  CARRY_CODE_STEP,
  HERBS,
  isBaby,
  OLD_YEARS,
  oldFrom,
  SICK_CODE,
  TICKS_PER_DAY,
  yearsOld,
  type Person,
} from '../sim';
import { useFrames } from './frameSource';
import { useAppStore } from '../state/store';
import { usePrefersReducedMotion } from '../ui/usePrefersReducedMotion';
import { SNAPSHOT_STRIDE } from '../worker/protocol';
import { createBundle } from './bundle';
import { CARRIED_HIPS, CRADLE, GRIPS, LOG } from './carrying';
import { GRIP_FRAMES, partMaterials, useCharacter, type Character, type Clip } from './characters';
import { addCopy, copiesOf, disposeCopies, dropBounds, perCopy, showCopies, START_ROOM, type Copies } from './copies';
import { useKit, type Kit } from './kit';
import { CLOTHING, GREY_HAIR, HAIR, HERB_COLOURS, SKIN, WHEAT, WOOD } from './palette';
import { pointingAt } from './pointing';
import { interpolatedPosition } from './positions';

const figure = new Matrix4();
const part = new Matrix4();
const rotation = new Quaternion();
const euler = new Euler();
const position = new Vector3();
const colour = new Color();
const build = new Vector3();
const offset = new Vector3();
const SICKLY = new Color('#a9c98a');
const GREY = new Color(GREY_HAIR);
/** Sack colours by what is in it: grain, then each herb in HERBS order. */
const SACK_COLOURS = [new Color(WHEAT), ...HERBS.map((h) => new Color(HERB_COLOURS[h]))];
/** Stockier and a little taller than the model, so villagers read at the usual zoom. */
const BUILD = new Vector3(1.3, 1.2, 1.3);
const NO_VILLAGERS: never[] = [];

/** A newborn's size next to a grown-up's. It grows evenly until ADULT_YEARS. */
const NEWBORN_SIZE = 0.5;
/** The old shrink and stoop a little more each year, up to this much (size; radians). */
const OLD_SHRINK = 0.03;
const OLD_STOOP = 0.09;
const MOST_BENT_YEARS = 2;
/** Hair turns grey over these years before OLD_YEARS, in this many shades. */
const GREYING_YEARS = 2;
const GREY_SHADES = 4;

const sizeAt = (years: number) => {
  if (years < ADULT_YEARS) return NEWBORN_SIZE + (1 - NEWBORN_SIZE) * (years / ADULT_YEARS);
  return 1 - OLD_SHRINK * bentAt(years);
};
const CRADLE_TURN = new Quaternion().setFromEuler(new Euler(0, 0, CRADLE.tilt));
const isDead = (curr: Float32Array, id: number) =>
  curr[id * SNAPSHOT_STRIDE + 2]! % CARRY_CODE_STEP === ACTIVITY_CODES.dead;

/** Its age by the look of its body, which begins to grow old at OLD_YEARS here, whenever that is for this one. */
function bodyYears(person: Person, tick: number): number {
  const years = yearsOld(person, tick) ?? ADULT_YEARS;
  return years <= ADULT_YEARS ? years : Math.max(ADULT_YEARS, years + OLD_YEARS - oldFrom(person.traits));
}

/** How bent with age someone is: 0 until OLD_YEARS, 1 a year later, and at most MOST_BENT_YEARS. */
const bentAt = (years: number) => Math.min(Math.max(years - OLD_YEARS, 0), MOST_BENT_YEARS);
/** Which shade of grey, 0 (none) to GREY_SHADES (all). */
const greyAt = (years: number) =>
  Math.round(Math.min(Math.max(1 + (years - OLD_YEARS) / GREYING_YEARS, 0), 1) * GREY_SHADES);

/** Seconds per loop of the idle and work animations. */
const IDLE_SECONDS = 3;
const SWING_SECONDS = 1.3;
/** The sitting pose sits on a chair: resting villagers get a log stool this tall (model units, before BUILD). */
const STOOL_HEIGHT = 0.3;
/** A baby in cloth at half a year old, next to one just born; and how high its middle is off the ground when it lies there (before BUILD). */
const BABY_GROWS = 1.25;
const BABY_HALF_HEIGHT = 0.07;
/** The box that takes clicks and hover, over someone standing. */
const HIT_BOX = new Matrix4().compose(new Vector3(0, 0.55, 0), new Quaternion(), new Vector3(0.5, 1.1, 0.5));

/** The same over a body in a neighbour's arms (carrying.ts). */
const CARRIED_BOX = new Matrix4().compose(
  new Vector3(0.05, 0.75, 0.28),
  new Quaternion(),
  new Vector3(0.95, 0.35, 0.36),
);
/** The same over a baby, round its middle. */
const BABY_BOX = new Matrix4().makeScale(0.46, 0.24, 0.24);
/** The death pose falls forward from where it stood: this far ahead (model units) is the middle of the body. */
const BODY_MIDDLE = 0.5;

/** Two frames and how far to mix from the first to the second. */
const pose = { a: 0, b: 0, t: 0 };

/** A looping clip `cycles` of the way through (any real number). */
function loopPose(clip: Clip, cycles: number): void {
  const f = (cycles - Math.floor(cycles)) * clip.frames;
  const k = Math.floor(f);
  pose.a = clip.start + (k % clip.frames);
  pose.b = clip.start + ((k + 1) % clip.frames);
  pose.t = f - k;
}

/** A one-way clip at `share` (0–1) of the way through. */
function oncePose(clip: Clip, share: number): void {
  const f = Math.min(Math.max(share, 0), 1) * (clip.frames - 1);
  const k = Math.min(Math.floor(f), clip.frames - 1);
  pose.a = clip.start + k;
  pose.b = clip.start + Math.min(k + 1, clip.frames - 1);
  pose.t = f - k;
}

/** The frame nearest to the current pose. */
const nearest = () => (pose.t < 0.5 ? pose.a : pose.b);

/** What the arms hold for each load; a sack hangs on the back. */
const gripOf = (carrying: number) =>
  GRIPS.indexOf(
    carrying === CARRY_CODES.wood || carrying === CARRY_CODES.firewood
      ? 'log'
      : carrying === CARRY_CODES.body
        ? 'body'
        : carrying === CARRY_CODES.baby
          ? 'baby'
          : 'none',
  );

/** Walking gives 8 radians of stride a second on open ground, and 10 on a path. */
const STRIDE_PER_UNIT = 5;
/** A jump larger than this between frames (a resumed save, a new world) isn't walking. */
const MAX_STEP_DISTANCE = 2;
/** Per-second ease rates: turning, changing pose, and falling when a villager dies. */
const TURN_RATE = 10;
const POSE_RATE = 8;
const FALL_RATE = 4;

/** Display-only motion of one villager: never read by the simulation. */
interface Motion {
  heading: number;
  targetHeading: number;
  phase: number;
  lastX: number;
  lastZ: number;
  walk: number;
  rest: number;
  eat: number;
  dead: number;
  /** Its age by the look of it; for the dead, when they died or were first seen here. */
  years: number;
  /** How far a neighbour has lifted the body, 0–1. */
  lift: number;
  /** How far the arms are in the hold of `grip`, 0–1, and which hold it is (an index into GRIPS). */
  hold: number;
  grip: number;
}

const createMotion = (x: number, z: number): Motion => ({
  heading: 0,
  targetHeading: 0,
  phase: 0,
  lastX: x,
  lastZ: z,
  walk: 0,
  rest: 0,
  eat: 0,
  dead: 0,
  years: ADULT_YEARS,
  lift: 0,
  hold: 0,
  grip: 0,
});

const ease = (from: number, to: number, t: number) => from + (to - from) * t;

/** Who a figure is painted as, whether it looks ill, and how grey it is. */
interface Look {
  person: Person;
  sick: boolean;
  grey: number;
}

/** Every villager drawn by one character model: one instanced mesh per part, sharing matrices and frames. */
interface Rig extends Copies<Look> {
  character: Character;
}

/** Which model draws a villager: alternating, so both appear in every world. */
const modelOf = (id: number) => id % 2;

function createRig(character: Character): Rig {
  const frames = perCopy(3);
  const meshes = character.parts.map((p) => {
    // Own geometry per rig, so the main world and branch B keep separate frames.
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', p.geometry.getAttribute('position'));
    const colour = p.geometry.getAttribute('color');
    if (colour) geometry.setAttribute('color', colour);
    geometry.setIndex(p.geometry.index);
    geometry.setAttribute('vatFrame', frames);
    geometry.boundingSphere = p.geometry.boundingSphere;
    const { surface, depth } = partMaterials(p);
    const mesh = new InstancedMesh(geometry, surface, START_ROOM);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = true;
    if (p.name !== 'fixed') mesh.instanceColor = perCopy(3);
    return mesh;
  });
  return { ...copiesOf<Look>(meshes), character };
}

/** The frames each figure of a rig is in, shared by its parts. */
const framesOf = (rig: Rig) => rig.meshes[0]!.geometry.getAttribute('vatFrame');

/** What someone may carry or sit on: one instanced mesh per part of the model. */
function createProps(kit: Kit, { painted = false, receiveShadow = false } = {}): Copies<number> {
  return copiesOf(
    kit.parts.map((p) => {
      const material = new MeshLambertMaterial({ flatShading: true });
      if (!painted) material.color.set(p.material === 'Wood' ? WOOD : p.colour);
      const mesh = new InstancedMesh(p.geometry, material, START_ROOM);
      if (painted) mesh.instanceColor = perCopy(3);
      mesh.castShadow = true;
      mesh.receiveShadow = receiveShadow;
      return mesh;
    }),
  );
}

/** Babies in cloth: one instanced mesh each for cloth, skin and hair, in that order. */
function createBabies(): Copies<{ person: Person; sick: boolean }> {
  const { cloth, skin, hair } = createBundle();
  return copiesOf(
    [cloth, skin, hair].map((geometry) => {
      const mesh = new InstancedMesh(geometry, new MeshLambertMaterial({ flatShading: true }), START_ROOM);
      mesh.instanceColor = perCopy(3);
      mesh.castShadow = true;
      return mesh;
    }),
  );
}

/** An unseen box per villager takes clicks and hover; it shows whose it is (an id). */
const createBoxes = (): Copies<number> =>
  copiesOf([new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial({ visible: false }), START_ROOM)]);

function paint(mesh: InstancedMesh, place: number, colour: Color): void {
  mesh.setColorAt(place, colour);
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}

/** Paints a figure as this villager. The ill look pale and greenish; everyone else their own colour. */
function paintFigure(rig: Rig, place: number, person: Person, sick: boolean, grey: number): void {
  const now = rig.shown[place];
  if (now?.person === person && now.sick === sick && now.grey === grey) return;
  rig.shown[place] = { person, sick, grey };
  rig.character.parts.forEach((p, k) => {
    if (p.name === 'fixed') return;
    if (p.name === 'shirt') clothColour(person);
    else if (p.name === 'hair') hairColour(person).lerp(GREY, grey / GREY_SHADES);
    else skinColour(person, sick);
    paint(rig.meshes[k]!, place, colour);
  });
}

/** Paints a baby in the colours it will have later on. */
function paintBaby(babies: ReturnType<typeof createBabies>, place: number, person: Person, sick: boolean): void {
  const now = babies.shown[place];
  if (now?.person === person && now.sick === sick) return;
  babies.shown[place] = { person, sick };
  const [cloth, skin, hair] = babies.meshes as [InstancedMesh, InstancedMesh, InstancedMesh];
  paint(cloth, place, clothColour(person));
  paint(skin, place, skinColour(person, sick));
  paint(hair, place, hairColour(person));
}

const clothColour = (person: Person) => colour.set(CLOTHING[person.clothing] ?? '#888888');
const hairColour = (person: Person) => colour.set(HAIR[person.hair] ?? '#3b2a1e');
function skinColour(person: Person, sick: boolean): Color {
  colour.set(SKIN[(person.id * 7) % SKIN.length] ?? '#f1c7a0');
  return sick ? colour.lerp(SICKLY, 0.7) : colour;
}

/** The size of whoever carries this body: the one with a body in its arms in the same place. */
function bearerSize(curr: Float32Array, body: number, count: number, tick: number, people: readonly Person[]): number {
  const [x, z] = [curr[body * SNAPSHOT_STRIDE], curr[body * SNAPSHOT_STRIDE + 1]];
  for (let id = 0; id < count; id++) {
    const o = id * SNAPSHOT_STRIDE;
    const code = curr[o + 2]! % SICK_CODE;
    if (curr[o] !== x || curr[o + 1] !== z || code % CARRY_CODE_STEP === ACTIVITY_CODES.dead) continue;
    if (Math.floor(code / CARRY_CODE_STEP) === CARRY_CODES.body) return sizeAt(bodyYears(people[id]!, tick));
  }
  return 1;
}

/** Paints a sack by what is in it (an index into SACK_COLOURS). */
function paintSack(sacks: Copies<number>, place: number, holds: number): void {
  if (sacks.shown[place] === holds) return;
  sacks.shown[place] = holds;
  for (const mesh of sacks.meshes) paint(mesh, place, SACK_COLOURS[holds]!);
}

/** Matrices that lay a log along the shoulder and a sack on the back, from the models' sizes. */
function carryMatrices(log: Kit, sack: Kit) {
  return {
    log: new Matrix4().compose(
      LOG.at,
      new Quaternion().setFromEuler(new Euler(LOG.dip, Math.PI / 2, 0, 'XYZ')),
      new Vector3(LOG.length / log.size.x, LOG.thickness / log.size.y, LOG.thickness / log.size.z),
    ),
    sack: new Matrix4().compose(
      new Vector3(0, 0.5, -0.22),
      new Quaternion(),
      new Vector3(0.3 / sack.size.x, 0.34 / sack.size.y, 0.24 / sack.size.z),
    ),
    herbs: new Matrix4().compose(
      new Vector3(0, 0.5, -0.2),
      new Quaternion(),
      new Vector3(0.22 / sack.size.x, 0.24 / sack.size.y, 0.18 / sack.size.z),
    ),
    // A short log stood on end under the seat.
    stool: new Matrix4()
      .makeTranslation(0, STOOL_HEIGHT / 2, -0.06)
      .multiply(new Matrix4().makeRotationZ(Math.PI / 2))
      .multiply(new Matrix4().makeScale(STOOL_HEIGHT / log.size.x, 0.3 / log.size.y, 0.3 / log.size.z))
      .multiply(new Matrix4().makeTranslation(0, -log.size.y / 2, 0)),
  };
}

/**
 * Villagers as animated low-poly people (two CC0 character models). Each
 * model is a few instanced meshes; poses come from the activity in each
 * snapshot and play baked animation frames (see characters.ts).
 */
export function Villagers() {
  const frames = useFrames();
  const world = useAppStore((s) => s.world);
  const villagers = world?.villagers ?? NO_VILLAGERS;
  const reducedMotion = usePrefersReducedMotion();
  const man = useCharacter('villager-man');
  const woman = useCharacter('villager-woman');
  const logKit = useKit('log');
  const sackKit = useKit('sack');
  // Per-frame scratch state lives in refs: the frame loop mutates it.
  const motions = useRef(new WeakMap<Person, Motion>());
  const point = useRef({ x: 0, z: 0 });
  // Made once, however many people come and go (see copies.ts).
  const rigs = useMemo(() => [createRig(woman), createRig(man)], [man, woman]);
  const cradles = useRef(new Map<number, Matrix4>());
  const props = useMemo(
    () => ({
      babies: createBabies(),
      logs: createProps(logKit),
      stools: createProps(logKit, { receiveShadow: true }),
      sacks: createProps(sackKit, { painted: true }),
      boxes: createBoxes(),
    }),
    [logKit, sackKit],
  );
  const { babies, logs, stools, sacks, boxes } = props;
  useEffect(
    () => () => {
      for (const copies of [...rigs, ...Object.values(props)]) disposeCopies(copies);
      for (const mesh of [...rigs.flatMap((rig) => rig.meshes), ...props.boxes.meshes, ...props.babies.meshes])
        mesh.geometry.dispose();
    },
    [rigs, props],
  );
  const carry = useMemo(() => carryMatrices(logKit, sackKit), [logKit, sackKit]);
  const pointing = useMemo(() => pointingAt((box) => boxes.shown[box]), [boxes]);

  useFrame(({ clock }, delta) => {
    const { prev, curr } = frames;
    if (!curr) return;
    const paused = useAppStore.getState().paused;
    const time = clock.elapsedTime;
    for (const copies of [...rigs, babies, logs, stools, sacks, boxes]) copies.count = 0;
    // Where a baby lies in the arms of each who carries one, this frame.
    cradles.current.clear();
    const animate = !reducedMotion && !paused;
    // Ease factors for this frame; reduced motion snaps straight to the target pose.
    const turn = reducedMotion ? 1 : 1 - Math.exp(-delta * TURN_RATE);
    const blend = reducedMotion ? 1 : 1 - Math.exp(-delta * POSE_RATE);
    const fall = reducedMotion ? 1 : 1 - Math.exp(-delta * FALL_RATE);

    // Someone who has just come is drawn from the first snapshot they are in.
    const known = Math.min(villagers.length, curr.length / SNAPSHOT_STRIDE);
    for (let id = 0; id < known; id++) {
      const person = villagers[id]!;
      // Babies are laid into the arms of whoever holds them below, once everyone is in place.
      if (person.born !== null && isBaby(person, frames.tick) && !isDead(curr, id)) continue;
      const raw = curr[id * SNAPSHOT_STRIDE + 2] ?? 0;
      const sick = raw >= SICK_CODE;
      const code = raw % SICK_CODE;
      const activity = code % CARRY_CODE_STEP;
      const dead = activity === ACTIVITY_CODES.dead;
      // The dead carry nothing: there it says what has become of the body.
      const carrying = dead ? 0 : Math.floor(code / CARRY_CODE_STEP);
      const body = dead ? Math.floor(code / CARRY_CODE_STEP) : BODY_CODES.lying;
      // Of the buried only the grave shows, which also takes the clicks (Graveyard.tsx), and of those left lying for a year nothing.
      if (body === BODY_CODES.buried || body === BODY_CODES.madeRoom || body === BODY_CODES.gone) continue;

      const { x, z } = interpolatedPosition(id, point.current, frames);
      let m = motions.current.get(person);
      // At first sight it takes its pose at once.
      const fresh = !m;
      if (!m) motions.current.set(person, (m = createMotion(x, z)));
      if (prev && id * SNAPSHOT_STRIDE < prev.length) {
        const dx = (curr[id * SNAPSHOT_STRIDE] ?? 0) - (prev[id * SNAPSHOT_STRIDE] ?? 0);
        const dz = (curr[id * SNAPSHOT_STRIDE + 1] ?? 0) - (prev[id * SNAPSHOT_STRIDE + 1] ?? 0);
        if (dx * dx + dz * dz > 1e-6) m.targetHeading = Math.atan2(dx, dz);
      }
      // Standing with someone, it turns to them.
      const companion = curr[id * SNAPSHOT_STRIDE + 3] ?? -1;
      if (activity === ACTIVITY_CODES.standing && companion >= 0) {
        const dx = (curr[companion * SNAPSHOT_STRIDE] ?? x) - x;
        const dz = (curr[companion * SNAPSHOT_STRIDE + 1] ?? z) - z;
        if (dx * dx + dz * dz > 0.01) m.targetHeading = Math.atan2(dx, dz);
      }
      // In its grave it lies with its head to the stone.
      if (body === BODY_CODES.atGrave) m.targetHeading = Math.PI;

      const walking = activity === ACTIVITY_CODES.walking;
      const resting = activity === ACTIVITY_CODES.resting;
      const eating = activity === ACTIVITY_CODES.eating;
      const working = activity === ACTIVITY_CODES.working;

      // Turn along the shortest way round instead of snapping at each snapshot.
      let diff = m.targetHeading - m.heading;
      diff -= Math.round(diff / (2 * Math.PI)) * 2 * Math.PI;
      m.heading = fresh ? m.targetHeading : m.heading + diff * turn;

      // Steps follow ground covered, so feet match the pace at every speed and stop when paused.
      const moved = Math.hypot(x - m.lastX, z - m.lastZ);
      m.lastX = x;
      m.lastZ = z;
      if (!dead || fresh) m.years = bodyYears(person, frames.tick);
      const size = sizeAt(m.years);
      // Short legs take more steps.
      if (walking && moved < MAX_STEP_DISTANCE) m.phase += (moved * STRIDE_PER_UNIT) / size;
      m.walk = ease(m.walk, walking ? 1 : 0, fresh ? 1 : blend);
      m.rest = ease(m.rest, resting ? 1 : 0, fresh ? 1 : blend);
      m.eat = ease(m.eat, eating ? 1 : 0, fresh ? 1 : blend);
      m.dead = ease(m.dead, dead ? 1 : 0, fresh ? 1 : fall);
      m.lift = ease(m.lift, body === BODY_CODES.carried ? 1 : 0, fresh ? 1 : blend);
      // Only the walking and standing poses come with the arms in a hold; put down, the arms ease back from the last one.
      const grip = resting || working ? 0 : gripOf(carrying);
      if (grip > 0) m.grip = grip;
      m.hold = resting || working ? 0 : ease(m.hold, grip > 0 ? 1 : 0, fresh ? 1 : blend);
      const walk = reducedMotion ? 0 : m.walk;
      const { heading, rest, eat, lift, hold } = m;
      const down = m.dead;
      // Inside a tent or cottage it isn't drawn, and can't be pointed at, until it comes out.
      if (activity === ACTIVITY_CODES.inside) continue;
      const rig = rigs[modelOf(id)]!;
      const { clips } = rig.character;
      const clockTime = animate ? time + id * 0.37 : 0;

      // The pose: falling or fallen; else the activity's pose, mixed with the walk cycle while starting or stopping.
      if (down > 0.01) {
        oncePose(clips.death, down);
        // Lifted from the ground into a neighbour's arms, or laid down again.
        if (lift > 0.01) {
          pose.a = nearest();
          pose.b = clips.carried.start;
          pose.t = lift;
        }
      } else {
        if (resting) oncePose(clips.sit, 1);
        else if (working) loopPose(clips.swing, clockTime / SWING_SECONDS);
        else loopPose(clips.idle, clockTime / IDLE_SECONDS);
        if (walk > 0.01) {
          const base = nearest();
          loopPose(clips.walk, (m.phase + id) / (2 * Math.PI));
          if (walk < 0.99) {
            pose.a = nearest();
            pose.b = base;
            pose.t = 1 - walk;
          }
        }
        // The same frames again with the arms round the load.
        const held = m.grip * GRIP_FRAMES;
        if (hold > 0.99) {
          pose.a += held;
          pose.b += held;
        } else if (hold > 0.01) {
          pose.a = nearest();
          pose.b = pose.a + held;
          pose.t = hold;
        }
      }

      // Eating bends over the food, as before; the rest is in the animation.
      const nod = animate ? 0.25 + Math.sin(time * 6 + id) * 0.12 : 0.3;
      position.set(x, 0, z);
      const stoop = OLD_STOOP * bentAt(m.years) * (1 - rest) * (1 - down);
      rotation.setFromEuler(euler.set(eat * nod + stoop, heading, 0, 'YXZ'));
      // In its grave the middle of the body is where it is, not its feet. (Carried, it is where its bearer is,
      // facing the same way: the pose itself lies across the bearer's arms.)
      if (body === BODY_CODES.atGrave) {
        position.x -= Math.sin(heading) * BODY_MIDDLE * BUILD.z * size;
        position.z -= Math.cos(heading) * BODY_MIDDLE * BUILD.z * size;
      } else if (body === BODY_CODES.carried) {
        // The arms of someone taller or shorter are higher or lower than its own size says.
        const taller = (bearerSize(curr, id, known, frames.tick, villagers) - size) * lift;
        position.addScaledVector(offset.copy(CARRIED_HIPS).multiply(BUILD).applyQuaternion(rotation), taller);
      }
      figure.compose(position, rotation, build.copy(BUILD).multiplyScalar(size));
      const at = addCopy(rig, figure);
      framesOf(rig).setXYZ(at, pose.a, pose.b, pose.t);
      paintFigure(rig, at, person, sick, greyAt(m.years));

      addCopy(boxes, part.multiplyMatrices(figure, lift > 0.5 ? CARRIED_BOX : HIT_BOX), id);
      if (down > 0.01) continue;
      if (carrying === CARRY_CODES.wood || carrying === CARRY_CODES.firewood)
        addCopy(logs, part.multiplyMatrices(figure, carry.log));
      // Herbs go in the same sack, smaller and in the colour of their flowers.
      const herbs = carrying >= CARRY_CODES.herbs && carrying < CARRY_CODES.baby;
      if (carrying === CARRY_CODES.grain || herbs) {
        const sack = addCopy(sacks, part.multiplyMatrices(figure, herbs ? carry.herbs : carry.sack));
        paintSack(sacks, sack, herbs ? 1 + carrying - CARRY_CODES.herbs : 0);
      }
      if (rest > 0.5) addCopy(stools, part.multiplyMatrices(figure, carry.stool));
      if (carrying === CARRY_CODES.baby) {
        position.lerpVectors(CRADLE.arms, CRADLE.lap, rest);
        // Everyone's babies are of a size, whoever holds them.
        const cradle = new Matrix4().compose(position, CRADLE_TURN, build.setScalar(1 / size));
        cradles.current.set(id, cradle.premultiply(figure));
      }
    }
    for (let id = 0; id < known; id++) {
      const person = villagers[id]!;
      if (person.born === null || !isBaby(person, frames.tick) || isDead(curr, id)) continue;
      const raw = curr[id * SNAPSHOT_STRIDE + 2]!;
      if (raw % CARRY_CODE_STEP === ACTIVITY_CODES.inside) continue;
      const held = raw % CARRY_CODE_STEP === ACTIVITY_CODES.held;
      const cradle = held ? cradles.current.get(curr[id * SNAPSHOT_STRIDE + 3]!) : undefined;
      if (cradle) figure.copy(cradle);
      else if (held) continue;
      else {
        // Left lying on the ground.
        const { x, z } = interpolatedPosition(id, point.current, frames);
        figure.compose(position.set(x, BABY_HALF_HEIGHT * BUILD.y, z), rotation.identity(), BUILD);
      }
      const age = (frames.tick - person.born) / (BABY_DAYS * TICKS_PER_DAY);
      figure.scale(build.setScalar(1 + (BABY_GROWS - 1) * age));
      paintBaby(babies, addCopy(babies, figure), person, raw >= SICK_CODE);
      addCopy(boxes, part.multiplyMatrices(figure, BABY_BOX), id);
    }
    for (const copies of [...rigs, babies, logs, stools, sacks, boxes]) showCopies(copies);
    for (const rig of rigs) framesOf(rig).needsUpdate = true;
    dropBounds(boxes);
  });

  return (
    <group>
      {[...rigs, babies, logs, stools, sacks].flatMap(({ meshes }) =>
        meshes.map((mesh) => <primitive key={mesh.uuid} object={mesh} />),
      )}
      {boxes.meshes.map((mesh) => (
        <primitive key={mesh.uuid} object={mesh} {...pointing} />
      ))}
    </group>
  );
}
