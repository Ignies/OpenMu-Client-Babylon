import type { ISystemFactory } from '../world';
import { enterGateRequest } from '../../modules/warp';
import { Session } from '../../modules/session';
import { Loading } from '../../controllers/loading';
import { findEntranceGateAt, loadGates, type Gate } from '@/controllers/assets/mu';
import { onWorldEvent } from '../worldEvents';
import { prefetchWorldTerrain } from '../../controllers/assets/prefetchWorld';
import { isSliding } from './positionSlideSystem';

export const GateSystem: ISystemFactory = world => {
  let allGates: readonly Gate[] | null = null;
  let gatesOnMap: Gate[] = [];
  let indexedMap: number | null = null;

  let requestedGate: number | null = null;

  loadGates().then(
    gates => {
      allGates = gates;
      indexedMap = null;
    },
    err => console.error('Could not load the gate table:', err)
  );

  onWorldEvent(world, 'warpCompleted', () => {
    requestedGate = null;
  });

  return {
    update: () => {
      if (!allGates) return;
      if (Session.isOffline) return;
      // A warp is in flight: the hero's position is the old map's until the
      // new terrain is up, and a second EnterGate on top of it double-warps.
      if (Loading.sceneLoading) return;

      const playerEntity = world.playerEntity;
      if (!playerEntity) return;
      // `Hero->JumpTime == 0` (ZzzInterface.cpp:2679): no gate while the server's move slides him in.
      if (isSliding(playerEntity)) return;

      const map = playerEntity.worldIndex;
      if (map === undefined) return;

      if (indexedMap !== map) {
        gatesOnMap = allGates.filter(gate => gate.map === map);
        indexedMap = map;
        requestedGate = null;
      }

      if (gatesOnMap.length === 0) return;

      // The gate rectangle is in whole tiles and the hero is on tile
      // `trunc(pos)`: `round` fired half a tile before the hero was on it.
      const pos = playerEntity.transform.pos;
      const x = Math.trunc(pos.x);
      const y = Math.trunc(pos.z);

      const gate = findEntranceGateAt(gatesOnMap, map, x, y);

      if (!gate) {
        requestedGate = null;
        return;
      }

      if (requestedGate === gate.index) return;

      requestedGate = gate.index;

      // The exit gate names the destination map: start its terrain download
      // now, so the `MapChanged` answer finds the files already in flight.
      const exit = allGates[gate.target];
      if (exit && exit.map !== map) prefetchWorldTerrain(exit.map);

      enterGateRequest(gate.index);
    },
  };
};
