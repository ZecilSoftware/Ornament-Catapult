import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRoundPhysics } from '../src/physics.js';
import { decorations, groundY, launchOrigin, projectileRadius, testVelocity, treeLayers, treeScale, treeStar, treeZ } from '../src/layout.js';

test('the aim sight follows free flight and ends at a tree or snow contact', () => {
  const round = createRoundPhysics();
  const treePath = new Float32Array(40 * 6);
  const snowPath = new Float32Array(40 * 6);
  const treeCount = round.traceAim(launchOrigin, testVelocity, treePath);
  const snowCount = round.traceAim(launchOrigin, { x: -5, y: 0, z: 0 }, snowPath);

  assert.ok(treeCount < 40 && snowCount < 40);
  assert.ok(treePath[treeCount * 6 - 2] > groundY);
  assert.ok(Math.abs(snowPath[snowCount * 6 - 2] - groundY) < 1e-6);
  assert.equal(round.projectile.world, null);

  round.launch(testVelocity);
  for (let segment = 0; segment < 5; segment += 1) {
    round.step(3 / 60);
    const end = treePath.slice(segment * 6 + 3, segment * 6 + 6);
    assert.ok(Math.hypot(...round.projectile.position.toArray().map((value, axis) => value - end[axis])) < 1e-6);
  }

  let impact;
  for (let frame = 0; frame < 60 && !impact; frame += 1) impact = round.step(1 / 60);
  const estimatedContact = treePath.slice(treeCount * 6 - 3, treeCount * 6);
  assert.ok(impact);
  const { x, y, z } = impact.point;
  assert.ok(Math.hypot(x - estimatedContact[0], y - estimatedContact[1], z - estimatedContact[2]) < projectileRadius);
});

test('trunk, lower, upper, and side hits move tiers and stop the shot at contact', () => {
  const laneVelocity = { x: 0, y: 0, z: -14 };
  const shots = [
    { branchIndex: null, position: { x: 0, y: 0.55, z: treeZ + 1.8 } },
    { branchIndex: 0, position: { x: 0, y: 1.9, z: treeZ + 4 } },
    { branchIndex: 1, position: { x: 0, y: 3.25, z: treeZ + 4 } },
    { branchIndex: 2, position: { x: 0, y: 4.9, z: treeZ + 4 } },
    { branchIndex: 1, position: { x: 3.8, y: 3.8, z: treeZ }, velocity: { x: -14, y: 0, z: 0 } },
  ];

  for (const { branchIndex, position, velocity = laneVelocity } of shots) {
    const round = createRoundPhysics();
    round.launch(velocity, position);

    let impact;
    for (let frame = 0; frame < 30 && !impact; frame += 1) impact = round.step(0.08);
    assert.ok(impact);
    assert.equal(impact.branchIndex, branchIndex);
    assert.equal(impact.source, 'projectile');
    assert.equal(impact.target, 'tree');
    assert.ok(impact.speed > 0);
    assert.equal(round.projectile.world, null);

    const center = round.projectile.position.clone();
    assert.ok(Math.abs(center.distanceTo(impact.point) - projectileRadius) < 1e-9);
    assert.equal(round.step(0.08), undefined);
    assert.deepEqual(round.projectile.position, center);

    const movedBranch = round.branches[branchIndex ?? 0];
    let maxTilt = 0;
    for (let frame = 0; frame < 30; frame += 1) {
      round.step(1 / 60);
      const { x, z } = movedBranch.quaternion;
      maxTilt = Math.max(maxTilt, 2 * Math.hypot(x, z));
    }
    assert.ok(maxTilt > 0.01, `Expected tier motion after hitting ${branchIndex ?? 'the trunk'}`);
  }
});

test('a shot grazing the star’s upper tip attaches to the top tier', () => {
  const round = createRoundPhysics();
  const { position, outerRadius } = treeStar;
  const tipY = position.y + outerRadius * treeScale;
  round.launch({ x: 0, y: 0, z: -16 }, {
    x: position.x,
    y: tipY + projectileRadius / 2,
    z: treeZ + position.z + 2,
  });

  let impact;
  for (let frame = 0; frame < 20 && !impact; frame += 1) impact = round.step(1 / 60);
  assert.ok(impact);
  assert.equal(impact.branchIndex, treeLayers.length - 1);
  assert.ok(impact.point.y >= tipY - 0.05);
  assert.equal(round.projectile.world, null);
});

test('ground contact keeps the projectile in play and does not emit a tree impact', () => {
  const round = createRoundPhysics();
  round.launch({ x: 0, y: -5, z: 0 }, { x: 0, y: 0.6, z: 0 });

  let bounced = false;
  for (let frame = 0; frame < 30 && !bounced; frame += 1) {
    assert.equal(round.step(1 / 60), undefined);
    bounced = round.projectile.velocity.y > 0;
  }

  assert.ok(bounced);
  assert.ok(round.projectile.world);
});

test('every decoration holds its ready position through a missed shot', () => {
  const round = createRoundPhysics();
  const readyPositions = round.ornaments.map(({ body }) => body.position.clone());
  round.launch({ x: -10, y: 3, z: 0 });

  for (let frame = 0; frame < 90; frame += 1) {
    assert.equal(round.step(1 / 60), undefined);
    round.ornaments.forEach(({ body, hanger }, index) => {
      assert.ok(body.position.distanceTo(readyPositions[index]) <= 1e-6,
        `Decoration ${index} moved on no-hit step ${frame + 1}`);
      assert.ok(hanger);
    });
  }
});

test('a direct hit on a hanging bauble wakes the scene, counts as a tree hit, and releases it', () => {
  const round = createRoundPhysics();
  const { position, branch } = decorations[0];
  const ornament = round.ornaments[0];
  const distance = Math.hypot(position.x, position.z);
  const outwardX = position.x / distance;
  const outwardZ = position.z / distance;
  let contactedBauble = false;
  round.projectile.addEventListener('collide', ({ body }) => {
    if (body === ornament.body) contactedBauble = true;
  });

  round.launch({ x: -outwardX * 14, y: 0, z: -outwardZ * 14 }, {
    x: position.x + outwardX * 1.2,
    y: position.y,
    z: treeZ + position.z + outwardZ * 1.2,
  });
  let impact;
  for (let frame = 0; frame < 10 && !impact; frame += 1) impact = round.step(1 / 60);
  assert.ok(contactedBauble);
  assert.equal(impact?.target, 'tree');
  assert.equal(impact.branchIndex, branch);
  assert.equal(ornament.hanger, null);
  assert.ok(ornament.body.velocity.length() > 1);
});

test('the preset drops a bauble that hits the snow and tips a present on landing, including after a rebuild', () => {
  function runShot(frameTime) {
    const round = createRoundPhysics();
    assert.ok(round.ornaments.every(({ hanger }) => hanger));
    assert.ok(round.branches.every(({ quaternion }) => quaternion.w === 1));
    assert.equal(round.attachment, undefined);
    round.launch(testVelocity);

    const hits = [];
    const secondary = [];
    let giftTilt = 0;
    for (let elapsed = 0; elapsed < 2; elapsed += frameTime) {
      const hit = round.step(frameTime);
      if (hit) hits.push(hit);
      secondary.push(...round.drainSecondaryImpacts());
      const { x, z } = round.gifts[0].quaternion;
      giftTilt = Math.max(giftTilt, 2 * Math.hypot(x, z));
    }

    assert.equal(hits.length, 1);
    assert.equal(hits[0].branchIndex, 1);
    assert.equal(round.ornaments[14].hanger, null);
    assert.ok(secondary.some(({ source, sourceIndex, target }) =>
      source === 'decoration' && sourceIndex === 14 && target === 'ground'));
    assert.ok(secondary.some(({ source, sourceIndex, target, targetIndex, speed }) =>
      source === 'decoration' && sourceIndex === 14 && target === 'present' && targetIndex === 0 && speed > 0));
    assert.ok(giftTilt > 0.1);
    assert.deepEqual(round.drainSecondaryImpacts(), []);
    return { hits, secondary };
  }

  assert.deepEqual(runShot(1 / 60), runShot(1 / 30));
});
