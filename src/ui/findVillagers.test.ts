import { describe, expect, it } from 'vitest';
import type { Person } from '../sim';
import { findVillagers, groupVillagers } from './findVillagers';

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

  it('finds a family by the beginning of its name, after those called so themselves', () => {
    const families = ['Tamworth', 'Ashdown', 'Ashdown', 'Birchall', 'Coldwell', 'Ashdown', 'Samson', 'Dunmore'];
    const names = (typed: string) => findVillagers(people, typed, families).map((p) => p.name);
    expect(names('tam')).toEqual(['Tamsin', 'Mira']);
    expect(names('ashdown')).toEqual(['Mira II', 'Samir', 'Tamsin']);
    expect(names('samir ash')).toEqual(['Samir']);
    expect(names('down')).toEqual([]);
  });

  it('looks past case, accents and spaces around it', () => {
    expect(found(' JOSE ')).toEqual(['José']);
    expect(found('nobody')).toEqual([]);
  });
});

describe('the list of people', () => {
  const lists = (villages: { name: string; people: number[] }[], first = 0) =>
    groupVillagers(findVillagers(people, ''), villages, first).map((g) => [g.label, ...g.people.map((p) => p.name)]);

  it('is divided by village, the one on the card first, with the dead at the end', () => {
    const villages = [
      { name: 'Riverbend', people: [0, 1, 2] },
      { name: 'Emberford', people: [] },
      { name: 'Heronmere', people: [3, 4] },
    ];
    const [riverbend, heronmere] = [
      ['In Riverbend', 'Mira', 'Samir', 'Tamsin'],
      ['In Heronmere', 'Amara', 'José'],
    ];
    const dead = ['Dead', 'Mira II', 'Mira IX', 'Mira X'];
    expect(lists(villages)).toEqual([riverbend, heronmere, dead]);
    expect(lists(villages, 2)).toEqual([heronmere, riverbend, dead]);
    expect(lists(villages, 1)).toEqual([riverbend, heronmere, dead]);
  });

  it('is the living and the dead where there is one village', () => {
    expect(lists([{ name: 'Riverbend', people: [0, 1] }]).map(([label]) => label)).toEqual(['Living', 'Dead']);
  });
});
