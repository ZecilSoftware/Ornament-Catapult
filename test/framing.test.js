import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Vector3 } from 'three';
import { createScene } from '../src/scene.js';

test('the tree and loaded slingshot fit desktop and touch playfields even after launch', () => {
  const playfield = createScene();
  const { tree, slingshot, projectile, camera } = playfield;
  const readyBounds = [tree, slingshot, projectile].map((object) => new Box3().setFromObject(object));

  try {
    projectile.position.set(30, 15, -50);
    for (const [width, height] of [[1150, 558], [356, 523], [286, 440], [810, 305]]) {
      playfield.resize(width / height);
      camera.updateMatrixWorld();
      for (const { min, max } of readyBounds) {
        for (const x of [min.x, max.x]) {
          for (const y of [min.y, max.y]) {
            for (const z of [min.z, max.z]) {
              const point = new Vector3(x, y, z).project(camera);
              assert.ok(Math.abs(point.x) <= 0.87 && Math.abs(point.y) <= 0.87,
                `Framing clipped a subject at ${width} × ${height}`);
            }
          }
        }
      }
    }
  } finally {
    playfield.dispose();
  }
});
