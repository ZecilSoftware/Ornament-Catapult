import assert from 'node:assert/strict';
import { test } from 'node:test';
import { santaPath } from '../src/layout.js';
import { createRoundPhysics } from '../src/physics.js';
import { createSantaVisit } from '../src/santa-visit.js';

test('Santa waits for a real disturbance and a second distinct gift guarantees the visit', () => {
  const round = createRoundPhysics();
  let rolls = 0;
  const visit = createSantaVisit(round, () => { rolls += 1; return 0.99; });

  visit.recordDisturbance([]);
  visit.update(1 / 60);
  assert.equal(rolls, 0);
  assert.equal(visit.active, false);

  round.gifts[0].position.x += 0.6;
  visit.recordDisturbance([]);
  visit.recordDisturbance([]);
  assert.equal(rolls, 1);
  assert.equal(visit.active, false);

  round.gifts[1].position.z += 0.6;
  visit.recordDisturbance([]);
  assert.equal(rolls, 1);
  assert.equal(visit.active, true);
  assert.equal(round.santa.world, null);
});

test('Santa joins and leaves the aim ray and the delivered props join round physics', () => {
  const round = createRoundPhysics();
  const visit = createSantaVisit(round, () => 0);
  const tick = () => { visit.update(1 / 60); round.step(1 / 60); };
  const { x, z } = santaPath.work;
  const origin = { x, y: 1.55, z: z + 3 };
  const speed = { x: 0, y: 0, z: -40 };
  const path = new Float32Array(40 * 6);
  const endZ = () => path[round.traceAim(origin, speed, path) * 6 - 1];
  const withoutSanta = endZ();

  const shifted = round.gifts[0];
  shifted.position.x += 0.6;
  const disturbedX = shifted.position.x;
  visit.recordDisturbance([]);
  while (visit.age < 3.6) tick();
  assert.equal(visit.phase, 'tidying');
  assert.equal(shifted.world, null);
  assert.ok(shifted.position.y > 0.5);

  while (visit.age < 7) tick();
  assert.ok(shifted.world);
  assert.ok(shifted.position.x < disturbedX - 0.4);
  assert.equal(visit.phase, 'watching');
  assert.ok(endZ() > withoutSanta + 1);
  assert.ok(round.extraGifts.every((body) => body.world));
  assert.ok(round.santaOrnaments.every(({ body, hanger }) => body.world.constraints.includes(hanger)));

  const shot = round.launch(speed, origin);
  for (let index = 0; index < 20; index += 1) tick();
  const [impact, ...repeat] = round.drainSantaImpacts();
  assert.equal(impact.target, 'santa');
  assert.equal(repeat.length, 0);
  assert.equal(shot.impact, null);
  assert.ok(shot.body.velocity.z > -40);
  round.removeShot(shot);

  while (visit.active) tick();
  assert.equal(round.santa.world, null);
  assert.ok(endZ() < z);
  visit.recordDisturbance([{ impact: { targetIndex: 1 } }]);
  assert.equal(visit.active, false);

  const { position } = round.extraGifts[0];
  round.launch({ x: 0, y: 0, z: -45 }, { x: position.x, y: position.y, z: position.z + 0.62 });
  for (let index = 0; index < 8; index += 1) tick();
  assert.ok(round.drainGiftBursts().some(({ impact }) => impact.targetIndex === round.gifts.length));
});
