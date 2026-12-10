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
  const slingshotBounds = new Box3().setFromObject(slingshot);
  const readyVertices = [];
  for (const subject of [tree, slingshot, projectile]) {
    subject.updateWorldMatrix(true, true);
    subject.traverse((object) => {
      if (!object.isMesh) return;
      const positions = object.geometry.attributes.position;
      for (let vertex = 0; vertex < positions.count; vertex += 1) {
        readyVertices.push(new Vector3().fromBufferAttribute(positions, vertex).applyMatrix4(object.matrixWorld));
      }
    });
  }

  try {
    projectile.position.set(30, 15, -50);
    const playfields = [[1390, 784], [1150, 558], [364, 728], [286, 440], [808, 306], [660, 430], [1280, 360]];
    for (const [width, height] of playfields) {
      playfield.resize(width / height);
      camera.updateMatrixWorld();
      for (const vertex of readyVertices) {
        const point = vertex.clone().project(camera);
        assert.ok(Math.abs(point.x) <= 0.87 && Math.abs(point.y) <= 0.925,
          `Framing clipped a subject at ${width} × ${height}`);
      }
    }

    for (const [width, height, maxTreeX] of [[1390, 784, -0.30], [808, 306, -0.12], [1280, 360, 0]]) {
      playfield.resize(width / height);
      camera.updateMatrixWorld();
      const rightEdge = Math.max(...projectBounds(slingshotBounds, camera).map(({ x }) => x));
      assert.ok(rightEdge >= 0.70 && rightEdge <= 0.77,
        `Slingshot should have about 13% of the canvas to its right at ${width} × ${height}`);
      const topper = tree.localToWorld(new Vector3().copy(treeTop)).project(camera);
      assert.ok(topper.x <= maxTreeX, `Tree topper should sit at or left of center at ${width} × ${height}`);
    }
  } finally {
    playfield.dispose();
  }
});

test('a taller portrait playfield opens the lens while keeping the camera pose', () => {
  const playfield = createScene();
  const { camera } = playfield;
  try {
    playfield.resize(0.68);
    const portraitPosition = camera.position.clone();
    const portraitRotation = camera.quaternion.clone();
    playfield.resize(0.5);
    assert.ok(camera.position.equals(portraitPosition));
    assert.ok(camera.quaternion.equals(portraitRotation));
    assert.ok(camera.zoom < 1);
  } finally {
    playfield.dispose();
  }
});
