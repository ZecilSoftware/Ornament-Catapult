import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, MathUtils, Raycaster, Vector3 } from 'three';
import { decorations, launchForward, launchOrigin, maxPull, testVelocity, treeZ } from '../src/layout.js';
import { createRoundPhysics } from '../src/physics.js';
import { createScene } from '../src/scene.js';

test('the tree, gifts, and loaded slingshot fit desktop and touch playfields even after launch', () => {
  const playfield = createScene();
  const { tree, slingshot, templates, gifts, camera } = playfield;
  const readyVertices = [];
  for (const subject of [tree, slingshot, templates, ...gifts]) {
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
    templates.position.set(30, 15, -50);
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
      const center = origin.clone().addScaledVector(new Vector3(launchForward.x, 0, launchForward.z), -maxPull);
      for (const y of [-0.4, 0.4]) {
        const point = center.clone().add(new Vector3(0, y, 0)).project(camera);
        assert.ok(Math.abs(point.x) <= 0.95 && Math.abs(point.y) <= 0.98,
          `Full draw clipped the ornament at ${width} × ${height}`);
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

test('portrait framing keeps the main tree clear of heavy fog with FX on and off', () => {
  const playfield = createScene();
  const { camera, scene, tree } = playfield;
  try {
    playfield.resize(364 / 818);
    camera.updateMatrixWorld();
    const { min, max } = new Box3().setFromObject(tree);
    const farthestDepth = Math.max(...[min.x, max.x].flatMap((x) =>
      [min.y, max.y].flatMap((y) => [min.z, max.z].map((z) =>
        -new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse).z))));

    for (const enabled of [true, false]) {
      playfield.setComposerLighting(enabled);
      const { near, far } = scene.fog;
      const fog = MathUtils.smoothstep(farthestDepth, near, far);
      assert.ok(fog < 0.15, `Fog blends ${Math.round(fog * 100)}% of the sky into the tree with FX ${enabled ? 'on' : 'off'}`);
    }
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
    assert.equal(playfield.templates.position.y, 2.8);
    assert.ok(modelForward.distanceTo(towardTree) < 1e-9);
    assert.ok(shotForward.distanceTo(towardTree) < 1e-9);
  } finally {
    playfield.dispose();
  }
});

test('hanging baubles clear the rendered foliage at Ready and after the preset reaction', () => {
  const playfield = createScene();
  const { tree, branches } = playfield;
  const canopies = branches.map((branch) => branch.children.find(({ geometry }) =>
    geometry?.type === 'LatheGeometry'));
  const ray = new Raycaster();
  const rayOriginRadius = 10;

  function assertClearance({ x, y, z }, width, index, phase) {
    const centerRadius = Math.hypot(x, z - treeZ);
    const outward = new Vector3(x, 0, z - treeZ).normalize();
    const outside = new Vector3(outward.x * rayOriginRadius, y, treeZ + outward.z * rayOriginRadius);
    ray.set(outside, outward.negate());
    const [foliage] = ray.intersectObjects(canopies, false);
    if (foliage) {
      assert.ok(centerRadius - width > rayOriginRadius - foliage.distance,
        `Decoration ${index} clips foliage ${phase} at y=${y}`);
    }
  }

  function assertBaubleClearance({ x, y, z }, radius, index, phase) {
    for (const fraction of [-0.75, -0.5, 0, 0.5, 0.75]) {
      assertClearance({ x, y: y + fraction * radius, z }, radius * Math.sqrt(1 - fraction ** 2), index, phase);
    }
  }

  try {
    tree.updateWorldMatrix(true, true);
    playfield.decorations.forEach(({ ornament, hanger }, index) => {
      const { radius, anchor } = decorations[index];
      const center = ornament.getWorldPosition(new Vector3());
      const { height, radiusBottom, radiusTop } = hanger.geometry.parameters;
      const hangerTip = hanger.localToWorld(new Vector3(0, height / 2, 0));
      assert.ok(hangerTip.distanceTo({ x: anchor.x, y: anchor.y, z: treeZ + anchor.z }) < 1e-6);
      assert.ok(Math.hypot(hangerTip.x - center.x, hangerTip.z - center.z) < 1e-6);
      assertBaubleClearance(center, radius, index, 'at Ready');
      assertClearance({ x: center.x, y: center.y + radius, z: center.z }, radiusBottom, index, 'at Ready');
      assertClearance(hangerTip, radiusTop, index, 'at Ready');
    });

    const round = createRoundPhysics();
    const fixedStep = 1 / 60;
    const shot = round.launch(testVelocity);
    for (let step = 0; step < 120 && !shot.impact; step += 1) round.step(fixedStep);
    assert.equal(shot.impact?.target, 'tree');
    for (let step = 0; step < 5 * 60; step += 1) round.step(fixedStep);

    // Use the final physics poses for the rendered canopy and surviving baubles.
    branches.forEach((branch, index) => {
      const { position, quaternion } = round.branches[index];
      branch.position.set(position.x, position.y, position.z - treeZ);
      branch.quaternion.copy(quaternion);
    });
    tree.updateWorldMatrix(true, true);
    assert.ok(round.ornaments.some(({ hanger }) => hanger), 'The preset should leave baubles hanging');
    round.ornaments.forEach(({ body, hanger }, index) => {
      if (!hanger) return;
      assertBaubleClearance(body.position, decorations[index].radius, index, 'after the reaction');
    });
  } finally {
    playfield.dispose();
  }
});
