import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decorations, presents, santaDecorations, santaPath, testVelocity, treeZ } from '../src/layout.js';
import { createRoundPhysics } from '../src/physics.js';
import { createSantaVisit } from '../src/santa-visit.js';

test('each freshly disturbed gift has an independent 20% chance to bring Santa', () => {
  const round = createRoundPhysics();
  const rolls = [0.2, 0.99, 0.19];
  const visit = createSantaVisit(round, () => rolls.shift());

  visit.recordDisturbance([]);
  assert.equal(rolls.length, 3);
  assert.equal(visit.active, false);

  round.gifts[0].position.x += 0.6;
  visit.recordDisturbance([]);
  visit.recordDisturbance([]);
  assert.equal(rolls.length, 2);
  assert.equal(visit.active, false);

  round.gifts[1].position.z += 0.6;
  visit.recordDisturbance([]);
  assert.equal(rolls.length, 1);
  assert.equal(visit.active, false);

  round.gifts[2].position.z += 0.6;
  visit.recordDisturbance([]);
  assert.equal(rolls.length, 0);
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


  const { position } = round.extraGifts[0];
  round.launch({ x: 0, y: 0, z: -45 }, { x: position.x, y: position.y, z: position.z + 0.62 });
  for (let index = 0; index < 8; index += 1) tick();
  assert.ok(round.drainGiftBursts().some(({ impact }) => impact.targetIndex === round.gifts.length));
});

test('a fresh disturbance after cooldown brings Santa back to refill opened slots', () => {
  const round = createRoundPhysics();
  let rolls = 0;
  const visit = createSantaVisit(round, () => { rolls += 1; return 0; });
  const world = round.gifts[0].world;
  const first = round.gifts[0];
  first.position.x += 0.6;
  visit.recordDisturbance([]);
  visit.update(12);
  assert.equal(visit.active, false);
  assert.equal(rolls, 1);

  const [opened, intact] = round.extraGifts;
  const { position } = opened;
  round.launch({ x: 0, y: 0, z: -45 }, { x: position.x, y: position.y, z: position.z + 0.62 });
  round.step(0.08);
  visit.recordDisturbance(round.drainGiftBursts());
  assert.equal(opened.world, null);
  assert.equal(visit.active, false);
  assert.equal(rolls, 1);

  // An already detached bauble can be re-hung, while hanging baubles stay in place.
  const [fallen, hanging] = round.santaOrnaments;
  const existingHanger = hanging.hanger;
  world.removeConstraint(fallen.hanger);
  fallen.hanger = null;

  visit.update(9.99);
  round.gifts[1].position.z += 0.6;
  visit.recordDisturbance([]);
  assert.equal(rolls, 1);
  visit.update(0.02);
  visit.recordDisturbance([]);
  assert.equal(rolls, 1);

  round.gifts[2].position.z += 0.6;
  visit.recordDisturbance([]);
  assert.equal(visit.active, true);
  assert.equal(rolls, 2);
  visit.update(4.5);
  assert.deepEqual([...visit.deliveries], [0]);
  assert.equal(intact.world, world);
  visit.update(0.7);
  assert.equal(opened.world, world);
  assert.deepEqual([...visit.baublesInFlight], [0]);
  visit.update(1.1);
  assert.ok(world.constraints.includes(fallen.hanger));
  assert.equal(hanging.hanger, existingHanger);
  assert.equal(world.bodies.filter((body) => body === intact).length, 1);
});

test('a gentle Santa contact after a snow bounce registers without awarding points', () => {
  const round = createRoundPhysics();
  const shot = round.launch({ x: 0, y: -1, z: 0 }, { x: -4, y: 0.5, z: 3 });
  for (let step = 0; step < 15 && !shot.grounded; step += 1) round.step(1 / 60);
  assert.equal(shot.grounded, true);

  round.moveSanta(-4, 3, 0);
  shot.body.position.set(-4, 0.45, 3.58);
  shot.body.velocity.set(0, 0, -0.1);
  shot.body.aabbNeedsUpdate = true;
  round.step(1 / 60);

  assert.equal(shot.hitSanta, true);
  assert.equal(shot.santaImpact, null);
  assert.deepEqual(round.drainSantaImpacts(), []);
});

test('Santa scores once across simultaneous shots and pauses the interrupted task until he stands', () => {
  const round = createRoundPhysics();
  const visit = createSantaVisit(round, () => 0);
  round.gifts[0].position.x += 0.6;
  visit.recordDisturbance([]);
  visit.update(3.6);
  assert.equal(visit.phase, 'tidying');
  const { x, z } = santaPath.work;
  const origin = { x, y: 1.58, z: z + 0.95 };
  const speed = { x: 0, y: 0, z: -45 };
  const fire = () => round.launch(speed, origin);
  const path = new Float32Array(40 * 6);
  const endZ = () => path[round.traceAim(origin, speed, path) * 6 - 1];
  const upright = endZ();

  const firstShots = [fire(), fire()];
  round.step(0.08);
  const hits = round.drainSantaImpacts();
  assert.equal(hits.length, 1);
  assert.equal(firstShots.filter((shot) => shot.santaImpact).length, 1);
  firstShots.forEach(round.removeShot);
  visit.hit();
  const age = visit.age;
  const gift = round.gifts[0];
  const position = gift.position.clone();
  assert.ok(endZ() < upright - 1);

  const duringRecovery = fire();
  round.step(0.08);
  visit.update(1.1);
  assert.equal(visit.age, age);
  assert.equal(gift.position.distanceTo(position), 0);
  assert.deepEqual(round.drainSantaImpacts(), []);
  round.removeShot(duringRecovery);

  visit.update(0.7);
  assert.equal(visit.recovery, null);
  assert.ok(visit.age > age);
  assert.equal(visit.phase, 'tidying');
  assert.ok(gift.position.distanceTo(position) > 0);
  assert.ok(Math.abs(endZ() - upright) < 0.1);
  fire();
  round.step(0.08);
  assert.equal(round.drainSantaImpacts().length, 1);
});

test('Santa placement and hanging reactions stay unscored after an earlier player hit', () => {
  const round = createRoundPhysics();
  function step(frames) {
    for (let frame = 0; frame < frames; frame += 1) round.step(1 / 60);
  }

  // Enable round scoring and let the player's earlier chain finish.
  round.launch(testVelocity);
  step(720);
  assert.ok(round.firstTreeImpact);
  assert.ok(round.drainDetachments().length > 0);
  assert.ok(round.drainSecondaryImpacts().some(({ playerCaused }) => playerCaused));

  // Arrange a neighboring box in a clear area and drop a delivery onto it off-center.
  const [neighbor] = round.gifts;
  neighbor.position.set(7, presents[0].height / 2, -7);
  neighbor.quaternion.set(0, 0, 0, 1);
  neighbor.velocity.setZero();
  neighbor.angularVelocity.setZero();
  neighbor.aabbNeedsUpdate = true;
  step(30);
  round.drainSecondaryImpacts();
  round.extraGifts[0].position.set(7.36, 1.6, -6.99);
  round.deliverSantaGift(0);
  step(90);
  const giftContacts = round.drainSecondaryImpacts();
  assert.ok(giftContacts.some(({ source, target }) => source === 'present' && target === 'present'));
  assert.ok(giftContacts.some(({ source, target }) => source === 'present' && target === 'ground'));
  assert.deepEqual(giftContacts.filter(({ playerCaused }) => playerCaused), []);

  round.hangSantaOrnaments([0]);
  const [poorlyHung] = round.santaOrnaments;
  poorlyHung.body.position.y += 1;
  step(120);
  const hangingContacts = round.drainSecondaryImpacts();
  assert.equal(poorlyHung.hanger, null);
  assert.ok(hangingContacts.some(({ source, sourceIndex }) =>
    source === 'decoration' && sourceIndex < decorations.length));
  assert.ok(hangingContacts.every(({ playerCaused }) => playerCaused === false));
  assert.deepEqual(round.drainDetachments(), []);

  // A new shot can claim its own reactions from the same batch of Santa ornaments.
  round.hangSantaOrnaments([1]);
  const { position } = santaDecorations[1];
  const radius = Math.hypot(position.x, position.z);
  const dx = position.x / radius;
  const dz = position.z / radius;
  const { x, y, z } = round.santaOrnaments[1].body.position;
  const shot = round.launch({ x: -dx * 18, y: 0, z: -dz * 18 }, { x: x + dx * 0.8, y, z: z + dz * 0.8 });
  step(90);
  assert.equal(shot.impact?.target, 'tree');
  assert.equal(round.santaOrnaments[1].hanger, null);
  assert.ok(round.drainDetachments().length > 0);
  assert.ok(round.drainSecondaryImpacts().some(({ playerCaused }) => playerCaused));
});

test('Santa cues follow completed actions across a recovery and a repeat visit', () => {
  const round = createRoundPhysics();
  const cues = [];
  const visit = createSantaVisit(round, () => 0, (...cue) => cues.push(cue));
  round.gifts[0].position.x += 0.6;
  visit.recordDisturbance([]);
  visit.update(1);
  assert.deepEqual(cues, []);

  visit.update(3.5);
  assert.deepEqual(cues, [['arrival'], ['laugh'], ['present', 3]]);
  visit.hit();
  visit.update(1);
  assert.equal(cues.length, 3);
  visit.update(8);
  assert.deepEqual(cues, [
    ['arrival'], ['laugh'], ['present', 3], ['present', 3], ['toss'], ['hang', 9],
  ]);

  visit.update(10);
  round.gifts[1].position.x += 0.6;
  visit.recordDisturbance([]);
  visit.update(12);
  assert.deepEqual(cues.slice(6), [['arrival'], ['present', 3]]);
});

test('a player trunk or tier hit cannot score a Santa hanger that breaks in the same physics step', () => {
  const cases = [
    { position: { x: 0, y: 0.55, z: treeZ + 0.73 }, speed: -14, branchIndex: null },
    { position: { x: 0, y: 1.9, z: treeZ - 2.25 }, speed: 14, branchIndex: 0 },
  ];
  for (const { position, speed, branchIndex } of cases) {
    const round = createRoundPhysics();
    round.launch(testVelocity);
    for (let frame = 0; frame < 720; frame += 1) round.step(1 / 60);
    assert.ok(round.hasTreeHit);
    round.drainDetachments();

    round.hangSantaOrnaments([0]);
    const [ornament] = round.santaOrnaments;
    ornament.body.position.y += 0.15;
    // Start at contact range so the shot and hanger break happen in the same solve.
    const shot = round.launch({ x: 0, y: 0, z: speed }, position);
    round.step(1 / 60);
    assert.equal(shot.impact?.target, 'tree');
    assert.equal(shot.impact.branchIndex, branchIndex);
    assert.equal(ornament.hanger, null);
    assert.deepEqual(round.drainDetachments(), []);
  }
});
