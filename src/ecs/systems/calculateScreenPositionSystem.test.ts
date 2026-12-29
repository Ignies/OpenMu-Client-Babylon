import { expect, it, vi } from 'vitest';
import { World as Entities } from 'miniplex';
import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { ArcRotateCamera, Matrix, Scene, Vector3, Viewport } from '../../controllers/render/babylon/exports';
import { onScreenPosition, onScreenPositionFrameEnd } from '../../controllers/interface/screenPositionBus';
import type { Entity, World } from '../world';
import { CalculateScreenPositionSystem } from './calculateScreenPositionSystem';

it('matches Babylon with separate anchors, CSS scaling, viewport offsets and a moving camera', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const camera = new ArcRotateCamera('cam', 0, 1, 10, Vector3.Zero(), scene);
  camera.viewport = new Viewport(.12, .15, .64, .52);
  vi.spyOn(engine, 'getRenderingCanvas').mockReturnValue({ clientWidth: 213, clientHeight: 181 } as HTMLCanvasElement);
  const map = new Vector3(.2, -.3, .5);
  const world = Object.assign(new Entities<Entity>(), {
    scene, terrain: {}, mapIndex: 1, viewport: new Viewport(0, 0, 1, 1),
    mapParent: { position: map }, playerEntity: { transform: { pos: Vector3.Zero() } },
  }) as unknown as World;
  const transform = { pos: new Vector3(3, 1, 2), posOffset: new Vector3(.3, .2, .1), rot: Vector3.Zero(), scale: 1 };
  const screenPosition = { x: 0, y: 0, worldOffsetZ: 1.6 };
  const bubble = {
    anchor: new Vector3(1, 4, .2), onScreen: false, screenX: 0, screenY: 0,
    id: null, picture: null, glyph: null, life: 1, duration: 1, serial: 1, isSide: true,
  };
  const { update } = CalculateScreenPositionSystem(world);
  if (!update) throw new Error('Missing projection update');
  const entity = world.add({ worldIndex: 1, transform, screenPosition, emojiBubble: bubble });
  const seen = vi.fn();
  const unsubscribe = onScreenPosition(entity, seen);
  try {
    const sx = engine.getRenderWidth() / 213;
    const sy = engine.getRenderHeight() / 181;
    for (let i = 0; i < 18; i++) {
      camera.alpha = i / 3;
      update(0);
      const view = camera.getViewMatrix().multiply(camera.getProjectionMatrix());
      const project = (v: Vector3) => Vector3.Project(v, Matrix.IdentityReadOnly, view, world.viewport);
      const label = project(transform.pos.add(transform.posOffset).add(map).addInPlaceFromFloats(0, 1.6, 0));
      const side = project(bubble.anchor.add(map));
      expect([screenPosition.x, screenPosition.y]).toEqual([label.x / sx, label.y / sy]);
      expect([bubble.screenX, bubble.screenY, bubble.onScreen]).toEqual([side.x / sx, side.y / sy, true]);
    }
    bubble.anchor.copyFrom(camera.position).scaleInPlace(2);
    transform.pos.x = 100;
    update(0);
    update(0);
    expect(bubble.onScreen).toBe(false);
    expect([screenPosition.x, screenPosition.y]).toEqual([0, 0]);
    expect(seen).toHaveBeenCalledTimes(19);
    transform.pos.x = 1;
    update(0);
    expect(seen).toHaveBeenCalledTimes(20);
  } finally {
    unsubscribe();
    engine.dispose();
  }
});

it('ends an empty frame without computing camera matrices', () => {
  const engine = new NullEngine();
  const scene = new Scene(engine);
  const camera = new ArcRotateCamera('cam', 0, 1, 10, Vector3.Zero(), scene);
  const world = Object.assign(new Entities<Entity>(), {
    scene, terrain: {}, viewport: new Viewport(0, 0, 1, 1),
    mapParent: { position: Vector3.Zero() }, playerEntity: { transform: { pos: Vector3.Zero() } },
  }) as unknown as World;
  const end = vi.fn();
  const stop = onScreenPositionFrameEnd(end);
  try {
    const view = vi.spyOn(camera, 'getViewMatrix');
    CalculateScreenPositionSystem(world).update?.(0);
    expect(end).toHaveBeenCalledTimes(1);
    expect(view).not.toHaveBeenCalled();
  } finally {
    stop();
    engine.dispose();
  }
});
