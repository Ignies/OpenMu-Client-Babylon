import { describe, expect, it } from 'vitest';
import { createPathfinding } from './pathfinding';

/**
 * The Elbeland rope bridge at (150, 100): the chasm leaves one diagonal
 * opening, with (149, 99) and (150, 100) both flagged TW_NOGROUND. The map is
 * laid out here the way `PathfindingSystem` builds it - every unwalkable tile
 * closed, everything else open.
 */
function bridgeMap() {
  const pathfinder = createPathfinding({ width: 8, height: 8 });
  // (x, y) with the pinch between (3, 3) and (4, 2); the tiles the diagonal
  // cuts past, (4, 3) and (3, 2), are the hole.
  const closed = [
    [0, 0], [1, 0], [2, 0], [3, 0],
    [0, 1], [1, 1], [2, 1], [3, 1],
    [3, 2], [4, 3],
    [5, 4], [6, 4], [7, 4],
    [4, 5], [5, 5], [6, 5], [7, 5],
  ];
  pathfinder.applyClosedPatch(
    closed.map(([x, y]) => pathfinder.indexToId(x, y))
  );
  return pathfinder;
}

describe('createPathfinding', () => {
  it('crosses a bridge whose only opening is a diagonal between two holes', () => {
    const path = bridgeMap().search({ x: 2, y: 4 }, { x: 5, y: 1 });

    expect(path[path.length - 1]).toEqual({ x: 5, y: 1 });
    expect(path).toContainEqual({ x: 3, y: 3 });
    expect(path).toContainEqual({ x: 4, y: 2 });
    // Straight over the pinch, not the long way round the chasm.
    expect(path.length).toBeLessThanOrEqual(5);
  });

  it('still refuses to walk onto a closed tile', () => {
    const path = bridgeMap().search({ x: 2, y: 4 }, { x: 5, y: 1 });

    expect(path).not.toContainEqual({ x: 3, y: 2 });
    expect(path).not.toContainEqual({ x: 4, y: 3 });
  });

  it('keeps live nodes in sync across patches, save, load and map resets', () => {
    const pf = createPathfinding({ width: 3, height: 2 });
    pf.applyClosedPatch([1, 4, -1, 6]);
    expect(pf.generateString()).toBe('101101');
    const tile = pf.getNode(2, 0);
    if (!tile) throw new Error('Missing patched tile');
    expect(tile.weight).toBe(0);
    expect(pf.getNode(-1, 1)).toBeUndefined();
    expect(pf.getNode(1, 2)).toBeUndefined();
    pf.applyOpenedPatch([1, 4]);
    expect(tile.weight).toBe(1);
    pf.parseString('001100');
    expect(tile.weight).toBe(0);
    expect(pf.generateString()).toBe('001100');
    pf.clear();
    tile.weight = 2;
    expect(pf.generateString()).toBe('111121');
    expect(pf.findNode({ x: 99, y: -1 })).toBe(tile);
    expect(pf.graph.grid[2][0]).toBe(tile);
    expect(pf.graph.nodes[4]).toBe(tile);
  });

  it('updates routes when a gap closes and reopens between searches', () => {
    const pf = createPathfinding({ width: 5, height: 3 });
    const from = { x: 0, y: 1 };
    const to = { x: 4, y: 1 };
    const gap = pf.indexToId(2, 1);
    pf.applyClosedPatch([gap - 1, gap + 1]);
    const straight = Array.from({ length: 5 }, (_, x) => ({ x, y: 1 }));
    expect(pf.search(from, to)).toEqual(straight);
    pf.applyClosedPatch([gap]);
    expect(pf.search(from, to, { closest: false })).toEqual([from]);
    expect(pf.search(from, to)).toEqual(straight.slice(0, 2));
    pf.applyOpenedPatch([gap]);
    expect(pf.search(from, to)).toEqual(straight);
  });

  it('resets visited nodes after hitting the expansion cap', () => {
    const pf = createPathfinding({ width: 8, height: 8 });
    const from = { x: 0, y: 0 };
    const to = { x: 6, y: 6 };
    expect(pf.search(from, to, { maxExpansions: 1 })).toEqual([from, { x: 1, y: 1 }]);
    expect(pf.search(from, to)).toEqual(
      Array.from({ length: 7 }, (_, i) => ({ x: i, y: i }))
    );
  });

  it('reads weights before and after a node is requested without sharing writes', () => {
    const pf = createPathfinding({ width: 3, height: 3 });
    pf.applyClosedPatch([pf.indexToId(0, 1)]);
    expect(pf.graph.getWeight(0, 1)).toBe(0);
    expect(pf.graph.getWeight(1, 1)).toBe(1);
    const middle = pf.getNode(1, 1);
    if (!middle) throw new Error('Missing center tile');
    middle.weight = 3;
    expect(pf.graph.getWeight(1, 1)).toBe(3);
    expect(pf.graph.getWeight(2, 1)).toBe(1);
    pf.clear();
    expect(middle.weight).toBe(1);
    expect(pf.getNode(1, 1)).toBe(middle);
  });
});
