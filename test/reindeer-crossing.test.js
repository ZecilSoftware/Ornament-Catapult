import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Box3, Vector3 } from 'three';
import { createRoundPhysics } from '../src/physics.js';
import { createReindeerCrossing } from '../src/reindeer-crossing.js';
import { createScene } from '../src/scene.js';

test('the reindeer walks or runs from either side and pauses to laugh after a clean crossing', () => {
  const playfield = createScene();
  try {
    for (const [aspect, rolls, delay, gait, duration, direction] of [
      [390 / 844, [0, 0, 0], 9, 'hoof', 7.4, 1],
      [16 / 9, [0.5, 0.75, 0.75], 12.5, 'gallop', 3.3, -1],
    ]) {
      playfield.resize(aspect);
      playfield.camera.updateMatrixWorld();
      const { reindeer: model, camera } = playfield;
      const cues = [];
      const crossing = createReindeerCrossing({
        round: createRoundPhysics(), model, camera, random: () => rolls.shift() ?? 0,
        playCue: (cue) => cues.push(cue),
      });
      crossing.update(delay - 0.01, false);
      assert.equal(model.root.visible, false);
      crossing.update(0.02, false);
      assert.equal(model.root.visible, true);
      const projectedX = () => model.root.position.clone().add(new Vector3(0, 1.27, 0)).project(camera).x;
      assert.ok(Math.abs(projectedX() + direction * 1.18) < 0.001);
      for (let tick = 0; tick < Math.floor(duration / 0.05) - 2; tick += 1) crossing.update(0.05, false);
      assert.ok(cues.length > 5);
      assert.ok(cues.every((cue) => cue === gait));
      crossing.update(0.16, false);
      assert.equal(cues.at(-1), 'laugh');
      assert.ok(Math.abs(projectedX() - direction * 0.69) < 0.001);
      const pause = model.root.position.clone();
      crossing.update(0.6, false);
      assert.ok(model.root.position.equals(pause));
      assert.equal(cues.filter((cue) => cue === 'laugh').length, 1);
      for (let time = 0; time < 3; time += 0.05) crossing.update(0.05, false);
      assert.equal(model.root.visible, false);
      crossing.clear();
    }
  } finally {
    playfield.dispose();
  }
});

test('rotating during a crossing keeps the reindeer hittable and its laugh in view', () => {
  const playfield = createScene();
  const { reindeer: model, camera } = playfield;
  const portrait = 390 / 844;
  const landscape = 16 / 9;

  function frame(aspect) {
    playfield.resize(aspect);
    camera.updateMatrixWorld();
  }

  function assertInView() {
    const { min, max } = new Box3().setFromObject(model.root);
    for (const x of [min.x, max.x]) {
      for (const y of [min.y, max.y]) {
        for (const z of [min.z, max.z]) {
          const screen = new Vector3(x, y, z).project(camera);
          assert.ok(Math.abs(screen.x) < 1 && Math.abs(screen.y) < 1);
        }
      }
    }
  }

  try {
    for (const [before, after, side] of [
      [landscape, portrait, 0],
      [landscape, portrait, 0.75],
      [portrait, landscape, 0.75],
    ]) {
      frame(before);
      const round = createRoundPhysics();
      const rolls = [0, side, 0];
      const cues = [];
      const crossing = createReindeerCrossing({
        round, model, camera, random: () => rolls.shift() ?? 0, playCue: (cue) => cues.push(cue),
      });
      crossing.update(8.99, false);
      crossing.update(0.02, false);
      for (let tick = 0; tick < 70; tick += 1) crossing.update(0.05, false);
      const position = model.root.position.clone();
      frame(after);
      crossing.resize();
      assert.ok(model.root.position.equals(position));

      const head = model.root.localToWorld(new Vector3(0.94, 2.06, 0));
      const flank = new Vector3(Math.sin(model.root.rotation.y), 0, Math.cos(model.root.rotation.y));
      const rayStart = head.clone().addScaledVector(flank, 1.25);
      const segments = new Float32Array(240);
      assert.equal(round.traceAim(rayStart, flank.clone().multiplyScalar(-60), segments), 1);
      const contact = new Vector3().fromArray(segments, 3);
      assert.ok(Math.abs(contact.distanceTo(head) - 0.32) < 0.01);

      for (let tick = 0; tick < 400 && !cues.includes('laugh'); tick += 1) crossing.update(0.05, false);
      assert.equal(cues.at(-1), 'laugh');
      assertInView();
      const stop = model.root.position.clone();
      crossing.update(0.4, false);
      assert.ok(model.root.position.equals(stop));

      frame(before);
      crossing.resize();
      assertInView();
      assert.equal(cues.filter((cue) => cue === 'laugh').length, 1);
      crossing.clear();
    }
  } finally {
    playfield.dispose();
  }
});

test('an ornament strike claims one hit and ends the crossing without a laugh', () => {
  const playfield = createScene();
  try {
    const { reindeer: model, camera } = playfield;
    playfield.resize(1.25);
    camera.updateMatrixWorld();
    const round = createRoundPhysics();
    const cues = [];
    const crossing = createReindeerCrossing({ round, model, camera, random: () => 0, playCue: (cue) => cues.push(cue) });
    crossing.update(9, false);
    for (let tick = 0; tick < 210; tick += 1) crossing.update(1 / 60, false);
    const { x, z } = model.root.position;
    const start = { x, y: 1.27, z: z + 2.1 };
    const velocity = { x: 0, y: 0, z: -60 };
    const segments = new Float32Array(240);
    assert.equal(round.traceAim(start, velocity, segments), 1);
    const first = round.launch(velocity, start);
    const second = round.launch(velocity, start);
    round.step(0.05);
    assert.equal(round.takeReindeerImpact()?.target, 'reindeer');
    assert.equal(Number(first.reindeerHit) + Number(second.reindeerHit), 1);
    assert.equal(round.takeReindeerImpact(), undefined);
    crossing.hit();
    crossing.update(0.16, false);
    assert.equal(model.root.visible, true);
    assert.ok(model.root.children[0].rotation.z > 0);
    assert.notEqual(round.traceAim(start, velocity, segments), 1);
    for (let tick = 0; tick < 240; tick += 1) crossing.update(1 / 60, false);
    assert.equal(cues.includes('laugh'), false);
    crossing.clear();
    assert.equal(model.root.visible, false);
  } finally {
    playfield.dispose();
  }
});

function createBellRecoveryFixture(t, { aspect = 16 / 9, rolls = [] } = {}) {
  const playfield = createScene();
  const { camera, reindeer: model, scene } = playfield;
  playfield.resize(aspect);
  camera.updateMatrixWorld();
  const round = createRoundPhysics();
  const crossing = createReindeerCrossing({
    round, model, camera, random: () => rolls.shift() ?? 0, playCue() {},
  });
  t.after(() => {
    crossing.clear();
    playfield.dispose();
  });

  const step = 1 / 60;
  const flankOffset = new Vector3(0, 1.27, 0);
  const looseBells = () => scene.children.filter(({ name }) => name === 'reindeer-loose-bells');

  function advanceUntil(reached, seconds, message) {
    for (let tick = 0; tick < seconds / step && !reached(); tick += 1) {
      crossing.update(step, true);
      if (round.hasMovingProps) {
        round.step(step);
        crossing.syncBells();
      }
    }
    assert.ok(reached(), message);
  }

  function strikeReindeer() {
    const flank = new Vector3(0, 0, 1).applyQuaternion(model.root.quaternion);
    const start = model.root.position.clone().add(flankOffset).addScaledVector(flank, 2.1);
    const shot = round.launch(flank.multiplyScalar(-60), start);
    round.step(0.05);
    assert.equal(round.takeReindeerImpact()?.target, 'reindeer');
    crossing.hit();
    round.removeShot(shot);
  }

  function dropFirstBells() {
    const point = new Vector3();
    const inView = () => model.root.visible &&
      point.copy(model.root.position).add(flankOffset).project(camera).x > -0.5;
    advanceUntil(inView, 15, 'the first reindeer crosses into view');
    strikeReindeer();
    assert.equal(looseBells().length, 1);
    return looseBells()[0];
  }

  function waitForHelperApproach() {
    advanceUntil(() => !model.root.visible, 5, 'the struck reindeer leaves');
    advanceUntil(() => model.root.visible, 10, 'the helper enters');
    const crossingHeading = model.root.rotation.y;
    advanceUntil(() => Math.abs(Math.sin(model.root.rotation.y - crossingHeading)) > 0.005, 7,
      'the helper turns off the crossing lane to approach the bells');
  }

  return { round, crossing, model, scene, looseBells, advanceUntil, strikeReindeer, dropFirstBells, waitForHelperApproach };
}

test('a later reindeer collects a grounded bell set and carries it out of view', (t) => {
  const { round, crossing, model, scene, looseBells, advanceUntil, dropFirstBells } =
    createBellRecoveryFixture(t, { aspect: 390 / 844, rolls: [0, 0, 0, 0, 0.8, 0.8] });

  const bells = dropFirstBells();
  assert.ok(bells.position.y > 1);
  assert.equal(model.bells.visible, false);
  assert.equal(round.hasMovingProps, true, 'the bells keep physics awake after the shot is removed');
  advanceUntil(() => !round.hasMovingProps, 5, 'the bells settle');
  assert.ok(bells.position.y > 0 && bells.position.y < 0.3);
  assert.equal(bells.parent, scene);
  advanceUntil(() => !model.root.visible, 4, 'the struck reindeer leaves');
  assert.deepEqual(looseBells(), [bells]);

  advanceUntil(() => bells.parent === model.carryMount, 15, 'a crossing from the other side picks up the same bells');
  assert.equal(model.bells.visible, true, 'the helper still wears its own bells');
  advanceUntil(() => bells.position.lengthSq() === 0, 1, 'the bells finish lifting into the mouth');
  assert.equal(model.root.visible, true);
  assert.equal(round.hasMovingProps, false);
  advanceUntil(() => !model.root.visible, 4, 'the helper exits');
  assert.equal(bells.parent, null);
  assert.deepEqual(looseBells(), []);

  advanceUntil(() => model.root.visible, 10, 'the following reindeer enters');
  crossing.hit();
  assert.equal(looseBells().length, 1);
  crossing.clear();
  assert.deepEqual(looseBells(), []);
  assert.equal(round.hasMovingProps, false);
});

test('a hit during the pickup approach leaves the original bells and drops the helper’s bells', (t) => {
  const { round, model, scene, looseBells, advanceUntil, strikeReindeer, dropFirstBells, waitForHelperApproach } =
    createBellRecoveryFixture(t);
  const original = dropFirstBells();
  waitForHelperApproach();

  const restingPosition = original.position.clone();
  assert.ok(restingPosition.y > 0 && restingPosition.y < 0.3);
  assert.equal(model.bells.visible, true);
  strikeReindeer();

  const sets = looseBells();
  assert.equal(sets.length, 2);
  const [first, helperBells] = sets;
  assert.equal(first, original);
  assert.ok(original.position.equals(restingPosition));
  assert.ok(helperBells.position.y > 1);
  assert.equal(model.bells.visible, false);
  assert.equal(model.carryMount.children.length, 0);

  advanceUntil(() => !round.hasMovingProps, 5, 'the helper’s bells settle independently');
  assert.ok(helperBells.position.y > 0 && helperBells.position.y < 0.3);
  assert.equal(original.parent, scene);
  assert.ok(original.position.equals(restingPosition));
});

test('clearing a crossing during a carry removes the carried and loose bells', (t) => {
  const { round, crossing, model, scene, looseBells, advanceUntil, strikeReindeer, dropFirstBells, waitForHelperApproach } =
    createBellRecoveryFixture(t);
  const drop = t.mock.method(round, 'dropReindeerBells');
  const original = dropFirstBells();
  waitForHelperApproach();
  strikeReindeer();
  const [, helperBells] = looseBells();

  advanceUntil(() => !model.root.visible, 5, 'the interrupted helper leaves');
  advanceUntil(() => model.carryMount.children[0]?.position.lengthSq() === 0, 16,
    'the next helper carries a set in its mouth');
  const carried = model.carryMount.children[0];
  const sets = [original, helperBells];
  const carriedIndex = sets.indexOf(carried);
  assert.ok(carriedIndex >= 0);
  assert.equal(model.root.visible, true);
  assert.deepEqual(looseBells(), [sets[1 - carriedIndex]]);

  assert.equal(drop.mock.callCount(), 2);
  const bodies = drop.mock.calls.map(({ result }) => result);
  const carriedBody = bodies[carriedIndex];
  const looseBody = bodies[1 - carriedIndex];
  assert.equal(carriedBody.world, null);
  assert.ok(looseBody.world, 'the second set still has a ground body before reset');

  crossing.clear();

  assert.equal(original.parent, null);
  assert.equal(helperBells.parent, null);
  assert.equal(model.carryMount.children.length, 0);
  assert.equal(scene.getObjectByName('reindeer-loose-bells'), undefined);
  assert.equal(carriedBody.world, null);
  assert.equal(looseBody.world, null);
  assert.equal(model.root.visible, false);
});
