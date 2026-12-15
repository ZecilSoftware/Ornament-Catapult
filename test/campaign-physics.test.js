import assert from 'node:assert/strict';
import { test } from 'node:test';
import { campaignChecklist } from '../src/campaign-checklist.js';
import { campaignLevels } from '../src/campaign-levels.js';
import { createCampaignObjectives } from '../src/campaign-objectives.js';
import { createAttempt } from '../src/campaign-progress.js';
import { launchForward, launchOrigin, maxPull, parkingMarkerRadius, sideTrees } from '../src/layout.js';
import { createRoundPhysics, fixedStep } from '../src/physics.js';
import { createScene } from '../src/scene.js';

// Use the same charge, angle and release position as the campaign keyboard aim.
function fire(round, draw, yaw, pitch, superBauble = false) {
  const radians = Math.PI / 180;
  const { x, z } = launchForward;
  const angle = yaw * radians;
  const elevation = pitch * radians;
  const speed = draw * 90;
  return round.launch({
    x: speed * Math.cos(elevation) * (x * Math.cos(angle) - z * Math.sin(angle)),
    y: speed * Math.sin(elevation),
    z: speed * Math.cos(elevation) * (z * Math.cos(angle) + x * Math.sin(angle)),
  }, {
    x: launchOrigin.x - draw * maxPull * x,
    y: launchOrigin.y,
    z: launchOrigin.z - draw * maxPull * z,
  }, superBauble);
}

test('the documented keyboard routes complete both Level 29 banks in either order', () => {
  const left = [0.45, -7, -2];
  const right = [0.45, 7, -2];
  for (const routes of [[left, right], [right, left]]) {
    const tracker = createCampaignObjectives(campaignLevels[28]);
    const round = createRoundPhysics({ observe: tracker.observe });
    for (const [draw, yaw, pitch] of routes) {
      const shot = fire(round, draw, yaw, pitch);
      for (let tick = 0; tick < 210; tick++) round.step(fixedStep);
      assert.equal(shot.impact?.ricochet, true);
      assert.equal(Math.sign(sideTrees[shot.impact.targetIndex].x), Math.sign(yaw));
    }
    const { leftBank, rightBank } = tracker.sample(0, {});
    assert.equal(leftBank, 1);
    assert.equal(rightBank, 1);
  }
});

test('the Loose Cargo route moves an intact gift through a loose ornament contact', () => {
  const tracker = createCampaignObjectives(campaignLevels[11]);
  const round = createRoundPhysics({ observe: tracker.observe, trackGiftSlides: true });
  fire(round, 1, 20 / 13, 20 / 13, true);
  for (let tick = 0; tick < 180; tick++) round.step(fixedStep);
  assert.equal(tracker.sample(0, {}).giftSlide, 1);
});

test('Bank Holiday credits loose ornaments hitting the main fir or a grove fir', () => {
  const level = campaignLevels[20];
  for (const [draw, yaw, pitch, openingImpact] of [
    [1, 0, 0, 'tree'],
    [0.45, -7, -2, 'side-tree'],
  ]) {
    const tracker = createCampaignObjectives(level);
    const round = createRoundPhysics({ observe: tracker.observe, trackOrnamentTreeHits: true });
    const first = fire(round, draw, yaw, pitch);
    while (!first.impact && round.tick < 90) round.step(fixedStep);
    assert.equal(first.impact?.target, openingImpact);
    assert.equal(tracker.sample(0, {}).ornamentTreeHit, undefined, 'The launched shot itself gives no credit');

    while (round.tick < 180) round.step(fixedStep);
    if (openingImpact === 'side-tree') {
      assert.equal(first.impact.ricochet, true, 'The old ricochet still reaches the grove fir');
      assert.equal(tracker.sample(0, {}).ornamentTreeHit, undefined, 'A ricochet alone gives no credit');
      fire(round, draw, yaw, pitch);
      for (let tick = 0; tick < 120; tick++) round.step(fixedStep);
      assert.equal(first.attachment, null, 'The second shot freed the stuck ornament');
    }
    assert.equal(tracker.sample(0, {}).ornamentTreeHit, 1, openingImpact);
  }
});

test('a shot launched for the plum gift cannot open the red gift after the step advances', () => {
  const level = campaignLevels[2];
  const tracker = createCampaignObjectives(level);
  const round = createRoundPhysics({ observe: tracker.observe, canOpenGift: tracker.canOpenGift });
  const [plum, red] = level.aimRoute;
  tracker.syncAimRoute(level.objectives.map(({ target }) => ({ count: 0, target })));
  tracker.trackLaunch(fire(round, 0.3, -8, -3));
  for (let tick = 0; tick < 12; tick++) round.step(fixedStep);
  assert.equal(tracker.aimTarget, plum);

  const earlierShot = fire(round, 0.3, 8, -3);
  tracker.trackLaunch(earlierShot);
  let hitRed = false;
  earlierShot.body.addEventListener('collide', ({ body }) => {
    if (body === round.gifts[red.index]) {
      assert.equal(tracker.aimTarget, red);
      hitRed = true;
    }
  });
  for (let tick = 0; tick < 100; tick++) round.step(fixedStep);
  assert.equal(hitRed, true);
  const burstSlots = round.drainGiftBursts().map(({ impact }) => impact.targetIndex);
  assert.ok(burstSlots.includes(plum.index));
  assert.ok(!burstSlots.includes(red.index));
  assert.ok(burstSlots.some((index) => index !== plum.index), 'Unmarked gifts can still burst');
  assert.equal(tracker.failure, undefined);
  assert.ok(round.gifts[red.index].world, 'The active gift remains available for a fresh direct shot');
});

test('Snow Parking accepts edge and corner contact and unlocks the grove shot after the dwell', () => {
  const level = campaignLevels[12];
  const { parking } = level.setup;
  const [x, z, halfWidth, halfDepth] = parking.patch;
  const tracker = createCampaignObjectives(level);
  const round = createRoundPhysics({ observe: tracker.observe });
  const attempt = createAttempt(level);
  const toy = round.addLandedToy(parking.gifts[0], { x, y: 0.25, z },
    { x: 0, y: 0, z: 0, w: 1 }, { x: 0.25, y: 0.25, z: 0.25 }, true);

  function place(dx, dz, y = 0.25) {
    toy.position.set(x + halfWidth + dx, y, z + halfDepth + dz);
    toy.aabbNeedsUpdate = true;
  }
  function tick() {
    const totals = tracker.sample(0, { toyParked: round.toyParked });
    const { goals } = attempt.advance({}, 0, totals);
    tracker.syncAimRoute(goals);
    return campaignChecklist(level, { goals, milestones: tracker.checklistMilestones(0), aimTarget: tracker.aimTarget });
  }

  place(parkingMarkerRadius, -halfDepth);
  assert.equal(round.toyParked(toy, parking), true, 'edge tangency');
  assert.equal(tick()[2].current, false, 'the toy still needs a direct knock');
  tracker.observe('toyKnock', toy);
  for (let i = 0; i < 29; i++) assert.equal(tick()[2].complete, false);

  place(0.45, 0.45);
  assert.equal(round.toyParked(toy, parking), false, 'the circle misses the corner diagonally');
  assert.equal(tick()[2].complete, false);
  place(0.35, 0.35, 0.5);
  assert.equal(round.toyParked(toy, parking), false, 'airborne');
  place(0.35, 0.35);
  toy.velocity.x = 0.3;
  assert.equal(round.toyParked(toy, parking), false, 'moving');
  toy.velocity.x = 0;

  for (let i = 0; i < 29; i++) assert.equal(tick()[2].complete, false);
  const steps = tick();
  assert.equal(steps[2].complete, true);
  assert.equal(steps[3].current, true);
});

test('Aisle Cleanup requires the full toy footprint inside its rug', () => {
  const { parking } = campaignLevels[25].setup;
  const [x, z, halfWidth] = parking.patch;
  const round = createRoundPhysics();
  const toy = round.addLandedToy(parking.gifts[0], { x, y: 0.25, z },
    { x: 0, y: 0, z: 0, w: 1 }, { x: 0.25, y: 0.25, z: 0.25 }, true);

  assert.equal(parking.rug, true);
  assert.equal(round.toyParked(toy, parking), true);
  toy.position.x = x + halfWidth - 0.1;
  toy.aabbNeedsUpdate = true;
  assert.equal(round.toyParked(toy, parking), false);
});

test('the two Aisle Cleanup toys can share the rug using ordinary launch power', () => {
  const level = campaignLevels[25];
  const { parking, toys } = level.setup;
  const tracker = createCampaignObjectives(level);
  const round = createRoundPhysics({ observe: tracker.observe });
  const { giftEffects, dispose } = createScene();
  try {
    let sample;
    const routes = [[0.3, -4, -5], [0.2, -4, -3], [0.3, 0, -5], [0.2, 1, -4]];
    for (const route of routes) {
      const shot = fire(round, ...route);
      for (let tick = 0; tick < 240; tick++) {
        giftEffects.update(fixedStep, (index, toy) => round.addLandedToy(
          index, toy.position, toy.quaternion, toy.userData.halfExtents, parking.gifts.includes(index),
        ));
        round.step(fixedStep);
        for (const burst of round.drainGiftBursts()) {
          giftEffects.burst(burst, () => 0.5, toys[burst.impact.targetIndex]);
        }
        sample = tracker.sample(0, { toyParked: round.toyParked });
      }
      if (!shot.impact) round.removeShot(shot);
    }
    assert.equal(sample.parking, 2);
  } finally {
    dispose();
  }
});
