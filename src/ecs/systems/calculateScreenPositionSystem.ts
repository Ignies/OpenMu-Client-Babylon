import { Matrix, Vector2, type Viewport } from '../../controllers/render/babylon/exports';
import {
  clearScreenPositionListeners,
  emitScreenPosition,
  emitScreenPositionFrameEnd,
} from '../../controllers/interface/screenPositionBus';
import type { Entity, ISystemFactory } from '../world';

const DIST = 10;

const DIST_SQUARED = DIST ** 2;


/** Babylon ProjectToRef with identity world, shared across world-space anchors.
 * Keep the same Float32 matrix product and viewport origin on both backends. */
function screenProjectionToRef(
  viewProjection: Matrix, viewport: Viewport, halfZ: boolean, out: Matrix
): void {
  const w = viewport.width / 2, h = viewport.height / 2;
  Matrix.FromValuesToRef(
    w, 0, 0, 0,
    0, -h, 0, 0,
    0, 0, halfZ ? 1 : 0.5, 0,
    viewport.x + w, viewport.y + h, halfZ ? 0 : 0.5, 1, out
  );
  viewProjection.multiplyToRef(out, out);
}

export const CalculateScreenPositionSystem: ISystemFactory = world => {
  const query = world.with('screenPosition', 'worldIndex', 'transform');

  const viewProjection = Matrix.Identity();

  const projection = Matrix.Identity();

  const result = Vector2.Zero();
  const hiddenEntities = new Set<Entity>();

  query.onEntityRemoved.subscribe(e => {
    hiddenEntities.delete(e);
    clearScreenPositionListeners(e);
  });

  const scene = world.scene;

  const engine = scene.getEngine();

  return {
    update: () => {
      const terrain = world.terrain;
      if (!terrain) return;
      const playerEntity = world.playerEntity;

      if (!playerEntity) return;

      const camera = scene.activeCamera;
      if (!camera) return;

      const entities = query.entities;
      const count = entities.length;
      if (!count) {
        emitScreenPositionFrameEnd();
        return;
      }

      const renderW = engine.getRenderWidth();
      const renderH = engine.getRenderHeight();
      camera.viewport.toGlobalToRef(renderW, renderH, world.viewport);

      // Project with the camera's *current* view matrix, not
      // `scene.getTransformMatrix()`, which is the matrix of the previous
      // `scene.render()` - a stale camera makes labels trail their owners.
      camera
        .getViewMatrix()
        .multiplyToRef(camera.getProjectionMatrix(), viewProjection);

      screenProjectionToRef(viewProjection, world.viewport, engine.isNDCHalfZRange, projection);

      // Labels are CSS-positioned, so convert render pixels to CSS pixels
      // (device pixel ratio / hardware scaling).
      const canvas = engine.getRenderingCanvas();
      const cssW = canvas?.clientWidth || renderW;
      const cssH = canvas?.clientHeight || renderH;
      const ratioX = renderW / cssW;
      const ratioY = renderH / cssH;

      const mapParent = world.mapParent.position;

      const hero = playerEntity.transform;
      const hx = hero.pos.x + (hero.posOffset?.x ?? 0);
      const hy = hero.pos.y + (hero.posOffset?.y ?? 0);
      const hz = hero.pos.z + (hero.posOffset?.z ?? 0);
      const m = projection.m;

      // A listener may remove entities. Keep forEach's initial upper bound
      // and skip indices vacated by Miniplex during synchronous dispatch.
      for (let i = 0; i < count && i < entities.length; i++) {
        const entity = entities[i];
        if (world.mapIndex !== entity.worldIndex) {
          if (!hiddenEntities.has(entity)) {
            hiddenEntities.add(entity);
            entity.screenPosition.x = entity.screenPosition.y = 0;
            result.copyFrom(entity.screenPosition);
            emitScreenPosition(entity, result);
          }
          continue;
        }

        // Anchor at the rendered position: `transform.pos` is the tile
        // corner, `posOffset` centres characters on the tile (RenderSystem /
        // HeadTrackingSystem apply the same sum).
        const { pos, posOffset } = entity.transform;
        const x = pos.x + (posOffset?.x ?? 0) + mapParent.x;
        const y = pos.y + (posOffset?.y ?? 0) + mapParent.y;
        const z = pos.z + (posOffset?.z ?? 0) + mapParent.z;
        const dx = hx - x, dy = hy - y, dz = hz - z;
        const scrPos = entity.screenPosition;
        if (dx * dx + dy * dy + dz * dz < DIST_SQUARED) {
          // Match Babylon TransformCoordinates exactly, omitting unused depth.
          const top = y + scrPos.worldOffsetZ;
          const rw = 1 / (x * m[3] + top * m[7] + z * m[11] + m[15]);
          scrPos.x = (x * m[0] + top * m[4] + z * m[8] + m[12]) * rw / ratioX;
          scrPos.y = (x * m[1] + top * m[5] + z * m[9] + m[13]) * rw / ratioY;
        } else {
          scrPos.x = scrPos.y = 0;
        }

        // An emoji bubble hangs off its own world anchor (over the head, or
        // on the shoulder facing the camera - placed by EmojiBubbleSystem)
        // rather than off the balloon anchor above, so it gets its own
        // projection here, where the matrices and the ratios are to hand.
        const bubble = entity.emojiBubble;

        if (bubble) {
          const bx = bubble.anchor.x + mapParent.x;
          const by = bubble.anchor.y + mapParent.y;
          const bz = bubble.anchor.z + mapParent.z;
          // The viewport matrix preserves clip w. Test before division and
          // reuse the same value for both CSS coordinates.
          const w = bx * m[3] + by * m[7] + bz * m[11] + m[15];
          if (w > 0) {
            const rw = 1 / w;
            bubble.screenX = (bx * m[0] + by * m[4] + bz * m[8] + m[12]) * rw / ratioX;
            bubble.screenY = (bx * m[1] + by * m[5] + bz * m[9] + m[13]) * rw / ratioY;
            bubble.onScreen = true;
          } else {
            bubble.onScreen = false;
          }
        }

        if (scrPos.x * scrPos.x + scrPos.y * scrPos.y < 0.1) {
          if (hiddenEntities.has(entity)) continue;
          hiddenEntities.add(entity);
        } else if (hiddenEntities.size) {
          hiddenEntities.delete(entity);
        }
        emitScreenPosition(entity, result.copyFrom(scrPos));
      }

      emitScreenPositionFrameEnd();
    },
  };
};
