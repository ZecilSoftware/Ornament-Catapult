import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Vector3 } from 'three';
import { launchOrigin, maxPull, testVelocity, treeZ } from '../src/layout.js';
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

    const origin = new Vector3().copy(launchOrigin);
    for (const [width, height] of playfields) {
      playfield.resize(width / height);
      camera.updateMatrixWorld();
      const towardCamera = camera.position.clone().sub(origin).normalize();
      const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 12) {
        const center = towardCamera.clone()
          .addScaledVector(right, Math.cos(angle) * 0.75)
          .addScaledVector(up, Math.sin(angle) * 0.75)
          .setLength(maxPull).add(origin);
        for (const y of [-0.4, 0.4]) {
          const point = center.clone().add(new Vector3(0, y, 0)).project(camera);
          assert.ok(Math.abs(point.x) <= 0.95 && Math.abs(point.y) <= 0.98,
            `Full draw clipped the ornament at ${width} × ${height}`);
        }
      }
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

test('the rendered slingshot is twice as tall and the preset still faces the tree', () => {
  const playfield = createScene();
  try {
    const modelForward = new Vector3(0, 0, -1).applyQuaternion(playfield.slingshot.quaternion);
    const shotForward = new Vector3(testVelocity.x, 0, testVelocity.z).normalize();
    const towardTree = new Vector3(-launchOrigin.x, 0, treeZ - launchOrigin.z).normalize();
    const forkHeight = new Box3().setFromObject(playfield.slingshot).max.y;
    assert.ok(Math.abs(forkHeight - 3.61) < 1e-6);
    assert.equal(playfield.projectile.position.y, 2.8);
    assert.ok(modelForward.distanceTo(towardTree) < 1e-9);
    assert.ok(shotForward.distanceTo(towardTree) < 1e-9);
  } finally {
    playfield.dispose();
  }
});
