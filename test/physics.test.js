import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Body, Quaternion, Vec3 } from 'cannon-es';
import { createRoundPhysics, fixedStep } from '../src/physics.js';
import {
  decorations, frostyShape, groundY, launchOrigin, presents, projectileRadius, sideTrees, testVelocity,
  treeLayers, treeScale, treeStar, treeZ, trunk,
} from '../src/layout.js';

test('a Super Bauble hat contact wins over Frosty’s head contact and keeps its ammo flag', () => {
  const round = createRoundPhysics();
  const hatHeight = frostyShape.hat.y;
  round.addSnowman().move({ x: 0, y: groundY, z: 0 }, { x: 0, y: groundY + hatHeight, z: 0 });
  const shot = round.launch({ x: 0, y: 0, z: -70 }, { x: 0, y: 2.2, z: 2.8 }, true);
  const contacts = [];
  shot.body.addEventListener('collide', ({ body, contact }) => {
    if (contact.getImpactVelocityAlongNormal() >= 0.75) {
      contacts.push({ tick: round.tick, hat: body.position.y === groundY + hatHeight });
    }
  });

  round.step(5 * fixedStep);

  const [impact, duplicate] = round.drainSnowmanImpacts();
  assert.deepEqual(contacts, [{ tick: 3, hat: false }, { tick: 3, hat: true }]);
  assert.equal(impact.tick, 3);
  assert.equal(impact.hatHit, true);
  assert.ok(impact.point.y >= groundY + hatHeight - frostyShape.hat.halfHeight);
  assert.equal(impact.freeze, false);
  assert.equal(impact.superBauble, true);
  assert.equal(shot.frostyImpact, impact);
  assert.equal(duplicate, undefined);
  assert.deepEqual(round.drainSnowmanImpacts(), []);
});

test('a head hit knocks off the hat even when the projectile misses the brim', () => {
  const round = createRoundPhysics();
  const snowman = round.addSnowman();
  snowman.move({ x: 0, y: groundY, z: 0 }, { x: 0, y: frostyShape.hat.y, z: 0 });
  const shot = round.launch({ x: 0, y: 0, z: -70 }, { x: 0, y: 1.77, z: 2.8 });
  const colliders = [];
  shot.body.addEventListener('collide', ({ body }) => colliders.push(body));
  round.step(5 * fixedStep);

  assert.deepEqual(colliders.map(({ id }) => id), [snowman.body.id]);
  assert.equal(round.drainSnowmanImpacts()[0].hatHit, true);
});

test('a head contact takes precedence over an earlier torso contact in the same tick', () => {
  const round = createRoundPhysics();
  const snowman = round.addSnowman();
  snowman.move({ x: 0, y: groundY, z: 0 }, { x: 0, y: frostyShape.hat.y, z: 0 });
  const shot = round.launch({ x: 0, y: 0, z: -70 }, { x: 0, y: 1.61, z: 2.65 });
  const contacts = [];
  shot.body.addEventListener('collide', ({ body, contact }) => {
    if (contact.getImpactVelocityAlongNormal() < 0.75) return;
    const part = body === snowman.wornHat ? 'hat' :
      contact.si === snowman.head || contact.sj === snowman.head ? 'head' : 'torso';
    contacts.push({ part, tick: round.tick });
  });
  round.step(5 * fixedStep);

  assert.deepEqual(contacts, [{ part: 'torso', tick: 2 }, { part: 'head', tick: 2 }]);
  const [impact, duplicate] = round.drainSnowmanImpacts();
  assert.equal(impact.hatHit, true);
  assert.equal(impact.tick, 2);
  assert.equal(duplicate, undefined);
});

test('Frosty and his rescuer can each accept one hit in the same tick', () => {
  const round = createRoundPhysics();
  const frosty = round.addSnowman();
  const helper = round.addSnowman();
  frosty.move({ x: -2, y: 0, z: 0 }, { x: -2, y: frostyShape.hat.y, z: 0 });
  helper.move({ x: 2, y: 0, z: 0 }, { x: 2, y: frostyShape.hat.y, z: 0 });
  const ice = round.launch({ x: 0, y: 0, z: -70 }, { x: -2, y: 2.2, z: 2.8 }, false, true);
  const superBauble = round.launch({ x: 0, y: 0, z: -70 }, { x: 2, y: 2.2, z: 2.8 }, true);
  round.step(5 * fixedStep);

  const impacts = round.drainSnowmanImpacts();
  assert.equal(impacts.length, 2);
  assert.ok(impacts.every(({ tick, hatHit }) => tick === 3 && hatHit));
  assert.equal(ice.frostyImpact.targetIndex, frosty.index);
  assert.equal(ice.frostyImpact.freeze, true);
  assert.equal(ice.frostyImpact.superBauble, undefined);
  assert.equal(superBauble.frostyImpact.targetIndex, helper.index);
  assert.equal(superBauble.frostyImpact.freeze, false);
  assert.equal(superBauble.frostyImpact.superBauble, true);
  assert.deepEqual(round.drainSnowmanImpacts(), []);
});

test('the aim sight follows free flight and ends at a tree or snow contact', () => {
  const round = createRoundPhysics();
  const treePath = new Float32Array(40 * 6);
  const snowPath = new Float32Array(40 * 6);
  const world = round.branches[0].world;
  const readyBodyCount = world.bodies.length;
  const treeCount = round.traceAim(launchOrigin, testVelocity, treePath);
  const snowCount = round.traceAim(launchOrigin, { x: -5, y: 0, z: 0 }, snowPath);

  assert.ok(treeCount < 40 && snowCount < 40);
  assert.ok(treePath[treeCount * 6 - 2] > groundY);
  assert.ok(Math.abs(snowPath[snowCount * 6 - 2] - groundY) < 1e-6);
  assert.equal(world.bodies.length, readyBodyCount);

  const shot = round.launch(testVelocity);
  for (let segment = 0; segment < 5; segment += 1) {
    round.step(3 / 60);
    const end = treePath.slice(segment * 6 + 3, segment * 6 + 6);
    assert.ok(Math.hypot(...shot.body.position.toArray().map((value, axis) => value - end[axis])) < 1e-6);
  }

  for (let frame = 0; frame < 60 && !shot.impact; frame += 1) round.step(1 / 60);
  const estimatedContact = treePath.slice(treeCount * 6 - 3, treeCount * 6);
  assert.ok(shot.impact);
  const { x, y, z } = shot.impact.point;
  assert.ok(Math.hypot(x - estimatedContact[0], y - estimatedContact[1], z - estimatedContact[2]) < projectileRadius);
});

test('the aim sight stops on a sleeping toy as soon as it lands', () => {
  const round = createRoundPhysics();
  const path = new Float32Array(40 * 6);
  const position = { x: -4, y: groundY + 0.3, z: treeZ };
  const origin = { x: position.x - 0.3, y: groundY + 2, z: position.z };
  const velocity = { x: 0, y: -5, z: 0 };
  const snowCount = round.traceAim(origin, velocity, path);
  assert.ok(Math.abs(path[snowCount * 6 - 2] - groundY) < 1e-6);

  const toy = round.addLandedToy(0, position, new Quaternion().setFromEuler(0, Math.PI / 2, 0),
    { x: 0.2, y: 0.3, z: 0.4 });
  const toyCount = round.traceAim(origin, velocity, path);
  assert.ok(Math.abs(path[toyCount * 6 - 2] - (groundY + 0.6)) < 1e-6);
  assert.equal(toy.sleepState, Body.SLEEPING);
});

test('toy travel before a tree hit leaves its one-time reaction credit available', () => {
  const round = createRoundPhysics();
  const toy = round.addLandedToy(0, new Vec3(7, 0.45, -5), new Quaternion(), { x: 0.2, y: 0.2, z: 0.2 });
  const firstShot = round.launch({ x: 14, y: 0, z: 0 }, { x: 6.1, y: 0.45, z: -5 });
  for (let frame = 0; frame < 60; frame += 1) round.step(1 / 60);
  assert.ok(toy.position.x > 7.65);
  assert.equal(round.hasTreeHit, false);
  assert.deepEqual(round.drainMovedProps(), []);
  round.removeShot(firstShot);

  // A shallow trunk graze gives the shot a tree reaction while it remains in flight.
  const ricochet = round.launch({ x: 30, y: 0, z: 0 },
    { x: -2, y: 1.2, z: treeZ + 0.78 * (trunk.radius + projectileRadius) });
  for (let frame = 0; frame < 12 && !round.hasTreeHit; frame += 1) round.step(1 / 60);
  assert.equal(ricochet.ricocheted, true);
  const { reactionId } = round.firstTreeImpact;
  assert.ok(reactionId > 0);

  const { x, y, z } = toy.position;
  ricochet.body.position.set(x - 0.9, y, z);
  ricochet.body.velocity.set(14, 0, 0);
  ricochet.body.aabbNeedsUpdate = true;
  for (let frame = 0; frame < 60; frame += 1) round.step(1 / 60);
  const travel = round.drainMovedProps();
  assert.ok(toy.position.x - x >= 0.65);
  assert.deepEqual(travel.map((event) => event.reactionId), [reactionId]);
  assert.ok(round.drainSecondaryImpacts().some((impact) =>
    impact.source === 'toy' && impact.target === 'ground' && impact.reactionId === reactionId));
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
    const shot = round.launch(velocity, position);
    for (let frame = 0; frame < 30 && !shot.impact; frame += 1) round.step(0.08);
    const { impact } = shot;
    assert.ok(impact);
    assert.equal(impact.branchIndex, branchIndex);
    assert.equal(impact.source, 'projectile');
    assert.equal(impact.target, 'tree');
    assert.ok(impact.speed > 0);
    assert.equal(shot.body.type, Body.KINEMATIC);

    const support = round.branches[branchIndex];
    if (!support) assert.ok(Math.abs(shot.body.position.distanceTo(impact.point) - projectileRadius) < 1e-9);
    const attachmentPosition = shot.attachment.position.clone();
    round.step(0.08);
    if (support) assert.ok(shot.body.position.distanceTo(support.pointToWorldFrame(attachmentPosition)) < 1e-9);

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

test('a later shot knocks loose a stuck ornament and sticks to its tier or trunk', () => {
  const starTip = treeStar.position.y + treeStar.outerRadius * treeScale;
  for (const [y, branchIndex] of [[0.55, null], [starTip + projectileRadius / 2, 2]]) {
    const round = createRoundPhysics();
    const velocity = { x: 0, y: 0, z: branchIndex === null ? -24 : -16 };
    const first = round.launch(velocity, { x: 0, y, z: treeZ + (branchIndex === null ? 4 : 2) });
    for (let frame = 0; frame < 30 && !first.impact; frame += 1) round.step(1 / 60);
    assert.equal(first.impact?.branchIndex, branchIndex);
    assert.ok(first.attachment);
    const attachmentPosition = first.attachment.position.clone();

    for (let frame = 0; frame < 180; frame += 1) round.step(1 / 60);
    const { x, y: attachedY, z } = first.body.position;
    const second = round.launch(velocity, { x, y: attachedY, z: z + 1 });
    for (let frame = 0; frame < 15 && !second.impact; frame += 1) round.step(1 / 60);
    assert.equal(second.impact?.branchIndex, branchIndex);
    assert.deepEqual(second.attachment?.position, attachmentPosition);
    assert.equal(first.attachment, null);
    assert.equal(first.body.type, Body.DYNAMIC);
    assert.ok(first.body.velocity.z < -1);

    for (let frame = 0; frame < 180; frame += 1) round.step(1 / 60);
    assert.ok(second.attachment);
    assert.ok(round.drainSecondaryImpacts().some(({ source, sourceIndex, target }) =>
      source === 'decoration' && sourceIndex === decorations.length && target === 'ground'));
  }
});

test('a later shot knocks a stuck ornament off a side tree and takes its place', () => {
  const round = createRoundPhysics();
  const { x, z } = sideTrees[0];
  const velocity = { x: 0, y: 0, z: -24 };
  const first = round.launch(velocity, { x, y: 1.6, z: z + 3 });
  for (let frame = 0; frame < 30 && !first.impact; frame += 1) round.step(1 / 60);
  assert.equal(first.impact?.target, 'side-tree');
  assert.equal(first.impact?.targetIndex, 0);
  assert.equal(first.body.type, Body.KINEMATIC);
  const attachmentPosition = first.attachment.position.clone();
  const stuckPosition = first.body.position.clone();

  const second = round.launch(velocity, { x, y: stuckPosition.y, z: stuckPosition.z + 1 });
  for (let frame = 0; frame < 30 && !second.impact; frame += 1) round.step(1 / 60);
  assert.equal(second.impact?.target, 'side-tree');
  assert.equal(second.impact?.targetIndex, 0);
  assert.equal(second.impact?.branchIndex, null);
  assert.deepEqual(second.attachment?.position, attachmentPosition);
  assert.equal(first.attachment, null);
  assert.equal(first.body.type, Body.DYNAMIC);
  assert.ok(first.body.velocity.z < -1);
  assert.ok(first.body.velocity.length() <= 6.01);
  assert.equal(round.hasTreeHit, false);
  const detachments = round.drainDetachments();
  assert.equal(detachments.length, 1);
  assert.equal(detachments[0].reactionId, undefined);
  assert.ok(stuckPosition.distanceTo(detachments[0].point) <= projectileRadius + 1e-6);

  for (let frame = 0; frame < 180; frame += 1) round.step(1 / 60);
  assert.ok(Math.abs(first.body.position.y - groundY - projectileRadius) < 0.01);
  assert.deepEqual(second.body.position, stuckPosition);

  const ricochet = round.launch({ x: 30, y: 0, z: 0 },
    { x: -2, y: 1.2, z: treeZ + 0.78 * (trunk.radius + projectileRadius) });
  for (let frame = 0; frame < 12 && !round.hasTreeHit; frame += 1) round.step(1 / 60);
  assert.equal(ricochet.ricocheted, true);
  const { reactionId } = round.firstTreeImpact;
  assert.ok(reactionId > 0);

  // Send the ricochet into the replacement to isolate its reaction provenance.
  ricochet.body.position.set(x, stuckPosition.y, stuckPosition.z + 1);
  ricochet.body.velocity.copy(velocity);
  ricochet.body.aabbNeedsUpdate = true;
  for (let frame = 0; frame < 30 && !ricochet.impact; frame += 1) round.step(1 / 60);
  assert.equal(ricochet.impact?.target, 'side-tree');
  assert.equal(ricochet.impact?.ricochet, true);
  assert.equal(second.attachment, null);
  assert.deepEqual(round.drainDetachments().map((event) => event.reactionId), [reactionId]);
  for (let frame = 0; frame < 90; frame += 1) round.step(1 / 60);
  assert.ok(round.drainMovedProps().some((event) => event.reactionId === reactionId));
});

test('a shot grazing the star’s upper tip attaches to the top tier', () => {
  const round = createRoundPhysics();
  const { position, outerRadius } = treeStar;
  const tipY = position.y + outerRadius * treeScale;
  const shot = round.launch({ x: 0, y: 0, z: -16 }, {
    x: position.x,
    y: tipY + projectileRadius / 2,
    z: treeZ + position.z + 2,
  });

  for (let frame = 0; frame < 20 && !shot.impact; frame += 1) round.step(1 / 60);
  const { impact } = shot;
  assert.ok(impact);
  assert.equal(impact.branchIndex, treeLayers.length - 1);
  assert.ok(impact.point.y >= tipY - 0.05);
  assert.equal(shot.body.type, Body.KINEMATIC);
});

test('90-unit/s shots hit the thin star at different offsets within a physics tick', () => {
  const { position, outerRadius } = treeStar;
  const tipY = position.y + outerRadius * treeScale;

  for (const distance of [2, 2.3, 2.7, 3.1, 3.4]) {
    const round = createRoundPhysics();
    const shot = round.launch({ x: 0, y: 0, z: -90 }, {
      x: position.x,
      y: tipY + projectileRadius / 2,
      z: treeZ + position.z + distance,
    });

    for (let frame = 0; frame < 8 && !shot.impact; frame += 1) round.step(1 / 60);
    assert.equal(shot.impact?.branchIndex, treeLayers.length - 1, `star contact from ${distance} units away`);
    assert.ok(shot.body.position.y >= tipY);
    assert.equal(shot.body.type, Body.KINEMATIC);
  }
});

test('a direct shot bursts a present once and the approach angle changes the ejection direction', () => {
  function hit(horizontalSpeed) {
    const round = createRoundPhysics();
    const present = round.gifts[0];
    const { x, y, z } = present.position;
    const approachDistance = 0.65;
    const launch = () => round.launch(
      { x: horizontalSpeed, y: 0, z: -90 },
      { x: x - horizontalSpeed * approachDistance / 90, y, z: z + approachDistance },
    );

    const shot = launch();
    for (let frame = 0; frame < 4; frame += 1) round.step(1 / 60);
    const [burst, ...duplicates] = round.drainGiftBursts();
    assert.equal(duplicates.length, 0);
    assert.equal(burst.impact.targetIndex, 0);
    assert.equal(burst.impact.source, 'projectile');
    assert.ok(burst.impact.speed > 60);
    assert.equal(present.world, null);
    assert.equal(shot.impact, null);
    assert.equal(round.hasTreeHit, false);

    launch();
    for (let frame = 0; frame < 4; frame += 1) round.step(1 / 60);
    assert.ok(round.drainGiftBursts().every(({ impact }) => impact.targetIndex !== 0));
    return Math.atan2(burst.direction.z, burst.direction.x);
  }

  assert.ok(Math.abs(hit(0) - hit(45)) > 0.3);
});

test('ground contact keeps the projectile in play and does not emit a tree impact', () => {
  const round = createRoundPhysics();
  const shot = round.launch({ x: 0, y: -5, z: 0 }, { x: 0, y: 0.6, z: 0 });

  let bounced = false;
  for (let frame = 0; frame < 30 && !bounced; frame += 1) {
    round.step(1 / 60);
    assert.equal(shot.impact, null);
    bounced = shot.body.velocity.y > 0;
  }

  assert.ok(bounced);
  assert.ok(shot.grounded);
  assert.ok(shot.body.world);
});

test('a gentle present contact counts even when the gift stays intact', () => {
  const round = createRoundPhysics();
  const { x, z, height } = presents[1];
  const shot = round.launch({ x: 0, y: -0.1, z: 0 }, {
    x, y: groundY + height + projectileRadius - 0.001, z,
  });
  round.step(1 / 60);

  assert.equal(shot.hitPresent, true);
  assert.equal(shot.impact, null);
  assert.equal(round.drainGiftBursts().length, 0);
});

test('every decoration holds its ready position through a missed shot', () => {
  const round = createRoundPhysics();
  const readyPositions = round.ornaments.map(({ body }) => body.position.clone());
  const shot = round.launch({ x: -10, y: 3, z: 0 });

  for (let frame = 0; frame < 90; frame += 1) {
    round.step(1 / 60);
    assert.equal(shot.impact, null);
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
  const shot = round.launch({ x: -outwardX * 14, y: 0, z: -outwardZ * 14 }, {
    x: position.x + outwardX * 1.2,
    y: position.y,
    z: treeZ + position.z + outwardZ * 1.2,
  });
  let contactedBauble = false;
  shot.body.addEventListener('collide', ({ body }) => {
    if (body === ornament.body) contactedBauble = true;
  });
  for (let frame = 0; frame < 10 && !shot.impact; frame += 1) round.step(1 / 60);
  const { impact } = shot;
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
    const shot = round.launch(testVelocity);
    assert.equal(shot.attachment, null);

    const secondary = [];
    let giftTilt = 0;
    for (let elapsed = 0; elapsed < 2; elapsed += frameTime) {
      round.step(frameTime);
      secondary.push(...round.drainSecondaryImpacts());
      const { x, z } = round.gifts[0].quaternion;
      giftTilt = Math.max(giftTilt, 2 * Math.hypot(x, z));
    }

    assert.equal(shot.impact?.branchIndex, 1);
    assert.equal(round.ornaments[14].hanger, null);
    assert.ok(secondary.some(({ source, sourceIndex, target }) =>
      source === 'decoration' && sourceIndex === 14 && target === 'ground'));
    assert.ok(secondary.some(({ source, sourceIndex, target, targetIndex, speed }) =>
      source === 'decoration' && sourceIndex === 14 && target === 'present' && targetIndex === 0 && speed > 0));
    assert.ok(giftTilt > 0.1);
    assert.deepEqual(round.drainGiftBursts(), []);
    assert.deepEqual(round.drainSecondaryImpacts(), []);
    return { hit: shot.impact, secondary };
  }

  assert.deepEqual(runShot(1 / 60), runShot(1 / 30));
});
