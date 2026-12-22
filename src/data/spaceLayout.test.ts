/** The rail's order from the account's layout, and what a move writes back. */
import { beforeEach, describe, expect, test } from '@jest/globals';
import './testing/webMocks';
import { setSpaces } from '@web/stores/spaces';
import { spaceRailOrder } from '@web/stores/spaceRailOrder';
import { spaceFolders, type SpaceFolder } from '@web/stores/spaceFolders';
import { resetStores, space } from './testing/fixtures';
import { arrangeRail, createFolderForSpace, moveOnRail, railEntries, railMoves } from './spaceLayout';

const folder = (id: string, spaceIds: string[], order = 0): SpaceFolder => ({ id, name: id, color: '#123456', spaceIds, order, createdAt: 0 }) as unknown as SpaceFolder;
const ids = (list: ReturnType<typeof arrangeRail>) => list.map((e) => (e.kind === 'folder' ? `${e.id}(${e.spaceIds.join(',')})` : e.id));

describe('arrangeRail', () => {
  test('follows the rail order, folders and loose spaces together', () => {
    expect(ids(arrangeRail(['a', 'b', 'c', 'd'], [folder('f', ['b', 'c'])], ['d', 'f', 'a']))).toEqual(['d', 'f(b,c)', 'a']);
  });

  test('what the order does not name comes after it: folders, then spaces', () => {
    expect(ids(arrangeRail(['a', 'b', 'c'], [folder('g', [], 1), folder('f', ['b'], 0)], ['f']))).toEqual(['f(b)', 'g()', 'a', 'c']);
  });

  test('an order from before folders existed puts them on top', () => {
    expect(ids(arrangeRail(['a', 'b', 'c'], [folder('f', ['b'])], ['c', 'a']))).toEqual(['f(b)', 'c', 'a']);
  });

  test('spaces you left are neither listed nor counted in a folder', () => {
    expect(ids(arrangeRail(['a'], [folder('f', ['gone', 'a'])], ['gone', 'f']))).toEqual(['f(a)']);
  });
});

describe('moving', () => {
  beforeEach(() => {
    resetStores();
    for (const f of [...spaceFolders.all()]) spaceFolders.remove(f.id);
    setSpaces({ spaces: ['a', 'b', 'c'].map((id) => space(id, [])) });
    spaceRailOrder.set(['a', 'b', 'c']);
  });

  test('one place up or down, never past an end', () => {
    expect(railMoves('a')).toEqual({ up: false, down: true });
    moveOnRail('a', -1);
    expect(ids(railEntries())).toEqual(['a', 'b', 'c']);
    moveOnRail('a', 1);
    expect(ids(railEntries())).toEqual(['b', 'a', 'c']);
  });

  test('a new folder takes the place its space had, and its spaces move inside it', () => {
    const id = createFolderForSpace('b', 'Work');
    expect(ids(railEntries())).toEqual(['a', `${id}(b)`, 'c']);
    spaceFolders.addSpace(id, 'c');
    expect(railMoves('b')).toEqual({ up: false, down: true });
    moveOnRail('b', 1);
    expect(ids(railEntries())).toEqual(['a', `${id}(c,b)`]);
  });
});
