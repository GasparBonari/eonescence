import type { HerbKind } from '../sim';

/** Scene colours. Starting values from docs/ART_DIRECTION.md; tune against the references. */
export const MINT = '#63c39b';
export const INVALID = '#e86a5a';
export const FOG = '#d9d2b4';

export const GRASS = '#7fae45';
export const GRASS_DRY = '#c4a66e';
export const GRASS_DARK = '#6a9a3b';
export const PATH = '#c9a77a';
export const PATH_DRY = '#e3d0a6';
export const ROAD = '#93744f';
export const ROAD_DRY = '#b3976b';
export const SOIL = '#8a6a3f';
export const RIVERBED_WET = '#55705a';
export const RIVERBED_DRY = '#a07a55';
/** The strip of sand along the river. */
export const SAND = '#cdb27c';
export const SAND_DRY = '#dcc79c';
export const WATER = '#2f8fb0';
export const WATER_SHALLOW = '#6fcfca';
export const FOAM = '#f2fbf8';
export const ICE = '#dcecf5';
export const FISH = '#f3e3cf';
export const REED = '#8fa84a';
export const REED_HEAD = '#7a4a2a';
export const REED_DRY = '#c2a35c';
/** Small flowers on the river's banks. */
export const FLOWERS = ['#a06be0', '#c98bea', '#f4d14a', '#ffffff'];
export const WHEAT = '#e8b23a';
/** The flowers of each herb, on the sack of whoever carries them. */
export const HERB_COLOURS: Record<HerbKind, string> = {
  yarrow: '#f1ecdc',
  tansy: '#f0d21e',
  mallow: '#d977b4',
  borage: '#5f7fe0',
};
export const WHEAT_DRY = '#9c7a45';
export const THATCH = '#d9a441';
export const PLASTER = '#efe3c8';
export const TIMBER = '#6b4a2e';
/** Beams out in the weather for a year, and what grows over them. */
export const WEATHERED = '#7d7264';
export const MOSS = '#7f9a4a';
export const STONE = '#9a9b97';
export const WOOD = '#8f6a43';
export const EMBER = '#d9501e';
export const FLAME = '#ffb52e';
export const TRUNK = '#6e4b2f';
export const CANOPY = ['#8db53e', '#7aa83a', '#9cc14a', '#6f9b35'] as const;
export const PINE = ['#4f7f3a', '#5a8c40', '#46733a'] as const;
/** Multiplied into canopy colours as drought sets in. */
export const DROUGHT_CANOPY_TINT = '#e3b27a';
export const BUSH = '#4f7a35';
export const BERRY: Record<'amber' | 'violet', string> = { amber: '#f2a12e', violet: '#8b55d6' };
export const CRATE = '#a8743f';
export const BREAD = '#e9c27f';

/** The land each village lives from, by its number. Far enough apart, and from grass, dry ground, water and snow, for the colour-blind too. */
export const LAND_COLOURS = ['#1d4fbf', '#c2185b', '#ffd23f', '#3a1a5e'];

/** Clothing colours, indexed by Villager.clothing (CLOTHING_COLOURS entries). */
export const CLOTHING = ['#c8553d', '#3d6fb8', '#e0a43a', '#6a4c93', '#2f9e7a', '#d97a9c', '#8a6a4a', '#4f7a8c'];
/** Hair colours, indexed by Villager.hair (HAIR_COLOURS entries). */
export const HAIR = ['#a5512a', '#3b2a1e', '#d8b46a', '#6b4630', '#1f1a17'];
/** The old are grey, whatever their hair was. */
export const GREY_HAIR = '#c4c2bd';
/** Names for the colours above, for the Create a villager swatches. */
export const CLOTHING_NAMES = ['Brick', 'Blue', 'Mustard', 'Plum', 'Green', 'Rose', 'Brown', 'Slate'];
export const HAIR_NAMES = ['Auburn', 'Dark brown', 'Blond', 'Brown', 'Black'];
export const SKIN = ['#f1c7a0', '#d9a477', '#b5835a', '#8d5f3e'];
export const TROUSERS = '#4a3b2c';
