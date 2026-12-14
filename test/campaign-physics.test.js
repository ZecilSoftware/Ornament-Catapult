import assert from 'node:assert/strict';
import { test } from 'node:test';
import { campaignLevels } from '../src/campaign-levels.js';
import { createCampaignObjectives } from '../src/campaign-objectives.js';
import { launchForward, launchOrigin, maxPull } from '../src/layout.js';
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

test('the documented keyboard routes bank into two different trees in the same round', () => {
  const tracker = createCampaignObjectives(campaignLevels[28]);
  const round = createRoundPhysics({ observe: tracker.observe });
  const shots = [[0.45, -7, -2], [0.6, -6, 1]].map((route) => {
    const shot = fire(round, ...route);
    for (let tick = 0; tick < 210; tick++) round.step(fixedStep);
    assert.equal(shot.impact?.ricochet, true);
    return shot.impact.targetIndex;
  });
  assert.deepEqual(shots, [0, 3]);
  assert.equal(tracker.sample(0, {}).bank, 2);
});

test('the Loose Cargo route moves an intact gift through a loose ornament contact', () => {
  const tracker = createCampaignObjectives(campaignLevels[11]);
  const round = createRoundPhysics({ observe: tracker.observe, trackGiftSlides: true });
  fire(round, 1, 20 / 13, 20 / 13, true);
  for (let tick = 0; tick < 180; tick++) round.step(fixedStep);
  assert.equal(tracker.sample(0, {}).giftSlide, 1);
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

test('the two Aisle Cleanup toys can share the patch using ordinary launch power', () => {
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
