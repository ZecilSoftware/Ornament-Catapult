import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Vector3 } from 'three';
import { treeTop } from '../src/layout.js';
import { createScene } from '../src/scene.js';

function projectBounds({ min, max }, camera) {
  return [min.x, max.x].flatMap((x) => [min.y, max.y].flatMap((y) =>
    [min.z, max.z].map((z) => new Vector3(x, y, z).project(camera))));
}

test('the tree and loaded slingshot fit desktop and touch playfields even after launch', () => {
  const playfield = createScene();
  const { tree, slingshot, projectile, camera } = playfield;
  const readyBounds = [tree, slingshot, projectile].map((object) => new Box3().setFromObject(object));

  try {
    projectile.position.set(30, 15, -50);
    for (const [width, height] of [[1150, 558], [356, 523], [286, 440], [774, 316], [660, 430]]) {
      playfield.resize(width / height);
      camera.updateMatrixWorld();
      for (const point of readyBounds.flatMap((bounds) => projectBounds(bounds, camera))) {
        assert.ok(Math.abs(point.x) <= 0.87 && Math.abs(point.y) <= 0.91,
          `Framing clipped a subject at ${width} × ${height}`);
      }
    }

    const slingshotBounds = readyBounds[1];
    for (const [width, height, maxTreeX] of [[1150, 558, -0.14], [774, 316, -0.07]]) {
      playfield.resize(width / height);
      camera.updateMatrixWorld();
      const rightEdge = Math.max(...projectBounds(slingshotBounds, camera).map(({ x }) => x));
      assert.ok(rightEdge >= 0.83 && rightEdge <= 0.87,
        `Slingshot should sit near the right edge with a margin at ${width} × ${height}`);
      const topper = tree.localToWorld(new Vector3().copy(treeTop)).project(camera);
      assert.ok(topper.x <= maxTreeX, `Tree should sit clearly left of center at ${width} × ${height}`);
    }
  } finally {
    playfield.dispose();
  }
});
