import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { createFrostyCrossing } from '../src/frosty-crossing.js';
import { createRoundPhysics } from '../src/physics.js';
import { validateRoundCheckpoint } from '../src/round-checkpoint.js';
import { createScene } from '../src/scene.js';

const step = 1 / 60;

function setup(t, aspect, direction, reducedMotion = false) {
  const playfield = createScene();
  t.after(() => playfield.dispose());
  const { camera, frosty: models } = playfield;
  const round = createRoundPhysics();
  const addSnowman = round.addSnowman;
  let frostyPhysics;
  round.addSnowman = () => {
    const snowman = addSnowman();
    frostyPhysics ??= snowman;
    return snowman;
  };
  const rolls = [0, direction > 0 ? 0 : 0.75];
  const cues = [];
  const awards = [];
  const crossing = createFrostyCrossing({
    round, models, camera, random: () => rolls.shift() ?? 0, playCue: () => cues.push('celebration'),
  });
  t.after(() => crossing.clear());
  function resize(nextAspect) {
    playfield.resize(nextAspect);
    camera.updateMatrixWorld();
    crossing.resize();
  }
  resize(aspect);
  const model = models.get(0);
  const projectedX = () => model.root.position.clone().add(new Vector3(0, 1.2, 0)).project(camera).x;
  function advance(frames) {
    for (let frame = 0; frame < frames; frame += 1) {
      const award = crossing.update(step, reducedMotion);
      if (award) awards.push(award);
      round.step(step, { simulate: Boolean(frostyPhysics.looseHat.world) });
    }
  }
  crossing.update(13 - step / 2, reducedMotion);
  assert.equal(model.root.visible, false);
  advance(1);
  return { crossing, model, models, round, frostyPhysics, cues, awards, advance, projectedX, resize };
}

test('Frosty stops on either side, dances once, and leaves with his hat', async (t) => {
  for (const [aspect, direction, reducedMotion] of [[16 / 9, 1, false], [390 / 844, -1, true]]) {
    await t.test(`aspect ${aspect}, direction ${direction}`, (t) => {
      const { model, frostyPhysics, cues, advance, projectedX, resize } = setup(t, aspect, direction, reducedMotion);
      assert.ok(projectedX() * direction < -1);
      assert.ok(frostyPhysics.body.world);
      advance(380);
      assert.deepEqual(cues, []);
      advance(15);
      assert.deepEqual(cues, ['celebration']);
      assert.ok(Math.abs(projectedX() - direction * 0.72) < 0.001);
      assert.equal(frostyPhysics.body.world, null);
      assert.equal(frostyPhysics.wornHat.world, null);

      resize(1 / aspect);
      advance(1);
      assert.ok(Math.abs(projectedX() - direction * 0.72) < 0.001);
      const stop = model.root.position.clone();
      const hatPose = model.hat.quaternion.clone();
      advance(20);
      assert.deepEqual(model.root.position, stop);
      assert.ok(model.hat.quaternion.angleTo(hatPose) > 0.02);
      assert.ok(model.hat.visible);
      advance(270);
      assert.equal(model.root.visible, false);
      assert.equal(model.hat.visible, false);
      assert.deepEqual(cues, ['celebration']);
    });
  }
});

test('body, hat, and freeze hits at the finish all prevent the victory dance', async (t) => {
  for (const [name, hatHit, freeze] of [['body', false, false], ['hat', true, false], ['freeze', false, true]]) {
    await t.test(name, (t) => {
      const { crossing, model, models, frostyPhysics, cues, advance, projectedX } = setup(t, 16 / 9, 1);
      for (let frame = 0; frame < 395 && projectedX() < 0.71999; frame += 1) advance(1);
      assert.ok(Math.abs(projectedX() - 0.72) < 0.001);
      assert.ok(frostyPhysics.body.world);
      assert.deepEqual(cues, []);

      // Runtime consumes contacts after the crossing has advanced for the frame.
      crossing.hit({ targetIndex: 0, hatHit, freeze, velocity: new Vector3(1, 0, 0) });
      for (let frame = 0; frame < 1800 && (model.root.visible || models.get(1).root.visible); frame += 1) {
        advance(1);
      }
      assert.equal(model.root.visible, false);
      assert.deepEqual(cues, []);

      // Past hits belong to that crossing only.
      advance(1200);
      assert.deepEqual(cues, ['celebration']);
    });
  }
});

test('a checkpoint during active rescue restores the frozen snowman and deducts one thaw award', (t) => {
  const impact = { targetIndex: 0, hatHit: false, freeze: true, velocity: new Vector3(1, 0, 0) };
  const first = setup(t, 16 / 9, 1);
  first.advance(140);
  assert.equal(first.crossing.hit(impact), 50_000);
  first.advance(275);
  assert.equal(first.models.get(1).root.visible, true);
  const checkpoint = JSON.parse(JSON.stringify({
    version: 1,
    physics: first.round.captureCheckpoint(),
    shots: [], toys: [], pendingToys: [], bells: [],
    santa: { disturbed: [], cooldown: 0, visits: 0 },
    frosty: first.crossing.captureCheckpoint(),
    loaded: ['standard', 0],
    pairs: [], combos: [], reaction: 0,
  }));
  assert.equal(checkpoint.frosty.arrival, 4.5);
  const saved = validateRoundCheckpoint(checkpoint);
  assert.ok(saved, 'A round saved after the helper starts must pass validation');

  const restored = setup(t, 390 / 844, -1);
  restored.crossing.clear();
  restored.crossing.restoreCheckpoint(saved.frosty);
  assert.ok(restored.frostyPhysics.body.world);
  assert.equal(restored.frostyPhysics.wornHat.world, null);
  assert.ok(restored.frostyPhysics.looseHat.world);
  assert.ok(restored.model.hat.position.distanceTo(first.model.hat.position) < 0.001);
  assert.equal(restored.crossing.hit(impact), 0);
  restored.advance(1000);
  assert.deepEqual(restored.awards.map(({ points }) => points), [-50_000]);
  assert.equal(restored.crossing.captureCheckpoint(), null);
});
