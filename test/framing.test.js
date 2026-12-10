import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { launchOrigin, testVelocity, treeZ } from '../src/layout.js';
import { createScene } from '../src/scene.js';

test('the tree and loaded slingshot fit desktop and touch playfields even after launch', () => {
  const playfield = createScene();
  const { tree, slingshot, projectile, camera } = playfield;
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

    const placements = [
      { width: 1230, height: 605, beforeX: 0.818, beforeY: 0.789 },
      { width: 294, height: 471, beforeX: 0.689, beforeY: 0.787 },
      { width: 294, height: 192, beforeX: 0.757, beforeY: 0.804 },
      { width: 1280, height: 360, beforeX: 0.842, beforeY: 0.784 },
    ];
    for (const { width, height, beforeX, beforeY } of placements) {
      playfield.resize(width / height);
      camera.updateMatrixWorld();
      const center = new Vector3().copy(launchOrigin).project(camera);
      const leftward = beforeX - (1 + center.x) / 2;
      const downward = (1 - center.y) / 2 - beforeY;
      assert.ok(Math.abs(leftward - 0.15) < 0.015,
        `Expected about 15% more leftward travel at ${width} × ${height}`);
      assert.ok(downward > 0.01 && downward < 0.05,
        `Expected a modest downward shift at ${width} × ${height}`);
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

test('the rendered slingshot and preset shot face the tree', () => {
  const playfield = createScene();
  try {
    const modelForward = new Vector3(0, 0, -1).applyQuaternion(playfield.slingshot.quaternion);
    const shotForward = new Vector3(testVelocity.x, 0, testVelocity.z).normalize();
    const towardTree = new Vector3(-launchOrigin.x, 0, treeZ - launchOrigin.z).normalize();
    assert.ok(modelForward.distanceTo(towardTree) < 1e-9);
    assert.ok(shotForward.distanceTo(towardTree) < 1e-9);
  } finally {
    playfield.dispose();
  }
});
