import { describe, expect, it } from 'vitest';
import type { Person } from '../sim';
import { findVillagers } from './findVillagers';

const people = ['Mira', 'Tamsin', 'Samir', 'José', 'Amara', 'Mira II', 'Mira X', 'Mira IX'].map(
  (name, id) => ({ id, name }) as Person,
);
const found = (typed: string) => findVillagers(people, typed).map((p) => p.name);

describe('finding a villager', () => {
  it('lists everyone by name when nothing is typed', () => {
    expect(found('')).toEqual(['Amara', 'José', 'Mira', 'Mira II', 'Mira IX', 'Mira X', 'Samir', 'Tamsin']);
  });

  it('finds part of a name, those that begin with it first', () => {
    expect(found('am')).toEqual(['Amara', 'Samir', 'Tamsin']);
    expect(found('mira i')).toEqual(['Mira II', 'Mira IX']);
  });

  it('looks past case, accents and spaces around it', () => {
    expect(found(' JOSE ')).toEqual(['José']);
    expect(found('nobody')).toEqual([]);
  });
});
