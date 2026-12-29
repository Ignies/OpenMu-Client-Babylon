import type { IVector2Like } from '@babylonjs/core/Maths/math.like';
import { Graph, type GridNode, astar } from './astar';

type MapInfo = {
  width: number;
  height: number;
};

type Pathfinding<TValue> = {
  graph: Graph;
  mapInfo: MapInfo;
  posToIndex: (pos: IVector2Like) => [number, number];
  indexToPos: (ind: [number, number]) => IVector2Like;
  search: (
    from: IVector2Like,
    to: IVector2Like,
    options?: Parameters<(typeof astar)['search']>[3]
  ) => IVector2Like[];
  findNode: (point: IVector2Like) => GridNode<TValue> | undefined;
  getNode: (i: number, j: number) => GridNode<TValue> | undefined;
  parseString: (str: string) => void;
  generateString: () => string;
  idToIndex: (id: number, ref?: [number, number]) => [number, number];
  indexToId: (i: number, j: number) => number;
  applyOpenedPatch: (ids: number[]) => void;
  applyClosedPatch: (ids: number[]) => void;
  clear: () => void;
};

export function createPathfinding<TValue = number>(
  mapInfo: MapInfo
): Pathfinding<TValue> {
  const open = new Array<number>(mapInfo.height).fill(1);
  const graph = new Graph(new Array(mapInfo.width).fill(open), { diagonal: true });

  /**
   * Tile under a world point. Clamped to the map: a click that lands past
   * the edge (the camera sees beyond tile 255) becomes a walk to the edge
   * tile instead of an out-of-range read that threw.
   */
  function posToIndex(v3: IVector2Like): [number, number] {
    let { x, y } = v3;
    x += 0.5;
    y += 0.5;
    const i = Math.min(Math.max(Math.floor(x), 0), mapInfo.width - 1);
    const j = Math.min(Math.max(Math.floor(y), 0), mapInfo.height - 1);
    return [i, j];
  }

  function indexToV3(ind: [number, number]): IVector2Like {
    return { x: ind[0], y: ind[1] };
  }

  const getNode = (x: number, y: number) =>
    graph.getNode(x, y) as GridNode<TValue> | undefined;

  function patch(ids: number[], weight: number) {
    if (!Array.isArray(ids)) return;
    for (const id of ids) {
      graph.setWeight(Math.floor(id / mapInfo.height), id % mapInfo.height, weight);
    }
  }

  function indexToId(i: number, j: number): number {
    return i * mapInfo.height + j;
  }

  return {
    mapInfo,
    graph,
    posToIndex: posToIndex,
    indexToPos: indexToV3,
    search: (from, to, options) => {
      const startPoint = posToIndex(from);
      const finishPoint = posToIndex(to);
      const start = graph.getNode(...startPoint);
      const finish = graph.getNode(...finishPoint);
      if (!start || !finish) throw new RangeError('Invalid pathfinding coordinates');
      // `closest`: a click on (or walled off from) an unwalkable tile still
      // walks the hero as far toward it as the map allows, the way the
      // original's `PathFinding2` does, instead of ignoring the click.
      const result = astar.search(graph, start, finish, {
        closest: true,
        ...options,
      });

      return [
        indexToV3(startPoint),
        ...result.map(node => {
          return indexToV3([node.x, node.y]);
        }),
      ];
    },
    getNode,
    findNode: point => {
      const startPoint = posToIndex(point);
      return getNode(startPoint[0], startPoint[1]);
    },
    generateString: () => {
      let s = '';
      for (let x = 0; x < mapInfo.width; x++) {
        for (let y = 0; y < mapInfo.height; y++) s += graph.getWeight(x, y);
      }
      return s;
    },
    parseString: str => {
      for (let x = 0; x < mapInfo.width; x++) {
        for (let y = 0; y < mapInfo.height; y++) {
          graph.setWeight(x, y, str[indexToId(x, y)] === '0' ? 0 : 1);
        }
      }
    },
    idToIndex: (id, ref) => {
      const x = Math.floor(id / mapInfo.height);
      const z = id % mapInfo.height;
      if (ref !== undefined) {
        ref[0] = x;
        ref[1] = z;
        return ref;
      }
      return [x, z];
    },
    indexToId,
    applyOpenedPatch: ids => patch(ids, 1),
    applyClosedPatch: ids => patch(ids, 0),
    clear: () => {
      for (let x = 0; x < mapInfo.width; x++) {
        for (let y = 0; y < mapInfo.height; y++) graph.setWeight(x, y, 1);
      }
    },
  };
}
